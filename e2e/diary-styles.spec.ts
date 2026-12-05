// 008: 日記のスタイル(絵日記・テキスト日記・1行日記)の記入と表示
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { uniqueHandle } from './helpers/auth.ts';
import { seedUser, signInAs } from './helpers/seed-session.ts';


const PHOTO = 'e2e/fixtures/photo-with-gps.jpg';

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

/** プロフィール画面からエクスポートし、ZIP の中身を返す */
async function exportArchive(page: Page) {
  await page.goto('/profile');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'すべての絵日記をエクスポート' }).click();
  const path = await (await download).path();
  const files = unzipSync(new Uint8Array(readFileSync(path)));
  const manifest = JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as {
    schemaVersion: number;
    diaries: Record<string, unknown>[];
  };
  return { files, manifest };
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


test.describe('US2: switching styles keeps what was written', () => {
  test('keeps image, weather and body across all tabs (US2-1)', async ({ page }) => {
    await page.goto('/diaries/new?date=2026-11-04');
    await page.getByLabel('絵(画像)').setInputFiles(PHOTO);
    await page.getByLabel('雪').check();
    await page.getByLabel('文章').fill('ゆきが ふりました。');
    for (const name of ['テキスト日記', '1行日記', '絵日記']) await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('img', { name: '選んだ絵' })).toBeVisible();
    await expect(page.getByLabel('雪')).toBeChecked();
    await expect(page.getByLabel('文章')).toHaveValue('ゆきが ふりました。');
  });

  test('does not send or export the image chosen before saving as a text diary (US2-2, SC-005)', async ({ page }) => {
    const bodies = recordCreateRequests(page);
    await page.goto('/diaries/new?date=2026-11-05');
    await page.getByLabel('絵(画像)').setInputFiles(PHOTO);
    await page.getByLabel('晴れ').check();
    await page.getByLabel('文章').fill('えは つかわない。');
    await page.getByRole('tab', { name: 'テキスト日記' }).click();
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/2026-11-05$`));
    expect(bodies[0]).not.toContain('name="image"');

    const { files, manifest } = await exportArchive(page);
    const entry = manifest.diaries.find((d) => d.date === '2026-11-05');
    expect(entry).toMatchObject({ style: 'text' });
    expect(entry && 'image' in entry).toBe(false);
    expect(Object.keys(files).filter((name) => name.startsWith('images/'))).toEqual([]);
  });

  test('restores a one line draft in its tab after reload and clears it after saving (US2-4, US2-5)', async ({ page }) => {
    await page.goto('/diaries/new?date=2026-11-06');
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByLabel('文章').fill('かきかけの いちぎょう');
    await page.waitForTimeout(800);
    await page.reload();
    await expect(page.getByRole('tab', { name: '1行日記' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('文章')).toHaveValue('かきかけの いちぎょう');

    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/2026-11-06$`));
    await expect(page.getByText('かきかけの いちぎょう')).toBeVisible();
    const keys = await page.evaluate(
      () =>
        new Promise<string[]>((resolve, reject) => {
          const request = indexedDB.open('diary-drafts', 1);
          request.onsuccess = () => {
            const all = request.result.transaction('drafts').objectStore('drafts').getAllKeys();
            all.onsuccess = () => {
              resolve(all.result.map(String)); 
            };
            all.onerror = () => {
              reject(new Error('read failed'));
            };
          };
          request.onerror = () => {
            reject(new Error('open failed'));
          };
        }),
    );
    expect(keys.filter((k) => k.endsWith(':new:2026-11-06'))).toEqual([]);
  });

  test('switches tabs and keeps the input while offline', async ({ page, context }) => {
    await page.goto('/diaries/new?date=2026-11-07');
    await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
    await context.setOffline(true);
    await page.getByLabel('文章').fill('つながらなくても のこる');
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByRole('tab', { name: 'テキスト日記' }).click();
    await expect(page.getByLabel('文章')).toHaveValue('つながらなくても のこる');
    await context.setOffline(false);
  });
});
