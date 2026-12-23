import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { LikeState, ListedDiary } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { api } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { useAction } from '../../lib/use-action.ts';
import { CardReactions } from '../reactions/CardReactions.tsx';
import { diaryPath, type DiaryPageKind } from './diary-path.ts';
import { OwnDiaryIcons } from './OwnDiaryIcons.tsx';

/**
 * 閲覧画面・各ページで読む日記1件(042)。応答の ListedDiary の件数・状態から、アイコンの列を描く。
 * :handle・:date が変わったとき、前の日記を残さず、追い越された応答は捨てる(013 FR-011)。端末には何も保存しない
 */
export function useViewedDiary(handle: string, date: string) {
  const [diary, setDiary] = useState<ListedDiary | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);
  const latestRef = useRef(0);

  const load = useAction(
    useCallback(async () => {
      const request = ++latestRef.current;
      setDiary(null);
      const loaded = await api<ListedDiary>(`/users/${handle}/diaries/${date}`);
      if (request !== latestRef.current) return;
      setAvatarVersion(nextAvatarVersion());
      setDiary(loaded);
    }, [handle, date]),
  );
  const { run } = load;
  useEffect(() => {
    void run();
  }, [run]);

  /** 画面を空にせず読み直す(コメントの投稿・削除の後に件数を更新する)。失敗は呼び出し側に投げ、古い件数を正しいものとして扱わせない */
  const reload = useCallback(async () => {
    const request = ++latestRef.current;
    const loaded = await api<ListedDiary>(`/users/${handle}/diaries/${date}`);
    if (request === latestRef.current) setDiary(loaded);
  }, [handle, date]);

  /** 「いいね」の切り替えの成功の応答で、列の状態と件数を書き換える */
  const likeChanged = useCallback((state: LikeState) => {
    setDiary((current) => current && { ...current, liked: state.liked, likeCount: state.likeCount });
  }, []);

  return { diary, setDiary, avatarVersion, error: load.error, loading: diary === null && load.error === null, reload, likeChanged };
}

const TITLES: Record<Exclude<DiaryPageKind, 'friends'>, string> = { likes: 'の日記の「いいね」', comments: 'の日記のコメント' };

/**
 * 「いいね」・コメントのページの共通の枠(042 contracts/ui.md)。上から 戻るリンク・見出し(h1)・アイコンの列・中身。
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
  const me = useMe();
  const navigate = useNavigate();
  const { handle = '', date = '' } = useParams();
  const { diary, setDiary, error, loading, reload, likeChanged } = useViewedDiary(handle, date);

  if (error !== null) return <ErrorMessage error={error} />;
  if (loading || diary === null) return <p>読み込んでいます</p>;

  const isOwn = diary.author.handle === me.handle;
  const fullDate = formatJapaneseDate(diary.date);
  const heading = isOwn ? `${fullDate}${TITLES[kind]}` : `${diary.author.nickname}さんの${fullDate}${TITLES[kind]}`;
  return (
    <>
      <p>
        <Link to={diaryPath(handle, date)}>日記に戻る</Link>
      </p>
      <h1>{heading}</h1>
      <CardReactions
        diary={diary}
        onLikeChange={likeChanged}
        withTarget={false}
        current={kind}
        actions={
          isOwn ? (
            <OwnDiaryIcons
              diary={diary}
              visibility={me.visibility}
              onFavoriteChange={(favorite) => {
                setDiary({ ...diary, favorite });
              }}
              onDeleted={() => navigate('/calendar', { replace: true })}
            />
          ) : undefined
        }
      />
      {children({ diary, reloadDiary: reload, likeChanged })}
    </>
  );
}
