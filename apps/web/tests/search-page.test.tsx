// 022: 検索画面(contracts/ui.md の「検索画面」)
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchPage } from '../src/features/search/SearchPage.tsx';
import { setPendingTag } from '../src/features/search/pending-tag.ts';
import { deferredFetch, type DeferredCall, me, mockFetch, renderRoutes } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const author = { handle: 'carol', nickname: 'きゃろる', hasAvatar: false };
const item = (date: string, body: string, tags: string[] = ['旅行'], handle = 'carol') => ({
  date,
  style: 'text',
  body,
  weather: 'sunny',
  imageUrl: null,
  author: { ...author, handle },
  favorite: false,
  tags,
  likeCount: 0,
  commentCount: 0,
  liked: false,
  canLike: handle !== 'alice',
});
const page = (items: object[], nextCursor: string | null = null) => ({ status: 200, body: { items, nextCursor } });
const OWN_TAGS = { '/api/v1/me/tags': { status: 200, body: { tags: ['旅行', '家族'] } } };
const SEARCH = 'POST /api/v1/search';

function renderSearch() {
  return renderRoutes(
    [
      { path: '/search', element: <SearchPage /> },
      { path: '/users/:handle/diaries/:date', element: <p>閲覧画面</p> },
    ],
    ['/search'],
  );
}
const tagField = () => screen.getByRole('combobox', { name: /タグ/ });
const keywordField = () => screen.getByRole('searchbox', { name: /キーワード/ });
const searchButton = () => screen.getByRole('button', { name: '検索' });
type SearchBody = { tags?: string[]; keywords?: string[]; cursor?: string };
const parseBody = (init: RequestInit | undefined) => JSON.parse(init?.body as string) as SearchBody;
const bodyOf = (calls: { url: string; init: RequestInit | undefined }[]) => parseBody(calls.filter((c) => c.url === '/api/v1/search').at(-1)?.init);

describe('SearchPage', () => {
  it('has a search form with tag and keyword fields and a heading', () => {
    mockFetch(OWN_TAGS);
    renderSearch();
    expect(screen.getByRole('heading', { name: '日記を検索' })).toBeTruthy();
    expect(screen.getByRole('search')).toBeTruthy();
    expect(tagField()).toBeTruthy();
    expect(keywordField().getAttribute('type')).toBe('search');
    expect(screen.getByText('本文に含まれる言葉。空白で区切ると、すべてを含む日記を探します。')).toBeTruthy();
    // 検索画面のタグ欄には、公開の注意書きを出さない
    expect(screen.queryByText(/承認済みのフォロワーにも表示/)).toBeNull();
  });

  it('searches by tag, shows the results as cards with a link to open each diary and the count (US2-1, US2-6)', async () => {
    const calls = mockFetch({
      ...OWN_TAGS,
      [SEARCH]: page([item('2026-12-01', 'やま'), item('2026-08-10', 'うみ', ['旅行', '家族'], 'alice')]),
    });
    renderSearch();
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(searchButton());
    expect(await screen.findByText('やま')).toBeTruthy();
    expect(bodyOf(calls)).toEqual({ tags: ['旅行'], keywords: [] });
    expect(screen.getByRole('status').textContent).toBe('2 件見つかりました');
    const links = screen.getAllByRole('link', { name: 'この日記を開く' });
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/users/carol/diaries/2026-12-01', '/users/alice/diaries/2026-08-10']);
    expect(screen.getAllByRole('list', { name: 'タグ' })).toHaveLength(2);
  });

  it('confirms the tag still in the field when searching', async () => {
    const calls = mockFetch({ ...OWN_TAGS, [SEARCH]: page([]) });
    renderSearch();
    await userEvent.type(tagField(), '旅行');
    await userEvent.click(searchButton());
    await screen.findByText('該当する日記はありません。');
    expect(bodyOf(calls)).toEqual({ tags: ['旅行'], keywords: [] });
  });

  it('sends the keywords split on spaces, and tags with keywords together (US3-4)', async () => {
    const calls = mockFetch({ ...OWN_TAGS, [SEARCH]: page([item('2026-12-01', 'はなび')]) });
    renderSearch();
    await userEvent.type(keywordField(), ' 花火　浴衣 ');
    await userEvent.click(searchButton());
    await screen.findByText('はなび');
    expect(bodyOf(calls)).toEqual({ tags: [], keywords: ['花火', '浴衣'] });
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(searchButton());
    await waitFor(() => {
      expect(bodyOf(calls)).toEqual({ tags: ['旅行'], keywords: ['花火', '浴衣'] });
    });
  });

  it('does not search without a condition and asks for one (US3-7, Edge Cases)', async () => {
    const calls = mockFetch(OWN_TAGS);
    renderSearch();
    await userEvent.click(searchButton());
    expect((await screen.findByRole('alert')).textContent).toBe('タグかキーワードを入力してください。');
    await userEvent.type(keywordField(), '   ');
    await userEvent.click(searchButton());
    expect(screen.getByRole('alert').textContent).toBe('タグかキーワードを入力してください。');
    expect(calls.filter((c) => c.url === '/api/v1/search')).toHaveLength(0);
  });

  it('shows 該当する日記はありません。 for no results (US3-6)', async () => {
    mockFetch({ ...OWN_TAGS, [SEARCH]: page([]) });
    renderSearch();
    await userEvent.type(keywordField(), 'ない');
    await userEvent.click(searchButton());
    expect((await screen.findByText('該当する日記はありません。')).getAttribute('role')).toBe('status');
  });

  it.each([
    ['a server error', { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } }, '検索できませんでした。接続を確認して、もう一度お試しください。'],
    ['too many requests', { status: 429, body: { type: 'too-many-requests', title: '回数が多すぎます', status: 429 } }, '検索の回数が多すぎます。しばらく待ってから、もう一度お試しください。'],
  ])('shows a failure for %s, keeps the conditions and does not say 0 results (FR-026)', async (_name, reply, message) => {
    mockFetch({ ...OWN_TAGS, [SEARCH]: reply });
    renderSearch();
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.type(keywordField(), '花火');
    await userEvent.click(searchButton());
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.queryByText('該当する日記はありません。')).toBeNull();
    expect(screen.getByRole('button', { name: 'タグ「旅行」を外す' })).toBeTruthy();
    expect((keywordField() as HTMLInputElement).value).toBe('花火');
  });

  it('shows a failure when the connection is lost and keeps the previous conditions', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => (url === '/api/v1/me/tags' ? Promise.resolve(new Response('{"tags":[]}', { status: 200, headers: { 'content-type': 'application/json' } })) : Promise.reject(new TypeError('offline')))));
    renderSearch();
    await userEvent.type(keywordField(), '花火');
    await userEvent.click(searchButton());
    expect((await screen.findByRole('alert')).textContent).toBe('検索できませんでした。接続を確認して、もう一度お試しください。');
    expect((keywordField() as HTMLInputElement).value).toBe('花火');
  });

  it('loads more results with the cursor in the body (FR-014)', async () => {
    const calls = mockFetch({
      ...OWN_TAGS,
      [SEARCH]: (init) => (parseBody(init).cursor ? page([item('2026-01-01', 'ふるい')]) : page([item('2026-12-01', 'あたらしい')], 'CURSOR1')),
    });
    renderSearch();
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(searchButton());
    await screen.findByText('あたらしい');
    expect(screen.getByRole('status').textContent).toBe('1 件以上見つかりました');
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    await screen.findByText('ふるい');
    expect(bodyOf(calls)).toEqual({ tags: ['旅行'], keywords: [], cursor: 'CURSOR1' });
    expect(screen.getByRole('status').textContent).toBe('2 件見つかりました');
  });

  it('keeps nothing of the search in the URL, history state or web storage (FR-019)', async () => {
    mockFetch({ ...OWN_TAGS, [SEARCH]: page([item('2026-12-01', 'やま')]) });
    const { router } = renderSearch();
    await userEvent.type(tagField(), '秘密のタグ{Enter}');
    await userEvent.type(keywordField(), '秘密の語');
    await userEvent.click(searchButton());
    await screen.findByText('やま');
    expect(router.state.location.pathname).toBe('/search');
    expect(router.state.location.search).toBe('');
    expect(router.state.location.state).toBeNull();
    expect(JSON.stringify(window.history.state)).not.toContain('秘密');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('searches right away with the tag handed over by a tag button, once (US2-5)', async () => {
    const calls = mockFetch({ ...OWN_TAGS, [SEARCH]: page([item('2026-12-01', 'やま')]) });
    setPendingTag('旅行');
    const first = renderSearch();
    await screen.findByText('やま');
    expect(bodyOf(calls)).toEqual({ tags: ['旅行'], keywords: [] });
    expect(screen.getByRole('button', { name: 'タグ「旅行」を外す' })).toBeTruthy();
    first.unmount();
    // 戻る・再読み込みでは再検索しない
    const before = calls.filter((c) => c.url === '/api/v1/search').length;
    renderSearch();
    await screen.findByRole('heading', { name: '日記を検索' });
    expect(calls.filter((c) => c.url === '/api/v1/search')).toHaveLength(before);
    expect(screen.queryByRole('button', { name: /を外す/ })).toBeNull();
  });

  it('exposes the tag buttons of the results as buttons that search again (US2-5)', async () => {
    const calls = mockFetch({
      ...OWN_TAGS,
      [SEARCH]: (init) => (parseBody(init).tags?.[0] === '家族' ? page([item('2026-05-01', 'かぞく', ['家族'])]) : page([item('2026-12-01', 'やま', ['旅行', '家族'])])),
    });
    renderSearch();
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(searchButton());
    const list = await screen.findByRole('list', { name: 'タグ' });
    await userEvent.click(within(list).getByRole('button', { name: '家族 のタグで検索' }));
    await screen.findByText('かぞく');
    expect(bodyOf(calls)).toEqual({ tags: ['家族'], keywords: [] });
  });
});

// 022 US3: キーワード欄
describe('SearchPage keywords', () => {
  it('keeps the keywords when the search fails (FR-026)', async () => {
    mockFetch({ ...OWN_TAGS, [SEARCH]: { status: 500, body: { type: 'server-error', title: 'x', status: 500 } } });
    renderSearch();
    await userEvent.type(keywordField(), '花火 浴衣');
    await userEvent.click(searchButton());
    await screen.findByRole('alert');
    expect((keywordField() as HTMLInputElement).value).toBe('花火 浴衣');
  });

  it('refuses more than 10 keywords on the screen and sends nothing', async () => {
    const calls = mockFetch(OWN_TAGS);
    renderSearch();
    await userEvent.type(keywordField(), Array.from({ length: 11 }, (_, i) => `k${String(i)}`).join(' '));
    await userEvent.click(searchButton());
    expect((await screen.findByRole('alert')).textContent).toBe('キーワードは10個まで、1つあたり50文字までです。');
    expect(calls.filter((c) => c.url === '/api/v1/search')).toHaveLength(0);
  });
});

// 037 T010: 検索画面の「タグを追加」。タグのチップを加えるだけで、検索を実行しない
describe('SearchPage add tag button (037 US2-9)', () => {
  it('adds a chip without searching, and the search button then sends the tag', async () => {
    const calls = mockFetch({ ...OWN_TAGS, [SEARCH]: page([item('2026-12-01', 'やま')]) });
    renderSearch();
    await userEvent.type(tagField(), '旅行');
    await userEvent.click(screen.getByRole('button', { name: 'タグを追加' }));
    expect(screen.getByRole('button', { name: 'タグ「旅行」を外す' })).toBeTruthy();
    expect(calls.filter((c) => c.url === '/api/v1/search')).toHaveLength(0);
    await userEvent.click(searchButton());
    expect(await screen.findByText('やま')).toBeTruthy();
    expect(bodyOf(calls)).toEqual({ tags: ['旅行'], keywords: [] });
  });
});

// 049: 件数と「検索中」の状態は、今の条件の一覧の最後に始めた読み込みだけに従う
describe('SearchPage stale responses (049)', () => {
  const settle = async (call: DeferredCall | undefined, reply: Parameters<DeferredCall['resolve']>[0]) => {
    await act(async () => {
      call?.resolve(reply);
      await Promise.resolve();
    });
  };
  const searches = (calls: DeferredCall[]) => calls.filter((c) => c.method === 'POST' && c.url === '/api/v1/search');
  const failure = { status: 500, body: { type: 'server-error', title: 'x', status: 500 } };

  /** 条件 A(旅行)の最初のページを出し、「もっと見る」で続きを保留したまま、結果のタグ(家族)で条件 B の検索を始める */
  async function startBWhileAMoreHeld() {
    const calls = deferredFetch();
    renderSearch();
    await settle(calls.find((c) => c.url === '/api/v1/me/tags'), { status: 200, body: { tags: ['旅行', '家族'] } });
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(searchButton());
    await waitFor(() => {
      expect(searches(calls)).toHaveLength(1);
    });
    await settle(searches(calls)[0], { status: 200, body: { items: [item('2026-12-01', 'やま', ['旅行', '家族'])], nextCursor: 'c1' } });
    await userEvent.click(await screen.findByRole('button', { name: 'もっと見る' }));
    await waitFor(() => {
      expect(searches(calls)).toHaveLength(2);
    });
    const list = screen.getByRole('list', { name: 'タグ' });
    await userEvent.click(within(list).getByRole('button', { name: '家族 のタグで検索' }));
    await waitFor(() => {
      expect(searches(calls)).toHaveLength(3);
    });
    const [, aMore, b] = searches(calls);
    return { calls, aMore, b };
  }
  const bPage = { status: 200, body: { items: [item('2026-05-01', 'かぞく1', ['家族']), item('2026-05-02', 'かぞく2', ['家族'])], nextCursor: null } };
  const aMorePage = { status: 200, body: { items: Array.from({ length: 5 }, (_, i) => item(`2026-11-0${String(i + 1)}`, `りょこう${String(i)}`)), nextCursor: null } };

  it('US4-1: keeps the count of the last search when the older continuation arrives last (049)', async () => {
    const { aMore, b } = await startBWhileAMoreHeld();
    await settle(b, bPage);
    await screen.findByText('かぞく1');
    expect(screen.getByRole('status').textContent).toBe('2 件見つかりました');
    await settle(aMore, aMorePage);
    expect(screen.getByRole('status').textContent).toBe('2 件見つかりました');
    expect(screen.queryByText('りょこう0')).toBeNull();
    expect(screen.getByText('かぞく2')).toBeTruthy();
  });

  it('US4-2: keeps the search button busy and shows no count until the last search ends (049)', async () => {
    const { aMore, b } = await startBWhileAMoreHeld();
    expect(searchButton().getAttribute('aria-busy')).toBe('true');
    await settle(aMore, aMorePage);
    expect((searchButton() as HTMLButtonElement).disabled).toBe(true);
    expect(searchButton().getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('status')).toBeNull();
    await settle(b, bPage);
    await screen.findByText('かぞく1');
    expect(screen.getByRole('status').textContent).toBe('2 件見つかりました');
    expect((searchButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([
    ['a failure', failure],
    ['too many requests', { status: 429, body: { type: 'too-many-requests', title: 'x', status: 429 } }],
  ])('US4-3: ignores %s of the older continuation (049)', async (_name, reply) => {
    const { aMore, b } = await startBWhileAMoreHeld();
    await settle(b, bPage);
    await screen.findByText('かぞく1');
    await settle(aMore, reply);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('2 件見つかりました');
  });

  // contracts §4 Q6: 件数のない応答は失敗として扱い、件数の文を出さない(今は件数の文と失敗の文が両方出る)
  it('Q6: shows the failure without a count when the response has no counts (049)', async () => {
    const { likeCount: _likeCount, ...noCount } = item('2026-12-01', 'やま');
    mockFetch({ ...OWN_TAGS, [SEARCH]: page([noCount]) });
    renderSearch();
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(searchButton());
    expect((await screen.findByRole('alert')).textContent).toBe('一覧を読み込めませんでした');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('Q6: does not add to the count when the continuation has no counts (049)', async () => {
    const { likeCount: _likeCount, ...noCount } = item('2026-11-01', 'ふるい');
    let n = 0;
    mockFetch({ ...OWN_TAGS, [SEARCH]: () => (n++ === 0 ? page([item('2026-12-01', 'やま')], 'c1') : page([noCount])) });
    renderSearch();
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(searchButton());
    await userEvent.click(await screen.findByRole('button', { name: 'もっと見る' }));
    expect((await screen.findByRole('alert')).textContent).toBe('一覧を読み込めませんでした');
    expect(screen.getByRole('status').textContent).toBe('1 件以上見つかりました');
  });
});
