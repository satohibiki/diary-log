import { useEffect, useRef, type FocusEvent, type MouseEvent } from 'react';

const DISMISSED = 'data-name-dismissed';

/** イベントの対象から、最も近い `.icon-link` を求める */
const iconLinkOf = (target: EventTarget | null) => (target instanceof Element ? target.closest('.icon-link') : null);

/**
 * アイコンの名前の吹き出しを Esc で消せるようにする(WCAG 1.4.13。014 research.md §8、032 research.md §3.1)。
 * マウスを重ねただけのときはフォーカスが `.icon-link` にないため、キー入力は画面全体で受ける。
 * 返すハンドラーは、1つの要素にも、`.icon-link` を含む入れ物にも付けられる(イベントの委譲)
 */
export function useDismissibleNames() {
  const hoveredRef = useRef<Element | null>(null);

  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      for (const element of [hoveredRef.current, document.activeElement]) {
        if (element?.classList.contains('icon-link')) element.setAttribute(DISMISSED, '');
      }
    };
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('keydown', dismiss);
    };
  }, []);

  return {
    onMouseOver: (event: MouseEvent) => {
      hoveredRef.current = iconLinkOf(event.target);
    },
    onMouseOut: (event: MouseEvent) => {
      const link = iconLinkOf(event.target);
      // 同じアイコンの中の移動(中の要素から要素へ)では消さない
      if (!link || (event.relatedTarget instanceof Node && link.contains(event.relatedTarget))) return;
      if (hoveredRef.current === link) hoveredRef.current = null;
      link.removeAttribute(DISMISSED);
    },
    onBlur: (event: FocusEvent) => {
      iconLinkOf(event.target)?.removeAttribute(DISMISSED);
    },
  };
}
