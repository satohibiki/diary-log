import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommentPage, LikeList } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';
import { Author } from './Author.tsx';
import { CommentSection } from './CommentSection.tsx';
import { LikeButton } from './LikeButton.tsx';
import { useUnread } from './unread.tsx';

const LOAD_FAILED = new UserFacingError('反応を読み込めませんでした');
const MARK_FAILED = new UserFacingError('新しい反応の印を更新できませんでした');

/** 「いいね」の一覧と、ボタンに表示する件数。件数は読み込みでは一覧の数、操作の成功の直後は応答の値(020 research.md §4) */
type Likes = LikeList & { likeCount: number };

/** サーバーが既読化の 1 回で受け付ける ID の数(apps/server の READ_IDS_MAX と同じ) */
const READ_IDS_MAX = 1000;

/**
 * 閲覧画面の「いいね」・コメントの欄。日記の読み込みに成功したときだけ描画する(読み込めない日記には出さない。FR-006)。
 * どちらかの読み込みに失敗したときは「まだありません」と示さず、エラーと再読み込みを出す(US5-3)。
 * 件数は「いいね」ボタンにだけ表示し(020 FR-016)、日時・未読は表示しない(FR-014d、FR-017)。端末には何も保存しない
 */
export function ReactionsPanel({ handle, date, isOwner }: { handle: string; date: string; isOwner: boolean }) {
  const [likes, setLikes] = useState<Likes | null>(null);
  const [comments, setComments] = useState<CommentPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [shownComments, setShownComments] = useState<string[] | null>(null);
  const { refresh: refreshUnread } = useUnread();
  /** すでに既読にするよう送った反応の ID(同じ画面で二重に送らない) */
  const reportedRef = useRef(new Set<string>());

  const fetchLikes = useCallback(async (): Promise<Likes> => {
    const list = await api<LikeList>(`/users/${handle}/diaries/${date}/likes`);
    return { ...list, likeCount: list.items.length };
  }, [handle, date]);
  const fetchComments = useCallback(() => api<CommentPage>(`/users/${handle}/diaries/${date}/comments`), [handle, date]);

  /** 読み込みの失敗は、古い内容を残さず、エラーと再読み込みの表示に切り替える */
  const guarded = useCallback(async (work: () => Promise<void>) => {
    try {
      await work();
      setFailed(false);
    } catch {
      setLikes(null);
      setComments(null);
      setFailed(true);
    }
  }, []);

  const loadAll = useAction(
    useCallback(
      () =>
        guarded(async () => {
          const [nextLikes, nextComments] = await Promise.all([fetchLikes(), fetchComments()]);
          setLikes(nextLikes);
          setComments(nextComments);
        }),
      [guarded, fetchLikes, fetchComments],
    ),
  );
  const { run: runLoadAll } = loadAll;
  useEffect(() => {
    void runLoadAll();
  }, [runLoadAll]);

  /** 操作の後の「いいね」の読み直しの通し番号。続けて操作したとき、追い越された読み直しの結果は(失敗も)反映しない */
  const latestLikesReloadRef = useRef(0);
  const reloadLikes = useCallback(async () => {
    const request = ++latestLikesReloadRef.current;
    const reading = fetchLikes();
    await Promise.allSettled([reading]);
    if (request !== latestLikesReloadRef.current) return;
    await guarded(async () => {
      setLikes(await reading);
    });
  }, [guarded, fetchLikes]);
  const reloadComments = useCallback(
    () =>
      guarded(async () => {
        setComments(await fetchComments());
      }),
    [guarded, fetchComments],
  );

  // 本人の画面では、表示した反応(「いいね」と、読み込んだコメント)だけを既読にする。表示していない反応は既読にしない
  const markRead = useAction(
    useCallback(
      async (ids: string[]) => {
        // サーバーが1回に受け付ける数(READ_IDS_MAX)ごとに分けて送る。「いいね」が多くても、未読の印が消えなくなることがない
        for (let start = 0; start < ids.length; start += READ_IDS_MAX) {
          const chunk = ids.slice(start, start + READ_IDS_MAX);
          try {
            await api(`/me/diaries/${date}/reactions/read`, { method: 'POST', json: { ids: chunk } });
          } catch (error) {
            // 送れなかった ID は送り直せるようにしておく
            for (const id of ids.slice(start)) reportedRef.current.delete(id);
            throw error;
          }
        }
        await refreshUnread();
      },
      [date, refreshUnread],
    ),
  );
  const { run: runMarkRead } = markRead;
  useEffect(() => {
    if (!isOwner || likes === null || shownComments === null) return;
    const fresh = [...likes.items.map((like) => like.id), ...shownComments].filter((id) => !reportedRef.current.has(id));
    if (fresh.length === 0) return;
    for (const id of fresh) reportedRef.current.add(id);
    void runMarkRead(fresh);
  }, [isOwner, likes, shownComments, runMarkRead]);

  if (failed) {
    return (
      <section className="reactions" aria-label="反応">
        <ErrorMessage error={LOAD_FAILED} />
        <p>
          <button type="button" disabled={loadAll.pending} onClick={() => void runLoadAll()}>
            再読み込み
          </button>
        </p>
      </section>
    );
  }
  if (likes === null || comments === null) {
    return (
      <section className="reactions" aria-label="反応">
        <p>読み込んでいます</p>
      </section>
    );
  }

  return (
    <section className="reactions" aria-label="反応">
      <section className="reactions__likes">
        <h3>いいね</h3>
        {likes.canLike && (
          <LikeButton
            handle={handle}
            date={date}
            liked={likes.liked}
            count={likes.likeCount}
            onChange={(state) => {
              // 操作の間に読み直しが届いていても、その内容を古い描画の値で戻さない
              setLikes((current) => current && { ...current, ...state });
              void reloadLikes();
            }}
          />
        )}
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
      </section>
      <CommentSection handle={handle} date={date} isOwner={isOwner} page={comments} reload={reloadComments} onShown={setShownComments} />
      {markRead.error !== null && <ErrorMessage error={MARK_FAILED} />}
    </section>
  );
}
