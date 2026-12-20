import type { ReactNode } from 'react';
import type { CountedDiary, LikeState, ListedDiary } from '@diary/shared';
import { useDismissibleNames } from '../../components/use-dismissible-names.ts';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { CommentLink } from './CommentLink.tsx';
import { LikeButton } from './LikeButton.tsx';
import { LikeCount } from './LikeCount.tsx';

/** 読み上げ用の名前で、どの日記かを表す(すべての一覧で同じ。020 FR-014) */
export const diaryTarget = (diary: CountedDiary) => `${diary.author.nickname}さんの${formatJapaneseDate(diary.date)}の日記`;

/**
 * 日記カードの下の1行: 「いいね」(本人の日記は押せない件数)、コメントのリンク(吹き出しと件数)の順(020 FR-008a。DOM・見た目・キーボードの順をそろえる)。
 * 件数はサーバーが返した値だけを表示し、既定値を使わない(FR-012)
 */
export function CardReactions({
  diary,
  onLikeChange,
  actions,
}: {
  diary: CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>>;
  onLikeChange: (state: LikeState) => void;
  /** 039: コメントのリンクの後ろに並べる操作(自分のノートの4つのアイコン)。なければ「いいね」とリンクだけ */
  actions?: ReactNode;
}) {
  const { handle } = diary.author;
  const target = diaryTarget(diary);
  // 039: コメントのリンクの名前の吹き出しを Esc で消せるようにする(FR-024)
  const nameHandlers = useDismissibleNames();
  return (
    <div className="card-reactions" {...nameHandlers}>
      {diary.canLike === true ? (
        <LikeButton handle={handle} date={diary.date} liked={diary.liked === true} count={diary.likeCount} target={target} onChange={onLikeChange} />
      ) : (
        <LikeCount count={diary.likeCount} />
      )}
      <CommentLink handle={handle} date={diary.date} count={diary.commentCount} target={target} />
      {actions}
    </div>
  );
}
