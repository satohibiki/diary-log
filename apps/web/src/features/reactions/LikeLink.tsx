import { Link } from 'react-router';
import { diaryPath } from '../diary/diary-path.ts';

/**
 * 「いいね」のページへのリンク(042)。「押すと付ける」(LikeButton)と「押すと一覧へ移る」を1つの操作に混ぜないため、別の部品にした。
 * 見える文字は件数(showSymbol のときは ♡ と件数)だけ。名前(aria-label)は「いいねを見る N件」で、見える文字(件数)を含める(WCAG 2.5.3)。
 * 名前はマウス・キーボードで吹き出し(.icon-link__name)にも出す。吹き出しを Esc で消す処理は、行(CardReactions)に付ける。
 * 子の順は 記号・名前の吹き出し・件数(CommentLink と同じ。吹き出しは絶対配置で、見た目の順は変わらない)
 */
export function LikeLink({
  handle,
  date,
  count,
  target,
  showSymbol,
  current = false,
}: {
  handle: string;
  date: string;
  count: number;
  /** 一覧・ノートで、どの日記かを名前に加える。閲覧画面・各ページ(1件の日記)では省略する */
  target?: string;
  /** 付けられない日記(本人の日記など)では、♡ と件数を見せる。付けられる日記では、♡ は隣のボタンが見せるため件数だけ */
  showSymbol: boolean;
  /** 今いるのが「いいね」のページのとき */
  current?: boolean;
}) {
  return (
    <Link
      to={diaryPath(handle, date, 'likes')}
      className="icon-link like-link"
      aria-label={target === undefined ? `いいねを見る ${String(count)}件` : `いいねを見る ${String(count)}件(${target})`}
      {...(current ? { 'aria-current': 'page' as const } : {})}
    >
      {showSymbol && <span aria-hidden="true">♡</span>}
      <span className="icon-link__name">いいねを見る</span>
      <span className="like-link__count">{count}</span>
    </Link>
  );
}
