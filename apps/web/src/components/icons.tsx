// 014: ヘッダーとツールバーのアイコン。このリポジトリで描いた単純な線画で、外部から読み込まない(FR-016、research.md §7)。
// 飾りとして扱い、名前はリンクの文字で伝える。色は文字色に従う(style 属性は使わない)
import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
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

/** みんなの日記(開いた本) */
export const BookIcon = () => (
  <Icon>
    <path d="M12 6c-2-1.5-5-2-9-1.5v13.5c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V4.5c-4-.5-7 0-9 1.5Z" />
    <path d="M12 6v13.5" />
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
