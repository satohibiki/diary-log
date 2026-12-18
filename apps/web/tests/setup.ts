import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom は styles.css を読み込まないため、文章欄の高さの計算に使う行の高さだけを与える
const style = document.createElement('style');
style.textContent = '.ruled-text { line-height: 32px; }';
document.head.appendChild(style);

// jsdom は <dialog> のモーダル表示を実装していないため、開閉と close イベントだけを補う(006 の共有ダイアログ)
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
  if (!this.hasAttribute('open')) return;
  this.removeAttribute('open');
  this.dispatchEvent(new Event('close'));
};

afterEach(() => {
  cleanup();
});

// jsdom は Pointer Capture を実装していないため、呼び出しだけを受け付ける(035: 表紙の編集のドラッグ。実際の動きは E2E で確かめる)
const captured = new WeakMap<Element, Set<number>>();
Element.prototype.setPointerCapture = function (this: Element, id: number) {
  captured.set(this, (captured.get(this) ?? new Set()).add(id));
};
Element.prototype.releasePointerCapture = function (this: Element, id: number) {
  captured.get(this)?.delete(id);
};
Element.prototype.hasPointerCapture = function (this: Element, id: number) {
  return captured.get(this)?.has(id) ?? false;
};
