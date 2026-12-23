import { Link } from 'react-router';
import { BookIcon } from '../../components/icons.tsx';
import { diaryPath } from '../diary/diary-path.ts';

/**
 * 「みんなの日記」のアイコン(042)。その日付のみんなの日記のページへのリンクで、handle は常に本人。
 * 件数・未読の印は出さない(FR-003)。アイコンは下部メニューと同じ開いた本(インライン SVG。FR-022)。
 * 名前は読み上げ用の文字で持ち、マウス・フォーカスで吹き出しに出す(.icon-link__name)。target があるとき、名前に対象の日記を含める
 */
export function FriendsDiariesLink({ handle, date, target, current = false }: { handle: string; date: string; target?: string; current?: boolean }) {
  return (
    <Link to={diaryPath(handle, date, 'friends')} className="icon-link friends-link" {...(current ? { 'aria-current': 'page' as const } : {})}>
      <BookIcon />
      <span className="icon-link__name">みんなの日記を見る</span>
      {target !== undefined && <span className="visually-hidden">({target})</span>}
    </Link>
  );
}
