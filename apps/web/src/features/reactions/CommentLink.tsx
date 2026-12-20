import { Link } from 'react-router';
import { CommentIcon } from '../../components/icons.tsx';

/**
 * 閲覧画面(コメントを読み書きする画面)へのリンク。見える文字は吹き出しと件数だけ(039 FR-022。020 FR-005・FR-006 の「コメントを見る」の文字を消した)。
 * 「コメントを見る」は名前(aria-label)と、マウス・キーボードで出す吹き出し(.icon-link__name)で伝える(FR-023・FR-024)。
 * 名前に見える文字(件数)を含める(WCAG 2.5.3)。吹き出しを Esc で消す処理は、行(CardReactions)に付ける。子の順は 吹き出しのアイコン・名前の吹き出し・件数
 */
export function CommentLink({ handle, date, count, target }: { handle: string; date: string; count: number; target: string }) {
  return (
    <Link to={`/users/${handle}/diaries/${date}`} className="icon-link comment-link" aria-label={`コメントを見る ${count}件(${target})`}>
      <CommentIcon />
      {/* 名前の吹き出しを件数の前に置く: 吹き出しが見えているときの「コメントを見る 件数」の順が、名前(aria-label)の順と同じになる(WCAG 2.5.3。吹き出しは絶対配置のため、見た目の順は変わらない) */}
      <span className="icon-link__name">コメントを見る</span>
      <span className="comment-link__count">{count}</span>
    </Link>
  );
}
