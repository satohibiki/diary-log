// 035: 編集の板のドラッグ(マウス・1本指)と2本指のピンチ。Pointer Events だけを使い、板の getBoundingClientRect() で割合に変える。
// 板が pointer capture を持つため、指が板の外へ出ても動きは続き、中心は端で止まる(clampCenter は reducer 側)
import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { CoverDecoration } from '@diary/shared';
import { DECORATION_INDEX_ATTRIBUTE } from '../notebook/Covers.tsx';

type Point = { x: number; y: number };

export type CoverGestureHandlers = {
  /** 板の中の、飾りの現在の値 */
  itemAt: (index: number) => CoverDecoration | undefined;
  select: (index: number) => void;
  moveTo: (x: number, y: number) => void;
  resizeTo: (size: number) => void;
  /** ドラッグ・ピンチが始まった(この間は下書きを書かない) */
  begin: () => void;
  /** ドラッグ・ピンチが終わった(pointerup・pointercancel)。下書きの保持に使う */
  end: () => void;
};

type Active = {
  index: number;
  /** ドラッグの開始時の、ポインタと飾りの中心の差(割合)。飾りがポインタの位置へ跳ばないようにする */
  offset: Point;
  /** ピンチの開始時の、2点の距離と飾りの大きさ */
  pinch: { distance: number; size: number } | null;
};

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function useCoverGestures(handlers: CoverGestureHandlers) {
  const pointers = useRef(new Map<number, Point>());
  const active = useRef<Active | null>(null);
  const latest = useRef(handlers);
  latest.current = handlers;

  const fraction = (board: HTMLElement, e: { clientX: number; clientY: number }): Point => {
    const rect = board.getBoundingClientRect();
    return { x: rect.width === 0 ? 0 : (e.clientX - rect.left) / rect.width, y: rect.height === 0 ? 0 : (e.clientY - rect.top) / rect.height };
  };

  const finish = (e: ReactPointerEvent<HTMLElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (pointers.current.size === 0) {
      active.current = null;
      latest.current.end();
    } else if (active.current) {
      // 2本から1本に戻ったら、残った指でそのままドラッグを続ける
      const point = [...pointers.current.values()][0] as Point;
      const item = latest.current.itemAt(active.current.index);
      const frac = fraction(e.currentTarget, { clientX: point.x, clientY: point.y });
      active.current = { ...active.current, pinch: null, offset: { x: frac.x - (item?.x ?? 0), y: frac.y - (item?.y ?? 0) } };
    }
  };

  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const board = e.currentTarget;
      const target = e.target instanceof Element ? e.target.closest(`[${DECORATION_INDEX_ATTRIBUTE}]`) : null;
      if (pointers.current.size === 0) {
        if (!target) return;
        const index = Number(target.getAttribute(DECORATION_INDEX_ATTRIBUTE));
        const item = latest.current.itemAt(index);
        if (!item) return;
        board.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        latest.current.select(index);
        latest.current.begin();
        const frac = fraction(board, e);
        active.current = { index, offset: { x: frac.x - item.x, y: frac.y - item.y }, pinch: null };
        return;
      }
      // 2本目の指: ピンチを始める(選んでいる飾りの大きさを変える)
      const current = active.current;
      if (!current || pointers.current.size >= 2) return;
      const item = latest.current.itemAt(current.index);
      if (!item) return;
      board.setPointerCapture(e.pointerId);
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...pointers.current.values()] as [Point, Point];
      current.pinch = { distance: distance(a, b), size: item.size };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const current = active.current;
      if (!current || !pointers.current.has(e.pointerId)) return;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (current.pinch) {
        const [a, b] = [...pointers.current.values()] as [Point, Point];
        const d = distance(a, b);
        if (current.pinch.distance > 0) latest.current.resizeTo(current.pinch.size * (d / current.pinch.distance));
        return;
      }
      const frac = fraction(e.currentTarget, e);
      latest.current.moveTo(frac.x - current.offset.x, frac.y - current.offset.y);
    },
    onPointerUp: finish,
    onPointerCancel: finish,
  };
}
