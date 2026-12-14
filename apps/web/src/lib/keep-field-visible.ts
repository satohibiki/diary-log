// 026: 本文の 1 行の入力欄にフォーカスしたとき、ツールバーの裏に隠れていれば、ツールバーの上まで見える位置へ動かす。
// WebKit(Linux)は 1 行の入力欄では、要素の箱ではなく入力位置の矩形を画面に入れるため、入力欄の下側の余白と枠の分だけ、
// 下端がツールバーの裏に残る。隠れていないとき・ほかの要素・ツールバーが隠れているときは何もしない

/** 隠れているとみなす誤差(px) */
const TOLERANCE = 0.5;
/** 文字を入力する `input` の種類(種類の指定がないものを含む) */
const TEXT_TYPES = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'password', 'number']);

const isSingleLineField = (target: Element): target is HTMLInputElement =>
  target instanceof HTMLInputElement && TEXT_TYPES.has((target.getAttribute('type') ?? '').toLowerCase());

/**
 * フォーカスした要素が、本文の 1 行の入力欄で、ツールバーの裏に隠れているときだけ、`scrollIntoView` で動かす。
 * 動かしたかどうかを返す
 */
export function revealFieldAboveToolbar(target: EventTarget | null): boolean {
  if (!(target instanceof Element) || !isSingleLineField(target) || !target.closest('main')) return false;
  const toolbar = document.querySelector('nav[aria-label="ツールバー"]');
  if (!toolbar || getComputedStyle(toolbar).visibility === 'hidden') return false;
  if (target.getBoundingClientRect().bottom <= toolbar.getBoundingClientRect().top + TOLERANCE) return false;
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}
