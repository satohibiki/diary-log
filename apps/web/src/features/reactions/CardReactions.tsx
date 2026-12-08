import type { CountedDiary, LikeState, ListedDiary } from '@diary/shared';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { CommentLink } from './CommentLink.tsx';
import { LikeButton } from './LikeButton.tsx';
import { LikeCount } from './LikeCount.tsx';

/** 読み上げ用の名前で、どの日記かを表す(すべての一覧で同じ。020 FR-014) */
const diaryTarget = (diary: CountedDiary) => `${diary.author.nickname}さんの${formatJapaneseDate(diary.date)}の日記`;

/**
 * 日記カードの下の1行: 「いいね」(本人の日記は押せない件数)、「コメントを見る」の順(020 FR-008a。DOM・見た目・キーボードの順をそろえる)。
 * 件数はサーバーが返した値だけを表示し、既定値を使わない(FR-012)
 */
export function CardReactions({
  diary,
  onLikeChange,
}: {
  diary: CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>>;
  onLikeChange: (state: LikeState) => void;
}) {
  const { handle } = diary.author;
  const target = diaryTarget(diary);
  return (
    <div className="card-reactions">
      {diary.canLike === true ? (
        <LikeButton handle={handle} date={diary.date} liked={diary.liked === true} count={diary.likeCount} target={target} onChange={onLikeChange} />
      ) : (
        <LikeCount count={diary.likeCount} />
      )}
      <CommentLink handle={handle} date={diary.date} count={diary.commentCount} target={target} />
    </div>
  );
}
