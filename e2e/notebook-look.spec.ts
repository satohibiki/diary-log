// 024-realistic-notebook-look: リングノートのページの見た目(contracts/ui.md の C1〜C17)
import { expect, test, type Locator, type Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedUser, signInAs } from './helpers/seed-session.ts';

/**
 * 文章欄 `.ruled-text` の clientWidth の基準値(px)。契約 C13、research.md §6。
 * 測った日: 2026-12-13。CSS の変更前(main の 6d00066 の時点)の `/diaries/new` で、
 * 幅 360px と幅 1280px(高さ 900px)に setViewportSize して `clientWidth` を読んだ。
 * 測ったブラウザ(Playwright のプロジェクト): chromium・firefox・webkit のすべてで同じ値だった
 * (Auditor の L4)。以降の比較はどのプロジェクトでもこの値を使う。
 */
export const BASELINE_BODY_WIDTH = { 360: 268, 1280: 516 } as const;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** ページ(`article.diary-page`)の外枠と、`::before`(リングの領域)の矩形、文章欄の矩形 */
export interface PageGeometry {
  page: Rect;
  ring: Rect;
  body: Rect;
  ringBackgroundImage: string;
  ringBackgroundRepeat: string;
  ringBackgroundSize: string;
  ringPointerEvents: string;
  ringContent: string;
}

/**
 * `::before` の矩形を、`getComputedStyle(page, '::before')` の left・width・top・bottom と
 * ページの `getBoundingClientRect()` から計算する(疑似要素は getBoundingClientRect を持たない)。
 * `position: absolute` の基準は縁の内側(padding box)なので、ページの縁(border)の太さを足す。
 */
export async function pageGeometry(article: Locator): Promise<PageGeometry> {
  return article.evaluate((el) => {
    const toRect = (r: DOMRect) => ({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    });
    const page = el.getBoundingClientRect();
    const own = getComputedStyle(el);
    const before = getComputedStyle(el, '::before');
    const borderLeft = parseFloat(own.borderLeftWidth);
    const borderTop = parseFloat(own.borderTopWidth);
    const left = page.left + borderLeft + parseFloat(before.left);
    const top = page.top + borderTop + parseFloat(before.top);
    const width = parseFloat(before.width);
    const bottom = page.bottom - parseFloat(own.borderBottomWidth) - parseFloat(before.bottom);
    const body = el.querySelector('.ruled-text')?.getBoundingClientRect();
    return {
      page: toRect(page),
      ring: { left, top, right: left + width, bottom, width, height: bottom - top },
      body: body ? toRect(body) : toRect(new DOMRect()),
      ringBackgroundImage: before.backgroundImage,
      ringBackgroundRepeat: before.backgroundRepeat,
      ringBackgroundSize: before.backgroundSize,
      ringPointerEvents: before.pointerEvents,
      ringContent: before.content,
    };
  });
}

/** 画面の幅からはみ出している要素を返す。`diary-page.spec.ts` の同名の関数と同じ方法 */
export async function overflowingElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const pageOverflow = document.documentElement.scrollWidth - width;
    const found = [...document.querySelectorAll('body *')]
      .filter((el) => el.getBoundingClientRect().right > width + 0.5 && !el.closest('.diary-page__picture'))
      .map((el) => `${el.tagName.toLowerCase()}.${el.className} right=${el.getBoundingClientRect().right.toFixed(1)}`);
    return pageOverflow > 0 ? [`page overflow=${String(pageOverflow)}px`, ...found] : found;
  });
}

/** 親の内容の左端と右端(padding を除く) */
export async function parentContentBox(article: Locator): Promise<{ left: number; right: number }> {
  return article.evaluate((el) => {
    const parent = el.parentElement as HTMLElement;
    const rect = parent.getBoundingClientRect();
    const style = getComputedStyle(parent);
    return {
      left: rect.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
      right: rect.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight),
    };
  });
}

/** 紙の中の内容(見出しと `.diary-page__sheet`)の左端のうち、いちばん左のもの */
export async function contentLeft(article: Locator): Promise<number> {
  return article.evaluate((el) => {
    const targets = [...el.querySelectorAll('.diary-page__heading, .diary-page__sheet')];
    return Math.min(...targets.map((t) => t.getBoundingClientRect().left));
  });
}

/** 計算済みの box-shadow のうち、右へも下へも正のずれを持つ影の数 */
export function countOffsetShadows(boxShadow: string): number {
  return boxShadow
    .split(/,(?![^(]*\))/)
    .map((layer) => [...layer.matchAll(/(-?[\d.]+)px/g)].map((m) => parseFloat(m[1] ?? '0')))
    .filter(([x = 0, y = 0]) => x > 0 && y > 0).length;
}

/** 記入画面で文章の長さを変えて、ページの矩形などを返す */
async function openEditor(page: Page): Promise<Locator> {
  await page.goto('/diaries/new');
  const article = page.locator('article.diary-page');
  await expect(article).toBeVisible();
  return article;
}

let signedIn: Awaited<ReturnType<typeof seedUser>>;
test.beforeEach(async ({ context }) => {
  signedIn = await seedUser(uniqueHandle('nl'));
  await signInAs(context, signedIn);
});

test.describe('US1: the editor looks like a ring notebook page (1280px, light)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: 'light' });
  });

  test('(C2) has small rounded corners and a 1px edge', async ({ page }) => {
    const article = await openEditor(page);
    await expect(article).toHaveCSS('border-top-left-radius', '8px');
    await expect(article).toHaveCSS('border-top-width', '1px');
  });

  test('(C3)(C4)(C10)(C11) draws the rings from a same-origin svg, non-repeating in x, decoratively', async ({ page, baseURL }) => {
    const article = await openEditor(page);
    const g = await pageGeometry(article);
    expect(g.ringBackgroundImage).toMatch(new RegExp(`^url\\("${String(baseURL).replaceAll('.', '\\.')}/[^"]+\\.svg"\\)$`));
    expect(g.ringBackgroundImage).not.toContain('data:');
    expect(g.ringBackgroundRepeat).toMatch(/^no-repeat\s+space$/);
    expect(g.ringPointerEvents).toBe('none');
    expect(g.ringContent).toMatch(/^(""|'')$/);
  });

  test('(C5)(C6) spans the full page height at a constant ring size, for an empty and a 400-character body', async ({ page }) => {
    const article = await openEditor(page);
    const short = await pageGeometry(article);
    expect(Math.abs(short.ring.height - short.page.height)).toBeLessThanOrEqual(1);
    await page.getByLabel('文章').fill('あ'.repeat(400));
    await expect(page.getByText('残り 0 文字')).toBeVisible();
    const long = await pageGeometry(article);
    expect(long.page.height).toBeGreaterThan(short.page.height);
    expect(Math.abs(long.ring.height - long.page.height)).toBeLessThanOrEqual(1);
    // 間隔 2rem、タイルの幅 = 間隔 × 1.4(既定の文字の大きさ 16px)
    // 表記の丸め(WebKit は 44.799999px)に左右されないよう、数値にして比べる
    const sizeOf = (size: string) => size.split(' ').map((v) => parseFloat(v));
    expect(sizeOf(short.ringBackgroundSize)[0]).toBeCloseTo(44.8, 1);
    expect(sizeOf(short.ringBackgroundSize)[1]).toBeCloseTo(32, 1);
    expect(sizeOf(long.ringBackgroundSize)).toEqual(sizeOf(short.ringBackgroundSize));
  });

  test('(C7)(C8) keeps the ring clear of the contents and inside the parent', async ({ page }) => {
    const article = await openEditor(page);
    const g = await pageGeometry(article);
    expect(g.ring.right).toBeLessThanOrEqual(await contentLeft(article));
    const parent = await parentContentBox(article);
    expect(g.ring.left).toBeGreaterThanOrEqual(parent.left - 0.5);
    // 重なった紙の分(--stack-depth = 0.375rem = 6px)が親の内側に収まる
    expect(g.page.right + 6).toBeLessThanOrEqual(parent.right + 0.5);
  });

  test('(C9) stacks two sheets and a shadow toward the lower right', async ({ page }) => {
    const article = await openEditor(page);
    const shadow = await article.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(countOffsetShadows(shadow)).toBeGreaterThanOrEqual(3);
  });

  test('(C13) keeps the body field as wide as before at 1280px', async ({ page }) => {
    const article = await openEditor(page);
    const g = await pageGeometry(article);
    expect(Math.abs(g.body.width - BASELINE_BODY_WIDTH[1280])).toBeLessThanOrEqual(1);
  });

  test('(US1-2)(US1-4) still writes and saves, with the focus order unchanged and never on the decoration', async ({ page }) => {
    const article = await openEditor(page);
    const targets = {
      picture: page.getByLabel('絵(画像)'),
      weather: page.getByLabel('晴れ'),
      body: page.getByLabel('文章'),
    };
    const seen: string[] = [];
    // macOS の WebKit は Safari の既定どおり、Option+Tab でボタンや選択欄へ移動する(helpers/keyboard.ts と同じ)
    const tab = page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press(tab);
      for (const [name, locator] of Object.entries(targets)) {
        if (await locator.evaluate((el) => el === document.activeElement)) if (!seen.includes(name)) seen.push(name);
      }
      // フォーカスは、疑似要素(装飾)ではなく必ず要素の上にあり、装飾の領域を持つ要素は article だけで、それ自体は tabindex を持たない
      expect(await article.evaluate((el) => el === document.activeElement)).toBe(false);
    }
    expect(seen).toEqual(['picture', 'weather', 'body']);
    await targets.picture.setInputFiles('e2e/fixtures/photo-with-gps.jpg');
    await targets.weather.check();
    await targets.body.fill('りんぐのーとに かく');
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(/\/users\/[^/]+\/diaries\/\d{4}-\d{2}-\d{2}$/);
    await expect(page.getByLabel('文章')).toHaveText('りんぐのーとに かく');
  });
});
