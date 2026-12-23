import { Link } from 'react-router';
import { CommentIcon } from '../../components/icons.tsx';
import { diaryPath } from '../diary/diary-path.ts';

/**
 * コメントのページ(コメントを読み書きするページ。042)へのリンク。見える文字は吹き出しと件数だけ(039 FR-022。020 FR-005・FR-006 の「コメントを見る」の文字を消した)。
 * 「コメントを見る」は名前(aria-label)と、マウス・キーボードで出す吹き出し(.icon-link__name)で伝える(FR-023・FR-024)。
 * 名前に見える文字(件数)を含める(WCAG 2.5.3)。吹き出しを Esc で消す処理は、行(CardReactions)に付ける。子の順は 吹き出しのアイコン・名前の吹き出し・件数
 */
export function CommentLink({
  handle,
  date,
  count,
  target,
  current = false,
}: {
  handle: string;
  date: string;
  count: number;
  /** 042: 一覧・ノートで、どの日記かを名前に加える。閲覧画面・各ページ(1件の日記)では省略する */
  target?: string;
  /** 042: 今いるのがコメントのページのとき */
  current?: boolean;
}) {
  return (
    <Link
      to={diaryPath(handle, date, 'comments')}
      className="icon-link comment-link"
      aria-label={target === undefined ? `コメントを見る ${String(count)}件` : `コメントを見る ${String(count)}件(${target})`}
      {...(current ? { 'aria-current': 'page' as const } : {})}
    >
      <CommentIcon />
      {/* 名前の吹き出しを件数の前に置く: 吹き出しが見えているときの「コメントを見る 件数」の順が、名前(aria-label)の順と同じになる(WCAG 2.5.3。吹き出しは絶対配置のため、見た目の順は変わらない) */}
      <span className="icon-link__name">コメントを見る</span>
      <span className="comment-link__count">{count}</span>
    </Link>
  );
}
