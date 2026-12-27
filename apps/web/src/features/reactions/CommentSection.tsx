import { useEffect, useId, useMemo, useState } from 'react';
import { COMMENT_MAX, graphemeLength, type CommentPage } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';
import { useLeaveGuard } from '../../lib/use-leave-guard.ts';
import { Author } from './Author.tsx';
import { friendlyError } from './LikeButton.tsx';

const NOTICE_FOLLOWER =
  'コメントは、日記を書いた人と、その人の他のフォロワーにも表示されます。フォローが終わっても(解除・削除・ブロック)、コメントと「いいね」は残り、その後は取り消しも削除もできなくなります。';
const NOTICE_OWNER = 'コメントは、あなたのフォロワーにも表示されます。';

/**
 * コメントの一覧と投稿欄。日時は表示しない(FR-017)。本文はテキストとしてだけ描画する(dangerouslySetInnerHTML を使わない)。
 * 投稿前の入力はメモリだけに持ち(端末に保存しない)、失敗では入力を残し、自動で再送しない(US2-6)
 */
export function CommentSection({
  handle,
  date,
  isOwner,
  page,
  reload,
  supersedeReload,
  onShown,
  onChanged,
}: {
  handle: string;
  date: string;
  isOwner: boolean;
  /** 最初のページ。読み込み直されると(投稿・削除の後)、続きのページは捨てる */
  page: CommentPage;
  reload: () => Promise<void>;
  /**
   * 047: 投稿の POST が成功した時点で呼ぶ。一覧の読み込み(例: 削除の後の読み直し)が進んでいれば、それを捨てて true を返す。
   * true のときは、古い一覧に投稿を足さず、最初から読み込み直す(その読み込みが、投稿より前の一覧で投稿を消さないように)
   */
  supersedeReload?: () => boolean;
  /** 表示している(読み込んだ)コメントの ID。本人の画面が、表示したものだけを既読にするために使う */
  onShown?: (ids: string[]) => void;
  /** 042: 投稿・削除が成功して、一覧を更新した後に呼ぶ。コメントのページが日記を読み直し、アイコンの列の件数を更新するために使う */
  onChanged?: () => Promise<void>;
}) {
  const noteId = useId();
  const counterId = useId();
  const textId = useId();
  const [body, setBody] = useState('');
  const [more, setMore] = useState<{ source: CommentPage; items: CommentPage['items']; cursor: string | null } | null>(null);
  useLeaveGuard(body !== '');

  const current = more?.source === page ? more : null;
  const items = useMemo(() => [...page.items, ...(current?.items ?? [])], [page, current]);
  useEffect(() => {
    onShown?.(items.map((comment) => comment.id));
  }, [items, onShown]);
  const cursor = current ? current.cursor : page.nextCursor;

  const length = graphemeLength(body);
  const remaining = COMMENT_MAX - length;

  const post = useAction(async () => {
    if (body.trim() === '') throw new UserFacingError('コメントを入力してください');
    if (length > COMMENT_MAX) throw new UserFacingError(`${String(COMMENT_MAX)}文字を超えています`);
    try {
      const created = await api<CommentPage['items'][number]>(`/users/${handle}/diaries/${date}/comments`, { method: 'POST', json: { body } });
      setBody('');
      if (supersedeReload?.() === true) {
        await reload();
        await onChanged?.();
        return;
      }
      // 一覧は投稿順。続きのページが残っていれば、投稿したコメントが見えるまで続きを読む(読み込み済みのページは捨てない)
      let all = [...items];
      let next = cursor;
      try {
        while (next !== null) {
          const nextPage = await api<CommentPage>(`/users/${handle}/diaries/${date}/comments?cursor=${encodeURIComponent(next)}`);
          all = [...all, ...nextPage.items];
          next = nextPage.nextCursor;
        }
      } catch {
        // 投稿は済んでいる。続きを読めなければ、古い内容を残さず、最初から読み込み直す(失敗すれば画面がエラーに切り替わる)
        await reload();
        await onChanged?.();
        return;
      }
      if (!all.some((comment) => comment.id === created.id)) all.push(created);
      setMore({ source: page, items: all.slice(page.items.length), cursor: null });
    } catch (error) {
      throw friendlyError(error);
    }
    await onChanged?.();
  });

  const remove = useAction(async (commentId: string) => {
    if (!window.confirm('このコメントを削除しますか? 削除すると元に戻せません。')) return;
    try {
      await api(`/users/${handle}/diaries/${date}/comments/${commentId}`, { method: 'DELETE' });
    } catch (error) {
      throw friendlyError(error);
    }
    await reload();
    await onChanged?.();
  });

  const loadMore = useAction(async () => {
    if (cursor === null) return;
    const next = await api<CommentPage>(`/users/${handle}/diaries/${date}/comments?cursor=${encodeURIComponent(cursor)}`);
    setMore({ source: page, items: [...(current?.items ?? []), ...next.items], cursor: next.nextCursor });
  });

  return (
    <section className="reactions__comments">
      <h3>コメント</h3>
      {items.length === 0 ? (
        <p>まだコメントはありません</p>
      ) : (
        <ol className="comment-list" aria-label="コメント一覧">
          {items.map((comment) => (
            <li key={comment.id}>
              <p className="comment__author">
                <Author author={comment.author} />
              </p>
              <p className="comment__body">{comment.body}</p>
              {comment.canDelete && (
                <p className="comment__actions">
                  {/* 見える文字(削除)を名前に含める(WCAG 2.5.3)。どのコメントかは書き手の名前で伝える */}
                  <button
                    type="button"
                    aria-label={`${comment.author.nickname}さんのコメントを削除`}
                    disabled={remove.pending}
                    onClick={() => void remove.run(comment.id)}
                  >
                    削除
                  </button>
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
      <ErrorMessage error={remove.error} />
      <ErrorMessage error={loadMore.error} />
      {cursor !== null && (
        <p>
          <button type="button" disabled={loadMore.pending} onClick={() => void loadMore.run()}>
            もっと見る
          </button>
        </p>
      )}

      <form
        className="comment-form"
        onSubmit={(event) => {
          event.preventDefault();
          void post.run();
        }}
      >
        <p id={noteId} className="hint">
          {isOwner ? NOTICE_OWNER : NOTICE_FOLLOWER}
        </p>
        <label htmlFor={textId}>コメントを書く</label>
        <textarea
          id={textId}
          rows={3}
          value={body}
          aria-describedby={`${noteId} ${counterId}`}
          onChange={(event) => {
            setBody(event.target.value);
          }}
        />
        <p id={counterId} aria-live="polite" className="hint">
          {remaining < 0 ? `${String(COMMENT_MAX)}文字を超えています` : `あと ${String(remaining)} 文字`}
        </p>
        <ErrorMessage error={post.error} />
        <button type="submit" disabled={post.pending}>
          投稿する
        </button>
      </form>
    </section>
  );
}
