import { NavLink, Outlet } from 'react-router';
import { UnreadBadge, UnreadProvider } from '../features/reactions/unread.tsx';
import { BellIcon, BookIcon, PeopleIcon } from './icons.tsx';

/** 画面下部のツールバーの項目(014。ヘッダーには置かない) */
const TOOLBAR = [
  { to: '/feed', label: 'みんなの日記', Icon: BookIcon, badge: null },
  { to: '/connections', label: 'フォロー', Icon: PeopleIcon, badge: null },
  { to: '/reactions', label: '新しい反応', Icon: BellIcon, badge: <UnreadBadge /> },
];

/** ログイン後の共通レイアウト */
export function Layout() {
  return (
    <UnreadProvider>
      <div className="app">
        <header className="app-header">
          <NavLink to="/" className="brand">
            絵日記
          </NavLink>
          <nav aria-label="メイン">
            <ul>
              <li>
                <NavLink to="/diaries/new">書く</NavLink>
              </li>
              <li>
                <NavLink to="/calendar">カレンダー</NavLink>
              </li>
              <li>
                <NavLink to="/favorites">お気に入り</NavLink>
              </li>
              <li>
                <NavLink to="/profile">プロフィール</NavLink>
              </li>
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
