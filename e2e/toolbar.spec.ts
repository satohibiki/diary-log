// 014: ヘッダーのアイコン化と、画面下部ツールバー(新しい反応の件数つき)
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-20';
const EDIT = `/diaries/${DATE}/edit`;
// 025: 「自分の日記」が先頭に加わり4項目になった(FR-001)。見出しをもつ3つの画面は ITEMS、4項目すべては NAMES で扱う。
// 重なり・44px・200%・下端・キーボードの検査は、3項目のときと同じ厳しさで4項目に対して行う
const ITEMS = [
  { name: 'みんなの日記', path: '/feed' },
  { name: 'フォロー', path: '/connections' },
  { name: '新しい反応', path: '/reactions' },
] as const;
const MINE = '自分の日記';
const NAMES = [MINE, ...ITEMS.map((item) => item.name)];

const toolbar = (page: Page) => page.getByRole('navigation', { name: 'ツールバー' });
const toolbarLink = (page: Page, name: string) => toolbar(page).getByRole('link', { name: new RegExp(`^${name}`) });

async function signedIn(context: BrowserContext, prefix = 'bar'): Promise<SeededUser> {
  const user = await seedUser(uniqueHandle(prefix));
  await seedStyledDiary(user, DATE, { style: 'text', body: 'ながい にっき\n'.repeat(8), weather: 'sunny' });
  await signInAs(context, user);
  return user;
}

async function box(locator: Locator) {
  const result = await locator.boundingBox();
  if (!result) throw new Error('要素が表示されていません');
  return result;
}

const viewport = (page: Page) => page.evaluate(() => ({ width: document.documentElement.clientWidth, height: window.innerHeight }));
const scrollToEnd = (page: Page) =>
  page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });

async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

/**
 * フォーカスした要素が、画面内で、連続する2つのアニメーションフレームで位置(scrollY と top)が変わらない状態になるまで待つ。
 * ブラウザ(WebKit)はフォーカスしてから少し後にスクロールするため、位置を測る前にスクロールが落ち着くのを待つ(026)。
 * 画面の外のまま落ち着かない場合は、message(何回目の Tab と要素)つきで失敗する
 */
async function expectFocusScrollSettled(page: Page, message: string) {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<boolean>((resolve) => {
              const read = () => {
                const rect = document.activeElement?.getBoundingClientRect();
                return { scrollY: window.scrollY, top: rect?.top, inView: rect ? rect.bottom > 0 && rect.top < window.innerHeight : false };
              };
              const first = read();
              requestAnimationFrame(() => {
                const second = read();
                requestAnimationFrame(() => {
                  const third = read();
                  const same = (a: typeof first, b: typeof first) => a.scrollY === b.scrollY && a.top === b.top;
                  resolve(third.inView && same(first, second) && same(second, third));
                });
              });
            }),
        ),
      { message },
    )
    .toBe(true);
}

/** ツールバーが画面の下端に見えている */
async function expectPinnedToBottom(page: Page) {
  await expect(toolbar(page)).toBeVisible();
  await expect
    .poll(async () => {
      const bar = await box(toolbar(page));
      return Math.abs((await viewport(page)).height - (bar.y + bar.height));
    })
    .toBeLessThan(1);
}

/** 対象がツールバーより上にあり、重なっていない */
async function expectAboveToolbar(page: Page, target: Locator) {
  const rect = await box(target);
  const bar = await box(toolbar(page));
  expect(rect.y + rect.height).toBeLessThanOrEqual(bar.y + 0.5);
}

test.describe('US1: bottom toolbar', () => {
  test('is at the bottom of every screen and leads to the four pages (US1-1、US1-2、SC-001)', async ({ page, context }) => {
    const user = await signedIn(context);
    const starts = [
      { path: '/calendar', ready: page.getByRole('button', { name: '前の月' }) },
      { path: EDIT, ready: page.getByRole('heading', { level: 1, name: '絵日記を編集' }) },
      { path: '/profile', ready: page.getByRole('heading', { level: 1, name: 'プロフィール' }) },
    ];
    for (const start of starts) {
      for (const item of ITEMS) {
        await page.goto(start.path);
        await expect(start.ready).toBeVisible();
        await expectPinnedToBottom(page);
        await toolbarLink(page, item.name).click();
        await expect(page).toHaveURL(item.path);
        await expect(page.getByRole('heading', { level: 1, name: item.name })).toBeVisible();
        await expect(toolbarLink(page, item.name)).toHaveAttribute('aria-current', 'page');
      }
      // 025: 自分のノート(日記があるため、ノートの領域が出る)
      await page.goto(start.path);
      await expect(start.ready).toBeVisible();
      await toolbarLink(page, MINE).click();
      await expect(page).toHaveURL(`/users/${user.handle}`);
      await expect(page.getByRole('region', { name: `${user.handle}さんのノート` })).toBeVisible();
      await expect(toolbarLink(page, MINE)).toHaveAttribute('aria-current', 'page');
    }
  });

  test('never covers the last controls of a long page (US1-3、FR-005、SC-007)', async ({ page, context }) => {
    const user = await signedIn(context);
    for (let day = 1; day <= 22; day += 1) {
      await seedStyledDiary(user, `2026-10-${String(day).padStart(2, '0')}`, { style: 'text', body: `${String(day)}にちめ`, weather: 'sunny' });
    }
    await page.setViewportSize({ width: 360, height: 520 });

    await page.goto(EDIT);
    const save = page.getByRole('button', { name: '保存する' });
    await expect(save).toBeEnabled();
    await scrollToEnd(page);
    await expectPinnedToBottom(page);
    await expectAboveToolbar(page, save);
    await save.click({ trial: true });

    // 029 FR-019 による仕様変更: 自分のノートは今日のページで開く。今日のページの「保存する」が、最後までスクロールしてもツールバーに隠れない
    await page.goto(`/users/${user.handle}`);
    await expect(page.getByRole('heading', { name: '今日の日記を書く' })).toBeVisible();
    const todaySave = page.getByRole('button', { name: '保存する' });
    await expect(todaySave).toBeEnabled();
    await scrollToEnd(page);
    await expectPinnedToBottom(page);
    await expectAboveToolbar(page, todaySave);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    const previous = page.getByRole('button', { name: '前のページ' });
    await expect(previous).toBeVisible();
    const above = await page.evaluate(() => {
      const button = document.querySelector('.notebook__controls button')?.getBoundingClientRect();
      const paper = document.querySelector('.notebook__page .diary-page')?.getBoundingClientRect();
      return Boolean(button && paper && button.bottom <= paper.top + 0.5);
    });
    expect(above).toBe(true);
    await previous.click();

    // 027 FR-023(ボタンがページの上へ移る)による仕様変更: 相手のページの末尾の操作は「コメントを見る」のリンクになる。
    // 「前のページ」はページの上にあり、ツールバーに隠れない。029: 「前のページ」で 10月22日の「コメントを見る」も確かめる
    const comments = page.getByRole('link', { name: /^コメントを見る/ });
    await expect(comments).toBeVisible();
    await scrollToEnd(page);
    await expectPinnedToBottom(page);
    await expectAboveToolbar(page, comments);
    // 「前のページ」でもう1枚めくり、10月22日のページにする
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await previous.click();
    // 024: 「前」にめくる間は、入ってくる日記の写しがめくる紙にもあるため、動かない層(.notebook__page)で確かめる
    await expect(page.locator('.notebook__page').getByText('22にちめ', { exact: true })).toBeVisible();
  });

  test('can be used with the keyboard only (US1-5、FR-014)', async ({ page, context }) => {
    await signedIn(context);
    await page.goto('/calendar');
    await expect(page.getByRole('button', { name: '前の月' })).toBeVisible();
    for (const name of NAMES) {
      await tabTo(page, name, 'link');
      const outline = await toolbarLink(page, name).evaluate((el) => {
        const style = getComputedStyle(el);
        return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
      });
      expect(outline.style).not.toBe('none');
      expect(outline.width).toBeGreaterThan(0);
    }
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/reactions');
  });

  for (const width of [360, 1280]) {
    test(`lines up the four items in one row without horizontal scroll at ${String(width)}px (US1-6、FR-004、FR-015)`, async ({ page, context }) => {
      await signedIn(context);
      await page.setViewportSize({ width, height: 740 });
      await page.goto('/calendar');
      await expect(toolbar(page)).toBeVisible();
      const rects = [];
      for (const name of NAMES) rects.push(await box(toolbarLink(page, name)));
      expect(new Set(rects.map((r) => Math.round(r.y))).size).toBe(1);
      for (const rect of rects) {
        expect(rect.height).toBeGreaterThanOrEqual(56);
        expect(rect.width).toBeGreaterThanOrEqual(44);
      }
      // 等間隔で、中央に寄せる
      expect(Math.max(...rects.map((r) => r.width)) - Math.min(...rects.map((r) => r.width))).toBeLessThan(1);
      const first = rects[0];
      const last = rects[rects.length - 1];
      if (!first || !last) throw new Error('項目がありません');
      const center = (first.x + last.x + last.width) / 2;
      expect(Math.abs(center - (await viewport(page)).width / 2)).toBeLessThan(1);
      expect(last.x + last.width - first.x).toBeLessThanOrEqual(480);
      await expectNoHorizontalScroll(page);
    });
  }

  test('does not overlap or scroll sideways with 200% text, and keeps the focused element visible (FR-015)', async ({ page, context }) => {
    await signedIn(context);
    await page.setViewportSize({ width: 360, height: 640 });
    const enlarge = () =>
      page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
    // 本文に横幅の問題がない画面では、ページ全体に横スクロールがないこと
    for (const item of ITEMS) {
      await page.goto(item.path);
      await expect(page.getByRole('heading', { level: 1, name: item.name })).toBeVisible();
      await enlarge();
      await expectNoHorizontalScroll(page);
    }
    await page.goto(EDIT);
    await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
    await enlarge();
    // 編集画面の本文(天気の欄)は 014 の前から 200% で横にはみ出すため、ヘッダーとツールバーの中身が画面の幅に収まることを確かめる
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('.app-header *, .toolbar *')].filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 1 && (rect.left < -0.5 || rect.right > document.documentElement.clientWidth + 0.5);
      }).length,
    );
    expect(outside).toBe(0);
    const rects = [];
    for (const name of NAMES) rects.push(await box(toolbarLink(page, name)));
    for (const [i, rect] of rects.entries()) {
      const next = rects[i + 1];
      if (next) expect(rect.x + rect.width).toBeLessThanOrEqual(next.x + 0.5);
    }
    // 先頭から Tab で進み、本文の中の要素にフォーカスするたびに、ツールバーの裏にないことを確かめる
    const key = page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    let checked = 0;
    for (let i = 0; i < 30; i += 1) {
      await page.keyboard.press(key);
      // WebKit は、ツールバーの裏でも画面内にある入力欄はフォーカスだけではスクロールせず、入力を始めると入力位置を表示する
      if (await page.evaluate(() => document.activeElement instanceof HTMLTextAreaElement)) {
        await page.keyboard.type('a');
      }
      // フォーカスによるスクロールが落ち着いてから測る(本文の中の要素だけ)
      const inMain = await page.evaluate(() => Boolean(document.activeElement?.closest('main')));
      if (inMain) {
        const label = await page.evaluate(() => {
          const el = document.activeElement;
          return `${el?.tagName ?? ''} ${el?.getAttribute('role') ?? ''} ${el?.getAttribute('aria-label') ?? el?.textContent.slice(0, 20) ?? ''}`;
        });
        await expectFocusScrollSettled(page, `${String(i + 1)} 回目の Tab のフォーカス(${label})のスクロールが落ち着かない`);
      }
      const measured = await page.evaluate(() => {
        const active = document.activeElement;
        const bar = document.querySelector('nav[aria-label="ツールバー"]');
        if (!active || !bar || !active.closest('main')) return null;
        const a = active.getBoundingClientRect();
        const barRect = bar.getBoundingClientRect();
        // 複数行の入力欄は画面に近い高さで、ブラウザは全体でなく入力位置(先頭の行)が見える位置へスクロールする
        const target = active instanceof HTMLTextAreaElement ? a.top + parseFloat(getComputedStyle(active).lineHeight) : a.bottom;
        // 失敗したときに原因を特定できるよう、同じ時点の値を一緒に読む(026)
        const label = `${active.tagName} ${active.getAttribute('role') ?? ''} ${active.getAttribute('aria-label') ?? active.textContent.slice(0, 20)}`;
        return {
          overlap: target - barRect.top,
          label,
          scrollY: window.scrollY,
          barTop: barRect.top,
          barHeight: barRect.height,
          scrollPaddingBottom: getComputedStyle(document.documentElement).scrollPaddingBottom,
        };
      });
      if (measured === null) continue;
      checked += 1;
      const { overlap, label, scrollY, barTop, barHeight, scrollPaddingBottom } = measured;
      expect(
        overlap,
        `${String(i + 1)} 回目の Tab のフォーカス(${label})がツールバーの裏にある: overlap=${String(overlap)} scrollY=${String(scrollY)} ツールバーの上端=${String(barTop)} 高さ=${String(barHeight)} scroll-padding-bottom=${scrollPaddingBottom}`,
      ).toBeLessThanOrEqual(0.5);
    }
    expect(checked).toBeGreaterThan(3);
  });

  for (const width of [360, 1280]) {
    test(`keeps the width of the main content at ${String(width)}px`, async ({ page, context }) => {
      await signedIn(context);
      await page.setViewportSize({ width, height: 740 });
      for (const path of ['/calendar', EDIT, '/profile', '/favorites', '/reactions']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const expected = Math.min(768, (await viewport(page)).width);
        expect((await box(page.getByRole('main'))).width, path).toBeCloseTo(expected, 0);
      }
    });
  }

  test('hides while text is being typed on a touch device only (soft keyboard)', async ({ browser, browserName }) => {
    test.skip(browserName === 'firefox', 'Firefox はタッチ端末の設定(isMobile)を持たない');
    for (const touch of [true, false]) {
      const context = await browser.newContext({ ignoreHTTPSErrors: true, hasTouch: touch, isMobile: touch, viewport: { width: 390, height: 740 } });
      try {
        await signedIn(context);
        const page = await context.newPage();
        await page.goto(EDIT);
        await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
        await page.getByLabel('文章').focus();
        await (touch ? expect(toolbar(page)).toBeHidden() : expect(toolbar(page)).toBeVisible());
        await page.getByLabel('文章').blur();
        await expect(toolbar(page)).toBeVisible();
        await page.getByLabel('晴れ').focus();
        await expect(page.getByLabel('晴れ')).toBeFocused();
        await expect(toolbar(page)).toBeVisible();
      } finally {
        await context.close();
      }
    }
  });

  // T023: 入力欄からフォーカスが移った瞬間にツールバーが戻ると、押したボタンのタップを奪って保存できない
  test('lets the save button be pressed right after typing on a touch device', async ({ browser, browserName }) => {
    test.skip(browserName === 'firefox', 'Firefox はタッチ端末の設定(isMobile)を持たない');
    const context = await browser.newContext({ ignoreHTTPSErrors: true, hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } });
    try {
      const user = await signedIn(context);
      const page = await context.newPage();
      await page.goto(EDIT);
      const save = page.getByRole('button', { name: '保存する' });
      await expect(save).toBeEnabled();
      await page.getByLabel('文章').fill('タッチで かきなおした');
      // 保存ボタンを、ツールバーが戻ると重なる画面の下端に置く
      await save.evaluate((button) => {
        button.scrollIntoView({ block: 'end' });
        window.scrollBy(0, -4);
      });
      await expect(page.getByLabel('文章')).toBeFocused();
      const rect = await box(save);
      await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height - 8);
      await expect(page).toHaveURL(`/users/${user.handle}/diaries/${DATE}`);
      await expect(toolbar(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('stays behind the share dialog', async ({ page, context }) => {
    const user = await signedIn(context);
    await page.goto(`/users/${user.handle}/diaries/${DATE}`);
    await page.getByRole('button', { name: '共有する' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    // ツールバーの各項目の位置を押しても、ツールバーには届かない(背景は操作できない)
    const reachable = await page.evaluate(() =>
      [...document.querySelectorAll('nav[aria-label="ツールバー"] a')].filter((link) => {
        const rect = link.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return hit !== null && link.contains(hit);
      }).length,
    );
    expect(reachable).toBe(0);
  });

  test('is not shown on the screens opened without signing in (US1-8)', async ({ page, context }) => {
    await signedIn(context);
    await page.goto('/profile');
    // ログイン済みの画面(見出し)が表示されてから、ツールバーとログアウトを確かめる
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(toolbar(page)).toBeVisible();
    await page.getByRole('button', { name: 'ログアウト' }).click();
    await expect(page).toHaveURL(/\/login$/);
    for (const path of ['/login', '/signup', '/recover', '/privacy']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(toolbar(page)).toHaveCount(0);
    }
  });
});

const SECOND = '2026-11-21';
const ORIGIN = { origin: 'https://localhost:5173' };
const UNREAD_COUNT = '**/api/v1/me/reactions/unread-count';

/** 公開中の A(日記2件)と承認済みのフォロワー B。B が日記1に「いいね」1件とコメント2件、日記2に「いいね」1件を付ける */
async function reactedWorld(browser: Browser, context: BrowserContext) {
  const owner = await seedUser(uniqueHandle('cnto'), 'public');
  const follower = await seedUser(uniqueHandle('cntf'));
  await seedFollow(follower, owner);
  await seedStyledDiary(owner, DATE, { style: 'text', body: 'ひとつめの にっき', weather: 'sunny' });
  await seedStyledDiary(owner, SECOND, { style: 'text', body: 'ふたつめの にっき', weather: 'cloudy' });
  await signInAs(context, owner);
  const followerContext = await browser.newContext({ ignoreHTTPSErrors: true });
  await signInAs(followerContext, follower);
  const followerPage = await followerContext.newPage();
  const api = (date: string, rest: string) => `/api/v1/users/${owner.handle}/diaries/${date}/${rest}`;
  const like = async (date: string, liked = true) => {
    const res = await followerPage.request.put(api(date, 'like'), { data: { liked }, headers: ORIGIN });
    expect(res.status()).toBe(200);
  };
  const comment = async (page: Page, date: string, body: string) => {
    const res = await page.request.post(api(date, 'comments'), { data: { body }, headers: ORIGIN });
    expect(res.status()).toBe(201);
  };
  await like(DATE);
  await comment(followerPage, DATE, 'ひとつめの こめんと');
  await comment(followerPage, DATE, 'ふたつめの こめんと');
  await like(SECOND);
  return { owner, follower, followerPage, like, comment, close: () => followerContext.close() };
}

const reactions = (page: Page) => toolbarLink(page, '新しい反応');
const countIs = (page: Page, spoken: string) => expect(reactions(page)).toHaveAccessibleName(new RegExp(`^新しい反応\\s*${spoken}$`));
const countIsGone = async (page: Page) => {
  await expect(reactions(page)).toHaveAccessibleName('新しい反応');
  await expect(reactions(page).locator('.unread-badge')).toHaveCount(0);
};

/**
 * 「いいね」・コメントのページを開き、表示した反応の既読化が終わるまで待つ。
 * 042 FR-018 による仕様変更: 閲覧画面を開いても既読にならない。各ページが、そこに表示した反応だけを既読にする
 */
async function read(page: Page, owner: SeededUser, date: string, kinds: ('likes' | 'comments')[]) {
  for (const kind of kinds) {
    const marked = page.waitForResponse((res) => res.url().endsWith(`/me/diaries/${date}/reactions/read`));
    await page.goto(`/users/${owner.handle}/diaries/${date}/${kind}`);
    expect((await marked).status()).toBe(204);
  }
}

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}

test.describe('US2: unread count', () => {
  test('counts 4, then 1, then disappears as the diaries are viewed, not by opening the list (US2-1、US2-3〜US2-5、SC-003、SC-004)', async ({ browser, context, page }) => {
    const w = await reactedWorld(browser, context);
    try {
      await page.goto('/calendar');
      await countIs(page, '4件');
      await expect(reactions(page).locator('.unread-badge')).toHaveText('4');
      await reactions(page).click();
      await expect(page.getByRole('link', { name: /^コメントを見る/ })).toHaveCount(2);
      await toolbarLink(page, 'フォロー').click();
      await countIs(page, '4件');

      await read(page, w.owner, DATE, ['likes', 'comments']);
      await toolbarLink(page, 'フォロー').click();
      await countIs(page, '1件');
      await read(page, w.owner, SECOND, ['likes']);
      await countIsGone(page);
      await toolbarLink(page, 'フォロー').click();
      await countIsGone(page);
    } finally {
      await w.close();
    }
  });

  test('follows withdrawn likes, ignores the owner’s reply and is separate for each user (US2-7、US2-8、US2-10)', async ({ browser, context, page }) => {
    const w = await reactedWorld(browser, context);
    try {
      await page.goto('/calendar');
      await countIs(page, '4件');
      await w.like(SECOND, false);
      await toolbarLink(page, 'フォロー').click();
      await countIs(page, '3件');
      await w.comment(page, DATE, 'じぶんの へんしん');
      await toolbarLink(page, 'みんなの日記').click();
      await countIs(page, '3件');

      await w.followerPage.goto('/calendar');
      await expect(w.followerPage.getByRole('button', { name: '前の月' })).toBeVisible();
      await countIsGone(w.followerPage);
    } finally {
      await w.close();
    }
  });

  test('shows that the count could not be checked (US2-9)', async ({ page, context }) => {
    await signedIn(context);
    await page.route(UNREAD_COUNT, (route) => route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"type":"server-error","title":"x","status":500}' }));
    await page.goto('/calendar');
    await countIs(page, '件数を確認できませんでした');
    await expect(reactions(page).locator('.unread-badge')).toHaveText('!');
  });

  test('keeps 99+ at the top right of the bell without changing the toolbar, with no violations in light and dark (US2-6、SC-006)', async ({ page, context }) => {
    await signedIn(context);
    await page.setViewportSize({ width: 360, height: 740 });
    let count = 0;
    await page.route(UNREAD_COUNT, (route) => route.fulfill({ json: { count } }));
    const first = page.waitForResponse(UNREAD_COUNT);
    await page.goto('/calendar');
    await first;
    await countIsGone(page);
    const before = await box(toolbar(page));
    count = 150;
    await toolbarLink(page, 'フォロー').click();
    await countIs(page, '99件以上');
    const badge = reactions(page).locator('.unread-badge');
    await expect(badge).toHaveText('99+');
    const rect = await box(badge);
    const link = await box(reactions(page));
    const bell = await box(reactions(page).locator('svg'));
    expect(rect.x + rect.width / 2).toBeGreaterThan(bell.x + bell.width / 2);
    expect(rect.y + rect.height / 2).toBeLessThan(bell.y + bell.height / 2);
    expect(rect.x + rect.width).toBeLessThanOrEqual(link.x + link.width);
    expect(rect.y).toBeGreaterThanOrEqual(link.y);
    expect((await box(toolbar(page))).height).toBeCloseTo(before.height, 0);
    await expectNoHorizontalScroll(page);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expectNoSeriousViolations(page);
    }
  });
});

const HEADER_ITEMS = [
  { name: '書く', path: '/diaries/new' },
  { name: 'カレンダー', path: '/calendar' },
  { name: 'お気に入り', path: '/favorites' },
  { name: '検索', path: '/search' },
  { name: 'プロフィール', path: '/profile' },
] as const;

const header = (page: Page) => page.getByRole('banner');
const headerLink = (page: Page, name: string) => header(page).getByRole('link', { name, exact: true });
const nameOf = (page: Page, name: string) => headerLink(page, name).locator('.icon-link__name');
const expectNameHidden = (page: Page, name: string) => expect.poll(async () => (await box(nameOf(page, name))).width).toBeLessThanOrEqual(1);
const expectNameShown = (page: Page, name: string) => expect.poll(async () => (await box(nameOf(page, name))).width).toBeGreaterThan(10);

test.describe('US3: header icons', () => {
  test('shows icons only, with the name on hover and on keyboard focus, dismissible with Escape (US3-1、US3-3)', async ({ page, context }) => {
    await signedIn(context);
    await page.goto('/feed');
    await expect(page.getByRole('heading', { level: 1, name: 'みんなの日記' })).toBeVisible();
    for (const item of HEADER_ITEMS) await expectNameHidden(page, item.name);

    await headerLink(page, 'カレンダー').hover();
    await expectNameShown(page, 'カレンダー');
    // 吹き出しの上へ動かしても消えない
    await nameOf(page, 'カレンダー').hover();
    await expectNameShown(page, 'カレンダー');
    await page.keyboard.press('Escape');
    await expectNameHidden(page, 'カレンダー');
    await page.mouse.move(0, 400);

    await tabTo(page, 'お気に入り', 'link');
    await expectNameShown(page, 'お気に入り');
    await page.keyboard.press('Escape');
    await expectNameHidden(page, 'お気に入り');
  });

  test('leads to the four pages (US3-2)', async ({ page, context }) => {
    await signedIn(context);
    await page.goto('/feed');
    for (const item of HEADER_ITEMS) {
      await headerLink(page, item.name).click();
      await expect(page).toHaveURL(item.path);
    }
  });

  test('fits in one row at 360px with 44px targets and no scroll, even with the last name shown (US3-6、SC-002)', async ({ page, context }) => {
    await signedIn(context);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/feed');
    await expect(page.getByRole('heading', { level: 1, name: 'みんなの日記' })).toBeVisible();
    const rects = [await box(header(page).getByRole('link', { name: '絵日記' }))];
    for (const item of HEADER_ITEMS) {
      const rect = await box(headerLink(page, item.name));
      expect(rect.width).toBeGreaterThanOrEqual(44);
      expect(rect.height).toBeGreaterThanOrEqual(44);
      rects.push(rect);
    }
    expect(new Set(rects.map((r) => Math.round(r.y + r.height / 2))).size).toBe(1);
    await headerLink(page, 'プロフィール').hover();
    await expectNameShown(page, 'プロフィール');
    const shown = await box(nameOf(page, 'プロフィール'));
    expect(shown.x + shown.width).toBeLessThanOrEqual(360);
    await expectNoHorizontalScroll(page);
  });

  test('underlines the current screen and has no violations (US3-5、SC-006)', async ({ page, context }) => {
    await signedIn(context);
    await page.goto('/calendar');
    // Firefox は、expect(...) やロールでの検索、evaluate の後に axe を実行するとページが落ちることがある(accessibility.spec.ts と同じ)。
    // そのため、画面が表示された状態(月の移動ボタンと現在の画面のリンク)を waitFor() で待ち、axe を先に実行してから、ほかの確認を行う
    await page.getByRole('button', { name: '前の月' }).waitFor();
    await headerLink(page, 'カレンダー').waitFor();
    await expectNoSeriousViolations(page);
    await expect(headerLink(page, 'カレンダー')).toHaveAttribute('aria-current', 'page');
    const underline = (name: string) =>
      headerLink(page, name).evaluate((el) => {
        const style = getComputedStyle(el);
        return style.borderBottomColor === 'rgba(0, 0, 0, 0)' ? 0 : parseFloat(style.borderBottomWidth);
      });
    expect(await underline('カレンダー')).toBe(3);
    expect(await underline('書く')).toBe(0);
  });
});
