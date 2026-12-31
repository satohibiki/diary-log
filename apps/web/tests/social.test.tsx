import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { ListedDiaryPage } from '@diary/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiaryList } from '../src/features/social/DiaryList.tsx';
import { ConnectionsPage } from '../src/features/social/ConnectionsPage.tsx';
import { FeedPage } from '../src/features/social/FeedPage.tsx';
import { FriendsDiaries } from '../src/features/social/FriendsDiaries.tsx';
import { UserPage } from '../src/features/social/UserPage.tsx';
import { FavoritesPage } from '../src/features/favorites/FavoritesPage.tsx';
import { NewReactionsPage } from '../src/features/reactions/NewReactionsPage.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { act } from '@testing-library/react';
import { deferredFetch, type DeferredCall, heartOf, me, mockFetch, renderRoutes, tallyOf } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const author = { handle: 'carol', nickname: 'きゃろる', hasAvatar: false };
const diary = (date: string, body: string, favorite = false) => ({ draft: false, date, style: 'picture', body, weather: 'sunny', imageUrl: `/img/${date}`, author, favorite, tags: [], likeCount: 0, commentCount: 0 });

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
        <Route path="/connections" element={<ConnectionsPage />} />
        <Route path="/users/:handle" element={<UserPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

// 023: 全員の日記の一覧は、日付の画面の「みんなの日記」の欄(FriendsDiaries)だけになった。その取得先
const FEED = '/api/v1/feed?date=2026-11-03';
const FEED_NEXT = `${FEED}&cursor=abc`;
function renderFriends() {
  return render(
    <MemoryRouter>
      <FriendsDiaries date="2026-11-03" />
    </MemoryRouter>,
  );
}
// 023: 相手のページのノートの取得先。items は日付の古い順
const NOTEBOOK = '/api/v1/users/carol/notebook?limit=10';
// 027 contracts/api.md: 応答に latestDate が加わった(最新の日付。items は日付の古い順なので最後の日記の日付)。期待値の変更ではなく応答の型への追従
const slice = (items: unknown[], hasOlder = false, hasNewer = false) => ({
  status: 200,
  body: { items, hasOlder, hasNewer, latestDate: (items.at(-1) as { date?: string } | undefined)?.date ?? null, coverDecorations: [], backCoverDecorations: [] },
});

const emptyLists = {
  '/api/v1/me/following': { status: 200, body: { approved: [], pending: [] } },
  '/api/v1/me/followers': { status: 200, body: { approved: [], pending: [] } },
  '/api/v1/me/blocks': { status: 200, body: [] },
};

// 022: DiaryList に fetchPage を渡すと、最初と続き(cursor)をその関数で読む。path の動作は変わらない
describe('DiaryList with fetchPage (022)', () => {
  it('reads the first page and the next page with the given function, not with a path', async () => {
    const calls = mockFetch({});
    const fetchPage = vi.fn((cursor: string | null) =>
      Promise.resolve(
        (cursor === null
          ? { items: [listed('2026-11-02', 'あたらしい')], nextCursor: 'C1' }
          : { items: [listed('2026-11-01', 'ふるい')], nextCursor: null }) as ListedDiaryPage,
      ),
    );
    render(
      <MemoryRouter>
        <DiaryList fetchPage={fetchPage} empty="なし" likes />
      </MemoryRouter>,
    );
    await screen.findByText('あたらしい');
    expect(fetchPage).toHaveBeenCalledWith(null);
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    await screen.findByText('ふるい');
    expect(fetchPage).toHaveBeenLastCalledWith('C1');
    expect(calls).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'もっと見る' })).toBeNull();
  });

  it('shows the error of the function and no empty message', async () => {
    mockFetch({});
    render(
      <MemoryRouter>
        <DiaryList fetchPage={() => Promise.reject(new Error('x'))} empty="なし" />
      </MemoryRouter>,
    );
    expect((await screen.findByRole('alert')).textContent).toBeTruthy();
    expect(screen.queryByText('なし')).toBeNull();
  });
});

// 023: /feed は表紙の一覧になり、全員の日記を混ぜた一覧は日付の画面の「みんなの日記」の欄(FriendsDiaries)だけになった。
// 一覧の見た目・反応・星・続きの読み込みの期待値は、変わらないこの欄の上で同じに確かめる
describe('friends diaries list (was FeedPage; 023)', () => {
  // 008 US3-5: 一覧でも各スタイルの見た目で表示する
  it('shows each diary style in its own layout', async () => {
    mockFetch({
      [FEED]: {
        status: 200,
        body: {
          items: [
            { date: '2026-11-03', style: 'line', body: 'いちぎょう', weather: null, imageUrl: null, author, tags: [], likeCount: 0, commentCount: 0 },
            { date: '2026-11-02', style: 'text', body: 'てきすと', weather: 'rainy', imageUrl: null, author, tags: [], likeCount: 0, commentCount: 0 },
            diary('2026-11-01', 'えにっき'),
          ],
          nextCursor: null,
        },
      },
    });
    const { container } = renderFriends();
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
      [FEED]: { status: 200, body: { items: [diary('2026-11-03', 'みっかめ')], nextCursor: 'abc' } },
      [FEED_NEXT]: { status: 200, body: { items: [diary('2026-11-01', 'ついたち')], nextCursor: null } },
    });
    renderFriends();
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(screen.getAllByText('きゃろる').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(await screen.findByText('ついたち')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'もっと見る' })).toBeNull();
  });

  // 012 FR-003・020 FR-005: みんなの日記の各項目に、閲覧画面を開くリンクがある(名前にニックネームと日付を含む)
  it('shows a view-comments link to the view screen on each feed item (020 FR-005、FR-006、FR-014)', async () => {
    mockFetch({ [FEED]: { status: 200, body: { items: [listed('2026-11-03', 'みっかめ'), listed('2026-11-02', 'ふつかめ')], nextCursor: null } } });
    renderFriends();
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /^コメントを見る/ });
    // 042 FR-009 による仕様変更: コメントのリンクの移動先は閲覧画面ではなくコメントのページ
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/users/carol/diaries/2026-11-03/comments', '/users/carol/diaries/2026-11-02/comments']);
    // 039 FR-022 による仕様変更: 見える文字は件数だけ
    expect(links[0]?.querySelector('.comment-link__count')?.textContent).toBe('0');
    expect(links[0]?.getAttribute('aria-label')).toBe(`コメントを見る 0件(きゃろるさんの${formatJapaneseDate('2026-11-03')}の日記)`);
    expect(screen.queryByText('この日記を開く')).toBeNull();
  });

  // 010 US4-3: フォロワーには相手のお気に入りの星マークだけが見え、切り替えボタンはない
  it('shows a star on a followed user’s favorite diary and no toggle button', async () => {
    mockFetch({
      [FEED]: {
        status: 200,
        body: { items: [diary('2026-11-03', 'おきにいり', true), diary('2026-11-02', 'ふつう')], nextCursor: null },
      },
    });
    const { container } = renderFriends();
    expect(await screen.findByText('おきにいり')).toBeTruthy();
    expect(screen.getAllByRole('img', { name: 'お気に入り' })).toHaveLength(1);
    const pages = [...container.querySelectorAll('article.diary-page')];
    expect(pages[0]?.querySelector('.favorite-star')).not.toBeNull();
    expect(pages[1]?.querySelector('.favorite-star')).toBeNull();
    expect(screen.queryByRole('button', { name: 'お気に入り' })).toBeNull();
  });

  it('explains what to do when the feed is empty', async () => {
    mockFetch({ [FEED]: { status: 200, body: { items: [], nextCursor: null } } });
    renderFriends();
    expect(await screen.findByText('この日のみんなの日記はありません。')).toBeTruthy();
  });

  it('shows an error instead of an empty list', async () => {
    mockFetch({ [FEED]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderFriends();
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
    expect(document.querySelector('article.diary-page, .card-reactions')).toBeNull();
    expect(document.body.textContent).not.toContain('0');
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

  // 048: CSS の規則 `.connections h2` が前提とする構造(h1 の下に5つの h2、各一覧の名前)
  it('has one h1 followed by the five list headings inside .connections (048)', async () => {
    mockFetch({ ...emptyLists });
    const { container } = renderAt('/connections');
    const names = ['承認待ちの申請', 'フォロワー', 'フォロー中', '申請中', 'ブロック中'];
    await screen.findByRole('region', { name: names[0] });
    const root = container.querySelector('.connections');
    if (!root) throw new Error('.connections がありません');
    const h2s = Array.from(root.querySelectorAll('h2'));
    expect(h2s.map((h) => h.textContent)).toEqual(names);
    const h1s = root.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    for (const h2 of h2s) expect((h1s[0]?.compareDocumentPosition(h2) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const name of names) expect(screen.getByRole('region', { name }).tagName).toBe('SECTION');
  });
});

// 023: 相手のページの一覧はノート(最新のページ1件)になった。見た目・リンク・移動・承認前の文の期待値は同じに確かめる
describe('UserPage', () => {
  it('shows the user’s latest diary page when allowed', async () => {
    mockFetch({
      '/api/v1/users/carol': { status: 200, body: author },
      [NOTEBOOK]: slice([diary('2026-11-01', 'ついたち')]),
    });
    renderAt('/users/carol');
    expect(await screen.findByRole('heading', { name: 'きゃろる' })).toBeTruthy();
    expect(await screen.findByText('ついたち')).toBeTruthy();
  });

  // 046 FR-013〜FR-015: 上部のプロフィール画像・ニックネーム・「ID: 〇〇」を出さず、画面に表示しない見出しを1つだけ残す
  describe('without the header above the notebook (046)', () => {
    const withAvatar = { handle: 'carol', nickname: 'きゃろる', hasAvatar: true };
    const mineWithAvatar = { handle: 'alice', nickname: 'ありす', hasAvatar: true };
    it.each([
      ['someone else’s page', '/users/carol', withAvatar, NOTEBOOK],
      ['your own page', '/users/alice', mineWithAvatar, '/api/v1/users/alice/notebook?limit=10'],
    ])('has no header, ID text or avatar image outside the notebook on %s (US4-1, US4-2, FR-013)', async (_label, path, user, notebook) => {
      mockFetch({ [`/api/v1${path}`]: { status: 200, body: user }, [notebook]: slice([diary('2026-11-01', 'ついたち')]) });
      const { container } = renderAt(path);
      await screen.findByRole('heading', { level: 1, hidden: true });
      expect(container.querySelector('header.user-header')).toBeNull();
      expect(screen.queryByText(/^ID: /)).toBeNull();
      const region = screen.queryByRole('region', { name: `${user.nickname}さんのノート` });
      for (const image of container.querySelectorAll('img.avatar')) expect(region?.contains(image)).toBe(true);
    });

    it('has one h1 that is visually hidden and named by the nickname, shown as text (US4-3, FR-014, T1)', async () => {
      mockFetch({ '/api/v1/users/carol': { status: 200, body: { ...withAvatar, nickname: '<b>きゃろる</b>' } }, [NOTEBOOK]: slice([diary('2026-11-01', 'ついたち')]) });
      const { container } = renderAt('/users/carol');
      const headings = await screen.findAllByRole('heading', { level: 1, hidden: true });
      expect(headings).toHaveLength(1);
      expect(headings[0]?.classList.contains('visually-hidden')).toBe(true);
      expect(headings[0]?.textContent).toBe('<b>きゃろる</b>');
      expect(headings[0]?.querySelector('b')).toBeNull();
      expect(container.querySelector('h1 b')).toBeNull();
    });

    it('keeps the notice for an unreadable notebook, without the header (US4-4, FR-015)', async () => {
      mockFetch({
        '/api/v1/users/carol': { status: 200, body: withAvatar },
        [NOTEBOOK]: { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } },
      });
      const { container } = renderAt('/users/carol');
      expect(await screen.findByText(/承認されると/)).toBeTruthy();
      expect(container.querySelector('header.user-header')).toBeNull();
      expect(screen.queryByText(/^ID: /)).toBeNull();
    });
  });

  it('shows a view-comments link on the user page, also for one’s own diaries (020 FR-005、FR-008)', async () => {
    mockFetch({
      '/api/v1/users/carol': { status: 200, body: author },
      [NOTEBOOK]: slice([listed('2026-11-01', 'ついたち', false, false)]),
    });
    renderAt('/users/carol');
    expect(await screen.findByText('ついたち')).toBeTruthy();
    const link = screen.getByRole('link', { name: /^コメントを見る/ });
    // 042 FR-009 による仕様変更: コメントのリンクの移動先は閲覧画面ではなくコメントのページ
    expect(link.getAttribute('href')).toBe('/users/carol/diaries/2026-11-01/comments');
    // 039 FR-022 による仕様変更: 見える文字は件数だけ
    expect(link.querySelector('.comment-link__count')?.textContent).toBe('0');
    expect(link.getAttribute('aria-label')).toBe(`コメントを見る 0件(きゃろるさんの${formatJapaneseDate('2026-11-01')}の日記)`);
    expect(screen.queryByText('この日記を開く')).toBeNull();
  });

  it('moves to the view screen route when the link is chosen (US2-1)', async () => {
    mockFetch({
      '/api/v1/users/carol': { status: 200, body: author },
      [NOTEBOOK]: slice([listed('2026-11-03', 'みっかめ')]),
    });
    render(
      <MemoryRouter initialEntries={['/users/carol']}>
        <Routes>
          <Route path="/users/:handle" element={<UserPage />} />
          <Route path="/users/:handle/diaries/:date/comments" element={<p>閲覧画面</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('link', { name: /^コメントを見る/ }));
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
  });

  it('explains that diaries are visible only after approval', async () => {
    mockFetch({
      '/api/v1/users/carol': { status: 200, body: author },
      [NOTEBOOK]: { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } },
    });
    renderAt('/users/carol');
    expect(await screen.findByText(/承認されると/)).toBeTruthy();
  });
});

/** 件数は問わない一覧の「いいね」ボタンの名前 */
const likeName = (date: string) => new RegExp(`^いいね \\d+件\\(きゃろるさんの${formatJapaneseDate(date).replace(/[()]/g, '\\$&')}の日記\\)$`);
/** 044 FR-002 による仕様変更: 件数はボタンの見える文字(「♥ 件数」。042 の件数のリンクをやめた) */
const buttonCount = (date: string) => tallyOf(screen.getByRole('button', { name: likeName(date) }));
const likePath = (date: string) => `/api/v1/users/carol/diaries/${date}/like`;
const tooMany = { status: 429, body: { type: 'too-many-requests', title: '試行回数が上限に達しました。', status: 429 } };

describe('likes on the lists (012)', () => {
  it('shows the count of each item and replaces it with the response only after success (020 US1-1〜3、FR-009)', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockFetch({
      [FEED]: { status: 200, body: { items: [listed('2026-11-03', 'みっかめ', false, true, 1)], nextCursor: 'abc' } },
      [FEED_NEXT]: { status: 200, body: { items: [listed('2026-11-01', 'ついたち', false, true, 7)], nextCursor: null } },
      // 他の人の操作を含むため、前の件数 + 1 とは違う値を返す
      [`PUT ${likePath('2026-11-03')}`]: { status: 200, body: { liked: true, likeCount: 5 } },
    });
    const mocked = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') await gate;
      return mocked(input, init);
    });
    renderFriends();
    await userEvent.click(await screen.findByRole('button', { name: 'もっと見る' }));
    expect(await screen.findByText('ついたち')).toBeTruthy();
    const first = () => screen.getByRole('button', { name: likeName('2026-11-03') });
    const other = () => screen.getByRole('button', { name: likeName('2026-11-01') });
    // 044 FR-002 による仕様変更: ボタンの見える内容は「ハート + 件数」
    expect(heartOf(first())).toBe('♡');
    expect(buttonCount('2026-11-03')).toBe('1');
    expect(heartOf(other())).toBe('♡');
    expect(buttonCount('2026-11-01')).toBe('7');
    await userEvent.click(first());
    expect(heartOf(first())).toBe('♡');
    expect(buttonCount('2026-11-03')).toBe('1');
    expect(first().getAttribute('aria-pressed')).toBe('false');
    release();
    await waitFor(() => {
      expect(heartOf(first())).toBe('♥');
    });
    expect(buttonCount('2026-11-03')).toBe('5');
    expect(first().getAttribute('aria-pressed')).toBe('true');
    expect(heartOf(other())).toBe('♡');
    expect(buttonCount('2026-11-01')).toBe('7');
    expect(other().getAttribute('aria-pressed')).toBe('false');
  });

  it('shows a named toggle on the feed for likable items and sends the opposite state (US1-1、US1-2)', async () => {
    const calls = mockFetch({
      [FEED]: { status: 200, body: { items: [listed('2026-11-03', 'みっかめ'), listed('2026-11-02', 'ふつかめ', true)], nextCursor: null } },
      [`PUT ${likePath('2026-11-03')}`]: { status: 200, body: { liked: true, likeCount: 1 } },
    });
    renderFriends();
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    const first = screen.getByRole('button', { name: likeName('2026-11-03') });
    expect(first.getAttribute('aria-pressed')).toBe('false');
    expect(heartOf(first)).toBe('♡');
    expect(buttonCount('2026-11-03')).toBe('0');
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
      [FEED]: { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: null } },
      [`PUT ${likePath('2026-11-03')}`]: reply,
    });
    renderFriends();
    await userEvent.click(await screen.findByRole('button', { name: likeName('2026-11-03') }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.getByRole('button', { name: likeName('2026-11-03') }).getAttribute('aria-pressed')).toBe('false');
    expect(heartOf(screen.getByRole('button', { name: likeName('2026-11-03') }))).toBe('♡');
    expect(buttonCount('2026-11-03')).toBe('0');
  });

  it('keeps the state and shows an alert when the connection is lost (FR-007)', async () => {
    const calls = mockFetch({ [FEED]: { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: null } } });
    renderFriends();
    const button = await screen.findByRole('button', { name: likeName('2026-11-03') });
    expect(calls).toHaveLength(1);
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    await userEvent.click(button);
    expect((await screen.findByRole('alert')).textContent).toContain('インターネットに接続できません');
    expect(screen.getByRole('button', { name: likeName('2026-11-03') }).getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the toggled state after loading more (FR-008)', async () => {
    mockFetch({
      [FEED]: { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: 'abc' } },
      [FEED_NEXT]: { status: 200, body: { items: [listed('2026-11-01', 'ついたち')], nextCursor: null } },
      [`PUT ${likePath('2026-11-03')}`]: { status: 200, body: { liked: true, likeCount: 1 } },
    });
    renderFriends();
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
      [NOTEBOOK]: slice([listed('2026-11-02', 'ふつかめ')]),
      [`PUT ${likePath('2026-11-02')}`]: { status: 200, body: { liked: true, likeCount: 1 } },
    });
    renderAt('/users/carol');
    await userEvent.click(await screen.findByRole('button', { name: likeName('2026-11-02') }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: likeName('2026-11-02') }).getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('shows no toggle on the user page for an item with canLike false (US1-8)', async () => {
    mockFetch({
      '/api/v1/users/carol': { status: 200, body: author },
      [NOTEBOOK]: slice([listed('2026-11-01', 'ついたち', false, false)]),
    });
    renderAt('/users/carol');
    expect(await screen.findByText('ついたち')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^いいね/ })).toBeNull();
  });

  // 020 で 012 FR-004 の「件数を出さない」を置き換えた。書き手・コメントの内容を出さず、既読にしないことは変えない
  it('shows counts only on the like button and the view-comments link, and no writers, comments or read calls (020 FR-001〜FR-007、FR-013)', async () => {
    const calls = mockFetch({
      [FEED]: { status: 200, body: { items: [listed('2026-11-03', 'みっかめ', true, true, 3, 12)], nextCursor: null } },
    });
    const { container } = renderFriends();
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(heartOf(screen.getByRole('button', { name: likeName('2026-11-03') }))).toBe('♥');
    expect(buttonCount('2026-11-03')).toBe('3');
    // 039 FR-022 による仕様変更: 見える文字は件数だけ
    expect(screen.getByRole('link', { name: /^コメントを見る/ }).querySelector('.comment-link__count')?.textContent).toBe('12');
    expect(screen.queryByRole('heading', { name: 'コメント' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('list', { name: 'いいねした人' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'コメント一覧' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d+\s*(件|人)/);
    container.querySelector('.card-reactions')?.remove();
    expect(document.body.textContent).not.toMatch(/いいね|コメント|[♡♥]/);
    expect(calls.map((c) => c.url)).toEqual([FEED]);
    expect(calls.some((c) => c.url.includes('/reactions/read'))).toBe(false);
  });

  // 020 FR-012・監査 M2: 件数のない応答は、空欄や 0 で表示せず、一覧の読み込みの失敗にする(憲章 VIII)
  it.each([
    ['missing', {}],
    ['a string', { likeCount: '1', commentCount: 0 }],
    ['null', { likeCount: 0, commentCount: null }],
  ])('fails the list when a count is %s', async (_name, counts) => {
    // JSON にすると undefined のキーは落ちるため、件数のない項目になる
    const item = { ...listed('2026-11-03', 'みっかめ'), likeCount: undefined, commentCount: undefined, ...counts };
    mockFetch({ [FEED]: { status: 200, body: { items: [item], nextCursor: null } } });
    renderFriends();
    expect((await screen.findByRole('alert')).textContent).toBe('一覧を読み込めませんでした');
    expect(screen.queryByText('みっかめ')).toBeNull();
    expect(screen.queryByRole('button', { name: /^いいね/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /^コメントを見る/ })).toBeNull();
  });

  // US3-2: 一覧を開いた後に権限がなくなった日記への「いいね」は、見つからないエラーになり、状態は変わらない
  it('shows not-found and keeps the state when the like is rejected with 404 (US3-2)', async () => {
    mockFetch({
      [FEED]: { status: 200, body: { items: [listed('2026-11-03', 'みっかめ', true)], nextCursor: null } },
      [`PUT ${likePath('2026-11-03')}`]: { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } },
    });
    renderFriends();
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
        <DiaryList path={path} empty="なし" likes />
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

// 021: 一覧の日記の見出しの書き手のアイコン(contracts/ui.md「番号の採り方」)
describe('author icons on the diary lists (021)', () => {
  const bob = { handle: 'bob', nickname: 'ぼぶ', hasAvatar: true };
  const carol = { handle: 'carol', nickname: 'きゃろる', hasAvatar: true };
  const by = (who: typeof bob, date: string) => ({ ...listed(date, `${who.handle} ${date}`), author: who });
  const page = (items: unknown[], nextCursor: string | null = null) => ({ status: 200, body: { items, nextCursor } });
  const iconSrcs = (container: HTMLElement) =>
    [...container.querySelectorAll('.diary-page__author img')].map((img) => img.getAttribute('src') ?? '');

  it('shows each author’s own icon, with one URL per author on a page (US1-5、SC-002、T10)', async () => {
    mockFetch({ [FEED]: page([by(bob, '2026-11-03'), by(carol, '2026-11-02'), by(bob, '2026-11-01')]) });
    const { container } = renderFriends();
    await screen.findByText('bob 2026-11-03');
    const [first, second, third] = iconSrcs(container);
    expect(first).toMatch(/^\/api\/v1\/users\/bob\/avatar\?v=\d+$/);
    expect(second).toMatch(/^\/api\/v1\/users\/carol\/avatar\?v=\d+$/);
    expect(third).toBe(first);
  });

  it('takes a new version for the next page and keeps the earlier icons', async () => {
    mockFetch({
      [FEED]: page([by(bob, '2026-11-03')], 'abc'),
      [FEED_NEXT]: page([by(bob, '2026-11-01')]),
    });
    const { container } = renderFriends();
    await screen.findByText('bob 2026-11-03');
    const [first] = iconSrcs(container);
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    await screen.findByText('bob 2026-11-01');
    const after = iconSrcs(container);
    expect(after).toHaveLength(2);
    expect(after[0]).toBe(first);
    expect(after[1]).not.toBe(first);
  });

  it('keeps the icon URL while a like is toggled', async () => {
    mockFetch({
      [FEED]: page([by(bob, '2026-11-03')]),
      'PUT /api/v1/users/bob/diaries/2026-11-03/like': { status: 200, body: { liked: true, likeCount: 1 } },
    });
    const { container } = renderFriends();
    await screen.findByText('bob 2026-11-03');
    const [first] = iconSrcs(container);
    expect(first).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /^いいね 0件/ }));
    await screen.findByRole('button', { name: /^いいね 1件/ });
    expect(iconSrcs(container)).toEqual([first]);
  });

  // FR-002、SC-001。カレンダーの「みんなの日記」は diary-view.test.tsx で確かめる
  it.each([
    ['friends diaries', FEED, <FriendsDiaries key="p" date="2026-11-03" />],
    ['favorites', '/api/v1/me/favorites', <FavoritesPage key="p" />],
    ['new reactions', '/api/v1/me/reactions/unread', <NewReactionsPage key="p" />],
  ])('shows the icon on the %s list', async (_name, url, element) => {
    mockFetch({ [url]: page([by(bob, '2026-11-03')]) });
    const { container } = render(<MemoryRouter>{element}</MemoryRouter>);
    await screen.findByText('bob 2026-11-03');
    expect(iconSrcs(container)).toEqual([expect.stringMatching(/^\/api\/v1\/users\/bob\/avatar\?v=\d+$/)]);
  });

  it('shows the icon on the user page below the user header (FR-002)', async () => {
    mockFetch({
      '/api/v1/users/bob': { status: 200, body: bob },
      '/api/v1/users/bob/notebook?limit=10': slice([by(bob, '2026-11-03')]),
    });
    const { container } = renderAt('/users/bob');
    await screen.findByText('bob 2026-11-03');
    expect(iconSrcs(container)).toHaveLength(1);
  });
});

// 049: DiaryList の読み込み(最初・もっと見る・path の変化)は、最後に始めた読み込みの応答だけを表示に反映する
describe('DiaryList stale responses (049)', () => {
  const settle = async (call: DeferredCall | undefined, reply: Parameters<DeferredCall['resolve']>[0]) => {
    await act(async () => {
      call?.resolve(reply);
      await Promise.resolve();
    });
  };
  const gets = (calls: DeferredCall[], url: string) => calls.filter((c) => c.method === 'GET' && c.url === url);
  const failure = { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } };

  /** StrictMode で描くと、最初の読み込みが 2 回始まる。その 2 回の応答の順序をテストが決める */
  async function renderFriendsTwice() {
    const calls = deferredFetch();
    render(
      <StrictMode>
        <MemoryRouter>
          <FriendsDiaries date="2026-11-03" />
        </MemoryRouter>
      </StrictMode>,
    );
    await waitFor(() => {
      expect(gets(calls, FEED)).toHaveLength(2);
    });
    const [older, newer] = gets(calls, FEED);
    return { calls, older, newer };
  }

  it('US1-1: keeps a like when an older first load arrives after it (049)', async () => {
    const { calls, older, newer } = await renderFriendsTwice();
    await settle(newer, { status: 200, body: { items: [listed('2026-11-03', 'みっかめ', false, true, 1)], nextCursor: null } });
    await screen.findByText('みっかめ');
    await userEvent.click(screen.getByRole('button', { name: likeName('2026-11-03') }));
    await settle(calls.find((c) => c.method === 'PUT'), { status: 200, body: { liked: true, likeCount: 2 } });
    await waitFor(() => {
      expect(heartOf(screen.getByRole('button', { name: likeName('2026-11-03') }))).toBe('♥');
    });
    await settle(older, { status: 200, body: { items: [listed('2026-11-03', 'みっかめ', false, true, 1)], nextCursor: null } });
    expect(heartOf(screen.getByRole('button', { name: likeName('2026-11-03') }))).toBe('♥');
    expect(buttonCount('2026-11-03')).toBe('2');
  });

  it('US1-2: keeps the next page when an older first load arrives after it (049)', async () => {
    const { calls, older, newer } = await renderFriendsTwice();
    await settle(newer, { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: 'abc' } });
    await userEvent.click(await screen.findByRole('button', { name: 'もっと見る' }));
    await settle(gets(calls, FEED_NEXT)[0], { status: 200, body: { items: [listed('2026-11-01', 'ついたち')], nextCursor: 'def' } });
    await screen.findByText('ついたち');
    await settle(older, { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: 'abc' } });
    expect(screen.getByText('ついたち')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(gets(calls, `${FEED}&cursor=def`)).toHaveLength(1);
  });

  it('US1-3: shows only the list of the last date when the date changes (049)', async () => {
    const calls = deferredFetch();
    const view = (date: string) => (
      <MemoryRouter>
        <FriendsDiaries date={date} />
      </MemoryRouter>
    );
    const { rerender } = render(view('2026-12-01'));
    await waitFor(() => {
      expect(gets(calls, '/api/v1/feed?date=2026-12-01')).toHaveLength(1);
    });
    rerender(view('2026-12-02'));
    await waitFor(() => {
      expect(gets(calls, '/api/v1/feed?date=2026-12-02')).toHaveLength(1);
    });
    await settle(gets(calls, '/api/v1/feed?date=2026-12-02')[0], { status: 200, body: { items: [listed('2026-12-02', 'ふつか')], nextCursor: null } });
    await screen.findByText('ふつか');
    await settle(gets(calls, '/api/v1/feed?date=2026-12-01')[0], { status: 200, body: { items: [listed('2026-12-01', 'ついたち')], nextCursor: null } });
    expect(screen.getByText('ふつか')).toBeTruthy();
    expect(screen.queryByText('ついたち')).toBeNull();
  });

  it('US1-4: ignores a failure of an older load (049)', async () => {
    const { older, newer } = await renderFriendsTwice();
    await settle(newer, { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: null } });
    await screen.findByText('みっかめ');
    await settle(older, failure);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('みっかめ')).toBeTruthy();
  });

  it('US1-4: ignores a 404 of an older load with notFound (049)', async () => {
    const calls = deferredFetch();
    render(
      <StrictMode>
        <MemoryRouter>
          <DiaryList path="/lists/x" empty="なし" notFound="見つかりません" />
        </MemoryRouter>
      </StrictMode>,
    );
    await waitFor(() => {
      expect(gets(calls, '/api/v1/lists/x')).toHaveLength(2);
    });
    const [older, newer] = gets(calls, '/api/v1/lists/x');
    await settle(newer, { status: 200, body: { items: [listed('2026-11-03', 'みっかめ')], nextCursor: null } });
    await screen.findByText('みっかめ');
    await settle(older, { status: 404, body: { type: 'not-found', title: 'x', status: 404 } });
    expect(screen.queryByText('見つかりません')).toBeNull();
    expect(screen.getByText('みっかめ')).toBeTruthy();
  });
});

// 049: ConnectionsPage の最初の読み込みと、操作の後の読み直しは、最後に始めた読み込みの応答だけを表示に反映する
describe('ConnectionsPage stale responses (049)', () => {
  const FOLLOWING = '/api/v1/me/following';
  const FOLLOWERS = '/api/v1/me/followers';
  const BLOCKS = '/api/v1/me/blocks';
  const x = { handle: 'xx', nickname: 'えっくす', hasAvatar: false };
  const y = { handle: 'yy', nickname: 'わい', hasAvatar: false };
  const settle = async (call: DeferredCall | undefined, reply: Parameters<DeferredCall['resolve']>[0]) => {
    await act(async () => {
      call?.resolve(reply);
      await Promise.resolve();
    });
  };
  const gets = (calls: DeferredCall[], url: string) => calls.filter((c) => c.method === 'GET' && c.url === url);
  /** n 回目の 3 つの一覧の読み込みに、同じ following を返し、followers・blocks は空で返す */
  const answerLoad = async (calls: DeferredCall[], n: number, following: { approved: unknown[]; pending: unknown[] }) => {
    await settle(gets(calls, FOLLOWING)[n], { status: 200, body: following });
    await settle(gets(calls, FOLLOWERS)[n], { status: 200, body: { approved: [], pending: [] } });
    await settle(gets(calls, BLOCKS)[n], { status: 200, body: [] });
  };
  const waitLoads = async (calls: DeferredCall[], n: number) => {
    await waitFor(() => {
      expect(gets(calls, FOLLOWING)).toHaveLength(n);
      expect(gets(calls, FOLLOWERS)).toHaveLength(n);
      expect(gets(calls, BLOCKS)).toHaveLength(n);
    });
  };
  const inList = (name: string) => within(screen.getByRole('region', { name }));
  const failure = { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } };

  async function renderTwice() {
    const calls = deferredFetch();
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/connections']}>
          <Routes>
            <Route path="/connections" element={<ConnectionsPage />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
    await waitLoads(calls, 2);
    return calls;
  }

  it('US3-1: shows neither person when the reload of the first operation arrives last (049)', async () => {
    const calls = deferredFetch();
    renderAt('/connections');
    await waitLoads(calls, 1);
    await answerLoad(calls, 0, { approved: [x], pending: [y] });
    await screen.findByText('えっくす');
    // 1 つ目の操作: フォロー中の x を解除する。読み直しは保留する
    await userEvent.click(inList('フォロー中').getByRole('button', { name: '解除' }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'DELETE' && c.url === '/api/v1/users/xx/follow')).toBe(true);
    });
    await settle(calls.find((c) => c.method === 'DELETE' && c.url === '/api/v1/users/xx/follow'), { status: 204 });
    await waitLoads(calls, 2);
    // 2 つ目の操作: 申請中の y を取り消す(別の一覧のボタンは押せる)
    await userEvent.click(inList('申請中').getByRole('button', { name: '取り消し' }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'DELETE' && c.url === '/api/v1/users/yy/follow')).toBe(true);
    });
    await settle(calls.find((c) => c.method === 'DELETE' && c.url === '/api/v1/users/yy/follow'), { status: 204 });
    await waitLoads(calls, 3);
    await answerLoad(calls, 2, { approved: [], pending: [] });
    await waitFor(() => {
      expect(screen.queryByText('えっくす')).toBeNull();
    });
    // 1 つ目の操作の後の読み直し(y を含む)が、最後に届く
    await answerLoad(calls, 1, { approved: [], pending: [y] });
    expect(screen.queryByText('えっくす')).toBeNull();
    expect(screen.queryByText('わい')).toBeNull();
  });

  it('US3-2: keeps the list after the operation when an older first load arrives last (049)', async () => {
    const calls = await renderTwice();
    await answerLoad(calls, 1, { approved: [x], pending: [] });
    await screen.findByText('えっくす');
    await userEvent.click(inList('フォロー中').getByRole('button', { name: '解除' }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
    });
    await settle(calls.find((c) => c.method === 'DELETE'), { status: 204 });
    await waitLoads(calls, 3);
    await answerLoad(calls, 2, { approved: [], pending: [] });
    await waitFor(() => {
      expect(screen.queryByText('えっくす')).toBeNull();
    });
    await answerLoad(calls, 0, { approved: [x], pending: [] });
    expect(screen.queryByText('えっくす')).toBeNull();
  });

  it('US3-3: ignores a failure of an older load (049)', async () => {
    const calls = await renderTwice();
    await answerLoad(calls, 1, { approved: [x], pending: [] });
    await screen.findByText('えっくす');
    await settle(gets(calls, FOLLOWING)[0], failure);
    await settle(gets(calls, FOLLOWERS)[0], failure);
    await settle(gets(calls, BLOCKS)[0], failure);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('えっくす')).toBeTruthy();
  });
});

// 049: UserPage が表示する利用者は、URL の handle の最後の読み込みの結果になる
describe('UserPage stale responses (049)', () => {
  const settle = async (call: DeferredCall | undefined, reply: Parameters<DeferredCall['resolve']>[0]) => {
    await act(async () => {
      call?.resolve(reply);
      await Promise.resolve();
    });
  };
  const gets = (calls: DeferredCall[], url: string) => calls.filter((c) => c.method === 'GET' && c.url === url);
  const A = { handle: 'alice2', nickname: 'ありす2', hasAvatar: false };
  const B = { handle: 'bob', nickname: 'ぼぶ', hasAvatar: false };

  /** A さんの読み込みを保留したまま B さんのページに移る */
  async function moveToBWhileAHeld() {
    const calls = deferredFetch();
    const { router } = renderRoutes([{ path: '/users/:handle', element: <UserPage /> }], ['/users/alice2']);
    await waitFor(() => {
      expect(gets(calls, '/api/v1/users/alice2')).toHaveLength(1);
    });
    await act(async () => {
      await router.navigate('/users/bob');
    });
    await waitFor(() => {
      expect(gets(calls, '/api/v1/users/bob')).toHaveLength(1);
    });
    return { calls, a: gets(calls, '/api/v1/users/alice2')[0], b: gets(calls, '/api/v1/users/bob')[0] };
  }

  it('US5-1: shows the user of the last page when the older response arrives last (049)', async () => {
    const { calls, a, b } = await moveToBWhileAHeld();
    await settle(b, { status: 200, body: B });
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, hidden: true }).textContent).toBe('ぼぶ');
    });
    await settle(a, { status: 200, body: A });
    expect(screen.getByRole('heading', { level: 1, hidden: true }).textContent).toBe('ぼぶ');
    expect(calls.some((c) => c.url.startsWith('/api/v1/users/alice2/notebook'))).toBe(false);
  });

  it.each([
    ['not found', { status: 404, body: { type: 'not-found', title: 'x', status: 404 } }],
    ['a server error', { status: 500, body: { type: 'server-error', title: 'x', status: 500 } }],
  ])('US5-2: ignores %s of the older response (049)', async (_name, reply) => {
    const { a, b } = await moveToBWhileAHeld();
    await settle(b, { status: 200, body: B });
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, hidden: true }).textContent).toBe('ぼぶ');
    });
    await settle(a, reply);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, hidden: true }).textContent).toBe('ぼぶ');
  });
});

// 049: FeedPage の最初の読み込みと「もっと見る」は、最後に始めた読み込みの応答だけを表示に反映する
describe('FeedPage stale responses (049)', () => {
  const COVERS = '/api/v1/feed/notebooks';
  const cover = (handle: string, nickname: string) => ({ author: { handle, nickname, hasAvatar: false }, latestDate: '2026-01-05', coverDecorations: [] });
  const settle = async (call: DeferredCall | undefined, reply: Parameters<DeferredCall['resolve']>[0]) => {
    await act(async () => {
      call?.resolve(reply);
      await Promise.resolve();
    });
  };
  const gets = (calls: DeferredCall[], url: string) => calls.filter((c) => c.method === 'GET' && c.url === url);

  async function renderTwice() {
    const calls = deferredFetch();
    render(
      <StrictMode>
        <MemoryRouter>
          <FeedPage />
        </MemoryRouter>
      </StrictMode>,
    );
    await waitFor(() => {
      expect(gets(calls, COVERS)).toHaveLength(2);
    });
    const [older, newer] = gets(calls, COVERS);
    return { calls, older, newer };
  }

  it('US6-1: keeps the next covers when an older first load arrives after them (049)', async () => {
    const { calls, older, newer } = await renderTwice();
    await settle(newer, { status: 200, body: { items: [cover('c_san', 'シー')], nextCursor: 'n1' } });
    await userEvent.click(await screen.findByRole('button', { name: 'もっと見る' }));
    await settle(gets(calls, `${COVERS}?cursor=n1`)[0], { status: 200, body: { items: [cover('b_san', 'ビー')], nextCursor: 'n2' } });
    await screen.findByRole('link', { name: /ビーさんのノート/ });
    await settle(older, { status: 200, body: { items: [cover('c_san', 'シー')], nextCursor: 'n1' } });
    expect(screen.getByRole('link', { name: /ビーさんのノート/ })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(gets(calls, `${COVERS}?cursor=n2`)).toHaveLength(1);
  });

  it('US6-2: ignores a failure of an older load (049)', async () => {
    const { older, newer } = await renderTwice();
    await settle(newer, { status: 200, body: { items: [cover('c_san', 'シー')], nextCursor: null } });
    await screen.findByRole('link', { name: /シーさんのノート/ });
    await settle(older, { status: 500, body: { type: 'server-error', title: 'x', status: 500 } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: /シーさんのノート/ })).toBeTruthy();
  });
});
