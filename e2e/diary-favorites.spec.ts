// 010: 日記のお気に入り(登録・解除、お気に入り画面、カレンダー、フォロワーの表示、エクスポート・インポート)
import { expect, test, type Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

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

/** Tab だけで、名前のついた要素にフォーカスを移す(マウスと直接の移動を使わない。SC-007) */
async function tabTo(page: Page, name: string, role: 'button' | 'link') {
  const target = page.getByRole(role, { name, exact: true });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Tab で「${name}」に到達できませんでした`);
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
    await context.setOffline(true);
    await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('img', { name: 'お気に入り' })).toHaveCount(0);
    await context.setOffline(false);
  });
});
