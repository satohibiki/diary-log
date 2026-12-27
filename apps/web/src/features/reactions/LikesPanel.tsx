import { useCallback, useEffect, useRef, useState } from 'react';
import type { LikeList } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useLatestAction } from '../../lib/use-action.ts';
import { Author } from './Author.tsx';
import { useMarkReactionsRead } from './use-mark-reactions-read.ts';

const LOAD_FAILED = new UserFacingError('反応を読み込めませんでした');
const MARK_FAILED = new UserFacingError('新しい反応の印を更新できませんでした');

/**
 * 「いいね」のページの中身(042。011 の ReactionsPanel の「いいね」の部分を移した)。いいねした人の一覧だけを出し、件数・「いいね」の操作は列(CardReactions)が持つ。
 * 読み込みに失敗したときは「まだありません」と示さず、エラーと再読み込みを出す(FR-015)。日時・未読は表示しない。端末には何も保存しない。
 * liked・likeCount は列が見せている日記の状態で、変わったとき(「いいね」の成功)に一覧を読み直す。
 * 最初の読み込み・再読み込み・読み直しは 1 つの規則に従い、追い越された応答は反映しない(049)。
 * 本人の日記では、読み込んだ「いいね」の ID だけを既読にする(FR-018。他の反応は既読にしない)
 */
export function LikesPanel({ handle, date, isOwner, liked, likeCount }: { handle: string; date: string; isOwner: boolean; liked: boolean; likeCount: number }) {
  const [likes, setLikes] = useState<LikeList | null>(null);
  const [failed, setFailed] = useState(false);
  const { report, error: markError } = useMarkReactionsRead(date, isOwner);
  const fetchLikes = useCallback(() => api<LikeList>(`/users/${handle}/diaries/${date}/likes`), [handle, date]);

  // 049: 最初の読み込み・「再読み込み」・操作の後の読み直しは、1 つの規則(最後に始めた読み込みだけを反映する)に通す。
  // 読み込みの失敗は、古い内容を残さず、エラーと再読み込みの表示に切り替える(追い越された読み込みは、成功も失敗も反映しない)
  const load = useLatestAction(
    async (): Promise<{ ok: true; list: LikeList } | { ok: false }> => {
      try {
        return { ok: true, list: await fetchLikes() };
      } catch {
        return { ok: false };
      }
    },
    (result) => {
      if (result.ok) {
        setLikes(result.list);
        setFailed(false);
      } else {
        setLikes(null);
        setFailed(true);
      }
    },
  );
  const { run: reload } = load;
  useEffect(() => {
    void reload();
  }, [reload, fetchLikes]);

  // 列の「いいね」の状態が変わったら(最初の表示を除く)、一覧を読み直す
  const shownRef = useRef({ liked, likeCount });
  useEffect(() => {
    if (shownRef.current.liked === liked && shownRef.current.likeCount === likeCount) return;
    shownRef.current = { liked, likeCount };
    void reload();
  }, [liked, likeCount, reload]);

  useEffect(() => {
    if (likes !== null) report(likes.items.map((like) => like.id));
  }, [likes, report]);

  if (failed) {
    return (
      <section className="reactions" aria-label="いいね">
        <ErrorMessage error={LOAD_FAILED} />
        <p>
          <button type="button" disabled={load.pending} onClick={() => void reload()}>
            再読み込み
          </button>
        </p>
      </section>
    );
  }
  if (likes === null) {
    return (
      <section className="reactions" aria-label="いいね">
        <p>読み込んでいます</p>
      </section>
    );
  }
  return (
    <section className="reactions" aria-label="いいね">
      {likes.items.length === 0 ? (
        <p>まだ「いいね」はありません</p>
      ) : (
        <ul className="reaction-list" aria-label="いいねした人">
          {likes.items.map((like) => (
            <li key={like.id}>
              <Author author={like.author} />
            </li>
          ))}
        </ul>
      )}
      {markError !== null && <ErrorMessage error={MARK_FAILED} />}
    </section>
  );
}
