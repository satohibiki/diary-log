import { useCallback, useEffect, useState } from 'react';
import type { LikeList } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';
import { Author } from './Author.tsx';
import { LikeButton } from './LikeButton.tsx';

const LOAD_FAILED = new UserFacingError('反応を読み込めませんでした');

/**
 * 閲覧画面の「いいね」・コメントの欄。日記の読み込みに成功したときだけ描画する(読み込めない日記には出さない。FR-006)。
 * 読み込みに失敗したときは「まだありません」と示さず、エラーと再読み込みを出す(US5-3)。
 * 件数・日時・未読は表示しない(FR-014d、FR-017)。端末には何も保存しない
 */
export function ReactionsPanel({ handle, date }: { handle: string; date: string; isOwner: boolean }) {
  const [likes, setLikes] = useState<LikeList | null>(null);

  const loadLikes = useAction(
    useCallback(async () => {
      try {
        setLikes(await api<LikeList>(`/users/${handle}/diaries/${date}/likes`));
      } catch (error) {
        setLikes(null);
        throw error;
      }
    }, [handle, date]),
  );
  const { run: reloadLikes } = loadLikes;
  useEffect(() => {
    void reloadLikes();
  }, [reloadLikes]);

  if (loadLikes.error !== null) {
    return (
      <section className="reactions" aria-label="反応">
        <ErrorMessage error={LOAD_FAILED} />
        <p>
          <button type="button" disabled={loadLikes.pending} onClick={() => void reloadLikes()}>
            再読み込み
          </button>
        </p>
      </section>
    );
  }
  if (likes === null) {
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
    </section>
  );
}
