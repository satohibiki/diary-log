// 024-realistic-notebook-look: リングノートのページの見た目(contracts/ui.md の C1〜C17)
import { expect, test } from './helpers/test.ts';
import type { Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedDiary, seedFollow, seedStyledDiary, seedUser, signInAs } from './helpers/seed-session.ts';

/**
 * 文章欄 `.ruled-text` の clientWidth の基準値(px)。契約 C13、research.md §6。
 * 測った日: 2026-12-13。CSS の変更前(main の 6d00066 の時点)の `/diaries/new` で、
 * 幅 360px と幅 1280px(高さ 900px)に setViewportSize して `clientWidth` を読んだ。
 * 測ったブラウザ(Playwright のプロジェクト): chromium・firefox・webkit のすべてで同じ値だった
 * (Auditor の L4)。以降の比較はどのプロジェクトでもこの値を使う。
 */
export const BASELINE_BODY_WIDTH = { 360: 268, 1280: 516 } as const;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** ページ(`article.diary-page`)の外枠と、`::before`(リングの領域)の矩形、文章欄の矩形 */
export interface PageGeometry {
  page: Rect;
  ring: Rect;
  body: Rect;
  ringBackgroundImage: string;
  ringBackgroundRepeat: string;
  ringBackgroundSize: string;
  ringPointerEvents: string;
  ringContent: string;
}

/**
 * `::before` の矩形を、`getComputedStyle(page, '::before')` の left・width・top・bottom と
 * ページの `getBoundingClientRect()` から計算する(疑似要素は getBoundingClientRect を持たない)。
 * `position: absolute` の基準は縁の内側(padding box)なので、ページの縁(border)の太さを足す。
 */
export async function pageGeometry(article: Locator): Promise<PageGeometry> {
  return article.evaluate((el) => {
    const toRect = (r: DOMRect) => ({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    });
    const page = el.getBoundingClientRect();
    const own = getComputedStyle(el);
    const before = getComputedStyle(el, '::before');
    const borderLeft = parseFloat(own.borderLeftWidth);
    const borderTop = parseFloat(own.borderTopWidth);
    const left = page.left + borderLeft + parseFloat(before.left);
    const top = page.top + borderTop + parseFloat(before.top);
    const width = parseFloat(before.width);
    const bottom = page.bottom - parseFloat(own.borderBottomWidth) - parseFloat(before.bottom);
    const body = el.querySelector('.ruled-text')?.getBoundingClientRect();
    return {
      page: toRect(page),
      ring: { left, top, right: left + width, bottom, width, height: bottom - top },
      body: body ? toRect(body) : toRect(new DOMRect()),
      ringBackgroundImage: before.backgroundImage,
      ringBackgroundRepeat: before.backgroundRepeat,
      ringBackgroundSize: before.backgroundSize,
      ringPointerEvents: before.pointerEvents,
      ringContent: before.content,
    };
  });
}

/** 画面の幅からはみ出している要素を返す。`diary-page.spec.ts` の同名の関数と同じ方法 */
export async function overflowingElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const pageOverflow = document.documentElement.scrollWidth - width;
    const found = [...document.querySelectorAll('body *')]
      .filter((el) => el.getBoundingClientRect().right > width + 0.5 && !el.closest('.diary-page__picture'))
      .map((el) => `${el.tagName.toLowerCase()}.${el.className} right=${el.getBoundingClientRect().right.toFixed(1)}`);
    return pageOverflow > 0 ? [`page overflow=${String(pageOverflow)}px`, ...found] : found;
  });
}

/** 親の内容の左端と右端(padding を除く) */
export async function parentContentBox(article: Locator): Promise<{ left: number; right: number }> {
  return article.evaluate((el) => {
    const parent = el.parentElement as HTMLElement;
    const rect = parent.getBoundingClientRect();
    const style = getComputedStyle(parent);
    return {
      left: rect.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
      right: rect.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight),
    };
  });
}

/** 紙の中の内容(見出しと `.diary-page__sheet`)の左端のうち、いちばん左のもの */
export async function contentLeft(article: Locator): Promise<number> {
  return article.evaluate((el) => {
    const targets = [...el.querySelectorAll('.diary-page__heading, .diary-page__sheet')];
    return Math.min(...targets.map((t) => t.getBoundingClientRect().left));
  });
}

/** 計算済みの box-shadow のうち、右へも下へも正のずれを持つ影の数 */
export function countOffsetShadows(boxShadow: string): number {
  return boxShadow
    .split(/,(?![^(]*\))/)
    .map((layer) => [...layer.matchAll(/(-?[\d.]+)px/g)].map((m) => parseFloat(m[1] ?? '0')))
    .filter(([x = 0, y = 0]) => x > 0 && y > 0).length;
}

/** 記入画面で文章の長さを変えて、ページの矩形などを返す */
async function openEditor(page: Page): Promise<Locator> {
  await page.goto('/diaries/new');
  const article = page.locator('article.diary-page');
  await expect(article).toBeVisible();
  return article;
}

let signedIn: Awaited<ReturnType<typeof seedUser>>;
test.beforeEach(async ({ context, baseURL }) => {
  origin = new URL(String(baseURL)).origin;
  signedIn = await seedUser(uniqueHandle('nl'));
  await signInAs(context, signedIn);
});

test.describe('US1: the editor looks like a ring notebook page (1280px, light)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: 'light' });
  });

  test('(C2) has small rounded corners and a 1px edge', async ({ page }) => {
    const article = await openEditor(page);
    await expect(article).toHaveCSS('border-top-left-radius', '8px');
    await expect(article).toHaveCSS('border-top-width', '1px');
  });

  test('(C3)(C4)(C10)(C11) draws the rings from a same-origin svg, non-repeating in x, decoratively', async ({ page, baseURL }) => {
    const article = await openEditor(page);
    const g = await pageGeometry(article);
    expect(g.ringBackgroundImage).toMatch(new RegExp(`^url\\("${String(baseURL).replaceAll('.', '\\.')}/[^"]+\\.svg"\\)$`));
    expect(g.ringBackgroundImage).not.toContain('data:');
    expect(g.ringBackgroundRepeat).toMatch(/^no-repeat\s+space$/);
    expect(g.ringPointerEvents).toBe('none');
    expect(g.ringContent).toMatch(/^(""|'')$/);
  });

  test('(C5)(C6) spans the full page height at a constant ring size, for an empty and a 400-character body', async ({ page }) => {
    const article = await openEditor(page);
    const short = await pageGeometry(article);
    expect(Math.abs(short.ring.height - short.page.height)).toBeLessThanOrEqual(1);
    await page.getByLabel('文章').fill('あ'.repeat(400));
    await expect(page.getByText('残り 0 文字')).toBeVisible();
    const long = await pageGeometry(article);
    expect(long.page.height).toBeGreaterThan(short.page.height);
    expect(Math.abs(long.ring.height - long.page.height)).toBeLessThanOrEqual(1);
    // 間隔 2rem、タイルの幅 = 間隔 × 1.4(既定の文字の大きさ 16px)
    // 表記の丸め(WebKit は 44.799999px)に左右されないよう、数値にして比べる
    const sizeOf = (size: string) => size.split(' ').map((v) => parseFloat(v));
    expect(sizeOf(short.ringBackgroundSize)[0]).toBeCloseTo(44.8, 1);
    expect(sizeOf(short.ringBackgroundSize)[1]).toBeCloseTo(32, 1);
    expect(sizeOf(long.ringBackgroundSize)).toEqual(sizeOf(short.ringBackgroundSize));
  });

  test('(C7)(C8) keeps the ring clear of the contents and inside the parent', async ({ page }) => {
    const article = await openEditor(page);
    const g = await pageGeometry(article);
    expect(g.ring.right).toBeLessThanOrEqual(await contentLeft(article));
    const parent = await parentContentBox(article);
    expect(g.ring.left).toBeGreaterThanOrEqual(parent.left - 0.5);
    // 重なった紙の分(--stack-depth = 0.375rem = 6px)が親の内側に収まる
    expect(g.page.right + 6).toBeLessThanOrEqual(parent.right + 0.5);
  });

  test('(C9) stacks two sheets and a shadow toward the lower right', async ({ page }) => {
    const article = await openEditor(page);
    const shadow = await article.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(countOffsetShadows(shadow)).toBeGreaterThanOrEqual(3);
  });

  test('(C13) keeps the body field as wide as before at 1280px', async ({ page }) => {
    const article = await openEditor(page);
    const g = await pageGeometry(article);
    expect(Math.abs(g.body.width - BASELINE_BODY_WIDTH[1280])).toBeLessThanOrEqual(1);
  });

  test('(US1-2)(US1-4) still writes and saves, with the focus order unchanged and never on the decoration', async ({ page }) => {
    const article = await openEditor(page);
    const targets = {
      picture: page.getByLabel('絵(画像)'),
      weather: page.getByLabel('晴れ'),
      body: page.getByLabel('文章'),
    };
    const seen: string[] = [];
    // macOS の WebKit は Safari の既定どおり、Option+Tab でボタンや選択欄へ移動する(helpers/keyboard.ts と同じ)
    const tab = page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press(tab);
      for (const [name, locator] of Object.entries(targets)) {
        if (await locator.evaluate((el) => el === document.activeElement)) if (!seen.includes(name)) seen.push(name);
      }
      // フォーカスは、疑似要素(装飾)ではなく必ず要素の上にあり、装飾の領域を持つ要素は article だけで、それ自体は tabindex を持たない
      expect(await article.evaluate((el) => el === document.activeElement)).toBe(false);
    }
    expect(seen).toEqual(['picture', 'weather', 'body']);
    await targets.picture.setInputFiles('e2e/fixtures/photo-with-gps.jpg');
    await targets.weather.check();
    await targets.body.fill('りんぐのーとに かく');
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(/\/users\/[^/]+\/diaries\/\d{4}-\d{2}-\d{2}$/);
    await expect(page.getByLabel('文章')).toHaveText('りんぐのーとに かく');
  });
});

/** テストの配信元(fixture の baseURL)。beforeEach で設定する */
let origin = '';

/** ページ1枚が、C3(同じ配信元の svg)・C5(全高)・C7(内容に重ならない)・C8(親の内側)を満たすことを確かめる */
async function expectNotebookLook(article: Locator): Promise<void> {
  const g = await pageGeometry(article);
  expect(g.ringBackgroundImage).toMatch(new RegExp(`^url\\("${origin.replaceAll('.', '\\.')}/[^"]+\\.svg"\\)$`));
  expect(g.ringBackgroundImage).not.toContain('data:');
  expect(Math.abs(g.ring.height - g.page.height)).toBeLessThanOrEqual(1);
  expect(g.ring.right).toBeLessThanOrEqual((await contentLeft(article)) + 0.5);
  const parent = await parentContentBox(article);
  expect(g.ring.left).toBeGreaterThanOrEqual(parent.left - 0.5);
  expect(g.page.right + 6).toBeLessThanOrEqual(parent.right + 0.5);
}

async function expectAllPages(page: Page, count: number): Promise<void> {
  const pages = page.locator('article.diary-page');
  await expect(pages).toHaveCount(count);
  for (let i = 0; i < count; i++) await expectNotebookLook(pages.nth(i));
}

const text = (body: string) => ({ style: 'text' as const, body, weather: 'sunny' as const });

test.describe('US2: the same look on the view, notebook and list screens (1280px, light)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: 'light' });
  });

  test('(US2-1) the view screen of my own diary', async ({ page }) => {
    await seedDiary(signedIn, '2026-10-01', { body: 'じぶんの にっき', weather: 'sunny' });
    await page.goto(`/users/${signedIn.handle}/diaries/2026-10-01`);
    await expect(page.getByLabel('文章')).toHaveText('じぶんの にっき');
    await expectAllPages(page, 1);
  });

  test('(US2-2) each page of a followed notebook, flipped by button and arrow key', async ({ page }) => {
    const author = await seedUser(uniqueHandle('nb'), 'public');
    await seedFollow(signedIn, author);
    for (const d of [1, 2, 3]) await seedStyledDiary(author, `2026-01-0${String(d)}`, text(`ぺーじ${String(d)}`));
    await page.goto(`/users/${author.handle}`);
    const region = page.getByRole('region', { name: `${author.handle}さんのノート` });
    await expect(region.getByText('ぺーじ3', { exact: true })).toBeVisible();
    await expectNotebookLook(region.locator('article.diary-page', { hasText: 'ぺーじ3' }));
    await page.getByRole('button', { name: '前のページ' }).click();
    // めくる間は、めくる紙の写しにも同じ文章があるため、動かない層(.notebook__page)で確かめる
    await expect(region.locator('.notebook__page').getByText('ぺーじ2', { exact: true })).toBeVisible();
    await expectNotebookLook(region.locator('.notebook__page article.diary-page', { hasText: 'ぺーじ2' }));
    await page.keyboard.press('ArrowLeft');
    await expect(region.locator('.notebook__page').getByText('ぺーじ1', { exact: true })).toBeVisible();
    await expectNotebookLook(region.locator('.notebook__page article.diary-page', { hasText: 'ぺーじ1' }));
  });

  test('(US2-3)(US2-4) picture, text and one-line diaries all look the same, even short ones', async ({ page }) => {
    await seedDiary(signedIn, '2026-10-01', { body: 'えにっき', weather: 'sunny' });
    await seedStyledDiary(signedIn, '2026-10-02', text('てきすと'));
    await seedStyledDiary(signedIn, '2026-10-03', { style: 'line', body: 'いちぎょう' });
    for (const day of ['01', '02', '03']) {
      await page.goto(`/users/${signedIn.handle}/diaries/2026-10-${day}`);
      await expect(page.getByLabel('文章')).toBeVisible();
      await expectAllPages(page, 1);
    }
  });

  test('(FR-009) the "みんなの日記" list on a date screen', async ({ page }) => {
    const friend = await seedUser(uniqueHandle('nf'), 'public');
    await seedFollow(signedIn, friend);
    await seedStyledDiary(signedIn, '2026-10-05', text('わたしの にっき'));
    await seedStyledDiary(friend, '2026-10-05', text('ともだちの にっき'));
    // 042 FR-010 による仕様変更(E7): 「みんなの日記」の一覧は、その日付のみんなの日記のページにある
    await page.goto(`/users/${signedIn.handle}/diaries/2026-10-05/friends`);
    const friends = page.getByRole('region', { name: 'みんなの日記' });
    await expect(friends.getByText('ともだちの にっき')).toBeVisible();
    await expectNotebookLook(friends.locator('article.diary-page').first());
  });

  test('(FR-009) the favorites list', async ({ page }) => {
    await seedStyledDiary(signedIn, '2026-10-06', text('おきにいりの にっき'));
    await page.goto(`/users/${signedIn.handle}/diaries/2026-10-06`);
    await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
    await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/favorites');
    await expect(page.getByText('おきにいりの にっき')).toBeVisible();
    await expectAllPages(page, 1);
  });

  test('(FR-009) the search results', async ({ page }) => {
    await seedStyledDiary(signedIn, '2026-10-07', { style: 'line', body: 'けんさくの にっき' }, ['旅行']);
    await page.goto('/search');
    // 読み込みの途中で入力が消えないよう、欄を押してから1文字ずつ入力する
    const tags = page.getByRole('combobox', { name: /タグ/ });
    await tags.click();
    await tags.pressSequentially('旅行');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: '検索', exact: true }).click();
    await expect(page.getByText('けんさくの にっき')).toBeVisible();
    await expectAllPages(page, 1);
  });

  // 027 FR-001 による仕様変更(024 FR-009 の置き換え): 表紙にもリングが付き、角の丸みは紙と同じ 0.5rem(8px)になる
  test('(C12) the notebook cover on the feed gets the ring and the same corner radius as a page (027 FR-001)', async ({ page }) => {
    const author = await seedUser(uniqueHandle('nc'), 'public');
    await seedFollow(signedIn, author);
    await seedStyledDiary(author, '2026-01-05', text('ひょうし'));
    await page.goto('/feed');
    const cover = page.locator('.notebook-cover .cover-board').first();
    await expect(cover).toBeVisible();
    const style = await cover.evaluate((el) => ({
      image: getComputedStyle(el, '::before').backgroundImage,
      radius: getComputedStyle(el).borderTopLeftRadius,
    }));
    expect(style.image).toContain('notebook-ring');
    expect(style.radius).toBe('8px');
  });

  test('(US2-3) a diary saved before this change opens with the same look', async ({ page }) => {
    // diary-page.spec.ts の (j) と同じ、保存形式の古い絵日記(縦書きのころの形式)
    await seedDiary(signedIn, '2026-10-01', { body: 'まえに たてがきで かいた にっき', weather: 'snowy' });
    await page.goto(`/users/${signedIn.handle}/diaries/2026-10-01`);
    await expect(page.getByLabel('文章')).toHaveText('まえに たてがきで かいた にっき');
    await expectAllPages(page, 1);
  });
});

const LONG_BODY = 'あ'.repeat(400);

test.describe('US3: narrow, zoomed, dark and degraded screens', () => {
  test('(C8)(C13)(C14)(US3-1) at 360px, no horizontal scroll, smaller rings, and the body field stays at least 85% as wide', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.emulateMedia({ colorScheme: 'light' });
    const author = await seedUser(uniqueHandle('n3'), 'public');
    await seedFollow(signedIn, author);
    await seedStyledDiary(author, '2026-01-05', text('のーとの ぺーじ'));
    await seedStyledDiary(signedIn, '2026-10-01', text('じぶんの にっき'));

    const article = await openEditor(page);
    await page.getByLabel('文章').fill(LONG_BODY);
    await expect(page.getByText('残り 0 文字')).toBeVisible();
    expect(await overflowingElements(page)).toEqual([]);
    const g = await pageGeometry(article);
    // --ring-pitch は @property で登録していないため、計算値は書いた値のまま返る。
    // 代わりに ::before の background-size(幅 30rem 以下で 1.5rem × 1.4 = 33.6px、高さ 24px)で確かめる
    const [width = 0, height = 0] = g.ringBackgroundSize.split(' ').map((v) => parseFloat(v));
    expect(width).toBeCloseTo(33.6, 1);
    expect(height).toBeCloseTo(24, 1);
    expect(g.ring.width).toBeGreaterThan(0);
    const parent = await parentContentBox(article);
    expect(g.ring.left).toBeGreaterThanOrEqual(parent.left - 0.5);
    expect(g.page.right + 6).toBeLessThanOrEqual(parent.right + 0.5);
    expect(g.body.width).toBeGreaterThanOrEqual(BASELINE_BODY_WIDTH[360] * 0.85);

    await page.goto(`/users/${signedIn.handle}/diaries/2026-10-01`);
    await expect(page.getByLabel('文章')).toHaveText('じぶんの にっき');
    expect(await overflowingElements(page)).toEqual([]);

    await page.goto(`/users/${author.handle}`);
    await expect(page.getByText('のーとの ぺーじ', { exact: true })).toBeVisible();
    expect(await overflowingElements(page)).toEqual([]);
    await expectNotebookLookAt(page.locator('article.diary-page').first());
  });

  test('(C7)(C14)(US3-3) at 640px (1280px zoomed 200%), no horizontal scroll and nothing missing', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 450 });
    await page.emulateMedia({ colorScheme: 'light' });
    await seedDiary(signedIn, '2026-10-02', { body: 'ずーむの にっき', weather: 'rainy' });
    const article = await openEditor(page);
    await page.getByLabel('文章').fill(LONG_BODY);
    await expect(page.getByText('残り 0 文字')).toBeVisible();
    expect(await overflowingElements(page)).toEqual([]);
    await expectNotebookLookAt(article);
    for (const label of ['文章', '雨', '晴れ']) await expect(page.getByLabel(label)).toBeVisible();
    await expect(page.locator('.diary-page__day')).toBeVisible();

    await page.goto(`/users/${signedIn.handle}/diaries/2026-10-02`);
    await expect(page.getByLabel('文章')).toHaveText('ずーむの にっき');
    expect(await overflowingElements(page)).toEqual([]);
    await expectNotebookLookAt(page.locator('article.diary-page').first());
    await expect(page.locator('.diary-page__weather')).toContainText('雨');
  });

  test('(US3-2) in dark mode the ring is kept and the paper and ink colors do not change', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark' });
    const article = await openEditor(page);
    await expectNotebookLook(article);
    await expect(article).toHaveCSS('background-color', 'rgb(230, 230, 230)');
    await expect(page.getByLabel('文章')).toHaveCSS('color', 'rgb(34, 34, 34)');
  });

  test('(C15)(US3-4) still writes and saves when the decoration image cannot be loaded', async ({ page }) => {
    await page.route('**/*.svg', (route) => route.abort());
    await page.setViewportSize({ width: 1280, height: 900 });
    await openEditor(page);
    for (const label of ['絵(画像)', '晴れ', '文章']) await expect(page.getByLabel(label)).toBeVisible();
    await expect(page.locator('.diary-page__day')).toBeVisible();
    await page.getByLabel('絵(画像)').setInputFiles('e2e/fixtures/photo-with-gps.jpg');
    await page.getByLabel('晴れ').check();
    await page.getByLabel('文章').fill('がぞうが なくても かける');
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(/\/users\/[^/]+\/diaries\/\d{4}-\d{2}-\d{2}$/);
    await expect(page.getByLabel('文章')).toHaveText('がぞうが なくても かける');
  });

  test('(C17) in forced colors the text, date, weather and fields stay visible and typeable', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ forcedColors: 'active' });
    await openEditor(page);
    await expect(page.locator('.diary-page__day')).toBeVisible();
    await expect(page.locator('.diary-page__weather')).toBeVisible();
    await expect(page.getByLabel('絵(画像)')).toBeAttached();
    const body = page.getByLabel('文章');
    await expect(body).toBeVisible();
    await body.fill('きょうせい カラー');
    await expect(body).toHaveValue('きょうせい カラー');
  });
});

/** 幅に応じて C7・C8 を確かめる(狭い画面でもリングが内容に重ならず、親からはみ出さない) */
async function expectNotebookLookAt(article: Locator): Promise<void> {
  const g = await pageGeometry(article);
  expect(g.ring.right).toBeLessThanOrEqual((await contentLeft(article)) + 0.5);
  const parent = await parentContentBox(article);
  expect(g.ring.left).toBeGreaterThanOrEqual(parent.left - 0.5);
  expect(g.page.right + 6).toBeLessThanOrEqual(parent.right + 0.5);
}

/** 本番用にビルドした画面(playwright.config.ts の2つ目の webServer)。別のポートで確かめるときは環境変数で変える */
const PRODUCTION_PREVIEW = process.env.PREVIEW_ORIGIN ?? 'https://localhost:4173'; // performance.spec.ts と同じ切り替え

test.describe('Delivery: the decoration is served from this origin only', () => {
  test('(C16)(SC-005)(FR-013) makes no request to another origin while writing, saving, viewing and flipping', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const author = await seedUser(uniqueHandle('nd'), 'public');
    await seedFollow(signedIn, author);
    for (const d of [1, 2]) await seedStyledDiary(author, `2026-01-0${String(d)}`, text(`ぺーじ${String(d)}`));
    const origins = new Set<string>();
    page.on('request', (request) => {
      const url = new URL(request.url());
      // data: と blob: は通信を伴わない(画像の取り込み後のプレビューなど)
      if (url.protocol === 'data:' || url.protocol === 'blob:') return;
      origins.add(url.origin);
    });
    await openEditor(page);
    await page.getByLabel('絵(画像)').setInputFiles('e2e/fixtures/photo-with-gps.jpg');
    await page.getByLabel('晴れ').check();
    await page.getByLabel('文章').fill('つうしんしない');
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page.getByLabel('文章')).toHaveText('つうしんしない');
    await page.goto(`/users/${author.handle}`);
    await expect(page.locator('.notebook__page').getByText('ぺーじ2', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '前のページ' }).click();
    await expect(page.locator('.notebook__page').getByText('ぺーじ1', { exact: true })).toBeVisible();
    expect([...origins]).toEqual([new URL(String(baseURL)).origin]);
  });

  test('(C3)(ADR-0023) in the production build the ring svg is a hashed file, not a data URL, and is served as image/svg+xml', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', '本番用ビルドの配信の確認は1つのブラウザで行う');
    await page.setViewportSize({ width: 1280, height: 900 });
    const svgResponses: { url: string; status: number; type: string }[] = [];
    page.on('response', (response) => {
      if (response.url().endsWith('.svg')) {
        svgResponses.push({ url: response.url(), status: response.status(), type: response.headers()['content-type'] ?? '' });
      }
    });
    await page.goto(`${PRODUCTION_PREVIEW}/diaries/new`);
    const article = page.locator('article.diary-page');
    await expect(article).toBeVisible();
    const image = (await pageGeometry(article)).ringBackgroundImage;
    expect(image).not.toContain('data:');
    expect(image).toMatch(new RegExp(`^url\\("${PRODUCTION_PREVIEW.replaceAll('.', '\\.')}/assets/[^"]+\\.svg"\\)$`));
    await expect.poll(() => svgResponses.length).toBeGreaterThan(0);
    expect(svgResponses[0]).toMatchObject({ status: 200 });
    expect(svgResponses[0]?.type).toContain('image/svg+xml');
  });
});

// ---------------------------------------------------------------------------------------------
// US4: リングを軸に紙1枚をめくる(contracts/ui.md C18〜C30、SC-008)
// アニメーションを pause() して currentTime を指定し、途中の姿を時間に左右されずに測る。
// pause() は CSS のアニメーションしか止めず、Notebook の片付けの setTimeout(LEAF_TIMEOUT_MS = 1000ms)は止まらないため、
// page.clock で時計を止め、最後に play() と clock.runFor() で片付けを確かめる(Auditor M4)
// ---------------------------------------------------------------------------------------------

const prevButton = (page: Page) => page.getByRole('button', { name: '前のページ' });
const nextButton = (page: Page) => page.getByRole('button', { name: '次のページ' });

/** 日記が3件(1月1日〜3日)ある人のノートを、フォロワーとして開く。最新(1月3日)のページが出る */
async function openNotebook(page: Page, bodies: [string, string, string] = ['ついたち', 'ふつかめ', 'みっかめ']): Promise<{ handle: string }> {
  const author = await seedUser(uniqueHandle('nt'), 'public');
  await seedFollow(signedIn, author);
  for (const [i, body] of bodies.entries()) await seedStyledDiary(author, `2026-01-0${String(i + 1)}`, text(body));
  await page.goto(`/users/${author.handle}`);
  await expect(page.getByText(bodies[2], { exact: true })).toBeVisible();
  return author;
}

/** 時計を止める。以後 setTimeout(片付け)は clock.runFor() まで発火しない */
async function freezeClock(page: Page): Promise<void> {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 10_000));
}

interface TurnSample {
  time: number;
  frames: number;
  frame: Rect;
  paper: Rect;
  leafOffsetWidth: number;
  leafPaperWidth: number;
  originX: number;
  pitch: number;
  /** atan2(sin, cos)(度)。rotateY(θ) の行列は m11 = cos θ、m31 = sin θ(m13 = -sin θ)。perspective() は第4行だけを変えるため、これらの成分で向きまで分かる */
  angle: number;
  ring: { left: number; width: number; image: string; size: string; zIndex: string };
  copyBeforeContent: string;
  frameZIndex: string;
  overlapsFrame: boolean[];
  overlapsPaper: boolean[];
  pageOverflow: number;
  duration: number;
}

/** アニメーションを止めて currentTime を time にし、そのときの姿を測る。まだ枠がなければ null */
async function sampleTurn(page: Page, times: number[]): Promise<TurnSample[]> {
  return page.evaluate((ts) => {
    const rectOf = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
    const intersects = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const animations = document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest('.notebook__leaf'));
    const out = [];
    for (const time of ts) {
      for (const a of animations) {
        a.pause();
        a.currentTime = time;
      }
      const frame = document.querySelector('.notebook__turn') as HTMLElement;
      const paperEl = document.querySelector('.notebook__page .diary-page, .notebook__placeholder') as HTMLElement;
      const leaf = frame.querySelector('.notebook__leaf') as HTMLElement;
      const sheet: HTMLElement = leaf.querySelector<HTMLElement>('.diary-page') ?? leaf;
      const paper = paperEl.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      const style = getComputedStyle(sheet);
      const matrix = new DOMMatrix(style.transform === 'none' ? undefined : style.transform);
      const ringStyle = getComputedStyle(paperEl, '::before');
      const pitch = parseFloat(ringStyle.backgroundSize.split(' ')[1] ?? 'NaN');
      const stage = document.querySelector('.notebook__stage') as HTMLElement;
      // 紙の外にある要素(見出し・めくるボタン・いいね・コメントの行・共通のメニュー・ツールバー)
      const outside = [...document.querySelectorAll('main h1, header, nav, .notebook__page .card-reactions')].filter((el) => !stage.contains(el) || el.closest('.notebook__page'));
      const targets = outside.filter((el) => !el.closest('.diary-page'));
      out.push({
        time,
        frames: document.querySelectorAll('.notebook__turn').length,
        frame: rectOf(frameRect),
        paper: rectOf(paper),
        leafOffsetWidth: leaf.offsetWidth,
        leafPaperWidth: sheet.offsetWidth,
        originX: parseFloat(style.transformOrigin.split(' ')[0] ?? 'NaN'),
        pitch,
        angle: (Math.atan2(matrix.m31, matrix.m11) * 180) / Math.PI,
        ring: {
          left: paper.left + parseFloat(getComputedStyle(paperEl).borderLeftWidth) + parseFloat(ringStyle.left),
          width: parseFloat(ringStyle.width),
          image: ringStyle.backgroundImage,
          size: ringStyle.backgroundSize,
          zIndex: ringStyle.zIndex,
        },
        copyBeforeContent: getComputedStyle(sheet.matches('.diary-page') ? sheet : (sheet.querySelector('.diary-page') ?? sheet), '::before').content,
        frameZIndex: getComputedStyle(frame).zIndex,
        overlapsFrame: targets.map((el) => intersects(frameRect, el.getBoundingClientRect())),
        overlapsPaper: targets.map((el) => intersects(paper, el.getBoundingClientRect())),
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        duration: Number(animations[0] ? (animations[0].effect as KeyframeEffect).getTiming().duration : Number.NaN),
      });
    }
    return out;
  }, times);
}

/** 「次」「前」の途中(100・200・300ms)の姿が C20〜C25・C30 を満たすことを確かめ、最後に片付けを確かめる */
async function expectTurnMidAnimation(page: Page, direction: 'next' | 'prev', before: PageGeometry): Promise<TurnSample[]> {
  const samples = await sampleTurn(page, [100, 200, 300]);
  for (const sample of samples) {
    expect(sample.frames, 'めくりの枠は1つ').toBe(1);
    // C20: 枠 = 今の紙の外枠、めくる紙の幅 = 今の紙の外枠の幅
    for (const key of ['left', 'top', 'width', 'height'] as const) expect(Math.abs(sample.frame[key] - sample.paper[key]), `枠の ${key}`).toBeLessThanOrEqual(1);
    expect(Math.abs(sample.leafPaperWidth - sample.paper.width)).toBeLessThanOrEqual(1);
    // C21: 軸は紙の外枠の左端 + --ring-pitch × 0.35(綴じ穴の直径 --ring-pitch × 11/40 以内)
    const axisX = sample.frame.left + sample.originX;
    expect(Math.abs(axisX - (sample.paper.left + sample.pitch * 0.35))).toBeLessThanOrEqual((sample.pitch * 11) / 40);
    // C23: リング(動かない層の ::before)は動かない。写しにはリングがなく、リングは枠より手前
    expect(sample.ring.image).toBe(before.ringBackgroundImage);
    expect(sample.ring.size).toBe(before.ringBackgroundSize);
    // FR-019: めくる前のリングと同じ位置・大きさ
    expect(Math.abs(sample.ring.left - before.ring.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(sample.ring.width - before.ring.width)).toBeLessThanOrEqual(1);
    expect(sample.copyBeforeContent).toBe('none');
    expect(Number(sample.ring.zIndex)).toBeGreaterThan(Number(sample.frameZIndex));
    // C24: 紙の外の要素と、紙そのもの以上には交わらない。紙の左端より左に出ない
    expect(sample.overlapsFrame).toEqual(sample.overlapsPaper);
    expect(sample.frame.left).toBeGreaterThanOrEqual(sample.paper.left - 0.5);
    // C25: 横スクロールがない
    expect(sample.pageOverflow).toBeLessThanOrEqual(0);
    // C30: 400ms(600ms 以下)
    expect(sample.duration).toBe(400);
  }
  // C22: 角度の向き(L8: cos だけでなく sin の符号を使う)。「次」は 0 → -90 へ単調に負へ、「前」は -90 → 0 へ単調に戻る
  const angles = samples.map((x) => x.angle);
  for (const angle of angles) {
    expect(angle).toBeLessThan(0);
    expect(angle).toBeGreaterThan(-90);
  }
  const [a0 = 0, a1 = 0, a2 = 0] = angles;
  if (direction === 'next') expect(a0 > a1 && a1 > a2, `next: ${angles.join(', ')}`).toBe(true);
  else expect(a0 < a1 && a1 < a2, `prev: ${angles.join(', ')}`).toBe(true);
  return samples;
}

/** 最後に play() して動きを終わらせ、時計を進めて、枠が取り除かれることを確かめる */
async function finishTurn(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const a of document.getAnimations()) if ((a.effect as KeyframeEffect | null)?.target?.closest('.notebook__leaf')) a.play();
  });
  await page.clock.runFor(1500);
  await expect(page.locator('.notebook__turn')).toHaveCount(0);
}

test.describe('US4: the page turns around the ring axis (SC-008)', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  });

  for (const width of [1280, 360]) {
    for (const direction of ['next', 'prev'] as const) {
      test(`(C18〜C25)(C30) at ${String(width)}px, "${direction}" turns one sheet about the ring, measured at 100, 200 and 300ms`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openNotebook(page);
        // 「次」を試すため、先に1枚戻って(動きは待たずに片付けて)から測る
        if (direction === 'next') {
          await prevButton(page).click();
          await expect(page.getByText('ふつかめ', { exact: true }).first()).toBeVisible();
          await expect(page.locator('.notebook__turn')).toHaveCount(0);
        }
        const before = await pageGeometry(page.locator('.notebook__page .diary-page'));
        await freezeClock(page);
        await (direction === 'next' ? nextButton(page) : prevButton(page)).click();
        // クリックの直後に、1回の evaluate でアニメーションを止める(往復の間に 400ms が過ぎないように)。確認はそのあと
        const samples = await expectTurnMidAnimation(page, direction, before);
        expect(samples).toHaveLength(3);
        const frame = page.locator('.notebook__turn');
        await expect(frame).toHaveCount(1);
        await expect(frame).toHaveAttribute('aria-hidden', 'true');
        await expect(page.locator(`.notebook__leaf--${direction}`)).toHaveCount(1);
        await finishTurn(page);
      });
    }
  }

  test('(C26) pressing "previous" during a turn goes one more page, with a single frame', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openNotebook(page);
    await freezeClock(page);
    await prevButton(page).click();
    await expect(page.locator('.notebook__turn')).toHaveCount(1);
    await prevButton(page).click();
    await expect(page.getByText('ついたち', { exact: true }).first()).toBeVisible();
    await expect(page.locator('.notebook__turn')).toHaveCount(1);
    await expect(page.locator('.notebook__leaf')).toHaveCount(1);
    await finishTurn(page);
  });

  test('(C27) with reduced motion no frame is drawn and the neighbouring page shows at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await openNotebook(page);
    await prevButton(page).click();
    await expect(page.getByText('ふつかめ', { exact: true })).toBeVisible();
    await expect(page.locator('.notebook__turn')).toHaveCount(0);
  });

  test('(C28) a right swipe and the left arrow key turn "previous"; a left swipe and the right arrow key turn "next"', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openNotebook(page);
    const swipe = (from: number, to: number) =>
      page.locator('.notebook__stage').evaluate(
        (stage, [start, end]) => {
          const init = { pointerId: 9, pointerType: 'touch', bubbles: true, cancelable: true, isPrimary: true };
          stage.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: start, clientY: 100 }));
          stage.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: end, clientY: 100 }));
        },
        [from, to] as const,
      );
    const settle = async () => {
      await expect(page.locator('.notebook__turn')).toHaveCount(1);
      await page.evaluate(() => {
        for (const a of document.getAnimations()) a.finish();
      });
      await expect(page.locator('.notebook__turn')).toHaveCount(0);
    };
    await swipe(100, 300);
    await expect(page.locator('.notebook__leaf--prev')).toHaveCount(1);
    await settle();
    await swipe(300, 100);
    await expect(page.locator('.notebook__leaf--next')).toHaveCount(1);
    await settle();
    await page.locator('.notebook__controls button').first().focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.notebook__leaf--prev')).toHaveCount(1);
    await settle();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.notebook__leaf--next')).toHaveCount(1);
    await settle();
  });

  test('(Edge cases) between a one-line diary, a 400-character diary and a picture diary the box and the clearances hold', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const author = await seedUser(uniqueHandle('ne'), 'public');
    await seedFollow(signedIn, author);
    await seedStyledDiary(author, '2026-01-01', { style: 'line', body: 'いちぎょう' });
    await seedStyledDiary(author, '2026-01-02', text('あ'.repeat(400)));
    await seedDiary(author, '2026-01-03', { body: 'えにっき', weather: 'sunny' });
    await page.goto(`/users/${author.handle}`);
    await expect(page.getByLabel('文章')).toHaveText('えにっき');
    for (const [direction, expectedText] of [['prev', 'あ'.repeat(400)], ['prev', 'いちぎょう'], ['next', 'あ'.repeat(400)]] as const) {
      const before = await pageGeometry(page.locator('.notebook__page .diary-page'));
      await freezeClock(page);
      await (direction === 'next' ? nextButton(page) : prevButton(page)).click();
      await expect(page.locator('.notebook__turn')).toHaveCount(1);
      const samples = await sampleTurn(page, [200]);
      const [sample] = samples;
      for (const key of ['left', 'top', 'width', 'height'] as const) expect(Math.abs((sample?.frame[key] ?? 0) - (sample?.paper[key] ?? 99999))).toBeLessThanOrEqual(1);
      expect(sample?.overlapsFrame).toEqual(sample?.overlapsPaper);
      expect(sample?.pageOverflow).toBeLessThanOrEqual(0);
      expect(before.page.height).toBeGreaterThan(0);
      await finishTurn(page);
      await expect(page.locator('.notebook__page .ruled-text')).toHaveText(expectedText);
      await page.clock.resume();
    }
  });
});
