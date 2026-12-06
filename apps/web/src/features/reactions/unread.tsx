import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { DiaryPage } from '@diary/shared';
import { api } from '../../lib/api-client.ts';

/** unknown: 確認前、unread: 新しい反応がある、none: ない、failed: 確認できなかった(印がないことで失敗を隠さない。憲章 VIII) */
export type UnreadState = 'unknown' | 'unread' | 'none' | 'failed';
type UnreadValue = { state: UnreadState; refresh: () => Promise<void> };

const UnreadContext = createContext<UnreadValue>({ state: 'none', refresh: () => Promise.resolve() });

export function useUnread(): UnreadValue {
  return use(UnreadContext);
}

/**
 * 共通メニューの「新しい反応」の印。`GET /me/reactions/unread?limit=1` で、未読のある日記が1件でもあるかだけを確かめる
 * (件数は求めない。FR-014a)。ログイン後の初回表示・画面の移動ごと・refresh() で確認する。結果は端末に保存しない
 */
export function UnreadProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UnreadState>('unknown');
  const { pathname } = useLocation();

  const refresh = useCallback(async () => {
    try {
      const page = await api<DiaryPage>('/me/reactions/unread?limit=1');
      setState(page.items.length > 0 ? 'unread' : 'none');
    } catch {
      setState('failed');
    }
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

/** 「新しい反応」のリンクに添える印。色だけに頼らず、記号と読み上げの文字で示す(件数は出さない) */
export function UnreadMark() {
  const { state } = useUnread();
  if (state === 'unread') {
    return (
      <>
        <span className="unread-dot" aria-hidden="true">
          ●
        </span>
        <span className="visually-hidden">(新しい反応があります)</span>
      </>
    );
  }
  if (state === 'failed') {
    return (
      <>
        <span className="unread-failed" aria-hidden="true">
          !
        </span>
        <span className="visually-hidden">(新しい反応を確認できませんでした)</span>
      </>
    );
  }
  return null;
}
