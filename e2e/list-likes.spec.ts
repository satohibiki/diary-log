// 012: みんなの日記の一覧・ユーザーページでの「いいね」と、閲覧画面へのコメント導線
// 023: /feed は表紙の一覧になり、日記はユーザーページのノートのページに並ぶ。同じ操作・期待値を、表紙→ノートのページの上で確かめる
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedDiary, seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-21';
const ORIGIN = 'https://localhost:5173';

type World = { owner: SeededUser; ownerPage: Page; follower: SeededUser; followerPage: Page; close: () => Promise<void> };

/** 公開中の A(日記が1件)と、承認済みのフォロワー B。それぞれ別のブラウザのコンテキストで開く */
async function world(
  browser: Browser,
  context: BrowserContext,
  page: Page,
  diary: Parameters<typeof seedStyledDiary>[2] = { style: 'text', body: 'いちらんで みる にっき', weather: 'sunny' },
  viewport?: { width: number; height: number },
): Promise<World> {
  const owner = await seedUser(uniqueHandle('own'), 'public');
  const follower = await seedUser(uniqueHandle('fol'), 'private');
  await seedFollow(follower, owner);
  await seedStyledDiary(owner, DATE, diary);
  await signInAs(context, owner);
  const followerContext = await browser.newContext({ ignoreHTTPSErrors: true, ...(viewport ? { viewport } : {}) });
  await signInAs(followerContext, follower);
  return { owner, ownerPage: page, follower, followerPage: await followerContext.newPage(), close: () => followerContext.close() };
}

const viewPath = (owner: SeededUser) => `/users/${owner.handle}/diaries/${DATE}`;
const listLike = (page: Page, owner: SeededUser) => page.getByRole('button', { name: new RegExp(`^いいね \\d+件\\(${owner.handle}さんの`) });
const likesLink = (page: Page, owner: SeededUser) => page.getByRole('link', { name: new RegExp(`^いいねした人を見る \\d+件\\(${owner.handle}さんの`) });
const openLink = (page: Page, owner: SeededUser) => page.getByRole('link', { name: new RegExp(`^コメントを見る \\d+件\\(${owner.handle}さんの`) });

test.describe('US1: like from the list', () => {
  test('likes on the feed, sees it on the view screen, and unlikes there so the list shows it off (US1-4、US1-7、SC-003)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await w.followerPage.goto(`/users/${w.owner.handle}`);
      await expect(w.followerPage.getByText('いちらんで みる にっき')).toBeVisible();
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'false');
      await listLike(w.followerPage, w.owner).click();
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'true');

      // 044 FR-005 による仕様変更(042 FR-013 の件数のリンクを「いいねした人」に置き換え): 「いいねした人」のリンクから「いいね」のページへ移り、そこで付け外しを確かめる
      await likesLink(w.followerPage, w.owner).click();
      await expect(w.followerPage).toHaveURL(`${viewPath(w.owner)}/likes`);
      const viewLike = w.followerPage.getByRole('button', { name: /^いいね \d+件$/ });
      await expect(viewLike).toHaveAttribute('aria-pressed', 'true');
      await viewLike.click();
      await expect(viewLike).toHaveAttribute('aria-pressed', 'false');

      await w.followerPage.goto(`/users/${w.owner.handle}`);
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'false');
      // ユーザーページでも同じ状態で、そこから付けられる
      await w.followerPage.goto(`/users/${w.owner.handle}`);
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'false');
      await listLike(w.followerPage, w.owner).click();
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'true');
      await w.followerPage.reload();
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'true');
    } finally {
      await w.close();
    }
  });

  test('a list like marks new reactions for the owner, and only the view screen clears it (US1-5、FR-006)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await w.followerPage.goto(`/users/${w.owner.handle}`);
      await listLike(w.followerPage, w.owner).click();
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'true');

      const mark = w.ownerPage.getByRole('link', { name: /^新しい反応\s*1件$/ });
      await w.ownerPage.goto('/calendar');
      await expect(mark).toBeVisible();
      // 自分のユーザーページを開いても印は消えず、「いいね」のボタンは出ない
      await w.ownerPage.goto(`/users/${w.owner.handle}`);
      // 029 FR-019 による仕様変更(監査 H2): 本人の自分のノートは今日のページで開く。「前のページ」で seed の日付のページにしてから確かめる
      await expect(w.ownerPage.getByRole('heading', { name: '今日の日記を書く' })).toBeVisible();
      await w.ownerPage.getByRole('button', { name: '前のページ' }).click();
      await expect(w.ownerPage.locator('.notebook__page').getByText('いちらんで みる にっき')).toBeVisible();
      await expect(w.ownerPage.getByRole('button', { name: /^いいね/ })).toHaveCount(0);
      await expect(openLink(w.ownerPage, w.owner)).toBeVisible();
      await w.ownerPage.goto('/calendar');
      await expect(mark).toBeVisible();
      // 閲覧画面を開くと消える。既読化は画面の表示の後に送るため、完了を待ってから離れる
      // (goto で離れると送信中の要求は中断され、印が残る)
      const read = w.ownerPage.waitForResponse((res) => res.url().endsWith(`/me/diaries/${DATE}/reactions/read`));
      // 042 FR-018 による仕様変更: 「いいね」のページを開くと、表示した「いいね」が既読になる(閲覧画面では既読にならない)
      await w.ownerPage.goto(`${viewPath(w.owner)}/likes`);
      await expect(w.ownerPage.getByRole('list', { name: 'いいねした人' })).toContainText(w.follower.handle);
      expect((await read).status()).toBe(204);
      await w.ownerPage.goto('/calendar');
      await expect(w.ownerPage.getByRole('link', { name: '新しい反応', exact: true })).toBeVisible();
      await expect(mark).toHaveCount(0);
    } finally {
      await w.close();
    }
  });
});

test.describe('US2: comment through the view screen', () => {
  test('opens the view screen from the feed and posts a comment (US2、SC-002)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await w.followerPage.goto(`/users/${w.owner.handle}`);
      await expect(w.followerPage.getByRole('textbox')).toHaveCount(0);
      await openLink(w.followerPage, w.owner).click();
      // 042 FR-009・FR-012 による仕様変更: コメントのページでコメントを書く
      await expect(w.followerPage).toHaveURL(`${viewPath(w.owner)}/comments`);
      // 045: コメントの一覧は開発用の画面で 2 回読み込まれる。遅れた古い応答が投稿の後に届くと、投稿したコメントが消えるため、読み込みが終わってから書く
      await w.followerPage.waitForLoadState('networkidle');
      await w.followerPage.getByLabel('コメントを書く').fill('いちらんから きました');
      await w.followerPage.getByRole('button', { name: '投稿する' }).click();
      await expect(w.followerPage.getByRole('list', { name: 'コメント一覧' })).toContainText('いちらんから きました');
    } finally {
      await w.close();
    }
  });
});

test.describe('US3: stale list', () => {
  test('shows an error and keeps the state when the owner became private after the list was opened (US3、SC-004)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await w.followerPage.goto(`/users/${w.owner.handle}`);
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'false');
      const res = await w.ownerPage.request.patch('/api/v1/me', { data: { visibility: 'private' }, headers: { origin: ORIGIN } });
      expect(res.status()).toBe(200);
      await listLike(w.followerPage, w.owner).click();
      await expect(w.followerPage.getByRole('alert')).toBeVisible();
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'false');
    } finally {
      await w.close();
    }
  });
});

test.describe('keyboard, layout and accessibility', () => {
  test('likes and opens the diary from the list with the keyboard only (SC-007)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await w.followerPage.goto(`/users/${w.owner.handle}`);
      await expect(w.followerPage.getByText('いちらんで みる にっき')).toBeVisible();
      await tabTo(w.followerPage, new RegExp(`^いいね \\d+件\\(${w.owner.handle}さんの`), 'button');
      await w.followerPage.keyboard.press('Enter');
      await expect(listLike(w.followerPage, w.owner)).toHaveAttribute('aria-pressed', 'true');
      await tabTo(w.followerPage, new RegExp(`^コメントを見る \\d+件\\(${w.owner.handle}さんの`), 'link');
      await w.followerPage.keyboard.press('Enter');
      await expect(w.followerPage).toHaveURL(`${viewPath(w.owner)}/comments`);
    } finally {
      await w.close();
    }
  });

  test('has no serious violations and no horizontal scroll at 360px, with picture, text and line diaries (FR-011、FR-012、SC-006)', async ({ context, page }) => {
    // Firefox は、別のコンテキストの画面を axe で調べると異常終了するため、フォロワーを既定の画面にする
    await page.setViewportSize({ width: 360, height: 740 });
    const owner = await seedUser(uniqueHandle('own'), 'public');
    const follower = await seedUser(uniqueHandle('fol'), 'private');
    await seedFollow(follower, owner);
    await seedStyledDiary(owner, DATE, { style: 'line', body: `いちぎょう ${'ながい'.repeat(10)}` });
    await seedStyledDiary(owner, '2026-11-22', { style: 'text', body: 'てきすとの にっき', weather: 'rainy' });
    await seedDiary(owner, '2026-11-23', { body: 'えにっきの にっき', weather: 'cloudy' });
    await signInAs(context, follower);
    // 023: ノートは1ページずつ表示するため、3つのスタイルのページを日付で順に開く
    for (const date of [DATE, '2026-11-22', '2026-11-23']) {
      await page.goto(`/users/${owner.handle}?date=${date}`);
      await expect(listLike(page, owner)).toHaveCount(1);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.help} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
});
