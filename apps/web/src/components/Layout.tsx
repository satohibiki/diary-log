import { NavLink, Outlet } from 'react-router';
import { UnreadMark, UnreadProvider } from '../features/reactions/unread.tsx';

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
                <NavLink to="/reactions">
                  新しい反応
                  <UnreadMark />
                </NavLink>
              </li>
              <li>
                <NavLink to="/feed">みんなの日記</NavLink>
              </li>
              <li>
                <NavLink to="/connections">フォロー</NavLink>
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
      </div>
    </UnreadProvider>
  );
}
