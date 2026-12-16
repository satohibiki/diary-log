// 032: 閲覧画面の「お気に入り」「編集」「削除」「共有」のアイコン化と横一列の配置
import { expect, test } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-08';
let handle: string;
let owner: SeededUser;
test.beforeEach(async ({ context }) => {
  handle = uniqueHandle('act');
  owner = await seedUser(handle, 'private');
  await seedStyledDiary(owner, DATE, { style: 'text', body: 'あいこんの にっき', weather: 'sunny' });
  await signInAs(context, owner);
});

// 032 より前の振る舞いを固定する回帰テスト(変更前のコードで通る)
test.describe('US3: behavior stays the same (032)', () => {
  test('toggles the favorite with Enter and Space (US3-1、US3-2)', async ({ page }) => {
    await page.goto(`/users/${handle}/diaries/${DATE}`);
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    const toggle = page.getByRole('button', { name: 'お気に入り', exact: true });
    await tabTo(page, 'お気に入り', 'button');
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });

  test('opens the edit screen with Enter (US3-5)', async ({ page }) => {
    await page.goto(`/users/${handle}/diaries/${DATE}`);
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    await tabTo(page, '編集する', 'link');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/diaries/${DATE}/edit`);
  });

  test('asks before deleting, keeps the diary when refused and deletes when accepted (US3-6)', async ({ page }) => {
    await page.goto(`/users/${handle}/diaries/${DATE}`);
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    await tabTo(page, '削除する', 'button');
    page.once('dialog', (d) => void d.dismiss());
    await page.keyboard.press('Enter');
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    // 確認のあとのフォーカスの位置はブラウザで違うため、もう一度 Tab で届く
    await tabTo(page, '削除する', 'button');
    page.once('dialog', (d) => void d.accept());
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/calendar/);
    const res = await page.request.get(`/api/v1/users/${handle}/diaries/${DATE}`);
    expect(res.status()).toBe(404);
  });

  test('opens the share dialog and returns the focus when it is closed (US3-7)', async ({ page }) => {
    await page.goto(`/users/${handle}/diaries/${DATE}`);
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    await tabTo(page, '共有する', 'button');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /^(やめる|閉じる)$/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: '共有する', exact: true })).toBeFocused();
  });
});
