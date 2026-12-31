import type { ReactNode } from 'react';
import type { CountedDiary, LikeState, ListedDiary } from '@diary/shared';
import { useDismissibleNames } from '../../components/use-dismissible-names.ts';
import { formatJapaneseDate } from '../../lib/dates.ts';
import type { DiaryPageKind } from '../diary/diary-path.ts';
import { CommentLink } from './CommentLink.tsx';
import { LikeButton } from './LikeButton.tsx';
import { LikeCount } from './LikeCount.tsx';
import { LikersLink } from './LikersLink.tsx';

/** 読み上げ用の名前で、どの日記かを表す(すべての一覧で同じ。020 FR-014) */
export const diaryTarget = (diary: CountedDiary) => `${diary.author.nickname}さんの${formatJapaneseDate(diary.date)}の日記`;

/**
 * アイコンの列(日記カード・ノート・閲覧画面・各ページで共通。042): 「いいね」、コメントのリンク(吹き出しと件数)、actions の順(020 FR-008a。DOM・見た目・キーボードの順をそろえる)。
 * 「いいね」は、付けられるとき「♡ 件数」のボタン(044。押すと付け外し)、付けられないとき(本人の日記など)は操作できない「♡ 件数」の表示。
 * その右に「いいねした人」のリンク(「いいね」のページへ)を、件数が 1 以上のとき(「いいね」のページでは 0 件でも)だけ置く。
 * 件数はサーバーが返した値だけを表示し、既定値を使わない(FR-012)
 */
export function CardReactions({
  diary,
  onLikeChange,
  actions,
  withTarget = true,
  current,
}: {
  diary: CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>>;
  onLikeChange: (state: LikeState) => void;
  /** 039: コメントのリンクの後ろに並べる操作(自分のノートの4つのアイコン)。なければ「いいね」とリンクだけ */
  actions?: ReactNode;
  /** 042: 名前に対象の日記(diaryTarget)を含めるか。一覧・ノートは含め、閲覧画面・各ページ(1件の日記)は含めない */
  withTarget?: boolean;
  /** 042: 今いるページ。そのアイコンに aria-current を付ける('friends' は actions の中の FriendsDiariesLink が受け取る) */
  current?: DiaryPageKind;
}) {
  const { handle } = diary.author;
  const target = withTarget ? diaryTarget(diary) : undefined;
  const targetProps = target === undefined ? {} : { target };
  // 039: コメントのリンクの名前の吹き出しを Esc で消せるようにする(FR-024)
  const nameHandlers = useDismissibleNames();
  return (
    <div className="card-reactions" {...nameHandlers}>
      {/* 057: 下書きには反応が付かない(サーバーも拒む。FR-005)ため、いいね・いいねした人・コメントのアイコンを描かない */}
      {!diary.draft && (
        <>
          {diary.canLike === true ? (
            <LikeButton handle={handle} date={diary.date} liked={diary.liked === true} count={diary.likeCount} onChange={onLikeChange} {...targetProps} />
          ) : (
            <LikeCount count={diary.likeCount} {...targetProps} />
          )}
          {(diary.likeCount > 0 || current === 'likes') && (
            <LikersLink handle={handle} date={diary.date} count={diary.likeCount} current={current === 'likes'} {...targetProps} />
          )}
          <CommentLink handle={handle} date={diary.date} count={diary.commentCount} current={current === 'comments'} {...targetProps} />
        </>
      )}
      {actions}
    </div>
  );
}
