// 011: フォロー中の相手の公開日記への「いいね」・コメント
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Page } from '@playwright/test';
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
const likesPath = (owner: SeededUser) => `${viewPath(owner)}/likes`;
const commentsPath = (owner: SeededUser) => `${viewPath(owner)}/comments`;

// 045: コメントの一覧は、開発用の画面(StrictMode)で同時に 2 回読み込まれる。遅れた古い応答は、投稿の後に届くと、投稿したコメントを一覧から消す。
// 読み込みの通信がすべて終わるのを待ってから、操作する
const openComments = async (page: Page, owner: SeededUser) => {
  await page.goto(commentsPath(owner));
  await page.waitForLoadState('networkidle');
};

// 042 FR-013・FR-024 による仕様変更: 「いいね」の確認は、閲覧画面ではなく「いいね」のページで行う
test.describe('US1: likes', () => {
  test('a follower likes and unlikes with the keyboard only, and the owner sees it', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await w.followerPage.goto(likesPath(w.owner));
      // 046 FR-001・FR-002 による仕様変更: 見出しは日付・ニックネームを含まず固定の文言だけ
      await expect(w.followerPage.getByRole('heading', { level: 1 })).toHaveText('いいね');
      const like = w.followerPage.getByRole('button', { name: /^いいね \d+件$/ });
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await expect(w.followerPage.getByText('まだ「いいね」はありません')).toBeVisible();

      await tabTo(w.followerPage, /^いいね \d+件$/, 'button');
      await w.followerPage.keyboard.press('Enter');
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      const list = w.followerPage.getByRole('list', { name: 'いいねした人' });
      await expect(list).toContainText(`${w.follower.handle}(あなた)`);

      // 本人の画面には、フォロワーのニックネームが見える。本人は「いいね」を付けられない(ボタンがない)
      await w.ownerPage.goto(likesPath(w.owner));
      await expect(w.ownerPage.getByRole('list', { name: 'いいねした人' })).toContainText(w.follower.handle);
      await expect(w.ownerPage.getByRole('button', { name: /^いいね \d+件/ })).toHaveCount(0);

      // 再読み込みしても残る。Space で外すと、本人の画面からも消える
      await w.followerPage.reload();
      await expect(w.followerPage.getByRole('button', { name: /^いいね \d+件$/ })).toHaveAttribute('aria-pressed', 'true');
      await tabTo(w.followerPage, /^いいね \d+件$/, 'button');
      await w.followerPage.keyboard.press('Space');
      await expect(w.followerPage.getByRole('button', { name: /^いいね \d+件$/ })).toHaveAttribute('aria-pressed', 'false');
      await w.ownerPage.reload();
      await expect(w.ownerPage.getByText('まだ「いいね」はありません')).toBeVisible();
    } finally {
      await w.close();
    }
  });

  test('keeps the display and shows an error when pressed offline (US1-6)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await w.followerPage.goto(likesPath(w.owner));
      // 046 FR-001・FR-002 による仕様変更: 見出しは日付・ニックネームを含まず固定の文言だけ
      await expect(w.followerPage.getByRole('heading', { level: 1 })).toHaveText('いいね');
      // 反応の欄は本文の後に別の通信で読み込まれる。読み込みの前にオフラインにすると、ボタンが出ない
      const like = w.followerPage.getByRole('button', { name: /^いいね \d+件$/ });
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await expect(like).toBeEnabled();
      await w.followerPage.context().setOffline(true);
      await like.click();
      // オフラインでは他の通知も出うるので、押した「いいね」の通知に絞る
      // 044: .like-button は列の中では display: contents(大きさを持たない)だが、locator で絞り込むだけなので変えない
      const likeArea = w.followerPage.locator('.like-button').filter({ has: like });
      await expect(likeArea.getByRole('alert')).toHaveText('インターネットに接続できません。接続を確認してから、もう一度お試しください');
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await w.followerPage.context().setOffline(false);
    } finally {
      await w.close();
    }
  });
});

const NOTICE_FOLLOWER = 'コメントは、日記を書いた人と、その人の他のフォロワーにも表示されます。';

/** 本人 A と B のほかに、承認済みのフォロワー F の画面も開く */
async function withThirdFollower(browser: Browser, w: World) {
  const third = await seedUser(uniqueHandle('thr'), 'private');
  await seedFollow(third, w.owner);
  const thirdContext = await browser.newContext({ ignoreHTTPSErrors: true });
  await signInAs(thirdContext, third);
  return { third, thirdPage: await thirdContext.newPage(), close: () => thirdContext.close() };
}

// 042 FR-012・FR-024 による仕様変更: コメントの確認は、閲覧画面ではなくコメントのページで行う
test.describe('US2: comments', () => {
  test('a follower comments, the owner and another follower see it, and the owner replies in order', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    const t = await withThirdFollower(browser, w);
    try {
      await openComments(w.followerPage, w.owner);
      await expect(w.followerPage.getByText('まだコメントはありません')).toBeVisible();
      await expect(w.followerPage.getByText(NOTICE_FOLLOWER)).toBeVisible();
      await w.followerPage.getByLabel('コメントを書く').fill('すてきな にっきですね');
      await expect(w.followerPage.getByText('あと 189 文字')).toBeVisible();
      await w.followerPage.getByRole('button', { name: '投稿する' }).click();
      const comments = w.followerPage.getByRole('list', { name: 'コメント一覧' });
      await expect(comments).toContainText('すてきな にっきですね');
      await expect(comments).toContainText(`${w.follower.handle}(あなた)`);
      await expect(w.followerPage.getByLabel('コメントを書く')).toHaveValue('');

      // 本人の画面: コメントが見え、「いいね」のボタンはなく、返信できる
      await openComments(w.ownerPage, w.owner);
      await expect(w.ownerPage.getByRole('list', { name: 'コメント一覧' })).toContainText('すてきな にっきですね');
      await expect(w.ownerPage.getByRole('button', { name: /^いいね \d+件/ })).toHaveCount(0);
      await expect(w.ownerPage.getByText('コメントは、あなたのフォロワーにも表示されます。')).toBeVisible();
      await w.ownerPage.getByLabel('コメントを書く').fill('ありがとう');
      await w.ownerPage.getByRole('button', { name: '投稿する' }).click();
      const ownerItems = w.ownerPage.getByRole('list', { name: 'コメント一覧' }).getByRole('listitem');
      await expect(ownerItems).toHaveCount(2);
      await expect(ownerItems.nth(0)).toContainText('すてきな にっきですね');
      await expect(ownerItems.nth(1)).toContainText('ありがとう');

      // 別のフォロワーにも投稿順に見える
      await openComments(t.thirdPage, w.owner);
      const items = t.thirdPage.getByRole('list', { name: 'コメント一覧' }).getByRole('listitem');
      await expect(items).toHaveCount(2);
      await expect(items.nth(0)).toContainText('すてきな にっきですね');
      await expect(items.nth(1)).toContainText('ありがとう');
    } finally {
      await t.close();
      await w.close();
    }
  });

  test('shows markup as text and never runs it (US2-5)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await openComments(w.followerPage, w.owner);
      const markup = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>';
      await w.followerPage.getByLabel('コメントを書く').fill(markup);
      await w.followerPage.getByRole('button', { name: '投稿する' }).click();
      await expect(w.followerPage.getByRole('list', { name: 'コメント一覧' })).toContainText(markup);
      await openComments(w.ownerPage, w.owner);
      await expect(w.ownerPage.getByRole('list', { name: 'コメント一覧' })).toContainText(markup);
      for (const p of [w.followerPage, w.ownerPage]) {
        expect(await p.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
        await expect(p.locator('.comment-list img, .comment-list script')).toHaveCount(0);
      }
    } finally {
      await w.close();
    }
  });

  test('can be written and posted with the keyboard only (US2-7)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await openComments(w.followerPage, w.owner);
      // 046 FR-001・FR-002 による仕様変更: 見出しは日付・ニックネームを含まず固定の文言だけ
      await expect(w.followerPage.getByRole('heading', { level: 1 })).toHaveText('コメント');
      await tabTo(w.followerPage, 'コメントを書く', 'textbox');
      await w.followerPage.keyboard.type('きーぼーど だけで かいた');
      await tabTo(w.followerPage, '投稿する', 'button');
      await w.followerPage.keyboard.press('Enter');
      await expect(w.followerPage.getByRole('list', { name: 'コメント一覧' })).toContainText('きーぼーど だけで かいた');
    } finally {
      await w.close();
    }
  });

  test('asks before leaving while a comment is being written, and keeps the text when cancelled (M2)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await openComments(w.followerPage, w.owner);
      await w.followerPage.getByLabel('コメントを書く').fill('かきかけの こめんと');
      const messages: string[] = [];
      w.followerPage.once('dialog', (dialog) => {
        messages.push(dialog.message());
        void dialog.dismiss();
      });
      await w.followerPage.getByRole('link', { name: 'カレンダー' }).click();
      await expect.poll(() => messages.length).toBe(1);
      expect(messages[0]).toContain('入力中のコメント');
      await expect(w.followerPage).toHaveURL(commentsPath(w.owner));
      await expect(w.followerPage.getByLabel('コメントを書く')).toHaveValue('かきかけの こめんと');
      // 空にすれば確認なしで移動できる
      await w.followerPage.getByLabel('コメントを書く').fill('');
      await w.followerPage.getByRole('link', { name: 'カレンダー' }).click();
      await expect(w.followerPage).toHaveURL(/\/calendar$/);
    } finally {
      await w.close();
    }
  });
});

test.describe('US4: delete comments', () => {
  test('the writer and the owner delete after confirming, and cancelling keeps the comment', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await openComments(w.followerPage, w.owner);
      for (const text of ['のこす こめんと', 'ぶんしゃが けす', 'ほんにんが けす']) {
        await w.followerPage.getByLabel('コメントを書く').fill(text);
        await w.followerPage.getByRole('button', { name: '投稿する' }).click();
        await expect(w.followerPage.getByRole('list', { name: 'コメント一覧' })).toContainText(text);
        // 045: 投稿の後の読み直し(一覧・日記)が終わってから、次を書く。読み直しの途中の古い応答が、次のコメントを消さないようにする
        await w.followerPage.waitForLoadState('networkidle');
      }
      const items = w.followerPage.getByRole('list', { name: 'コメント一覧' }).getByRole('listitem');
      await expect(items).toHaveCount(3);

      // 取り消すと残る
      w.followerPage.once('dialog', (dialog) => void dialog.dismiss());
      await items.nth(1).getByRole('button', { name: /を削除$/ }).click();
      await expect(items).toHaveCount(3);

      // 書き手が確認のうえ削除する
      w.followerPage.once('dialog', (dialog) => void dialog.accept());
      await items.nth(1).getByRole('button', { name: /を削除$/ }).click();
      await expect(items).toHaveCount(2);
      await expect(w.followerPage.getByText('ぶんしゃが けす')).toHaveCount(0);

      // 本人は、フォロワーのコメントを削除できる
      await openComments(w.ownerPage, w.owner);
      const ownerItems = w.ownerPage.getByRole('list', { name: 'コメント一覧' }).getByRole('listitem');
      await expect(ownerItems).toHaveCount(2);
      w.ownerPage.once('dialog', (dialog) => void dialog.accept());
      await ownerItems.nth(1).getByRole('button', { name: /を削除$/ }).click();
      await expect(ownerItems).toHaveCount(1);
      await expect(ownerItems.nth(0)).toContainText('のこす こめんと');

      // 書き手の画面でも消えている
      await w.followerPage.reload();
      await expect(w.followerPage.getByRole('list', { name: 'コメント一覧' }).getByRole('listitem')).toHaveCount(1);
    } finally {
      await w.close();
    }
  });
});

test.describe('US5: blocked users’ reactions', () => {
  test('hides the reactions of a blocked follower from the blocker, but not from the owner (US5-6)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    const t = await withThirdFollower(browser, w);
    try {
      // B と F(third)が反応する(「いいね」は「いいね」のページ、コメントはコメントのページ)
      await w.followerPage.goto(likesPath(w.owner));
      await w.followerPage.getByRole('button', { name: /^いいね \d+件$/ }).click();
      await expect(w.followerPage.getByRole('list', { name: 'いいねした人' })).toContainText(w.follower.handle);
      await openComments(w.followerPage, w.owner);
      await w.followerPage.getByLabel('コメントを書く').fill('びーの こめんと');
      await w.followerPage.getByRole('button', { name: '投稿する' }).click();
      await expect(w.followerPage.getByRole('list', { name: 'コメント一覧' })).toContainText('びーの こめんと');
      await openComments(t.thirdPage, w.owner);
      await expect(t.thirdPage.getByRole('list', { name: 'コメント一覧' })).toContainText('びーの こめんと');
      await t.thirdPage.goto(likesPath(w.owner));
      await expect(t.thirdPage.getByRole('list', { name: 'いいねした人' })).toContainText(w.follower.handle);

      // F が B をブロックすると、F の画面から B の反応が消える
      const blocked = await t.thirdPage.request.put(`/api/v1/me/blocks/${w.follower.handle}`, { headers: { origin: 'https://localhost:5173' } });
      expect(blocked.status()).toBe(204);
      await t.thirdPage.reload();
      await expect(t.thirdPage.getByText('まだ「いいね」はありません')).toBeVisible();
      await openComments(t.thirdPage, w.owner);
      await expect(t.thirdPage.getByText('まだコメントはありません')).toBeVisible();
      await expect(t.thirdPage.getByText('びーの こめんと')).toHaveCount(0);

      // 本人には残っている
      await openComments(w.ownerPage, w.owner);
      await expect(w.ownerPage.getByRole('list', { name: 'コメント一覧' })).toContainText('びーの こめんと');
      await w.ownerPage.goto(likesPath(w.owner));
      await expect(w.ownerPage.getByRole('list', { name: 'いいねした人' })).toContainText(w.follower.handle);
    } finally {
      await t.close();
      await w.close();
    }
  });
});

const SECOND = '2026-11-21';

// 014: 未読の印は件数になった。見える文字と読み上げの文字の間の空白は、ブラウザによって入ることがある
const marked = (count: number) => new RegExp(`^新しい反応\\s*${String(count)}件$`);

test.describe('US6: new reactions', () => {
  test('the owner notices the count, opens the list and the diaries, and the count goes away; keyboard only (SC-009)', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    try {
      await seedStyledDiary(w.owner, SECOND, { style: 'text', body: 'ふつかめの にっき', weather: 'cloudy' });
      // 反応する前は、メニューの「新しい反応」に印がない
      await w.ownerPage.goto('/calendar');
      await expect(w.ownerPage.getByRole('link', { name: '新しい反応', exact: true })).toBeVisible();

      // B が2件の日記に反応する(1件は「いいね」、1件はコメント)
      await w.followerPage.goto(likesPath(w.owner));
      await w.followerPage.getByRole('button', { name: /^いいね \d+件$/ }).click();
      await expect(w.followerPage.getByRole('button', { name: /^いいね \d+件$/ })).toHaveAttribute('aria-pressed', 'true');
      await w.followerPage.goto(`/users/${w.owner.handle}/diaries/${SECOND}/comments`);
      await expect(w.followerPage.getByLabel('コメントを書く')).toBeVisible();
      await w.followerPage.waitForLoadState('networkidle');
      await w.followerPage.getByLabel('コメントを書く').fill('ふつかめも すてき');
      await w.followerPage.getByRole('button', { name: '投稿する' }).click();
      await expect(w.followerPage.getByRole('list', { name: 'コメント一覧' })).toContainText('ふつかめも すてき');

      // 本人: 件数が出る(「いいね」1件とコメント1件)。キーボードだけで一覧へ移り、日記を開く
      await w.ownerPage.goto('/calendar');
      await expect(w.ownerPage.getByRole('link', { name: marked(2) })).toBeVisible();
      await tabTo(w.ownerPage, marked(2), 'link');
      await w.ownerPage.keyboard.press('Enter');
      await expect(w.ownerPage.getByRole('heading', { level: 1, name: '新しい反応' })).toBeVisible();
      const open = w.ownerPage.getByRole('link', { name: /^コメントを見る/ });
      await expect(open).toHaveCount(2);
      await expect(w.ownerPage.getByText('ふつかめの にっき')).toBeVisible();

      // 1件目(新しいほう)を開くと既読になり、一覧から外れる。残りの件数は1
      await tabTo(w.ownerPage, /^コメントを見る/, 'link');
      await w.ownerPage.keyboard.press('Enter');
      await expect(w.ownerPage.getByText('ふつかめも すてき')).toBeVisible();
      await expect(w.ownerPage.getByRole('link', { name: marked(1) })).toBeVisible();
      await w.ownerPage.getByRole('link', { name: /^新しい反応/ }).click();
      await expect(w.ownerPage.getByRole('link', { name: /^コメントを見る/ })).toHaveCount(1);

      // 2件目(「いいね」)は、「いいね」のページを開くと、印が消える(042 FR-018)
      await w.ownerPage.getByRole('link', { name: /^いいねした人を見る/ }).click();
      await expect(w.ownerPage.getByRole('list', { name: 'いいねした人' })).toContainText(w.follower.handle);
      await expect(w.ownerPage.getByRole('link', { name: '新しい反応', exact: true })).toBeVisible();
      await w.ownerPage.getByRole('link', { name: '新しい反応', exact: true }).click();
      await expect(w.ownerPage.getByText('新しい「いいね」やコメントはありません')).toBeVisible();

      // B の画面は、本人が読んだかどうかで何も変わらない
      await w.followerPage.reload();
      await expect(w.followerPage.getByText('ふつかめも すてき')).toBeVisible();
    } finally {
      await w.close();
    }
  });
});

// 042 FR-012・FR-024 による仕様変更: コメントの確認は、閲覧画面ではなくコメントのページで行う
test.describe('US7: after unfollowing', () => {
  test('keeps the comment for the owner and shows the writer the same page as a missing diary', async ({ browser, context, page }) => {
    const w = await world(browser, context, page);
    const t = await withThirdFollower(browser, w);
    try {
      await openComments(w.followerPage, w.owner);
      await w.followerPage.getByLabel('コメントを書く').fill('フォローを やめても のこる');
      await w.followerPage.getByRole('button', { name: '投稿する' }).click();
      await expect(w.followerPage.getByRole('list', { name: 'コメント一覧' })).toContainText('フォローを やめても のこる');

      // B がフォローを解除する
      const res = await w.followerPage.request.delete(`/api/v1/users/${w.owner.handle}/follow`, { headers: { origin: 'https://localhost:5173' } });
      expect(res.status()).toBe(204);

      // 本人と他のフォロワーには、コメントが残っている
      for (const p of [w.ownerPage, t.thirdPage]) {
        await openComments(p, w.owner);
        await expect(p.getByRole('list', { name: 'コメント一覧' })).toContainText('フォローを やめても のこる');
      }

      // B が URL を直接開くと、存在しない日記と同じ表示になり、コメントの欄も出ない
      await openComments(w.followerPage, w.owner);
      await expect(w.followerPage.getByRole('alert')).toContainText('見つかりません');
      await expect(w.followerPage.getByText('フォローを やめても のこる')).toHaveCount(0);
      await expect(w.followerPage.getByRole('heading', { name: 'コメント' })).toHaveCount(0);
      await w.followerPage.goto(`/users/${w.owner.handle}/diaries/2026-01-01`);
      await expect(w.followerPage.getByRole('alert')).toContainText('見つかりません');
    } finally {
      await t.close();
      await w.close();
    }
  });
});
