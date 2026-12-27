// 028: 表紙へ・裏表紙へ一度にめくるボタン(矢印の行の4つのボタン、続けてめくる動き、端の読み込み)
import { expect, test } from './helpers/test.ts';
import type { Browser, Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedTextDiaries, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

// 対象は Chromium と WebKit(023・027 と同じ)
test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

const ORIGIN = 'https://localhost:5173';
const jan = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
const bodyOf = (date: string) => `ぺーじ ${date}`;
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => jan(from + i));

type World = { a: SeededUser; ten: SeededUser; thirty: SeededUser };

/** A(閲覧者)が承認済みでフォローする、日記 10件(1/1〜1/10)の B と 30件(1/1〜1/30)の C。A 自身にも 10件ある */
async function seedWorld(): Promise<World> {
  const a = await seedUser(uniqueHandle('ja'), 'public');
  const ten = await seedUser(uniqueHandle('jb'), 'public');
  const thirty = await seedUser(uniqueHandle('jc'), 'public');
  await seedFollow(a, ten);
  await seedFollow(a, thirty);
  await seedTextDiaries(ten, range(1, 10), bodyOf);
  await seedTextDiaries(thirty, range(1, 30), bodyOf);
  await seedTextDiaries(a, range(1, 10), bodyOf);
  return { a, ten, thirty };
}

async function readerPage(
  browser: Browser,
  reader: SeededUser,
  options: { viewport?: { width: number; height: number }; hasTouch?: boolean; deviceScaleFactor?: number } = {},
) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, ...options });
  await signInAs(context, reader);
  return { context, page: await context.newPage() };
}

const prev = (page: Page) => page.getByRole('button', { name: '前のページ' });
const next = (page: Page) => page.getByRole('button', { name: '次のページ' });
const toFront = (page: Page) => page.getByRole('button', { name: '表紙へ', exact: true });
const toBack = (page: Page) => page.getByRole('button', { name: '裏表紙へ', exact: true });
const shows = (page: Page, date: string) => expect(page.locator('.notebook__page').getByText(bodyOf(date), { exact: true })).toBeVisible();
const frontCover = (page: Page) => page.locator('.notebook__page .cover-board--front');
const backCover = (page: Page) => page.locator('.notebook__page .cover-board--back');
// 029 FR-019 による仕様変更: 自分のノートは、今日の日記がなければ今日のページで開く(seed の日記は今日の日記ではない)
const todayHeading = (page: Page) => page.getByRole('heading', { name: '今日の日記を書く' });
const live = (page: Page) => page.locator('[aria-live="polite"]');
const turnFrame = (page: Page) => page.locator('.notebook__turn');

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number };
const boxOf = (page: Page, selector: string, nth = 0) =>
  page.locator(selector).nth(nth).evaluate((el): Box => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  });
const intersects = (a: Box, b: Box) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

/** 動きを止めて、すべての動きを同じ時刻(ms)に置く */
async function freezeAt(page: Page, ms: number) {
  await page.evaluate((t) => {
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = t;
    }
  }, ms);
}

/** 動きが終わるのを待つ */
async function settle(page: Page) {
  await expect(turnFrame(page)).toHaveCount(0);
}

test.describe('US1: the cover button riffles the leaves and shows the front cover', () => {
  test('places four buttons in one row: cover and previous at the left, next and back cover at the right, none over the page (US1-1、FR-001)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, { viewport: { width: 1280, height: 900 } });
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      const boxes = {
        front: await boxOf(page, '.notebook__arrow--front'),
        prev: await boxOf(page, '.notebook__arrow--prev'),
        next: await boxOf(page, '.notebook__arrow--next'),
        back: await boxOf(page, '.notebook__arrow--back'),
      };
      const nav = await boxOf(page, '.notebook__controls');
      const paper = await boxOf(page, '.notebook__page .diary-page');
      expect(boxes.front.left).toBeLessThan(boxes.prev.left);
      expect(boxes.prev.left).toBeLessThan(boxes.next.left);
      expect(boxes.next.left).toBeLessThan(boxes.back.left);
      expect(Math.abs(boxes.front.left - nav.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(boxes.back.right - nav.right)).toBeLessThanOrEqual(1);
      for (const box of Object.values(boxes)) {
        expect(Math.abs(box.top - boxes.front.top)).toBeLessThanOrEqual(1);
        expect(intersects(box, paper)).toBe(false);
      }
      await expect(page.getByRole('navigation', { name: 'ページをめくる' }).getByRole('button')).toHaveText(['', '', '', '']);
    } finally {
      await context.close();
    }
  });

  test('riffles three blank leaves and then shows the front cover (US1-2、FR-007)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await toFront(page).click();
      await expect(page.locator('.notebook__turn .notebook__leaf--blank')).toHaveCount(3);
      await expect(page.locator('.notebook__turn .notebook__leaf')).toHaveCount(4);
      await settle(page);
      await expect(frontCover(page)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`\\?cover=front$`));
    } finally {
      await context.close();
    }
  });

  // 監査 M2: 1秒以内を、ページの中の測定(クリックから枠が消えるまで)と、動きの定義(各紙の delay + duration の最大)の2つで確かめる
  for (const label of ['front', 'back'] as const) {
    test(`finishes the ${label} jump within 1 second, measured in the page and from the animation definitions (US1-3、SC-002、FR-010)`, async ({ browser }) => {
      const w = await seedWorld();
      const { context, page } = await readerPage(browser, w.a);
      try {
        await page.goto(`/users/${w.ten.handle}`);
        await shows(page, jan(10));
        if (label === 'back') {
          // 1/10 の隣は裏表紙のため、離れた紙(1/5)へ移ってから測る
          for (let i = 0; i < 5; i++) {
            await prev(page).click();
            await settle(page);
          }
        }
        const result = await page.evaluate(async (name) => {
          const target = Array.from(document.querySelectorAll<HTMLButtonElement>('.notebook__controls button')).find((b) => b.getAttribute('aria-label') === name);
          if (!target) throw new Error('no button');
          let seen = false;
          const gone = new Promise<number>((resolve, reject) => {
            const timer = setTimeout(() => {
              reject(new Error('the turn frame did not disappear'));
            }, 5000);
            const observer = new MutationObserver(() => {
              if (document.querySelector('.notebook__turn')) seen = true;
              else if (seen) {
                clearTimeout(timer);
                observer.disconnect();
                resolve(performance.now());
              }
            });
            observer.observe(document.body, { childList: true, subtree: true });
          });
          const started = performance.now();
          target.click();
          await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => { resolve(); })));
          const ends = document
            .getAnimations()
            .filter((a) => a.effect instanceof KeyframeEffect && a.effect.target instanceof Element && a.effect.target.closest('.notebook__turn'))
            .map((a) => {
              const timing = a.effect?.getComputedTiming();
              const duration = timing?.duration;
              return (timing?.delay ?? 0) + (typeof duration === 'number' ? duration : 0);
            });
          const ended = await gone;
          return { elapsed: ended - started, animations: ends.length, longest: Math.max(...ends) };
        }, label === 'front' ? '表紙へ' : '裏表紙へ');
        expect(result.elapsed).toBeLessThanOrEqual(1000);
        expect(result.animations).toBeGreaterThanOrEqual(4);
        expect(result.longest).toBeLessThanOrEqual(1000);
        await expect((label === 'front' ? frontCover : backCover)(page)).toBeVisible();
      } finally {
        await context.close();
      }
    });
  }

  test('draws only blank leaves in the middle, turning on the ring axis and never over the arrow row or the page above (US1-4、FR-007、FR-009)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, { viewport: { width: 1280, height: 900 } });
    try {
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await toFront(page).click();
      await expect(page.locator('.notebook__turn .notebook__leaf')).toHaveCount(4);
      const controls = await boxOf(page, '.notebook__controls');
      for (const at of [200, 500]) {
        await freezeAt(page, at);
        const frame = await boxOf(page, '.notebook__turn');
        expect(intersects(frame, controls)).toBe(false);
        const blanks = await page.locator('.notebook__turn .notebook__leaf--blank').evaluateAll((els) =>
          els.map((el) => ({ text: el.textContent, hasContent: el.querySelector('article, time, button, a, img') !== null, origin: getComputedStyle(el).transformOrigin })),
        );
        expect(blanks).toHaveLength(3);
        for (const blank of blanks) {
          expect(blank.text).toBe('');
          expect(blank.hasContent).toBe(false);
          // 軸はリング(綴じ穴)の位置で、左端の近く
          expect(Number.parseFloat(blank.origin)).toBeLessThan(40);
        }
        // 日記の文章は、下に敷かれた出ていく紙(1/10)にしか描かれていない
        const text = (await page.locator('.notebook__turn').textContent()) ?? '';
        for (let n = 1; n <= 9; n++) expect(text).not.toContain(bodyOf(jan(n)));
      }
    } finally {
      await context.close();
    }
  });

  test('disables the cover and previous buttons on the cover, and announces the cover once (US1-5、FR-004、FR-013)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await toFront(page).click();
      await expect(frontCover(page)).toBeVisible();
      await expect(toFront(page)).toBeDisabled();
      await expect(prev(page)).toBeDisabled();
      await expect(toBack(page)).toBeEnabled();
      await expect(live(page)).toContainText('の表紙。最新');
      await expect(live(page)).toContainText('これより前のページはありません');
    } finally {
      await context.close();
    }
  });

  test('reaches the cover button with Tab, presses it with Enter and keeps the focus on the next button (US1-6、SC-003)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await tabTo(page, '表紙へ', 'button');
      await page.keyboard.press('Enter');
      await expect(frontCover(page)).toBeVisible();
      await expect(next(page)).toBeFocused();
      await next(page).click();
      await shows(page, jan(1));
    } finally {
      await context.close();
    }
  });

  test('goes from the cover to 1/1 with the next button, and from 1/1 the cover button is a single leaf (US1-7、US1-8)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await toFront(page).click();
      await settle(page);
      await next(page).click();
      await settle(page);
      await shows(page, jan(1));
      await toFront(page).click();
      await expect(page.locator('.notebook__turn .notebook__leaf')).toHaveCount(1);
      await settle(page);
      await expect(frontCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

test.describe('US2: the back cover button riffles the leaves to the back cover', () => {
  test('turns the current leaf to the left and then three blank leaves, with the current leaf on top (US2-1)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await prev(page).click();
      await settle(page);
      await shows(page, jan(9));
      await toBack(page).click();
      await expect(page.locator('.notebook__turn .notebook__leaf')).toHaveCount(4);
      await freezeAt(page, 100);
      const leaves = await page.locator('.notebook__turn .notebook__leaf').evaluateAll((els) => els.map((el) => ({ blank: el.classList.contains('notebook__leaf--blank'), text: el.textContent })));
      // 一番上(DOM の最後)が今の紙(1/9)。その下が白紙
      expect(leaves.map((l) => l.blank)).toEqual([true, true, true, false]);
      expect(leaves[3]?.text).toContain(bodyOf(jan(9)));
      await expect(page.locator('.notebook__turn .notebook__leaf--next')).toHaveCount(4);
      await expect(backCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('goes from the cover to the back cover, with the back cover and next buttons disabled there and the focus on the previous button (US2-2、US2-3)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.ten.handle}?cover=front`);
      await expect(frontCover(page)).toBeVisible();
      await toBack(page).click();
      await expect(backCover(page)).toBeVisible();
      await expect(toBack(page)).toBeDisabled();
      await expect(next(page)).toBeDisabled();
      await expect(live(page)).toHaveText('裏表紙。これより後ろのページはありません');
      // キーボードで押したときは、フォーカスが「前のページ」へ移る
      await prev(page).click();
      await shows(page, jan(10));
      await tabTo(page, '裏表紙へ', 'button');
      await page.keyboard.press('Enter');
      await expect(backCover(page)).toBeVisible();
      await expect(prev(page)).toBeFocused();
    } finally {
      await context.close();
    }
  });

  test('goes back to 1/10 with the previous button, to the cover with the cover button, and 1/10 → back cover is a single leaf (US2-4〜US2-6)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await toBack(page).click();
      await expect(page.locator('.notebook__turn .notebook__leaf')).toHaveCount(1);
      await settle(page);
      await prev(page).click();
      await settle(page);
      await shows(page, jan(10));
      await toBack(page).click();
      await settle(page);
      await toFront(page).click();
      await settle(page);
      await expect(frontCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

test.describe('US3: reduced motion, reading the end and failures', () => {
  test('makes no frame with reduced motion and shows the cover and back cover at once (US3-1、FR-012)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await toFront(page).click();
      await expect(frontCover(page)).toBeVisible();
      await expect(turnFrame(page)).toHaveCount(0);
      await toBack(page).click();
      await expect(backCover(page)).toBeVisible();
      await expect(turnFrame(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('reads only the oldest end with one request and no before= request in a 30-diary notebook (US3-2、SC-001、SC-006、FR-014)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      const urls: string[] = [];
      page.on('request', (request) => {
        if (/\/notebook\?/.test(request.url())) urls.push(request.url());
      });
      await page.goto(`/users/${w.thirty.handle}`);
      await shows(page, jan(30));
      await toFront(page).click();
      await expect(frontCover(page)).toBeVisible();
      expect(urls.filter((u) => u.includes('start=oldest'))).toHaveLength(1);
      expect(urls.filter((u) => u.includes('before='))).toHaveLength(0);
      // 表紙が出た後の「次のページ」は、読み込んだ最も古い日記(1/1)
      await next(page).click();
      await settle(page);
      await shows(page, jan(1));
    } finally {
      await context.close();
    }
  });

  test('shows a failure and a retry, not the cover, when reading the oldest end fails; the retry shows the cover (US3-3、SC-005)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.thirty.handle}`);
      await shows(page, jan(30));
      await page.route('**/notebook?start=oldest*', (route) => route.abort('failed'));
      await toFront(page).click();
      await expect(page.getByRole('button', { name: '再試行' })).toBeVisible();
      await expect(frontCover(page)).toHaveCount(0);
      await page.unroute('**/notebook?start=oldest*');
      await page.getByRole('button', { name: '再試行' }).click();
      await expect(frontCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('shows a failure and a retry, not the back cover, when reading the newest end fails (US3-4、SC-005)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.thirty.handle}?cover=front`);
      await expect(frontCover(page)).toBeVisible();
      await page.route('**/notebook?limit=10', (route) => route.abort('failed'));
      await toBack(page).click();
      await expect(page.getByRole('button', { name: '再試行' })).toBeVisible();
      await expect(backCover(page)).toHaveCount(0);
      await page.unroute('**/notebook?limit=10');
      await page.getByRole('button', { name: '再試行' }).click();
      await expect(backCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('flips to the page after the cover with the next button, ArrowRight or a left swipe during the riffle (US3-5、FR-011)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, { hasTouch: true });
    try {
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      const swipeLeft = () =>
        page.locator('.notebook__stage').evaluate((stage) => {
          const init = { pointerId: 7, pointerType: 'touch', bubbles: true, cancelable: true, isPrimary: true };
          stage.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: 300, clientY: 300 }));
          stage.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: 100, clientY: 300 }));
        });
      for (const operate of [() => next(page).click(), () => page.keyboard.press('ArrowRight'), swipeLeft]) {
        await toFront(page).click();
        await expect(page.locator('.notebook__turn .notebook__leaf')).toHaveCount(4);
        await operate();
        await expect(page.locator('.notebook__page .cover-board--front')).toHaveCount(0);
        await settle(page);
        await shows(page, jan(1));
        // 次の繰り返しのため、1/10 へ戻す
        await toBack(page).click();
        await settle(page);
        await prev(page).click();
        await settle(page);
      }
    } finally {
      await context.close();
    }
  });

  test('shows the oldest loaded page (1/21) when the next button is pressed while reading, and a late response does not move to the cover (L3、FR-015)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.thirty.handle}`);
      await shows(page, jan(30));
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route('**/notebook?start=oldest*', async (route) => {
        await gate;
        await route.continue();
      });
      await toFront(page).click();
      await expect(page.locator('.notebook__placeholder')).toBeVisible();
      await next(page).click();
      await shows(page, jan(21));
      release();
      await page.waitForTimeout(500);
      await shows(page, jan(21));
      await expect(frontCover(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

test.describe('US4: every notebook and every width', () => {
  test('works in my own notebook opened from the toolbar (US4-1、FR-006)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/calendar');
      await page.getByRole('link', { name: '自分の日記' }).click();
      await expect(page).toHaveURL(`/users/${w.a.handle}`);
      // 029 FR-016・FR-019 による仕様変更: 今日のページで開く。「表紙へ」→ 表紙、「裏表紙へ」→ 裏表紙(今日のページを越える)の確認にする
      await expect(todayHeading(page)).toBeVisible();
      await expect(page.locator('.notebook__controls .notebook__arrow')).toHaveCount(4);
      await toFront(page).click();
      await expect(frontCover(page)).toBeVisible();
      await toBack(page).click();
      await expect(backCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  for (const [label, viewport, deviceScaleFactor] of [
    ['360px', { width: 360, height: 740 }, 1],
    ['200% zoom', { width: 640, height: 480 }, 2],
  ] as const) {
    test(`keeps four buttons of 44px or more in one row with no horizontal scroll and no overlap at ${label} (US4-2、SC-004)`, async ({ browser }) => {
      const w = await seedWorld();
      const { context, page } = await readerPage(browser, w.a, { viewport, deviceScaleFactor, hasTouch: true });
      try {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(`/users/${w.ten.handle}`);
        await shows(page, jan(10));
        const names = ['表紙へ', '前のページ', '次のページ', '裏表紙へ'];
        const boxes: Box[] = [];
        for (const name of names) {
          const box = await page.getByRole('button', { name, exact: true }).evaluate((el): Box => {
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          });
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
          boxes.push(box);
        }
        for (const box of boxes) expect(Math.abs(box.top - (boxes[0]?.top ?? 0))).toBeLessThanOrEqual(1);
        for (const [i, box] of boxes.entries()) for (const other of boxes.slice(i + 1)) expect(intersects(box, other)).toBe(false);
        // 046 FR-013 による仕様変更: header.user-header がなくなったため、その比較をアプリのヘッダー(.app-header)との比較に置き換える
        const header = await boxOf(page, '.app-header');
        const paper = await boxOf(page, '.notebook__page .diary-page');
        for (const box of boxes) {
          expect(intersects(box, header)).toBe(false);
          expect(intersects(box, paper)).toBe(false);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        await toFront(page).click();
        await expect(frontCover(page)).toBeVisible();
        for (const box of boxes) expect(intersects(box, await boxOf(page, '.notebook__page .cover-board--front'))).toBe(false);
      } finally {
        await context.close();
      }
    });
  }

  // 029 FR-006a による仕様変更(028 FR-005 の自分のノートの部分の置き換え): 自分の0件のノートは今日のページで開き、4つのボタンがある
  test('has the four buttons in my own notebook with no diaries, opened on the today page (US4-3、FR-005、029 FR-006a)', async ({ browser }) => {
    const empty = await seedUser(uniqueHandle('je'), 'public');
    const { context, page } = await readerPage(browser, empty);
    try {
      await page.goto(`/users/${empty.handle}`);
      await expect(todayHeading(page)).toBeVisible();
      await expect(page.locator('.notebook__controls .notebook__arrow')).toHaveCount(4);
      await toFront(page).click();
      await expect(frontCover(page)).toBeVisible();
      await toBack(page).click();
      await expect(backCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  // 028 FR-005 の他人の部分は変えない: 他人の0件のノートにボタンはない
  test("has no buttons in another user's notebook with no diaries (US4-3、FR-005)", async ({ browser }) => {
    const empty = await seedUser(uniqueHandle('jf'), 'public');
    const viewer = await seedUser(uniqueHandle('jv'), 'private');
    await seedFollow(viewer, empty);
    const { context, page } = await readerPage(browser, viewer);
    try {
      await page.goto(`/users/${empty.handle}`);
      await expect(page.getByText('まだ絵日記がありません。')).toBeVisible();
      await expect(page.locator('.notebook__controls')).toHaveCount(0);
      await expect(toFront(page)).toHaveCount(0);
      await expect(toBack(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('keeps the cover when the page is reloaded or the same URL is opened again (US4-4、FR-016)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/users/${w.thirty.handle}`);
      await shows(page, jan(30));
      await toFront(page).click();
      await expect(frontCover(page)).toBeVisible();
      await expect(page).toHaveURL(/\?cover=front$/);
      await page.reload();
      await expect(frontCover(page)).toBeVisible();
      await toBack(page).click();
      await expect(backCover(page)).toBeVisible();
      await page.reload();
      await expect(backCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('works in a notebook opened from a cover in the feed and in one opened directly (FR-006)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/feed');
      await page.getByRole('link', { name: new RegExp(`^${w.ten.handle}さんのノート`) }).click();
      await shows(page, jan(10));
      await toFront(page).click();
      await expect(frontCover(page)).toBeVisible();
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await toBack(page).click();
      await expect(backCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

test.describe('privacy of the jump buttons', () => {
  test('leaves nothing in the device storage, sends no request to another origin and has no CSP violation (FR-019、FR-021、FR-022)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a);
    try {
      const outside: string[] = [];
      const logged: string[] = [];
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.origin !== ORIGIN && url.protocol.startsWith('http')) outside.push(request.url());
      });
      page.on('console', (message) => logged.push(message.text()));
      page.on('pageerror', (error) => logged.push(error.message));
      await page.addInitScript(() => {
        (window as unknown as { __csp: string[] }).__csp = [];
        document.addEventListener('securitypolicyviolation', (event) => {
          (window as unknown as { __csp: string[] }).__csp.push(event.violatedDirective);
        });
      });
      await page.goto(`/users/${w.thirty.handle}`);
      await shows(page, jan(30));
      await toFront(page).click();
      await expect(frontCover(page)).toBeVisible();
      await toBack(page).click();
      await expect(backCover(page)).toBeVisible();
      await settle(page);

      const stored = await page.evaluate(async () => {
        const dump: string[] = [];
        for (const storage of [localStorage, sessionStorage]) for (let i = 0; i < storage.length; i++) dump.push(`${storage.key(i) ?? ''}=${storage.getItem(storage.key(i) ?? '') ?? ''}`);
        for (const db of await indexedDB.databases()) dump.push(`idb:${db.name ?? ''}`);
        return dump.join('\n');
      });
      expect(stored).not.toMatch(/ぺーじ|2026-01|cover/);
      expect(stored).not.toContain(w.thirty.handle);
      expect(outside).toEqual([]);
      expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
      for (const line of logged) {
        expect(line).not.toContain(w.thirty.handle);
        expect(line).not.toMatch(/2026-01|2026年1月/);
      }
    } finally {
      await context.close();
    }
  });
});

// ---- 030: めくる紙がノートのページの領域全体の大きさで描かれる ----

/** 紙(日記・表紙・裏表紙)の外枠 */
const paperBox = (page: Page) => boxOf(page, '.notebook__page .diary-page, .notebook__page .cover-board, .notebook__today');

type LeafBox = { offsetLeft: number; offsetTop: number; offsetWidth: number; offsetHeight: number; frameWidth: number; frameHeight: number; blank: boolean };
/** めくりの枠の紙ごとの位置・大きさと、枠の clientWidth・clientHeight(回転の影響を受けない値) */
const leafBoxes = (page: Page) =>
  page.locator('.notebook__turn').evaluate((frame): LeafBox[] =>
    Array.from(frame.querySelectorAll<HTMLElement>('.notebook__leaf')).map((leaf) => ({
      offsetLeft: leaf.offsetLeft,
      offsetTop: leaf.offsetTop,
      offsetWidth: leaf.offsetWidth,
      offsetHeight: leaf.offsetHeight,
      frameWidth: frame.clientWidth,
      frameHeight: frame.clientHeight,
      blank: leaf.classList.contains('notebook__leaf--blank'),
    })),
  );

/** 上下左右の端の差がすべて 1px 以内 */
function near(actual: Box, expected: Box) {
  for (const edge of ['left', 'top', 'right', 'bottom'] as const) expect(Math.abs(actual[edge] - expected[edge])).toBeLessThanOrEqual(1);
}

/** 端の応答を止める。release() を呼ぶまで route.continue() しない */
async function holdRoute(page: Page, pattern: string) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pattern, async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

/** 白紙が枠いっぱい(offset 0、枠の clientWidth・clientHeight と同じ。D3) */
async function expectBlanksFillFrame(page: Page) {
  const blanks = (await leafBoxes(page)).filter((leaf) => leaf.blank);
  expect(blanks.length).toBeGreaterThan(0);
  for (const leaf of blanks) {
    expect(leaf.offsetLeft).toBe(0);
    expect(leaf.offsetTop).toBe(0);
    expect(Math.abs(leaf.offsetWidth - leaf.frameWidth)).toBeLessThanOrEqual(1);
    expect(Math.abs(leaf.offsetHeight - leaf.frameHeight)).toBeLessThanOrEqual(1);
  }
}

/**
 * 端の応答を止めて、押したボタンの紙めくりを確かめる。動きの途中の枠が、出ていく紙の外枠と near、
 * 応答が届いて行き先の紙が現れたあとは、その外枠と near で、行き先の紙が枠の中に収まる
 */
async function expectHeldRiffle(page: Page, button: Locator, held: string, arrival: Locator, arrivalSelector: string) {
  const before = await paperBox(page);
  const release = await holdRoute(page, held);
  await button.click();
  await expect(turnFrame(page)).toHaveCount(1);
  await freezeAt(page, 200);
  near(await boxOf(page, '.notebook__turn'), before);
  await expectBlanksFillFrame(page);
  release();
  await expect(arrival).toBeVisible();
  await freezeAt(page, 500);
  const paper = await boxOf(page, arrivalSelector);
  const frame = await boxOf(page, '.notebook__turn');
  near(frame, paper);
  expect(paper.left).toBeGreaterThanOrEqual(frame.left - 1);
  expect(paper.top).toBeGreaterThanOrEqual(frame.top - 1);
  expect(paper.right).toBeLessThanOrEqual(frame.right + 1);
  expect(paper.bottom).toBeLessThanOrEqual(frame.bottom + 1);
  await expectBlanksFillFrame(page);
}

test.describe('030: the riffle covers the whole page area', () => {
  const MOBILE = { viewport: { width: 360, height: 740 }, hasTouch: true } as const;

  test('360px, 30 diaries: the front riffle matches the outgoing paper, then the cover, when the response arrives mid-turn (D3、D5、D6、SC-001、SC-003)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, MOBILE);
    try {
      // 片付けのタイマー(1000ms)を止め、遅い環境でも測る前に枠が消えないようにする
      await page.clock.install();
      await page.goto(`/users/${w.thirty.handle}`);
      await shows(page, jan(30));
      const before = await paperBox(page);
      const release = await holdRoute(page, '**/notebook?start=oldest*');
      await toFront(page).click();
      await expect(turnFrame(page)).toHaveCount(1);
      await freezeAt(page, 200);
      near(await boxOf(page, '.notebook__turn'), before);
      await expectBlanksFillFrame(page);
      release();
      await expect(frontCover(page)).toBeVisible();
      await freezeAt(page, 500);
      const cover = await boxOf(page, '.notebook__page .cover-board--front');
      const frame = await boxOf(page, '.notebook__turn');
      near(frame, cover);
      // 表紙の外枠が枠の中に収まる(覆われずに見える部分がない)
      expect(cover.left).toBeGreaterThanOrEqual(frame.left - 1);
      expect(cover.top).toBeGreaterThanOrEqual(frame.top - 1);
      expect(cover.right).toBeLessThanOrEqual(frame.right + 1);
      expect(cover.bottom).toBeLessThanOrEqual(frame.bottom + 1);
      await expectBlanksFillFrame(page);
    } finally {
      await context.close();
    }
  });

  test('360px, 30 diaries: the frame stays on the outgoing paper while the response is held, inside the stage and clear of the controls (D4、D9)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, MOBILE);
    try {
      // 片付けのタイマー(1000ms)を止め、遅い環境でも測る前に枠が消えないようにする
      await page.clock.install();
      await page.goto(`/users/${w.thirty.handle}`);
      await shows(page, jan(30));
      const before = await paperBox(page);
      const release = await holdRoute(page, '**/notebook?start=oldest*');
      await toFront(page).click();
      await expect(turnFrame(page)).toHaveCount(1);
      for (const ms of [200, 500]) {
        await freezeAt(page, ms);
        const frame = await boxOf(page, '.notebook__turn');
        near(frame, before);
        await expectBlanksFillFrame(page);
        expect(frame.bottom).toBeLessThanOrEqual((await boxOf(page, '.notebook__stage')).bottom + 1);
        expect(intersects(frame, await boxOf(page, '.notebook__controls'))).toBe(false);
      }
      release();
      await settle(page);
      await expect(frontCover(page)).toBeVisible();
      await expect(page).toHaveURL(/\?cover=front$/);
    } finally {
      await context.close();
    }
  });

  test('my own notebook opened from the toolbar, 30 diaries, 360px: the front riffle covers the whole page (US1-1、US1-5、FR-001)', async ({ browser }) => {
    const mine = await seedUser(uniqueHandle('jm'), 'public');
    await seedTextDiaries(mine, range(1, 30), bodyOf);
    const { context, page } = await readerPage(browser, mine, MOBILE);
    try {
      // 片付けのタイマー(1000ms)を止め、遅い環境でも測る前に枠が消えないようにする
      await page.clock.install();
      await page.goto('/calendar');
      await page.getByRole('link', { name: '自分の日記' }).click();
      await expect(page).toHaveURL(`/users/${mine.handle}`);
      // 029: 自分のノートは今日のページで開く。今日のページ(出ていく紙)から「表紙へ」を押す
      await expect(todayHeading(page)).toBeVisible();
      await expectHeldRiffle(page, toFront(page), '**/notebook?start=oldest*', frontCover(page), '.notebook__page .cover-board--front');
    } finally {
      await context.close();
    }
  });

  test('10 diaries (no read happens), 360px: the front riffle frame matches the cover (US1-3、FR-004、SC-003)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, MOBILE);
    try {
      await page.goto(`/users/${w.ten.handle}`);
      await shows(page, jan(10));
      await toFront(page).click();
      await expect(turnFrame(page)).toHaveCount(1);
      for (const ms of [200, 500]) {
        await freezeAt(page, ms);
        near(await boxOf(page, '.notebook__turn'), await boxOf(page, '.notebook__page .cover-board--front'));
        await expectBlanksFillFrame(page);
      }
    } finally {
      await context.close();
    }
  });

  // US2: 裏表紙へ。修正の後に書き、修正前のコミット(dde971f)で (1)・(3) が失敗することを確かめた
  test('360px, 30 diaries: from the front cover the back riffle matches the cover, then the back cover (US2-1、D7)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, MOBILE);
    try {
      // 片付けのタイマー(1000ms)を止め、遅い環境でも測る前に枠が消えないようにする
      await page.clock.install();
      await page.goto(`/users/${w.thirty.handle}?cover=front`);
      await expect(frontCover(page)).toBeVisible();
      await expectHeldRiffle(page, toBack(page), '**/notebook?limit=10', backCover(page), '.notebook__page .cover-board--back');
    } finally {
      await context.close();
    }
  });

  test('360px, 10 diaries from 1/3: the back riffle frame matches the back cover, which has another height, with no paper under (US2-2、D3)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, MOBILE);
    try {
      await page.goto(`/users/${w.ten.handle}?date=${jan(3)}`);
      await shows(page, jan(3));
      await toBack(page).click();
      await expect(turnFrame(page)).toHaveCount(1);
      for (const ms of [200, 500]) {
        await freezeAt(page, ms);
        near(await boxOf(page, '.notebook__turn'), await boxOf(page, '.notebook__page .cover-board--back'));
        await expect(page.locator('.notebook__under')).toHaveCount(0);
        await expectBlanksFillFrame(page);
      }
    } finally {
      await context.close();
    }
  });

  test('360px, 30 diaries: from the back cover the front riffle matches the back cover, then the front cover (US2-3)', async ({ browser }) => {
    const w = await seedWorld();
    const { context, page } = await readerPage(browser, w.a, MOBILE);
    try {
      await page.goto(`/users/${w.thirty.handle}?cover=back`);
      await expect(backCover(page)).toBeVisible();
      await expectHeldRiffle(page, toFront(page), '**/notebook?start=oldest*', frontCover(page), '.notebook__page .cover-board--front');
    } finally {
      await context.close();
    }
  });

  for (const [label, viewport, deviceScaleFactor] of [
    ['768px', { width: 768, height: 900 }, 1],
    ['1280px', { width: 1280, height: 900 }, 1],
    ['200% zoom', { width: 640, height: 480 }, 2],
  ] as const) {
    test(`${label}: the front and back riffles match the page area and stay clear of the controls, with no horizontal scroll (US3-1、FR-003、SC-002、D9)`, async ({ browser }) => {
      const w = await seedWorld();
      const { context, page } = await readerPage(browser, w.a, { viewport, deviceScaleFactor });
      try {
        // 片付けのタイマー(1000ms)を止め、遅い環境でも測る前に枠が消えないようにする
        await page.clock.install();
        const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
        // 応答を止めて、枠が出ていく紙と一致し、応答が届くと行き先の紙に測り直されることを毎回同じ順で確かめる
        await page.goto(`/users/${w.thirty.handle}`);
        await shows(page, jan(30));
        await expectHeldRiffle(page, toFront(page), '**/notebook?start=oldest*', frontCover(page), '.notebook__page .cover-board--front');
        expect(intersects(await boxOf(page, '.notebook__turn'), await boxOf(page, '.notebook__controls'))).toBe(false);
        expect(await noOverflow()).toBe(true);
        await page.unroute('**/notebook?start=oldest*');
        await page.goto(`/users/${w.thirty.handle}?cover=front`);
        await expect(frontCover(page)).toBeVisible();
        await expectHeldRiffle(page, toBack(page), '**/notebook?limit=10', backCover(page), '.notebook__page .cover-board--back');
        expect(intersects(await boxOf(page, '.notebook__turn'), await boxOf(page, '.notebook__controls'))).toBe(false);
        expect(await noOverflow()).toBe(true);
      } finally {
        await context.close();
      }
    });
  }

  test('360px, scrolled down: the frame stays on the outgoing paper while the page shrinks to the placeholder (D1、D4、D9)', async ({ browser }) => {
    const w = await seedWorld();
    // 046 FR-013 による仕様変更(E10): 相手のページの上部の header.user-header(約 100px)をなくしたため、高さ 740px では文書が画面に収まり、
    // スクロールできなくなった。この確認は「文書の一番下までスクロールした状態」が前提なので、画面の高さを 600px にしてスクロールできる状態を保つ(確認の中身・期待値は変えない)
    const { context, page } = await readerPage(browser, w.a, { ...MOBILE, viewport: { width: 360, height: 600 } });
    try {
      await page.clock.install();
      await page.goto(`/users/${w.thirty.handle}`);
      await shows(page, jan(30));
      // 文書の一番下までスクロールする(仮のページに替わって文書が縮むと、ブラウザがスクロール位置を戻す)
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      const scrolled = await page.evaluate(() => window.scrollY);
      expect(scrolled).toBeGreaterThan(0);
      const before = await paperBox(page);
      const release = await holdRoute(page, '**/notebook?start=oldest*');
      // スクロールを動かさないよう、ボタンを画面の外のまま DOM から押す
      await toFront(page).evaluate((button: HTMLElement) => {
        button.click();
      });
      await expect(turnFrame(page)).toHaveCount(1);
      await expect(page.locator('.notebook__placeholder')).toBeVisible();
      await freezeAt(page, 200);
      // 文書が縮んで、スクロール位置が戻っている
      const now = await page.evaluate(() => window.scrollY);
      expect(now).toBeLessThan(scrolled);
      const frame = await boxOf(page, '.notebook__turn');
      const stage = await boxOf(page, '.notebook__stage');
      // 枠は、スクロールが戻ったあとも、出ていく紙の文書の位置にある
      expect(Math.abs(frame.top + now - (before.top + scrolled))).toBeLessThanOrEqual(1);
      expect(Math.abs(frame.left - before.left)).toBeLessThanOrEqual(1);
      expect(frame.bottom).toBeLessThanOrEqual(stage.bottom + 1);
      release();
      await expect(frontCover(page)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  // 1枚のめくりは修正の前後で変わらない回帰のテスト(修正前のコミットでも成功する)
  for (const [label, viewport] of [
    ['360px', { width: 360, height: 740 }],
    ['1280px', { width: 1280, height: 900 }],
  ] as const) {
    test(`${label}: single-sheet turns keep the frame on the destination paper (US3-2、US3-3、SC-004、D8)`, async ({ browser }) => {
      const w = await seedWorld();
      const { context, page } = await readerPage(browser, w.a, { viewport, hasTouch: viewport.width < 600 });
      try {
        const expectOnPaper = async (button: Locator) => {
          await button.click();
          await expect(turnFrame(page)).toHaveCount(1);
          await freezeAt(page, 200);
          near(await boxOf(page, '.notebook__turn'), await paperBox(page));
          await settle(page);
        };
        await page.goto(`/users/${w.ten.handle}`);
        await shows(page, jan(10));
        await expectOnPaper(prev(page));
        await expectOnPaper(next(page));
        await page.goto(`/users/${w.ten.handle}?date=${jan(1)}`);
        await shows(page, jan(1));
        await expectOnPaper(prev(page));
        await expect(frontCover(page)).toBeVisible();
        await expectOnPaper(next(page));
        await page.goto(`/users/${w.ten.handle}`);
        await shows(page, jan(10));
        await expectOnPaper(next(page));
        await expect(backCover(page)).toBeVisible();
      } finally {
        await context.close();
      }
    });
  }
});
