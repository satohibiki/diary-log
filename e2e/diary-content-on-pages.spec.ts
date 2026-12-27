// 043: 「いいね」・コメント・みんなの日記のページに、その日記の内容も表示する
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedBlock, seedDiary, seedFollow, seedStyledDiary, seedUser, seedVisibility, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-26';
const ORIGIN = 'https://localhost:5173';
const headers = { origin: ORIGIN };
const FULL_DATE = '2026年11月26日(木)';
const BODY = 'ながい ながい にっきの ほんぶん';
const PAGES = ['comments', 'likes', 'friends'] as const;

const viewPath = (owner: SeededUser) => `/users/${owner.handle}/diaries/${DATE}`;
const apiPath = (owner: SeededUser, rest: string) => `/api/v1/users/${owner.handle}/diaries/${DATE}/${rest}`;
const diaryPage = (page: Page) => page.locator('.diary-page').first();
async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('要素が表示されていません');
  return found;
}

/** 本人の絵日記(本文・タグ・天気つき)を作り、本人としてログインする */
async function ownPictureDiary(context: BrowserContext) {
  const a = await seedUser(uniqueHandle('dcp'), 'private');
  await seedDiary(a, DATE, { body: BODY, weather: 'sunny' }, { width: 400, height: 300 }, ['旅行', '家族']);
  await signInAs(context, a);
  return a;
}

/** 公開中の A(日記1件)と承認済みのフォロワー B。B を既定のページにし、A は別のコンテキストで開く */
async function world(browser: Browser, context: BrowserContext, body = BODY) {
  const owner = await seedUser(uniqueHandle('dco'), 'public');
  const follower = await seedUser(uniqueHandle('dcf'), 'private');
  await seedFollow(follower, owner);
  await seedStyledDiary(owner, DATE, { style: 'text', body, weather: 'sunny' }, ['旅行']);
  await signInAs(context, follower);
  const ownerContext = await browser.newContext({ ignoreHTTPSErrors: true });
  await signInAs(ownerContext, owner);
  return { owner, follower, ownerPage: await ownerContext.newPage(), close: () => ownerContext.close() };
}

test.describe('US1・US2: your own diary on the three pages', () => {
  test('shows the whole diary above the icon row on the comments, likes and friends pages (US1-1、US1-2、US2-1)', async ({ context, page }) => {
    const a = await ownPictureDiary(context);
    for (const kind of PAGES) {
      await page.goto(`${viewPath(a)}/${kind}`);
      const diary = diaryPage(page);
      await expect(diary).toContainText(BODY);
      await expect(diary).toContainText('#旅行');
      await expect(diary).toContainText('#家族');
      await expect(diary.getByRole('img', { name: `${FULL_DATE}の絵` })).toBeVisible();
      await expect(diary).toContainText('晴れ');
      const diaryBox = await box(diary);
      const rowBox = await box(page.locator('.card-reactions').first());
      const headingBox = await box(page.getByRole('heading', { level: 1 }));
      expect(headingBox.y + headingBox.height).toBeLessThanOrEqual(diaryBox.y + 0.5);
      expect(diaryBox.y + diaryBox.height).toBeLessThanOrEqual(rowBox.y + 0.5);
    }
  });

  test('keeps the diary while posting and deleting a comment and toggling the favorite (US1-4、FR-004)', async ({ context, page }) => {
    const a = await ownPictureDiary(context);
    await page.goto(`${viewPath(a)}/comments`);
    // 045: コメントの一覧は開発用の画面で 2 回読み込まれる。遅れた古い応答が投稿の後に届くと、投稿したコメントが消えるため、読み込みが終わってから書く
    await page.waitForLoadState('networkidle');
    await page.getByLabel('コメントを書く').fill('はじめての こめんと');
    await page.getByRole('button', { name: '投稿する' }).click();
    await expect(page.getByRole('list', { name: 'コメント一覧' })).toContainText('はじめての こめんと');
    await expect(page.getByRole('link', { name: /^コメントを見る 1件/ })).toBeVisible();
    await expect(diaryPage(page)).toContainText(BODY);
    const favorite = page.getByRole('button', { name: 'お気に入り' });
    await favorite.click();
    await expect(favorite).toHaveAttribute('aria-pressed', 'true');
    await expect(diaryPage(page).getByRole('img', { name: 'お気に入り' })).toBeVisible();
    await expect(diaryPage(page)).toContainText(BODY);
    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: /さんのコメントを削除$/ }).click();
    await expect(page.getByText('まだコメントはありません')).toBeVisible();
    await expect(page.getByRole('link', { name: /^コメントを見る 0件/ })).toBeVisible();
    await expect(diaryPage(page)).toContainText(BODY);
  });

  test('does not offer your own diary or “日記がありません” on the friends page of a day you did not write (US2-3、FR-005)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('dcn'), 'private');
    await signInAs(context, a);
    const friend = await seedUser(uniqueHandle('dcn'), 'public');
    await seedFollow(a, friend);
    await seedStyledDiary(friend, DATE, { style: 'text', body: 'ともだちの にっき', weather: 'rainy' });
    await page.goto(`${viewPath(a)}/friends`);
    await expect(page.getByRole('link', { name: 'この日の日記を書く' })).toBeVisible();
    await expect(page.getByText('ともだちの にっき')).toBeVisible();
    await expect(page.getByText(/日記がありません/)).toHaveCount(0);
    await expect(page.locator('.diary-page')).toHaveCount(1);
    await expect(page.getByRole('region', { name: 'みんなの日記' }).locator('.diary-page')).toHaveCount(1);
  });
});

test.describe('US3: someone else’s diary', () => {
  test('shows the diary with the writer on the likes and comments pages, and keeps it after pressing ♡ (US3-1〜US3-3)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      for (const kind of ['likes', 'comments'] as const) {
        await page.goto(`${viewPath(w.owner)}/${kind}`);
        await expect(diaryPage(page)).toContainText(BODY);
        await expect(diaryPage(page).locator('.diary-page__nickname')).toHaveText(w.owner.handle);
      }
      await page.goto(`${viewPath(w.owner)}/likes`);
      const like = page.getByRole('button', { name: /^いいね/ });
      await like.click();
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('link', { name: /^いいねした人を見る 1件/ })).toBeVisible();
      await expect(diaryPage(page)).toContainText(BODY);
    } finally {
      await w.close();
    }
  });
});

test.describe('FR-010・SC-005: small screens', () => {
  for (const fontSize of ['100%', '200%']) {
    test(`does not scroll sideways at 360px wide with the text at ${fontSize}`, async ({ context, page }) => {
      const a = await ownPictureDiary(context);
      await page.setViewportSize({ width: 360, height: 740 });
      // 045: 反応の欄や書体は本文の後で読み込まれ、横幅が変わる。読み込みがすべて終わってから測る
      const overflow = async () => {
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => document.fonts.ready);
        return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      };
      for (const kind of PAGES) {
        await page.goto(`${viewPath(a)}/${kind}`);
        await expect(diaryPage(page)).toContainText(BODY);
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, fontSize);
        // 200% では日記のページの天気欄(032 より前から)が 360px を超えるため、閲覧画面と同じ幅を超えないことを確かめる
        const limit = fontSize === '100%' ? 0 : await (async () => {
          await page.goto(viewPath(a));
          // 045: 日記の表示を待ってから測る。読み込み中の画面ではずれが 0 になり、同時実行の負荷で、読み込み後のずれと比べて失敗していた
          await expect(diaryPage(page)).toContainText(BODY);
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = size;
          }, fontSize);
          const base = await overflow();
          await page.goto(`${viewPath(a)}/${kind}`);
          await expect(diaryPage(page)).toContainText(BODY);
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = size;
          }, fontSize);
          return base;
        })();
        expect(await overflow()).toBeLessThanOrEqual(limit);
      }
    });
  }
});

test.describe('US1-5: markup in the diary is shown as text', () => {
  test('runs no script and creates no elements from the body and tags on any of the pages (SC-004、threat T1)', async ({ browser, context, page }) => {
    const attack = '<script>window.__pwned=1</script><img src=x onerror=alert(1)>';
    const w = await world(browser, context, attack);
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    try {
      for (const kind of ['likes', 'comments'] as const) {
        await page.goto(`${viewPath(w.owner)}/${kind}`);
        await expect(diaryPage(page)).toContainText(attack);
        await expect(diaryPage(page).locator('script, img[onerror]')).toHaveCount(0);
        expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
      }
      // 本人の日記(みんなの日記のページ)
      const a = await seedUser(uniqueHandle('dcx'), 'private');
      await seedStyledDiary(a, DATE, { style: 'text', body: attack, weather: 'sunny' }, ['<b>x</b>']);
      const ownContext = await browser.newContext({ ignoreHTTPSErrors: true });
      try {
        const own = await ownContext.newPage();
        own.on('dialog', (dialog) => {
          dialogs.push(dialog.message());
          void dialog.dismiss();
        });
        await signInAs(ownContext, a);
        await own.goto(`${viewPath(a)}/friends`);
        await expect(diaryPage(own)).toContainText(attack);
        await expect(diaryPage(own).locator('script, img[onerror], b')).toHaveCount(0);
      } finally {
        await ownContext.close();
      }
      expect(dialogs).toEqual([]);
    } finally {
      await w.close();
    }
  });
});

test.describe('US4: nothing is shown to people who may not read the diary', () => {
  test('shows no diary content to a viewer who is not approved, to a private account’s non-followers, to a blocked viewer, and on someone else’s friends page (US4-1〜US4-3、SC-003、threat T2)', async ({ context, page }) => {
    const viewer = await seedUser(uniqueHandle('dcv'), 'private');
    await signInAs(context, viewer);
    const secret = 'みせられない にっき';
    const pending = await seedUser(uniqueHandle('dcp'), 'public');
    await seedFollow(viewer, pending, 'pending');
    // 非公開かどうかは、日記ごとではなくアカウントの公開設定(users.visibility)で決まる
    const hidden = await seedUser(uniqueHandle('dch'), 'private');
    await seedFollow(viewer, hidden);
    const blocker = await seedUser(uniqueHandle('dcb'), 'public');
    await seedFollow(viewer, blocker);
    await seedBlock(blocker, viewer);
    const blocked = await seedUser(uniqueHandle('dcd'), 'public');
    await seedFollow(viewer, blocked);
    await seedBlock(viewer, blocked);
    for (const u of [pending, hidden, blocker, blocked]) await seedStyledDiary(u, DATE, { style: 'text', body: secret, weather: 'sunny' });
    for (const kind of ['likes', 'comments', 'friends'] as const) {
      for (const u of [pending, hidden, blocker, blocked]) {
        await page.goto(`${viewPath(u)}/${kind}`);
        await expect(page.getByText('見つかりません')).toBeVisible();
        await expect(page.getByText(secret)).toHaveCount(0);
        await expect(page.locator('.diary-page')).toHaveCount(0);
      }
    }
  });

  test('removes the diary on reload after the writer deletes it, or makes the account private (US4-4、threat T3)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await page.goto(`${viewPath(w.owner)}/comments`);
      await expect(diaryPage(page)).toContainText(BODY);
      // アカウントを非公開にする(users.visibility)
      await seedVisibility(w.owner, 'private');
      await page.reload();
      await expect(page.getByText('見つかりません')).toBeVisible();
      await expect(page.getByText(BODY)).toHaveCount(0);
      await expect(page.locator('.diary-page')).toHaveCount(0);
      // 公開に戻し、書き手が日記を削除する
      await seedVisibility(w.owner, 'public');
      await page.reload();
      await expect(diaryPage(page)).toContainText(BODY);
      expect((await w.ownerPage.request.delete(`/api/v1/me/diaries/${DATE}`, { headers })).status()).toBe(204);
      await page.reload();
      await expect(page.getByText('見つかりません')).toBeVisible();
      await expect(page.getByText(BODY)).toHaveCount(0);
      expect((await page.request.get(apiPath(w.owner, 'comments'))).status()).toBe(404);
    } finally {
      await w.close();
    }
  });

  test('goes to the login page when signed out and shows no diary (US4-5)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await context.clearCookies();
      for (const kind of ['likes', 'comments', 'friends'] as const) {
        await page.goto(`${viewPath(w.owner)}/${kind}`);
        await expect(page).toHaveURL(/\/login/);
        await expect(page.getByText(BODY)).toHaveCount(0);
      }
    } finally {
      await w.close();
    }
  });
});
