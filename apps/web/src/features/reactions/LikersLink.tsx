import { Link } from 'react-router';
import { diaryPath } from '../diary/diary-path.ts';

/**
 * 「いいねした人」のリンク(044。042 の LikeLink を置き換える)。「いいね」のページ(いいねした人の一覧)へ移る文字のリンクで、
 * 「♥ 件数」(押すと付け外し)とは別の操作として、見た目も文字で見分けられるようにする(FR-005)。
 * 名前(aria-label)は「いいねした人を見る N件」で、見える文字「いいねした人」で始まる(WCAG 2.5.3)。出す条件は CardReactions が決める
 */
export function LikersLink({
  handle,
  date,
  count,
  target,
  current = false,
}: {
  handle: string;
  date: string;
  count: number;
  /** 一覧・ノートで、どの日記かを名前に加える。閲覧画面・各ページ(1件の日記)では省略する */
  target?: string;
  /** 今いるのが「いいね」のページのとき */
  current?: boolean;
}) {
  return (
    <Link
      to={diaryPath(handle, date, 'likes')}
      className="likers-link"
      aria-label={target === undefined ? `いいねした人を見る ${String(count)}件` : `いいねした人を見る ${String(count)}件(${target})`}
      {...(current ? { 'aria-current': 'page' as const } : {})}
    >
      いいねした人
    </Link>
  );
}
