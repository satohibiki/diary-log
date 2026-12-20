import { Link } from 'react-router';
import { CommentIcon } from '../../components/icons.tsx';

/**
 * 閲覧画面(コメントを読み書きする画面)へのリンク。見える文字は吹き出しと件数だけ(039 FR-022。020 FR-005・FR-006 の「コメントを見る」の文字を消した)。
 * 「コメントを見る」は名前(aria-label)と、マウス・キーボードで出す吹き出し(.icon-link__name)で伝える(FR-023・FR-024)。
 * 名前に見える文字(件数)を含める(WCAG 2.5.3)。吹き出しを Esc で消す処理は、行(CardReactions)に付ける
 */
export function CommentLink({ handle, date, count, target }: { handle: string; date: string; count: number; target: string }) {
  return (
    <Link to={`/users/${handle}/diaries/${date}`} className="icon-link comment-link" aria-label={`コメントを見る ${count}件(${target})`}>
      <CommentIcon />
      <span className="comment-link__count">{count}</span>
      <span className="icon-link__name">コメントを見る</span>
    </Link>
  );
}
