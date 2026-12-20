// 023: ノートの入力の判定(キーボード・スワイプ)。副作用のない関数にして、単体で確かめる(research.md §9)
import type { Direction } from './notebook-state.ts';

/** スワイプとみなす横の移動の大きさ(px) */
export const SWIPE_MIN_DISTANCE = 50;
/** めくるボタンに付ける印。キーボードの判定が、ボタンにフォーカスがあるときだけ反応するために使う */
export const FLIP_BUTTON_ATTRIBUTE = 'data-notebook-flip';

/**
 * ←/→ のキーを、めくる向きに変える。めくらないときは null。
 * 修飾キー付き・変換中・すでに処理済みのキーと、フォーカスが body・ノートの領域・ノートのめくるボタン以外にあるときは無視する
 * (いいねのボタン・リンク・入力欄では、通常の動きを妨げない)
 */
export function flipForKey(event: KeyboardEvent, region: HTMLElement | null): Direction | null {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || event.defaultPrevented) return null;
  const direction = event.key === 'ArrowLeft' ? 'prev' : event.key === 'ArrowRight' ? 'next' : null;
  if (!direction) return null;
  const target = event.target;
  if (!(target instanceof Element)) return null;
  const allowed = target === document.body || target === region || target.hasAttribute(FLIP_BUTTON_ATTRIBUTE);
  return allowed ? direction : null;
}

/** 指の移動量(dx: 右が正、dy)から、めくる向きを決める。右へのスワイプが前のページ。縦のスクロールはめくらない */
export function classifySwipe(dx: number, dy: number): Direction | null {
  if (Math.abs(dx) < SWIPE_MIN_DISTANCE || Math.abs(dx) <= Math.abs(dy) * 2) return null;
  return dx > 0 ? 'prev' : 'next';
}

/** 029: 今日のページの印。この中の操作できる要素の上で始まったタッチは、スワイプにしない */
export const TODAY_PAGE_ATTRIBUTE = 'data-notebook-today';

/**
 * 029: タッチの押し始めが、今日のページの中の操作できる要素(入力欄・タブ・ボタン・ラベル・リンク)の上か。
 * そうなら、文字の選択・入力欄の中の操作のつもりの動きで、ページをめくらない(FR-013)。紙の余白と日記のページは対象外
 */
export function startsOnTodayControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const control = target.closest('input, textarea, select, button, label, a, [role="tab"]');
  return control !== null && control.closest(`[${TODAY_PAGE_ATTRIBUTE}]`) !== null;
}

/**
 * 039: タッチの押し始めが、ダイアログ(共有のダイアログなど)の中か。そうなら、ダイアログの中の操作・文字の選択のつもりの動きで、
 * ページをめくらない(research.md §10)
 */
export function startsInDialog(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('dialog') !== null;
}
