// 027: 日記帳の表紙と裏表紙(みんなの日記の表紙の一覧、表紙・裏表紙までめくる、矢印のボタン)
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import sharp from 'sharp';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedTextDiaries, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

// 対象は Chromium と WebKit(023 と同じ)
test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

const ORIGIN = 'https://localhost:5173';
const jan = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
const bodyOf = (date: string) => `ぺーじ ${date}`;
const BOARD = 'rgb(79, 116, 160)';

type World = { a: SeededUser; b: SeededUser; c: SeededUser };

/** A(閲覧者)が承認済みでフォローする B(日記 1月1日〜3日)と C(最新 1月5日)。A 自身にも日記がある */
async function seedWorld(): Promise<World> {
  const a = await seedUser(uniqueHandle('ca'), 'public');
  const b = await seedUser(uniqueHandle('cb'), 'public');
  const c = await seedUser(uniqueHandle('cc'), 'public');
  await seedFollow(a, b);
  await seedFollow(a, c);
  await seedTextDiaries(b, [jan(1), jan(2), jan(3)], bodyOf);
  await seedTextDiaries(c, [jan(5)], bodyOf);
  await seedTextDiaries(a, [jan(4)], bodyOf);
  return { a, b, c };
}

async function readerPage(
  browser: Browser,
  reader: SeededUser,
  options: { viewport?: { width: number; height: number }; hasTouch?: boolean; deviceScaleFactor?: number; colorScheme?: 'dark' | 'light' } = {},
) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, ...options });
  await signInAs(context, reader);
  return { context, page: await context.newPage() };
}

async function uploadAvatar(context: BrowserContext, user: SeededUser): Promise<void> {
  await signInAs(context, user);
  const buffer = await sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 220, g: 20, b: 20 } } }).png().toBuffer();
  const res = await context.request.put('/api/v1/me/avatar', { multipart: { image: { name: 'avatar.png', mimeType: 'image/png', buffer } }, headers: { origin: ORIGIN } });
  expect(res.status()).toBe(204);
}

test.describe('US1: the feed shows ring-notebook covers', () => {
  test('lists the covers newest first with the board, ring, corners and label (US1-1、US1-2、US1-3、US1-4)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.goto('/feed');
      const covers = page.getByRole('link', { name: /さんのノート 最新/ });
      await expect(covers).toHaveCount(2);
      await expect(covers.nth(0)).toHaveAccessibleName(new RegExp(`^${w.c.handle}さんのノート 最新 2026年1月5日`));
      await expect(covers.nth(1)).toHaveAccessibleName(new RegExp(`^${w.b.handle}さんのノート 最新 2026年1月3日`));
      // A 本人の表紙はない
      await expect(page.getByRole('link', { name: new RegExp(`^${w.a.handle}さんのノート`) })).toHaveCount(0);
      const board = covers.first().locator('.cover-board--front');
      await expect(board).toHaveCSS('background-color', BOARD);
      await expect(board).toHaveCSS('border-top-left-radius', '8px');
      const ring = await board.evaluate((el) => getComputedStyle(el, '::before').backgroundImage);
      expect(ring).toContain('notebook-ring');
      await expect(covers.first().locator('.cover-board__label')).toHaveCSS('background-color', 'rgb(255, 253, 243)');
      await expect(covers.first().locator('.cover-board__label')).toContainText(`${w.c.handle}さんのノート`);
      await expect(covers.first().locator('.cover-board__label')).toContainText('最新 2026年1月5日');
      // 本文・件数・いいねは表紙にない
      await expect(page.getByText('ぺーじ')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^いいね/ })).toHaveCount(0);
      // Tab でフォーカスし、Enter でそのノートの最新のページが開く
      await tabTo(page, new RegExp(`^${w.c.handle}さんのノート`), 'link');
      await expect(covers.first()).toBeFocused();
      await tabTo(page, new RegExp(`^${w.b.handle}さんのノート`), 'link');
      await expect(covers.nth(1)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/users/${w.b.handle}$`));
      await expect(page.locator('.notebook__page').getByText(bodyOf(jan(3)), { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  for (const view of [
    { name: '360px', viewport: { width: 360, height: 740 }, deviceScaleFactor: 1, columns: 2 },
    { name: '200% zoom', viewport: { width: 640, height: 740 }, deviceScaleFactor: 2, columns: 0 },
  ]) {
    test(`has no horizontal scroll and keeps the label inside the board at ${view.name} (US1-5、FR-008)`, async ({ browser }) => {
      const w = await seedWorld();
      const { context, page } = await readerPage(browser, w.a, view);
      try {
        await page.goto('/feed');
        await expect(page.locator('.cover-board--front')).toHaveCount(2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        for (const board of await page.locator('.cover-board--front').all()) {
          const geometry = await board.evaluate((el) => {
            const b = el.getBoundingClientRect();
            const label = (el.querySelector('.cover-board__label') as HTMLElement).getBoundingClientRect();
            const before = getComputedStyle(el, '::before');
            const ringRight = b.left + parseFloat(getComputedStyle(el).borderLeftWidth) + parseFloat(before.left) + parseFloat(before.width);
            return { b: { left: b.left, right: b.right, top: b.top, bottom: b.bottom }, label: { left: label.left, right: label.right, top: label.top, bottom: label.bottom }, ringRight };
          });
          expect(geometry.label.left).toBeGreaterThanOrEqual(geometry.b.left);
          expect(geometry.label.right).toBeLessThanOrEqual(geometry.b.right);
          expect(geometry.label.top).toBeGreaterThanOrEqual(geometry.b.top);
          expect(geometry.label.bottom).toBeLessThanOrEqual(geometry.b.bottom);
          // リングの領域と交わらない
          expect(geometry.label.left).toBeGreaterThanOrEqual(geometry.ringRight);
        }
        if (view.columns) {
          const lefts = await page.locator('.cover-board--front').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
          expect(new Set(lefts).size).toBe(1); // 2冊が同じ行に並ぶ(2列)
        }
      } finally {
        await context.close();
      }
    });
  }

  test('has no serious accessibility violations in dark mode, including color contrast (US1-6、FR-007a)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, { colorScheme: 'dark' });
    try {
      await page.goto('/feed');
      await expect(page.locator('.cover-board--front')).toHaveCount(2);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('keeps the label text and the link usable when the profile image fails to load (Edge Cases)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await uploadAvatar(context, w.c);
      await signInAs(context, w.a);
      await page.route('**/api/v1/users/*/avatar*', (route) => route.abort());
      await page.goto('/feed');
      const cover = page.getByRole('link', { name: new RegExp(`^${w.c.handle}さんのノート 最新`) });
      await expect(cover.locator('.cover-board__label')).toContainText(`${w.c.handle}さんのノート`);
      await cover.click();
      await expect(page).toHaveURL(new RegExp(`/users/${w.c.handle}$`));
    } finally {
      await context.close();
    }
  });

  test('keeps the label text and the link usable when the ring image fails to load (Edge Cases)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.route('**/notebook-ring*', (route) => route.abort());
      await page.goto('/feed');
      const cover = page.getByRole('link', { name: new RegExp(`^${w.b.handle}さんのノート 最新`) });
      await expect(cover.locator('.cover-board__label')).toContainText('最新 2026年1月3日');
      await cover.click();
      await expect(page).toHaveURL(new RegExp(`/users/${w.b.handle}$`));
    } finally {
      await context.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
// US2・US3: 最初のページから表紙へ、最後のページから裏表紙へめくる
// ---------------------------------------------------------------------------------------------

const prev = (page: Page) => page.getByRole('button', { name: '前のページ' });
const next = (page: Page) => page.getByRole('button', { name: '次のページ' });
const shows = (page: Page, date: string) => expect(page.locator('.notebook__page').getByText(bodyOf(date), { exact: true })).toBeVisible();
const frontCover = (page: Page) => page.locator('.notebook__page .cover-board--front');
const backCover = (page: Page) => page.locator('.notebook__page .cover-board--back');
// 029 FR-019 による仕様変更: 自分のノートは、今日の日記がなければ今日のページで開く(seed の日記は今日の日記ではない)
const todayHeading = (page: Page) => page.getByRole('heading', { name: '今日の日記を書く' });
const live = (page: Page) => page.locator('[aria-live="polite"]');

/** タッチのスワイプ(Pointer Events)を、ノートのページの領域へ送る */
async function swipe(page: Page, from: [number, number], to: [number, number]) {
  await page.locator('.notebook__stage').evaluate(
    (stage, [start, end]) => {
      const init = { pointerId: 7, pointerType: 'touch', bubbles: true, cancelable: true, isPrimary: true };
      stage.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: start[0], clientY: start[1] }));
      stage.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: end[0], clientY: end[1] }));
    },
    [from, to] as const,
  );
}

/** めくりの動きが終わるまで待つ(アニメーションを終わらせる) */
async function settle(page: Page) {
  await page.evaluate(() => {
    for (const a of document.getAnimations()) a.finish();
  });
  await expect(page.locator('.notebook__turn')).toHaveCount(0);
}

test.describe('US2: flip to the front cover', () => {
  test('reaches the front cover from January 1 by button, ArrowLeft and a right swipe, and cannot go further (US2-1〜US2-4)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, { hasTouch: true });
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      await prev(page).click();
      await prev(page).click();
      await shows(page, jan(1));
      // 前のページで表紙
      await prev(page).click();
      await expect(frontCover(page)).toBeVisible();
      await expect(frontCover(page).locator('.cover-board__label')).toContainText(`${w.b.handle}さんのノート`);
      await expect(frontCover(page).locator('.cover-board__label')).toContainText('最新 2026年1月3日');
      await expect(prev(page)).toBeDisabled();
      await expect(live(page)).toContainText('表紙');
      await expect(live(page)).toContainText('これより前のページはありません');
      // ← では先へ進まない
      await page.keyboard.press('ArrowLeft');
      await expect(frontCover(page)).toBeVisible();
      // 次のページ・→・左へのスワイプで 1月1日へ戻る
      await next(page).click();
      await shows(page, jan(1));
      await page.keyboard.press('ArrowLeft');
      await expect(frontCover(page)).toBeVisible();
      await page.keyboard.press('ArrowRight');
      await shows(page, jan(1));
      await swipe(page, [100, 200], [200, 210]);
      await expect(frontCover(page)).toBeVisible();
      await swipe(page, [200, 200], [100, 200]);
      await shows(page, jan(1));
    } finally {
      await context.close();
    }
  });

  test('turns the front cover about the ring axis without moving the ring or leaving the notebook (FR-016)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      await prev(page).click();
      await settle(page);
      await prev(page).click();
      await settle(page);
      await shows(page, jan(1));
      const ringBefore = await page.locator('.notebook__page .diary-page').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top };
      });
      await prev(page).click();
      const samples = await page.evaluate(() => {
        const animations = document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest('.notebook__leaf'));
        const out = [];
        for (const time of [100, 200, 300]) {
          for (const a of animations) {
            a.pause();
            a.currentTime = time;
          }
          const frame = document.querySelector('.notebook__turn') as HTMLElement;
          const region = document.querySelector('.notebook') as HTMLElement;
          const copy = frame.querySelector('.notebook__leaf .cover-board') as HTMLElement;
          const board = document.querySelector('.notebook__page .cover-board') as HTMLElement;
          const f = frame.getBoundingClientRect();
          const r = region.getBoundingClientRect();
          const b = board.getBoundingClientRect();
          const matrix = new DOMMatrix(getComputedStyle(copy).transform);
          out.push({
            frames: document.querySelectorAll('.notebook__turn').length,
            hasCopy: Boolean(copy),
            copyRing: getComputedStyle(copy, '::before').content,
            boardRing: getComputedStyle(board, '::before').backgroundImage,
            axisX: f.left + parseFloat(getComputedStyle(copy).transformOrigin.split(' ')[0] ?? 'NaN'),
            boardLeft: b.left,
            pitch: parseFloat(getComputedStyle(board, '::before').backgroundSize.split(' ')[1] ?? 'NaN'),
            insideRegion: f.left >= r.left - 0.5 && f.right <= r.right + 0.5,
            angle: (Math.atan2(matrix.m31, matrix.m11) * 180) / Math.PI,
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          });
        }
        return out;
      });
      for (const sample of samples) {
        expect(sample.frames).toBe(1);
        expect(sample.hasCopy).toBe(true);
        expect(sample.copyRing).toBe('none');
        expect(sample.boardRing).toContain('notebook-ring');
        expect(Math.abs(sample.axisX - (sample.boardLeft + sample.pitch * 0.35))).toBeLessThanOrEqual((sample.pitch * 11) / 40);
        expect(sample.insideRegion).toBe(true);
        expect(sample.overflow).toBeLessThanOrEqual(0);
      }
      // 「前」は -90 → 0 へ戻る(角度は単調に 0 へ)
      const angles = samples.map((x) => x.angle);
      expect(angles[0] ?? 0).toBeLessThan(angles[1] ?? 0);
      expect(angles[1] ?? 0).toBeLessThan(angles[2] ?? 0);
      expect(ringBefore.left).toBeGreaterThan(0);
      await settle(page);
      await expect(frontCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('draws no frame when motion is reduced (US2-5)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      for (let i = 0; i < 3; i++) await prev(page).click();
      await expect(frontCover(page)).toBeVisible();
      await expect(page.locator('.notebook__turn')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('shows no cover and offers a retry when the older page fails to load (US2-6、SC-005)', async ({ browser }) => {
    const author = await seedUser(uniqueHandle('cz'), 'public');
    const reader = await seedUser(uniqueHandle('cr'), 'public');
    await seedFollow(reader, author);
    await seedTextDiaries(author, Array.from({ length: 30 }, (_, i) => jan(i + 1)), bodyOf);
    const { context, page } = await readerPage(browser, reader);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.route('**/notebook?before=*', (route) => route.fulfill({ status: 500, contentType: 'application/problem+json', body: JSON.stringify({ type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 }) }));
      await page.goto(`/users/${author.handle}?date=${jan(15)}`);
      await shows(page, jan(15));
      for (let i = 0; i < 40; i++) {
        if (await page.getByRole('alert').isVisible()) break;
        if (await prev(page).isEnabled()) await prev(page).click();
        else await page.waitForTimeout(100);
      }
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.getByRole('button', { name: '再試行' })).toBeVisible();
      await expect(page.locator('.cover-board')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('shows the same view on reload, back and forward (FR-017)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      for (let i = 0; i < 3; i++) await prev(page).click();
      await expect(page).toHaveURL(new RegExp(`\\?cover=front$`));
      await page.reload();
      await expect(frontCover(page)).toBeVisible();
      await expect(frontCover(page).locator('.cover-board__label')).toContainText('最新 2026年1月3日');
      await page.goto(`/users/${w.b.handle}?date=${jan(2)}`);
      await shows(page, jan(2));
      await page.goBack();
      await expect(frontCover(page)).toBeVisible();
      await page.goForward();
      await shows(page, jan(2));
      // 不正な指定は、要求せずに開けないと伝える
      await page.goto(`/users/${w.b.handle}?cover=FRONT`);
      await expect(page.getByText('このページは開けません。日記がないか、閲覧できません。')).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('works the same in my own notebook (FR-024)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.a.handle}`);
      // 029 FR-014・FR-019 による仕様変更: 今日のページで開く。「前のページ」で 1月4日、表紙、…。1月4日から「次のページ」で今日のページ、もう1回で裏表紙
      await expect(todayHeading(page)).toBeVisible();
      await prev(page).click();
      await shows(page, jan(4));
      await prev(page).click();
      await expect(frontCover(page)).toBeVisible();
      await expect(prev(page)).toBeDisabled();
      await next(page).click();
      await shows(page, jan(4));
      await next(page).click();
      await expect(todayHeading(page)).toBeVisible();
      await next(page).click();
      await expect(backCover(page)).toBeVisible();
      await expect(next(page)).toBeDisabled();
    } finally {
      await context.close();
    }
  });
});

test.describe('US3: flip to the back cover', () => {
  test('reaches the back cover from January 3 by button, ArrowRight and a left swipe, and cannot go further (US3-1〜US3-5)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, { hasTouch: true });
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      await next(page).click();
      await expect(backCover(page)).toBeVisible();
      // 利用者の情報・日記の内容がない。表紙と同じ板の色とリング
      await expect(backCover(page)).toHaveText('');
      await expect(backCover(page)).toHaveCSS('background-color', BOARD);
      expect(await backCover(page).evaluate((el) => getComputedStyle(el, '::before').backgroundImage)).toContain('notebook-ring');
      await expect(next(page)).toBeDisabled();
      await expect(live(page)).toContainText('裏表紙');
      await page.keyboard.press('ArrowRight');
      await expect(backCover(page)).toBeVisible();
      await prev(page).click();
      await shows(page, jan(3));
      await page.keyboard.press('ArrowRight');
      await expect(backCover(page)).toBeVisible();
      await page.keyboard.press('ArrowLeft');
      await shows(page, jan(3));
      await swipe(page, [200, 200], [100, 200]);
      await expect(backCover(page)).toBeVisible();
      await swipe(page, [100, 200], [200, 210]);
      await shows(page, jan(3));
      await expect(page).toHaveURL(new RegExp(`\\?date=${jan(3)}$`));
      await next(page).click();
      await expect(page).toHaveURL(new RegExp(`\\?cover=back$`));
    } finally {
      await context.close();
    }
  });

  test('turns the last page toward the back cover about the ring axis (FR-016)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      await next(page).click();
      const samples = await page.evaluate(() => {
        const animations = document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest('.notebook__leaf'));
        const out = [];
        for (const time of [100, 200, 300]) {
          for (const a of animations) {
            a.pause();
            a.currentTime = time;
          }
          const frame = document.querySelector('.notebook__turn') as HTMLElement;
          const region = document.querySelector('.notebook') as HTMLElement;
          const board = document.querySelector('.notebook__page .cover-board--back') as HTMLElement;
          const leaf = frame.querySelector('.notebook__leaf .diary-page') as HTMLElement;
          const f = frame.getBoundingClientRect();
          const r = region.getBoundingClientRect();
          const b = board.getBoundingClientRect();
          const matrix = new DOMMatrix(getComputedStyle(leaf).transform);
          out.push({
            frames: document.querySelectorAll('.notebook__turn').length,
            ring: getComputedStyle(board, '::before').backgroundImage,
            axisX: f.left + parseFloat(getComputedStyle(leaf).transformOrigin.split(' ')[0] ?? 'NaN'),
            boardLeft: b.left,
            pitch: parseFloat(getComputedStyle(board, '::before').backgroundSize.split(' ')[1] ?? 'NaN'),
            insideRegion: f.left >= r.left - 0.5 && f.right <= r.right + 0.5,
            angle: (Math.atan2(matrix.m31, matrix.m11) * 180) / Math.PI,
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          });
        }
        return out;
      });
      for (const sample of samples) {
        expect(sample.frames).toBe(1);
        expect(sample.ring).toContain('notebook-ring');
        expect(Math.abs(sample.axisX - (sample.boardLeft + sample.pitch * 0.35))).toBeLessThanOrEqual((sample.pitch * 11) / 40);
        expect(sample.insideRegion).toBe(true);
        expect(sample.overflow).toBeLessThanOrEqual(0);
      }
      // 「次」は 0 → -90 へ負の向きに進む
      const angles = samples.map((x) => x.angle);
      expect(angles[0] ?? 0).toBeGreaterThan(angles[1] ?? 0);
      expect(angles[1] ?? 0).toBeGreaterThan(angles[2] ?? 0);
      await settle(page);
      await expect(backCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('shows no back cover when the newer page fails to load (SC-005)', async ({ browser }) => {
    const author = await seedUser(uniqueHandle('cy'), 'public');
    const reader = await seedUser(uniqueHandle('cq'), 'public');
    await seedFollow(reader, author);
    await seedTextDiaries(author, Array.from({ length: 30 }, (_, i) => jan(i + 1)), bodyOf);
    const { context, page } = await readerPage(browser, reader);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.route('**/notebook?after=*', (route) => route.fulfill({ status: 500, contentType: 'application/problem+json', body: JSON.stringify({ type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 }) }));
      await page.goto(`/users/${author.handle}?date=${jan(15)}`);
      await shows(page, jan(15));
      for (let i = 0; i < 40; i++) {
        if (await page.getByRole('alert').isVisible()) break;
        if (await next(page).isEnabled()) await next(page).click();
        else await page.waitForTimeout(100);
      }
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.locator('.cover-board')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('goes front cover, the diary, back cover for a notebook of one diary (Edge Cases)', async ({ browser }) => {
    const author = await seedUser(uniqueHandle('c1'), 'public');
    const reader = await seedUser(uniqueHandle('c1r'), 'public');
    await seedFollow(reader, author);
    await seedTextDiaries(author, [jan(7)], bodyOf);
    const { context, page } = await readerPage(browser, reader);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${author.handle}`);
      await shows(page, jan(7));
      await prev(page).click();
      await expect(frontCover(page)).toBeVisible();
      await expect(prev(page)).toBeDisabled();
      await next(page).click();
      await shows(page, jan(7));
      await next(page).click();
      await expect(backCover(page)).toBeVisible();
      await expect(next(page)).toBeDisabled();
    } finally {
      await context.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
// US4: 矢印のボタン
// ---------------------------------------------------------------------------------------------

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number };
const boxOf = (page: Page, selector: string, nth = 0) =>
  page.locator(selector).nth(nth).evaluate((el): Box => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  });
const intersects = (a: Box, b: Box) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

test.describe('US4: arrow buttons above the page', () => {
  // 028 FR-001 による仕様変更(027 US4-1・FR-022・FR-023 の置き換え): 矢印の行は2つのボタンから、
  // 「表紙へ」「前のページ」……「次のページ」「裏表紙へ」の4つになった。行の左端は「表紙へ」、右端は「裏表紙へ」。
  // 4つが1行で、紙・表紙・裏表紙と交わらないことは変えていない
  test('places a single row of four arrows between the header and the page, the cover button at the left end and the back cover button at the right end (US4-1、FR-022、FR-023、028 FR-001)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, { viewport: { width: 1280, height: 900 } });
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      // 046 FR-013 による仕様変更: 相手のページの上部の header.user-header(プロフィール画像・ニックネーム・ID)をなくした。
      // 「矢印の行が header の下にある」確認は、header がないことと、矢印の行の上に画像・「ID:」の文字がないことの確認に置き換える。矢印と紙・表紙が交わらない確認は変えない
      await expect(page.locator('header.user-header')).toHaveCount(0);
      await expect(page.getByText(/^ID: /)).toHaveCount(0);
      const nav = await boxOf(page, '.notebook__controls');
      const frontButton = await boxOf(page, '.notebook__arrow--front');
      const prevBox = await boxOf(page, '.notebook__arrow--prev');
      const nextBox = await boxOf(page, '.notebook__arrow--next');
      const backButton = await boxOf(page, '.notebook__arrow--back');
      const paper = await boxOf(page, '.notebook__page .diary-page');
      expect(nav.bottom).toBeLessThanOrEqual(paper.top + 0.5);
      // 1行: 4つのボタンの縦の位置が同じ。左端から「表紙へ」「前のページ」、右端から「裏表紙へ」「次のページ」
      const row = [frontButton, prevBox, nextBox, backButton];
      for (const box of row) expect(Math.abs(box.top - frontButton.top)).toBeLessThanOrEqual(1);
      expect(frontButton.left).toBeLessThan(prevBox.left);
      expect(prevBox.left).toBeLessThan(nextBox.left);
      expect(nextBox.left).toBeLessThan(backButton.left);
      expect(Math.abs(frontButton.left - nav.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(backButton.right - nav.right)).toBeLessThanOrEqual(1);
      for (const box of row) expect(intersects(box, paper)).toBe(false);
      // 表紙・裏表紙とも交わらない
      await next(page).click();
      const back = await boxOf(page, '.notebook__page .cover-board--back');
      for (const box of row) expect(intersects(box, back)).toBe(false);
      await prev(page).click();
      await prev(page).click();
      await prev(page).click();
      await prev(page).click();
      const frontBox = await boxOf(page, '.notebook__page .cover-board--front');
      for (const box of row) expect(intersects(box, frontBox)).toBe(false);
    } finally {
      await context.close();
    }
  });

  test('flips with the left and right arrows and is operable by keyboard with a visible focus and the right names (US4-2、US4-3)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      await prev(page).click();
      await shows(page, jan(2));
      await next(page).click();
      await shows(page, jan(3));
      await tabTo(page, '前のページ', 'button');
      await expect(prev(page)).toBeFocused();
      const outline = await prev(page).evaluate((el) => {
        const style = getComputedStyle(el);
        return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
      });
      expect(outline.style).not.toBe('none');
      expect(outline.width).toBeGreaterThan(0);
      await page.keyboard.press('Enter');
      await shows(page, jan(2));
      await tabTo(page, '次のページ', 'button');
      await expect(next(page)).toBeFocused();
      await expect(prev(page)).toHaveAccessibleName('前のページ');
      await expect(next(page)).toHaveAccessibleName('次のページ');
    } finally {
      await context.close();
    }
  });

  for (const view of [
    { name: '360px', viewport: { width: 360, height: 740 }, deviceScaleFactor: 1 },
    { name: '200% zoom', viewport: { width: 640, height: 740 }, deviceScaleFactor: 2 },
  ]) {
    test(`keeps the arrows at least 44px and clear of the page contents at ${view.name} (US4-4、FR-021、FR-022)`, async ({ browser }) => {
      const w = await seedWorld();
      const { context, page } = await readerPage(browser, w.a, view);
      try {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(`/users/${w.b.handle}`);
        await shows(page, jan(3));
        const boxes = [await boxOf(page, '.notebook__arrow--prev'), await boxOf(page, '.notebook__arrow--next')];
        for (const box of boxes) {
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
        // 044 FR-007・research.md §7 による仕様変更(E9): .like-button は列の中では display: contents で大きさを持たない(0×0 で何も確かめずに通ってしまう)ため、
        // 実際に押せる・見える「♡ 件数」(ボタンまたは操作できない表示)と「いいねした人」の範囲が、めくる矢印と重ならないことを確かめる
        const contents = await page.locator('.notebook__page').evaluate((root) =>
          [...root.querySelectorAll('.diary-page__meta, .diary-page__body, .diary-page__picture, .diary-page__heading, .card-reactions, .like-button__toggle, .like-count, .likers-link')].map((el) => {
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          }),
        );
        for (const box of boxes) for (const content of contents) expect(intersects(box, content)).toBe(false);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      } finally {
        await context.close();
      }
    });
  }

  test('draws a disabled arrow with a dashed border and lower opacity (FR-021)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      await expect(next(page)).toBeEnabled();
      await next(page).click();
      await expect(next(page)).toBeDisabled();
      await expect(next(page)).toHaveCSS('border-top-style', 'dashed');
      expect(Number(await next(page).evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(1);
      await expect(prev(page)).toHaveCSS('border-top-style', 'solid');
    } finally {
      await context.close();
    }
  });

  test('keeps the turning frame clear of the arrows (FR-022)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      const buttons = [await boxOf(page, '.notebook__arrow--prev'), await boxOf(page, '.notebook__arrow--next')];
      await prev(page).click();
      const frames = await page.evaluate(() => {
        const out = [];
        const animations = document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest('.notebook__leaf'));
        for (const time of [100, 200, 300]) {
          for (const a of animations) {
            a.pause();
            a.currentTime = time;
          }
          const r = (document.querySelector('.notebook__turn') as HTMLElement).getBoundingClientRect();
          out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
        }
        return out;
      });
      for (const frame of frames) for (const button of buttons) expect(intersects(frame, button)).toBe(false);
      await settle(page);
    } finally {
      await context.close();
    }
  });

  test('shows the same arrows, front cover and back cover in my own notebook from the toolbar (US4-5、FR-024)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/calendar');
      await page.getByRole('link', { name: '自分の日記' }).click();
      await expect(page).toHaveURL(`/users/${w.a.handle}`);
      // 029 FR-014・FR-019 による仕様変更: 今日のページで開く。ボタンが4つであることは残し、表紙・裏表紙の確認は今日のページを通る手順にする
      await expect(todayHeading(page)).toBeVisible();
      // 028 FR-001 による仕様変更: 矢印の行のボタンは 2つから 4つ(表紙へ・前のページ・次のページ・裏表紙へ)
      await expect(page.locator('.notebook__controls .notebook__arrow')).toHaveCount(4);
      await prev(page).click();
      await shows(page, jan(4));
      await prev(page).click();
      await expect(frontCover(page)).toBeVisible();
      await next(page).click();
      await next(page).click();
      await expect(todayHeading(page)).toBeVisible();
      await next(page).click();
      await expect(backCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
// プライバシー(FR-025、FR-026、FR-028、SC-007)
// ---------------------------------------------------------------------------------------------

test.describe('privacy of the covers', () => {
  test('leaves nothing in the device storage, sends no request to another origin and writes no name or date to the console (FR-025、FR-028)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      const outside: string[] = [];
      const logged: string[] = [];
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.origin !== ORIGIN && url.protocol.startsWith('http')) outside.push(request.url());
      });
      page.on('console', (message) => logged.push(message.text()));
      page.on('pageerror', (error) => logged.push(error.message));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/feed');
      await page.getByRole('link', { name: new RegExp(`^${w.b.handle}さんのノート`) }).click();
      await shows(page, jan(3));
      await next(page).click();
      await expect(backCover(page)).toBeVisible();
      for (let i = 0; i < 4; i++) await prev(page).click();
      await expect(frontCover(page)).toBeVisible();

      const stored = await page.evaluate(async () => {
        const dump: string[] = [];
        for (const storage of [localStorage, sessionStorage]) for (let i = 0; i < storage.length; i++) dump.push(`${storage.key(i) ?? ''}=${storage.getItem(storage.key(i) ?? '') ?? ''}`);
        dump.push(JSON.stringify(history.state));
        for (const db of await indexedDB.databases()) dump.push(`idb:${db.name ?? ''}`);
        for (const name of await caches.keys()) {
          dump.push(`cache:${name}`);
          for (const request of await (await caches.open(name)).keys()) dump.push(request.url);
        }
        return dump.join('\n');
      });
      expect(stored).not.toMatch(/ぺーじ|2026-01/);
      expect(stored).not.toContain(w.b.handle);
      expect(outside).toEqual([]);
      // 表紙・裏表紙までめくる間、コンソールにニックネーム(ID)・日付を出さない(FR-028)
      for (const line of logged) {
        expect(line).not.toContain(w.b.handle);
        expect(line).not.toMatch(/2026-01|2026年1月/);
      }
    } finally {
      await context.close();
    }
  });

  test('the notebook responses used for the covers carry no counts, date lists or people the reader cannot see (FR-026、SC-007)', async ({ browser }) => {
    const w = await seedWorld();
    const hidden = await seedUser(uniqueHandle('ch'), 'private');
    await seedTextDiaries(hidden, [jan(2), jan(9)], (date) => `ひみつ ${date}`);
    const { context, page } = await readerPage(browser, w.a);
    try {
      const bodies: string[] = [];
      page.on('response', (res) => {
        if (/\/api\/v1\/users\/[^/]+\/notebook/.test(res.url())) void res.text().then((text) => bodies.push(text));
      });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}?cover=front`);
      await expect(frontCover(page)).toBeVisible();
      await page.goto(`/users/${w.b.handle}?cover=back`);
      await expect(backCover(page)).toBeVisible();
      await expect.poll(() => bodies.length).toBeGreaterThanOrEqual(2);
      for (const text of bodies) {
        const json = JSON.parse(text) as Record<string, unknown>;
        // 応答の項目は、日記・端の印・最新の日付だけ(件数・日付の一覧はない)
        // 035 FR-001 による仕様変更: 表紙の飾り(coverDecorations)が項目に加わる。ほかの項目は増やさない
        // 038 FR-007 による仕様変更: 裏表紙の飾り(backCoverDecorations)が項目に加わる。ほかの項目は増やさない
        expect(Object.keys(json).sort()).toEqual(['backCoverDecorations', 'coverDecorations', 'hasNewer', 'hasOlder', 'items', 'latestDate']);
        expect(text).not.toContain(hidden.handle);
        expect(text).not.toContain('ひみつ');
        expect(text).not.toContain(w.c.handle);
        expect(text).not.toContain(w.a.handle);
      }
    } finally {
      await context.close();
    }
  });
});
