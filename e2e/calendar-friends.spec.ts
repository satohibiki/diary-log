// 013: カレンダーの色と印、日付の画面の「みんなの日記」
// 042 FR-010・FR-017・FR-025 による仕様変更(E7): 「みんなの日記」の欄は、日付の画面の「みんなの日記を見る」から移るページ(/friends)になった
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { BrowserContext, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedBlock, seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

// 対象は Chromium と WebKit(tasks.md T021)。360px の確認は各テストの中で幅を指定する
test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

/** 先月(今日より必ず前の月なので、日付は常に過去) */
const prev = (() => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return { month: `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}`, m: d.getMonth() + 1 };
})();
const day = (n: number) => `${prev.month}-${String(n).padStart(2, '0')}`;
const label = {
  own: `${String(prev.m)}月10日 絵日記あり`,
  friends: `${String(prev.m)}月11日 みんなの日記あり`,
  both: `${String(prev.m)}月12日 絵日記あり みんなの日記あり`,
  none: `${String(prev.m)}月13日 絵日記を書く`,
};

type World = { b: SeededUser; a: SeededUser; c: SeededUser; h: SeededUser };

/**
 * B(閲覧者)が承認済みでフォローする公開中の A・C と、範囲外の D(承認待ち)・E(非公開)・F(B をブロック)・G(関係なし)。
 * 10日: B だけ、11日: A だけ、12日: B・A・C、13日: D・E・F・G だけ。H は B の承認済みフォロワー
 */
async function seedWorld(): Promise<World> {
  const b = await seedUser(uniqueHandle('vb'), 'public');
  const a = await seedUser(uniqueHandle('va'), 'public');
  const c = await seedUser(uniqueHandle('vc'), 'public');
  const d = await seedUser(uniqueHandle('vd'), 'public');
  const e = await seedUser(uniqueHandle('ve'), 'private');
  const f = await seedUser(uniqueHandle('vf'), 'public');
  const g = await seedUser(uniqueHandle('vg'), 'public');
  const h = await seedUser(uniqueHandle('vh'), 'private');
  await seedFollow(b, a);
  await seedFollow(b, c);
  await seedFollow(b, d, 'pending');
  await seedFollow(b, e);
  await seedFollow(b, f);
  await seedBlock(f, b);
  await seedFollow(h, b);
  const text = (body: string) => ({ style: 'text' as const, body, weather: 'sunny' as const });
  await seedStyledDiary(b, day(10), text('びーの じゅうにち'));
  await seedStyledDiary(a, day(11), text('えーの じゅういちにち'));
  await seedStyledDiary(b, day(12), text('びーの じゅうににち'));
  await seedStyledDiary(a, day(12), text('えーの じゅうににち'));
  await seedStyledDiary(c, day(12), text('しーの じゅうににち'));
  for (const u of [d, e, f, g]) await seedStyledDiary(u, day(13), text(`はんいがいの ${u.handle}`));
  return { b, a, c, h };
}

async function openCalendar(context: BrowserContext, page: Page, w: World) {
  await signInAs(context, w.b);
  await page.goto(`/calendar?month=${prev.month}`);
  await expect(page.getByRole('link', { name: label.own, exact: true })).toBeVisible();
}

/** みんなの日記のページの一覧(ページの h1 が名前を表す) */
const sectionOf = (page: Page) => page.getByRole('region', { name: 'みんなの日記' });
const friendsIcon = (page: Page) => page.getByRole('link', { name: 'みんなの日記を見る' });
/** 日付の画面から「みんなの日記を見る」でその日付のページへ移る */
async function openFriendsPage(page: Page, w: World, date: string) {
  await friendsIcon(page).click();
  await expect(page).toHaveURL(`/users/${w.b.handle}/diaries/${date}/friends`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('のみんなの日記');
  // 045: 開発用の画面では、一覧が同時に 2 回読み込まれる。遅れた古い応答が「いいね」の結果を上書きしないよう、読み込みが終わってから操作する
  await page.waitForLoadState('networkidle');
}

test.describe('calendar marks (US2、SC-003)', () => {
  test('shows four kinds of days apart by class, mark and spoken label, with a legend', async ({ context, page }) => {
    const w = await seedWorld();
    await openCalendar(context, page, w);
    const own = page.getByRole('link', { name: label.own, exact: true });
    const friends = page.getByRole('link', { name: label.friends, exact: true });
    const both = page.getByRole('link', { name: label.both, exact: true });
    const none = page.getByRole('link', { name: label.none, exact: true });
    await expect(own).toHaveClass(/has-diary/);
    await expect(friends).toHaveClass(/following-only/);
    await expect(both).toHaveClass(/has-diary/);
    await expect(both).toHaveClass(/has-following/);
    await expect(none).not.toHaveClass(/has-diary|following-only/);
    // 点: みんなの日記がある日(自分とみんな・みんなだけ)にだけ付く
    await expect(both.locator('.day__following')).toHaveText('•');
    await expect(friends.locator('.day__following')).toHaveText('•');
    await expect(own.locator('.day__following')).toHaveCount(0);
    await expect(none.locator('.day__following')).toHaveCount(0);
    // 範囲外の利用者(D・E・F・G)だけが書いた日は、印も色もない
    await expect(none).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    // 2つのオレンジは色が違い、みんなだけの日は点線の枠が付く
    const bg = async (l: ReturnType<Page['locator']>) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await bg(own)).not.toBe(await bg(friends));
    await expect(friends).toHaveCSS('border-top-style', 'dashed');
    await expect(own).toHaveCSS('border-top-style', 'none');
    await expect(page.locator('ul.calendar-legend')).toContainText('みんなの日記だけがある日');
  });

  test('keeps the four kinds apart in grayscale by the frame and the dot (SC-003)', async ({ context, page }) => {
    const w = await seedWorld();
    await openCalendar(context, page, w);
    await page.addStyleTag({ content: 'html { filter: grayscale(1); }' });
    const friends = page.getByRole('link', { name: label.friends, exact: true });
    const both = page.getByRole('link', { name: label.both, exact: true });
    await expect(friends).toHaveCSS('border-top-style', 'dashed');
    await expect(both).toHaveCSS('border-top-style', 'none');
    await expect(both.locator('.day__following')).toBeVisible();
    await expect(page.getByRole('link', { name: label.own, exact: true }).locator('.day__following')).toHaveCount(0);
  });
});

test.describe('date screen (US1、US3)', () => {
  test('selecting a day with my diary and friends shows A and C below mine, with like and open (US1-1〜US1-3)', async ({ context, page }) => {
    const w = await seedWorld();
    await openCalendar(context, page, w);
    await page.getByRole('link', { name: label.both, exact: true }).click();
    await expect(page).toHaveURL(`/users/${w.b.handle}/diaries/${day(12)}`);
    await expect(page.getByText('びーの じゅうににち')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'みんなの日記' })).toHaveCount(0);
    await openFriendsPage(page, w, day(12));
    const section = sectionOf(page);
    await expect(section.getByText('えーの じゅうににち')).toBeVisible();
    await expect(section.getByText('しーの じゅうににち')).toBeVisible();
    // 自分の日記は欄に重ねて出ない
    await expect(section.getByText('びーの じゅうににち')).toHaveCount(0);
    const like = section.getByRole('button', { name: new RegExp(`^いいね \\d+件\\(${w.a.handle}さんの`) });
    await expect(like).toHaveAttribute('aria-pressed', 'false');
    await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await section.getByRole('link', { name: new RegExp(`^コメントを見る \\d+件\\(${w.a.handle}さんの`) }).click();
    // 042 FR-009 による仕様変更: コメントのリンクの移動先はコメントのページ
    await expect(page).toHaveURL(`/users/${w.a.handle}/diaries/${day(12)}/comments`);
  });

  test('a day only friends wrote offers to write and shows their diary; the link opens the editor (US1-5、US1-6)', async ({ context, page }) => {
    const w = await seedWorld();
    await openCalendar(context, page, w);
    await page.getByRole('link', { name: label.friends, exact: true }).click();
    await expect(page).toHaveURL(`/users/${w.b.handle}/diaries/${day(11)}`);
    await expect(page.getByRole('alert')).toHaveCount(0);
    // 042 FR-025: 自分の日記がない日は、書くリンクと「みんなの日記」のアイコンだけ(欄はない)
    await expect(friendsIcon(page)).toBeVisible();
    await expect(sectionOf(page)).toHaveCount(0);
    await openFriendsPage(page, w, day(11));
    await expect(sectionOf(page).getByText('えーの じゅういちにち')).toBeVisible();
    await expect(page.getByRole('link', { name: 'この日の日記を書く' })).toBeVisible();
    await expect(friendsIcon(page)).toHaveAttribute('aria-current', 'page');
    await page.getByRole('link', { name: 'この日の日記を書く' }).click();
    await expect(page).toHaveURL(`/diaries/new?date=${day(11)}`);
  });

  test('a day only I wrote shows the empty message (US1-4)', async ({ context, page }) => {
    const w = await seedWorld();
    await openCalendar(context, page, w);
    await page.getByRole('link', { name: label.own, exact: true }).click();
    await expect(page.getByText('びーの じゅうにち')).toBeVisible();
    await openFriendsPage(page, w, day(10));
    await expect(page.getByText('この日のみんなの日記はありません。')).toBeVisible();
  });

  test('a day nobody in range wrote opens the editor directly and the feed has nothing for it (US1-7、US3-1、SC-002)', async ({ context, page }) => {
    const w = await seedWorld();
    await openCalendar(context, page, w);
    const res = await page.request.get(`/api/v1/feed?date=${day(13)}`);
    expect(await res.json()).toEqual({ items: [], nextCursor: null });
    await page.getByRole('link', { name: label.none, exact: true }).click();
    await expect(page).toHaveURL(`/diaries/new?date=${day(13)}`);
  });

  test('a follower opening my date screen sees no section and sends no feed request (US3-5)', async ({ browser }) => {
    const w = await seedWorld();
    const followerContext: BrowserContext = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      await signInAs(followerContext, w.h);
      const hPage = await followerContext.newPage();
      const feedRequests: string[] = [];
      hPage.on('request', (r) => {
        if (r.url().includes('/api/v1/feed')) feedRequests.push(r.url());
      });
      await hPage.goto(`/users/${w.b.handle}/diaries/${day(12)}`);
      await expect(hPage.getByText('びーの じゅうににち')).toBeVisible();
      await expect(hPage.getByRole('heading', { name: 'みんなの日記' })).toHaveCount(0);
      // 他人の日記には「みんなの日記」のアイコンも出ない
      await expect(friendsIcon(hPage)).toHaveCount(0);
      await hPage.waitForLoadState('networkidle');
      expect(feedRequests).toEqual([]);
    } finally {
      await followerContext.close();
    }
  });
});

test.describe('keyboard, layout and accessibility (FR-020、FR-021、US2-8)', () => {
  test('operates from the calendar to writing and liking with the keyboard only', async ({ context, page }) => {
    const w = await seedWorld();
    await openCalendar(context, page, w);
    await tabTo(page, label.friends, 'link');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/users/${w.b.handle}/diaries/${day(11)}`);
    await tabTo(page, 'みんなの日記を見る', 'link');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/users/${w.b.handle}/diaries/${day(11)}/friends`);
    await expect(sectionOf(page).getByText('えーの じゅういちにち')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await tabTo(page, new RegExp(`^いいね \\d+件\\(${w.a.handle}さんの`), 'button');
    await page.keyboard.press('Enter');
    await expect(sectionOf(page).getByRole('button', { name: new RegExp(`^いいね \\d+件\\(${w.a.handle}さんの`) })).toHaveAttribute('aria-pressed', 'true');
    await tabTo(page, 'この日の日記を書く', 'link');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/diaries/new?date=${day(11)}`);
  });

  test('has no serious violations and no horizontal scroll at 360px on the calendar and the date screen', async ({ context, page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const w = await seedWorld();
    await openCalendar(context, page, w);
    const check = async () => {
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.help} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    };
    await check();
    await page.getByRole('link', { name: label.both, exact: true }).click();
    await expect(page.getByText('びーの じゅうににち')).toBeVisible();
    await check();
    await openFriendsPage(page, w, day(12));
    await expect(sectionOf(page).getByText('えーの じゅうににち')).toBeVisible();
    await check();
  });
});

