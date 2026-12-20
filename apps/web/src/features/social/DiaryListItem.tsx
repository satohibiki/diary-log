import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { CountedDiary, LikeState, ListedDiary } from '@diary/shared';
import { DiaryCard } from '../diary/DiaryView.tsx';
import { CardReactions } from '../reactions/CardReactions.tsx';

/** avatarVersion: その項目を含むページを読み込んだときの番号(021) */
export type ListItem = CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>> & { avatarVersion: number };

/**
 * 一覧・ノートの1件の表示: 日記のカード、(openLink のとき)閲覧画面へのリンク、反応の操作。
 * likes が false のときは「いいね」を押せない件数だけにする(012)
 */
export function DiaryListItem({
  item,
  likes = false,
  openLink = false,
  onLikeChange,
  actions,
}: {
  item: ListItem;
  likes?: boolean;
  /** 022: 閲覧画面へのリンク「この日記を開く」を加える(検索の結果) */
  openLink?: boolean;
  onLikeChange: (state: LikeState) => void;
  /** 039: 反応の行のコメントのリンクの後ろに並べる操作(自分のノートの日記のページ) */
  actions?: ReactNode;
}) {
  return (
    <div>
      <DiaryCard diary={item} avatarVersion={item.avatarVersion} />
      {openLink && (
        <p>
          <Link to={`/users/${item.author.handle}/diaries/${item.date}`}>この日記を開く</Link>
        </p>
      )}
      <CardReactions diary={likes ? item : { ...item, canLike: false }} onLikeChange={onLikeChange} actions={actions} />
    </div>
  );
}
