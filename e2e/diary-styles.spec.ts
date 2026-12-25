// 008: 日記のスタイル(絵日記・テキスト日記・1行日記)の記入と表示
import { readFileSync } from 'node:fs';
import { expect, test } from './helpers/test.ts';
import type { Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { uniqueHandle } from './helpers/auth.ts';
import { readJpeg, shares, stubShare } from './helpers/share.ts';
import { seedDiary, seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';


const PHOTO = 'e2e/fixtures/photo-with-gps.jpg';

let handle: string;
let owner: SeededUser;
test.beforeEach(async ({ context }) => {
  handle = uniqueHandle('sty');
  owner = await seedUser(handle, 'public');
  await signInAs(context, owner);
});

/** 先月の日付(カレンダーで「前の月」に表示される) */
function lastMonth(day: number) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, day);
  return { date: `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`, month: d.getMonth() + 1 };
}

/** 横スクロールが起きていない */
async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

/** 日記の作成の要求の本文を記録する */
function recordCreateRequests(page: Page) {
  const bodies: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/me/diaries')) bodies.push(request.postData() ?? '');
  });
  return bodies;
}

/** 端末の下書き(IndexedDB の diary-drafts)のキーを読む */
function draftKeys(page: Page) {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const request = indexedDB.open('diary-drafts', 1);
        // まだ作られていないときは、空の DB を作ってしまわないよう作成を取り消し、下書きなし([])として答える(待つ側が繰り返す)
        let absent = false;
        request.onupgradeneeded = () => {
          absent = true;
          request.transaction?.abort();
        };
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction('drafts').objectStore('drafts').getAllKeys();
          all.onsuccess = () => {
            db.close();
            resolve(all.result.map(String));
          };
          all.onerror = () => {
            db.close();
            reject(new Error('read failed'));
          };
        };
        request.onerror = () => {
          if (absent) resolve([]);
          else reject(new Error('open failed'));
        };
      }),
  );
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
    // 下書きは入力の 0.5 秒後に書かれる。固定の時間ではなく、書かれた状態(この日付の新規の下書きのキー)を待つ
    await expect.poll(async () => (await draftKeys(page)).some((k) => k.endsWith(':new:2026-11-06'))).toBe(true);
    await page.reload();
    await expect(page.getByRole('tab', { name: '1行日記' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('文章')).toHaveValue('かきかけの いちぎょう');

    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/2026-11-06$`));
    await expect(page.getByText('かきかけの いちぎょう')).toBeVisible();
    const keys = await draftKeys(page);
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

test.describe('US3: read diaries of every style', () => {
  async function seedThreeStyles() {
    const picture = lastMonth(10);
    const text = lastMonth(11);
    const line = lastMonth(12);
    await seedDiary(owner, picture.date, { body: 'えにっきです', weather: 'sunny' });
    await seedStyledDiary(owner, text.date, { style: 'text', body: 'てきすとにっきです', weather: 'rainy' });
    await seedStyledDiary(owner, line.date, { style: 'line', body: 'いちぎょうにっきです' });
    return { picture, text, line };
  }

  test('marks every style on the calendar and opens each in its own layout (US3-1〜US3-3)', async ({ page }) => {
    const { picture, text, line } = await seedThreeStyles();
    await page.goto('/calendar');
    await page.getByRole('button', { name: '前の月' }).click();
    for (const day of [10, 11, 12]) {
      await expect(page.getByRole('link', { name: `${String(picture.month)}月${String(day)}日 絵日記あり` })).toBeVisible();
    }
    await page.getByRole('link', { name: `${String(picture.month)}月10日 絵日記あり` }).click();
    await expect(page.locator('article.diary-page figure img')).toBeVisible();

    await page.goto(`/users/${handle}/diaries/${text.date}`);
    await expect(page.getByText('てきすとにっきです')).toBeVisible();
    await expect(page.locator('article.diary-page figure')).toHaveCount(0);

    await page.goto(`/users/${handle}/diaries/${line.date}`);
    await expect(page.getByText('いちぎょうにっきです')).toBeVisible();
    await expect(page.locator('article.diary-page--line')).toBeVisible();
    await expect(page.locator('.diary-page__weather')).toHaveText('天気');
  });

  // 023: /feed は表紙の一覧になったため、3つのスタイルは、その人のノートのページ(ユーザーページ)を日付で順に開いて確かめる
  test('shows every style to an approved follower on the notebook pages of the user page (US3-5)', async ({ browser }) => {
    const { picture, text, line } = await seedThreeStyles();
    const viewer = await seedUser(uniqueHandle('vie'));
    await seedFollow(viewer, owner);
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    await signInAs(context, viewer);
    const page = await context.newPage();
    await page.goto(`/users/${handle}`);
    await expect(page.getByText('いちぎょうにっきです')).toBeVisible();
    await expect(page.locator('article.diary-page--line')).toHaveCount(1);
    await page.goto(`/users/${handle}?date=${text.date}`);
    await expect(page.getByText('てきすとにっきです')).toBeVisible();
    await expect(page.locator('article.diary-page figure')).toHaveCount(0);
    await page.goto(`/users/${handle}?date=${picture.date}`);
    await expect(page.getByText('えにっきです')).toBeVisible();
    await expect(page.locator('article.diary-page figure')).toHaveCount(1);
    // 表紙の一覧からは、同じ人のノートを開ける
    await page.goto('/feed');
    await page.getByRole('link', { name: new RegExp(`^${handle}さんのノート`) }).click();
    await expect(page.getByText('いちぎょうにっきです')).toBeVisible();
    expect(line.date).toBeTruthy();
    await context.close();
  });

  test('shows every style without horizontal scrolling at 360px (SC-006)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const { picture, text } = await seedThreeStyles();
    const longLine = lastMonth(13);
    await seedStyledDiary(owner, longLine.date, { style: 'line', body: 'あ'.repeat(50), weather: 'cloudy' });
    for (const date of [picture.date, text.date, longLine.date]) {
      await page.goto(`/users/${handle}/diaries/${date}`);
      await expect(page.locator('article.diary-page')).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
  });
});

test.describe('US4: share, export and import diaries without a picture', () => {
  test('shares a text diary as one page image or as text only (US4-1, US4-2)', async ({ page }) => {
    await stubShare(page);
    const date = lastMonth(14).date;
    await seedStyledDiary(owner, date, { style: 'text', body: 'てきすとを きょうゆう', weather: 'cloudy' });
    await page.goto(`/users/${handle}/diaries/${date}`);
    await page.getByRole('button', { name: '共有する' }).click();
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await expect(dialog.getByRole('button')).toHaveText(['1枚の画像', 'テキスト', 'やめる']);

    await dialog.getByRole('button', { name: '1枚の画像' }).click();
    await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
    await dialog.getByRole('button', { name: '共有する' }).click();
    await expect(dialog).toBeHidden();
    const [pageShare] = await shares(page);
    expect(pageShare?.keys).toEqual(['files']);
    expect(readJpeg(Buffer.from(pageShare?.files[0]?.base64 ?? '', 'base64')).metadata).toEqual([]);

    await page.getByRole('button', { name: '共有する' }).click();
    await dialog.getByRole('button', { name: 'テキスト' }).click();
    await expect(dialog.getByLabel('共有するテキストのプレビュー')).toBeVisible();
    await expect(dialog.getByRole('img')).toHaveCount(0);
    await dialog.getByRole('button', { name: '共有する' }).click();
    await expect(dialog).toBeHidden();
    const textShare = (await shares(page))[1];
    expect(textShare?.keys).toEqual(['text']);
    expect(textShare?.text).toContain('てきすとを きょうゆう');
    for (const secret of [handle, 'http', '/api/']) expect(textShare?.text).not.toContain(secret);
  });

  test('round-trips every style through export and import (US4-3, SC-004)', async ({ page, browser }) => {
    const picture = lastMonth(15).date;
    const text = lastMonth(16).date;
    const line = lastMonth(17).date;
    await seedDiary(owner, picture, { body: 'えの にっき', weather: 'sunny' });
    await seedStyledDiary(owner, text, { style: 'text', body: 'てきすとの にっき', weather: 'rainy' });
    await seedStyledDiary(owner, line, { style: 'line', body: 'いちぎょうの にっき' });
    await page.goto('/profile');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'すべての絵日記をエクスポート' }).click();
    const path = await (await download).path();

    const other = await browser.newContext({ ignoreHTTPSErrors: true });
    const otherHandle = uniqueHandle('imp');
    await signInAs(other, await seedUser(otherHandle));
    const otherPage = await other.newPage();
    await otherPage.goto('/profile');
    await otherPage.getByLabel('エクスポートしたファイルからインポート').setInputFiles(path);
    await expect(otherPage.getByRole('status')).toContainText('取り込み: 3 件');
    const read = async (date: string) => (await otherPage.request.get(`/api/v1/users/${otherHandle}/diaries/${date}`)).json() as Promise<Record<string, unknown>>;
    expect(await read(picture)).toMatchObject({ style: 'picture', body: 'えの にっき', weather: 'sunny' });
    expect(await read(text)).toMatchObject({ style: 'text', body: 'てきすとの にっき', weather: 'rainy', imageUrl: null });
    expect(await read(line)).toMatchObject({ style: 'line', body: 'いちぎょうの にっき', weather: null, imageUrl: null });
    await other.close();
  });

  test('imports a schemaVersion 1 export as picture diaries (US4-4)', async ({ page }) => {
    await page.goto('/profile');
    await page.getByLabel('エクスポートしたファイルからインポート').setInputFiles('e2e/fixtures/export-v1.zip');
    await expect(page.getByRole('status')).toContainText('取り込み: 2 件');
    for (const date of ['2026-10-01', '2026-10-02']) {
      const diary = (await (await page.request.get(`/api/v1/users/${handle}/diaries/${date}`)).json()) as Record<string, unknown>;
      expect(diary.style).toBe('picture');
      expect(typeof diary.imageUrl).toBe('string');
    }
  });
});

test.describe('US5: change the style of a saved diary', () => {
  test('deletes the image only after confirming when a picture diary becomes a text diary (US5-2〜US5-4)', async ({ page }) => {
    const date = lastMonth(18).date;
    await seedDiary(owner, date, { body: 'えの ある にっき', weather: 'sunny' });
    await page.goto(`/diaries/${date}/edit`);
    await expect(page.getByLabel('文章')).toHaveValue('えの ある にっき');
    await expect(page.getByRole('tab', { name: '絵日記' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'テキスト日記' }).click();

    page.once('dialog', (dialog) => void dialog.dismiss());
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(new RegExp(`/diaries/${date}/edit$`));
    expect((await page.request.get(`/api/v1/users/${handle}/diaries/${date}/image`)).status()).toBe(200);

    page.once('dialog', (dialog) => {
      expect(dialog.message()).toContain('元に戻せません');
      void dialog.accept();
    });
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/${date}$`));
    await expect(page.locator('article.diary-page figure')).toHaveCount(0);
    expect((await page.request.get(`/api/v1/users/${handle}/diaries/${date}/image`)).status()).toBe(404);
    const { files, manifest } = await exportArchive(page);
    expect(manifest.diaries.find((d) => d.date === date)).toMatchObject({ style: 'text' });
    expect(files[`images/${date}.webp`]).toBeUndefined();
  });

  test('turns a one line diary into a picture diary with a new image (US5-6)', async ({ page }) => {
    const date = lastMonth(19).date;
    await seedStyledDiary(owner, date, { style: 'line', body: 'えを つけたい' });
    await page.goto(`/diaries/${date}/edit`);
    await expect(page.getByRole('tab', { name: '1行日記' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: '絵日記' }).click();
    await page.getByLabel('絵(画像)').setInputFiles(PHOTO);
    await page.getByLabel('くもり').check();
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/${date}$`));
    await expect(page.locator('article.diary-page figure img')).toBeVisible();
  });
});

test.describe('polish', () => {
  // SC-006、Edge Cases「画面の幅より長い1行日記」
  test('fits every style of the editor into 360px without horizontal scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/diaries/new?date=2026-11-20');
    await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByLabel('文章').fill('あ'.repeat(50));
    await expectNoHorizontalScroll(page);
    await page.getByRole('tab', { name: 'テキスト日記' }).click();
    await page.getByLabel('文章').fill('い'.repeat(400));
    await expectNoHorizontalScroll(page);
    await page.getByRole('tab', { name: '絵日記' }).click();
    await expectNoHorizontalScroll(page);
    const tabs = page.getByRole('tab');
    for (let i = 0; i < 3; i += 1) {
      const box = await tabs.nth(i).boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    }
  });

  // FR-017: 文章のマークアップは文字としてだけ扱う
  test('treats markup in text and one line diaries as plain text everywhere', async ({ page }) => {
    const markup = '<img src=x onerror=alert(1)>';
    let dialogs = 0;
    page.on('dialog', (dialog) => {
      dialogs += 1;
      void dialog.dismiss();
    });
    await stubShare(page);
    const sentTexts: (string | undefined)[] = [];
    for (const [date, style] of [
      ['2026-11-21', 'テキスト日記'],
      ['2026-11-22', '1行日記'],
    ] as const) {
      await page.goto(`/diaries/new?date=${date}`);
      await page.getByRole('tab', { name: style }).click();
      if (style === 'テキスト日記') await page.getByLabel('晴れ').check();
      await page.getByLabel('文章').fill(markup);
      await expect(page.getByLabel('文章')).toHaveValue(markup);
      await page.getByRole('button', { name: '保存する' }).click();
      await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/${date}$`));
      await expect(page.getByLabel('文章')).toHaveText(markup);
      await expect(page.locator('article.diary-page img')).toHaveCount(0);

      await page.getByRole('button', { name: '共有する' }).click();
      const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
      await dialog.getByRole('button', { name: 'テキスト' }).click();
      await expect(dialog.getByLabel('共有するテキストのプレビュー')).toContainText(markup);
      await expect(dialog.locator('img')).toHaveCount(0);
      await dialog.getByRole('button', { name: '共有する' }).click();
      await expect(dialog).toBeHidden();
      // ページを移ると記録が初期化されるため、日記ごとに取り出す
      sentTexts.push(...(await shares(page)).map((s) => s.text));
    }
    expect(sentTexts.map((text) => text?.endsWith(markup))).toEqual([true, true]);
    expect(dialogs).toBe(0);
  });
});
