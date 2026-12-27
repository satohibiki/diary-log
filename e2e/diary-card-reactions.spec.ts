// 020: 日記カードの「いいね」(記号と件数)と「コメントを見る」、閲覧画面の「いいね」ボタン
// 023: /feed は表紙の一覧になったため、日記のカードはユーザーページのノートのページの上で確かめる(期待値は同じ)
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedBlock, seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-25';
const ORIGIN = 'https://localhost:5173';
const headers = { origin: ORIGIN };
// SC-005: 操作の結果は1秒以内に表示に反映する
const SOON = { timeout: 1000 };

type World = {
  /** A: 日記を書いた本人 */
  owner: SeededUser;
  /** B: 画面を操作する承認済みのフォロワー(既定のページ) */
  viewer: SeededUser;
  /** F: もう1人の承認済みのフォロワー */
  other: SeededUser;
  ownerPage: Page;
  otherPage: Page;
  close: () => Promise<void>;
};

/**
 * 公開中の A(日記1件)と承認済みのフォロワー B・F。B を既定のページにする
 * (Firefox は、別のコンテキストの画面を axe で調べると異常終了するため)
 */
async function world(browser: Browser, context: BrowserContext): Promise<World> {
  const owner = await seedUser(uniqueHandle('cro'), 'public');
  const viewer = await seedUser(uniqueHandle('crv'), 'public');
  const other = await seedUser(uniqueHandle('crf'), 'private');
  await seedFollow(viewer, owner);
  await seedFollow(other, owner);
  await seedStyledDiary(owner, DATE, { style: 'text', body: 'けんすうを みる にっき', weather: 'sunny' });
  await signInAs(context, viewer);
  const ownerContext = await browser.newContext({ ignoreHTTPSErrors: true });
  const otherContext = await browser.newContext({ ignoreHTTPSErrors: true });
  await signInAs(ownerContext, owner);
  await signInAs(otherContext, other);
  return {
    owner,
    viewer,
    other,
    ownerPage: await ownerContext.newPage(),
    otherPage: await otherContext.newPage(),
    close: async () => {
      await ownerContext.close();
      await otherContext.close();
    },
  };
}

const viewPath = (owner: SeededUser) => `/users/${owner.handle}/diaries/${DATE}`;
const apiPath = (owner: SeededUser, rest: string) => `/api/v1/users/${owner.handle}/diaries/${DATE}/${rest}`;
const likeBy = async (page: Page, owner: SeededUser) => {
  const res = await page.request.put(apiPath(owner, 'like'), { data: { liked: true }, headers });
  expect(res.status()).toBe(200);
};
const commentBy = async (page: Page, owner: SeededUser, body: string) => {
  const res = await page.request.post(apiPath(owner, 'comments'), { data: { body }, headers });
  expect(res.status()).toBe(201);
};

/** 一覧の「いいね」ボタン(名前に件数と書き手を含む) */
const listLike = (scope: Page | Locator, owner: SeededUser) => scope.getByRole('button', { name: new RegExp(`^いいね \\d+件\\(${owner.handle}さんの`) });
const commentLink = (scope: Page | Locator, owner: SeededUser) =>
  scope.getByRole('link', { name: new RegExp(`^コメントを見る \\d+件\\(${owner.handle}さんの`) });
// 039 FR-022 による仕様変更: 見える文字は件数だけ。`.icon-link__name`(「コメントを見る」)は DOM に残るため、リンク全体の文字ではなく件数の要素で比べる
const commentCount = (link: Locator) => link.locator('.comment-link__count');
/** 閲覧画面の「いいね」ボタン(名前に日記を含まない) */
const viewLike = (page: Page) => page.getByRole('button', { name: /^いいね \d+件$/ });
// 044 FR-002・FR-005 による仕様変更: ボタンの見える内容は「ハート + 件数」(件数の要素 .like-tally__count で確かめる。ハートは塗りつぶし/線だけを fill で見分ける)。
// 件数のリンク「いいねを見る N件」は、文字のリンク「いいねした人を見る N件」(件数が 1 以上のとき)になった
const listLikers = (scope: Page | Locator, owner: SeededUser) => scope.getByRole('link', { name: new RegExp(`^いいねした人を見る \\d+件\\(${owner.handle}さんの`) });
const likeCountOf = (button: Locator) => button.locator('.like-tally__count');
const heart = (button: Locator, state: '♡' | '♥', options?: { timeout: number }) =>
  expect(button.locator('svg')).toHaveAttribute('fill', state === '♥' ? 'currentColor' : 'none', options);

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}

const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** 先の要素と後の要素が同じ行に、この順で並ぶ */
async function expectSideBySide(first: Locator, second: Locator) {
  const a = await first.boundingBox();
  const b = await second.boundingBox();
  if (!a || !b) throw new Error('要素が表示されていません');
  expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThan(4);
  expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
}

test.describe('US1: like count on the diary cards', () => {
  test('shows the symbol and the count, and follows the response when toggled (US1-1〜4、US1-8)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await page.goto(`/users/${w.owner.handle}`);
      const like = listLike(page, w.owner);
      await heart(like, '♡');
      await expect(likeCountOf(like)).toHaveText('0');
      await likeBy(w.otherPage, w.owner);
      await page.reload();
      await heart(like, '♡');
      await expect(likeCountOf(like)).toHaveText('1');
      await expect(like).toHaveAccessibleName(new RegExp(`^いいね 1件\\(${w.owner.handle}さんの2026年11月25日.*の日記\\)$`));
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await like.click();
      await heart(like, '♥', SOON);
      await expect(likeCountOf(like)).toHaveText('2', SOON);
      await expect(like).toHaveAccessibleName(/^いいね 2件/);
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      await like.click();
      await heart(like, '♡', SOON);
      await expect(likeCountOf(like)).toHaveText('1', SOON);
      await expect(like).toHaveAttribute('aria-pressed', 'false');
    } finally {
      await w.close();
    }
  });

  test('leaves a blocked follower out, on the feed, the user page and the calendar friends (US1-5、US1-7)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await seedStyledDiary(w.viewer, DATE, { style: 'text', body: 'じぶんの にっき', weather: 'cloudy' });
      // 042 FR-010 による仕様変更(E7): カレンダーのみんなの日記は、日付のみんなの日記のページ(/friends)にある
      const screens = [`/users/${w.owner.handle}`, `/users/${w.viewer.handle}/diaries/${DATE}/friends`];
      for (const path of screens) {
        await page.goto(path);
        await expect(likeCountOf(listLike(page, w.owner))).toHaveText('1');
      }
      await seedBlock(w.viewer, w.other);
      for (const path of screens) {
        await page.goto(path);
        await expect(likeCountOf(listLike(page, w.owner))).toHaveText('0');
        // 045: 開発用の画面では一覧が同時に 2 回読み込まれる。遅れた古い応答が押した結果を上書きしないよう、読み込みが終わってから押す(1 秒の上限は変えない)
        await page.waitForLoadState('networkidle');
        await listLike(page, w.owner).click();
        await heart(listLike(page, w.owner), '♥', SOON);
        await expect(likeCountOf(listLike(page, w.owner))).toHaveText('1', SOON);
        await listLike(page, w.owner).click();
        await heart(listLike(page, w.owner), '♡', SOON);
        await expect(likeCountOf(listLike(page, w.owner))).toHaveText('0', SOON);
      }
    } finally {
      await w.close();
    }
  });

  test('keeps the count and shows an error when the owner became private (US1-6)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await page.goto(`/users/${w.owner.handle}`);
      await expect(likeCountOf(listLike(page, w.owner))).toHaveText('1');
      expect((await w.ownerPage.request.patch('/api/v1/me', { data: { visibility: 'private' }, headers })).status()).toBe(200);
      await listLike(page, w.owner).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await heart(listLike(page, w.owner), '♡');
      await expect(likeCountOf(listLike(page, w.owner))).toHaveText('1');
      await expect(listLike(page, w.owner)).toHaveAttribute('aria-pressed', 'false');
    } finally {
      await w.close();
    }
  });
});

test.describe('US2: view comments from the diary cards', () => {
  test('puts the link with the comment count beside the like button and opens the view page (US2-1〜5、US2-7)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await page.goto(`/users/${w.owner.handle}`);
      const link = commentLink(page, w.owner);
      await expect(commentCount(link)).toHaveText('0');
      await commentBy(w.otherPage, w.owner, 'ふぉろわーの こめんと');
      await commentBy(w.ownerPage, w.owner, 'ほんにんの へんじ');
      await page.reload();
      await expect(commentCount(link)).toHaveText('2');
      await expect(link).toHaveAccessibleName(new RegExp(`^コメントを見る 2件\\(${w.owner.handle}さんの2026年11月25日.*の日記\\)$`));
      await expect(link.locator('svg[aria-hidden="true"]')).toBeVisible();
      await expectSideBySide(listLike(page, w.owner), link);
      await expect(page.getByText('この日記を開く')).toHaveCount(0);
      await link.click();
      // 042 FR-009 による仕様変更: コメントのリンクの移動先はコメントのページ
      await expect(page).toHaveURL(`${viewPath(w.owner)}/comments`);
      await expect(page.getByRole('list', { name: 'コメント一覧' })).toContainText('ほんにんの へんじ');

      await seedBlock(w.other, w.viewer);
      await page.goto(`/users/${w.owner.handle}`);
      await expect(commentCount(commentLink(page, w.owner))).toHaveText('1');
    } finally {
      await w.close();
    }
  });

  test('moves from the like button to the link with the keyboard and opens it with Enter (US2-6)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await page.goto(`/users/${w.owner.handle}`);
      await likeBy(w.otherPage, w.owner);
      await page.reload();
      await expect(commentLink(page, w.owner)).toBeVisible();
      await tabTo(page, new RegExp(`^いいね \\d+件\\(${w.owner.handle}さんの`), 'button');
      // 044 FR-008: ボタンの次は「いいねした人」(「いいね」のページへ)、その次がコメントのリンク
      const tab = test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
      await page.keyboard.press(tab);
      await expect(listLikers(page, w.owner)).toBeFocused();
      await page.keyboard.press(tab);
      await expect(commentLink(page, w.owner)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(`${viewPath(w.owner)}/comments`);
    } finally {
      await w.close();
    }
  });

  // Firefox は、追加のコンテキストがある状態の画面を axe で調べると異常終了するため、閲覧者の画面だけを使う
  test('keeps one row without horizontal scroll at 320px, even with long counts, and has no serious violations (US2-8、SC-006)', async ({ context, page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const owner = await seedUser(uniqueHandle('cro'), 'public');
    const viewer = await seedUser(uniqueHandle('crv'), 'public');
    await seedFollow(viewer, owner);
    await seedStyledDiary(owner, DATE, { style: 'text', body: 'けんすうを みる にっき', weather: 'sunny' });
    await signInAs(context, viewer);
    // 3桁の件数は、応答を差し替えて作る(データの作成を省く)
    await page.route('**/api/v1/users/*/notebook?*', async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { items: Record<string, unknown>[] };
      await route.fulfill({ response, json: { ...body, items: body.items.map((i) => ({ ...i, likeCount: 999, commentCount: 999 })) } });
    });
    await page.goto(`/users/${owner.handle}`);
    // Firefox は、ロールで要素を調べた後に axe を実行するとページが異常終了することがあるため、axe を先に実行する
    await page.locator('.card-reactions').waitFor();
    await expectNoSeriousViolations(page);
    await expect(commentCount(commentLink(page, owner))).toHaveText('999');
    await heart(listLike(page, owner), '♡');
    await expect(likeCountOf(listLike(page, owner))).toHaveText('999');
    await expectSideBySide(listLikers(page, owner), commentLink(page, owner));
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath('cards-320.png'), fullPage: true });
  });
});

test.describe('US3: your own diary cards', () => {
  test('shows the like count and the likers link before the comment link on the user page, favorites and new reactions (US3-1〜5)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(page, w.owner);
      await commentBy(page, w.owner, 'びーの こめんと');
      expect((await w.ownerPage.request.put(`/api/v1/me/diaries/${DATE}/favorite`, { data: { favorite: true }, headers })).status()).toBe(200);
      const unread = w.ownerPage.getByRole('link', { name: /^新しい反応\s*2件$/ });

      for (const path of [`/users/${w.owner.handle}`, '/favorites', '/reactions']) {
        await w.ownerPage.goto(path);
        // 029 FR-019 による仕様変更(監査 H2): `/users/<owner>` の回だけ、自分のノートは今日のページで開く。「前のページ」で seed の日付のページにしてから確かめる
        if (path.startsWith('/users/')) {
          await expect(w.ownerPage.getByRole('heading', { name: '今日の日記を書く' })).toBeVisible();
          await w.ownerPage.getByRole('button', { name: '前のページ' }).click();
        }
        const row = w.ownerPage.locator('.card-reactions');
        // 044 FR-004〜FR-006 による仕様変更: 「♡ と件数のリンク」ではなく、操作できない表示(♡ と件数)と、その右の「いいねした人」のリンク
        const count = row.locator('.like-count');
        const likers = listLikers(w.ownerPage, w.owner);
        const link = commentLink(w.ownerPage, w.owner);
        await expect(commentCount(link)).toHaveText('1');
        await expect(likeCountOf(count)).toHaveText('1');
        await heart(count, '♡');
        await expect(count).toContainText('いいね 1件');
        await expect(count.locator('a, button')).toHaveCount(0);
        await expect(likers).toHaveAttribute('href', `${viewPath(w.owner)}/likes`);
        // 039 FR-001 による仕様変更: 自分のノートの日記のページの行には、お気に入りなどの4つの操作のボタンが付く。「いいね」のボタンがないことだけを確かめる
        await expect(row.getByRole('button', { name: /^いいね/ })).toHaveCount(0);
        await expectSideBySide(count, likers);
        await expectSideBySide(likers, link);
        // 一覧を見るだけでは未読の印は消えない
        await expect(unread).toBeVisible();
      }
      await tabTo(w.ownerPage, new RegExp(`^コメントを見る 1件\\(${w.owner.handle}さんの`), 'link');
      await w.ownerPage.keyboard.press('Enter');
      await expect(w.ownerPage).toHaveURL(`${viewPath(w.owner)}/comments`);
    } finally {
      await w.close();
    }
  });
});

// 042 FR-013・FR-024 による仕様変更: いいねした人は閲覧画面ではなく「いいね」のページで見る
test.describe('US4: like button on the likes page', () => {
  test('shows the symbol and the count, matching the people who liked (US4-1〜6)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await page.goto(`${viewPath(w.owner)}/likes`);
      const like = viewLike(page);
      const people = page.getByRole('list', { name: 'いいねした人' }).getByRole('listitem');
      await heart(like, '♡');
      await expect(likeCountOf(like)).toHaveText('1');
      await expect(like).toHaveAccessibleName('いいね 1件');
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await like.click();
      await heart(like, '♥', SOON);
      await expect(likeCountOf(like)).toHaveText('2', SOON);
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      await expect(people).toHaveCount(2);
      await expect(people.filter({ hasText: w.viewer.handle })).toHaveCount(1);

      await seedBlock(w.viewer, w.other);
      await page.reload();
      await heart(like, '♥');
      await expect(likeCountOf(like)).toHaveText('1');
      await expect(people).toHaveCount(1);
      await expectNoSeriousViolations(page);

      expect((await w.ownerPage.request.patch('/api/v1/me', { data: { visibility: 'private' }, headers })).status()).toBe(200);
      await like.click();
      await expect(page.getByRole('alert')).toBeVisible();
      await heart(like, '♥');
      await expect(likeCountOf(like)).toHaveText('1');

      await w.ownerPage.goto(`${viewPath(w.owner)}/likes`);
      await expect(w.ownerPage.getByRole('list', { name: 'いいねした人' })).toBeVisible();
      await expect(viewLike(w.ownerPage)).toHaveCount(0);
    } finally {
      await w.close();
    }
  });
});

test.describe('US4: quick toggles on the likes page', () => {
  test('keeps the server state when an older likes reload arrives last (SC-005、FR-009)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(page, w.owner);
      await page.goto(`${viewPath(w.owner)}/likes`);
      const like = viewLike(page);
      const people = page.getByRole('list', { name: 'いいねした人' }).getByRole('listitem');
      await heart(like, '♥');
      await expect(likeCountOf(like)).toHaveText('1');

      // 次の「いいね」の読み直し1回だけ、内容は要求の時点のまま、届くのを 1.5 秒遅らせる
      let reads = 0;
      let delivered = false;
      await page.route(`**${apiPath(w.owner, 'likes')}`, async (route) => {
        const response = await route.fetch();
        const held = reads++ === 0;
        if (held) await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.fulfill({ response });
        if (held) delivered = true;
      });
      await like.click();
      await heart(like, '♡', SOON);
      await expect(likeCountOf(like)).toHaveText('0', SOON);
      await like.click();
      await heart(like, '♥', SOON);
      await expect(likeCountOf(like)).toHaveText('1', SOON);
      await expect.poll(() => delivered).toBe(true);
      // 遅れた応答が画面に届いた後の表示を確かめる
      await page.waitForTimeout(500);
      await heart(like, '♥', SOON);
      await expect(likeCountOf(like)).toHaveText('1', SOON);
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      await expect(people.filter({ hasText: w.viewer.handle })).toHaveCount(1);

      // 一覧も同じ状態(サーバーの状態)を示す
      await page.goto(`/users/${w.owner.handle}`);
      const listed = listLike(page, w.owner);
      await heart(listed, '♥');
      await expect(likeCountOf(listLike(page, w.owner))).toHaveText('1');
      await expect(listed).toHaveAttribute('aria-pressed', 'true');
    } finally {
      await w.close();
    }
  });
});

test.describe('privacy (T9)', () => {
  test('requests nothing outside this origin while showing the cards and the view page', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      const outside: string[] = [];
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.protocol !== 'data:' && url.protocol !== 'blob:' && url.origin !== ORIGIN) outside.push(url.origin);
      });
      await page.goto(`/users/${w.owner.handle}`);
      await expect(commentLink(page, w.owner)).toBeVisible();
      await commentLink(page, w.owner).click();
      await expect(viewLike(page)).toBeVisible();
      expect(outside).toEqual([]);
    } finally {
      await w.close();
    }
  });
});

// 039 FR-022〜FR-025: 全一覧のコメントのリンクは吹き出しと件数だけ。名前は吹き出しで見せ、押せる範囲は 44px 以上
test.describe('039: icon-only comment link', () => {
  async function seeded(browser: Browser, context: BrowserContext) {
    return world(browser, context);
  }

  test('shows only the count, keeps the name, and shows the name bubble on hover and focus until Esc (FR-022〜FR-024、SC-007)', async ({ browser, context, page }) => {
    const w = await seeded(browser, context);
    try {
      await commentBy(w.otherPage, w.owner, 'こめんと');
      const name = (link: Locator) => link.locator('.icon-link__name');
      // 隠れているときは 1px 四方に畳まれている(読み上げ用)。見せているときは文字の幅がある
      const shown = (link: Locator) => expect.poll(async () => ((await name(link).boundingBox())?.width ?? 0) > 20);
      const hidden = (link: Locator) => expect.poll(async () => ((await name(link).boundingBox())?.width ?? 0) <= 1);

      // 他人のノート(B から見た A のノート)
      await page.goto(`/users/${w.owner.handle}`);
      const link = commentLink(page, w.owner);
      await expect(commentCount(link)).toHaveText('1');
      await expect(link).toHaveAccessibleName(new RegExp(`^コメントを見る 1件\\(${w.owner.handle}さんの`));
      // 見える文字は件数だけ: 名前は隠れている
      await hidden(link).toBe(true);
      await link.hover();
      await shown(link).toBe(true);
      await expect(name(link)).toHaveText('コメントを見る');
      await page.keyboard.press('Escape');
      await hidden(link).toBe(true);
      await page.mouse.move(0, 0);
      await tabTo(page, new RegExp(`^コメントを見る 1件\\(${w.owner.handle}さんの`), 'link');
      await expect(link).toBeFocused();
      await shown(link).toBe(true);
      await page.keyboard.press('Escape');
      await hidden(link).toBe(true);
      await expect(link).toBeFocused();

      // 自分のノート(A。今日のページから前のページへ)
      await w.ownerPage.goto(`/users/${w.owner.handle}`);
      await w.ownerPage.getByRole('button', { name: '前のページ' }).click();
      await expect(commentCount(commentLink(w.ownerPage, w.owner))).toHaveText('1');

      // お気に入りの一覧
      expect((await w.ownerPage.request.put(`/api/v1/me/diaries/${DATE}/favorite`, { data: { favorite: true }, headers })).status()).toBe(200);
      await w.ownerPage.goto('/favorites');
      await expect(commentCount(commentLink(w.ownerPage, w.owner))).toHaveText('1');
    } finally {
      await w.close();
    }
  });

  test('is at least 44px by 44px and does not scroll horizontally at 360px (FR-025)', async ({ browser, context, page }) => {
    const w = await seeded(browser, context);
    try {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(`/users/${w.owner.handle}`);
      // locator.boundingBox() は使わない。Linux の Firefox では、要素の左端が小数(x ≈ 96.4)のとき float32 の丸めで
      // 幅が 43.99999 になる(レイアウトは 44px。getBoundingClientRect() と getComputedStyle() は 44 を返す)。
      // しきい値は 44 のまま、ページ内で実際のレイアウトの寸法を測る
      const box = await commentLink(page, w.owner).evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      });
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    } finally {
      await w.close();
    }
  });
});
