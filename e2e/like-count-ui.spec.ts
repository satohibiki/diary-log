// 044: 「♥ 件数」を1つのいいねボタンにし、いいねした人の一覧へは「いいねした人」のリンクから移る(spec.md の US1〜US3)
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-25';
const headers = { origin: 'https://localhost:5173' };

type World = {
  /** A: 日記を書いた本人 */
  owner: SeededUser;
  /** B: 画面を操作する承認済みのフォロワー(既定のページ) */
  viewer: SeededUser;
  /** F: もう1人の承認済みのフォロワー(いいねを付ける側) */
  other: SeededUser;
  ownerPage: Page;
  otherPage: Page;
  close: () => Promise<void>;
};

/** 公開中の A(日記1件)と承認済みのフォロワー B・F。B を既定のページにする */
async function world(browser: Browser, context: BrowserContext): Promise<World> {
  const owner = await seedUser(uniqueHandle('lco'), 'public');
  const viewer = await seedUser(uniqueHandle('lcv'), 'public');
  const other = await seedUser(uniqueHandle('lcf'), 'private');
  await seedFollow(viewer, owner);
  await seedFollow(other, owner);
  await seedStyledDiary(owner, DATE, { style: 'text', body: 'いいねの みための にっき', weather: 'sunny' });
  await signInAs(context, viewer);
  const ownerContext = await browser.newContext({ ignoreHTTPSErrors: true });
  const otherContext = await browser.newContext({ ignoreHTTPSErrors: true });
  await signInAs(ownerContext, owner);
  await signInAs(otherContext, other);
  return {
    owner,
    viewer,
    other,
    ownerPage: await ownerContext.newPage(),
    otherPage: await otherContext.newPage(),
    close: async () => {
      await ownerContext.close();
      await otherContext.close();
    },
  };
}

const viewPath = (owner: SeededUser) => `/users/${owner.handle}/diaries/${DATE}`;
const apiPath = (owner: SeededUser, rest: string) => `/api/v1/users/${owner.handle}/diaries/${DATE}/${rest}`;
const likeBy = async (page: Page, owner: SeededUser) => {
  expect((await page.request.put(apiPath(owner, 'like'), { data: { liked: true }, headers })).status()).toBe(200);
};

/** 閲覧画面・各ページの「いいね」のボタン(名前に日記を含まない) */
const viewLike = (page: Page) => page.getByRole('button', { name: /^いいね \d+件$/ });
const viewLikers = (page: Page) => page.getByRole('link', { name: /^いいねした人を見る \d+件$/ });
const viewComments = (page: Page) => page.getByRole('link', { name: /^コメントを見る \d+件$/ });
/** 一覧(カード)の「いいね」のボタン(名前に日記を含む) */
const cardLike = (page: Page, owner: SeededUser) => page.getByRole('button', { name: new RegExp(`^いいね \\d+件\\(${owner.handle}さんの`) });
const cardLikers = (page: Page, owner: SeededUser) => page.getByRole('link', { name: new RegExp(`^いいねした人を見る \\d+件\\(${owner.handle}さんの`) });
const cardComments = (page: Page, owner: SeededUser) => page.getByRole('link', { name: new RegExp(`^コメントを見る \\d+件\\(${owner.handle}さんの`) });
const countOf = (button: Locator) => button.locator('.like-tally__count');
const heartOf = (button: Locator) => button.locator('svg').first();

const style = (locator: Locator, props: string[]) =>
  locator.evaluate((el, names) => {
    const computed = getComputedStyle(el);
    return Object.fromEntries(names.map((n) => [n, computed.getPropertyValue(n)]));
  }, props);

async function box(locator: Locator) {
  const result = await locator.boundingBox();
  if (!result) throw new Error('要素が表示されていません');
  return result;
}

async function expectContrast(page: Page) {
  const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}

test.describe('US1: the like count is one button', () => {
  test('looks like the comment link: no frame or background, the same color and the same count size (US1-1、SC-002)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      for (const where of ['view', 'card'] as const) {
        await page.goto(where === 'view' ? viewPath(w.owner) : `/users/${w.owner.handle}`);
        const like = where === 'view' ? viewLike(page) : cardLike(page, w.owner);
        const comments = where === 'view' ? viewComments(page) : cardComments(page, w.owner);
        await expect(like).toHaveAccessibleName(/^いいね 1件/);
        await expect(countOf(like)).toHaveText('1');
        // 枠がない: 左右の枠は 0。上下は、今いるページの下線の分を確保する透明の線だけ(コメントのリンクと同じ)
        const button = await style(like, ['border-top-color', 'border-left-width', 'border-right-width', 'background-color', 'color']);
        expect(button['border-top-color']).toBe('rgba(0, 0, 0, 0)');
        expect(button['border-left-width']).toBe('0px');
        expect(button['border-right-width']).toBe('0px');
        expect(button['background-color']).toBe('rgba(0, 0, 0, 0)');
        // ハートと件数の色・件数の文字の大きさが、コメントのリンクと一致する
        const comment = await style(comments, ['color']);
        expect(button.color).toBe(comment.color);
        const likeCount = await style(countOf(like), ['font-size', 'font-weight', 'color']);
        const commentCount = await style(comments.locator('.comment-link__count'), ['font-size', 'font-weight', 'color']);
        expect(likeCount).toEqual(commentCount);
        // 044 FR-002・SC-002(案 A): 下線はリンクだけに付ける。いいねの件数(ボタンの中)には、ボタン自身にも件数の要素にも下線がない。
        // 比べる相手のコメントの件数はリンクの中にあり、下線はリンク(a)に付く
        expect((await style(like, ['text-decoration-line']))['text-decoration-line']).toBe('none');
        expect((await style(countOf(like), ['text-decoration-line']))['text-decoration-line']).toBe('none');
        expect((await style(comments, ['text-decoration-line']))['text-decoration-line']).toContain('underline');
        expect((await style(heartOf(like), ['color'])).color).toBe(comment.color);
        // ハートと件数のあいだは、列の項目のあいだより狭い
        const heart = await box(heartOf(like));
        const count = await box(countOf(like));
        expect(count.x - (heart.x + heart.width)).toBeLessThan(16);
      }
    } finally {
      await w.close();
    }
  });

  test('toggles when the count is pressed, without leaving the screen, and tells the state by the heart shape (US1-2〜US1-4、SC-003)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await page.goto(viewPath(w.owner));
      const like = viewLike(page);
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await expect(heartOf(like)).toHaveAttribute('fill', 'none');
      await countOf(like).click();
      await expect(like).toHaveAccessibleName('いいね 2件');
      await expect(like).toHaveAttribute('aria-pressed', 'true');
      await expect(heartOf(like)).toHaveAttribute('fill', 'currentColor');
      await expect(countOf(like)).toHaveText('2');
      await expect(page).toHaveURL(viewPath(w.owner));
      await countOf(like).click();
      await expect(like).toHaveAccessibleName('いいね 1件');
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await expect(heartOf(like)).toHaveAttribute('fill', 'none');
      await expect(page).toHaveURL(viewPath(w.owner));
    } finally {
      await w.close();
    }
  });

  test('keeps the display and shows an error when sending fails (US1-5)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await page.goto(viewPath(w.owner));
      const like = viewLike(page);
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await page.route('**/like', (route) => route.abort());
      await like.click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(like).toHaveAttribute('aria-pressed', 'false');
      await expect(countOf(like)).toHaveText('1');
      await expect(heartOf(like)).toHaveAttribute('fill', 'none');
    } finally {
      await w.close();
    }
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`has no color contrast violations in ${colorScheme} mode (US1-7)`, async ({ browser, context, page }) => {
      const w = await world(browser, context);
      try {
        await likeBy(w.otherPage, w.owner);
        await page.emulateMedia({ colorScheme });
        await page.goto(viewPath(w.owner));
        await expect(viewLikers(page)).toBeVisible();
        await expectContrast(page);
        await page.goto(`/users/${w.owner.handle}`);
        await expect(cardLikers(page, w.owner)).toBeVisible();
        await expectContrast(page);
      } finally {
        await w.close();
      }
    });
  }
});

test.describe('US2: the likers link', () => {
  test('sits right of the count, smaller and underlined, and opens the likes page (US2-1、US2-2、US2-6、SC-004)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await page.goto(viewPath(w.owner));
      const like = viewLike(page);
      const likers = viewLikers(page);
      await expect(likers).toHaveText('いいねした人');
      await expect(likers).toHaveAccessibleName('いいねした人を見る 1件');
      const a = await box(like);
      const b = await box(likers);
      expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThan(4);
      expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
      const likersStyle = await style(likers, ['font-size', 'text-decoration-line']);
      const countStyle = await style(countOf(like), ['font-size']);
      expect(parseFloat(likersStyle['font-size'] ?? '0')).toBeLessThan(parseFloat(countStyle['font-size'] ?? '0'));
      expect(likersStyle['text-decoration-line']).toContain('underline');
      await likers.click();
      await expect(page).toHaveURL(`${viewPath(w.owner)}/likes`);
      await expect(page.getByRole('list', { name: 'いいねした人' })).toContainText(w.other.handle);
    } finally {
      await w.close();
    }
  });

  test('works the same on your own diary, where the count is not a button (US2-3)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(page, w.owner);
      await w.ownerPage.goto(viewPath(w.owner));
      const row = w.ownerPage.locator('.diary-view__icons .card-reactions');
      await expect(row.locator('.like-count')).toBeVisible();
      await expect(viewLikers(w.ownerPage)).toHaveText('いいねした人');
      await viewLikers(w.ownerPage).click();
      await expect(w.ownerPage).toHaveURL(`${viewPath(w.owner)}/likes`);
    } finally {
      await w.close();
    }
  });

  test('does not show the link with 0 likes, except on the likes page where it marks the current page (US2-4、US2-5)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await page.goto(viewPath(w.owner));
      await expect(viewLike(page)).toBeVisible();
      await expect(page.getByRole('link', { name: /^いいねした人/ })).toHaveCount(0);
      await page.goto(`/users/${w.owner.handle}`);
      await expect(cardLike(page, w.owner)).toBeVisible();
      await expect(page.getByRole('link', { name: /^いいねした人/ })).toHaveCount(0);
      await page.goto(`${viewPath(w.owner)}/comments`);
      await expect(viewLike(page)).toBeVisible();
      await expect(page.getByRole('link', { name: /^いいねした人/ })).toHaveCount(0);
      await page.goto(`${viewPath(w.owner)}/likes`);
      await expect(viewLikers(page)).toHaveAttribute('aria-current', 'page');
      await expect(viewLikers(page)).toHaveAccessibleName('いいねした人を見る 0件');
      // 色だけでなく下線でも示す(WCAG 1.4.1)
      expect((await style(viewLikers(page), ['border-bottom-color']))['border-bottom-color']).not.toBe('rgba(0, 0, 0, 0)');
      // 0 → 1: 付けるとリンクが現れ、フォーカスはボタンに残る。外すと(「いいね」のページ以外では)消える
      await page.goto(viewPath(w.owner));
      await viewLike(page).click();
      await expect(viewLikers(page)).toBeVisible();
      await expect(viewLike(page)).toBeFocused();
      await viewLike(page).click();
      await expect(page.getByRole('link', { name: /^いいねした人/ })).toHaveCount(0);
      await expect(viewLike(page)).toBeFocused();
    } finally {
      await w.close();
    }
  });

  // L2: 送信中は「♥ 件数」のボタンだけが無効になり、「いいねした人」は押せるまま
  test('keeps the likers link usable while the like is being sent', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await page.goto(viewPath(w.owner));
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route('**/like', async (route) => {
        await gate;
        await route.continue();
      });
      const like = viewLike(page);
      await like.click();
      await expect(like).toBeDisabled();
      await expect(viewLikers(page)).toBeEnabled();
      await viewLikers(page).focus();
      await expect(viewLikers(page)).toBeFocused();
      release();
      await expect(like).toBeEnabled();
    } finally {
      await w.close();
    }
  });
});

test.describe('US3: the same look on every screen', () => {
  test('has the same color, size and order on the view screen, the notebook card and the comments and likes pages (US3-1、FR-010、SC-002)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      const targets = [
        { path: viewPath(w.owner), card: false },
        { path: `${viewPath(w.owner)}/comments`, card: false },
        { path: `${viewPath(w.owner)}/likes`, card: false },
        { path: `/users/${w.owner.handle}`, card: true },
      ];
      const looks: unknown[] = [];
      for (const t of targets) {
        await page.goto(t.path);
        const like = t.card ? cardLike(page, w.owner) : viewLike(page);
        const likers = t.card ? cardLikers(page, w.owner) : viewLikers(page);
        const comments = t.card ? cardComments(page, w.owner) : viewComments(page);
        await expect(likers).toBeVisible();
        const a = await box(like);
        const b = await box(likers);
        const c = await box(comments);
        // DOM の順 = 見た目の順: ボタン → 「いいねした人」→ コメント
        expect(b.x).toBeGreaterThanOrEqual(a.x + a.width - 0.5);
        expect(c.x).toBeGreaterThanOrEqual(b.x + b.width - 0.5);
        looks.push({
          like: await style(like, ['color', 'background-color']),
          count: await style(countOf(like), ['font-size']),
          likers: await style(likers, ['font-size', 'color', 'text-decoration-line']),
        });
      }
      // どの画面でも、計算済みの色・文字の大きさ・下線が同じ
      for (const look of looks.slice(1)) expect(look).toEqual(looks[0]);
    } finally {
      await w.close();
    }
  });

  test('shows a non-interactive count on your own diary: not a button, not a link, and pressing it changes nothing (US3-2、FR-004)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(page, w.owner);
      await w.ownerPage.goto(viewPath(w.owner));
      const row = w.ownerPage.locator('.diary-view__icons .card-reactions');
      const count = row.locator('.like-count');
      await expect(count).toBeVisible();
      await expect(countOf(count)).toHaveText('1');
      await expect(heartOf(count)).toHaveAttribute('fill', 'none');
      await expect(row.getByRole('button', { name: /^いいね/ })).toHaveCount(0);
      await expect(row.getByRole('link', { name: /^いいね \d+件$/ })).toHaveCount(0);
      await expect(count.locator('a, button')).toHaveCount(0);
      // 044 FR-002・SC-002(案 A): 付けられない日記の件数の表示にも下線がない(リンクではないため)
      expect((await style(count, ['text-decoration-line']))['text-decoration-line']).toBe('none');
      expect((await style(countOf(count), ['text-decoration-line']))['text-decoration-line']).toBe('none');
      // .icon-link の既定(色 --muted)ではなく、コメントのリンクと同じ色(--accent)
      expect((await style(count, ['color'])).color).toBe((await style(viewComments(w.ownerPage), ['color'])).color);
      // ハートと件数のあいだは、ボタンと同じ 0.25rem(4px)
      const heart = await box(heartOf(count));
      const number = await box(countOf(count));
      expect(number.x - (heart.x + heart.width)).toBeGreaterThanOrEqual(3);
      expect(number.x - (heart.x + heart.width)).toBeLessThanOrEqual(5);
      await count.click();
      await expect(w.ownerPage).toHaveURL(viewPath(w.owner));
      await expect(countOf(count)).toHaveText('1');
      await expect(count).toContainText('いいね 1件');
    } finally {
      await w.close();
    }
  });

  test('moves with Tab from the button to the likers link to the comment link, each target 44px or more and apart (US3-3、FR-008)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await page.goto(viewPath(w.owner));
      await tabTo(page, /^いいね \d+件$/, 'button');
      const tab = test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
      await page.keyboard.press(tab);
      await expect(viewLikers(page)).toBeFocused();
      await page.keyboard.press(tab);
      await expect(viewComments(page)).toBeFocused();
      const a = await box(viewLike(page));
      const b = await box(viewLikers(page));
      for (const target of [a, b]) {
        expect(target.width).toBeGreaterThanOrEqual(44);
        expect(target.height).toBeGreaterThanOrEqual(44);
      }
      // 互いに重ならない
      expect(a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5).toBe(true);
    } finally {
      await w.close();
    }
  });

  test('puts the failure message on the last line of the row and keeps the likers link on the button line (Edge Cases)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await page.goto(`/users/${w.owner.handle}`);
      await page.route('**/like', (route) => route.abort());
      await cardLike(page, w.owner).click();
      const alert = page.locator('.card-reactions').getByRole('alert');
      await expect(alert).toBeVisible();
      const a = await box(cardLike(page, w.owner));
      const b = await box(cardLikers(page, w.owner));
      const e = await box(alert);
      expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThan(4);
      expect(e.y).toBeGreaterThanOrEqual(Math.max(a.y + a.height, b.y + b.height) - 0.5);
    } finally {
      await w.close();
    }
  });

  for (const fontSize of ['100%', '200%']) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`fits in 360px wide with a 4-digit count and the text at ${fontSize} in ${colorScheme} mode (FR-009、SC-005)`, async ({ context, page }) => {
        await page.setViewportSize({ width: 360, height: 800 });
        await page.emulateMedia({ colorScheme });
        const owner = await seedUser(uniqueHandle('lco'), 'public');
        const viewer = await seedUser(uniqueHandle('lcv'), 'public');
        await seedFollow(viewer, owner);
        await seedStyledDiary(owner, DATE, { style: 'text', body: 'けたの おおい にっき', weather: 'sunny' });
        await signInAs(context, viewer);
        // 4桁の件数は、応答を差し替えて作る(データの作成を省く)
        await page.route(`**/api/v1/users/${owner.handle}/diaries/${DATE}`, async (route) => {
          const response = await route.fetch();
          const body = (await response.json()) as Record<string, unknown>;
          await route.fulfill({ response, json: { ...body, likeCount: 1234, commentCount: 1234 } });
        });
        await page.goto(viewPath(owner));
        const like = viewLike(page);
        await expect(countOf(like)).toHaveText('1234');
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, fontSize);
        // 045: 画面の読み込みと書体の読み込みが終わってから測る(途中の折り返しを測らない)
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => document.fonts.ready);
        // 「♥ 件数」は1行に収まる(途中で折り返さない)
        const heart = await box(heartOf(like));
        const count = await box(countOf(like));
        expect(Math.abs(heart.y + heart.height / 2 - (count.y + count.height / 2))).toBeLessThan(6);
        // .icon-link の固定幅(44px)ではなく、中身に合わせて伸びる(4桁の件数が収まる)
        expect((await box(like)).width).toBeGreaterThan(44);
        const row = page.locator('.diary-view__icons .card-reactions');
        const rowBox = await box(row);
        expect(rowBox.x).toBeGreaterThanOrEqual(0);
        expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(360 + 0.5);
        expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        if (fontSize === '100%') expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      });
    }
  }

  test('draws the heart, the count and the link in forced colors, and greys the button while sending (Edge Cases)', async ({ browser, context, page }) => {
    const w = await world(browser, context);
    try {
      await likeBy(w.otherPage, w.owner);
      await page.emulateMedia({ forcedColors: 'active' });
      await page.goto(viewPath(w.owner));
      const like = viewLike(page);
      await expect(heartOf(like)).toBeVisible();
      await expect(countOf(like)).toBeVisible();
      await expect(viewLikers(page)).toBeVisible();
      expect((await box(heartOf(like))).width).toBeGreaterThan(0);
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route('**/like', async (route) => {
        await gate;
        await route.continue();
      });
      await like.click();
      await expect(like).toBeDisabled();
      const grayText = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'GrayText';
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });
      expect((await style(like, ['color'])).color).toBe(grayText);
      release();
      await expect(like).toBeEnabled();
    } finally {
      await w.close();
    }
  });
});
