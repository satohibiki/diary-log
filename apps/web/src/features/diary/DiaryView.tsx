import { Link, useNavigate, useParams } from 'react-router';
import { diaryDateSchema } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { ApiError } from '../../lib/api-client.ts';
import { todayLocal } from '../../lib/dates.ts';
import { CardReactions } from '../reactions/CardReactions.tsx';
import { FriendsDiariesLink } from '../social/FriendsDiariesLink.tsx';
import { OwnDiaryIcons } from './OwnDiaryIcons.tsx';
import { DiaryCard } from './DiaryCard.tsx';
import { useViewedDiary } from './DiarySubpage.tsx';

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
