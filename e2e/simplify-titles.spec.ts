// 046: 画面の見出しを簡素にし、スマートフォンでは小さくする。戻るアイコン・相手のページの上部
import { expect, test } from './helpers/test.ts';
import type { Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-26';
const viewPath = (owner: SeededUser) => `/users/${owner.handle}/diaries/${DATE}`;

/** 公開中の A(日記1件)と、承認済みのフォロワー B。B でログインする */
async function seedWorld(context: Parameters<typeof signInAs>[0], as: 'owner' | 'follower') {
  const owner = await seedUser(uniqueHandle('stto'), 'public');
  const follower = await seedUser(uniqueHandle('sttf'), 'private');
  await seedFollow(follower, owner);
  await seedStyledDiary(owner, DATE, { style: 'text', body: 'みじかい にっき', weather: 'sunny' });
  await signInAs(context, as === 'owner' ? owner : follower);
  return { owner, follower };
}

async function expectDiaryAfterHeading(page: Page) {
  // US1-5: 読み上げの順は DOM の順。h1 → 日記
  const order = await page.evaluate(() => {
    const h1 = document.querySelector('h1');
    const diary = document.querySelector('.diary-page');
    return h1 !== null && diary !== null ? h1.compareDocumentPosition(diary) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
  });
  expect(order).toBeTruthy();
}

test.describe('US1: the likes and comments page headings', () => {
  for (const [kind, text] of [
    ['likes', 'いいね'],
    ['comments', 'コメント'],
  ] as const) {
    test(`shows only "${text}" as the heading on someone else's diary (US1-1, US1-2)`, async ({ context, page }) => {
      const { owner } = await seedWorld(context, 'follower');
      await page.goto(`${viewPath(owner)}/${kind}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text);
      await expect(page.locator('.diary-page__nickname')).toContainText(owner.handle);
      await expect(page.locator('.diary-page h2')).toContainText('2026年11月26日');
      await expectDiaryAfterHeading(page);
    });

    test(`shows only "${text}" as the heading on your own diary (US1-3)`, async ({ context, page }) => {
      const { owner } = await seedWorld(context, 'owner');
      await page.goto(`${viewPath(owner)}/${kind}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text);
      await expect(page.locator('.diary-page h2')).toContainText('2026年11月26日');
      await expectDiaryAfterHeading(page);
    });
  }
});

// US2: スマートフォンの幅(480px 以下)でだけ、ページの見出し(h1)を小さくする。見た目の調整の確認
test.describe('US2: the heading size on a narrow screen', () => {
  const fontSizeOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontSize);

  /** 見出しを持つ画面。calendar は、もともと PC でも 1.25rem */
  async function screens(context: Parameters<typeof signInAs>[0]) {
    const { owner, follower } = await seedWorld(context, 'follower');
    return [
      { name: 'feed', path: '/feed', desktop: '32px' },
      { name: 'favorites', path: '/favorites', desktop: '32px' },
      { name: 'search', path: '/search', desktop: '32px' },
      { name: 'reactions', path: '/reactions', desktop: '32px' },
      { name: 'connections', path: '/connections', desktop: '32px' },
      { name: 'profile', path: '/profile', desktop: '32px' },
      // 日付のみんなの日記は、自分のページだけ開ける。日記がない日でも見出しはある
      { name: 'friends', path: `/users/${follower.handle}/diaries/${DATE}/friends`, desktop: '32px' },
      { name: 'comments', path: `${viewPath(owner)}/comments`, desktop: '32px' },
      { name: 'calendar', path: '/calendar', desktop: '20px' },
    ];
  }

  test('makes every h1 20px at 360px and keeps 32px at 1280px, except the calendar (FR-004, FR-005, SC-002)', async ({ context, page }) => {
    for (const screen of await screens(context)) {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(screen.path);
      await expect(page.locator('h1').first()).toBeVisible();
      expect(await fontSizeOf(page, 'h1'), `${screen.name} at 360px`).toBe('20px');
      await page.setViewportSize({ width: 1280, height: 800 });
      expect(await fontSizeOf(page, 'h1'), `${screen.name} at 1280px`).toBe(screen.desktop);
    }
  });

  test('switches at 480px: 20px at 480px and 32px at 481px (Edge Cases)', async ({ context, page }) => {
    await seedWorld(context, 'follower');
    await page.goto('/favorites');
    await expect(page.locator('h1').first()).toBeVisible();
    await page.setViewportSize({ width: 480, height: 740 });
    expect(await fontSizeOf(page, 'h1')).toBe('20px');
    await page.setViewportSize({ width: 481, height: 740 });
    expect(await fontSizeOf(page, 'h1')).toBe('32px');
  });

  test('does not change the text size of the body and the buttons (FR-007, US2-4)', async ({ context, page }) => {
    const { owner } = await seedWorld(context, 'follower');
    const sizes: string[][] = [];
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(`${viewPath(owner)}/comments`);
      await expect(page.locator('h1')).toBeVisible();
      sizes.push([await fontSizeOf(page, 'main p, .diary-page p'), await fontSizeOf(page, 'button'), await fontSizeOf(page, 'h2')]);
    }
    expect(sizes[0]).toEqual(sizes[1]);
  });

  test('keeps the comments heading on one line at 360px (US1-4, SC-001)', async ({ context, page }) => {
    const { owner } = await seedWorld(context, 'follower');
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`${viewPath(owner)}/comments`);
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('コメント');
    const { height, lineHeight } = await heading.evaluate((el) => ({ height: el.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2 }));
    expect(height).toBeLessThanOrEqual(lineHeight * 1.5);
  });

  test('keeps the heading larger than the body and fits in 360px with the text at 200% (FR-006, US2-3, SC-005)', async ({ context, page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    for (const screen of await screens(context)) {
      await page.goto(screen.path);
      await expect(page.locator('h1').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const [h1, body] = [parseFloat(await fontSizeOf(page, 'h1')), parseFloat(await fontSizeOf(page, 'body'))];
      expect(h1, `${screen.name} heading vs body`).toBeGreaterThan(body);
      // 画面全体の横スクロールは、プロフィール・日付のみんなの日記が、046 より前から文字 200% の 360px ではみ出す(046 の CSS なしでも同じ)。
      // 046 の対象は見出しなので、見出しが画面の幅に収まる(見出しが横スクロールの原因にならない)ことを確かめる(FR-006)
      const right = await page.locator('h1').first().evaluate((el) => el.getBoundingClientRect().right);
      expect(right, `${screen.name} heading right edge`).toBeLessThanOrEqual(360);
    }
  });
});
