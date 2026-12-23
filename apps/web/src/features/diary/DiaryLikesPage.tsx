import { useParams } from 'react-router';
import { useMe } from '../../components/RequireAuth.tsx';
import { LikesPanel } from '../reactions/LikesPanel.tsx';
import { DiarySubpage } from './DiarySubpage.tsx';

/** 日記の「いいね」のページ(042)。URL は /users/:handle/diaries/:date/likes。日記が読めない・閲覧を許されないときは何も出さない(DiarySubpage) */
export function DiaryLikesPage() {
  const me = useMe();
  const { handle = '', date = '' } = useParams();
  return (
    <DiarySubpage kind="likes">
      {({ diary }) => (
        <LikesPanel handle={handle} date={date} isOwner={diary.author.handle === me.handle} liked={diary.liked} likeCount={diary.likeCount} />
      )}
    </DiarySubpage>
  );
}
