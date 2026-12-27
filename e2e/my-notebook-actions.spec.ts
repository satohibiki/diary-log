// 039: 自分のノートの日記のページに、お気に入り・編集・削除・共有のアイコンを置く
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedStyledDiary, seedTextDiaries, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';
import { stubShare } from './helpers/share.ts';

// 対象は Chromium と WebKit(023 の notebook.spec.ts と同じ)
test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

const jan = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
const bodyOf = (date: string) => `ぺーじ ${date}`;
const prev = (page: Page) => page.getByRole('button', { name: '前のページ' });
const next = (page: Page) => page.getByRole('button', { name: '次のページ' });
const shows = (page: Page, date: string) => expect(page.locator('.notebook__page').getByText(bodyOf(date), { exact: true })).toBeVisible();
const region = (page: Page, who: SeededUser) => page.getByRole('region', { name: `${who.handle}さんのノート` });

/** 日記を1月1日〜1月3日に書いた利用者を作り、ログインする */
async function writer(context: BrowserContext, visibility: 'private' | 'public' = 'private'): Promise<SeededUser> {
  const user = await seedUser(uniqueHandle('mna'), visibility);
  await seedTextDiaries(user, [jan(1), jan(2), jan(3)], bodyOf);
  await signInAs(context, user);
  return user;
}

/** 自分のノートを開き(今日のページ)、最後の日記(1月3日)のページへめくる */
async function openLatest(page: Page, user: SeededUser) {
  await page.goto(`/users/${user.handle}`);
  await expect(page.getByRole('heading', { name: '今日の日記を書く' })).toBeVisible();
  await prev(page).click();
  await shows(page, jan(3));
}

const stack = (page: Page, user: SeededUser, day: number) => ({
  // 044 FR-004 による仕様変更: 押せない件数は、リンクではなく操作できない表示(♡ と件数。LikeCount)。0件の日記には「いいねした人」が出ない
  like: page.locator('.notebook__page .like-count'),
  comment: page.locator('.notebook__page').getByRole('link', { name: /^コメントを見る/ }),
  // 042 FR-001: コメントの次に「みんなの日記」のアイコンが入る(自分のノートのみ)
  friends: page.locator('.notebook__page').getByRole('link', { name: /^みんなの日記を見る/ }),
  star: page.getByRole('button', { name: new RegExp(`^お気に入り\\s*\\(${user.handle}さんの2026年1月${String(day)}日`) }),
  pen: page.getByRole('link', { name: new RegExp(`^編集する\\s*\\(${user.handle}さんの2026年1月${String(day)}日`) }),
  trash: page.getByRole('button', { name: new RegExp(`^削除する\\s*\\(${user.handle}さんの2026年1月${String(day)}日`) }),
  share: page.getByRole('button', { name: new RegExp(`^共有する\\s*\\(${user.handle}さんの2026年1月${String(day)}日`) }),
});

async function box(locator: Locator) {
  const result = await locator.boundingBox();
  if (!result) throw new Error('要素が表示されていません');
  return result;
}
const centerY = async (locator: Locator) => {
  const b = await box(locator);
  return b.y + b.height / 2;
};
const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const nameOf = (locator: Locator) => locator.locator('.icon-link__name');
const shownWidth = async (locator: Locator) => (await nameOf(locator).boundingBox())?.width ?? 0;

/** 一覧の件数を2桁にして返す(データの作成を省く) */
async function twoDigitCounts(page: Page) {
  await page.route('**/api/v1/users/*/notebook?*', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: Record<string, unknown>[] };
    await route.fulfill({ response, json: { ...body, items: body.items.map((i) => ({ ...i, likeCount: 12, commentCount: 12 })) } });
  });
}

test.describe('US1・US2・US3: placement and names (039)', () => {
  test('puts the like count, the comment link and the four icons in one row, in this order, each 44px or more and apart (US1-1、US1-2、US1-5、SC-002)', async ({ page, context }) => {
    const a = await writer(context);
    await openLatest(page, a);
    const s = stack(page, a, 3);
    const items = [s.like, s.comment, s.friends, s.star, s.pen, s.trash, s.share];
    const boxes = [];
    for (const item of items) boxes.push(await box(item));
    // 042 FR-006 による仕様変更: 7つは、収まる幅では1行、狭い幅(360px)では折り返してよい。どちらでも、この順に読め(行 → 左から右)、重ならない
    const wide = (page.viewportSize()?.width ?? 0) >= 600;
    const centers = boxes.map((b) => b.y + b.height / 2);
    if (wide) for (const c of centers) expect(Math.abs(c - (centers[0] ?? 0))).toBeLessThanOrEqual(4);
    for (let i = 1; i < boxes.length; i++) {
      const before = boxes[i - 1];
      const after = boxes[i];
      const sameRow = Math.abs((after?.y ?? 0) - (before?.y ?? 0)) <= 4;
      if (sameRow) expect(after?.x).toBeGreaterThanOrEqual((before?.x ?? 0) + (before?.width ?? 0) - 0.5);
      else expect(after?.y).toBeGreaterThan(before?.y ?? 0);
    }
    for (const b of boxes.slice(1)) {
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    // 見える文字がない(名前は隠れている)
    for (const item of [s.star, s.pen, s.trash, s.share]) expect(await shownWidth(item)).toBeLessThanOrEqual(1);
  });

  test('draws the icons at the same size as the detail view (FR-007)', async ({ page, context }) => {
    const a = await writer(context);
    await openLatest(page, a);
    const s = stack(page, a, 3);
    const sizes = async (items: Locator[]) => {
      const out: number[][] = [];
      for (const item of items) {
        const b = await box(item.locator('svg'));
        out.push([Math.round(b.width), Math.round(b.height)]);
      }
      return out;
    };
    const inNotebook = await sizes([s.star, s.pen, s.trash, s.share]);
    await page.goto(`/users/${a.handle}/diaries/${jan(3)}`);
    await expect(page.getByRole('button', { name: /^削除する/ })).toBeVisible();
    const inView = await sizes([
      page.getByRole('button', { name: 'お気に入り', exact: true }),
      page.getByRole('link', { name: '編集する', exact: true }),
      page.getByRole('button', { name: '削除する', exact: true }),
      page.getByRole('button', { name: '共有する', exact: true }),
    ]);
    expect(inNotebook).toEqual(inView);
    expect(inView[0]).toEqual([24, 24]);
  });

  test('keeps the seven icons inside the page at 360px with two-digit counts, without overlap or horizontal scroll (US1-3、SC-008、監査 M2)', async ({ page, context }) => {
    // 042 FR-006 による仕様変更: 7つになり 360px では1行に収まらないことがある。収まらないときは折り返してよい(重ならない・横スクロールなし)
    await page.setViewportSize({ width: 360, height: 740 });
    const a = await writer(context);
    await twoDigitCounts(page);
    await openLatest(page, a);
    const s = stack(page, a, 3);
    const items = [s.like, s.comment, s.friends, s.star, s.pen, s.trash, s.share];
    const boxes = [];
    for (const item of items) boxes.push(await box(item));
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    for (const b of boxes) expect(b.x + b.width).toBeLessThanOrEqual(width + 0.5);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const x = boxes[i];
        const y = boxes[j];
        if (!x || !y) continue;
        const overlap = x.x < y.x + y.width - 0.5 && y.x < x.x + x.width - 0.5 && x.y < y.y + y.height - 0.5 && y.y < x.y + x.height - 0.5;
        expect(overlap).toBe(false);
      }
    }
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('keeps the four icons together and does not overlap or scroll sideways at 200% text (US1-3、US1-4)', async ({ page, context }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const a = await writer(context);
    await openLatest(page, a);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const s = stack(page, a, 3);
    const four = [s.star, s.pen, s.trash, s.share];
    const base = await centerY(s.star);
    for (const item of four) expect(Math.abs((await centerY(item)) - base)).toBeLessThanOrEqual(2);
    const boxes = [];
    for (const item of [s.comment, ...four]) boxes.push(await box(item));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const x = boxes[i];
        const y = boxes[j];
        if (!x || !y) continue;
        const overlap = x.x < y.x + y.width - 0.5 && y.x < x.x + x.width - 0.5 && x.y < y.y + y.height - 0.5 && y.y < x.y + x.height - 0.5;
        expect(overlap).toBe(false);
      }
    }
    // 文字を 200% にしたとき、ノートの矢印ボタンや天気の欄など、039 より前からある部分は 360px 幅からはみ出す。
    // 039 で足した部分(反応の行と4つのアイコン)が、画面の右端を越えないことを確かめる
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    for (const b of boxes) expect(b.x + b.width).toBeLessThanOrEqual(width + 0.5);
  });

  test('shows the name bubble on hover and on Tab, hides it with Esc, and tabs comment link, favorite, edit, delete, share in order (US3-1〜US3-3)', async ({ page, context }) => {
    const a = await writer(context);
    await openLatest(page, a);
    const s = stack(page, a, 3);
    for (const [item, name] of [
      [s.friends, 'みんなの日記を見る'],
      [s.star, 'お気に入り'],
      [s.pen, '編集する'],
      [s.trash, '削除する'],
      [s.share, '共有する'],
    ] as const) {
      await expect.poll(() => shownWidth(item)).toBeLessThanOrEqual(1);
      await item.hover();
      await expect.poll(() => shownWidth(item)).toBeGreaterThan(20);
      await expect(nameOf(item)).toHaveText(name);
      await page.keyboard.press('Escape');
      await expect.poll(() => shownWidth(item)).toBeLessThanOrEqual(1);
      await page.mouse.move(0, 0);
    }
    await tabTo(page, /^コメントを見る/, 'link');
    // 042 FR-001: コメントの次は「みんなの日記」(名前の吹き出しも出る)
    const order = [s.friends, s.star, s.pen, s.trash, s.share];
    const key = page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
    for (const item of order) {
      await page.keyboard.press(key);
      await expect(item).toBeFocused();
      await expect.poll(() => shownWidth(item)).toBeGreaterThan(20);
    }
    await page.keyboard.press('Escape');
    await expect(s.share).toBeFocused();
    await expect.poll(() => shownWidth(s.share)).toBeLessThanOrEqual(1);
  });

  test('shows the public note only when the account is public (US1-6)', async ({ page, context }) => {
    const a = await writer(context, 'public');
    await openLatest(page, a);
    await expect(page.getByText('公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。')).toBeVisible();
  });

  test('does not show the four icons on another user’s notebook (US2-1〜US2-3)', async ({ page, context }) => {
    const a = await seedUser(uniqueHandle('mnb'), 'public');
    await seedTextDiaries(a, [jan(1), jan(2), jan(3)], bodyOf);
    const b = await seedUser(uniqueHandle('mnc'), 'private');
    await seedFollow(b, a);
    await signInAs(context, b);
    await page.goto(`/users/${a.handle}`);
    await shows(page, jan(3));
    await expect(page.getByRole('button', { name: /^(お気に入り|削除する|共有する)/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /^編集する/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^いいね/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^コメントを見る/ })).toBeVisible();
  });

  test('has no serious accessibility violations on a diary page', async ({ page, context }) => {
    const a = await writer(context, 'public');
    await openLatest(page, a);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

test.describe('US4: behavior from the notebook (039)', () => {
  test('toggles the favorite with Enter and Space, and the page star follows (US4-1、US4-2、US4-10)', async ({ page, context }) => {
    const a = await writer(context);
    await openLatest(page, a);
    const s = stack(page, a, 3);
    await tabTo(page, new RegExp(`^お気に入り\\s*\\(${a.handle}さんの2026年1月3日`), 'button');
    await page.keyboard.press('Enter');
    await expect(s.star).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.notebook__page').getByRole('img', { name: 'お気に入り' })).toBeVisible();
    await expect(s.star).toBeFocused();
    await page.keyboard.press('Space');
    await expect(s.star).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.notebook__page').getByRole('img', { name: 'お気に入り' })).toHaveCount(0);
  });

  test('moves to the edit screen from the pen with Enter (US4-4)', async ({ page, context }) => {
    const a = await writer(context);
    await openLatest(page, a);
    await tabTo(page, new RegExp(`^編集する\\s*\\(${a.handle}さんの2026年1月3日`), 'link');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/diaries/${jan(3)}/edit$`));
  });

  test('keeps the diary when the confirmation is dismissed, and after accepting stays in the notebook on the previous page, without returning to the deleted date (US4-5〜US4-7)', async ({ page, context }) => {
    const a = await writer(context);
    await openLatest(page, a);
    const s = stack(page, a, 3);
    page.once('dialog', (dialog) => void dialog.dismiss());
    await tabTo(page, new RegExp(`^削除する\\s*\\(${a.handle}さんの2026年1月3日`), 'button');
    await page.keyboard.press('Enter');
    await shows(page, jan(3));
    page.once('dialog', (dialog) => void dialog.accept());
    await page.keyboard.press('Enter');
    await shows(page, jan(2));
    await expect(page).toHaveURL(new RegExp(`/users/${a.handle}\\?date=${jan(2)}$`));
    await expect(s.trash).toHaveCount(0);
    await expect(region(page, a)).toBeFocused();
    await page.goBack();
    await expect(page).not.toHaveURL(new RegExp(`date=${jan(3)}`));
  });

  test('opens the share dialog from the notebook and returns the focus to the share icon when closed (US4-9)', async ({ page, context }) => {
    const a = await writer(context);
    await openLatest(page, a);
    const s = stack(page, a, 3);
    await tabTo(page, new RegExp(`^共有する\\s*\\(${a.handle}さんの2026年1月3日`), 'button');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(s.share).toBeFocused();
  });

  test('deletes only the diary shown when the button was pressed, right after flipping (US4-10、SC-005)', async ({ page, context }) => {
    const a = await writer(context);
    await openLatest(page, a);
    await prev(page).click();
    page.once('dialog', (dialog) => void dialog.accept());
    await stack(page, a, 2).trash.click();
    await expect(page.locator('.notebook__page').getByText(bodyOf(jan(2)), { exact: true })).toHaveCount(0);
    await expect(page.locator('.notebook__page').getByText(bodyOf(jan(3)), { exact: true })).toBeVisible();
    await prev(page).click();
    await shows(page, jan(1));
    await next(page).click();
    await shows(page, jan(3));
  });
});

// 040: ノートの「共有」アイコンから「1枚の画像」を選ぶと、タグも画像に含まれる
test.describe('040: sharing a tagged diary from the notebook', () => {
  test('shows the tag notice and draws the tags into the shared image (US1-3)', async ({ page, context }) => {
    const a = await seedUser(uniqueHandle('mnt'));
    await seedStyledDiary(a, jan(3), { style: 'text', body: bodyOf(jan(3)), weather: 'sunny' }, ['旅行', 'ごはん']);
    await signInAs(context, a);
    await stubShare(page);
    await openLatest(page, a);
    await stack(page, a, 3).share.click();
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await dialog.getByRole('button', { name: '1枚の画像' }).click();
    await expect(dialog.getByRole('img', { name: '共有する画像のプレビュー' })).toBeVisible();
    await expect(dialog).toContainText('タグも画像に含まれます。');
    await dialog.getByRole('button', { name: '共有する' }).click();
    await expect(page.locator('dialog')).toHaveCount(0);
    const texts = await page.evaluate(() => window.__canvasText);
    expect(texts).toContain('#旅行');
    expect(texts).toContain('#ごはん');
  });
});
