import { useCallback, useRef } from 'react';
import { api } from '../../lib/api-client.ts';
import { useAction } from '../../lib/use-action.ts';
import { useUnread } from './unread.tsx';

/** サーバーが既読化の 1 回で受け付ける ID の数(apps/server の READ_IDS_MAX と同じ) */
const READ_IDS_MAX = 1000;

/**
 * 表示した反応だけを既読にする(011 の監査 M1。042 research.md §6)。
 * 「いいね」のページ・コメントのページが、それぞれ表示した反応の ID を report に渡す。
 * enabled(本人の日記のとき)が偽なら何も送らない。同じ ID を二重に送らず、送れなかった ID は次の report で送り直す。
 * 送った後に、共通メニューの未読の印を確認し直す。失敗は error で返し、表示は呼び出し側が決める
 */
export function useMarkReactionsRead(date: string, enabled: boolean) {
  const { refresh } = useUnread();
  /** すでに既読にするよう送った反応の ID(日付が変わったら捨てる) */
  const reportedRef = useRef<{ date: string; ids: Set<string> }>({ date, ids: new Set() });
  const mark = useAction(
    useCallback(
      async (ids: string[]) => {
        const reported = reportedRef.current.ids;
        // サーバーが1回に受け付ける数ごとに分けて送る。反応が多くても、未読の印が消えなくなることがない
        for (let start = 0; start < ids.length; start += READ_IDS_MAX) {
          try {
            await api(`/me/diaries/${date}/reactions/read`, { method: 'POST', json: { ids: ids.slice(start, start + READ_IDS_MAX) } });
          } catch (error) {
            // 送れなかった ID は送り直せるようにしておく
            for (const id of ids.slice(start)) reported.delete(id);
            throw error;
          }
        }
        await refresh();
      },
      [date, refresh],
    ),
  );
  const { run } = mark;
  const report = useCallback(
    (ids: string[]) => {
      if (!enabled) return;
      if (reportedRef.current.date !== date) reportedRef.current = { date, ids: new Set() };
      const reported = reportedRef.current.ids;
      const fresh = ids.filter((id) => !reported.has(id));
      if (fresh.length === 0) return;
      for (const id of fresh) reported.add(id);
      void run(fresh);
    },
    [enabled, date, run],
  );
  return { report, error: mark.error };
}
