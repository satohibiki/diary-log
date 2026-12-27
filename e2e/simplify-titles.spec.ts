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
