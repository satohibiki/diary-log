// 024-realistic-notebook-look: リングノートのページの見た目(contracts/ui.md の C1〜C17)
import type { Locator, Page } from '@playwright/test';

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
