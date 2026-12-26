import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import { seedDiary, seedFollow, seedStyledDiary, seedTextDiaries, seedUser, signInAs } from './helpers/seed-session.ts';
import { uniqueHandle } from './helpers/auth.ts';
import { contrastRatio } from './helpers/contrast.ts';

const PUBLIC_PAGES = ['/login', '/signup', '/recover', '/privacy'];
const PRIVATE_PAGES = ['/calendar', '/favorites', '/reactions', '/diaries/new', '/feed', '/connections', '/profile', '/settings/security'];

async function expectNoSeriousViolations(page: import('@playwright/test').Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}

for (const path of PUBLIC_PAGES) {
  test(`${path} has no serious accessibility violations`, async ({ page }) => {
    await page.goto(path);
    await expectNoSeriousViolations(page);
  });
}

test('the diary page has no serious accessibility violations, including color contrast', async ({ page, context }) => {
  const owner = await seedUser(uniqueHandle('a11yv'));
  await seedDiary(owner, '2026-10-03', { body: 'こんとらすとを たしかめる にっき', weather: 'rainy' });
  await signInAs(context, owner);
  await page.goto(`/users/${owner.handle}/diaries/2026-10-03`);
  await expect(page.getByLabel('文章')).toBeVisible();
  await expectNoSeriousViolations(page);
});

// 008 SC-007: 記入画面の3つのタブの状態と、3スタイルの表示画面
test('the diary style tabs and every style have no serious accessibility violations', async ({ page, context, browserName }) => {
  const owner = await seedUser(uniqueHandle('a11ys'));
  await seedDiary(owner, '2026-10-04', { body: 'えにっき', weather: 'sunny' });
  await seedStyledDiary(owner, '2026-10-05', { style: 'text', body: 'てきすとにっき', weather: 'cloudy' });
  await seedStyledDiary(owner, '2026-10-06', { style: 'line', body: 'いちぎょうにっき' });
  await signInAs(context, owner);

  await page.goto('/diaries/new?date=2026-10-07');
  await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
  for (const name of ['絵日記', 'テキスト日記', '1行日記']) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    await expectNoSeriousViolations(page);
  }
  // キーボードだけでタブの列から欄の領域へ移れる
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.getByRole('tab', { name: '1行日記' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'テキスト日記' })).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.getByRole('tab', { name: 'テキスト日記' })).not.toBeFocused();
  await expect(page.getByRole('tabpanel')).toContainText('天気');

  for (const date of ['2026-10-04', '2026-10-05', '2026-10-06']) {
    await page.goto(`/users/${owner.handle}/diaries/${date}`);
    await expect(page.getByLabel('文章')).toBeVisible();
    await expectNoSeriousViolations(page);
  }
});

// 010 SC-006・SC-007: 切り替えボタンと注意書きのある閲覧画面、お気に入り画面、星マーク付きのカレンダー、フォロワーの星付きの一覧
// (Firefox では、`expect(...).toBeVisible()` の直後に axe を実行するとページが落ちることがあるため、axe の前の待機は `waitFor()` を使う)
type Page = import('@playwright/test').Page;

async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

async function seedFavorite(visibility: 'private' | 'public') {
  const owner = await seedUser(uniqueHandle('a11yf'), visibility);
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 12);
  const date = `${String(last.getFullYear())}-${String(last.getMonth() + 1).padStart(2, '0')}-12`;
  await seedStyledDiary(owner, date, { style: 'text', body: 'ほしの ついた にっき', weather: 'sunny' });
  return { owner, date, month: last.getMonth() + 1 };
}

const markFavorite = async (page: Page, date: string) => {
  const res = await page.request.put(`/api/v1/me/diaries/${date}/favorite`, {
    data: { favorite: true },
    headers: { origin: 'https://localhost:5173' },
  });
  expect(res.status()).toBe(200);
};

test('the diary view with the favorite toggle and the follower notice has no serious violations', async ({ page, context }) => {
  const { owner, date } = await seedFavorite('public');
  await signInAs(context, owner);
  await page.goto(`/users/${owner.handle}/diaries/${date}`);
  const toggle = page.getByRole('button', { name: 'お気に入り', exact: true });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.getByText('公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。').waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expectNoSeriousViolations(page);
});

test('the favorites page has no serious violations or horizontal scroll with a favorite', async ({ page, context }) => {
  const { owner, date } = await seedFavorite('private');
  await signInAs(context, owner);
  await markFavorite(page, date);
  await page.goto('/favorites');
  await page.getByText('ほしの ついた にっき').waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);
});

test('the calendar with a star has no serious violations or horizontal scroll', async ({ page, context }) => {
  const { owner, date, month } = await seedFavorite('private');
  await signInAs(context, owner);
  await markFavorite(page, date);
  await page.goto('/calendar');
  await page.getByRole('button', { name: '前の月' }).click();
  await page.getByRole('link', { name: `${String(month)}月12日 絵日記あり お気に入り` }).waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);
});

// 023: 全員の日記の一覧は表紙になったため、星のあるページはユーザーページのノートの上で確かめる
test('the notebook page with a follower’s star has no serious violations or horizontal scroll', async ({ page, context, browser }) => {
  const { owner, date } = await seedFavorite('public');
  const follower = await seedUser(uniqueHandle('a11yw'));
  await seedFollow(follower, owner);
  await signInAs(context, owner);
  await markFavorite(page, date);
  const other = await browser.newContext({ ignoreHTTPSErrors: true });
  try {
    await signInAs(other, follower);
    const followerPage = await other.newPage();
    await followerPage.goto(`/users/${owner.handle}`);
    await followerPage.getByRole('img', { name: 'お気に入り' }).waitFor();
    await expectNoSeriousViolations(followerPage);
    await expectNoHorizontalScroll(followerPage);
  } finally {
    await other.close();
  }
});

// 023 T034: 表紙の画面と、ノート(最初・途中・最後のページ、仮のページ)に重大な違反がなく、360px で横にスクロールしない
test('the covers and the notebook pages have no serious violations or horizontal scroll at 360px', async ({ page, context, browser }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const owner = await seedUser(uniqueHandle('a11yn'), 'public');
  const reader = await seedUser(uniqueHandle('a11yr'));
  await seedFollow(reader, owner);
  for (const day of [1, 2, 3, 4, 5]) await seedStyledDiary(owner, `2026-10-0${String(day)}`, { style: 'text', body: `のーと ${String(day)}ばんめ`, weather: 'sunny' });
  await signInAs(context, reader);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.goto('/feed');
  await page.getByRole('link', { name: new RegExp(`^${owner.handle}さんのノート`) }).waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);

  // 最後のページ → 途中のページ → 最初のページ
  await page.goto(`/users/${owner.handle}`);
  await page.getByText('のーと 5ばんめ').waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);
  await page.getByRole('button', { name: '前のページ' }).click();
  await page.getByText('のーと 4ばんめ').waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '前のページ' }).click();
  await page.getByText('のーと 1ばんめ').waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);

  // 027: 表紙・裏表紙(めくった状態と、URL で開いた状態の両方)
  await page.getByRole('button', { name: '前のページ' }).click();
  await page.locator('.notebook__page .cover-board--front').waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);
  for (const cover of ['front', 'back']) {
    await page.goto(`/users/${owner.handle}?cover=${cover}`);
    await page.locator(`.notebook__page .cover-board--${cover}`).waitFor();
    await expectNoSeriousViolations(page);
    await expectNoHorizontalScroll(page);
  }

  // 仮のページ(読み込み中・失敗)。読み込みの応答を止めて、古い側の仮のページを出す
  const stalled = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 360, height: 740 } });
  try {
    await signInAs(stalled, reader);
    const stalledPage = await stalled.newPage();
    await stalledPage.emulateMedia({ reducedMotion: 'reduce' });
    await stalledPage.route('**/notebook?before=*', (route) => route.abort('failed'));
    // 読み込んだ範囲(古い側に10件)より前に日記がある状態にして、その向きの読み込みを失敗させる
    await seedTextDiaries(owner, Array.from({ length: 14 }, (_, i) => `2026-09-${String(i + 1).padStart(2, '0')}`));
    await stalledPage.goto(`/users/${owner.handle}?date=2026-10-01`);
    await stalledPage.getByText('のーと 1ばんめ').waitFor();
    for (let i = 0; i < 11; i++) await stalledPage.getByRole('button', { name: '前のページ' }).click();
    await stalledPage.getByRole('button', { name: '再試行' }).waitFor();
    await expectNoSeriousViolations(stalledPage);
    await expectNoHorizontalScroll(stalledPage);
  } finally {
    await stalled.close();
  }
});

// 023 QA B1: ダークモードでも、表紙とノートの文字が読める(color-contrast を含む axe)。ライトも同じ順で調べる
for (const colorScheme of ['dark', 'light'] as const) {
  test(`the covers and a notebook page have no serious violations in ${colorScheme} mode, including color contrast`, async ({ page, context }) => {
    const owner = await seedUser(uniqueHandle('a11yd'), 'public');
    const reader = await seedUser(uniqueHandle('a11yq'));
    await seedFollow(reader, owner);
    await seedStyledDiary(owner, '2026-10-05', { style: 'text', body: 'いろの たしかめ', weather: 'sunny' });
    await signInAs(context, reader);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

    await page.goto('/feed');
    const cover = page.getByRole('link', { name: new RegExp(`^${owner.handle}さんのノート`) });
    await cover.waitFor();
    await expectNoSeriousViolations(page);
    await page.goto(`/users/${owner.handle}`);
    await page.getByText('いろの たしかめ').waitFor();
    await expectNoSeriousViolations(page);
    // 027: ノートの表紙・裏表紙
    for (const side of ['front', 'back']) {
      await page.goto(`/users/${owner.handle}?cover=${side}`);
      await page.locator(`.notebook__page .cover-board--${side}`).waitFor();
      await expectNoSeriousViolations(page);
    }
    // 028: 「表紙へ」「裏表紙へ」のボタンで表示した表紙・裏表紙
    await page.goto(`/users/${owner.handle}`);
    await page.getByText('いろの たしかめ').waitFor();
    await page.getByRole('button', { name: '表紙へ', exact: true }).click();
    await page.locator('.notebook__page .cover-board--front').waitFor();
    await expectNoSeriousViolations(page);
    await page.getByRole('button', { name: '裏表紙へ', exact: true }).click();
    await page.locator('.notebook__page .cover-board--back').waitFor();
    await expectNoSeriousViolations(page);
  });
}

test.describe('signed-in pages', () => {
  test.beforeEach(async ({ context }) => {
    await signInAs(context, await seedUser(uniqueHandle('a11y')));
  });

  for (const path of PRIVATE_PAGES) {
    test(`${path} has no serious accessibility violations`, async ({ page }) => {
      await page.goto(path);
      // Firefox では、expect(...).toBeVisible() の直後に axe を実行するとページが落ちることがあるため、waitFor() で待つ
      await page.getByRole('main').waitFor();
      await expectNoSeriousViolations(page);
    });
  }

  test('writes a diary using only the keyboard', async ({ page, browserName }) => {
    // macOS の WebKit は Safari の既定どおり、Option+Tab でボタンやラジオボタンへ移動する
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await page.goto('/diaries/new');
    await page.getByLabel('日付').focus();
    // 日付欄は年・月・日の区画ごとに Tab で移動するブラウザがあるため、天気に届くまで Tab で進む
    const sunny = page.getByLabel('晴れ');
    for (let i = 0; i < 6 && !(await sunny.evaluate((el) => el === document.activeElement)); i += 1) {
      await page.keyboard.press(tab);
    }
    await expect(sunny).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.getByLabel('晴れ')).toBeChecked();
    await page.getByLabel('絵(画像)').setInputFiles('e2e/fixtures/photo-with-gps.jpg');
    await page.getByLabel('文章').focus();
    await page.keyboard.type('きーぼーどだけで かきました');
    // 022・037: 文章の次にタグの欄、その次に「タグを追加」、その次が保存ボタン
    await page.keyboard.press(tab);
    await expect(page.getByRole('combobox', { name: 'タグ' })).toBeFocused();
    await page.keyboard.press(tab);
    await expect(page.getByRole('button', { name: 'タグを追加' })).toBeFocused();
    await page.keyboard.press(tab);
    await expect(page.getByRole('button', { name: '保存する' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('きーぼーどだけで かきました')).toBeVisible();
  });
});

// 004: パスワードでのログインをキーボードだけで行える。表示の切り替えボタンも操作できる。
// 初めて使う端末の確認の画面と、本人確認のダイアログにも重大な違反がない
// 045 FR-006: パスワードでのログインは、IP 単位の回数制限(1 分に 5 回)を使うため、同じ指定のテストと同時に実行しない。
// test.use を使うために describe で囲んでいる(テストの名前に describe の名前が加わる。件数は変わらない)
test.describe('004: password login with the keyboard', () => {
  test.use({ exclusive: 'ip-rate-limit' });

  test('logs in with a password using only the keyboard, and the device check page is accessible', async ({ page, browserName }) => {
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    const password = 'correct horse battery staple';
    const user = await seedUser(uniqueHandle('a11yp'), 'private', password);
    await page.goto('/login');
    await page.getByLabel('ID').focus();
    await page.keyboard.type(user.handle);
    await page.keyboard.press(tab);
    await expect(page.getByLabel('パスワード', { exact: true })).toBeFocused();
    await page.keyboard.type(password);
    await page.keyboard.press(tab);
    await expect(page.getByRole('button', { name: 'パスワードを表示' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.getByLabel('パスワード', { exact: true })).toHaveAttribute('type', 'text');
    await page.keyboard.press(tab);
    await expect(page.getByRole('button', { name: 'ログイン', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('ワンタイムパスワード')).toBeVisible();
    await expectNoSeriousViolations(page);
  });
});

test('the re-authentication dialog has no serious accessibility violations', async ({ page, context }) => {
  await signInAs(context, await seedUser(uniqueHandle('a11yd'), 'private', 'correct horse battery staple'));
  await page.goto('/settings/security');
  await page.getByRole('button', { name: 'パスキーを追加' }).click();
  await expect(page.getByRole('dialog', { name: '本人確認' })).toBeVisible();
  await expectNoSeriousViolations(page);
});

// 011 SC-008・SC-009・FR-023: 「いいね」・コメントのある閲覧画面(本人・フォロワー)と新しい反応の画面は、
// 重大な違反がなく、幅360pxでも横スクロールがない(長い文字列も折り返す)
test('the diary views with reactions and the new reactions page have no serious violations or horizontal scroll at 360px', async ({ page, context, browser }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const owner = await seedUser(uniqueHandle('a11yo'), 'public');
  const follower = await seedUser(uniqueHandle('a11yr'));
  await seedFollow(follower, owner);
  const date = '2026-10-08';
  await seedStyledDiary(owner, date, { style: 'text', body: 'はんのうの ある にっき', weather: 'sunny' });
  await signInAs(context, owner);

  const other = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 360, height: 740 } });
  try {
    await signInAs(other, follower);
    const followerPage = await other.newPage();
    const headers = { origin: 'https://localhost:5173' };
    const path = `/api/v1/users/${owner.handle}/diaries/${date}`;
    expect((await followerPage.request.put(`${path}/like`, { data: { liked: true }, headers })).status()).toBe(200);
    // 折り返しのない長い文字列も、画面からはみ出さない
    const long = `https://example.invalid/${'a'.repeat(160)}`;
    expect((await followerPage.request.post(`${path}/comments`, { data: { body: long }, headers })).status()).toBe(201);
    expect((await page.request.post(`${path}/comments`, { data: { body: 'ありがとう\nまたきてね' }, headers })).status()).toBe(201);

    // フォロワーの画面: 042 FR-017 による仕様変更(E9)。閲覧画面は日記とアイコンの列だけ。コメントはコメントのページ、いいねはいいねのページ
    const viewUrl = `/users/${owner.handle}/diaries/${date}`;
    await followerPage.goto(viewUrl);
    await followerPage.getByRole('link', { name: /^いいねした人を見る/ }).waitFor();
    await expectNoSeriousViolations(followerPage);
    await expectNoHorizontalScroll(followerPage);
    await followerPage.goto(`${viewUrl}/comments`);
    await followerPage.getByRole('list', { name: 'コメント一覧' }).waitFor();
    await expectNoSeriousViolations(followerPage);
    await expectNoHorizontalScroll(followerPage);
    await followerPage.goto(`${viewUrl}/likes`);
    await followerPage.getByRole('heading', { level: 1 }).waitFor();
    await expectNoSeriousViolations(followerPage);
    await expectNoHorizontalScroll(followerPage);

    // 新しい反応の画面(日記を開くと既読になるため、先に確かめる)と、本人の画面
    await page.goto('/reactions');
    await page.getByText('はんのうの ある にっき').waitFor();
    await expectNoSeriousViolations(page);
    await expectNoHorizontalScroll(page);
    const ownUrl = `/users/${owner.handle}/diaries/${date}`;
    await page.goto(ownUrl);
    await page.getByRole('link', { name: 'みんなの日記を見る' }).waitFor();
    await expectNoSeriousViolations(page);
    await expectNoHorizontalScroll(page);
    await page.goto(`${ownUrl}/comments`);
    await page.getByRole('list', { name: 'コメント一覧' }).waitFor();
    await expectNoSeriousViolations(page);
    await expectNoHorizontalScroll(page);
    await page.goto(`${ownUrl}/likes`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await expectNoSeriousViolations(page);
    await expectNoHorizontalScroll(page);
    await page.goto(`${ownUrl}/friends`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await expectNoSeriousViolations(page);
    await expectNoHorizontalScroll(page);
  } finally {
    await other.close();
  }
});

test('the toolbar with the unread count has no serious violations or horizontal scroll at 360px', async ({ page, context, browser }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const owner = await seedUser(uniqueHandle('a11yu'), 'public');
  const follower = await seedUser(uniqueHandle('a11yq'));
  await seedFollow(follower, owner);
  const date = '2026-10-09';
  await seedStyledDiary(owner, date, { style: 'line', body: 'しるしの にっき' });
  await signInAs(context, owner);
  const other = await browser.newContext({ ignoreHTTPSErrors: true });
  try {
    await signInAs(other, follower);
    const followerPage = await other.newPage();
    const res = await followerPage.request.put(`/api/v1/users/${owner.handle}/diaries/${date}/like`, {
      data: { liked: true },
      headers: { origin: 'https://localhost:5173' },
    });
    expect(res.status()).toBe(200);
  } finally {
    await other.close();
  }
  await page.goto('/calendar');
  await page.getByRole('link', { name: /^新しい反応\s*1件$/ }).waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);
});

// 015 US3-1、US3-4: 識別子の欄の読み上げの名前と、常に表示する案内
test('the login page names the identifier field for ID or email and shows the hint', async ({ page }) => {
  await page.goto('/login');
  const hint = '複数のアカウントで同じメールアドレスを使っている場合は、ID でログインしてください。';
  const identifier = page.getByRole('textbox', { name: 'ID またはメールアドレス', exact: true });
  await expect(identifier).toBeVisible();
  await expect(identifier).toHaveAccessibleDescription(hint);
  await expect(page.getByText(hint)).toBeVisible();
  await expectNoSeriousViolations(page);
});

// 022 SC-007: タグ付きの記入画面(候補を開いた状態)・閲覧画面と、検索画面(結果あり・0 件・失敗)。幅360pxでも横スクロールがない
test('the tag editor, tagged diary view and search page have no serious violations or horizontal scroll at 360px', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const owner = await seedUser(uniqueHandle('a11yt'));
  const day = (daysAgo: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  await seedStyledDiary(owner, day(2), { style: 'line', body: 'うみへ いった' }, ['旅行', '家族', 'とてもとてもながいなまえのたぐでよこはばをたしかめる']);
  await signInAs(context, owner);

  // 記入画面(候補を開いた状態)
  await page.goto(`/diaries/new?date=${day(1)}`);
  await page.getByRole('tab', { name: '1行日記' }).click();
  const tagField = page.getByRole('combobox', { name: 'タグ' });
  await tagField.fill('旅');
  await page.getByRole('option').first().waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);

  // 閲覧画面
  await page.goto(`/users/${owner.handle}/diaries/${day(2)}`);
  await page.getByLabel('文章').waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);

  // 検索画面: 結果あり・0 件・失敗
  await page.goto('/search');
  await page.getByRole('searchbox', { name: 'キーワード' }).fill('うみ');
  await page.getByRole('button', { name: '検索', exact: true }).click();
  await page.getByRole('article').first().waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);

  await page.getByRole('searchbox', { name: 'キーワード' }).fill('ぜんぜんない');
  await page.getByRole('button', { name: '検索', exact: true }).click();
  await page.getByText('該当する日記はありません。').waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);

  await page.route('**/api/v1/search', (route) => route.abort());
  await page.getByRole('searchbox', { name: 'キーワード' }).fill('うみ');
  await page.getByRole('button', { name: '検索', exact: true }).click();
  await page.getByRole('alert').waitFor();
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);
});

// 035 T028: 表紙の編集画面(飾りを選んだ状態)と、飾りのある表紙(ノート)
test('the cover editor and a decorated cover have no serious accessibility violations', async ({ page, context }) => {
  const owner = await seedUser(uniqueHandle('a11yc'));
  await seedTextDiaries(owner, ['2026-01-01', '2026-01-02'], (date) => `ぺーじ ${date}`);
  await signInAs(context, owner);
  const saved = await context.request.put('/api/v1/me/cover', {
    data: { decorations: [{ kind: 'text', text: 'かざり', x: 0.5, y: 0.5, size: 0.12 }, { kind: 'emoji', text: '🌸', x: 0.8, y: 0.2, size: 0.2 }] },
    headers: { origin: 'https://localhost:5173' },
  });
  expect(saved.status()).toBe(200);
  await page.goto(`/users/${owner.handle}?cover=front`);
  await expect(page.locator('.notebook__page .cover-board--front .cover-decoration').first()).toBeVisible();
  await expectNoSeriousViolations(page);
  await page.goto('/cover/edit');
  await page.getByRole('button', { name: 'テキストの飾り: かざり', exact: true }).click();
  await expectNoSeriousViolations(page);
});

// 036 FR-005: ライトテーマの主ボタンと選択中のタブの色は、修正の前後で変わらない
test('036: the light theme keeps the primary button and the selected style tab colors', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const expectLightAccent = async (locator: import('@playwright/test').Locator) => {
    const styles = await locator.evaluate((el) => {
      const s = getComputedStyle(el);
      return { color: s.color, background: s.backgroundColor, border: s.borderTopColor };
    });
    expect(styles).toEqual({ color: 'rgb(255, 255, 255)', background: 'rgb(181, 72, 43)', border: 'rgb(181, 72, 43)' });
  };

  await page.goto('/login');
  await expectLightAccent(page.getByRole('button', { name: 'ログイン', exact: true }));

  const owner = await seedUser(uniqueHandle('a11yl'));
  await signInAs(context, owner);
  await page.goto('/diaries/new?date=2026-10-08');
  await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
  await expectLightAccent(page.getByRole('button', { name: '保存する' }));
  await expectLightAccent(page.getByRole('tab', { selected: true }));
});

// 036: ダークテーマで、主ボタンの文字が読める
for (const path of ['/login', '/signup', '/recover']) {
  test(`036: ${path} has no serious violations in dark mode, including color contrast`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(path);
    await page.getByRole('main').waitFor();
    await expectNoSeriousViolations(page);
  });
}

test('036: /search has no serious violations in dark mode, including color contrast', async ({ page, context }) => {
  await signInAs(context, await seedUser(uniqueHandle('a11yk')));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/search');
  await page.getByRole('main').waitFor();
  await expectNoSeriousViolations(page);
});

test('036: the primary button stays readable in every state in dark mode', async ({ page, browserName }) => {
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  const button = page.getByRole('button', { name: 'ログイン', exact: true });
  const colors = () =>
    button.evaluate((el) => {
      const s = getComputedStyle(el);
      return { color: s.color, background: s.backgroundColor, outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth, outlineColor: s.outlineColor };
    });
  const expectReadable = async (state: string) => {
    const c = await colors();
    expect(contrastRatio(c.color, c.background), `${state}の文字と背景の比`).toBeGreaterThanOrEqual(4.5);
    return c;
  };

  await expectReadable('通常');

  await button.hover();
  await expectReadable('ホバー');
  await page.mouse.move(0, 0);

  // キーボードのフォーカス(前の要素から Tab)
  await page.getByRole('button', { name: 'パスワードを表示' }).focus();
  await page.keyboard.press(tab);
  await expect(button).toBeFocused();
  const focused = await expectReadable('フォーカス');
  expect(focused.outlineStyle).toBe('solid');
  expect(focused.outlineWidth).toBe('3px');
  const bodyBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(contrastRatio(focused.outlineColor, bodyBackground), 'フォーカスの枠と背景の比').toBeGreaterThanOrEqual(3);

  // 押下中
  await button.hover();
  await page.mouse.down();
  await expectReadable('押下中');
  await page.mouse.up();

  // 開いたままライトに切り替えると、ライトの値になる(US3)
  await page.emulateMedia({ colorScheme: 'light' });
  const light = await colors();
  expect(light.color).toBe('rgb(255, 255, 255)');
  expect(light.background).toBe('rgb(181, 72, 43)');
});

test('036: the selected style tab is readable in dark mode', async ({ page, context }) => {
  await signInAs(context, await seedUser(uniqueHandle('a11yt6')));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/diaries/new?date=2026-10-09');
  await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
  const names = ['絵日記', 'テキスト日記', '1行日記'];
  for (const name of names) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    await expectNoSeriousViolations(page);
    const colors = (tabName: string) =>
      page.getByRole('tab', { name: tabName }).evaluate((el) => {
        const s = getComputedStyle(el);
        return { color: s.color, background: s.backgroundColor };
      });
    const selected = await colors(name);
    expect(contrastRatio(selected.color, selected.background), `${name}(選択中)の文字と背景の比`).toBeGreaterThanOrEqual(4.5);
    for (const other of names.filter((n) => n !== name)) {
      expect((await colors(other)).background, `${other}(未選択)は選択中と背景が違う`).not.toBe(selected.background);
    }
  }
});
