import { Link, useNavigate, useParams } from 'react-router';
import { diaryDateSchema, type Diary } from '@diary/shared';
import { DiaryPage } from '../../components/DiaryPage.tsx';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { ApiError } from '../../lib/api-client.ts';
import { formatDiaryDay, formatJapaneseDate, todayLocal } from '../../lib/dates.ts';
import { CardReactions } from '../reactions/CardReactions.tsx';
import { FriendsDiariesLink } from '../social/FriendsDiariesLink.tsx';
import { AuthorIcon } from './AuthorIcon.tsx';
import { OwnDiaryIcons } from './OwnDiaryIcons.tsx';
import { useViewedDiary } from './DiarySubpage.tsx';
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

/**
 * 閲覧画面・日付の画面(042)。日記と、アイコンの列だけを出す。「いいね」・コメント・みんなの日記は、アイコンから別のページで見る。
 * 閲覧画面を開いただけでは、反応を既読にしない(各ページが、表示した反応だけを既読にする。FR-018)。
 * 本人の日記は 7つ(いいね・コメント・みんなの日記・お気に入り・編集・削除・共有)、他人の日記は 2つ(いいね・コメント)。
 * 自分の日記がない(404)今日以前の日付では、エラーの代わりに「この日の日記を書く」と「みんなの日記」のアイコンだけを示す(013 FR-011、042 FR-025)
 */
export function DiaryView() {
  const me = useMe();
  const navigate = useNavigate();
  const { handle = '', date = '' } = useParams();
  const { diary, setDiary, avatarVersion, error, likeChanged } = useViewedDiary(handle, date);

  const isSelf = handle === me.handle;
  const validDate = diaryDateSchema.safeParse(date).success;
  const canWrite = isSelf && validDate && error instanceof ApiError && error.status === 404;

  return (
    <>
      {canWrite ? (
        <>
          {date <= todayLocal() && (
            <p>
              <Link to={`/diaries/new?date=${date}`}>この日の日記を書く</Link>
            </p>
          )}
          <div className="card-reactions">
            <FriendsDiariesLink handle={handle} date={date} />
          </div>
        </>
      ) : (
        <ErrorMessage error={error} />
      )}
      {diary && <DiaryCard diary={diary} avatarVersion={avatarVersion} />}
      {diary && (
        <div className="diary-view__icons">
          <CardReactions
            diary={diary}
            onLikeChange={likeChanged}
            withTarget={false}
            actions={
              diary.author.handle === me.handle ? (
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
        </div>
      )}
    </>
  );
}
