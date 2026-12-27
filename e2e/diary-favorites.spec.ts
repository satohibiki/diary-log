// 010: 日記のお気に入り(登録・解除、お気に入り画面、カレンダー、フォロワーの表示、エクスポート・インポート)
import { expect, test } from './helpers/test.ts';
import type { Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

let handle: string;
let owner: SeededUser;
test.beforeEach(async ({ context }) => {
  handle = uniqueHandle('fav');
  owner = await seedUser(handle, 'private');
  await signInAs(context, owner);
});

/** 先月の日付(カレンダーで「前の月」に表示される) */
function lastMonth(day: number) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, day);
  return { date: `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`, month: d.getMonth() + 1 };
}

/**
 * Tab だけで、名前のついた要素にフォーカスを移す(マウスと直接の移動を使わない。SC-007)。
 * 進む向きで届かなければ、戻る向き(Shift+Tab)でも探す。閲覧画面にコメント欄(011)ができたため、Firefox では最後のボタンの後に
 * Tab を押してもメニューへ戻らない(入力欄に移る)。共通メニューは閲覧画面の先頭にあり、Shift+Tab でキーボードだけで届く
 */
async function tabTo(page: Page, name: string | RegExp, role: 'button' | 'link') {
  // macOS の WebKit は Safari の既定どおり、Option+Tab でボタンやリンクへ移動する
  const key = page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
  const target = typeof name === 'string' ? page.getByRole(role, { name, exact: true }) : page.getByRole(role, { name }).first();
  for (const press of [key, `Shift+${key}`]) {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press(press);
      if (await target.evaluate((el) => el === document.activeElement)) return;
    }
  }
  throw new Error(`Tab で「${String(name)}」に到達できませんでした`);
}

test.describe('US1: register and unregister', () => {
  test('toggles with the keyboard only and keeps the state after a reload', async ({ page }) => {
    const { date } = lastMonth(10);
    await seedStyledDiary(owner, date, { style: 'text', body: 'おきにいりに する にっき', weather: 'sunny' });
    await page.goto(`/users/${handle}/diaries/${date}`);
    await expect(page.getByText('おきにいりに する にっき')).toBeVisible();

    const toggle = page.getByRole('button', { name: 'お気に入り', exact: true });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('img', { name: 'お気に入り' })).toHaveCount(0);

    await tabTo(page, 'お気に入り', 'button');
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('img', { name: 'お気に入り' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('img', { name: 'お気に入り' })).toBeVisible();

    await tabTo(page, 'お気に入り', 'button');
    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('img', { name: 'お気に入り' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'false');
  });

  test('keeps the display and shows an error when pressed offline (SC-001)', async ({ page, context }) => {
    const { date } = lastMonth(11);
    await seedStyledDiary(owner, date, { style: 'line', body: 'おふらいんの いちぎょう' });
    await page.goto(`/users/${handle}/diaries/${date}`);
    await expect(page.getByText('おふらいんの いちぎょう')).toBeVisible();
    // 042 FR-017 による仕様変更(E8): 反応の欄(いいね一覧)は閲覧画面から無くなった。アイコンの列が出てからオフラインにする
    // 044 FR-006 による仕様変更: 0件の日記には「いいねした人」のリンクが出ないため、列のコメントのリンクが出るのを待つ
    await expect(page.getByRole('link', { name: /^コメントを見る/ })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
    // お気に入りのボタンの通知だけを確かめる(反応の欄の通知と取り違えない)。
    // 032 FR-012 による仕様変更: 操作の列の入れ物が .favorite-toggle から .diary-actions に変わった(通知の文言と対象は同じ)
    await expect(page.locator('.diary-actions').getByRole('alert')).toHaveText(
      'インターネットに接続できません。接続を確認してから、もう一度お試しください',
    );
    await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('img', { name: 'お気に入り' })).toHaveCount(0);
    await context.setOffline(false);
  });
});

test.describe('US2: favorites page', () => {
  test('lists only the favorites newest first and opens them, with the keyboard only (SC-007)', async ({ page }) => {
    const days = [12, 13, 14].map(lastMonth);
    for (const [i, { date }] of days.entries()) await seedStyledDiary(owner, date, { style: 'line', body: `にっき${String(i)}` });
    // 1件目と3件目を登録する(閲覧画面を開くところまでは URL で移動してよい)
    for (const i of [0, 2]) {
      await page.goto(`/users/${handle}/diaries/${days[i]?.date ?? ''}`);
      await expect(page.getByText(`にっき${String(i)}`)).toBeVisible();
      await tabTo(page, 'お気に入り', 'button');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'true');
    }

    // ここからはキーボードだけ: 共通メニューの「お気に入り」を開く
    await tabTo(page, 'お気に入り', 'link');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'お気に入り' })).toBeVisible();
    await expect(page.getByText('にっき0')).toBeVisible();
    await expect(page.getByText('にっき2')).toBeVisible();
    await expect(page.getByText('にっき1')).toHaveCount(0);
    const order = await page.locator('article.diary-page .ruled-text').allTextContents();
    expect(order).toEqual(['にっき2', 'にっき0']);

    await tabTo(page, /^コメントを見る/, 'link');
    await page.keyboard.press('Enter');
    // 042 FR-012 による仕様変更(E6): コメントのリンクの移動先はコメントのページ。日記の画面へは「日記に戻る」で戻る
    // 046 FR-001・FR-002 による仕様変更: 見出しは日付・ニックネームを含まず固定の文言だけ
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('コメント');
    await tabTo(page, '日記に戻る', 'link');
    await page.keyboard.press('Enter');
    await expect(page.getByText('にっき2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'true');

    // 閲覧画面で解除し(Space)、お気に入り画面に戻ると消えている
    await tabTo(page, 'お気に入り', 'button');
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await tabTo(page, 'お気に入り', 'link');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'お気に入り' })).toBeVisible();
    await expect(page.getByText('にっき0')).toBeVisible();
    await expect(page.getByText('にっき2')).toHaveCount(0);
  });

  test('shows the empty text when there are no favorites', async ({ page }) => {
    await seedStyledDiary(owner, lastMonth(15).date, { style: 'line', body: 'ふつうの にっき' });
    await page.goto('/calendar');
    await tabTo(page, 'お気に入り', 'link');
    await page.keyboard.press('Enter');
    await expect(page.getByText('お気に入りの日記はまだありません。日記を開いて「お気に入りに登録」を押すと、ここに表示されます。')).toBeVisible();
  });

  test('redirects to the login page when signed out (US2-6)', async ({ page, context }) => {
    await context.clearCookies();
    await page.goto('/favorites');
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('US3: calendar star', () => {
  test('marks only the favorite date, opens it, and does not scroll horizontally (US3-2, US3-6, SC-006)', async ({ page }) => {
    const days = [20, 21, 22].map(lastMonth);
    for (const [i, { date }] of days.entries()) await seedStyledDiary(owner, date, { style: 'line', body: `かれんだー${String(i)}` });
    const target = days[1];
    if (!target) throw new Error('日付がありません');
    await page.goto(`/users/${handle}/diaries/${target.date}`);
    await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
    await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await page.goto('/calendar');
    await page.getByRole('button', { name: '前の月' }).click();
    const star = page.getByRole('link', { name: `${String(target.month)}月21日 絵日記あり お気に入り` });
    await expect(star).toBeVisible();
    await expect(star).toContainText('★');
    await expect(page.getByRole('link', { name: `${String(target.month)}月20日 絵日記あり`, exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: `${String(target.month)}月22日 絵日記あり`, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await star.click();
    await expect(page.getByText('かれんだー1')).toBeVisible();
    await expect(page.getByRole('img', { name: 'お気に入り' })).toBeVisible();
  });
});

test.describe('US4: follower sees the star', () => {
  test('shows the star to an approved follower, drops it on unregister, and hides everything when private (US4-1、US4-4、US4-5)', async ({ page, context, browser }) => {
    const publicOwner = await seedUser(uniqueHandle('pub'), 'public');
    const follower = await seedUser(uniqueHandle('flw'), 'private');
    await seedFollow(follower, publicOwner);
    const { date } = lastMonth(16);
    await seedStyledDiary(publicOwner, date, { style: 'line', body: 'こうかいの にっき' });

    // A: 自分の日記をお気に入りに登録し、公開中の注意書きを確かめる
    await signInAs(context, publicOwner);
    await page.goto(`/users/${publicOwner.handle}/diaries/${date}`);
    await expect(page.getByText('公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。')).toBeVisible();
    await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
    await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'true');

    // B: フォロワーの画面で星マークが見え、切り替えボタンはない
    const followerContext = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      await signInAs(followerContext, follower);
      const b = await followerContext.newPage();
      // 023: /feed は表紙の一覧になったため、フォロワーはその人のノートのページ(ユーザーページ)で読む
      await b.goto(`/users/${publicOwner.handle}`);
      await expect(b.getByText('こうかいの にっき')).toBeVisible();
      await expect(b.getByRole('img', { name: 'お気に入り' })).toBeVisible();
      await expect(b.getByRole('button', { name: 'お気に入り', exact: true })).toHaveCount(0);

      // A が解除 → B の再読み込みで消える
      await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
      await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'false');
      await b.reload();
      await expect(b.getByText('こうかいの にっき')).toBeVisible();
      await expect(b.getByRole('img', { name: 'お気に入り' })).toHaveCount(0);

      // 再び登録して A が非公開に切り替える → B から日記が見えない
      await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
      await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await page.goto('/profile');
      page.once('dialog', (dialog) => void dialog.accept());
      await page.getByRole('radio', { name: /公開しない/ }).click();
      await expect(page.getByRole('radio', { name: /公開しない/ })).toBeChecked();
      await b.reload();
      await expect(b.getByText('こうかいの にっき')).toHaveCount(0);
      await b.goto(`/users/${publicOwner.handle}/diaries/${date}`);
      await expect(b.getByText('こうかいの にっき')).toHaveCount(0);
      await expect(b.getByRole('img', { name: 'お気に入り' })).toHaveCount(0);
    } finally {
      await followerContext.close();
    }
  });
});

test.describe('US5: export and import', () => {
  test('round-trips favorites to another account and shows them on the favorites page and the calendar (US5-1, SC-005)', async ({ page, browser }) => {
    const [a, b, c] = [23, 24, 25].map(lastMonth);
    if (!a || !b || !c) throw new Error('日付がありません');
    await seedStyledDiary(owner, a.date, { style: 'text', body: 'ほぞんの いち', weather: 'sunny' });
    await seedStyledDiary(owner, b.date, { style: 'line', body: 'ほぞんの に' });
    await seedStyledDiary(owner, c.date, { style: 'text', body: 'ほぞんの さん', weather: 'rainy' });
    for (const target of [a, c]) {
      await page.goto(`/users/${handle}/diaries/${target.date}`);
      await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
      await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'true');
    }

    await page.goto('/profile');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'すべての絵日記をエクスポート' }).click();
    const path = await (await download).path();

    const other = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      await signInAs(other, await seedUser(uniqueHandle('imp')));
      const otherPage = await other.newPage();
      await otherPage.goto('/profile');
      await otherPage.getByLabel('エクスポートしたファイルからインポート').setInputFiles(path);
      await expect(otherPage.getByRole('status')).toContainText('取り込み: 3 件');

      await otherPage.goto('/calendar');
      await otherPage.getByRole('button', { name: '前の月' }).click();
      await expect(otherPage.getByRole('link', { name: `${String(a.month)}月23日 絵日記あり お気に入り` })).toBeVisible();
      await expect(otherPage.getByRole('link', { name: `${String(a.month)}月25日 絵日記あり お気に入り` })).toBeVisible();
      await expect(otherPage.getByRole('link', { name: `${String(a.month)}月24日 絵日記あり`, exact: true })).toBeVisible();

      await otherPage.getByRole('link', { name: 'お気に入り', exact: true }).click();
      await expect(otherPage.getByRole('heading', { level: 1, name: 'お気に入り' })).toBeVisible();
      await expect(otherPage.locator('article.diary-page .ruled-text')).toHaveText(['ほぞんの さん', 'ほぞんの いち']);
    } finally {
      await other.close();
    }
  });
});
