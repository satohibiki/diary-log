/**
 * 自分の日記のカードの、押せない「♡ 件数」(020 FR-004a)。本人は自分の日記に「いいね」を付けられないため、記号は ♡ で固定する。
 * ボタンやリンクにせず、読み上げでは「いいね 3件」と伝える
 */
export function LikeCount({ count }: { count: number }) {
  return (
    <span className="like-count">
      <span aria-hidden="true">♡</span>
      <span className="visually-hidden">いいね</span> {count}
      <span className="visually-hidden">件</span>
    </span>
  );
}
