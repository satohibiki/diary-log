import { useCallback, useEffect, useState } from 'react';
import type { CommentPage, LikeList } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';
import { Author } from './Author.tsx';
import { CommentSection } from './CommentSection.tsx';
import { LikeButton } from './LikeButton.tsx';

const LOAD_FAILED = new UserFacingError('反応を読み込めませんでした');

/**
 * 閲覧画面の「いいね」・コメントの欄。日記の読み込みに成功したときだけ描画する(読み込めない日記には出さない。FR-006)。
 * どちらかの読み込みに失敗したときは「まだありません」と示さず、エラーと再読み込みを出す(US5-3)。
 * 件数・日時・未読は表示しない(FR-014d、FR-017)。端末には何も保存しない
 */
export function ReactionsPanel({ handle, date, isOwner }: { handle: string; date: string; isOwner: boolean }) {
  const [likes, setLikes] = useState<LikeList | null>(null);
  const [comments, setComments] = useState<CommentPage | null>(null);
  const [failed, setFailed] = useState(false);

  const fetchLikes = useCallback(() => api<LikeList>(`/users/${handle}/diaries/${date}/likes`), [handle, date]);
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

  const reloadLikes = useCallback(
    () =>
      guarded(async () => {
        setLikes(await fetchLikes());
      }),
    [guarded, fetchLikes],
  );
  const reloadComments = useCallback(
    () =>
      guarded(async () => {
        setComments(await fetchComments());
      }),
    [guarded, fetchComments],
  );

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
            onChange={(liked) => {
              setLikes({ ...likes, liked });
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
      <CommentSection handle={handle} date={date} isOwner={isOwner} page={comments} reload={reloadComments} />
    </section>
  );
}
