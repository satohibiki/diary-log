// 014: ヘッダーとツールバーのアイコン。このリポジトリで描いた単純な線画で、外部から読み込まない(FR-016、research.md §7)。
// 飾りとして扱い、名前はリンクの文字で伝える。色は文字色に従う(style 属性は使わない)
import type { ReactNode } from 'react';

function Icon({ children, filled = false }: { children: ReactNode; filled?: boolean }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** 書く(ペン) */
export const PenIcon = () => (
  <Icon>
    <path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 3L8 18.5 4 20Z" />
    <path d="M14 6.5l3 3" />
  </Icon>
);

/** カレンダー */
export const CalendarIcon = () => (
  <Icon>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M8 3v4M16 3v4" />
  </Icon>
);

/** お気に入り(閲覧画面の ★ と同じ五角の星)。032: filled で塗りつぶし(登録済み)と線だけ(未登録)を形で区別する */
export const StarIcon = ({ filled = false }: { filled?: boolean }) => (
  <Icon filled={filled}>
    <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9-4.3-4.1 5.9-.8L12 3.5Z" />
  </Icon>
);

/** 「いいね」のハート(044)。filled で塗りつぶし(付けている)と線だけ(付けていない)を形で区別する(StarIcon と同じ作り。FR-002) */
export const HeartIcon = ({ filled = false }: { filled?: boolean }) => (
  <Icon filled={filled}>
    <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2Z" />
  </Icon>
);

/** プロフィール(人) */
export const PersonIcon = () => (
  <Icon>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5" />
  </Icon>
);

/** みんなの日記(開いた本) */
export const BookIcon = () => (
  <Icon>
    <path d="M12 6c-2-1.5-5-2-9-1.5v13.5c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V4.5c-4-.5-7 0-9 1.5Z" />
    <path d="M12 6v13.5" />
  </Icon>
);

/** 自分の日記(リングノート。縦長の表紙と、左端の3つのリングの輪。025) */
export const NotebookIcon = () => (
  <Icon>
    <rect x="6" y="3" width="14" height="18" rx="2" />
    <path d="M3 7h5M3 12h5M3 17h5" />
  </Icon>
);

/** フォロー(2人の人) */
export const PeopleIcon = () => (
  <Icon>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
    <path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4" />
    <path d="M17.5 14.4c2.4.8 4 2.8 4 5.6" />
  </Icon>
);

/** 新しい反応(ベル) */
export const BellIcon = () => (
  <Icon>
    <path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2Z" />
    <path d="M10 21h4" />
  </Icon>
);

/** コメント(吹き出し。020 の日記カード) */
export const CommentIcon = () => (
  <Icon>
    <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />
  </Icon>
);

/** 021: アイコンを登録していない書き手の既定のアイコン(人の形)。画像を取得せず、バンドルの中で描く(FR-006) */
export const DefaultAvatarIcon = () => (
  <svg className="avatar small avatar--default" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <circle cx="12" cy="9" r="4" />
    <path d="M4 22c0-4.4 3.6-7 8-7s8 2.6 8 7Z" />
  </svg>
);

/** 検索(虫眼鏡) */
export const SearchIcon = () => (
  <Icon>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </Icon>
);

/** 027: 左向きの山形の矢印(前のページ) */
export const ArrowLeftIcon = () => (
  <Icon>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);

/** 027: 右向きの山形の矢印(次のページ) */
export const ArrowRightIcon = () => (
  <Icon>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);

/** 028: 表紙へ(縦線 + 左向きの山形)。飾りとして扱い、名前はボタンの aria-label で伝える */
export const ArrowToStartIcon = () => (
  <Icon>
    <path d="M6 5v14" />
    <path d="M18 5l-7 7 7 7" />
  </Icon>
);

/** 028: 裏表紙へ(右向きの山形 + 縦線) */
export const ArrowToEndIcon = () => (
  <Icon>
    <path d="M18 5v14" />
    <path d="M6 5l7 7-7 7" />
  </Icon>
);

/** 032: 削除(ごみ箱。ふた・取っ手・本体・縦線2本) */
export const TrashIcon = () => (
  <Icon>
    <path d="M4 7h16" />
    <path d="M9 7V4.5h6V7" />
    <path d="M6 7l1 13h10l1-13" />
    <path d="M10 11v6M14 11v6" />
  </Icon>
);

/** 032: 共有(上が開いた箱 + 上向きの矢印) */
export const ShareIcon = () => (
  <Icon>
    <path d="M12 15V4" />
    <path d="M8 8l4-4 4 4" />
    <path d="M5 12v7h14v-7" />
  </Icon>
);

/** タグを追加(プラス。037) */
export const PlusIcon = () => (
  <Icon>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
