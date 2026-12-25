import { HeartIcon } from '../../components/icons.tsx';

/**
 * 「ハート + 件数」(044)。付けられる日記では LikeButton の中身、付けられない日記では LikeCount の見える部分として使う。
 * 単独では役割を持たない。ハートは liked で塗りつぶし(付けている)と線だけ(付けていない)を形で区別する(FR-002)。件数は省略しない
 */
export function LikeTally({ liked, count }: { liked: boolean; count: number }) {
  return (
    <>
      <HeartIcon filled={liked} />
      <span className="like-tally__count">{count}</span>
    </>
  );
}

/**
 * 付けられない日記(本人の日記など)の「♡ 件数」(044 FR-004)。操作できない表示で、ボタンにもリンクにもしない(押した結果が日記によって変わらないように。WCAG 3.2.4)。
 * 見える部分は読み上げず、隠し文字で「いいね N件」を伝える(role="img" だと「画像」と読まれるため)
 */
export function LikeCount({ count, target }: { count: number; target?: string }) {
  return (
    <span className="icon-link like-count">
      <span className="like-count__shown" aria-hidden="true">
        <LikeTally liked={false} count={count} />
      </span>
      <span className="visually-hidden">{target === undefined ? `いいね ${String(count)}件` : `いいね ${String(count)}件(${target})`}</span>
    </span>
  );
}
