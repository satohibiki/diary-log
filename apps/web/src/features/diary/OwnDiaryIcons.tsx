import type { ComponentProps } from 'react';
import { FriendsDiariesLink } from '../social/FriendsDiariesLink.tsx';
import { OwnDiaryActions } from './OwnDiaryActions.tsx';

/**
 * 本人の日記だけに付く後ろの5つ(みんなの日記・お気に入り・編集・削除・共有。042)。
 * CardReactions の actions に渡す。呼ぶ側が、本人の日記のときだけ描く(ノートは own、閲覧画面・各ページは書き手が自分のとき)。
 * current が 'friends' のとき、みんなの日記のアイコンが今のページの印を持つ
 */
export function OwnDiaryIcons({ current = false, ...actions }: ComponentProps<typeof OwnDiaryActions> & { current?: boolean }) {
  const { diary, target } = actions;
  return (
    <>
      <FriendsDiariesLink handle={diary.author.handle} date={diary.date} current={current} {...(target === undefined ? {} : { target })} />
      <OwnDiaryActions {...actions} />
    </>
  );
}
