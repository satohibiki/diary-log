// 035: ノートの表紙に、ストーリーのようにテキスト・絵文字を自由に配置して飾る(US1〜US5、SC-001〜SC-006)
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedFollow, seedTextDiaries, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

// 対象は Chromium と WebKit(023・027 と同じ)。ピンチは Chromium のタッチ(mobile-360)で確かめる
test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

const ORIGIN = 'https://localhost:5173';
const jan = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
const bodyOf = (date: string) => `ぺーじ ${date}`;
const TEXT = '2027年の日記';

type Report = { csp: string[]; external: string[]; console: string[] };

/** CSP の違反・同じ配信元以外への要求・コンソールのエラーを集める(FR-028、plan T5・T11) */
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

async function writer(context: BrowserContext, prefix = 'cv', visibility: 'private' | 'public' = 'private'): Promise<SeededUser> {
  const user = await seedUser(uniqueHandle(prefix), visibility);
  await seedTextDiaries(user, [jan(1), jan(2), jan(3)], bodyOf);
  await signInAs(context, user);
  return user;
}

const decoration = (text: string, over: Record<string, unknown> = {}) => ({ kind: 'text', text, x: 0.5, y: 0.5, size: 0.12, ...over });
async function putCover(context: BrowserContext, decorations: unknown[]) {
  const res = await context.request.put('/api/v1/me/cover', { data: { decorations }, headers: { origin: ORIGIN } });
  expect(res.status()).toBe(200);
}

const editorBoard = (page: Page) => page.locator('.cover-editor__board .cover-board--front');
const coverBoard = (page: Page) => page.locator('.notebook__page .cover-board--front');
const editorItem = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const input = (page: Page) => page.getByRole('textbox', { name: '飾りの文字' });

/** 要素の中心の、板の中での位置(板の幅・高さに対する割合) */
async function relative(board: Locator, item: Locator) {
  const b = await board.boundingBox();
  const d = await item.boundingBox();
  if (!b || !d) throw new Error('要素の位置を取得できません');
  return { x: (d.x + d.width / 2 - b.x) / b.width, y: (d.y + d.height / 2 - b.y) / b.height, boardWidth: b.width };
}

async function openEditor(page: Page, user: SeededUser) {
  await page.goto(`/users/${user.handle}?cover=front`);
  await page.getByRole('link', { name: '表紙を編集' }).click();
  await expect(page).toHaveURL('/cover/edit');
  await expect(page.getByRole('heading', { name: '表紙を編集' })).toBeVisible();
  await expect(input(page)).toBeVisible();
}

async function add(page: Page, text: string, kind: 'テキスト' | '絵文字' = 'テキスト') {
  await input(page).fill(text);
  await page.getByRole('button', { name: `${kind}を追加` }).click();
}

const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('US1: decorate my cover', () => {
  test('adds text and an emoji, drags them, saves, and the cover shows them at the same place (US1-1〜US1-5、SC-002)', async ({ page, context }) => {
    const report = await watch(page);
    const user = await writer(context);
    await openEditor(page, user);

    await add(page, TEXT);
    await add(page, '🌸', '絵文字');
    const flower = editorItem(page, '絵文字の飾り: 🌸');
    await expect(flower).toHaveAttribute('aria-pressed', 'true');

    // マウスのドラッグで右上へ動かす(US1-3)
    const board = editorBoard(page);
    const box = await board.boundingBox();
    const from = await flower.boundingBox();
    if (!box || !from) throw new Error('位置を取得できません');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.2, { steps: 8 });
    await page.mouse.up();
    const moved = await relative(board, flower);
    expect(moved.x).toBeCloseTo(0.8, 1);
    expect(moved.y).toBeCloseTo(0.2, 1);

    // 「大きく」で 100% を超えない(US1-4)
    await page.getByRole('button', { name: '大きく' }).click();
    const before = await relative(board, flower);

    await page.getByRole('button', { name: '保存' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=front`);
    const shown = coverBoard(page).locator('.cover-decoration', { hasText: '🌸' });
    await expect(shown).toBeVisible();
    const after = await relative(coverBoard(page), shown);
    expect(Math.abs(after.x - before.x)).toBeLessThan(0.02);
    expect(Math.abs(after.y - before.y)).toBeLessThan(0.02);
    await expect(coverBoard(page).locator('.cover-decoration', { hasText: TEXT })).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
    expect(report.csp).toEqual([]);
    expect(report.external).toEqual([]);
    expect(report.console).toEqual([]);
  });

  test('the centre stops at the edge when dragged outside the cover (FR-006)', async ({ page, context }) => {
    const user = await writer(context);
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
  });

  test('cancel leaves the saved cover unchanged (US1-8)', async ({ page, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration('はじめから')]);
    await openEditor(page, user);
    await add(page, 'けすやつ');
    await page.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=front`);
    await expect(coverBoard(page).locator('.cover-decoration')).toHaveText(['はじめから']);
  });

  test('another browser context sees the same cover (US1-6)', async ({ page, context, browser }) => {
    const user = await writer(context);
    await putCover(context, [decoration(TEXT, { x: 0.3, y: 0.7, size: 0.1 })]);
    await page.goto(`/users/${user.handle}?cover=front`);
    const first = await relative(coverBoard(page), coverBoard(page).locator('.cover-decoration'));
    const other = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      await signInAs(other, user);
      const second = await other.newPage();
      await second.goto(`/users/${user.handle}?cover=front`);
      const again = await relative(coverBoard(second), coverBoard(second).locator('.cover-decoration'));
      expect(Math.abs(again.x - first.x)).toBeLessThan(0.01);
      expect(Math.abs(again.y - first.y)).toBeLessThan(0.01);
    } finally {
      await other.close();
    }
  });

  test('keeps the same proportions at 360px and on the desktop, with no horizontal scroll (US1-7、SC-004)', async ({ browser, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration(TEXT, { x: 0.3, y: 0.7, size: 0.1 }), decoration('とてもながいてきすとのかざりがはみだします', { x: 0.9, y: 0.9, size: 0.2 })]);
    const result: { width: number; x: number; y: number }[] = [];
    for (const viewport of [{ width: 360, height: 740 }, { width: 1280, height: 800 }]) {
      const readerContext = await browser.newContext({ ignoreHTTPSErrors: true, viewport });
      try {
        await signInAs(readerContext, user);
        const page = await readerContext.newPage();
        await page.goto(`/users/${user.handle}?cover=front`);
        const item = coverBoard(page).locator('.cover-decoration', { hasText: TEXT });
        await expect(item).toBeVisible();
        const r = await relative(coverBoard(page), item);
        result.push({ width: r.boardWidth, x: r.x, y: r.y });
        expect(await noOverflow(page)).toBe(true);
      } finally {
        await readerContext.close();
      }
    }
    expect(Math.abs((result[0]?.x ?? 0) - (result[1]?.x ?? 1))).toBeLessThan(0.02);
    expect(Math.abs((result[0]?.y ?? 0) - (result[1]?.y ?? 1))).toBeLessThan(0.02);
  });
});

test.describe('touch gestures (FR-012)', () => {
  test('one finger drags and two fingers pinch', async ({ page, context, browserName }, testInfo) => {
    test.skip(browserName !== 'chromium' || testInfo.project.name !== 'mobile-360', 'mobile-360 の Chromium で確かめる');
    const user = await writer(context);
    await openEditor(page, user);
    await add(page, TEXT);
    const item = editorItem(page, `テキストの飾り: ${TEXT}`);
    const board = editorBoard(page);
    const box = await board.boundingBox();
    const start = await item.boundingBox();
    if (!box || !start) throw new Error('位置を取得できません');
    const cdp = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });

    // 1本指のドラッグ
    const cx = start.x + start.width / 2;
    const cy = start.y + start.height / 2;
    await touch('touchStart', [{ x: cx, y: cy, id: 0 }]);
    const tx = box.x + box.width * 0.7;
    const ty = box.y + box.height * 0.3;
    for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: cx + ((tx - cx) * i) / 6, y: cy + ((ty - cy) * i) / 6, id: 0 }]);
    await touch('touchEnd', []);
    const moved = await relative(board, item);
    expect(moved.x).toBeCloseTo(0.7, 1);
    expect(moved.y).toBeCloseTo(0.3, 1);

    // 2本指のピンチ(指の間を広げる)で大きくなる
    const sizeBefore = Number(await item.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--size')));
    const mid = await item.boundingBox();
    if (!mid) throw new Error('位置を取得できません');
    const mx = mid.x + mid.width / 2;
    const my = mid.y + mid.height / 2;
    await touch('touchStart', [{ x: mx, y: my, id: 0 }]);
    await touch('touchStart', [
      { x: mx, y: my, id: 0 },
      { x: mx + 20, y: my, id: 1 },
    ]);
    for (let i = 1; i <= 6; i++) {
      await touch('touchMove', [
        { x: mx - 6 * i, y: my, id: 0 },
        { x: mx + 20 + 6 * i, y: my, id: 1 },
      ]);
    }
    await touch('touchEnd', []);
    const sizeAfter = Number(await item.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--size')));
    expect(sizeAfter).toBeGreaterThan(sizeBefore);
  });
});

test.describe('US2: edit and remove', () => {
  test('rewrites one decoration, deletes another, and keeps the stacking order after saving (US2-1、US2-2、US2-4)', async ({ page, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration('いち'), decoration('に', { x: 0.3 }), decoration('さん', { x: 0.7 })]);
    await openEditor(page, user);
    await editorItem(page, 'テキストの飾り: いち').click();
    await input(page).fill('かきかえ');
    await page.getByRole('button', { name: '文字を変更' }).click();
    await editorItem(page, 'テキストの飾り: に').click();
    await page.getByRole('button', { name: '削除' }).click();
    await editorItem(page, 'テキストの飾り: かきかえ').click();
    await page.getByRole('button', { name: '最前面へ' }).click();
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=front`);
    await expect(coverBoard(page).locator('.cover-decoration')).toHaveText(['さん', 'かきかえ']);
  });

  test('"すべての飾りを消す" asks first, then returns to the plain cover (US2-3、FR-008)', async ({ page, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration('いち')]);
    await page.goto(`/users/${user.handle}?cover=front`);
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await page.getByRole('button', { name: 'すべての飾りを消す' }).click();
    await expect(coverBoard(page).locator('.cover-decoration')).toHaveCount(1);
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'すべての飾りを消す' }).click();
    await expect(coverBoard(page).locator('.cover-decorations')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'すべての飾りを消す' })).toHaveCount(0);
    expect(dialogs).toEqual(['表紙の飾りをすべて消します。元に戻せません。消しますか?']);
  });
});

test.describe('US3: keyboard and buttons only (SC-003)', () => {
  test('adds, selects, moves, resizes, reorders, deletes and saves with the keyboard', async ({ page, context }, testInfo) => {
    const user = await writer(context);
    await putCover(context, [decoration('あ', { x: 0.3 }), decoration('い', { x: 0.7 })]);
    await openEditor(page, user);
    // 入力欄に文字を入れ、Tab でボタンへ移って Enter で追加する
    await input(page).focus();
    await page.keyboard.type('うえお');
    // WebKit は既定で Tab がボタンを飛ばす(macOS の設定と同じ)ので、そこだけ直接フォーカスする
    await page.keyboard.press('Tab');
    if (testInfo.project.name === 'webkit') await page.getByRole('button', { name: 'テキストを追加' }).focus();
    await expect(page.getByRole('button', { name: 'テキストを追加' })).toBeFocused();
    await page.keyboard.press('Enter');
    const added = editorItem(page, 'テキストの飾り: うえお');
    await expect(added).toHaveAttribute('aria-pressed', 'true');

    await added.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('+');
    const style = await added.evaluate((el) => ({ x: (el as HTMLElement).style.getPropertyValue('--x'), y: (el as HTMLElement).style.getPropertyValue('--y'), size: (el as HTMLElement).style.getPropertyValue('--size') }));
    expect(style).toEqual({ x: '0.52', y: '0.6', size: '0.144' });

    // 別の飾りを選んで消し、Esc で選択を外す
    await editorItem(page, 'テキストの飾り: あ').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Delete');
    await expect(editorItem(page, 'テキストの飾り: あ')).toHaveCount(0);
    await added.focus();
    await page.keyboard.press('Escape');
    await expect(added).toHaveAttribute('aria-pressed', 'false');

    await page.getByRole('button', { name: '保存' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/users/${user.handle}?cover=front`);
    await expect(coverBoard(page).locator('.cover-decoration')).toHaveText(['い', 'うえお']);
  });

  test('has no serious accessibility violations on the editor (with a selection) and on a decorated cover', async ({ page, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration(TEXT), decoration('🌸', { kind: 'emoji', x: 0.8, y: 0.2, size: 0.2 })]);
    await page.goto(`/users/${user.handle}?cover=front`);
    await expect(coverBoard(page).locator('.cover-decoration').first()).toBeVisible();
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

  test('has no horizontal scroll at 200% zoom (640px wide) on the editor (FR-011)', async ({ browser, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration('はみだすながいもじれつのかざりがはみだします', { x: 1, y: 1, size: 0.5 })]);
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
});

async function viewers(browser: Browser) {
  const a = await seedUser(uniqueHandle('cva'), 'public');
  const b = await seedUser(uniqueHandle('cvb'), 'public');
  const c = await seedUser(uniqueHandle('cvc'), 'public');
  await seedFollow(b, a);
  await seedTextDiaries(a, [jan(1), jan(2), jan(3)], bodyOf);
  const open = async (user: SeededUser) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    await signInAs(context, user);
    return { context, page: await context.newPage() };
  };
  return { a, b, c, open };
}

test.describe('US4: followers see the decorated cover', () => {
  test('shows the same decorations in the list and the notebook, without the edit link; strangers see nothing (US4-4〜US4-7)', async ({ browser }) => {
    const { a, b, c, open } = await viewers(browser);
    const owner = await open(a);
    const reader = await open(b);
    const stranger = await open(c);
    try {
      await putCover(owner.context, [decoration(TEXT, { x: 0.4, y: 0.4 })]);
      await reader.page.goto('/feed');
      const cover = reader.page.getByRole('link', { name: new RegExp(`^${a.handle}さんのノート`) });
      await expect(cover.locator('.cover-decoration')).toHaveText([TEXT]);
      await expect(reader.page.getByRole('link', { name: '表紙を編集' })).toHaveCount(0);
      await reader.page.goto(`/users/${a.handle}?cover=front`);
      await expect(coverBoard(reader.page).locator('.cover-decoration')).toHaveText([TEXT]);
      await expect(reader.page.getByRole('link', { name: '表紙を編集' })).toHaveCount(0);
      await expect(reader.page.getByRole('button', { name: 'すべての飾りを消す' })).toHaveCount(0);

      // 閲覧できない人には、表紙も飾りもない(US4-6)
      await stranger.page.goto('/feed');
      await expect(stranger.page.getByRole('link', { name: new RegExp(`^${a.handle}さんのノート`) })).toHaveCount(0);
      const res = await stranger.context.request.get(`/api/v1/users/${a.handle}/notebook`);
      expect(res.status()).toBe(404);

      // A の変更が B に反映される(US4-7)
      await putCover(owner.context, [decoration('かわった')]);
      await reader.page.goto(`/users/${a.handle}?cover=front`);
      await expect(coverBoard(reader.page).locator('.cover-decoration')).toHaveText(['かわった']);
    } finally {
      await Promise.all([owner.context.close(), reader.context.close(), stranger.context.close()]);
    }
  });

  test('shows the decorated cover from the first page ("前のページ") and from a middle page ("表紙へ") (US4-1、US4-2)', async ({ page, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration(TEXT)]);
    await page.goto(`/users/${user.handle}?date=${jan(1)}`);
    await expect(page.locator('.notebook__page').getByText(bodyOf(jan(1)), { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '前のページ' }).click();
    await expect(coverBoard(page).locator('.cover-decoration')).toHaveText([TEXT]);
    await page.getByRole('button', { name: '次のページ' }).click();
    await page.getByRole('button', { name: '次のページ' }).click();
    await page.getByRole('button', { name: '表紙へ', exact: true }).click();
    await expect(coverBoard(page).locator('.cover-decoration')).toHaveText([TEXT]);
  });

  test('the name label stays in front of a decoration placed over it (US4-3、SC-004)', async ({ page, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration('うえのかざり', { x: 0.55, y: 0.14, size: 0.3 })]);
    await page.goto(`/users/${user.handle}?cover=front`);
    const label = coverBoard(page).locator('.cover-board__label');
    const box = await label.boundingBox();
    if (!box) throw new Error('ラベルの位置を取得できません');
    const topIsLabel = await page.evaluate(([x, y]) => document.elementFromPoint(x as number, y as number)?.closest('.cover-board__label') !== null, [box.x + box.width / 2, box.y + box.height / 2]);
    expect(topIsLabel).toBe(true);
  });
});

test.describe('FR-030: the page turn is not broken by the decorations (027 FR-016)', () => {
  // めくりの枠(.notebook__turn)は pointer-events: none で当たり判定に出ないため、重なりの文脈で確かめる:
  // ラベル・飾り(z-index 1〜3)の重なりが板の中に閉じていれば、めくりの枠(z-index 1)の手前には出ない
  test('the label and the decorations are layered inside the board, never against the turning frame', async ({ page, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration('うえのかざり', { x: 0.5, y: 0.14, size: 0.3 })]);
    await page.goto(`/users/${user.handle}?date=${jan(1)}`);
    await expect(page.locator('.notebook__page').getByText(bodyOf(jan(1)), { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '前のページ' }).click();
    await expect(coverBoard(page).locator('.cover-board__label')).toBeVisible();
    const contexts = await page.evaluate(() => {
      const creates = (el: Element) => {
        const cs = getComputedStyle(el);
        return cs.isolation === 'isolate' || (cs.position !== 'static' && cs.zIndex !== 'auto') || Number(cs.opacity) < 1 || cs.transform !== 'none';
      };
      const closest = (selector: string) => {
        for (let el = document.querySelector(selector); el; el = el.parentElement) if (creates(el)) return el.className;
        return null;
      };
      return { label: closest('.notebook__page .cover-board__label'), decoration: closest('.notebook__page .cover-decoration') };
    });
    // ラベルは自分で(z-index 3)、飾りは装飾の層(z-index 1)で、いちばん近い文脈を作る。その外側の最初の文脈は板でなければならない
    const outer = await page.evaluate(() => {
      const creates = (el: Element) => {
        const cs = getComputedStyle(el);
        return cs.isolation === 'isolate' || (cs.position !== 'static' && cs.zIndex !== 'auto') || Number(cs.opacity) < 1 || cs.transform !== 'none';
      };
      const next = (selector: string) => {
        let el = document.querySelector(selector)?.parentElement ?? null;
        for (; el; el = el.parentElement) if (creates(el)) return el.className;
        return null;
      };
      return { label: next('.notebook__page .cover-board__label'), decoration: next('.notebook__page .cover-decorations') };
    });
    expect(contexts.label).toContain('cover-board__label');
    expect(outer.label).toContain('cover-board');
    expect(outer.decoration).toContain('cover-board');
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

  test('confirms before leaving with unsaved changes (US5-1)', async ({ page, context }) => {
    const user = await writer(context);
    await openEditor(page, user);
    await add(page, TEXT);
    const dialogs: string[] = [];
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await page.getByRole('link', { name: 'みんなの日記' }).click();
    await expect(page).toHaveURL('/cover/edit');
    await expect.poll(() => dialogs).toEqual(['保存していない表紙の編集があります。この画面を離れますか?']);
  });

  test('restores or discards a draft after reopening (US5-2)', async ({ page, context }) => {
    const user = await writer(context);
    await page.addInitScript(() => undefined);
    page.on('dialog', (dialog) => void dialog.accept());
    await openEditor(page, user);
    await add(page, 'かきかけ');
    await expect.poll(() => draftKeys(page)).toContain(`${user.handle}:cover`);
    await page.reload();
    await page.getByRole('button', { name: '復元する' }).click();
    await expect(editorItem(page, 'テキストの飾り: かきかけ')).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: '破棄する' }).click();
    await expect(editorItem(page, 'テキストの飾り: かきかけ')).toHaveCount(0);
    await expect.poll(() => draftKeys(page)).not.toContain(`${user.handle}:cover`);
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
    await expect(page).toHaveURL(`/users/${user.handle}?cover=front`);
  });

  test('leaves no draft and no decoration text in the device storage after saving or cancelling (US5-4、plan T10)', async ({ page, context }) => {
    const user = await writer(context);
    await openEditor(page, user);
    await add(page, TEXT);
    await expect.poll(() => draftKeys(page)).toContain(`${user.handle}:cover`);
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=front`);
    await expect.poll(() => draftKeys(page)).not.toContain(`${user.handle}:cover`);
    const storages = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
    expect(storages).not.toContain(TEXT);

    await openEditor(page, user);
    await add(page, 'けすぶん');
    await expect.poll(() => draftKeys(page)).toContain(`${user.handle}:cover`);
    await page.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page).toHaveURL(`/users/${user.handle}?cover=front`);
    await expect.poll(() => draftKeys(page)).not.toContain(`${user.handle}:cover`);
  });
});

test.describe('polish', () => {
  test('keeps decoration text readable in dark mode, and applies drags immediately with reduced motion (T049)', async ({ browser, context }) => {
    const user = await writer(context);
    await putCover(context, [decoration(TEXT)]);
    const dark = await browser.newContext({ ignoreHTTPSErrors: true, colorScheme: 'dark', reducedMotion: 'reduce' });
    try {
      await signInAs(dark, user);
      const page = await dark.newPage();
      await page.goto(`/users/${user.handle}?cover=front`);
      await expect(coverBoard(page).locator('.cover-decoration')).toBeVisible();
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

  test('shows a new emoji and text decorations without images, other fonts or other origins (T052、FR-003a)', async ({ page, context }) => {
    const report = await watch(page);
    const user = await writer(context);
    await putCover(context, [decoration(TEXT, { x: 0.3, y: 0.8 }), { kind: 'emoji', text: '🫩', x: 0.7, y: 0.6, size: 0.2 }]);
    const images: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/assets/') && request.resourceType() === 'image') images.push(request.url());
    });
    await page.goto(`/users/${user.handle}?cover=front`);
    const text = coverBoard(page).locator('.cover-decoration', { hasText: TEXT });
    await expect(text).toBeVisible();
    const size = await text.boundingBox();
    expect(size?.width).toBeGreaterThan(0);
    const emoji = coverBoard(page).locator('.cover-decoration--emoji');
    await expect(emoji).toHaveCount(1);
    const at = await relative(coverBoard(page), text);
    expect(at.x).toBeCloseTo(0.3, 1);
    expect(at.y).toBeCloseTo(0.8, 1);
    await openEditor(page, user);
    await expect(editorItem(page, '絵文字の飾り: 🫩')).toBeVisible();
    expect(report.external).toEqual([]);
    expect(report.console).toEqual([]);
    expect(images.filter((url) => !/notebook-ring/.test(url))).toEqual([]);
  });

  test('has no horizontal scroll and keeps the label unobscured at 200% zoom on all three views (T053、FR-011、FR-016)', async ({ browser }) => {
    const { a, b, open } = await viewers(browser);
    const owner = await open(a);
    try {
      await putCover(owner.context, [decoration('はみだすながいもじれつのかざりがはみだします', { x: 1, y: 0.1, size: 0.5 }), { kind: 'emoji', text: '🌸', x: 0.5, y: 0.14, size: 1 }]);
      for (const viewport of [{ width: 640, height: 800 }, { width: 360, height: 740 }]) {
        for (const who of [a, b]) {
          const readerContext = await browser.newContext({ ignoreHTTPSErrors: true, viewport, deviceScaleFactor: viewport.width === 640 ? 2 : 1 });
          try {
            await signInAs(readerContext, who);
            const page = await readerContext.newPage();
            const paths = who === a ? [`/users/${a.handle}?cover=front`] : [`/users/${a.handle}?cover=front`, '/feed'];
            for (const path of paths) {
              await page.goto(path);
              await expect(page.locator('.cover-decorations').first()).toBeVisible();
              expect(await noOverflow(page), `${path} ${String(viewport.width)}`).toBe(true);
              const label = page.locator('.cover-board__label').first();
              const box = await label.boundingBox();
              if (!box) throw new Error('ラベルの位置を取得できません');
              const labelOnTop = await page.evaluate(([x, y]) => document.elementFromPoint(x as number, y as number)?.closest('.cover-board__label') !== null, [box.x + box.width / 2, box.y + box.height / 2]);
              expect(labelOnTop, path).toBe(true);
            }
          } finally {
            await readerContext.close();
          }
        }
      }
    } finally {
      await owner.context.close();
    }
  });
});
