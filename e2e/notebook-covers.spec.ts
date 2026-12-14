// 027: 日記帳の表紙と裏表紙(みんなの日記の表紙の一覧、表紙・裏表紙までめくる、矢印のボタン)
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext } from '@playwright/test';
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
