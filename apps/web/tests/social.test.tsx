import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiaryList } from '../src/features/social/DiaryList.tsx';
import { ConnectionsPage } from '../src/features/social/ConnectionsPage.tsx';
import { FeedPage } from '../src/features/social/FeedPage.tsx';
import { UserPage } from '../src/features/social/UserPage.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { me, mockFetch } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const author = { handle: 'carol', nickname: 'きゃろる', hasAvatar: false };
const diary = (date: string, body: string, favorite = false) => ({ date, style: 'picture', body, weather: 'sunny', imageUrl: `/img/${date}`, author, favorite });

// 012: 一覧の「いいね」(liked・canLike は閲覧者自身の状態だけ)
// 020: 件数(閲覧者に見える「いいね」・コメントの数)
const listed = (date: string, body: string, liked = false, canLike = true, likeCount = liked ? 1 : 0, commentCount = 0) => ({
  ...diary(date, body),
  liked,
  canLike,
  likeCount,
  commentCount,
});
function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/feed" element={<FeedPage />} />
        <Route path="/connections" element={<ConnectionsPage />} />
        <Route path="/users/:handle" element={<UserPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const emptyLists = {
  '/api/v1/me/following': { status: 200, body: { approved: [], pending: [] } },
  '/api/v1/me/followers': { status: 200, body: { approved: [], pending: [] } },
  '/api/v1/me/blocks': { status: 200, body: [] },
};

describe('FeedPage', () => {
  // 008 US3-5: 一覧でも各スタイルの見た目で表示する
  it('shows each diary style in its own layout', async () => {
    mockFetch({
      '/api/v1/feed': {
        status: 200,
        body: {
          items: [
            { date: '2026-11-03', style: 'line', body: 'いちぎょう', weather: null, imageUrl: null, author },
            { date: '2026-11-02', style: 'text', body: 'てきすと', weather: 'rainy', imageUrl: null, author },
            diary('2026-11-01', 'えにっき'),
          ],
          nextCursor: null,
        },
      },
    });
    const { container } = renderAt('/feed');
    expect(await screen.findByText('いちぎょう')).toBeTruthy();
    const pages = [...container.querySelectorAll('article.diary-page')];
    expect(pages).toHaveLength(3);
    expect(pages[0]?.classList.contains('diary-page--line')).toBe(true);
    expect(pages[0]?.querySelector('img')).toBeNull();
    expect(pages[1]?.querySelector('img')).toBeNull();
    expect(pages[1]?.querySelector('figure')).toBeNull();
    expect(pages[2]?.querySelector('figure img')).not.toBeNull();
  });


  it('shows followed users’ diaries and loads more with the cursor', async () => {
    mockFetch({
      '/api/v1/feed': { status: 200, body: { items: [diary('2026-11-03', 'みっかめ')], nextCursor: 'abc' } },
      '/api/v1/feed?cursor=abc': { status: 200, body: { items: [diary('2026-11-01', 'ついたち')], nextCursor: null } },
    });
    renderAt('/feed');
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(screen.getAllByText('きゃろる').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(await screen.findByText('ついたち')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'もっと見る' })).toBeNull();
  });

  // 012 FR-003: みんなの日記の各項目に、閲覧画面を開くリンクがある(名前にニックネームと日付を含む)
  it('shows an open-diary link to the view screen on each feed item (FR-003、US2-1、US2-3)', async () => {
    mockFetch({ '/api/v1/feed': { status: 200, body: { items: [listed('2026-11-03', 'みっかめ'), listed('2026-11-02', 'ふつかめ')], nextCursor: null } } });
    renderAt('/feed');
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /^この日記を開く/ });
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/users/carol/diaries/2026-11-03', '/users/carol/diaries/2026-11-02']);
    expect(links[0]?.textContent).toBe('この日記を開く');
    expect(links[0]?.getAttribute('aria-label')).toBe(`この日記を開く(きゃろるさんの${formatJapaneseDate('2026-11-03')}の日記)`);
  });

  // 010 US4-3: フォロワーには相手のお気に入りの星マークだけが見え、切り替えボタンはない
  it('shows a star on a followed user’s favorite diary and no toggle button', async () => {
    mockFetch({
      '/api/v1/feed': {
        status: 200,
        body: { items: [diary('2026-11-03', 'おきにいり', true), diary('2026-11-02', 'ふつう')], nextCursor: null },
      },
    });
    const { container } = renderAt('/feed');
    expect(await screen.findByText('おきにいり')).toBeTruthy();
    expect(screen.getAllByRole('img', { name: 'お気に入り' })).toHaveLength(1);
    const pages = [...container.querySelectorAll('article.diary-page')];
    expect(pages[0]?.querySelector('.favorite-star')).not.toBeNull();
    expect(pages[1]?.querySelector('.favorite-star')).toBeNull();
    expect(screen.queryByRole('button', { name: 'お気に入り' })).toBeNull();
  });

  it('explains what to do when the feed is empty', async () => {
    mockFetch({ '/api/v1/feed': { status: 200, body: { items: [], nextCursor: null } } });
    renderAt('/feed');
    expect(await screen.findByText(/まだ読める絵日記がありません/)).toBeTruthy();
  });

  it('shows an error instead of an empty list', async () => {
    mockFetch({ '/api/v1/feed': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderAt('/feed');
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
  });
});

describe('ConnectionsPage', () => {
  it('finds a user by exact ID and sends a follow request', async () => {
    const calls = mockFetch({
      ...emptyLists,
      '/api/v1/users/carol': { status: 200, body: { ...author, nickname: '<i>きゃろる</i>' } },
      'POST /api/v1/users/carol/follow': { status: 202 },
    });
    const { container } = renderAt('/connections');
    await userEvent.type(screen.getByLabelText('ID で検索'), 'carol');
    await userEvent.click(screen.getByRole('button', { name: '検索' }));
    expect(await screen.findByText('<i>きゃろる</i>')).toBeTruthy();
    expect(container.querySelector('i')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'フォローを申請' }));
    expect(await screen.findByText(/申請しました/)).toBeTruthy();
    expect(calls.some((c) => c.url === '/api/v1/users/carol/follow' && c.init?.method === 'POST')).toBe(true);
  });

  it('shows "not found" for unknown IDs', async () => {
    mockFetch({ ...emptyLists, '/api/v1/users/nobody': { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } } });
    renderAt('/connections');
    await userEvent.type(screen.getByLabelText('ID で検索'), 'nobody');
    await userEvent.click(screen.getByRole('button', { name: '検索' }));
    expect((await screen.findByRole('alert')).textContent).toContain('見つかりません');
  });

  it('approves and rejects incoming requests', async () => {
    const calls = mockFetch({
      ...emptyLists,
      '/api/v1/me/followers': { status: 200, body: { approved: [], pending: [author, { handle: 'dave', nickname: 'でいぶ', hasAvatar: false }] } },
      'POST /api/v1/me/followers/carol/approve': { status: 204 },
      'DELETE /api/v1/me/followers/dave': { status: 204 },
    });
    renderAt('/connections');
    const requests = await screen.findByRole('region', { name: '承認待ちの申請' });
    const carol = within(requests).getByText('きゃろる').closest('li');
    const dave = within(requests).getByText('でいぶ').closest('li');
    if (!carol || !dave) throw new Error('li がありません');
    await userEvent.click(within(carol).getByRole('button', { name: '承認' }));
    await userEvent.click(within(dave).getByRole('button', { name: '拒否' }));
    const urls = calls.map((c) => `${c.init?.method ?? 'GET'} ${c.url}`);
    expect(urls).toContain('POST /api/v1/me/followers/carol/approve');
    expect(urls).toContain('DELETE /api/v1/me/followers/dave');
  });

  it('blocks a follower after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockFetch({
      ...emptyLists,
      '/api/v1/me/followers': { status: 200, body: { approved: [author], pending: [] } },
      'PUT /api/v1/me/blocks/carol': { status: 204 },
    });
    renderAt('/connections');
    const followers = await screen.findByRole('region', { name: 'フォロワー' });
    await userEvent.click(within(followers).getByRole('button', { name: 'ブロック' }));
    expect(calls.some((c) => c.url === '/api/v1/me/blocks/carol' && c.init?.method === 'PUT')).toBe(true);
  });
});

describe('UserPage', () => {
  it('lists the user’s diaries when allowed', async () => {
    mockFetch({
      '/api/v1/users/carol': { status: 200, body: author },
      '/api/v1/users/carol/diaries': { status: 200, body: { items: [diary('2026-11-01', 'ついたち')], nextCursor: null } },
    });
    renderAt('/users/carol');
    expect(await screen.findByRole('heading', { name: 'きゃろる' })).toBeTruthy();
    expect(await screen.findByText('ついたち')).toBeTruthy();
  });

  it('shows an open-diary link on the user page, also for one’s own diaries (FR-003、US2-1、US2-5)', async () => {
    mockFetch({
      '/api/v1/users/carol': { status: 200, body: author },
      '/api/v1/users/carol/diaries': { status: 200, body: { items: [listed('2026-11-01', 'ついたち', false, false)], nextCursor: null } },
    });
    renderAt('/users/carol');
    expect(await screen.findByText('ついたち')).toBeTruthy();
    const link = screen.getByRole('link', { name: /^この日記を開く/ });
    expect(link.getAttribute('href')).toBe('/users/carol/diaries/2026-11-01');
    expect(link.textContent).toBe('この日記を開く');
    expect(link.getAttribute('aria-label')).toBe(`この日記を開く(きゃろるさんの${formatJapaneseDate('2026-11-01')}の日記)`);
  });

  it('moves to the view screen route when the link is chosen (US2-1)', async () => {
    mockFetch({ '/api/v1/feed': { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: null } } });
    render(
      <MemoryRouter initialEntries={['/feed']}>
        <Routes>
          <Route path="/feed" element={<FeedPage />} />
          <Route path="/users/:handle/diaries/:date" element={<p>閲覧画面</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('link', { name: /^この日記を開く/ }));
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
  });

  it('explains that diaries are visible only after approval', async () => {
    mockFetch({
      '/api/v1/users/carol': { status: 200, body: author },
      '/api/v1/users/carol/diaries': { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } },
    });
    renderAt('/users/carol');
    expect(await screen.findByText(/承認されると/)).toBeTruthy();
  });
});

/** 件数は問わない一覧の「いいね」ボタンの名前 */
const likeName = (date: string) => new RegExp(`^いいね \\d+件\\(きゃろるさんの${formatJapaneseDate(date).replace(/[()]/g, '\\$&')}の日記\\)$`);
const likePath = (date: string) => `/api/v1/users/carol/diaries/${date}/like`;
const tooMany = { status: 429, body: { type: 'too-many-requests', title: '試行回数が上限に達しました。', status: 429 } };

describe('likes on the lists (012)', () => {
  it('shows the count of each item and replaces it with the response only after success (020 US1-1〜3、FR-009)', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockFetch({
      '/api/v1/feed': { status: 200, body: { items: [listed('2026-11-03', 'みっかめ', false, true, 1)], nextCursor: 'abc' } },
      '/api/v1/feed?cursor=abc': { status: 200, body: { items: [listed('2026-11-01', 'ついたち', false, true, 7)], nextCursor: null } },
      // 他の人の操作を含むため、前の件数 + 1 とは違う値を返す
      [`PUT ${likePath('2026-11-03')}`]: { status: 200, body: { liked: true, likeCount: 5 } },
    });
    const mocked = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') await gate;
      return mocked(input, init);
    });
    renderAt('/feed');
    await userEvent.click(await screen.findByRole('button', { name: 'もっと見る' }));
    expect(await screen.findByText('ついたち')).toBeTruthy();
    const first = () => screen.getByRole('button', { name: likeName('2026-11-03') });
    const other = () => screen.getByRole('button', { name: likeName('2026-11-01') });
    expect(first().textContent).toBe('♡ 1');
    expect(other().textContent).toBe('♡ 7');
    await userEvent.click(first());
    expect(first().textContent).toBe('♡ 1');
    expect(first().getAttribute('aria-pressed')).toBe('false');
    release();
    await waitFor(() => {
      expect(first().textContent).toBe('♥ 5');
    });
    expect(first().getAttribute('aria-pressed')).toBe('true');
    expect(other().textContent).toBe('♡ 7');
    expect(other().getAttribute('aria-pressed')).toBe('false');
  });

  it('shows a named toggle on the feed for likable items and sends the opposite state (US1-1、US1-2)', async () => {
    const calls = mockFetch({
      '/api/v1/feed': { status: 200, body: { items: [listed('2026-11-03', 'みっかめ'), listed('2026-11-02', 'ふつかめ', true)], nextCursor: null } },
      [`PUT ${likePath('2026-11-03')}`]: { status: 200, body: { liked: true, likeCount: 1 } },
    });
    renderAt('/feed');
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    const first = screen.getByRole('button', { name: likeName('2026-11-03') });
    expect(first.getAttribute('aria-pressed')).toBe('false');
    expect(first.textContent).toBe('♡ 0');
    expect(screen.getByRole('button', { name: likeName('2026-11-02') }).getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(first);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: likeName('2026-11-03') }).getAttribute('aria-pressed')).toBe('true');
    });
    const put = calls.find((c) => c.init?.method === 'PUT');
    expect(put?.url).toBe(likePath('2026-11-03'));
    expect(JSON.parse(put?.init?.body as string)).toEqual({ liked: true });
    // 他の項目は変わらない
    expect(screen.getByRole('button', { name: likeName('2026-11-02') }).getAttribute('aria-pressed')).toBe('true');
  });

  it.each([
    ['a server error', { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } }, 'サーバーでエラーが発生しました'],
    ['too many requests', tooMany, '操作が多すぎます。しばらく待ってから再度お試しください'],
  ])('keeps the state and shows an alert on %s (FR-007、SC-008)', async (_name, reply, message) => {
    mockFetch({
      '/api/v1/feed': { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: null } },
      [`PUT ${likePath('2026-11-03')}`]: reply,
    });
    renderAt('/feed');
    await userEvent.click(await screen.findByRole('button', { name: likeName('2026-11-03') }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.getByRole('button', { name: likeName('2026-11-03') }).getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the state and shows an alert when the connection is lost (FR-007)', async () => {
    const calls = mockFetch({ '/api/v1/feed': { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: null } } });
    renderAt('/feed');
    const button = await screen.findByRole('button', { name: likeName('2026-11-03') });
    expect(calls).toHaveLength(1);
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    await userEvent.click(button);
    expect((await screen.findByRole('alert')).textContent).toContain('インターネットに接続できません');
    expect(screen.getByRole('button', { name: likeName('2026-11-03') }).getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the toggled state after loading more (FR-008)', async () => {
    mockFetch({
      '/api/v1/feed': { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: 'abc' } },
      '/api/v1/feed?cursor=abc': { status: 200, body: { items: [listed('2026-11-01', 'ついたち')], nextCursor: null } },
      [`PUT ${likePath('2026-11-03')}`]: { status: 200, body: { liked: true, likeCount: 1 } },
    });
    renderAt('/feed');
    await userEvent.click(await screen.findByRole('button', { name: likeName('2026-11-03') }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: likeName('2026-11-03') }).getAttribute('aria-pressed')).toBe('true');
    });
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(await screen.findByText('ついたち')).toBeTruthy();
    expect(screen.getByRole('button', { name: likeName('2026-11-03') }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: likeName('2026-11-01') }).getAttribute('aria-pressed')).toBe('false');
  });

  it('toggles on the user page too, and shows no toggle for items with canLike false (US1-3、US1-8)', async () => {
    mockFetch({
      '/api/v1/users/carol': { status: 200, body: author },
      '/api/v1/users/carol/diaries': {
        status: 200,
        body: { items: [listed('2026-11-02', 'ふつかめ'), listed('2026-11-01', 'ついたち', false, false)], nextCursor: null },
      },
      [`PUT ${likePath('2026-11-02')}`]: { status: 200, body: { liked: true, likeCount: 1 } },
    });
    renderAt('/users/carol');
    expect(await screen.findByText('ついたち')).toBeTruthy();
    expect(screen.queryByRole('button', { name: likeName('2026-11-01') })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^いいね/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: likeName('2026-11-02') }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: likeName('2026-11-02') }).getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('shows no counts, writers, comments or read calls on the list (FR-004、FR-006)', async () => {
    const calls = mockFetch({
      '/api/v1/feed': { status: 200, body: { items: [listed('2026-11-03', 'みっかめ', true)], nextCursor: null } },
    });
    renderAt('/feed');
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'コメント' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d+\s*(件|人)/);
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/feed']);
    expect(calls.some((c) => c.url.includes('/reactions/read'))).toBe(false);
  });

  // US3-2: 一覧を開いた後に権限がなくなった日記への「いいね」は、見つからないエラーになり、状態は変わらない
  it('shows not-found and keeps the state when the like is rejected with 404 (US3-2)', async () => {
    mockFetch({
      '/api/v1/feed': { status: 200, body: { items: [listed('2026-11-03', 'みっかめ', true)], nextCursor: null } },
      [`PUT ${likePath('2026-11-03')}`]: { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } },
    });
    renderAt('/feed');
    await userEvent.click(await screen.findByRole('button', { name: likeName('2026-11-03') }));
    expect((await screen.findByRole('alert')).textContent).toBe('見つかりません');
    expect(screen.getByRole('button', { name: likeName('2026-11-03') }).getAttribute('aria-pressed')).toBe('true');
  });
});

// 013: クエリ付きの path でも、続きの読み込みの URL が壊れない
describe('DiaryList with a query in path (013)', () => {
  const renderList = (path: string) =>
    render(
      <MemoryRouter>
        <DiaryList path={path} empty="なし" likes linkToView />
      </MemoryRouter>,
    );

  it('joins the cursor to a path that already has a query with &', async () => {
    const calls = mockFetch({
      '/api/v1/feed?date=2026-12-05': { status: 200, body: { items: [listed('2026-12-05', 'ひとつめ')], nextCursor: 'abc' } },
      '/api/v1/feed?date=2026-12-05&cursor=abc': { status: 200, body: { items: [listed('2026-12-05', 'ふたつめ')], nextCursor: null } },
    });
    renderList('/feed?date=2026-12-05');
    expect(await screen.findByText('ひとつめ')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(await screen.findByText('ふたつめ')).toBeTruthy();
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/feed?date=2026-12-05', '/api/v1/feed?date=2026-12-05&cursor=abc']);
  });

  it('keeps joining the cursor with ? when path has no query', async () => {
    const calls = mockFetch({
      '/api/v1/feed': { status: 200, body: { items: [listed('2026-12-05', 'ひとつめ')], nextCursor: 'abc' } },
      '/api/v1/feed?cursor=abc': { status: 200, body: { items: [], nextCursor: null } },
    });
    renderList('/feed');
    await userEvent.click(await screen.findByRole('button', { name: 'もっと見る' }));
    await waitFor(() => { expect(calls.map((c) => c.url)).toEqual(['/api/v1/feed', '/api/v1/feed?cursor=abc']); });
  });
});
