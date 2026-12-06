// 011: フォロー中の相手の公開日記への「いいね」・コメント
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-20';

type World = { owner: SeededUser; ownerPage: Page; follower: SeededUser; followerPage: Page; close: () => Promise<void> };

/** 公開中の A(日記が1件)と、承認済みのフォロワー B。それぞれ別のブラウザのコンテキストで開く */
async function world(browser: Browser, context: BrowserContext, page: Page, body = 'みんなに みせる にっき'): Promise<World> {
  const owner = await seedUser(uniqueHandle('own'), 'public');
  const follower = await seedUser(uniqueHandle('fol'), 'private');
  await seedFollow(follower, owner);
  await seedStyledDiary(owner, DATE, { style: 'text', body, weather: 'sunny' });
  await signInAs(context, owner);
  const followerContext = await browser.newContext({ ignoreHTTPSErrors: true });
  await signInAs(followerContext, follower);
  return { owner, ownerPage: page, follower, followerPage: await followerContext.newPage(), close: () => followerContext.close() };
}

const viewPath = (owner: SeededUser) => `/users/${owner.handle}/diaries/${DATE}`;

test.describe('US1: likes', () => {
  test('a follower likes and unlikes with the keyboard only, and the owner sees it', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await w.followerPage.goto(viewPath(w.owner));
      await expect(w.followerPage.getByText('みんなに みせる にっき')).toBeVisible();
      const like = w.followerPage.getByRole('button', { name: 'いいね', exact: true });
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await expect(w.followerPage.getByText('まだ「いいね」はありません')).toBeVisible();

      await tabTo(w.followerPage, 'いいね', 'button');
      await w.followerPage.keyboard.press('Enter');
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      const list = w.followerPage.getByRole('list', { name: 'いいねした人' });
      await expect(list).toContainText(`${w.follower.handle}(あなた)`);

      // 本人の画面には、フォロワーのニックネームが見える。本人は「いいね」を付けられない(ボタンがない)
      await w.ownerPage.goto(viewPath(w.owner));
      await expect(w.ownerPage.getByRole('list', { name: 'いいねした人' })).toContainText(w.follower.handle);
      await expect(w.ownerPage.getByRole('button', { name: 'いいね', exact: true })).toHaveCount(0);

      // 再読み込みしても残る。Space で外すと、本人の画面からも消える
      await w.followerPage.reload();
      await expect(w.followerPage.getByRole('button', { name: 'いいね', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await tabTo(w.followerPage, 'いいね', 'button');
      await w.followerPage.keyboard.press('Space');
      await expect(w.followerPage.getByRole('button', { name: 'いいね', exact: true })).toHaveAttribute('aria-pressed', 'false');
      await w.ownerPage.reload();
      await expect(w.ownerPage.getByText('まだ「いいね」はありません')).toBeVisible();
    } finally {
      await w.close();
    }
  });

  test('keeps the display and shows an error when pressed offline (US1-6)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await w.followerPage.goto(viewPath(w.owner));
      await expect(w.followerPage.getByText('みんなに みせる にっき')).toBeVisible();
      await w.followerPage.context().setOffline(true);
      await w.followerPage.getByRole('button', { name: 'いいね', exact: true }).click();
      await expect(w.followerPage.getByRole('alert')).toBeVisible();
      await expect(w.followerPage.getByRole('button', { name: 'いいね', exact: true })).toHaveAttribute('aria-pressed', 'false');
      await w.followerPage.context().setOffline(false);
    } finally {
      await w.close();
    }
  });
});
