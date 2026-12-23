import { Link, useNavigate, useParams } from 'react-router';
import { diaryDateSchema } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { ApiError } from '../../lib/api-client.ts';
import { formatJapaneseDate, todayLocal } from '../../lib/dates.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { CardReactions } from '../reactions/CardReactions.tsx';
import { FriendsDiaries } from '../social/FriendsDiaries.tsx';
import { FriendsDiariesLink } from '../social/FriendsDiariesLink.tsx';
import { diaryPath } from './diary-path.ts';
import { OwnDiaryIcons } from './OwnDiaryIcons.tsx';
import { useViewedDiary } from './DiarySubpage.tsx';

/** 他人の URL・形式の不正は、日記がない場合・閲覧を許されない場合と同じ文言にする(存在の有無を区別させない。FR-020・FR-021) */
const NOT_FOUND = new UserFacingError('見つかりません');

/**
 * その日付のみんなの日記のページ(042)。URL は /users/:handle/diaries/:date/friends で、本人だけが開ける。
 * :handle が本人でない・日付が不正なときは、要求を出さずに「見つかりません」だけを出す。
 * 中身(FriendsDiaries)は、サーバーの /feed が常にセッションの本人のフォロー先だけを返す(013 FR-005)
 */
export function DayFriendsPage() {
  const me = useMe();
  const { handle = '', date = '' } = useParams();
  const allowed = handle === me.handle && diaryDateSchema.safeParse(date).success;
  if (!allowed) return <ErrorMessage error={NOT_FOUND} />;
  return <OwnDayFriends handle={handle} date={date} />;
}

function OwnDayFriends({ handle, date }: { handle: string; date: string }) {
  const me = useMe();
  const navigate = useNavigate();
  const { diary, setDiary, error, loading, likeChanged } = useViewedDiary(handle, date);

  if (loading) return <p>読み込んでいます</p>;
  // 自分の日記がない日(404)でも、今日以前なら書くリンクと「みんなの日記」のアイコンを出す(013 FR-011、042 FR-025)
  const missing = error instanceof ApiError && error.status === 404;
  if (error !== null && !missing) return <ErrorMessage error={error} />;

  const heading = <h1>{formatJapaneseDate(date)}のみんなの日記</h1>;
  if (diary === null) {
    return (
      <>
        <p>
          <Link to={diaryPath(handle, date)}>この日の画面に戻る</Link>
        </p>
        {heading}
        {date <= todayLocal() && (
          <p>
            <Link to={`/diaries/new?date=${date}`}>この日の日記を書く</Link>
          </p>
        )}
        <div className="card-reactions">
          <FriendsDiariesLink handle={handle} date={date} current />
        </div>
        <FriendsDiaries date={date} />
      </>
    );
  }
  return (
    <>
      <p>
        <Link to={diaryPath(handle, date)}>日記に戻る</Link>
      </p>
      {heading}
      <CardReactions
        diary={diary}
        onLikeChange={likeChanged}
        withTarget={false}
        actions={
          <OwnDiaryIcons
            diary={diary}
            visibility={me.visibility}
            current
            onFavoriteChange={(favorite) => {
              setDiary({ ...diary, favorite });
            }}
            onDeleted={() => navigate('/calendar', { replace: true })}
          />
        }
      />
      <FriendsDiaries date={date} />
    </>
  );
}
