import { useCallback, useEffect, useState } from 'react';
import type { CommentPage } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';
import { CommentSection } from './CommentSection.tsx';
import { useMarkReactionsRead } from './use-mark-reactions-read.ts';

const LOAD_FAILED = new UserFacingError('反応を読み込めませんでした');
const MARK_FAILED = new UserFacingError('新しい反応の印を更新できませんでした');

/**
 * コメントのページの中身(042。011 の ReactionsPanel のコメントの部分を移した)。コメントの一覧・書く欄・注記は CommentSection。
 * 読み込みに失敗したときは「まだありません」と示さず、エラーと再読み込みを出す(FR-015)。日時・未読は表示しない。端末には何も保存しない。
 * 投稿・削除の成功の後は、コメントを読み直し、reloadDiary で日記も読み直して、アイコンの列の件数をサーバーの値にそろえる(クライアントで +1/-1 しない。
 * 日記を読み直せなかったときは、古い件数を正しいものとして扱わず、エラーを示す)。
 * 本人の日記では、読み込んだコメントの ID だけを既読にする(FR-018。他の反応は既読にしない)
 */
export function CommentsPanel({ handle, date, isOwner, reloadDiary }: { handle: string; date: string; isOwner: boolean; reloadDiary: () => Promise<void> }) {
  const [comments, setComments] = useState<CommentPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [diaryError, setDiaryError] = useState<unknown>(null);
  const { report, error: markError } = useMarkReactionsRead(date, isOwner);
  const fetchComments = useCallback(() => api<CommentPage>(`/users/${handle}/diaries/${date}/comments`), [handle, date]);

  /** 読み込みの失敗は、古い内容を残さず、エラーと再読み込みの表示に切り替える */
  const guarded = useCallback(async (work: () => Promise<void>) => {
    try {
      await work();
      setFailed(false);
    } catch {
      setComments(null);
      setFailed(true);
    }
  }, []);

  const load = useAction(
    useCallback(
      () =>
        guarded(async () => {
          setComments(await fetchComments());
        }),
      [guarded, fetchComments],
    ),
  );
  const { run } = load;
  useEffect(() => {
    void run();
  }, [run]);

  const reloadComments = useCallback(
    () =>
      guarded(async () => {
        setComments(await fetchComments());
      }),
    [guarded, fetchComments],
  );
  const refreshDiary = useCallback(async () => {
    try {
      await reloadDiary();
      setDiaryError(null);
    } catch (error) {
      setDiaryError(error);
    }
  }, [reloadDiary]);

  if (failed) {
    return (
      <section className="reactions" aria-label="コメント">
        <ErrorMessage error={LOAD_FAILED} />
        <p>
          <button type="button" disabled={load.pending} onClick={() => void run()}>
            再読み込み
          </button>
        </p>
      </section>
    );
  }
  if (comments === null) {
    return (
      <section className="reactions" aria-label="コメント">
        <p>読み込んでいます</p>
      </section>
    );
  }
  return (
    <section className="reactions" aria-label="コメント">
      <CommentSection handle={handle} date={date} isOwner={isOwner} page={comments} reload={reloadComments} onShown={report} onChanged={refreshDiary} />
      <ErrorMessage error={diaryError} />
      {markError !== null && <ErrorMessage error={MARK_FAILED} />}
    </section>
  );
}
