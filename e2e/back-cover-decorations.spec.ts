// 038: ノートの裏表紙にも、表紙と同じようにテキスト・絵文字を配置して飾る(US1〜US6、SC-002〜SC-008)
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { uniqueHandle } from './helpers/auth.ts';
import { seedFollow, seedTextDiaries, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

// 対象は Chromium と WebKit(035 と同じ)
test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

const ORIGIN = 'https://localhost:5173';
const jan = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
const bodyOf = (date: string) => `ぺーじ ${date}`;
const TEXT = 'おしまい';

type Report = { csp: string[]; external: string[]; console: string[] };

/** CSP の違反・同じ配信元以外への要求・コンソールのエラーを集める(FR-017) */
async function watch(page: Page): Promise<Report> {
  const report: Report = { csp: [], external: [], console: [] };
  await page.exposeFunction('__reportCsp', (blocked: string) => report.csp.push(blocked));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __reportCsp: (b: string) => void }).__reportCsp(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith(ORIGIN) && !url.startsWith('https://localhost:4173')) report.external.push(url);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') report.console.push(message.text());
  });
  page.on('dialog', (dialog) => void dialog.accept());
  return report;
}

async function writer(context: BrowserContext, prefix = 'bc', visibility: 'private' | 'public' = 'private'): Promise<SeededUser> {
  const user = await seedUser(uniqueHandle(prefix), visibility);
  await seedTextDiaries(user, [jan(1), jan(2), jan(3)], bodyOf);
  await signInAs(context, user);
  return user;
}

const decoration = (text: string, over: Record<string, unknown> = {}) => ({ kind: 'text', text, x: 0.5, y: 0.5, size: 0.12, ...over });
async function put(context: BrowserContext, side: 'cover' | 'back-cover', decorations: unknown[]) {
  const res = await context.request.put(`/api/v1/me/${side}`, { data: { decorations }, headers: { origin: ORIGIN } });
  expect(res.status()).toBe(200);
}

const editorBoard = (page: Page) => page.locator('.cover-editor__board .cover-board--back');
const backBoard = (page: Page) => page.locator('.notebook__page .cover-board--back');
const frontBoard = (page: Page) => page.locator('.notebook__page .cover-board--front');
const editorItem = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const input = (page: Page) => page.getByRole('textbox', { name: '飾りの文字' });

/** 要素の中心の、板の中での位置(板の幅・高さに対する割合) */
async function relative(board: Locator, item: Locator) {
  const b = await board.boundingBox();
  const d = await item.boundingBox();
  if (!b || !d) throw new Error('要素の位置を取得できません');
  return { x: (d.x + d.width / 2 - b.x) / b.width, y: (d.y + d.height / 2 - b.y) / b.height, boardWidth: b.width };
}

/** 自分のノートで裏表紙へ移り、「裏表紙を編集」から編集画面を開く */
async function openEditor(page: Page, user: SeededUser) {
  await page.goto(`/users/${user.handle}?cover=back`);
  await page.getByRole('link', { name: '裏表紙を編集' }).click();
  await expect(page).toHaveURL('/back-cover/edit');
  await expect(page.getByRole('heading', { name: '裏表紙を編集' })).toBeVisible();
  await expect(input(page)).toBeVisible();
  await expect(input(page)).toBeEnabled();
}

async function add(page: Page, text: string, kind: 'テキスト' | '絵文字' = 'テキスト') {
  await input(page).fill(text);
  await page.getByRole('button', { name: `${kind}を追加` }).click();
}

const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('US1: decorate my back cover', () => {
  test('adds text and an emoji, drags, saves, and the back cover shows them at the same place (US1-1〜US1-5、SC-002、FR-017)', async ({ page, context }) => {
    const report = await watch(page);
    const user = await writer(context);
    await openEditor(page, user);
    // 編集の板はラベルのない裏表紙
    await expect(editorBoard(page)).toBeVisible();
    await expect(editorBoard(page).locator('.cover-board__label')).toHaveCount(0);

    await add(page, TEXT);
    await add(page, '🌙', '絵文字');
    const moon = editorItem(page, '絵文字の飾り: 🌙');
    await expect(moon).toHaveAttribute('aria-pressed', 'true');

    const board = editorBoard(page);
    const box = await board.boundingBox();
    const from = await moon.boundingBox();
    if (!box || !from) throw new Error('位置を取得できません');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.2, { steps: 8 });
    await page.mouse.up();
    const moved = await relative(board, moon);
    expect(moved.x).toBeCloseTo(0.8, 1);
    expect(moved.y).toBeCloseTo(0.2, 1);

    await page.getByRole('button', { name: '大きく' }).click();
    const before = await relative(board, moon);

    await page.getByRole('button', { name: '保存' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=back`);
    const shown = backBoard(page).locator('.cover-decoration', { hasText: '🌙' });
    await expect(shown).toBeVisible();
    const after = await relative(backBoard(page), shown);
    expect(Math.abs(after.x - before.x)).toBeLessThan(0.02);
    expect(Math.abs(after.y - before.y)).toBeLessThan(0.02);
    await expect(backBoard(page).locator('.cover-decoration', { hasText: TEXT })).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
    expect(report.csp).toEqual([]);
    expect(report.external).toEqual([]);
    expect(report.console).toEqual([]);
  });

  test('another browser context sees the same back cover (US1-6)', async ({ page, context, browser }) => {
    const user = await writer(context);
    await put(context, 'back-cover', [decoration(TEXT, { x: 0.3, y: 0.7, size: 0.1 })]);
    await page.goto(`/users/${user.handle}?cover=back`);
    const first = await relative(backBoard(page), backBoard(page).locator('.cover-decoration'));
    const other = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      await signInAs(other, user);
      const second = await other.newPage();
      await second.goto(`/users/${user.handle}?cover=back`);
      const again = await relative(backBoard(second), backBoard(second).locator('.cover-decoration'));
      expect(Math.abs(again.x - first.x)).toBeLessThan(0.01);
      expect(Math.abs(again.y - first.y)).toBeLessThan(0.01);
    } finally {
      await other.close();
    }
  });

  test('keeps the same proportions at 360px and on the desktop, with no horizontal scroll (US1-7、SC-004)', async ({ browser, context }) => {
    const user = await writer(context);
    await put(context, 'back-cover', [decoration(TEXT, { x: 0.3, y: 0.7, size: 0.1 }), decoration('とてもながいてきすとのかざりがはみだします', { x: 0.9, y: 0.9, size: 0.2 })]);
    const result: { x: number; y: number }[] = [];
    for (const viewport of [{ width: 360, height: 740 }, { width: 1280, height: 800 }]) {
      const readerContext = await browser.newContext({ ignoreHTTPSErrors: true, viewport });
      try {
        await signInAs(readerContext, user);
        const page = await readerContext.newPage();
        await page.goto(`/users/${user.handle}?cover=back`);
        const item = backBoard(page).locator('.cover-decoration', { hasText: TEXT });
        await expect(item).toBeVisible();
        const r = await relative(backBoard(page), item);
        result.push({ x: r.x, y: r.y });
        expect(await noOverflow(page)).toBe(true);
      } finally {
        await readerContext.close();
      }
    }
    expect(Math.abs((result[0]?.x ?? 0) - (result[1]?.x ?? 1))).toBeLessThan(0.02);
    expect(Math.abs((result[0]?.y ?? 0) - (result[1]?.y ?? 1))).toBeLessThan(0.02);
  });

  test('has no horizontal scroll at 200% zoom (640px wide) on the editor', async ({ browser, context }) => {
    const user = await writer(context);
    await put(context, 'back-cover', [decoration('はみだすながいもじれつのかざりがはみだします', { x: 1, y: 1, size: 0.5 })]);
    const zoomed = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 640, height: 800 }, deviceScaleFactor: 2 });
    try {
      await signInAs(zoomed, user);
      const page = await zoomed.newPage();
      await openEditor(page, user);
      expect(await noOverflow(page)).toBe(true);
    } finally {
      await zoomed.close();
    }
  });

  test('cancel leaves the saved back cover unchanged, and the centre stops at the edge (US1-5、FR-006)', async ({ page, context }) => {
    const user = await writer(context);
    await put(context, 'back-cover', [decoration('はじめから')]);
    await openEditor(page, user);
    await add(page, TEXT);
    const board = editorBoard(page);
    const box = await board.boundingBox();
    const item = editorItem(page, `テキストの飾り: ${TEXT}`);
    const from = await item.boundingBox();
    if (!box || !from) throw new Error('位置を取得できません');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 300, box.y - 300, { steps: 8 });
    await page.mouse.up();
    const style = await item.evaluate((el) => ({ x: (el as HTMLElement).style.getPropertyValue('--x'), y: (el as HTMLElement).style.getPropertyValue('--y') }));
    expect(Number(style.x)).toBe(1);
    expect(Number(style.y)).toBe(0);
    await page.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=back`);
    await expect(backBoard(page).locator('.cover-decoration')).toHaveText(['はじめから']);
  });
});

test.describe('US2: front and back are decorated separately', () => {
  test('saving or clearing one side never changes the other (US2-1〜US2-4、SC-005)', async ({ page, context }) => {
    const user = await writer(context);
    await put(context, 'cover', [decoration('おもて')]);
    await put(context, 'back-cover', [decoration('うら')]);
    await page.goto(`/users/${user.handle}?cover=front`);
    await expect(frontBoard(page).locator('.cover-decoration')).toHaveText(['おもて']);
    // 表紙には裏表紙の飾りがない
    await expect(frontBoard(page).locator('.cover-decoration', { hasText: 'うら' })).toHaveCount(0);

    // 裏表紙だけを書き換えて保存 → 表紙は変わらない
    await openEditor(page, user);
    await add(page, 'ついか');
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=back`);
    await expect(backBoard(page).locator('.cover-decoration')).toHaveText(['うら', 'ついか']);

    // 裏表紙の全消去は確認のうえ、裏表紙だけを消す
    const dialogs: string[] = [];
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.accept();
    });
    await page.getByRole('button', { name: 'すべての飾りを消す' }).click();
    await expect(backBoard(page).locator('.cover-decorations')).toHaveCount(0);
    expect(dialogs).toEqual(['裏表紙の飾りをすべて消します。元に戻せません。消しますか?']);
    await page.goto(`/users/${user.handle}?cover=front`);
    await expect(frontBoard(page).locator('.cover-decoration')).toHaveText(['おもて']);

    // 表紙を 20 個にしても、裏表紙に 20 個置ける(上限は面ごと)
    await put(context, 'cover', Array.from({ length: 20 }, (_, i) => decoration(`表${String(i)}`)));
    await put(context, 'back-cover', Array.from({ length: 20 }, (_, i) => decoration(`裏${String(i)}`)));
    await page.goto(`/users/${user.handle}?cover=back`);
    await expect(backBoard(page).locator('.cover-decoration')).toHaveCount(20);
  });
});

async function viewers(browser: Browser) {
  const a = await seedUser(uniqueHandle('bca'), 'public');
  const b = await seedUser(uniqueHandle('bcb'), 'public');
  const c = await seedUser(uniqueHandle('bcc'), 'public');
  await seedFollow(b, a);
  await seedTextDiaries(a, [jan(1), jan(2), jan(3)], bodyOf);
  const open = async (user: SeededUser) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    await signInAs(context, user);
    return { context, page: await context.newPage() };
  };
  return { a, b, c, open };
}

test.describe('US3: followers see the decorated back cover', () => {
  test('sees it from the last diary, without the edit entry; strangers get 404; the feed carries none; changes show next time (US3-1〜US3-5)', async ({ browser }) => {
    const { a, b, c, open } = await viewers(browser);
    const owner = await open(a);
    const reader = await open(b);
    const stranger = await open(c);
    try {
      await put(owner.context, 'back-cover', [decoration(TEXT, { x: 0.4, y: 0.4 })]);
      await reader.page.goto(`/users/${a.handle}`);
      await expect(reader.page.locator('.notebook__page').getByText(bodyOf(jan(3)), { exact: true })).toBeVisible();
      await reader.page.getByRole('button', { name: '次のページ' }).click();
      await expect(backBoard(reader.page).locator('.cover-decoration')).toHaveText([TEXT]);
      await expect(reader.page.getByRole('link', { name: '裏表紙を編集' })).toHaveCount(0);
      await expect(reader.page.getByRole('button', { name: 'すべての飾りを消す' })).toHaveCount(0);

      // 閲覧できない人には 404
      const res = await stranger.context.request.get(`/api/v1/users/${a.handle}/notebook`);
      expect(res.status()).toBe(404);

      // 一覧の応答に裏表紙の飾りの文字がない
      const feed = await reader.context.request.get('/api/v1/feed/notebooks');
      expect(feed.status()).toBe(200);
      expect(await feed.text()).not.toContain(TEXT);

      // A の変更が、B が次に開くと反映される
      await put(owner.context, 'back-cover', [decoration('かわった')]);
      await reader.page.goto(`/users/${a.handle}?cover=back`);
      await expect(backBoard(reader.page).locator('.cover-decoration')).toHaveText(['かわった']);
    } finally {
      await Promise.all([owner.context.close(), reader.context.close(), stranger.context.close()]);
    }
  });
});

test.describe('US4: keyboard and buttons only (SC-003)', () => {
  test('opens the editor with the keyboard, adds, moves, resizes and saves', async ({ page, context }, testInfo) => {
    const user = await writer(context);
    await page.goto(`/users/${user.handle}?cover=back`);
    const link = page.getByRole('link', { name: '裏表紙を編集' });
    await expect(link).toBeVisible();
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/back-cover/edit');
    // 端末の下書きを確かめ終わるまで入力欄は使えない
    await expect(input(page)).toBeEnabled();
    await input(page).focus();
    await page.keyboard.type('うえお');
    await page.keyboard.press('Tab');
    // WebKit は既定で Tab がボタンを飛ばすので、そこだけ直接フォーカスする
    if (testInfo.project.name === 'webkit') await page.getByRole('button', { name: 'テキストを追加' }).focus();
    await expect(page.getByRole('button', { name: 'テキストを追加' })).toBeFocused();
    await page.keyboard.press('Enter');
    const added = editorItem(page, 'テキストの飾り: うえお');
    await expect(added).toHaveAttribute('aria-pressed', 'true');
    await added.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('+');
    const style = await added.evaluate((el) => ({ x: (el as HTMLElement).style.getPropertyValue('--x'), size: (el as HTMLElement).style.getPropertyValue('--size') }));
    expect(style).toEqual({ x: '0.52', size: '0.144' });
    await page.getByRole('button', { name: '保存' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/users/${user.handle}?cover=back`);
    await expect(backBoard(page).locator('.cover-decoration')).toHaveText(['うえお']);
  });

  test('has no serious accessibility violations, and reads the decorations inside the 裏表紙の飾り group (FR-010)', async ({ page, context }) => {
    const user = await writer(context);
    await put(context, 'back-cover', [decoration(TEXT), decoration('🌙', { kind: 'emoji', x: 0.8, y: 0.2, size: 0.2 })]);
    await page.goto(`/users/${user.handle}?cover=back`);
    await expect(backBoard(page).locator('.cover-decoration').first()).toBeVisible();
    await expect(page.getByRole('group', { name: '裏表紙の飾り' })).toBeVisible();
    await expect(page.locator('[aria-live="polite"]')).toContainText('裏表紙。これより後ろのページはありません');
    const check = async () => {
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.help} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
    };
    await check();
    await openEditor(page, user);
    await editorItem(page, `テキストの飾り: ${TEXT}`).click();
    await check();
  });

  test('has no serious accessibility violations on another user back cover', async ({ browser }) => {
    const { a, b, open } = await viewers(browser);
    const owner = await open(a);
    const reader = await open(b);
    try {
      await put(owner.context, 'back-cover', [decoration(TEXT)]);
      await reader.page.goto(`/users/${a.handle}?cover=back`);
      await expect(backBoard(reader.page).locator('.cover-decoration')).toBeVisible();
      const results = await new AxeBuilder({ page: reader.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    } finally {
      await Promise.all([owner.context.close(), reader.context.close()]);
    }
  });
});

test.describe('US5: nothing is lost while editing', () => {
  const draftKeys = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const open = indexedDB.open('diary-drafts');
          open.onsuccess = () => {
            const db = open.result;
            if (!db.objectStoreNames.contains('drafts')) {
              resolve([]);
              return;
            }
            const keys = db.transaction('drafts').objectStore('drafts').getAllKeys();
            keys.onsuccess = () => {
              db.close();
              resolve(keys.result.map(String));
            };
          };
        }),
    );

  test('restores a back cover draft after reopening, and the front editor does not offer it (US5-1、US5-2)', async ({ page, context }) => {
    const user = await writer(context);
    page.on('dialog', (dialog) => void dialog.accept());
    await openEditor(page, user);
    await add(page, 'かきかけ');
    await expect.poll(() => draftKeys(page)).toContain(`${user.handle}:back-cover`);
    await page.reload();
    await expect(page.getByText('保存していない裏表紙の編集があります。')).toBeVisible();
    // 表紙の編集画面には出ない
    await page.goto('/cover/edit');
    await expect(input(page)).toBeEnabled();
    await expect(page.getByRole('button', { name: '復元する' })).toHaveCount(0);
    await page.goto('/back-cover/edit');
    await page.getByRole('button', { name: '復元する' }).click();
    await expect(editorItem(page, 'テキストの飾り: かきかけ')).toBeVisible();
  });

  test('shows a failure when offline and keeps the content (US5-3)', async ({ page, context }) => {
    const user = await writer(context);
    await openEditor(page, user);
    await add(page, TEXT);
    await context.setOffline(true);
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByRole('alert')).toHaveText('インターネットに接続してから、もう一度保存してください');
    await expect(editorItem(page, `テキストの飾り: ${TEXT}`)).toBeVisible();
    await context.setOffline(false);
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=back`);
  });

  test('clears only the back draft after saving or cancelling, and leaves no text in the storages (US5-4、US5-5)', async ({ page, context }) => {
    const user = await writer(context);
    // 表紙の下書きを先に作る
    await page.goto(`/users/${user.handle}?cover=front`);
    await page.getByRole('link', { name: '表紙を編集' }).click();
    await input(page).fill('おもてのかきかけ');
    await page.getByRole('button', { name: 'テキストを追加' }).click();
    await expect.poll(() => draftKeys(page)).toContain(`${user.handle}:cover`);
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => void dialog.accept());

    await openEditor(page, user);
    await add(page, TEXT);
    await expect.poll(() => draftKeys(page)).toContain(`${user.handle}:back-cover`);
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=back`);
    await expect.poll(() => draftKeys(page)).not.toContain(`${user.handle}:back-cover`);
    expect(await draftKeys(page)).toContain(`${user.handle}:cover`);

    await openEditor(page, user);
    await add(page, 'けすぶん');
    await expect.poll(() => draftKeys(page)).toContain(`${user.handle}:back-cover`);
    await page.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=back`);
    await expect.poll(() => draftKeys(page)).not.toContain(`${user.handle}:back-cover`);
    expect(await draftKeys(page)).toContain(`${user.handle}:cover`);
    const storages = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
    expect(storages).not.toContain(TEXT);
  });
});

test.describe('US6: export and import', () => {
  test('restores both the front and the back cover in another account (US6-1)', async ({ page, context, browser }) => {
    const source = await writer(context);
    await put(context, 'cover', [decoration('おもて')]);
    await put(context, 'back-cover', [decoration('うら', { x: 0.3 }), decoration('🌙', { kind: 'emoji', x: 0.7, size: 0.2 })]);
    await page.goto('/profile');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'すべての絵日記をエクスポート' }).click();
    const path = await (await download).path();

    const other = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      const target = await seedUser(uniqueHandle('bcd'));
      await signInAs(other, target);
      const otherPage = await other.newPage();
      await otherPage.goto('/profile');
      await otherPage.getByLabel('エクスポートしたファイルからインポート').setInputFiles(path);
      await expect(otherPage.getByRole('status')).toContainText('表紙の飾り: 1 個を取り込みました');
      await expect(otherPage.getByRole('status')).toContainText('裏表紙の飾り: 2 個を取り込みました');
      await otherPage.goto(`/users/${target.handle}?cover=back`);
      await expect(backBoard(otherPage).locator('.cover-decoration')).toHaveText(['うら', '🌙']);
      await otherPage.goto(`/users/${target.handle}?cover=front`);
      await expect(frontBoard(otherPage).locator('.cover-decoration')).toHaveText(['おもて']);
    } finally {
      await other.close();
    }
    expect(source.handle).not.toBe('');
  });

  test('imports a schemaVersion 5 file without errors, leaving the back cover plain (US6-2)', async ({ page, context }) => {
    const user = await seedUser(uniqueHandle('bce'));
    await signInAs(context, user);
    const manifest = {
      schemaVersion: 5,
      exportedAt: '2026-12-01T00:00:00.000Z',
      coverDecorations: [decoration('むかしのおもて')],
      diaries: [{ date: '2026-11-01', style: 'text', body: 'むかし', weather: 'sunny', favorite: false, tags: [] }],
    };
    await page.goto('/profile');
    await page.getByLabel('エクスポートしたファイルからインポート').setInputFiles({
      name: 'old.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)) })),
    });
    await expect(page.getByRole('status')).toContainText('取り込み: 1 件');
    await expect(page.getByRole('status')).toContainText('表紙の飾り: 1 個を取り込みました');
    await expect(page.getByRole('status')).not.toContainText('裏表紙の飾り');
    await page.goto(`/users/${user.handle}?cover=back`);
    await expect(backBoard(page)).toBeVisible();
    await expect(backBoard(page).locator('.cover-decorations')).toHaveCount(0);
  });
});

test.describe('polish', () => {
  test('keeps back decoration text readable in dark mode, and applies drags immediately with reduced motion (Edge Cases)', async ({ browser, context }) => {
    const user = await writer(context);
    await put(context, 'back-cover', [decoration(TEXT)]);
    const dark = await browser.newContext({ ignoreHTTPSErrors: true, colorScheme: 'dark', reducedMotion: 'reduce' });
    try {
      await signInAs(dark, user);
      const page = await dark.newPage();
      await page.goto(`/users/${user.handle}?cover=back`);
      await expect(backBoard(page).locator('.cover-decoration')).toBeVisible();
      const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
      await openEditor(page, user);
      await add(page, 'うごく');
      await page.getByRole('button', { name: '右へ' }).click();
      const transition = await editorItem(page, 'テキストの飾り: うごく').evaluate((el) => getComputedStyle(el).transitionDuration);
      expect(transition).toBe('0s');
    } finally {
      await dark.close();
    }
  });

  test('shows a markup-like text as plain text and creates no element (FR-008)', async ({ page, context }) => {
    const report = await watch(page);
    const user = await writer(context);
    const markup = '<img src=x onerror=alert(1)>';
    await put(context, 'back-cover', [decoration(markup)]);
    await page.goto(`/users/${user.handle}?cover=back`);
    await expect(backBoard(page).locator('.cover-decoration')).toHaveText([markup]);
    await expect(backBoard(page).locator('img')).toHaveCount(0);
    expect(report.csp).toEqual([]);
  });
});
