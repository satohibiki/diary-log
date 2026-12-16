import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { diaryDateSchema, type Diary } from '@diary/shared';
import { DiaryPage } from '../../components/DiaryPage.tsx';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { formatDiaryDay, formatJapaneseDate, todayLocal } from '../../lib/dates.ts';
import { useAction } from '../../lib/use-action.ts';
import { FriendsDiaries } from '../social/FriendsDiaries.tsx';
import { ReactionsPanel } from '../reactions/ReactionsPanel.tsx';
import { ShareDialog } from '../share/ShareDialog.tsx';
import { PenIcon, ShareIcon, TrashIcon } from '../../components/icons.tsx';
import { AuthorIcon } from './AuthorIcon.tsx';
import { DiaryActions } from './DiaryActions.tsx';
import { FavoriteStar } from './FavoriteStar.tsx';
import { DiaryTags } from './DiaryTags.tsx';
import { WEATHER_ICONS, WEATHER_LABELS } from '../../lib/weather.ts';

/** avatarVersion: 日記を読み込んだときに採った番号。書き手のアイコンの URL に付ける(021) */
export function DiaryCard({ diary, avatarVersion }: { diary: Diary; avatarVersion: number }) {
  const fullDate = formatJapaneseDate(diary.date);
  return (
    <DiaryPage
      heading={
        <header className="diary-page__heading">
          <h2>{fullDate}</h2>
          <FavoriteStar favorite={diary.favorite} />
          <p className="diary-page__author">
            <AuthorIcon author={diary.author} version={avatarVersion} />
            <span className="diary-page__nickname">{diary.author.nickname}</span>
          </p>
        </header>
      }
      // 008: 絵の枠は絵日記だけ。1行日記は罫線1行のページ(FR-011)
      picture={diary.style === 'picture' ? <img src={diary.imageUrl} alt={`${fullDate}の絵`} /> : undefined}
      {...(diary.style === 'line' ? { variant: 'line' as const } : {})}
      day={formatDiaryDay(diary.date)}
      weather={
        <p className="diary-page__weather-text">
          <span className="diary-page__label">天気</span>
          {/* 天気のない1行日記は見出しだけを残し、値を空欄にする(FR-009) */}
          {diary.weather !== null && (
            <>
              <span aria-hidden="true">{WEATHER_ICONS[diary.weather]}</span> {WEATHER_LABELS[diary.weather]}
            </>
          )}
        </p>
      }
      body={
        <>
          <p className="ruled-text" aria-label="文章">
            {diary.body}
          </p>
          <DiaryTags tags={diary.tags} />
        </>
      }
    />
  );
}

export function DiaryView() {
  const me = useMe();
  const navigate = useNavigate();
  const { handle = '', date = '' } = useParams();
  const [diary, setDiary] = useState<Diary | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);
  const [sharing, setSharing] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);

  const load = useAction(
    useCallback(async () => {
      // 同じルートで handle・date が変わったとき、前の画面の日記を残さない(013 FR-011)
      setDiary(null);
      setSharing(false);
      const loaded = await api<Diary>(`/users/${handle}/diaries/${date}`);
      setAvatarVersion(nextAvatarVersion());
      setDiary(loaded);
    }, [handle, date]),
  );
  const { run } = load;
  useEffect(() => {
    void run();
  }, [run]);

  const remove = useAction(async () => {
    if (!window.confirm(`${formatJapaneseDate(date)}の絵日記を削除しますか? 削除すると元に戻せません。`)) return;
    await api(`/me/diaries/${date}`, { method: 'DELETE' });
    await navigate('/calendar', { replace: true });
  });

  // 013: 日付の画面。URL の :handle が本人のときだけ「みんなの日記」を出す(FR-005)。
  // 自分の日記がない(404)今日以前の日付では、エラーの代わりに「この日の日記を書く」を示す(FR-011)
  const isSelf = handle === me.handle;
  const validDate = diaryDateSchema.safeParse(date).success;
  const canWrite =
    isSelf && validDate && date <= todayLocal() && load.error instanceof ApiError && load.error.status === 404;

  return (
    <>
      {canWrite ? (
        <p>
          <Link to={`/diaries/new?date=${date}`}>この日の日記を書く</Link>
        </p>
      ) : (
        <ErrorMessage error={load.error} />
      )}
      {diary && <DiaryCard diary={diary} avatarVersion={avatarVersion} />}
      {diary?.author.handle === me.handle && (
        <DiaryActions
          date={date}
          favorite={diary.favorite}
          visibility={me.visibility}
          onFavoriteChange={(favorite) => {
            setDiary({ ...diary, favorite });
          }}
        >
          <Link to={`/diaries/${date}/edit`} className="icon-link">
            <PenIcon />
            <span className="icon-link__name">編集する</span>
          </Link>
          <button type="button" className="icon-link" disabled={remove.pending} onClick={() => void remove.run()}>
            <TrashIcon />
            <span className="icon-link__name">削除する</span>
          </button>
          {/* 006: 共有は自分の日記だけ(FR-002、FR-003)。008: スタイルにかかわらず共有できる(FR-018) */}
          <button
            ref={shareButtonRef}
            type="button"
            className="icon-link"
            onClick={() => {
              setSharing(true);
            }}
          >
            <ShareIcon />
            <span className="icon-link__name">共有する</span>
          </button>
        </DiaryActions>
      )}
      {sharing && diary?.author.handle === me.handle && (
        <ShareDialog
          diary={diary}
          onClose={() => {
            setSharing(false);
            shareButtonRef.current?.focus();
          }}
        />
      )}
      <ErrorMessage error={remove.error} />
      {/* 011: 日記の読み込みに成功したときだけ、「いいね」・コメントの欄を出す(FR-006) */}
      {diary && <ReactionsPanel handle={handle} date={date} isOwner={diary.author.handle === me.handle} />}
      {isSelf && validDate && <FriendsDiaries date={date} />}
    </>
  );
}
