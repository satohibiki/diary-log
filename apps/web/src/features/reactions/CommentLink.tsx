import { Link } from 'react-router';
import { CommentIcon } from '../../components/icons.tsx';

/** 閲覧画面(コメントを読み書きする画面)へのリンク。吹き出し・「コメントを見る」・コメントの件数の順に示す(020 FR-005・FR-006) */
export function CommentLink({ handle, date, count, target }: { handle: string; date: string; count: number; target: string }) {
  return (
    // 見える文字(コメントを見る、件数)を名前に含める(WCAG 2.5.3)
    <Link to={`/users/${handle}/diaries/${date}`} aria-label={`コメントを見る ${count}件(${target})`}>
      <CommentIcon /> コメントを見る {count}
    </Link>
  );
}
