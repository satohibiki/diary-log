import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import type { LikeState, ListedDiary } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { useLatestAction } from '../../lib/use-action.ts';
import { BackLinkHeading } from './BackLink.tsx';
import { diaryPath, type DiaryPageKind } from './diary-path.ts';
import { DiaryWithIcons } from './DiaryWithIcons.tsx';

/** 読み直しの失敗の受け皿。読み直しの呼び出しごとに作り、最後の読み込みだったときだけ fail が呼ばれる */
type ReloadOutcome = { fail: (error: unknown) => void };
type DiaryRequest = { mode: 'load'; handle: string; date: string } | { mode: 'reload'; handle: string; date: string; outcome: ReloadOutcome };
type DiaryResult =
  | { mode: 'load'; diary: ListedDiary }
  | { mode: 'reload'; ok: true; diary: ListedDiary }
  | { mode: 'reload'; ok: false; error: unknown; outcome: ReloadOutcome };

/**
 * 閲覧画面・各ページで読む日記1件(042)。応答の ListedDiary の件数・状態から、アイコンの列を描く。
 * 最初の読み込みと読み直しは 1 つの useLatestAction に通し、最後に始めた読み込みの結果だけを反映する(050。:handle・:date が変わったとき、
 * 前の日記を残さず、追い越された応答は成功も失敗も捨てる。013 FR-011)。端末には何も保存しない
 */
export function useViewedDiary(handle: string, date: string) {
  const [diary, setDiary] = useState<ListedDiary | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);

  const load = useLatestAction(
    async (request: DiaryRequest): Promise<DiaryResult> => {
      const path = `/users/${request.handle}/diaries/${request.date}`;
      if (request.mode === 'load') {
        setDiary(null);
        return { mode: 'load', diary: await api<ListedDiary>(path) };
      }
      try {
        return { mode: 'reload', ok: true, diary: await api<ListedDiary>(path) };
      } catch (error) {
        return { mode: 'reload', ok: false, error, outcome: request.outcome };
      }
    },
    (result) => {
      if (result.mode === 'load') {
        setAvatarVersion(nextAvatarVersion());
        setDiary(result.diary);
      } else if (result.ok) {
        setDiary(result.diary);
      } else {
        result.outcome.fail(result.error);
      }
    },
  );
  const { run } = load;
  useEffect(() => {
    void run({ mode: 'load', handle, date });
  }, [run, handle, date]);

  /** 画面を空にせず読み直す(コメントの投稿・削除の後に件数を更新する)。最後の読み込みだった読み直しの失敗だけを呼び出し側に投げ、古い件数を正しいものとして扱わせない */
  const reload = useCallback(async () => {
    const box: { failed?: { error: unknown } } = {};
    const outcome: ReloadOutcome = {
      fail: (error) => {
        box.failed = { error };
      },
    };
    await run({ mode: 'reload', handle, date, outcome });
    if (box.failed) throw box.failed.error;
  }, [run, handle, date]);

  /** 「いいね」の切り替えの成功の応答で、列の状態と件数を書き換える */
  const likeChanged = useCallback((state: LikeState) => {
    setDiary((current) => current && { ...current, liked: state.liked, likeCount: state.likeCount });
  }, []);

  return { diary, setDiary, avatarVersion, error: load.error, loading: diary === null && load.error === null, reload, likeChanged };
}

const TITLES: Record<Exclude<DiaryPageKind, 'friends'>, string> = { likes: 'いいね', comments: 'コメント' };

/**
 * 「いいね」・コメントのページの共通の枠(042 contracts/ui.md)。上から 戻るリンクと見出し(h1。同じ行。055)・日記・アイコンの列・中身(043)。
 * 見出しは本人・他人のどちらでも「いいね」「コメント」だけ(046 FR-001〜FR-003)。日付・ニックネームは、下の日記に表示される。
 * 日記の読み込み中は「読み込んでいます」、404 などの失敗は ErrorMessage だけ(見出し・列・中身を出さない。存在の手がかりを出さない)。
 * ニックネームは React のテキストとして描く
 */
export function DiarySubpage({
  kind,
  children,
}: {
  kind: Exclude<DiaryPageKind, 'friends'>;
  children: (context: { diary: ListedDiary; reloadDiary: () => Promise<void>; likeChanged: (state: LikeState) => void }) => ReactNode;
}) {
  const { handle = '', date = '' } = useParams();
  const { diary, setDiary, avatarVersion, error, loading, reload, likeChanged } = useViewedDiary(handle, date);

  if (error !== null) return <ErrorMessage error={error} />;
  if (loading || diary === null) return <p>読み込んでいます</p>;

  return (
    <>
      <BackLinkHeading to={diaryPath(handle, date)} name="日記に戻る" heading={TITLES[kind]} />
      <DiaryWithIcons
        diary={diary}
        avatarVersion={avatarVersion}
        current={kind}
        onLikeChange={likeChanged}
        onFavoriteChange={(favorite) => {
          setDiary({ ...diary, favorite });
        }}
      />
      {children({ diary, reloadDiary: reload, likeChanged })}
    </>
  );
}
