import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { seedDiary, seedFollow, seedStyledDiary, seedUser, signInAs } from './helpers/seed-session.ts';
import { uniqueHandle } from './helpers/auth.ts';

const PUBLIC_PAGES = ['/login', '/signup', '/recover', '/privacy'];
const PRIVATE_PAGES = ['/calendar', '/favorites', '/diaries/new', '/feed', '/connections', '/profile', '/settings/security'];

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

// 010 SC-006・SC-007: 星マーク付きのカレンダー、切り替えボタンと注意書きのある閲覧画面、お気に入り画面、フォロワーの星付きの一覧
test('the favorite screens have no serious accessibility violations and do not scroll horizontally', async ({ page, context, browser }) => {
  const owner = await seedUser(uniqueHandle('a11yf'), 'public');
  const follower = await seedUser(uniqueHandle('a11yw'));
  await seedFollow(follower, owner);
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 12);
  const date = `${String(last.getFullYear())}-${String(last.getMonth() + 1).padStart(2, '0')}-12`;
  await seedStyledDiary(owner, date, { style: 'text', body: 'ほしの ついた にっき', weather: 'sunny' });
  await signInAs(context, owner);

  const noHorizontalScroll = async (target: import('@playwright/test').Page) => {
    expect(await target.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  };

  await page.goto(`/users/${owner.handle}/diaries/${date}`);
  await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expectNoSeriousViolations(page);
  await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
  await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。')).toBeVisible();
  await expectNoSeriousViolations(page);
  await noHorizontalScroll(page);

  await page.goto('/favorites');
  await expect(page.getByText('ほしの ついた にっき')).toBeVisible();
  await expectNoSeriousViolations(page);
  await noHorizontalScroll(page);

  await page.goto('/calendar');
  await page.getByRole('button', { name: '前の月' }).click();
  await expect(page.getByRole('link', { name: `${String(last.getMonth() + 1)}月12日 絵日記あり お気に入り` })).toBeVisible();
  await expectNoSeriousViolations(page);
  await noHorizontalScroll(page);

  const other = await browser.newContext({ ignoreHTTPSErrors: true });
  try {
    await signInAs(other, follower);
    const followerPage = await other.newPage();
    await followerPage.goto('/feed');
    await expect(followerPage.getByRole('img', { name: 'お気に入り' })).toBeVisible();
    await expectNoSeriousViolations(followerPage);
    await noHorizontalScroll(followerPage);
  } finally {
    await other.close();
  }
});

test.describe('signed-in pages', () => {
  test.beforeEach(async ({ context }) => {
    await signInAs(context, await seedUser(uniqueHandle('a11y')));
  });

  for (const path of PRIVATE_PAGES) {
    test(`${path} has no serious accessibility violations`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('main')).toBeVisible();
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
    await page.keyboard.press(tab);
    await expect(page.getByRole('button', { name: '保存する' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('きーぼーどだけで かきました')).toBeVisible();
  });
});

// 004: パスワードでのログインをキーボードだけで行える。表示の切り替えボタンも操作できる。
// 初めて使う端末の確認の画面と、本人確認のダイアログにも重大な違反がない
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

test('the re-authentication dialog has no serious accessibility violations', async ({ page, context }) => {
  await signInAs(context, await seedUser(uniqueHandle('a11yd'), 'private', 'correct horse battery staple'));
  await page.goto('/settings/security');
  await page.getByRole('button', { name: 'パスキーを追加' }).click();
  await expect(page.getByRole('dialog', { name: '本人確認' })).toBeVisible();
  await expectNoSeriousViolations(page);
});
