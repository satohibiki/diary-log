// 058: 「下書き」ラベルを、日付欄から出してページの上の行(年の行・見出しの行)の右端に置く。
// 下書きのラベルが日付欄の中にあると、天気欄が狭くなり、選択肢が何行にも折り返して崩れて見えた(PALH-56)。実装前のコードを 360px で測ると、天気欄の見出し・選択肢と絵の欄・文章欄の重なりは 0 件で、失敗するのは場所(年の行にない)と SC-003 の幅の比較
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedDraft, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

const ORIGIN = 'https://localhost:5173';
const headers = { origin: ORIGIN };
const WIDTHS = [360, 768, 1280];
const PHOTO = 'e2e/fixtures/photo-with-gps.jpg';
const WEATHER_NAMES = ['なし', '晴れ', 'くもり', '雨', '雪'];

type Rect = { left: number; top: number; right: number; bottom: number; width: number };

// ---- 配置の補助(このファイルの中だけで使う) ----
async function rect(locator: Locator): Promise<Rect> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('要素の矩形を取れません');
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height, width: box.width };
}
const inside = (inner: Rect, outer: Rect) => inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
const overlaps = (a: Rect, b: Rect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
const hScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/**
 * ラベルが行の右端(1px 以内)で、上端がラベルのある行の上端にそろう。
 * 折り返していれば、ラベルのある行は「ラベルと縦に重なる兄弟」の上端の最小で決まる(ラベルだけの行ならラベル自身の上端)
 */
async function expectAtRowEnd(row: Locator, label: Locator) {
  const r = await rect(row);
  const l = await rect(label);
  expect(Math.abs(r.right - l.right)).toBeLessThanOrEqual(1);
  const lineTop = await label.evaluate((el) => {
    const self = el.getBoundingClientRect();
    let top = self.top;
    for (const sibling of Array.from(el.parentElement?.children ?? [])) {
      if (sibling === el) continue;
      const s = sibling.getBoundingClientRect();
      if (s.top < self.bottom && s.bottom > self.top) top = Math.min(top, s.top);
    }
    return top;
  });
  expect(Math.abs(l.top - lineTop)).toBeLessThanOrEqual(1);
}

/** 天気欄の見出し・選択肢が天気欄の中にあり、絵の欄・文章欄と交わらない。選択肢を順に押せる(US1-2・US1-3) */
async function expectWeatherIntact(page: Page, label: Locator, clickOptions: boolean) {
  const weather = page.locator('.diary-page__weather');
  const w = await rect(weather);
  const others = [page.locator('.diary-page__picture'), page.locator('.diary-page__body'), page.locator('.diary-page__day')];
  const otherRects: Rect[] = [];
  for (const o of others) if ((await o.count()) > 0) otherRects.push(await rect(o.first()));
  const parts = [weather.locator('legend'), weather.locator('label')];
  for (const part of parts) {
    const n = await part.count();
    for (let i = 0; i < n; i++) {
      const r = await rect(part.nth(i));
      expect(inside(r, w)).toBe(true);
      for (const o of otherRects) expect(overlaps(r, o)).toBe(false);
    }
  }
  expect(overlaps(await rect(label), w)).toBe(false);
  if (clickOptions) {
    for (const name of WEATHER_NAMES) {
      const option = weather.getByLabel(name, { exact: true });
      if ((await option.count()) === 0) continue;
      await option.click();
      await expect(option).toBeChecked();
    }
  }
}

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('測定の値がありません');
  return value;
}

const sizes = async (page: Page) => {
  await expect(page.locator('.diary-page__weather')).toBeVisible();
  // Web フォント(Klee One)の読み込みで幅が変わるため、測る前に待つ(WebKit で SC-003 の比較が揺れた)
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => {
    const pick = (selector: string) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      return { width: r?.width ?? 0, left: r?.left ?? 0 };
    };
    return { day: pick('.diary-page__day'), weather: pick('.diary-page__weather') };
  });
};

function expectSameSizes(a: Awaited<ReturnType<typeof sizes>>, b: Awaited<ReturnType<typeof sizes>>) {
  for (const key of ['day', 'weather'] as const) {
    expect(Math.abs(a[key].width - b[key].width)).toBeLessThanOrEqual(1);
    expect(Math.abs(a[key].left - b[key].left)).toBeLessThanOrEqual(1);
  }
}

/** Issue の再現: 絵日記のまま絵を選ばず、天気「くもり」と文章を入れて「下書き保存」し、下書きの続きを開く */
async function savePictureDraft(page: Page, date: string) {
  await page.goto(`/diaries/new?date=${date}`);
  await page.getByLabel('くもり').check();
  await page.getByLabel('文章').fill('したがきの ぶんしょう');
  await page.getByRole('button', { name: '下書き保存' }).click();
  await expect(page).toHaveURL(new RegExp(`/diaries/${date}$|/users/.+/diaries/${date}$`));
  await page.goto(`/diaries/new?date=${date}`);
  await expect(page.locator('.draft-label')).toBeVisible();
}

const viewPath = (u: SeededUser, date: string) => `/users/${u.handle}/diaries/${date}`;

test.describe('US1: the weather cell stays intact on the entry screen', () => {
  test('puts the label at the end of the year row and keeps the weather cell, at 360 / 768 / 1280px (SC-001〜SC-003, US1-1〜US1-4)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('pl'), 'private');
    await signInAs(context, a);
    const D = '2026-03-20';
    await savePictureDraft(page, D);

    const drafted: Record<number, Awaited<ReturnType<typeof sizes>>> = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/diaries/new?date=${D}`);
      const label = page.locator('.draft-label');
      await expect(label).toBeVisible();
      await expect(page.locator('.diary-page__day .draft-label')).toHaveCount(0);
      const row = page.locator('.diary-page__year-row');
      await expect(row.locator('.draft-label')).toHaveCount(1);
      await expectAtRowEnd(row, label);
      await expectWeatherIntact(page, label, true);
      expect(await hScroll(page)).toBeLessThanOrEqual(0);
      drafted[width] = await sizes(page);
    }

    // 絵を選んで公開する → 編集画面にラベルがなく、日付欄・天気欄の幅と左端が下書きのときと同じ(SC-003)
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/diaries/new?date=${D}`);
    await page.locator('.diary-page__picture-input input[type="file"]').setInputFiles(PHOTO);
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(viewPath(a, D));
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/diaries/${D}/edit`);
      await expect(page.getByLabel('文章')).toHaveValue('したがきの ぶんしょう');
      await expect(page.locator('.draft-label')).toHaveCount(0);
      expectSameSizes(required(drafted[width]), await sizes(page));
    }
  });

  test('puts the label at the end of the year row for a text diary and a one-line diary at 360px (US1-5)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('pm'), 'private');
    await seedDraft(a, '2026-03-21', 'てきすとの したがき');
    await signInAs(context, a);
    await page.setViewportSize({ width: 360, height: 900 });
    await page.goto('/diaries/new?date=2026-03-21');
    await expect(page.getByLabel('文章')).toHaveValue('てきすとの したがき');
    let row = page.locator('.diary-page__year-row');
    await expectAtRowEnd(row, page.locator('.draft-label'));
    await expectWeatherIntact(page, page.locator('.draft-label'), true);
    expect(await hScroll(page)).toBeLessThanOrEqual(0);

    await page.goto('/diaries/new?date=2026-03-22');
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByLabel('文章').fill('ひとことの したがき');
    await page.getByRole('button', { name: '下書き保存' }).click();
    await expect(page).toHaveURL(new RegExp(`/2026-03-22$`));
    await page.goto('/diaries/new?date=2026-03-22');
    await expect(page.locator('.draft-label')).toBeVisible();
    row = page.locator('.diary-page__year-row');
    await expectAtRowEnd(row, page.locator('.draft-label'));
    await expectWeatherIntact(page, page.locator('.draft-label'), true);
    expect(await hScroll(page)).toBeLessThanOrEqual(0);
  });

  test('puts the label at the end of the year row on the today page of my notebook (US1-6)', async ({ context }) => {
    const TODAY = '2026-01-05';
    const a = await seedUser(uniqueHandle('pn'), 'private');
    await seedDraft(a, TODAY, 'きょうの したがき');
    await signInAs(context, a);
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`));
    await page.setViewportSize({ width: 360, height: 900 });
    await page.goto(`/users/${a.handle}`);
    const today = page.locator('.notebook__today');
    await expect(today.locator('.draft-label')).toBeVisible();
    const row = today.locator('.diary-page__year-row');
    await expectAtRowEnd(row, today.locator('.draft-label'));
    await expectWeatherIntact(page, today.locator('.draft-label'), false);
    expect(await hScroll(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('US2: the same place on the view screens', () => {
  test('puts the label at the end of the heading row and keeps the weather text, at 360 / 768 / 1280px, and the sizes do not change on publish (SC-001〜SC-003, US2-1・US2-4)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('po'), 'private');
    await signInAs(context, a);
    // L2: 公開の前後の比較(SC-003)には、絵日記の下書き(Issue の再現と同じ。絵なし・天気「くもり」)を使う。
    // 公開には絵が要るため、比べるときに絵を選んで公開する。seedDraft(文章の日記)は天気が「晴れ」で、比較の対象にしない
    const D2 = '2026-03-23';
    await savePictureDraft(page, D2);
    const drafted: Record<number, Awaited<ReturnType<typeof sizes>>> = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(viewPath(a, D2));
      const heading = page.locator('header.diary-page__heading');
      const label = heading.locator('.draft-label');
      await expect(label).toBeVisible();
      await expect(page.locator('.diary-page__day .draft-label')).toHaveCount(0);
      await expectAtRowEnd(heading, label);
      const lr = await rect(label);
      for (const sel of ['h2', '.favorite-star', '.diary-page__author']) {
        const el = heading.locator(sel);
        if ((await el.count()) > 0) expect(overlaps(lr, await rect(el.first()))).toBe(false);
      }
      const text = await rect(page.locator('.diary-page__weather-text'));
      expect(inside(text, await rect(page.locator('.diary-page__weather')))).toBe(true);
      expect(await hScroll(page)).toBeLessThanOrEqual(0);
      drafted[width] = await sizes(page);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/diaries/${D2}/edit`);
    await page.locator('.diary-page__picture-input input[type="file"]').setInputFiles(PHOTO);
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(viewPath(a, D2));
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(viewPath(a, D2));
      await expect(page.locator('.draft-label')).toHaveCount(0);
      expectSameSizes(required(drafted[width]), await sizes(page));
    }
  });

  test('shows the label only on the draft page in the notebook, the user page, search, favorites and the friends list (US2-2)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('pq'), 'private');
    const D2 = '2026-03-24';
    const D3 = '2026-03-25';
    await seedDraft(a, D2, 'したがきの ぺーじ');
    await seedStyledDiary(a, D3, { style: 'text', body: 'こうかいずみの ぺーじ', weather: 'sunny' });
    await signInAs(context, a);
    expect((await page.request.put(`/api/v1/me/diaries/${D2}/favorite`, { data: { favorite: true }, headers })).status()).toBe(200);
    await page.setViewportSize({ width: 360, height: 900 });

    const expectOnlyDraftHasLabel = async () => {
      const draftPage = page.locator('article.diary-page').filter({ hasText: 'したがきの ぺーじ' });
      const publishedPage = page.locator('article.diary-page').filter({ hasText: 'こうかいずみの ぺーじ' });
      const label = draftPage.locator('header.diary-page__heading > .draft-label:last-child');
      await expect(label).toBeVisible();
      await expect(draftPage.locator('.diary-page__day .draft-label')).toHaveCount(0);
      if ((await publishedPage.count()) > 0) await expect(publishedPage.locator('.draft-label')).toHaveCount(0);
      expect(await hScroll(page)).toBeLessThanOrEqual(0);
    };

    // 自分のノートのページ(今日ではない日付)
    await page.goto(viewPath(a, D2));
    await expectOnlyDraftHasLabel();
    await page.goto(viewPath(a, D3));
    await expect(page.locator('.draft-label')).toHaveCount(0);
    // 利用者の画面(ノートのページ)・検索・お気に入り
    await page.goto(`/users/${a.handle}`);
    await expect(page.locator('.notebook__today .draft-label')).toHaveCount(0);
    await page.goto('/favorites');
    await expectOnlyDraftHasLabel();
    await page.goto('/search');
    await page.getByRole('searchbox', { name: 'キーワード' }).fill('ぺーじ');
    await page.getByRole('button', { name: '検索', exact: true }).click();
    await expect(page.getByRole('article').filter({ hasText: 'こうかいずみの ぺーじ' })).toBeVisible();
    await expectOnlyDraftHasLabel();
    // みんなの日記の一覧: 自分の日記は出ない仕様(013・057)のため、自分の下書きもここには出ない。ラベルの確認の対象外(M2)
    await page.goto(`/users/${a.handle}/diaries/${D2}/friends`);
    await expect(page.getByText('この日のみんなの日記はありません。')).toBeVisible();
    await expect(page.locator('section.friends-diaries .draft-label')).toHaveCount(0);
  });

  for (const nickname of ['ながいなまえのひとのえにっきのなまえです', 'W'.repeat(20)]) {
    test(`keeps the label apart from a long name at 360px: ${nickname.slice(0, 4)} (US2-3, FR-003)`, async ({ context, page }) => {
      const a = await seedUser(uniqueHandle('pr'), 'private');
      await seedDraft(a, '2026-03-26', 'ながい なまえの したがき');
      await signInAs(context, a);
      expect((await context.request.patch('/api/v1/me', { data: { nickname }, headers })).status()).toBe(200);
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(viewPath(a, '2026-03-26'));
      const heading = page.locator('header.diary-page__heading');
      const label = heading.locator('.draft-label');
      await expect(label).toBeVisible();
      await expectAtRowEnd(heading, label);
      const lr = await rect(label);
      for (const sel of ['h2', '.diary-page__author']) expect(overlaps(lr, await rect(heading.locator(sel)))).toBe(false);
      expect(await hScroll(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('US3: assistive technology and forced colors', () => {
  test('reads the label after the year / the author, keeps its border in forced colors, and has no serious axe violations at 360px (US3-1〜US3-3)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('ps'), 'private');
    await seedDraft(a, '2026-03-27', 'よみあげの したがき');
    await signInAs(context, a);
    await page.setViewportSize({ width: 360, height: 740 });

    await page.goto('/diaries/new?date=2026-03-27');
    await expect(page.locator('.draft-label')).toBeVisible();
    await expect(page.locator('.diary-page__year-row')).toMatchAriaSnapshot(`
      - paragraph: 2026年
      - text: 下書き
    `);
    await page.goto(viewPath(a, '2026-03-27'));
    await expect(page.locator('header.diary-page__heading')).toMatchAriaSnapshot(`
      - heading /2026年3月27日/ [level=2]
      - paragraph
      - text: 下書き
    `);

    await page.emulateMedia({ forcedColors: 'active' });
    for (const path of [viewPath(a, '2026-03-27'), '/diaries/new?date=2026-03-27']) {
      await page.goto(path);
      const label = page.locator('.draft-label');
      await expect(label).toBeVisible();
      expect(await label.evaluate((el) => getComputedStyle(el).borderTopWidth)).not.toBe('0px');
    }
    await page.emulateMedia({ forcedColors: 'none' });
    for (const path of [viewPath(a, '2026-03-27'), '/diaries/new?date=2026-03-27']) {
      await page.goto(path);
      await expect(page.locator('.draft-label')).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    }
  });
});
