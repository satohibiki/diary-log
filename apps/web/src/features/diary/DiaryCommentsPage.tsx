import { useParams } from 'react-router';
import { useMe } from '../../components/RequireAuth.tsx';
import { CommentsPanel } from '../reactions/CommentsPanel.tsx';
import { DiarySubpage } from './DiarySubpage.tsx';

/** 日記のコメントのページ(042)。URL は /users/:handle/diaries/:date/comments。日記が読めない・閲覧を許されないときは何も出さない(DiarySubpage) */
export function DiaryCommentsPage() {
  const me = useMe();
  const { handle = '', date = '' } = useParams();
  return (
    <DiarySubpage kind="comments">
      {({ diary, reloadDiary }) => <CommentsPanel handle={handle} date={date} isOwner={diary.author.handle === me.handle} reloadDiary={reloadDiary} />}
    </DiarySubpage>
  );
}
