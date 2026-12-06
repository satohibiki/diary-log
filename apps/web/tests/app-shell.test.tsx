import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Layout } from '../src/components/Layout.tsx';
import { RequireAuth, useMe } from '../src/components/RequireAuth.tsx';
import { ErrorMessage } from '../src/components/ErrorMessage.tsx';
import { ApiError } from '../src/lib/api-client.ts';
import { useUnread } from '../src/features/reactions/unread.tsx';
import { me, mockFetch, renderRoutes } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

function Home() {
  const user = useMe();
  return <p>ようこそ {user.nickname}</p>;
}

function renderGuarded() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/login" element={<p>ログイン画面</p>} />
        <Route
          path="/"
          element={
            <RequireAuth>
              <Home />
            </RequireAuth>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RequireAuth', () => {
  it('shows the page with the signed-in user', async () => {
    mockFetch({ '/api/v1/me': { status: 200, body: me } });
    renderGuarded();
    expect(await screen.findByText('ようこそ ありす')).toBeTruthy();
  });

  it('redirects to the login page when not signed in', async () => {
    mockFetch({ '/api/v1/me': { status: 401, body: { type: 'unauthorized', title: 'ログインが必要です', status: 401 } } });
    renderGuarded();
    expect(await screen.findByText('ログイン画面')).toBeTruthy();
  });

  it('shows the error instead of a blank page when the server fails', async () => {
    mockFetch({ '/api/v1/me': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderGuarded();
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
  });
});

describe('ErrorMessage', () => {
  it('announces the problem title', () => {
    render(<ErrorMessage error={new ApiError(409, { type: 'diary-exists', title: 'その日付の絵日記は既にあります', status: 409 })} />);
    expect(screen.getByRole('alert').textContent).toContain('その日付の絵日記は既にあります');
  });

  it('shows a generic message for unexpected errors', () => {
    render(<ErrorMessage error={new Error('boom')} />);
    expect(screen.getByRole('alert').textContent).toContain('予期しないエラー');
  });

  it('renders nothing without an error', () => {
    const { container } = render(<ErrorMessage error={null} />);
    expect(container.textContent).toBe('');
  });
});

// 010: 共通メニューに「お気に入り」(contracts/ui.md)
describe('Layout menu', () => {
  it('has the favorites link right after the calendar', () => {
    mockFetch({ '/api/v1/me/reactions/unread?limit=1': { status: 200, body: { items: [], nextCursor: null } } });
    render(
      <MemoryRouter initialEntries={['/favorites']}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/favorites" element={<p>本体</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const links = screen.getAllByRole('link', { name: /.+/ }).filter((l) => l.closest('nav'));
    const names = links.map((l) => l.textContent);
    expect(names.indexOf('お気に入り')).toBe(names.indexOf('カレンダー') + 1);
    const favorites = screen.getByRole('link', { name: 'お気に入り' });
    expect(favorites.getAttribute('href')).toBe('/favorites');
    expect(favorites.getAttribute('aria-current')).toBe('page');
  });
});

// 011: 共通メニューの「新しい反応」と未読の印(contracts/ui.md)
describe('Layout menu: new reactions (011)', () => {
  const UNREAD = '/api/v1/me/reactions/unread?limit=1';
  const renderLayout = (extra?: { element: React.ReactNode }) =>
    renderRoutes(
      [
        {
          element: <Layout />,
          children: [
            { path: '/', element: extra?.element ?? <p>本体</p> },
            { path: '/other', element: <p>べつの画面</p> },
          ],
        },
      ],
      ['/'],
    );
  const link = () => screen.getByRole('link', { name: /^新しい反応/ });

  it('always has the link right after the favorites, even with nothing new (US6-8)', async () => {
    mockFetch({ [UNREAD]: { status: 200, body: { items: [], nextCursor: null } } });
    renderLayout();
    await screen.findByText('本体');
    const names = screen.getAllByRole('link', { name: /.+/ }).filter((l) => l.closest('nav')).map((l) => l.textContent);
    expect(names.indexOf('新しい反応')).toBe(names.indexOf('お気に入り') + 1);
    expect(link().getAttribute('href')).toBe('/reactions');
    // 未読がなければ印はない
    expect(link().querySelector('.unread-dot')).toBeNull();
    expect(link().textContent).toBe('新しい反応');
  });

  it('shows a mark and a screen reader text, with no number, when there is something unread (US6-1、FR-014a)', async () => {
    mockFetch({ [UNREAD]: { status: 200, body: { items: [{ date: '2026-12-01' }], nextCursor: null } } });
    renderLayout();
    const marked = await screen.findByRole('link', { name: '新しい反応(新しい反応があります)' });
    const dot = marked.querySelector('.unread-dot');
    expect(dot?.getAttribute('aria-hidden')).toBe('true');
    expect(dot?.textContent).toBe('●');
    expect(marked.textContent).not.toMatch(/\d/);
    expect(marked.querySelector('.visually-hidden')?.textContent).toBe('(新しい反応があります)');
  });

  it('shows a warning mark when the check fails, not a missing mark (憲章 VIII)', async () => {
    mockFetch({ [UNREAD]: { status: 500, body: { type: 'server-error', title: 'x', status: 500 } } });
    renderLayout();
    const failed = await screen.findByRole('link', { name: '新しい反応(新しい反応を確認できませんでした)' });
    expect(failed.querySelector('[aria-hidden="true"]')?.textContent).toBe('!');
  });

  it('checks again on every screen change', async () => {
    let unread = false;
    const calls = mockFetch({ [UNREAD]: () => ({ status: 200, body: { items: unread ? [{ date: '2026-12-01' }] : [], nextCursor: null } }) });
    renderLayout({ element: <Link to="/other">ほかへ</Link> });
    await screen.findByRole('link', { name: '新しい反応' });
    expect(calls).toHaveLength(1);
    unread = true;
    await userEvent.click(screen.getByRole('link', { name: 'ほかへ' }));
    expect(await screen.findByRole('link', { name: '新しい反応(新しい反応があります)' })).toBeTruthy();
    expect(calls).toHaveLength(2);
  });

  it('checks again when a screen asks for it with refresh()', async () => {
    let unread = true;
    const calls = mockFetch({ [UNREAD]: () => ({ status: 200, body: { items: unread ? [{ date: '2026-12-01' }] : [], nextCursor: null } }) });
    function Reader() {
      const { refresh } = useUnread();
      return (
        <button type="button" onClick={() => void refresh()}>
          既読にした
        </button>
      );
    }
    renderLayout({ element: <Reader /> });
    await screen.findByRole('link', { name: '新しい反応(新しい反応があります)' });
    unread = false;
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: '既読にした' }));
    });
    expect(await screen.findByRole('link', { name: '新しい反応' })).toBeTruthy();
    expect(calls).toHaveLength(2);
  });
});
