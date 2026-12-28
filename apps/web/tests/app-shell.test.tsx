import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appRoutes } from '../src/app.tsx';
import { Layout } from '../src/components/Layout.tsx';
import { RequireAuth, useMe } from '../src/components/RequireAuth.tsx';
import { ErrorMessage } from '../src/components/ErrorMessage.tsx';
import { ApiError, setUnauthorizedHandler } from '../src/lib/api-client.ts';
import { useUnread } from '../src/features/reactions/unread.tsx';
import { me, mockFetch, renderRoutes, signedIn, withImplicitMe } from './helpers.ts';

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
  it('has the favorites link right after the calendar', async () => {
    mockFetch({ '/api/v1/me/reactions/unread-count': { status: 200, body: { count: 0 } } });
    render(
      <MemoryRouter initialEntries={['/favorites']}>
        <Routes>
          <Route element={signedIn(<Layout />)}>
            <Route path="/favorites" element={<p>本体</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText('本体');
    const links = screen.getAllByRole('link', { name: /.+/ }).filter((l) => l.closest('nav'));
    const names = links.map((l) => l.textContent);
    expect(names.indexOf('お気に入り')).toBe(names.indexOf('カレンダー') + 1);
    const favorites = screen.getByRole('link', { name: 'お気に入り' });
    expect(favorites.getAttribute('href')).toBe('/favorites');
    expect(favorites.getAttribute('aria-current')).toBe('page');
  });
});

// 022 FR-018: 共通メニューに「検索」(お気に入りの次)
describe('Layout menu: search (022)', () => {
  it('has the search link right after the favorites', async () => {
    mockFetch({ '/api/v1/me/reactions/unread-count': { status: 200, body: { count: 0 } } });
    render(
      <MemoryRouter initialEntries={['/search']}>
        <Routes>
          <Route element={signedIn(<Layout />)}>
            <Route path="/search" element={<p>本体</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText('本体');
    const names = screen.getAllByRole('link', { name: /.+/ }).filter((l) => l.closest('nav')).map((l) => l.textContent);
    expect(names.indexOf('検索')).toBe(names.indexOf('お気に入り') + 1);
    const search = screen.getByRole('link', { name: '検索' });
    expect(search.getAttribute('href')).toBe('/search');
    expect(search.getAttribute('aria-current')).toBe('page');
    expect(search.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});

// 011・014: ツールバーの「新しい反応」と未読の件数(014 contracts/ui.md。011 の未読の印を件数の表示に置き換えた)
describe('Layout menu: new reactions (011)', () => {
  const UNREAD = '/api/v1/me/reactions/unread-count';
  const counted = (count: number) => ({ status: 200, body: { count } });
  const FAILURE = { status: 500, body: { type: 'server-error', title: 'x', status: 500 } };
  const renderLayout = (extra?: { element: React.ReactNode }) =>
    renderRoutes(
      [
        {
          element: signedIn(<Layout />),
          children: [
            { path: '/', element: extra?.element ?? <p>本体</p> },
            { path: '/other', element: <p>べつの画面</p> },
          ],
        },
      ],
      ['/'],
    );
  const link = () => screen.getByRole('link', { name: /^新しい反応/ });
  const badge = () => link().querySelector('.unread-badge');
  const shows = (name: string) => screen.findByRole('link', { name });

  it('always has the link as the fourth item of the toolbar, with no number when there is nothing new (US2-2、FR-003)', async () => {
    const calls = mockFetch({ [UNREAD]: counted(0) });
    renderLayout();
    await screen.findByText('本体');
    await act(() => Promise.resolve());
    expect(calls.map((c) => c.url)).toEqual([UNREAD]);
    const toolbar = screen.getByRole('navigation', { name: 'ツールバー' });
    // 025: 「自分の日記」が先頭に加わり4項目になったため、3番目から4番目に更新。検証している性質(最後に置かれる)は変えない
    expect(within(toolbar).getAllByRole('link')[3]).toBe(link());
    expect(link().getAttribute('href')).toBe('/reactions');
    expect(badge()).toBeNull();
    expect(link().textContent).toBe('新しい反応');
  });

  it('shows the number of unread reactions and reads it after the label (US2-1)', async () => {
    mockFetch({ [UNREAD]: counted(3) });
    renderLayout();
    const marked = await shows('新しい反応 3件');
    expect(badge()?.getAttribute('aria-hidden')).toBe('true');
    expect(badge()?.textContent).toBe('3');
    expect(marked.querySelector('.visually-hidden')?.textContent.trim()).toBe('3件');
  });

  it('shows 99+ from 100 (US2-6)', async () => {
    mockFetch({ [UNREAD]: counted(100) });
    renderLayout();
    await shows('新しい反応 99件以上');
    expect(badge()?.textContent).toBe('99+');
  });

  it('shows a warning mark when the check fails, not a missing mark (US2-9、憲章 VIII)', async () => {
    mockFetch({ [UNREAD]: FAILURE });
    renderLayout();
    await shows('新しい反応 件数を確認できませんでした');
    expect(badge()?.getAttribute('aria-hidden')).toBe('true');
    expect(badge()?.textContent).toBe('!');
    expect(link().textContent).not.toMatch(/\d/);
  });

  it('shows neither a number nor the warning before the first check ends', async () => {
    vi.stubGlobal('fetch', vi.fn(withImplicitMe(() => new Promise<Response>(() => {}))));
    renderLayout();
    await screen.findByText('本体');
    expect(badge()).toBeNull();
    expect(link().textContent).toBe('新しい反応');
  });

  it('drops the previous number when a later check fails (FR-011)', async () => {
    let fail = false;
    mockFetch({ [UNREAD]: () => (fail ? FAILURE : counted(3)) });
    renderLayout({ element: <Link to="/other">ほかへ</Link> });
    await shows('新しい反応 3件');
    fail = true;
    await userEvent.click(screen.getByRole('link', { name: 'ほかへ' }));
    await shows('新しい反応 件数を確認できませんでした');
    expect(badge()?.textContent).toBe('!');
  });

  it('checks again on every screen change', async () => {
    let count = 0;
    const calls = mockFetch({ [UNREAD]: () => counted(count) });
    renderLayout({ element: <Link to="/other">ほかへ</Link> });
    await shows('新しい反応');
    expect(calls).toHaveLength(1);
    count = 2;
    await userEvent.click(screen.getByRole('link', { name: 'ほかへ' }));
    await shows('新しい反応 2件');
    expect(calls).toHaveLength(2);
  });

  function Reader() {
    const { refresh } = useUnread();
    return (
      <button type="button" onClick={() => void refresh()}>
        既読にした
      </button>
    );
  }

  it('checks again when a screen asks for it with refresh()', async () => {
    let count = 1;
    const calls = mockFetch({ [UNREAD]: () => counted(count) });
    renderLayout({ element: <Reader /> });
    await shows('新しい反応 1件');
    count = 0;
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: '既読にした' }));
    });
    await shows('新しい反応');
    expect(calls).toHaveLength(2);
  });

  it('ignores the response of an older request that arrives late', async () => {
    const pending: ((count: number) => void)[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        withImplicitMe(
          () =>
            new Promise<Response>((resolve) => {
              pending.push((count) => {
                resolve(new Response(JSON.stringify({ count }), { status: 200, headers: { 'content-type': 'application/json' } }));
              });
            }),
        ),
      ),
    );
    renderLayout({ element: <Reader /> });
    await userEvent.click(await screen.findByRole('button', { name: '既読にした' }));
    expect(pending).toHaveLength(2);
    await act(async () => {
      pending[1]?.(1);
      await Promise.resolve();
    });
    await shows('新しい反応 1件');
    await act(async () => {
      pending[0]?.(5);
      // 古い応答の本文の読み取りまで進める
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(link().querySelector('.unread-badge')?.textContent).toBe('1');
  });

  it('US2-5: ignores a failure of an older request that arrives late (050)', async () => {
    const pending: { ok: (count: number) => void; fail: () => void }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        withImplicitMe(
          () =>
            new Promise<Response>((resolve) => {
              pending.push({
                ok: (count) => {
                  resolve(new Response(JSON.stringify({ count }), { status: 200, headers: { 'content-type': 'application/json' } }));
                },
                fail: () => {
                  resolve(
                    new Response(JSON.stringify({ type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 }), {
                      status: 500,
                      headers: { 'content-type': 'application/problem+json' },
                    }),
                  );
                },
              });
            }),
        ),
      ),
    );
    renderLayout({ element: <Reader /> });
    await userEvent.click(await screen.findByRole('button', { name: '既読にした' }));
    expect(pending).toHaveLength(2);
    await act(async () => {
      pending[1]?.ok(1);
      await Promise.resolve();
    });
    await shows('新しい反応 1件');
    await act(async () => {
      pending[0]?.fail();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(link().querySelector('.unread-badge')?.textContent).toBe('1');
  });

  it('keeps nothing in the web storage (FR-012)', async () => {
    localStorage.clear();
    sessionStorage.clear();
    mockFetch({ [UNREAD]: counted(3) });
    renderLayout();
    await shows('新しい反応 3件');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

// 014 US1: 画面下部のツールバー(contracts/ui.md)
describe('Layout toolbar (014 US1)', () => {
  const NOTHING = { '/api/v1/me/reactions/unread-count': { status: 200, body: { count: 0 } } };
  const renderAt = (path: string) => {
    mockFetch(NOTHING);
    return renderRoutes([{ element: signedIn(<Layout />), children: [{ path: '*', element: <p>本体</p> }] }], [path]);
  };
  const toolbar = () => screen.getByRole('navigation', { name: 'ツールバー' });
  const toolbarLinks = () => within(toolbar()).getAllByRole('link');

  // 025: FR-001 で「自分の日記」が先頭に加わり4項目になったため、期待値を4項目に更新(順序とリンク先を同じ厳しさで確かめる)
  it('has exactly my diary, the feed, the connections and the new reactions, in this order (025 US1-1、FR-001)', async () => {
    renderAt('/calendar');
    await screen.findByText('本体');
    expect(toolbarLinks().map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['自分の日記', '/users/alice'],
      ['みんなの日記', '/feed'],
      ['フォロー', '/connections'],
      ['新しい反応', '/reactions'],
    ]);
  });

  it('has the my diary link in the toolbar and not in the header, with an icon and a label (025 FR-001、FR-002)', async () => {
    renderAt('/calendar');
    await screen.findByText('本体');
    const mine = within(toolbar()).getByRole('link', { name: '自分の日記' });
    expect(mine.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(mine.querySelector('svg')?.getAttribute('style')).toBeNull();
    expect(mine.querySelector('.toolbar__label')?.textContent).toBe('自分の日記');
    const main = screen.getByRole('navigation', { name: 'メイン' });
    const hrefs = within(main).getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(hrefs).not.toContain('/users/alice');
  });

  // 025 contracts/ui.md「現在の画面」の表
  it.each([
    ['/users/alice', [true, false, false, false]],
    ['/users/alice?date=2026-01-02', [true, false, false, false]],
    ['/users/alice/diaries/2026-01-02', [false, false, false, false]],
    ['/users/bob', [false, false, false, false]],
    ['/users/ALICE', [false, false, false, false]],
    ['/calendar', [false, false, false, false]],
    ['/feed', [false, true, false, false]],
  ])('marks the current screen on %s (025 US1-3、US1-4、FR-003)', async (path, current) => {
    renderAt(path);
    await screen.findByText('本体');
    expect(toolbarLinks().map((l) => l.getAttribute('aria-current') === 'page')).toEqual(current);
    for (const l of toolbarLinks()) expect([null, 'page']).toContain(l.getAttribute('aria-current'));
  });

  it('no longer has those three links in the header (US1-7、FR-003)', async () => {
    renderAt('/calendar');
    await screen.findByText('本体');
    const main = screen.getByRole('navigation', { name: 'メイン' });
    const hrefs = within(main).getAllByRole('link').map((l) => l.getAttribute('href'));
    for (const href of ['/feed', '/connections', '/reactions']) expect(hrefs).not.toContain(href);
  });

  it('draws each item with a decorative inline icon above a text label, with no style attribute (FR-016)', async () => {
    renderAt('/calendar');
    await screen.findByText('本体');
    for (const item of toolbarLinks()) {
      const svg = item.querySelector('svg');
      expect(svg?.getAttribute('aria-hidden')).toBe('true');
      expect(svg?.getAttribute('focusable')).toBe('false');
      expect(item.querySelector('.toolbar__label')?.textContent).toBeTruthy();
    }
    expect(toolbar().querySelectorAll('svg [style], svg[style]')).toHaveLength(0);
  });

  it('marks the current screen with aria-current (US1-4、FR-013)', async () => {
    renderAt('/feed');
    await screen.findByText('本体');
    // 025: 4項目になったため配列を4つに更新(「みんなの日記」は2番目)。検証している性質は変えない
    expect(toolbarLinks().map((l) => l.getAttribute('aria-current'))).toEqual([null, 'page', null, null]);
  });

  it('comes after the main content, so Tab reaches it last', async () => {
    renderAt('/calendar');
    await screen.findByText('本体');
    expect(screen.getByRole('main').compareDocumentPosition(toolbar()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(['/login', '/signup', '/recover', '/privacy'])('is not on %s, which is opened without signing in (US1-8)', async (path) => {
    mockFetch({});
    renderRoutes(appRoutes, [path]);
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'ツールバー' })).toBeNull();
  });
});

// 014 US3: ヘッダーのアイコンのリンク(contracts/ui.md、research.md §8)
describe('Layout header icons (014 US3)', () => {
  const renderAt = async (path: string) => {
    mockFetch({ '/api/v1/me/reactions/unread-count': { status: 200, body: { count: 0 } } });
    renderRoutes([{ element: signedIn(<Layout />), children: [{ path: '*', element: <p>本体</p> }] }], [path]);
    await screen.findByText('本体');
  };
  const header = () => screen.getByRole('banner');
  const menu = () => within(screen.getByRole('navigation', { name: 'メイン' })).getAllByRole('link');
  const calendar = () => screen.getByRole('link', { name: 'カレンダー' });
  const dismissed = () => calendar().hasAttribute('data-name-dismissed');

  it('has the logo and exactly five links, in this order (US3-1、US3-2、FR-007)', async () => {
    await renderAt('/calendar');
    expect(within(header()).getByRole('link', { name: '絵日記' }).getAttribute('href')).toBe('/');
    // 022 FR-018: 「お気に入り」の次に「検索」を加えた
    expect(within(header()).getAllByRole('link')).toHaveLength(6);
    expect(menu().map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['書く', '/diaries/new'],
      ['カレンダー', '/calendar'],
      ['お気に入り', '/favorites'],
      ['検索', '/search'],
      ['プロフィール', '/profile'],
    ]);
  });

  it('draws a decorative icon and takes the name from a text, not from title or aria-label (US3-4、FR-007a)', async () => {
    await renderAt('/calendar');
    for (const item of menu()) {
      const svg = item.querySelector('svg');
      expect(svg?.getAttribute('aria-hidden')).toBe('true');
      expect(svg?.getAttribute('focusable')).toBe('false');
      expect(item.querySelector('.icon-link__name')?.textContent).toBe(item.textContent);
      expect(item.hasAttribute('title')).toBe(false);
      expect(item.hasAttribute('aria-label')).toBe(false);
    }
  });

  it('hides the shown name with Escape while focused, until the focus leaves (WCAG 1.4.13)', async () => {
    await renderAt('/calendar');
    act(() => {
      calendar().focus();
    });
    expect(dismissed()).toBe(false);
    await userEvent.keyboard('{Escape}');
    expect(dismissed()).toBe(true);
    act(() => {
      calendar().blur();
    });
    expect(dismissed()).toBe(false);
  });

  it('hides the shown name with Escape while hovered, until the pointer leaves (WCAG 1.4.13)', async () => {
    await renderAt('/calendar');
    await userEvent.hover(calendar());
    await userEvent.keyboard('{Escape}');
    expect(dismissed()).toBe(true);
    await userEvent.unhover(calendar());
    expect(dismissed()).toBe(false);
  });

  it('marks the current screen with aria-current (US3-5、FR-013)', async () => {
    await renderAt('/calendar');
    expect(menu().map((l) => l.getAttribute('aria-current'))).toEqual([null, 'page', null, null, null]);
  });
});

// 016: アプリ全体の結線で、401 の扱いを確かめる。画面だけを描画するテストには UnauthorizedRedirect がない
describe('401 on a signed-in screen (016)', () => {
  const problem401 = (type: string) => ({ status: 401, body: { type, title: 'x', status: 401 } });

  // UnauthorizedRedirect は window.location で公開ページかを判定するため、メモリルーターの場所と合わせる
  beforeEach(() => {
    window.history.replaceState(null, '', '/settings/security');
  });
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    setUnauthorizedHandler(() => undefined);
  });

  async function renderSecuritySettings(replies: Parameters<typeof mockFetch>[0]) {
    mockFetch({
      '/api/v1/me': { status: 200, body: { ...me, hasPassword: true } },
      '/api/v1/me/passkeys': { status: 200, body: [] },
      '/api/v1/me/reactions/unread-count': { status: 200, body: { count: 0 } },
      ...replies,
    });
    const view = renderRoutes(appRoutes, ['/settings/security']);
    await screen.findByLabelText('新しいメールアドレス');
    return view;
  }

  async function confirmIdentity() {
    await userEvent.type(screen.getByLabelText('新しいメールアドレス'), 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: '確認メールを送る' }));
    const dialog = await screen.findByRole('dialog', { name: '本人確認' });
    await userEvent.type(within(dialog).getByLabelText('パスワード'), 'wrong horse battery staple');
    await userEvent.click(within(dialog).getByRole('button', { name: '確認する' }));
    return dialog;
  }

  it('stays on the screen and shows the failure for a wrong password', async () => {
    const { router } = await renderSecuritySettings({
      'POST /api/v1/auth/step-up/password': problem401('authentication-failed'),
    });
    const dialog = await confirmIdentity();
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/settings/security');
  });

  // US5-1、US5-2、SC-004: 本当にログインが切れていれば、正しい入力でもログイン画面へ移る
  it.each([
    [
      'the identity check',
      { 'POST /api/v1/auth/step-up/password': problem401('unauthorized') },
      confirmIdentity,
    ],
    [
      'the password change',
      { 'PUT /api/v1/me/password': problem401('unauthorized') },
      async () => {
        await userEvent.type(screen.getByLabelText('現在のパスワード'), 'correct horse battery staple');
        await userEvent.type(screen.getByLabelText('新しいパスワード'), 'a brand new passphrase 2026');
        await userEvent.type(screen.getByLabelText('新しいパスワード(確認)'), 'a brand new passphrase 2026');
        await userEvent.click(screen.getByRole('button', { name: 'パスワードを変更' }));
      },
    ],
    [
      'the one-time password of the email change',
      {
        'POST /api/v1/auth/step-up/password': { status: 204 },
        'POST /api/v1/me/email-change/start': { status: 202 },
        'POST /api/v1/me/email-change/verify': problem401('unauthorized'),
      },
      async () => {
        await confirmIdentity();
        await userEvent.type(await screen.findByLabelText('ワンタイムパスワード'), '12345678');
        await userEvent.click(screen.getByRole('button', { name: 'メールアドレスを変更' }));
      },
    ],
  ])('moves to the login page when the session is gone at %s', async (_, replies, submit) => {
    const { router } = await renderSecuritySettings(replies);
    await submit();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
  });
});
