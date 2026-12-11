import { useEffect, useRef, type FocusEvent, type MouseEvent } from 'react';
import { NavLink, Outlet } from 'react-router';
import { UnreadBadge, UnreadProvider } from '../features/reactions/unread.tsx';
import { BellIcon, BookIcon, CalendarIcon, PenIcon, PeopleIcon, PersonIcon, SearchIcon, StarIcon } from './icons.tsx';

/** ヘッダーの項目。アイコンだけを表示し、名前は文字で持つ(014 FR-007、FR-007a) */
const HEADER = [
  { to: '/diaries/new', name: '書く', Icon: PenIcon },
  { to: '/calendar', name: 'カレンダー', Icon: CalendarIcon },
  { to: '/favorites', name: 'お気に入り', Icon: StarIcon },
  { to: '/search', name: '検索', Icon: SearchIcon },
  { to: '/profile', name: 'プロフィール', Icon: PersonIcon },
];

/** 画面下部のツールバーの項目(014。ヘッダーには置かない) */
const TOOLBAR = [
  { to: '/feed', label: 'みんなの日記', Icon: BookIcon, badge: null },
  { to: '/connections', label: 'フォロー', Icon: PeopleIcon, badge: null },
  { to: '/reactions', label: '新しい反応', Icon: BellIcon, badge: <UnreadBadge /> },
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

/** ログイン後の共通レイアウト */
export function Layout() {
  const nameHandlers = useDismissibleNames();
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
            {TOOLBAR.map(({ to, label, Icon, badge }) => (
              <li key={to}>
                <NavLink to={to} className="toolbar__link">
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
