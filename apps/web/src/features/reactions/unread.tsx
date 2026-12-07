import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { UnreadCount } from '@diary/shared';
import { api } from '../../lib/api-client.ts';

/** unknown: 初回の確認前、count: 確認できた件数、failed: 確認できなかった(件数 0 や前回の件数で失敗を隠さない。憲章 VIII) */
export type UnreadState = { kind: 'unknown' } | { kind: 'count'; count: number } | { kind: 'failed' };
type UnreadValue = { state: UnreadState; refresh: () => Promise<void> };

const UnreadContext = createContext<UnreadValue>({ state: { kind: 'unknown' }, refresh: () => Promise.resolve() });

export function useUnread(): UnreadValue {
  return use(UnreadContext);
}

/**
 * ツールバーの「新しい反応」の件数。ログイン後の初回表示・画面の移動ごと・refresh() で確認する(014 FR-010a)。
 * 最後に出した要求より古い応答は捨てる。結果はメモリだけに置き、端末に保存しない(FR-012)
 */
export function UnreadProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UnreadState>({ kind: 'unknown' });
  const latestRef = useRef(0);
  const { pathname } = useLocation();

  const refresh = useCallback(async () => {
    const request = ++latestRef.current;
    let next: UnreadState;
    try {
      const { count } = await api<UnreadCount>('/me/reactions/unread-count');
      next = { kind: 'count', count };
    } catch {
      next = { kind: 'failed' };
    }
    if (request === latestRef.current) setState(next);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, pathname]);

  const value = useMemo(() => ({ state, refresh }), [state, refresh]);
  return <UnreadContext value={value}>{children}</UnreadContext>;
}

/** 件数の見た目と読み上げの文字。0 は何も出さない。「99+」の規則はここだけに置く(014 FR-010) */
export function unreadBadge(count: number): { visible: string; spoken: string } | null {
  if (count === 0) return null;
  if (count >= 100) return { visible: '99+', spoken: '99件以上' };
  return { visible: String(count), spoken: `${String(count)}件` };
}

const FAILED = { visible: '!', spoken: '件数を確認できませんでした' };

/** 「新しい反応」のラベルの後ろに置く件数。見た目はベルの右上で、読み上げは別の文字にする */
export function UnreadBadge() {
  const { state } = useUnread();
  const badge = state.kind === 'count' ? unreadBadge(state.count) : state.kind === 'failed' ? FAILED : null;
  if (!badge) return null;
  return (
    <>
      <span className="unread-badge" aria-hidden="true">
        {badge.visible}
      </span>
      {/* 空白は span の外に置く(中に置くと、読み上げの名前を組み立てるときに落とされる) */}{' '}
      <span className="visually-hidden">{badge.spoken}</span>
    </>
  );
}
