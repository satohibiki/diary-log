// 023: みんなの日記をノートとして、ページをめくって読む
import { expect, test } from './helpers/test.ts';
import type { Browser, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedBlock, seedFollow, seedStyledDiary, seedTextDiaries, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

// 対象は Chromium と WebKit(tasks.md T007)
test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

const ORIGIN = 'https://localhost:5173';
const text = (body: string) => ({ style: 'text' as const, body, weather: 'sunny' as const });
const jan = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
const janDates = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => jan(from + i));
const bodyOf = (date: string) => `ぺーじ ${date}`;
const region = (page: Page, who: SeededUser) => page.getByRole('region', { name: `${who.handle}さんのノート` });
const prev = (page: Page) => page.getByRole('button', { name: '前のページ' });
const next = (page: Page) => page.getByRole('button', { name: '次のページ' });
// 024: 「前」にめくる間は、入ってくる日記の写しがめくる紙にもあるため、動かない層(.notebook__page)で確かめる
const shows = (page: Page, date: string) => expect(page.locator('.notebook__page').getByText(bodyOf(date), { exact: true })).toBeVisible();

type World = { a: SeededUser; b: SeededUser; c: SeededUser; d: SeededUser; e: SeededUser; f: SeededUser; g: SeededUser };

/**
 * A(閲覧者)が承認済みでフォローする公開中の B(日記 1月1日〜3日)・C(最新 1月5日)と、範囲外の
 * D(承認待ち)・E(非公開)・F(A をブロック)・G(日記が0件)。A 自身にも1月3日の日記がある
 */
async function seedWorld(): Promise<World> {
  const a = await seedUser(uniqueHandle('na'), 'public');
  const b = await seedUser(uniqueHandle('nb'), 'public');
  const c = await seedUser(uniqueHandle('nc'), 'public');
  const d = await seedUser(uniqueHandle('nd'), 'public');
  const e = await seedUser(uniqueHandle('ne'), 'private');
  const f = await seedUser(uniqueHandle('nf'), 'public');
  const g = await seedUser(uniqueHandle('ng'), 'public');
  await seedFollow(a, b);
  await seedFollow(a, c);
  await seedFollow(a, d, 'pending');
  await seedFollow(a, e);
  await seedFollow(a, f);
  await seedBlock(f, a);
  await seedFollow(a, g);
  await seedTextDiaries(b, janDates(1, 3), bodyOf);
  await seedTextDiaries(c, [jan(5)], bodyOf);
  await seedTextDiaries(a, [jan(3)], bodyOf);
  for (const u of [d, e, f]) await seedStyledDiary(u, jan(4), text(`はんいがい ${u.handle}`));
  return { a, b, c, d, e, f, g };
}

/** 閲覧者として別のコンテキストを開く */
async function readerPage(browser: Browser, reader: SeededUser, options: { viewport?: { width: number; height: number }; hasTouch?: boolean } = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, ...options });
  await signInAs(context, reader);
  return { context, page: await context.newPage() };
}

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

test.describe('US1: choose a notebook', () => {
  test('lists covers newest first, opens the latest page, and hides out-of-range people (US1-1〜US1-3、US1-5、US1-7、US1-9、SC-001)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.goto('/feed');
      const covers = page.getByRole('link', { name: /さんのノート 最新/ });
      await expect(covers).toHaveCount(2);
      await expect(covers.nth(0)).toHaveAccessibleName(new RegExp(`^${w.c.handle}さんのノート 最新 2026年1月5日`));
      await expect(covers.nth(1)).toHaveAccessibleName(new RegExp(`^${w.b.handle}さんのノート 最新 2026年1月3日`));
      // 表紙には日記の内容も反応もない
      await expect(page.getByText('ぺーじ', { exact: false })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^いいね/ })).toHaveCount(0);
      for (const hidden of [w.d, w.e, w.f, w.g]) await expect(page.getByRole('link', { name: new RegExp(`^${hidden.handle}さん`) })).toHaveCount(0);

      // メニューの「みんなの日記」と表紙の選択の2回で最新のページ
      await covers.nth(1).click();
      await expect(page).toHaveURL(`/users/${w.b.handle}`);
      await expect(region(page, w.b)).toBeVisible();
      await shows(page, jan(3));
      await expect(page.getByText(bodyOf(jan(2)), { exact: true })).toHaveCount(0);

      // 直接 URL を開いても同じ
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));

      // 承認待ちの D のページは、承認後に読める旨だけで、ノートがない
      await page.goto(`/users/${w.d.handle}`);
      await expect(page.getByText('フォローの申請が承認されると、この人が公開している絵日記を読めます。')).toBeVisible();
      await expect(page.getByRole('region', { name: /のノート$/ })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('keeps the date screen’s “みんなの日記” as a list (US1-4、FR-022)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      // 042 FR-010 による仕様変更(E7): 日付の画面ではなく、その日付のみんなの日記のページにある
      await page.goto(`/users/${w.a.handle}/diaries/${jan(3)}/friends`);
      const friends = page.getByRole('region', { name: 'みんなの日記' });
      await expect(friends.getByText(bodyOf(jan(3)), { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('explains with a link when there is no readable notebook (US1-6)', async ({ browser }) => {
    const lonely = await seedUser(uniqueHandle('nl'));
    const { context, page } = await readerPage(browser, lonely);
    try {
      await page.goto('/feed');
      await expect(page.getByText('まだ読めるノートがありません。フォローを申請し、承認されると、その人のノートがここに並びます。')).toBeVisible();
      await expect(page.getByRole('link', { name: 'フォローの管理' })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('chooses a cover and opens the notebook with the keyboard only (US1-8、SC-003)', async ({ browser, browserName }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.goto('/feed');
      const target = page.getByRole('link', { name: new RegExp(`^${w.b.handle}さんのノート`) });
      // macOS の WebKit はリンクへ Option+Tab で移動する
      const key = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
      for (let i = 0; i < 40 && !(await target.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press(key);
      await expect(target).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(`/users/${w.b.handle}`);
      await shows(page, jan(3));
    } finally {
      await context.close();
    }
  });
});

test.describe('US2: flip the pages', () => {
  test('flips with the buttons, arrow keys and touch swipes, and the ends are disabled (US2-1〜US2-6)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, { hasTouch: true });
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      // めくる間に、URL の date でノートを開き直す要求が出ないこと(026。自分が書いた date で開き直すと、ページが戻る)
      const reopened: string[] = [];
      page.on('request', (req) => {
        const url = req.url();
        if (url.includes('/notebook?') && url.includes('date=')) reopened.push(url);
      });
      // 027 FR-011〜FR-014 による仕様変更(023 US2-3・US2-4 の置き換え): 端では表紙・裏表紙へめくれ、その先で使えない
      await expect(next(page)).toBeEnabled();
      await prev(page).click();
      await shows(page, jan(2));
      await page.keyboard.press('ArrowLeft');
      await shows(page, jan(1));
      await expect(prev(page)).toBeEnabled();
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('.notebook__page .cover-board--front')).toBeVisible();
      await expect(prev(page)).toBeDisabled();
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('.notebook__page .cover-board--front')).toBeVisible();
      await page.keyboard.press('ArrowRight');
      await shows(page, jan(1));
      await page.keyboard.press('ArrowRight');
      await shows(page, jan(2));
      await swipe(page, [100, 200], [200, 210]);
      await shows(page, jan(1));
      await swipe(page, [200, 200], [100, 200]);
      await shows(page, jan(2));
      // 縦の動きが大きいときはめくらない
      await swipe(page, [100, 100], [180, 260]);
      await shows(page, jan(2));
      // いいねのボタンにフォーカスがあるときの → はめくらない
      await page.getByRole('button', { name: /^いいね/ }).focus();
      await page.keyboard.press('ArrowRight');
      await shows(page, jan(2));
      expect(reopened).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('shows a turning leaf by default and none when motion is reduced (US2-7、FR-010)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      await prev(page).click();
      const leaf = page.locator('.notebook__leaf');
      await expect(leaf).toHaveCount(1);
      // 024: 読み上げ・フォーカスの対象外にするのは、めくる紙を入れた枠(.notebook__turn)全体
      await expect(page.locator('.notebook__turn')).toHaveAttribute('aria-hidden', 'true');
      // 動きの途中で続けてめくると、さらに1ページ進み、紙は1つだけ
      await prev(page).click();
      await shows(page, jan(1));
      await expect(leaf).toHaveCount(1);
      await expect(leaf).toHaveCount(0);

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await next(page).click();
      await shows(page, jan(2));
      await expect(page.locator('.notebook__leaf')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('does not scroll sideways at 360px and keeps vertical scrolling (US2-10、SC-004)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, { viewport: { width: 360, height: 740 }, hasTouch: true });
    try {
      await page.goto(`/users/${w.b.handle}`);
      await shows(page, jan(3));
      const noSideScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
      expect(await noSideScroll()).toBe(true);
      await prev(page).click();
      expect(await noSideScroll()).toBe(true);
      const reach = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight);
      if (reach) {
        await page.evaluate(() => { window.scrollTo(0, 200); });
        await shows(page, jan(2));
      }
    } finally {
      await context.close();
    }
  });

  test('reads every page in order through a 25-diary notebook by prefetching (FR-013)', async ({ browser }) => {
    const w = await seedWorld();
    const author = await seedUser(uniqueHandle('nz'), 'public');
    await seedFollow(w.a, author);
    await seedTextDiaries(author, janDates(1, 25), bodyOf);
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${author.handle}`);
      await shows(page, jan(25));
      for (let day = 24; day >= 1; day--) {
        await prev(page).click();
        await shows(page, jan(day));
      }
      // 027 による仕様変更: 最初のページの先は表紙。表紙で「前のページ」が使えない
      await expect(prev(page)).toBeEnabled();
      await prev(page).click();
      await expect(page.locator('.notebook__page .cover-board--front')).toBeVisible();
      await expect(prev(page)).toBeDisabled();
    } finally {
      await context.close();
    }
  });

  test('shows a failure with a retry beyond the loaded range when offline, and reads after coming back (FR-014)', async ({ browser }) => {
    const author = await seedUser(uniqueHandle('nz'), 'public');
    const reader = await seedUser(uniqueHandle('nr'));
    await seedFollow(reader, author);
    await seedTextDiaries(author, janDates(1, 25), bodyOf);
    const { context, page } = await readerPage(browser, reader);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${author.handle}`);
      await shows(page, jan(25));
      for (let day = 24; day >= 20; day--) await prev(page).click();
      await context.setOffline(true);
      for (let day = 19; day >= 16; day--) {
        await prev(page).click();
        await shows(page, jan(day));
      }
      await prev(page).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.getByRole('button', { name: '再試行' })).toBeVisible();
      // 027: 読み込みに失敗したときは表紙を出さない(FR-015)
      await expect(page.locator('.cover-board')).toHaveCount(0);
      await context.setOffline(false);
      await page.getByRole('button', { name: '再試行' }).click();
      await shows(page, jan(15));
    } finally {
      await context.close();
    }
  });
});

test.describe('US3: reactions on the page', () => {
  test('likes a page, keeps it after flipping, and opens the view screen to comment (US3-1、US3-2、US3-4)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await prev(page).click();
      await shows(page, jan(2));
      const like = page.getByRole('button', { name: /^いいね \d+件/ });
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await like.click();
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      await prev(page).click();
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await next(page).click();
      await expect(like).toHaveAttribute('aria-pressed', 'true');

      await page.getByRole('link', { name: /^コメントを見る/ }).click();
      // 042 FR-009・FR-012 による仕様変更: コメントのページでコメントを書く
      await expect(page).toHaveURL(`/users/${w.b.handle}/diaries/${jan(2)}/comments`);
      // 045: コメントの一覧は開発用の画面で 2 回読み込まれる。遅れた古い応答が投稿の後に届くと、投稿したコメントが消えるため、読み込みが終わってから書く
      await page.waitForLoadState('networkidle');
      await page.getByLabel('コメントを書く').fill('めくって よみました');
      await page.getByRole('button', { name: '投稿する' }).click();
      await expect(page.getByRole('list', { name: 'コメント一覧' })).toContainText('めくって よみました');
    } finally {
      await context.close();
    }
  });
});

test.describe('US4: the page stays in the URL', () => {
  test('keeps the page on reload, and returns to it from the view screen (US4-1、US3-3)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.b.handle}`);
      await prev(page).click();
      await prev(page).click();
      await shows(page, jan(1));
      await expect(page).toHaveURL(`/users/${w.b.handle}?date=${jan(1)}`);
      await page.reload();
      await shows(page, jan(1));
      await next(page).click();
      await shows(page, jan(2));
      await page.getByRole('link', { name: /^コメントを見る/ }).click();
      // 042 FR-009 による仕様変更: 移動先はコメントのページ
      await expect(page).toHaveURL(`/users/${w.b.handle}/diaries/${jan(2)}/comments`);
      await page.goBack();
      await expect(page).toHaveURL(`/users/${w.b.handle}?date=${jan(2)}`);
      await shows(page, jan(2));
    } finally {
      await context.close();
    }
  });

  test('shows no content and the same sentence for a revoked, missing or malformed date or ID (US4-2、US4-3)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      const unreadable = page.getByText('このページは開けません。日記がないか、閲覧できません。');
      for (const query of ['2026-01-04', '2026-02-30', 'abc', '..%2Fx']) {
        await page.goto(`/users/${w.b.handle}?date=${query}`);
        await expect(unreadable).toBeVisible();
        await expect(page.getByText('ぺーじ', { exact: false })).toHaveCount(0);
        await expect(page.getByRole('link', { name: '最新のページを開く' })).toHaveAttribute('href', `/users/${w.b.handle}`);
      }
      await page.goto(`/users/${w.b.handle}?date=${jan(2)}`);
      await shows(page, jan(2));
      // 相手が非公開にした後は、同じ URL で内容が出ない
      const owner = await context.browser()?.newContext({ ignoreHTTPSErrors: true });
      if (!owner) throw new Error('browser');
      await signInAs(owner, w.b);
      const res = await owner.request.patch('/api/v1/me', { data: { visibility: 'private' }, headers: { origin: ORIGIN } });
      expect(res.status()).toBe(200);
      await owner.close();
      await page.goto(`/users/${w.b.handle}?date=${jan(2)}`);
      await expect(unreadable).toBeVisible();
      await expect(page.getByText(bodyOf(jan(2)), { exact: true })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

test.describe('privacy of reading (FR-015, FR-021)', () => {
  test('leaves no diary content or date in the device storage and sends no request to another origin', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      const outside: string[] = [];
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.origin !== ORIGIN && url.protocol.startsWith('http')) outside.push(request.url());
      });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/feed');
      await page.getByRole('link', { name: new RegExp(`^${w.b.handle}さんのノート`) }).click();
      await shows(page, jan(3));
      await prev(page).click();
      await prev(page).click();
      await shows(page, jan(1));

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
      expect(outside).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
