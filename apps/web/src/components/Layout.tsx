import { useEffect, useRef, type FocusEvent, type MouseEvent } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useMe } from './RequireAuth.tsx';
import { revealFieldAboveToolbar } from '../lib/keep-field-visible.ts';
import { UnreadBadge, UnreadProvider } from '../features/reactions/unread.tsx';
import { BellIcon, BookIcon, CalendarIcon, NotebookIcon, PenIcon, PeopleIcon, PersonIcon, SearchIcon, StarIcon } from './icons.tsx';

/** ヘッダーの項目。アイコンだけを表示し、名前は文字で持つ(014 FR-007、FR-007a) */
const HEADER = [
  { to: '/diaries/new', name: '書く', Icon: PenIcon },
  { to: '/calendar', name: 'カレンダー', Icon: CalendarIcon },
  { to: '/favorites', name: 'お気に入り', Icon: StarIcon },
  { to: '/search', name: '検索', Icon: SearchIcon },
  { to: '/profile', name: 'プロフィール', Icon: PersonIcon },
];

/**
 * 画面下部のツールバーの項目(014。ヘッダーには置かない)。
 * 025: 先頭の「自分の日記」のリンク先はログイン中の利用者の handle から作る(URL・クエリ・保存値からは作らない。FR-007)。
 * `end` と `caseSensitive` を付け、`/users/<自分>` の画面だけを現在の画面にする(研究 §2)
 */
const TOOLBAR = [
  { to: '/feed', label: 'みんなの日記', Icon: BookIcon, badge: null, exact: false },
  { to: '/connections', label: 'フォロー', Icon: PeopleIcon, badge: null, exact: false },
  { to: '/reactions', label: '新しい反応', Icon: BellIcon, badge: <UnreadBadge />, exact: false },
];

const DISMISSED = 'data-name-dismissed';

/**
 * アイコンの名前の吹き出しを Esc で消せるようにする(WCAG 1.4.13。research.md §8)。
 * マウスを重ねただけのときはフォーカスがヘッダーにないため、キー入力は画面全体で受ける
 */
function useDismissibleNames() {
  const hoveredRef = useRef<Element | null>(null);

  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      for (const element of [hoveredRef.current, document.activeElement]) {
        if (element?.classList.contains('icon-link')) element.setAttribute(DISMISSED, '');
      }
    };
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('keydown', dismiss);
    };
  }, []);

  return {
    onMouseEnter: (event: MouseEvent) => {
      hoveredRef.current = event.currentTarget;
    },
    onMouseLeave: (event: MouseEvent) => {
      hoveredRef.current = null;
      event.currentTarget.removeAttribute(DISMISSED);
    },
    onBlur: (event: FocusEvent) => {
      event.currentTarget.removeAttribute(DISMISSED);
    },
  };
}

/** 026: 本文の 1 行の入力欄にフォーカスしたとき、ツールバーの裏に隠れていれば、見える位置へ動かす(WebKit。FR-010) */
function useKeepFieldAboveToolbar() {
  useEffect(() => {
    const onFocusIn = (event: FocusEvent | globalThis.FocusEvent) => {
      revealFieldAboveToolbar(event.target);
    };
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
    };
  }, []);
}

/** ログイン後の共通レイアウト */
export function Layout() {
  const nameHandlers = useDismissibleNames();
  useKeepFieldAboveToolbar();
  const me = useMe();
  const items = [{ to: `/users/${me.handle}`, label: '自分の日記', Icon: NotebookIcon, badge: null, exact: true }, ...TOOLBAR];
  return (
    <UnreadProvider>
      <div className="app">
        <header className="app-header">
          <NavLink to="/" className="brand">
            絵日記
          </NavLink>
          <nav aria-label="メイン">
            <ul>
              {HEADER.map(({ to, name, Icon }) => (
                <li key={to}>
                  <NavLink to={to} className="icon-link" {...nameHandlers}>
                    <Icon />
                    <span className="icon-link__name">{name}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        <main className="app-main">
          <Outlet />
        </main>
        {/* 本文の後ろに置く(Tab の順が本文 → ツールバーになる。末尾では本文を隠さない。research.md §5) */}
        <nav aria-label="ツールバー" className="toolbar">
          <ul>
            {items.map(({ to, label, Icon, badge, exact }) => (
              <li key={to}>
                <NavLink to={to} className="toolbar__link" end={exact} caseSensitive={exact}>
                  <Icon />
                  <span className="toolbar__label">{label}</span>
                  {badge}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </UnreadProvider>
  );
}
