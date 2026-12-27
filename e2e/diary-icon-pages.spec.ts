// 042: 「いいね」・コメント・みんなの日記を別のページにし、どの画面でも7つのアイコンを並べる
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedBlock, seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-26';
const ORIGIN = 'https://localhost:5173';
const headers = { origin: ORIGIN };

type World = {
  /** A: 日記を書いた本人(ownerPage) */
  owner: SeededUser;
  /** B: 承認済みのフォロワー(既定の page) */
  follower: SeededUser;
  ownerPage: Page;
  close: () => Promise<void>;
};

/** 公開中の A(日記1件)と承認済みのフォロワー B。B を既定のページにし、A は別のコンテキストで開く */
async function world(browser: Browser, context: BrowserContext, body = 'ななつの あいこんの にっき'): Promise<World> {
  const owner = await seedUser(uniqueHandle('ipo'), 'public');
  const follower = await seedUser(uniqueHandle('ipf'), 'private');
  await seedFollow(follower, owner);
  await seedStyledDiary(owner, DATE, { style: 'text', body, weather: 'sunny' });
  await signInAs(context, follower);
  const ownerContext = await browser.newContext({ ignoreHTTPSErrors: true });
  await signInAs(ownerContext, owner);
  return { owner, follower, ownerPage: await ownerContext.newPage(), close: () => ownerContext.close() };
}

const viewPath = (owner: SeededUser, date = DATE) => `/users/${owner.handle}/diaries/${date}`;
const apiPath = (owner: SeededUser, rest: string, date = DATE) => `/api/v1/users/${owner.handle}/diaries/${date}/${rest}`;
const likeBy = async (page: Page, owner: SeededUser) => {
  expect((await page.request.put(apiPath(owner, 'like'), { data: { liked: true }, headers })).status()).toBe(200);
};

/** 自分のノートで、日記のあるページ(今日のページから前のページへ)を開く(029 FR-019) */
async function openOwnNotebookPage(page: Page, owner: SeededUser) {
  await page.goto(`/users/${owner.handle}`);
  await expect(page.getByRole('heading', { name: '今日の日記を書く' })).toBeVisible();
  await page.getByRole('button', { name: '前のページ' }).click();
}

const commentBy = async (page: Page, owner: SeededUser, body: string) => {
  expect((await page.request.post(apiPath(owner, 'comments'), { data: { body }, headers })).status()).toBe(201);
};

// 044 FR-005〜FR-007 による仕様変更: 件数のリンク「いいねを見る N件」は、文字のリンク「いいねした人を見る N件」(件数が 1 以上、または「いいね」のページ)になった
const likesLink = (scope: Page | Locator, count?: number) => scope.getByRole('link', { name: new RegExp(`^いいねした人を見る ${count ?? '\\d+'}件`) });
const commentsLink = (scope: Page | Locator, count?: number) => scope.getByRole('link', { name: new RegExp(`^コメントを見る ${count ?? '\\d+'}件`) });
const unreadMark = (page: Page, count: number) => page.getByRole('link', { name: new RegExp(`^新しい反応\\s*${count}件$`) });
const readResponse = (page: Page) => page.waitForResponse((res) => res.url().endsWith(`/reactions/read`) && res.request().method() === 'POST');

test.describe('US2: the likes page', () => {
  test('opens from the heart count in the notebook and shows who liked, and clears only the shown like from the unread mark (US2-1、US2-3)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(page, w.owner);
      await w.ownerPage.goto('/calendar');
      await expect(unreadMark(w.ownerPage, 1)).toBeVisible();
      await openOwnNotebookPage(w.ownerPage, w.owner);
      await likesLink(w.ownerPage, 1).click();
      const read = readResponse(w.ownerPage);
      await expect(w.ownerPage).toHaveURL(`${viewPath(w.owner)}/likes`);
      // 046 FR-001・FR-002 による仕様変更: 見出しは日付・ニックネームを含まず固定の文言だけ
      await expect(w.ownerPage.getByRole('heading', { level: 1 })).toHaveText('いいね');
      await expect(w.ownerPage.getByRole('list', { name: 'いいねした人' })).toContainText(w.follower.handle);
      expect((await read).status()).toBe(204);
      await w.ownerPage.goto('/calendar');
      await expect(w.ownerPage.getByRole('link', { name: '新しい反応', exact: true })).toBeVisible();
      await expect(unreadMark(w.ownerPage, 1)).toHaveCount(0);
    } finally {
      await w.close();
    }
  });

  test('says there are no likes yet (US2-2)', async ({ browser, context }) => {
    const w = await world(browser, context);
    try {
      await w.ownerPage.goto(`${viewPath(w.owner)}/likes`);
      await expect(w.ownerPage.getByText('まだ「いいね」はありません')).toBeVisible();
      await expect(w.ownerPage.getByRole('list', { name: 'いいねした人' })).toHaveCount(0);
    } finally {
      await w.close();
    }
  });

  test('shows the likes icon as the current page with an underline (US2-4)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(page, w.owner);
      await w.ownerPage.goto(`${viewPath(w.owner)}/likes`);
      const current = likesLink(w.ownerPage, 1);
      await expect(current).toHaveAttribute('aria-current', 'page');
      await expect(commentsLink(w.ownerPage)).not.toHaveAttribute('aria-current', 'page');
      // 色だけでなく下線でも示す(WCAG 1.4.1)
      const underline = await current.evaluate((el) => getComputedStyle(el).borderBottomColor);
      expect(underline).not.toBe('rgba(0, 0, 0, 0)');
    } finally {
      await w.close();
    }
  });
});

test.describe('US3: the comments page', () => {
  test('opens from the comment icon, shows the comments and the writing field (US3-1)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await commentBy(page, w.owner, 'ふぉろわーの こめんと');
      await openOwnNotebookPage(w.ownerPage, w.owner);
      await commentsLink(w.ownerPage, 1).click();
      await expect(w.ownerPage).toHaveURL(`${viewPath(w.owner)}/comments`);
      // 046 FR-001・FR-002 による仕様変更: 見出しは日付・ニックネームを含まず固定の文言だけ
      await expect(w.ownerPage.getByRole('heading', { level: 1 })).toHaveText('コメント');
      await expect(w.ownerPage.getByRole('list', { name: 'コメント一覧' })).toContainText('ふぉろわーの こめんと');
      await expect(w.ownerPage.getByLabel('コメントを書く')).toBeVisible();
      await expect(commentsLink(w.ownerPage)).toHaveAttribute('aria-current', 'page');
    } finally {
      await w.close();
    }
  });

  test('adds a posted comment to the list and to the count in the icons (US3-2)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await page.goto(`${viewPath(w.owner)}/comments`);
      await expect(commentsLink(page, 0)).toBeVisible();
      // 045: コメントの一覧は開発用の画面で 2 回読み込まれる。遅れた古い応答が投稿の後に届くと、投稿したコメントが消えるため、読み込みが終わってから書く
      await page.waitForLoadState('networkidle');
      await page.getByLabel('コメントを書く').fill('はじめての こめんと');
      await page.getByRole('button', { name: '投稿する' }).click();
      await expect(page.getByRole('list', { name: 'コメント一覧' })).toContainText('はじめての こめんと');
      await expect(commentsLink(page, 1)).toBeVisible();
    } finally {
      await w.close();
    }
  });

  test('clears the unread mark by opening the comments page (US3-3)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await commentBy(page, w.owner, 'みどくの こめんと');
      await w.ownerPage.goto('/calendar');
      await expect(unreadMark(w.ownerPage, 1)).toBeVisible();
      const read = readResponse(w.ownerPage);
      await w.ownerPage.goto(`${viewPath(w.owner)}/comments`);
      await expect(w.ownerPage.getByRole('list', { name: 'コメント一覧' })).toContainText('みどくの こめんと');
      expect((await read).status()).toBe(204);
      await w.ownerPage.goto('/calendar');
      await expect(w.ownerPage.getByRole('link', { name: '新しい反応', exact: true })).toBeVisible();
      await expect(unreadMark(w.ownerPage, 1)).toHaveCount(0);
    } finally {
      await w.close();
    }
  });

  test('says there are no comments yet (US3-4)', async ({ browser, context }) => {
    const w = await world(browser, context);
    try {
      await w.ownerPage.goto(`${viewPath(w.owner)}/comments`);
      await expect(w.ownerPage.getByText('まだコメントはありません')).toBeVisible();
    } finally {
      await w.close();
    }
  });
});

/** A(本人)とフォロー中の人たち。A の日記は DATE にあり、friends の日記も同じ日付にある */
async function friendsWorld(context: BrowserContext, options: { a: Parameters<typeof seedStyledDiary>[2] | null } = { a: { style: 'text', body: 'えーの にっき', weather: 'sunny' } }) {
  const a = await seedUser(uniqueHandle('fra'), 'private');
  await signInAs(context, a);
  if (options.a) await seedStyledDiary(a, DATE, options.a);
  const friend = async (prefix: string, visibility: 'public' | 'private', body: string, status: 'approved' | 'pending' = 'approved') => {
    const user = await seedUser(uniqueHandle(prefix), visibility);
    await seedFollow(a, user, status);
    await seedStyledDiary(user, DATE, { style: 'text', body, weather: 'rainy' });
    return user;
  };
  return { a, friend };
}

test.describe('US4: the friends diaries page', () => {
  test('shows the diaries of the people you follow written on that date, with the same look and actions as the list (US4-1)', async ({ context, page }) => {
    const { a, friend } = await friendsWorld(context);
    const b = await friend('frb', 'public', 'びーの にっき');
    await page.goto(`${viewPath(a)}/friends`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('のみんなの日記');
    await expect(page.getByRole('link', { name: '日記に戻る' })).toHaveAttribute('href', viewPath(a));
    const section = page.getByRole('region', { name: 'みんなの日記' });
    await expect(section.getByText('びーの にっき')).toBeVisible();
    // 013 と同じ操作: 「いいね」のボタンとコメントのリンクがカードに付く
    await expect(section.getByRole('button', { name: new RegExp(`^いいね \\d+件\\(${b.handle}さんの`) })).toBeVisible();
    await expect(section.getByRole('link', { name: new RegExp(`^コメントを見る \\d+件\\(${b.handle}さんの`) })).toBeVisible();
    await expect(page.getByRole('link', { name: 'みんなの日記を見る' })).toHaveAttribute('aria-current', 'page');
  });

  test('says there are none when nobody you follow wrote on the date (US4-2)', async ({ context, page }) => {
    const { a } = await friendsWorld(context);
    await page.goto(`${viewPath(a)}/friends`);
    await expect(page.getByText('この日のみんなの日記はありません。')).toBeVisible();
  });

  test('leaves out pending, private and blocking users and other dates (US4-3)', async ({ context, page }) => {
    const { a, friend } = await friendsWorld(context);
    await friend('frp', 'public', 'ほりゅうちゅうの にっき', 'pending');
    const hidden = await friend('frv', 'private', 'ひこうかいの にっき');
    await friend('frok', 'public', 'みえる にっき');
    await seedStyledDiary(hidden, '2026-11-27', { style: 'text', body: 'べつの ひづけ', weather: 'sunny' });
    const blocker = await seedUser(uniqueHandle('frx'), 'public');
    await seedFollow(a, blocker);
    await seedStyledDiary(blocker, DATE, { style: 'text', body: 'ぶろっくした ひとの にっき', weather: 'sunny' });
    await seedBlock(blocker, a);
    await page.goto(`${viewPath(a)}/friends`);
    const section = page.getByRole('region', { name: 'みんなの日記' });
    await expect(section.getByText('みえる にっき')).toBeVisible();
    await expect(page.getByText('ひこうかいの にっき')).toHaveCount(0);
    await expect(page.getByText('ほりゅうちゅうの にっき')).toHaveCount(0);
    await expect(page.getByText('ぶろっくした ひとの にっき')).toHaveCount(0);
    await expect(page.getByText('べつの ひづけ')).toHaveCount(0);
  });

  test('offers to write and shows only the friends icon when you did not write that day', async ({ context, page }) => {
    const { a, friend } = await friendsWorld(context, { a: null });
    await friend('frb', 'public', 'びーの にっき');
    await page.goto(`${viewPath(a)}/friends`);
    await expect(page.getByRole('link', { name: 'この日の日記を書く' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'この日の画面に戻る' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'みんなの日記を見る' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('びーの にっき')).toBeVisible();
  });
});

// 044 FR-004・FR-006 による仕様変更: 0件の日記の先頭は、操作できない「♡ 0」の表示(読み上げは「いいね 0件」)。「いいねした人」は出ない
const ICON_NAMES = [/いいね 0件/, /^コメントを見る/, /^みんなの日記を見る/, /^お気に入り/, /^編集する/, /^削除する/, /^共有する/];

/** ページ内の7つのアイコンの名前が、この順に並んでいるか */
async function expectSevenInOrder(scope: Locator) {
  const items = scope.locator('a, button, .like-count').filter({ hasNot: scope.page().locator('[aria-hidden="true"]:only-child') });
  const names: string[] = [];
  for (const item of await items.all()) names.push((await item.getAttribute('aria-label')) ?? (await item.innerText()));
  let from = 0;
  for (const re of ICON_NAMES) {
    const at = names.findIndex((n, i) => i >= from && re.test(n));
    expect(at, `${String(re)} が順に見つかる`).toBeGreaterThanOrEqual(from);
    from = at + 1;
  }
}

test.describe('US1: seven icons on the notebook and the view screen', () => {
  test('shows the same seven icons in the same order on both screens, 44px or more, apart at 360px (US1-1〜US1-3、SC-001)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('s7a'), 'private');
    await seedStyledDiary(a, DATE, { style: 'text', body: 'ななつの にっき', weather: 'sunny' });
    await signInAs(context, a);
    await page.setViewportSize({ width: 360, height: 740 });
    await openOwnNotebookPage(page, a);
    await expect(page.getByText('ななつの にっき').first()).toBeVisible();
    const notebookRow = page.locator('.notebook__page .card-reactions').first();
    await expectSevenInOrder(notebookRow);
    await page.goto(viewPath(a));
    await expect(page.getByText('ななつの にっき')).toBeVisible();
    const viewRow = page.locator('.diary-view__icons .card-reactions');
    await expectSevenInOrder(viewRow);

    const boxes = [];
    for (const item of await viewRow.locator('a, button, .like-count').all()) {
      const b = await item.boundingBox();
      if (b && b.width > 1) boxes.push(b);
    }
    expect(boxes.length).toBeGreaterThanOrEqual(7);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const x = boxes[i];
        const y = boxes[j];
        if (!x || !y) continue;
        expect(x.x < y.x + y.width - 0.5 && y.x < x.x + x.width - 0.5 && x.y < y.y + y.height - 0.5 && y.y < x.y + x.height - 0.5).toBe(false);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('shows the name of the friends icon on hover and Tab, and hides it with Esc (US1-4)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('s7b'), 'private');
    await seedStyledDiary(a, DATE, { style: 'text', body: 'なまえの にっき', weather: 'sunny' });
    await signInAs(context, a);
    await page.goto(viewPath(a));
    const friends = page.getByRole('link', { name: 'みんなの日記を見る' });
    const name = friends.locator('.icon-link__name');
    const shown = async () => (await name.boundingBox())?.width ?? 0;
    await expect.poll(shown).toBeLessThanOrEqual(1);
    await friends.hover();
    await expect.poll(shown).toBeGreaterThan(20);
    await expect(name).toHaveText('みんなの日記を見る');
    await page.keyboard.press('Escape');
    await expect.poll(shown).toBeLessThanOrEqual(1);
    await page.mouse.move(0, 0);
    await friends.focus();
    await expect.poll(shown).toBeGreaterThan(20);
  });

  test('reaches each page with one operation from the view screen (SC-002)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('s7c'), 'private');
    await seedStyledDiary(a, DATE, { style: 'text', body: 'いどうの にっき', weather: 'sunny' });
    await signInAs(context, a);
    for (const [link, suffix] of [
      [/^コメントを見る/, 'comments'],
      [/^みんなの日記を見る/, 'friends'],
    ] as const) {
      await page.goto(viewPath(a));
      await page.getByRole('link', { name: link }).click();
      await expect(page).toHaveURL(`${viewPath(a)}/${suffix}`);
    }
    // 044 FR-006: 0件の日記の閲覧画面には「いいねした人」が出ない。「いいね」のページでは、0件でも出て今いるページを示す
    await page.goto(viewPath(a));
    await expect(likesLink(page)).toHaveCount(0);
    await page.goto(`${viewPath(a)}/likes`);
    await expect(likesLink(page, 0)).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('US5・US6: another person’s diary and the unread mark', () => {
  test('shows only the like and comment icons, no panels, and toggles the like without leaving the screen (US6-1〜US6-4、SC-007)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await page.goto(viewPath(w.owner));
      await expect(page.getByText('ななつの あいこんの にっき')).toBeVisible();
      const row = page.locator('.diary-view__icons .card-reactions');
      await expect(likesLink(row)).toHaveCount(0);
      await expect(commentsLink(row)).toBeVisible();
      await expect(row.getByRole('button', { name: /^(お気に入り|削除する|共有する)/ })).toHaveCount(0);
      await expect(row.getByRole('link', { name: /^(編集する|みんなの日記を見る)/ })).toHaveCount(0);
      await expect(page.getByRole('region', { name: '反応' })).toHaveCount(0);
      await expect(page.getByRole('list', { name: 'コメント一覧' })).toHaveCount(0);

      const like = row.getByRole('button', { name: /^いいね/ });
      await like.click();
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      await expect(likesLink(row, 1)).toBeVisible();
      await expect(page).toHaveURL(viewPath(w.owner));
      await like.click();
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await expect(likesLink(row)).toHaveCount(0);

      await commentsLink(row).click();
      await expect(page).toHaveURL(`${viewPath(w.owner)}/comments`);
      await expect(page.getByLabel('コメントを書く')).toBeVisible();
      await expect(commentsLink(page)).toHaveAttribute('aria-current', 'page');
      await page.goto(viewPath(w.owner));
      await like.click();
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      await likesLink(row).click();
      await expect(page).toHaveURL(`${viewPath(w.owner)}/likes`);
      await expect(likesLink(page)).toHaveAttribute('aria-current', 'page');
    } finally {
      await w.close();
    }
  });

  test('does not clear the unread mark by opening the view screen, but the likes and comments pages do (US5-2、SC-006)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(page, w.owner);
      await commentBy(page, w.owner, 'みどくの こめんと');
      await w.ownerPage.goto('/calendar');
      await expect(unreadMark(w.ownerPage, 2)).toBeVisible();
      await w.ownerPage.goto(viewPath(w.owner));
      await expect(w.ownerPage.getByText('ななつの あいこんの にっき')).toBeVisible();
      await w.ownerPage.goto('/calendar');
      await expect(unreadMark(w.ownerPage, 2)).toBeVisible();
      await w.ownerPage.goto(`${viewPath(w.owner)}/likes`);
      await expect(w.ownerPage.getByRole('list', { name: 'いいねした人' })).toBeVisible();
      await w.ownerPage.goto('/calendar');
      await expect(unreadMark(w.ownerPage, 1)).toBeVisible();
      await w.ownerPage.goto(`${viewPath(w.owner)}/comments`);
      await expect(w.ownerPage.getByRole('list', { name: 'コメント一覧' })).toBeVisible();
      await w.ownerPage.goto('/calendar');
      await expect(w.ownerPage.getByRole('link', { name: '新しい反応', exact: true })).toBeVisible();
      await expect(unreadMark(w.ownerPage, 1)).toHaveCount(0);
    } finally {
      await w.close();
    }
  });
});

test.describe('US7: a date without your own diary', () => {
  test('shows only the write link and the friends icon, and goes to the write screen (US7-1、US7-3)', async ({ context, page }) => {
    const { a, friend } = await friendsWorld(context, { a: null });
    await friend('s7f', 'public', 'ともだちの にっき');
    await page.goto(viewPath(a));
    const write = page.getByRole('link', { name: 'この日の日記を書く' });
    await expect(write).toBeVisible();
    await expect(page.getByRole('link', { name: 'みんなの日記を見る' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^(いいね|お気に入り|削除する|共有する)/ })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'みんなの日記' })).toHaveCount(0);
    await page.getByRole('link', { name: 'みんなの日記を見る' }).click();
    await expect(page).toHaveURL(`${viewPath(a)}/friends`);
    await expect(page.getByText('ともだちの にっき')).toBeVisible();
    await page.getByRole('link', { name: 'この日の日記を書く' }).click();
    await expect(page.getByLabel('文章')).toBeVisible();
  });
});

test.describe('US8: direct URLs and authorization', () => {
  test('shows only “見つかりません” when B opens A’s friends page, with or without A’s diary (US8-1)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      for (const date of [DATE, '2026-11-27']) {
        await page.goto(`${viewPath(w.owner, date)}/friends`);
        await expect(page.getByText('見つかりません')).toBeVisible();
        await expect(page.getByText('ななつの あいこんの にっき')).toHaveCount(0);
        await expect(page.getByRole('link', { name: /^(いいね|コメント|みんなの日記)を見る/ })).toHaveCount(0);
      }
    } finally {
      await w.close();
    }
  });

  test('treats likes and comments pages of unreadable diaries like missing diaries (US8-2、SC-005)', async ({ context, page }) => {
    const viewer = await seedUser(uniqueHandle('s8v'), 'private');
    await signInAs(context, viewer);
    const pending = await seedUser(uniqueHandle('s8p'), 'public');
    await seedFollow(viewer, pending, 'pending');
    const hidden = await seedUser(uniqueHandle('s8h'), 'private');
    const blocker = await seedUser(uniqueHandle('s8b'), 'public');
    await seedFollow(viewer, blocker);
    await seedBlock(blocker, viewer);
    const missing = await seedUser(uniqueHandle('s8m'), 'public');
    for (const u of [pending, hidden, blocker]) await seedStyledDiary(u, DATE, { style: 'text', body: 'よめない にっき', weather: 'sunny' });
    const texts = new Set<string>();
    for (const kind of ['likes', 'comments']) {
      for (const u of [pending, hidden, blocker, missing]) {
        await page.goto(`${viewPath(u)}/${kind}`);
        await expect(page.getByText('見つかりません')).toBeVisible();
        await expect(page.getByText('よめない にっき')).toHaveCount(0);
        await expect(page.getByRole('link', { name: /^(いいね|コメント)を見る/ })).toHaveCount(0);
        texts.add(await page.locator('main').innerText());
      }
    }
    // 日記がない場合と同じ表示(利用者名の違いを除く)
    expect(texts.size).toBe(1);
  });

  test('goes to the login page when signed out, and shows “見つかりません” for invalid dates and handles (US8-3、US8-4)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await context.clearCookies();
      await page.goto(`${viewPath(w.owner)}/likes`);
      await expect(page).toHaveURL(/\/login/);
      await signInAs(context, w.follower);
      for (const path of [`/users/${w.owner.handle}/diaries/2026-13-40/likes`, `/users/${w.owner.handle}/diaries/2026-13-40/comments`, `/users/${w.owner.handle}/diaries/2026-13-40/friends`, `/users/no%20such%20user/diaries/${DATE}/likes`]) {
        await page.goto(path);
        await expect(page.getByText('見つかりません')).toBeVisible();
      }
    } finally {
      await w.close();
    }
  });
});

test.describe('FR-006: long nicknames in the page headings', () => {
  test('does not scroll horizontally at 360px when the nickname is 20 ASCII letters (likes, comments, friends)', async ({ page, context }) => {
    // ニックネームは英数字だけで最長 20 文字まである。見出し(h1)に入るため、折り返せないと横スクロールが出る。幅は端末のフォントで変わる
    const suffix = Math.random().toString(36).slice(2, 16).padEnd(14, 'm');
    const owner = await seedUser(`wide_${suffix}`.slice(0, 20), 'public');
    const follower = await seedUser(`wwww_${suffix}`.slice(0, 20), 'private');
    await seedFollow(follower, owner);
    await seedStyledDiary(owner, DATE, { style: 'text', body: 'ながい なまえの にっき', weather: 'sunny' });
    await signInAs(context, follower);
    await page.setViewportSize({ width: 360, height: 740 });
    // 他人の日記のページ。046 FR-001・FR-002 による仕様変更: 見出しにニックネームが入らなくなったため、
    // 長いニックネームは見出しの下の日記(.diary-page__nickname)に入ることを確かめる。横スクロールがないことの確認(042 FR-006 の意図)は変えない
    for (const kind of ['likes', 'comments']) {
      await page.goto(`${viewPath(owner)}/${kind}`);
      await expect(page.locator('.diary-page__nickname')).toContainText(owner.handle);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
});
