// 008: 日記のスタイル(絵日記・テキスト日記・1行日記)の記入と表示
import { expect, test, type Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedUser, signInAs } from './helpers/seed-session.ts';


let handle: string;
test.beforeEach(async ({ context }) => {
  handle = uniqueHandle('sty');
  await signInAs(context, await seedUser(handle));
});

/** 日記の作成の要求の本文を記録する */
function recordCreateRequests(page: Page) {
  const bodies: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/me/diaries')) bodies.push(request.postData() ?? '');
  });
  return bodies;
}

test.describe('US1: write a diary in the chosen style', () => {
  test('writes a text diary and shows it without a picture frame (US1-4, SC-005)', async ({ page }) => {
    const bodies = recordCreateRequests(page);
    await page.goto('/diaries/new?date=2026-11-01');
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveText(['絵日記', 'テキスト日記', '1行日記']);
    await expect(page.getByRole('tab', { name: '絵日記' })).toHaveAttribute('aria-selected', 'true');

    await page.getByRole('tab', { name: 'テキスト日記' }).click();
    await page.getByLabel('くもり').check();
    await page.getByLabel('文章').fill('きょうは としょかんへ いきました。');
    await page.getByRole('button', { name: '保存する' }).click();

    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/2026-11-01$`));
    await expect(page.getByText('きょうは としょかんへ いきました。')).toBeVisible();
    await expect(page.locator('article.diary-page figure')).toHaveCount(0);
    await expect(page.locator('article.diary-page img')).toHaveCount(0);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toContain('name="image"');
    expect(bodies[0]).toContain('name="style"');
  });

  test('writes a one line diary without weather using only typing and tabs (US1-5, US1-11, SC-001)', async ({ page }) => {
    await page.goto('/diaries/new?date=2026-11-02');
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByLabel('文章').fill('ねむい いちにち。');
    await page.getByRole('button', { name: '保存する' }).click();

    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/2026-11-02$`));
    await expect(page.locator('article.diary-page--line')).toBeVisible();
    await expect(page.getByText('ねむい いちにち。')).toBeVisible();
    await expect(page.locator('.diary-page__weather')).toHaveText('天気');
  });

  test('switches tabs with the keyboard only (US1-10, SC-007)', async ({ page, browserName }) => {
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await page.goto('/diaries/new?date=2026-11-03');
    await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
    const picture = page.getByRole('tab', { name: '絵日記' });
    for (let i = 0; i < 30; i += 1) {
      if (await picture.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press(tab);
    }
    await expect(picture).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'テキスト日記' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'テキスト日記' })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: '1行日記' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('絵(画像)')).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(picture).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('絵(画像)')).toHaveCount(1);
  });
});

