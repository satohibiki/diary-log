// 006-diary-share: 絵日記の共有。端末の共有機能(navigator.share)は記録用のスタブに置き換えて、渡された内容を検査する
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { Page } from '@playwright/test';
import { TAG_NOTE_LIGHT_COLORS, tagColor } from '../apps/web/src/lib/tag-color.ts';
import { seedDiary, seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';
import { uniqueHandle } from './helpers/auth.ts';
import { readJpeg, shares, stubShare } from './helpers/share.ts';

/** ストレージの状態。共有の前後で変わらないことを確かめる(FR-014、SC-005) */
async function storageSnapshot(page: Page) {
  return page.evaluate(async () => {
    const databases = (await indexedDB.databases()).map((d) => d.name ?? '').sort();
    let drafts = 0;
    if (databases.includes('diary-drafts')) {
      drafts = await new Promise<number>((resolve, reject) => {
        const req = indexedDB.open('diary-drafts');
        req.onsuccess = () => {
          const db = req.result;
          const count = db.transaction('drafts').objectStore('drafts').count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
          count.onerror = () => {
            reject(new Error('count failed'));
          };
        };
        req.onerror = () => {
          reject(new Error('open failed'));
        };
      });
    }
    return {
      local: Object.keys(localStorage).sort(),
      session: Object.keys(sessionStorage).sort(),
      caches: (await caches.keys()).sort(),
      databases,
      drafts,
    };
  });
}

const DATE = '2026-11-07';
const BODY = `きょうは こうえんで あそびました。${'ブランコに のって たのしかった。'.repeat(8)}\n\nまた いきたいです。`;

let user: SeededUser;
test.beforeEach(async ({ context }) => {
  user = await seedUser(uniqueHandle('sh'));
  await signInAs(context, user);
});

async function openShare(page: Page, format: '1枚の画像' | '画像とテキスト') {
  await page.goto(`/users/${user.handle}/diaries/${DATE}`);
  await page.getByRole('button', { name: '共有する' }).click();
  const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
  await dialog.getByRole('button', { name: format }).click();
  await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
  return dialog;
}

test.describe('US1: share as one image', () => {
  test.beforeEach(async () => {
    await seedDiary(user, DATE, { body: BODY, weather: 'sunny' });
  });

  test('shows a preview and the notice before handing anything over (US1-1, FR-010)', async ({ page }) => {
    await stubShare(page);
    const dialog = await openShare(page, '1枚の画像');
    await expect(dialog).toContainText('共有先へ渡した内容は、このサービスから取り消せません');
    await expect(dialog).toContainText('ID、ニックネーム、URL は含まれません。');
    expect(await shares(page)).toEqual([]);
  });

  test('hands over one JPEG with only files, without metadata or identifiers (US1-2, US1-4, SC-003)', async ({ page, baseURL }) => {
    await stubShare(page);
    // 共有の操作の間、アプリのオリジン以外へ要求しない(FR-012、SC-004)
    const appOrigin = new URL(baseURL ?? '').origin;
    const external: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (url.protocol.startsWith('http') && url.origin !== appOrigin) external.push(req.url());
    });
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    const before = await storageSnapshot(page);
    await page.evaluate(() => {
      window.__canvasText = [];
      window.__drawImageCount = 0;
    });

    const dialog = await openShare(page, '1枚の画像');
    await dialog.getByRole('button', { name: '共有する' }).click();
    await expect(dialog).toBeHidden();

    const recorded = await shares(page);
    expect(recorded).toHaveLength(1);
    const [share] = recorded;
    expect(share?.keys).toEqual(['files']);
    expect(share?.files).toHaveLength(1);
    const file = share?.files[0];
    expect(file?.type).toBe('image/jpeg');
    expect(file?.name).toBe(`diary-${DATE}.jpg`);

    const bytes = Buffer.from(file?.base64 ?? '', 'base64');
    const jpeg = readJpeg(bytes);
    expect(jpeg.metadata).toEqual([]);
    expect(jpeg.width).toBe(1080);
    for (const secret of [user.handle, user.id, user.email, 'http']) {
      expect(bytes.includes(Buffer.from(secret))).toBe(false);
    }

    // 監査 M1: 描いた文字は画素になるため、Canvas に渡した文字列そのものを検査する
    const texts = await page.evaluate(() => window.__canvasText);
    const fixed = ['2026年11月7日(土)', '11月 7日(土)', '天気', '☀ 晴れ'];
    for (const t of fixed) expect(texts).toContain(t);
    const bodyLines = texts.filter((t) => !fixed.includes(t));
    expect(bodyLines.join('')).toBe(BODY.replaceAll('\n', ''));
    for (const t of texts) {
      for (const secret of [user.handle, user.id, user.email, 'http']) expect(t).not.toContain(secret);
    }
    expect(await page.evaluate(() => window.__drawImageCount)).toBe(1);

    expect(external).toEqual([]);
    expect(await storageSnapshot(page)).toEqual(before);
  });

  test('does not hand anything over when cancelled from the preview (US1-6)', async ({ page }) => {
    await stubShare(page);
    const dialog = await openShare(page, '1枚の画像');
    await dialog.getByRole('button', { name: 'やめる' }).click();
    await expect(dialog).toBeHidden();
    expect(await shares(page)).toEqual([]);
  });

  test("does not offer sharing on a followed user's diary (US1-7, FR-002)", async ({ page }) => {
    const author = await seedUser(uniqueHandle('au'), 'public');
    await seedFollow(user, author);
    await seedDiary(author, DATE, { body: 'ともだちの にっき', weather: 'cloudy' });
    await page.goto(`/users/${author.handle}/diaries/${DATE}`);
    await expect(page.getByLabel('文章')).toHaveText('ともだちの にっき');
    await expect(page.getByRole('button', { name: '共有する' })).toHaveCount(0);
  });
});

test.describe('US2: share as image and text', () => {
  test('previews the image and the full text before handing anything over (US2-1)', async ({ page }) => {
    await seedDiary(user, DATE, { body: BODY, weather: 'rainy' });
    await stubShare(page);
    const dialog = await openShare(page, '画像とテキスト');
    const text = dialog.getByLabel('共有するテキストのプレビュー');
    await expect(text).toHaveText(`2026年11月7日(土)\n天気: 雨\n\n${BODY}`, { useInnerText: true });
    await expect(text).toHaveCSS('white-space', 'pre-wrap');
    expect(await shares(page)).toEqual([]);
  });

  test('hands over a JPEG of the stored size and the text, and nothing else (US2-3, US2-4, FR-009)', async ({ page }) => {
    await seedDiary(user, DATE, { body: BODY, weather: 'rainy' });
    await stubShare(page);
    const dialog = await openShare(page, '画像とテキスト');
    await dialog.getByRole('button', { name: '共有する' }).click();
    await expect(dialog).toBeHidden();

    const [share] = await shares(page);
    expect(share?.keys.sort()).toEqual(['files', 'text']);
    expect(share?.files).toHaveLength(1);
    const file = share?.files[0];
    expect(file?.type).toBe('image/jpeg');
    expect(file?.name).toBe(`diary-${DATE}.jpg`);
    const jpeg = readJpeg(Buffer.from(file?.base64 ?? '', 'base64'));
    expect(jpeg).toEqual({ metadata: [], width: 400, height: 300 });

    expect(share?.text).toBe(`2026年11月7日(土)\n天気: 雨\n\n${BODY}`);
    for (const secret of [user.handle, user.id, user.email, 'http']) expect(share?.text).not.toContain(secret);
  });

  test('shows and hands over markup as plain text without running it (US2-5, T6)', async ({ page }) => {
    const body = '<img src=x onerror=alert(1)> と かいた';
    await seedDiary(user, DATE, { body, weather: 'sunny' });
    await stubShare(page);
    const alerts: string[] = [];
    page.on('dialog', (d) => {
      alerts.push(d.message());
      void d.dismiss();
    });
    const dialog = await openShare(page, '画像とテキスト');
    await expect(dialog.getByLabel('共有するテキストのプレビュー')).toContainText(body);
    await expect(dialog.locator('.share-dialog__text img')).toHaveCount(0);
    await dialog.getByRole('button', { name: '共有する' }).click();
    await expect(dialog).toBeHidden();
    const [share] = await shares(page);
    expect(share?.text?.endsWith(`\n\n${body}`)).toBe(true);
    expect(alerts).toEqual([]);
  });
});

test.describe('US3: failures are visible', () => {
  test.beforeEach(async () => {
    await seedDiary(user, DATE, { body: BODY, weather: 'sunny' });
  });

  test('shows the connection error and does not open the share sheet when offline (US3-1)', async ({ page, context }) => {
    await stubShare(page);
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    await page.getByRole('button', { name: '共有する' }).click();
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await context.setOffline(true);
    await dialog.getByRole('button', { name: '1枚の画像' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('インターネットに接続できません。接続を確認してから、もう一度お試しください');
    await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toHaveCount(0);
    await context.setOffline(false);
    expect(await shares(page)).toEqual([]);
  });

  test('shows no error when the user closes the share sheet (US3-2)', async ({ page }) => {
    await stubShare(page, { shareError: 'AbortError' });
    const dialog = await openShare(page, '1枚の画像');
    await dialog.getByRole('button', { name: '共有する' }).click();
    await expect(dialog).toBeHidden();
    expect(await shares(page)).toHaveLength(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('shows "not supported" without alternatives or fetching the image (US3-3, FR-011)', async ({ page }) => {
    await stubShare(page, { canShare: false });
    const imageRequests: string[] = [];
    page.on('request', (req) => {
      if (/\/api\/v1\/me\/diaries\/[^/]+\/image/.test(req.url())) imageRequests.push(req.url());
    });
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    await page.getByRole('button', { name: '共有する' }).click();
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await expect(dialog.getByRole('alert')).toHaveText('この環境では共有できません');
    await expect(dialog.getByRole('button', { name: '1枚の画像' })).toHaveCount(0);
    await expect(page.locator('a[download]')).toHaveCount(0);
    expect(imageRequests).toEqual([]);
  });
});

test.describe('accessibility and small screens', () => {
  test.beforeEach(async () => {
    await seedDiary(user, DATE, { body: BODY, weather: 'sunny' });
  });

  /**
   * フォーカスが目的の要素に移るまで Tab を押す(キーボードだけで操作する)。
   * Safari の既定ではボタンは Tab の対象外のため、WebKit では Alt+Tab を使う(accessibility.spec.ts と同じ。T029)
   */
  async function tabTo(page: Page, name: string) {
    const tab = page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
    for (let i = 0; i < 30; i += 1) {
      await page.keyboard.press(tab);
      const focused = await page.evaluate(() => document.activeElement?.textContent.trim() ?? '');
      if (focused === name) return;
    }
    throw new Error(`Tab で「${name}」に移れませんでした`);
  }

  test('can be operated with the keyboard only, and Esc returns focus to the share button (FR-020)', async ({ page }) => {
    await stubShare(page);
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    await expect(page.getByLabel('文章')).toBeVisible();
    await tabTo(page, '共有する');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await expect(dialog).toBeVisible();
    await tabTo(page, '1枚の画像');
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
    await tabTo(page, '共有する');
    await page.keyboard.press('Enter');
    // ダイアログは close() の直後に見えなくなり、フォーカスも戻るが、画面の部品が外れるのは少し後の close イベント。
    // 外れる前に Enter を押すと、開き直しが閉じる処理に打ち消されるため、部品が外れる(閉じ終わる)ことまで待つ
    // (getByRole は見えない要素を数えないため、要素そのものの有無を `dialog` で確かめる)
    await expect(page.locator('dialog')).toHaveCount(0);
    expect(await shares(page)).toHaveLength(1);
    await expect(page.getByRole('button', { name: '共有する' })).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: '共有する' })).toBeFocused();
    expect(await shares(page)).toHaveLength(1);
  });

  test('does not scroll horizontally at 360px while choosing and previewing (FR-021)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await stubShare(page);
    const noHorizontalScroll = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    await page.getByRole('button', { name: '共有する' }).click();
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await expect(dialog.getByRole('button', { name: '1枚の画像' })).toBeVisible();
    expect(await noHorizontalScroll()).toBe(true);
    for (const format of ['1枚の画像', '画像とテキスト']) {
      await dialog.getByRole('button', { name: format }).click();
      await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
      expect(await noHorizontalScroll()).toBe(true);
      const box = await dialog.boundingBox();
      expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 999) <= 360).toBe(true);
    }
  });

  test('has no WCAG 2.1 AA violations in each dialog state', async ({ page }) => {
    const check = async () => {
      const results = await new AxeBuilder({ page })
        .include('dialog')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    };
    await stubShare(page);
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    await page.getByRole('button', { name: '共有する' }).click();
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await expect(dialog.getByRole('button', { name: '1枚の画像' })).toBeVisible();
    await check();
    await dialog.getByRole('button', { name: '画像とテキスト' }).click();
    await expect(dialog.getByLabel('共有するテキストのプレビュー')).toBeVisible();
    await check();
    await page.route('**/api/v1/me/diaries/*/image', (route) =>
      route.fulfill({ status: 404, contentType: 'application/problem+json', body: JSON.stringify({ type: 'not-found', title: '見つかりません', status: 404 }) }),
    );
    await dialog.getByRole('button', { name: '1枚の画像' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('見つかりません');
    await check();
  });
});

// 計画の T9、Edge Cases: 極端な入力でも共有でき、Canvas の面積の上限に収まる
test.describe('extreme inputs', () => {
  async function shareOnePage(page: Page) {
    await stubShare(page);
    const dialog = await openShare(page, '1枚の画像');
    await dialog.getByRole('button', { name: '共有する' }).click();
    await expect(dialog).toBeHidden();
    const [share] = await shares(page);
    return readJpeg(Buffer.from(share?.files[0]?.base64 ?? '', 'base64'));
  }

  // 008: 読み込み時に内容を検証するようになったため、作成 API では保存できない空白だけの文章(改行400個)を、
  // 同じく400行になる「改行399個と1文字」に変えた(極端な行数の確認という目的は変えない)
  test('shares a body of 400 lines within the canvas area limit', async ({ page }) => {
    await seedDiary(user, DATE, { body: `${'\n'.repeat(399)}あ`, weather: 'snowy' });
    const jpeg = await shareOnePage(page);
    expect(jpeg.width * jpeg.height).toBeLessThanOrEqual(16_777_216);
    expect(jpeg.width).toBeLessThan(1080);
  });

  for (const size of [
    { width: 600, height: 1600 },
    { width: 1600, height: 600 },
  ]) {
    test(`shares a diary with a ${String(size.width)}x${String(size.height)} picture`, async ({ page }) => {
      await seedDiary(user, DATE, { body: 'たてながと よこながの え', weather: 'cloudy' }, size);
      const jpeg = await shareOnePage(page);
      expect(jpeg.width).toBe(1080);
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
  }
});

// 040: 「1枚の画像」にタグを含める
test.describe('040: tags in one image', () => {
  const TAGS = ['旅行', 'ごはん'];
  const NOTICE = 'タグも画像に含まれます。';
  const FIXED = ['2026年11月7日(土)', '11月 7日(土)', '天気', '☀ 晴れ'];

  /** Safari の既定ではボタンは Tab の対象外のため、WebKit では Alt+Tab を使う(006 の tabTo と同じ) */
  async function tabToButton(page: Page, name: string) {
    const tab = page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press(tab);
      const focused = await page.evaluate(() => document.activeElement?.textContent.trim() ?? '');
      if (focused === name) return;
    }
    throw new Error(`Tab で「${name}」に移れませんでした`);
  }

  async function confirmShare(page: Page, dialog: ReturnType<Page['locator']>) {
    await dialog.getByRole('button', { name: '共有する' }).click();
    await expect(dialog).toBeHidden();
    return shares(page);
  }

  test('draws the tags as notes in the shared picture diary, with the notice (US1-1, US1-2, US1-5, US1-6)', async ({ page }) => {
    await seedDiary(user, DATE, { body: BODY, weather: 'sunny' }, undefined, TAGS);
    await stubShare(page);
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    const before = await storageSnapshot(page);
    const dialog = await openShare(page, '1枚の画像');
    await expect(dialog).toContainText(NOTICE);
    expect(await shares(page)).toEqual([]);
    const recorded = await confirmShare(page, dialog);
    expect(recorded).toHaveLength(1);
    const [share] = recorded;
    expect(share?.keys).toEqual(['files']);
    const bytes = Buffer.from(share?.files[0]?.base64 ?? '', 'base64');
    expect(readJpeg(bytes).metadata).toEqual([]);
    for (const secret of [user.handle, user.id, user.email, 'http']) expect(bytes.includes(Buffer.from(secret))).toBe(false);

    const texts = await page.evaluate(() => window.__canvasText);
    for (const tag of TAGS) expect(texts.filter((t) => t === `#${tag}`)).toHaveLength(1);
    for (const t of FIXED) expect(texts).toContain(t);
    const bodyLines = texts.filter((t) => !FIXED.includes(t) && !t.startsWith('#'));
    expect(bodyLines.join('')).toBe(BODY.replaceAll('\n', ''));
    for (const t of texts) for (const secret of [user.handle, user.id, user.email, 'http']) expect(t).not.toContain(secret);

    const fills = await page.evaluate(() => window.__canvasFills);
    for (const tag of TAGS) expect(fills).toContain(TAG_NOTE_LIGHT_COLORS[tagColor(tag)]);
    expect(await storageSnapshot(page)).toEqual(before);
  });

  test('keeps the light note colors on a dark-scheme device (US1-6)', async ({ page }) => {
    await seedDiary(user, DATE, { body: BODY, weather: 'sunny' }, undefined, TAGS);
    await page.emulateMedia({ colorScheme: 'dark' });
    await stubShare(page);
    const dialog = await openShare(page, '1枚の画像');
    await confirmShare(page, dialog);
    const fills = await page.evaluate(() => window.__canvasFills);
    for (const tag of TAGS) expect(fills).toContain(TAG_NOTE_LIGHT_COLORS[tagColor(tag)]);
  });

  test.describe('without a picture', () => {
    test.beforeEach(async () => {
      await seedStyledDiary(user, DATE, { style: 'text', body: 'てきすと', weather: 'sunny' }, TAGS);
    });

    test('draws the tags for a text diary without drawing a picture (US1-4)', async ({ page }) => {
      await stubShare(page);
      await page.goto(`/users/${user.handle}/diaries/${DATE}`);
      await page.getByRole('button', { name: '共有する' }).click();
      const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
      await dialog.getByRole('button', { name: '1枚の画像' }).click();
      await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
      await expect(dialog).toContainText(NOTICE);
      await confirmShare(page, dialog);
      const texts = await page.evaluate(() => window.__canvasText);
      for (const tag of TAGS) expect(texts).toContain(`#${tag}`);
      expect(await page.evaluate(() => window.__drawImageCount)).toBe(0);
    });
  });

  test('draws the tags for a one-line diary (US1-4)', async ({ page }) => {
    await seedStyledDiary(user, DATE, { style: 'line', body: 'いちぎょう' }, TAGS);
    await stubShare(page);
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    await page.getByRole('button', { name: '共有する' }).click();
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await dialog.getByRole('button', { name: '1枚の画像' }).click();
    await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
    await confirmShare(page, dialog);
    const texts = await page.evaluate(() => window.__canvasText);
    for (const tag of TAGS) expect(texts).toContain(`#${tag}`);
    expect(await page.evaluate(() => window.__drawImageCount)).toBe(0);
  });

  test('can be completed with the keyboard only (FR-010)', async ({ page }) => {
    await seedDiary(user, DATE, { body: BODY, weather: 'sunny' }, undefined, TAGS);
    await stubShare(page);
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    await expect(page.getByLabel('文章')).toBeVisible();
    await tabToButton(page, '共有する');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await expect(dialog).toBeVisible();
    await tabToButton(page, '1枚の画像');
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
    await tabToButton(page, '共有する');
    await page.keyboard.press('Enter');
    await expect(page.locator('dialog')).toHaveCount(0);
    expect(await shares(page)).toHaveLength(1);
    const texts = await page.evaluate(() => window.__canvasText);
    for (const tag of TAGS) expect(texts).toContain(`#${tag}`);
  });

  test('has no horizontal scroll at 360px and no WCAG 2.1 AA violations with tags (FR-010)', async ({ page }) => {
    await seedDiary(user, DATE, { body: BODY, weather: 'sunny' }, undefined, TAGS);
    await page.setViewportSize({ width: 360, height: 740 });
    await stubShare(page);
    const dialog = await openShare(page, '1枚の画像');
    await expect(dialog).toContainText(NOTICE);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const results = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  // US2: 境界。単体テスト(share-content.test.ts)の配置が、実際の描画でも保たれることを確かめる
  test.describe('boundaries (US2)', () => {
    const LONG_TAGS = Array.from({ length: 10 }, (_, i) => `${'旅行ごはん散歩読書家族仕事誕生日'.slice(i, i + 4)}${String.fromCodePoint(0x3042 + i).repeat(16)}`);

    async function shareAndRead(page: Page, date = DATE) {
      await page.goto(`/users/${user.handle}/diaries/${date}`);
      await page.getByRole('button', { name: '共有する' }).click();
      const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
      await dialog.getByRole('button', { name: '1枚の画像' }).click();
      await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
      const noticeShown = await dialog.getByText(NOTICE).count();
      const recorded = await confirmShare(page, dialog);
      const share = recorded.at(-1);
      const jpeg = readJpeg(Buffer.from(share?.files[0]?.base64 ?? '', 'base64'));
      const texts = await page.evaluate(() => window.__canvasText);
      const fills = await page.evaluate(() => window.__canvasFills);
      await page.evaluate(() => {
        window.__canvasText = [];
        window.__canvasFills = [];
      });
      return { jpeg, texts, fills, noticeShown };
    }

    test('keeps 10 tags of 20 characters and a 400-character body whole, unscaled (US2-1, SC-002)', async ({ page }) => {
      expect(new Set(LONG_TAGS).size).toBe(10);
      const body = Array.from({ length: 400 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('');
      await seedDiary(user, DATE, { body, weather: 'sunny' }, undefined, LONG_TAGS);
      await stubShare(page);
      const { jpeg, texts } = await shareAndRead(page);
      const all = texts.join('');
      for (const tag of LONG_TAGS) expect(all).toContain(`#${tag}`);
      expect(all).toContain(body);
      expect(jpeg.width).toBe(1080);
    });

    test('shrinks the whole page for 400 lines plus 10 long tags without dropping any (T8)', async ({ page }) => {
      await seedDiary(user, DATE, { body: `${'\n'.repeat(399)}あ`, weather: 'snowy' }, undefined, LONG_TAGS);
      await stubShare(page);
      const { jpeg, texts } = await shareAndRead(page);
      expect(jpeg.width * jpeg.height).toBeLessThanOrEqual(16_777_216);
      expect(jpeg.width).toBeLessThan(1080);
      const all = texts.join('');
      for (const tag of LONG_TAGS) expect(all).toContain(`#${tag}`);
    });

    test('draws nothing for tags and keeps the size when there are none, or when the tags field is absent (US2-2, SC-003)', async ({ page }) => {
      const other = '2026-11-06';
      await seedDiary(user, DATE, { body: BODY, weather: 'sunny' }, undefined, []);
      await seedDiary(user, other, { body: BODY, weather: 'sunny' });
      await stubShare(page);
      const empty = await shareAndRead(page, DATE);
      const absent = await shareAndRead(page, other);
      for (const result of [empty, absent]) {
        expect(result.noticeShown).toBe(0);
        expect(result.texts.filter((t) => t.startsWith('#'))).toEqual([]);
        for (const color of TAG_NOTE_LIGHT_COLORS) expect(result.fills).not.toContain(color);
      }
      expect({ width: empty.jpeg.width, height: empty.jpeg.height }).toEqual({ width: absent.jpeg.width, height: absent.jpeg.height });
    });

    test('draws symbols, emoji and markup exactly as written, without interpreting them (US2-3, US2-4, SC-006)', async ({ page }) => {
      const tags = ['🍙おにぎり', 'C++', '<b>太字</b>', '<script>'];
      await seedDiary(user, DATE, { body: BODY, weather: 'sunny' }, undefined, tags);
      await stubShare(page);
      await page.goto(`/users/${user.handle}/diaries/${DATE}`);
      await page.getByRole('button', { name: '共有する' }).click();
      const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
      await dialog.getByRole('button', { name: '1枚の画像' }).click();
      await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
      await expect(dialog.locator('b, script')).toHaveCount(0);
      const dialogText = (await dialog.textContent()) ?? '';
      for (const tag of tags) expect(dialogText).not.toContain(tag);
      await confirmShare(page, dialog);
      const texts = await page.evaluate(() => window.__canvasText);
      for (const tag of tags) expect(texts).toContain(`#${tag}`);
    });
  });

  // US3: タグを含めない形式・範囲は変わらない(回帰)
  test.describe('other formats and limits (US3)', () => {
    test('shares "画像とテキスト" and "テキスト" without any tag (US3-1, US3-2, SC-004)', async ({ page }) => {
      await seedDiary(user, DATE, { body: BODY, weather: 'sunny' }, undefined, TAGS);
      await stubShare(page);
      const dialog = await openShare(page, '画像とテキスト');
      await expect(dialog).not.toContainText(NOTICE);
      const [photoText] = await confirmShare(page, dialog);
      expect(photoText?.text).toBeDefined();
      for (const tag of TAGS) expect(photoText?.text).not.toContain(tag);
      expect(await page.evaluate(() => window.__canvasText)).toEqual([]);

      const other = '2026-11-06';
      await seedStyledDiary(user, other, { style: 'text', body: 'てきすと', weather: 'sunny' }, TAGS);
      await page.goto(`/users/${user.handle}/diaries/${other}`);
      await page.getByRole('button', { name: '共有する' }).click();
      const textDialog = page.getByRole('dialog', { name: '絵日記を共有する' });
      await textDialog.getByRole('button', { name: 'テキスト', exact: true }).click();
      await expect(textDialog.getByLabel('共有するテキストのプレビュー')).toBeVisible();
      const recorded = await confirmShare(page, textDialog);
      const text = recorded.at(-1)?.text;
      expect(text).toBeDefined();
      for (const tag of TAGS) expect(text).not.toContain(tag);
    });

    test('hands nothing over and leaves nothing behind when the preview is dismissed (US3-4, SC-005)', async ({ page }) => {
      await seedDiary(user, DATE, { body: BODY, weather: 'sunny' }, undefined, TAGS);
      await stubShare(page);
      await page.goto(`/users/${user.handle}/diaries/${DATE}`);
      const before = await storageSnapshot(page);
      const dialog = await openShare(page, '1枚の画像');
      await dialog.getByRole('button', { name: 'やめる' }).click();
      await expect(dialog).toBeHidden();
      expect(await shares(page)).toEqual([]);
      expect(await storageSnapshot(page)).toEqual(before);
    });

    test("does not offer sharing on a followed user's tagged diary (US3-3, FR-009)", async ({ page }) => {
      const author = await seedUser(uniqueHandle('au'), 'public');
      await seedFollow(user, author);
      await seedDiary(author, DATE, { body: 'ともだちの にっき', weather: 'cloudy' }, undefined, TAGS);
      await page.goto(`/users/${author.handle}/diaries/${DATE}`);
      await expect(page.getByLabel('文章')).toHaveText('ともだちの にっき');
      await expect(page.getByRole('button', { name: '共有する' })).toHaveCount(0);
    });
  });
});
