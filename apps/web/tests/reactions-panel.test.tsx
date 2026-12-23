// 011: 反応の欄(contracts/ui.md の ReactionsPanel・「いいね」の一覧)
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommentPage, LikeList } from '@diary/shared';
import { ReactionsPanel } from '../src/features/reactions/ReactionsPanel.tsx';
import { UnreadProvider } from '../src/features/reactions/unread.tsx';
import { mockFetch as rawMockFetch, renderRoutes } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const BASE = '/api/v1/users/alice/diaries/2026-12-01';
const NO_COMMENTS: CommentPage = { items: [], nextCursor: null };

/** コメントの一覧は、指定がなければ0件で返す(この画面のテストは「いいね」が主題) */
const mockFetch = (routes: Parameters<typeof rawMockFetch>[0]) => rawMockFetch({ [`GET ${BASE}/comments`]: { status: 200, body: NO_COMMENTS }, [`POST ${BASE.replace('/users/alice/diaries/', '/me/diaries/')}/reactions/read`]: { status: 204 }, ...routes });
const AVATAR = `${BASE}/reactions/like-2/avatar`;

const likeList = (over: Partial<LikeList> = {}): LikeList => ({
  items: [
    { id: 'like-1', author: { nickname: 'ぼび', avatarUrl: null, isMe: false } },
    { id: 'like-2', author: { nickname: 'ふぃおな', avatarUrl: AVATAR, isMe: true } },
  ],
  liked: true,
  canLike: true,
  ...over,
});

const renderPanel = (isOwner = false) =>
  renderRoutes([{ path: '/', element: <ReactionsPanel handle="alice" date="2026-12-01" isOwner={isOwner} /> }], ['/']);

describe('ReactionsPanel likes', () => {
  it('shows a loading message, then the like button and the list with nicknames and avatars (US1-1)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList() } });
    renderPanel();
    expect(screen.getByText('読み込んでいます')).toBeTruthy();
    const heading = await screen.findByRole('heading', { name: 'いいね' });
    expect(heading.tagName).toBe('H3');
    const button = screen.getByRole('button', { name: 'いいね 2件' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    const items = within(screen.getByRole('list', { name: 'いいねした人' })).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual(['ぼび', 'ふぃおな(あなた)']);
    // アバターは装飾(名前は文字で伝える)
    const images = document.querySelectorAll('.reaction-list img');
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute('alt')).toBe('');
    expect(images[0]?.getAttribute('src')).toBe(AVATAR);
  });

  it('does not show the like button on your own diary (US2-10), but still lists the likes', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList({ canLike: false, liked: false }) } });
    renderPanel(true);
    await screen.findByRole('heading', { name: 'いいね' });
    expect(screen.queryByRole('button', { name: /^いいね \d+件/ })).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('says there are no likes yet, without any number (US5-2)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList({ items: [], liked: false }) } });
    renderPanel();
    expect(await screen.findByText('まだ「いいね」はありません')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\d+\s*(件|人)/);
  });

  it('shows an error instead of "no likes yet" when loading fails (US5-3)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderPanel();
    expect((await screen.findByRole('alert')).textContent).toContain('反応を読み込めませんでした');
    expect(screen.queryByText('まだ「いいね」はありません')).toBeNull();
    expect(screen.queryByRole('button', { name: /^いいね \d+件/ })).toBeNull();
  });

  it('reloads when the retry button is pressed', async () => {
    let fail = true;
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: () => (fail ? { status: 500, body: { type: 'server-error', title: 'x', status: 500 } } : { status: 200, body: likeList() }),
    });
    renderPanel();
    await screen.findByRole('alert');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));
    expect(await screen.findByRole('heading', { name: 'いいね' })).toBeTruthy();
    expect(calls.filter((c) => c.url === `${BASE}/likes`)).toHaveLength(2);
  });

  it('presses the button, then switches the display to the response and reloads the list (US1-1、US1-2)', async () => {
    let state = likeList({ items: [], liked: false });
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: () => ({ status: 200, body: state }),
      [`PUT ${BASE}/like`]: () => {
        state = likeList({ items: [{ id: 'like-9', author: { nickname: 'わたし', avatarUrl: null, isMe: true } }], liked: true });
        return { status: 200, body: { liked: true, likeCount: 1 } };
      },
    });
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /^いいね \d+件$/ }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^いいね \d+件$/ }).getAttribute('aria-pressed')).toBe('true');
    });
    expect((await screen.findAllByRole('listitem')).map((i) => i.textContent)).toEqual(['わたし(あなた)']);
    expect(calls.map((c) => `${c.init?.method ?? 'GET'} ${c.url}`)).toEqual([`GET ${BASE}/likes`, `GET ${BASE}/comments`, `PUT ${BASE}/like`, `GET ${BASE}/likes`]);
    expect(JSON.parse(calls[2]?.init?.body as string)).toEqual({ liked: true });
  });

  it('keeps the display and shows an error when the toggle fails (US1-6、FR-022)', async () => {
    mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList({ items: [], liked: false }) },
      [`PUT ${BASE}/like`]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } },
    });
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /^いいね \d+件$/ }));
    expect((await screen.findByRole('alert')).textContent).toBe('サーバーでエラーが発生しました');
    expect(screen.getByRole('button', { name: /^いいね \d+件$/ }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('まだ「いいね」はありません')).toBeTruthy();
  });

  it('can toggle with the keyboard (US1-5)', async () => {
    let liked = false;
    mockFetch({
      [`GET ${BASE}/likes`]: () => ({ status: 200, body: likeList({ items: [], liked }) }),
      [`PUT ${BASE}/like`]: () => {
        liked = true;
        return { status: 200, body: { liked: true, likeCount: 1 } };
      },
    });
    renderPanel();
    await screen.findByRole('button', { name: /^いいね \d+件$/ });
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^いいね \d+件$/ }));
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^いいね \d+件$/ }).getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('never shows a handle or an email address (US5-4)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList() } });
    renderPanel();
    await screen.findByRole('heading', { name: 'いいね' });
    expect(document.body.textContent).not.toMatch(/@|bobby|alice/);
  });
});

// US5: 本人の画面と、読み込みの失敗(contracts/ui.md の ReactionsPanel)
describe('ReactionsPanel for the owner and load failures', () => {
  const comments: CommentPage = {
    items: [{ id: 'c1', body: 'こんにちは', author: { nickname: 'ぼび', avatarUrl: null, isMe: false }, canDelete: true }],
    nextCursor: null,
  };
  const failure = { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } };

  it('shows both the likes and the comments on the owner’s screen (US5-1)', async () => {
    mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList({ canLike: false, liked: false }) },
      [`GET ${BASE}/comments`]: { status: 200, body: comments },
    });
    renderPanel(true);
    expect(await screen.findByRole('heading', { name: 'いいね' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'コメント' })).toBeTruthy();
    expect(screen.getByText('こんにちは')).toBeTruthy();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByRole('button', { name: /^いいね \d+件/ })).toBeNull();
    // 本人の注意書き
    expect(screen.getByText('コメントは、あなたのフォロワーにも表示されます。')).toBeTruthy();
  });

  it.each([
    ['the likes', { [`GET ${BASE}/likes`]: failure, [`GET ${BASE}/comments`]: { status: 200, body: comments } }],
    ['the comments', { [`GET ${BASE}/likes`]: { status: 200, body: likeList() }, [`GET ${BASE}/comments`]: failure }],
    ['both', { [`GET ${BASE}/likes`]: failure, [`GET ${BASE}/comments`]: failure }],
  ])('shows an error with a retry button, never "no reactions yet", when loading %s fails (US5-3)', async (_name, routes) => {
    mockFetch(routes);
    renderPanel(true);
    expect((await screen.findByRole('alert')).textContent).toBe('反応を読み込めませんでした');
    expect(screen.getByRole('button', { name: '再読み込み' })).toBeTruthy();
    expect(screen.queryByText('まだ「いいね」はありません')).toBeNull();
    expect(screen.queryByText('まだコメントはありません')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'いいね' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'コメント' })).toBeNull();
  });

  it('loads both again with the retry button', async () => {
    let fail = true;
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: () => (fail ? failure : { status: 200, body: likeList() }),
      [`GET ${BASE}/comments`]: { status: 200, body: comments },
      // 本人の画面は、表示した反応を既読にする
      'POST /api/v1/me/diaries/2026-12-01/reactions/read': { status: 204 },
    });
    renderPanel(true);
    await screen.findByRole('alert');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));
    expect(await screen.findByRole('heading', { name: 'コメント' })).toBeTruthy();
    expect(calls.filter((c) => c.url.endsWith('/likes'))).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('switches to the error when reloading the comments fails after a post (stale content is not kept)', async () => {
    let fail = false;
    mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList() },
      [`GET ${BASE}/comments`]: () => (fail ? failure : { status: 200, body: { ...comments, nextCursor: 'n1' } }),
      [`GET ${BASE}/comments?cursor=n1`]: failure,
      [`POST ${BASE}/comments`]: () => {
        fail = true;
        return { status: 201, body: { id: 'c2', body: 'x', author: { nickname: 'a', avatarUrl: null, isMe: true }, canDelete: true } };
      },
    });
    renderPanel(false);
    await screen.findByRole('heading', { name: 'コメント' });
    fireEvent.change(screen.getByRole('textbox', { name: 'コメントを書く' }), { target: { value: 'とうこう' } });
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
    expect((await screen.findByRole('alert')).textContent).toBe('反応を読み込めませんでした');
  });

  it('never shows a handle or an email address (US5-4)', async () => {
    mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList() },
      [`GET ${BASE}/comments`]: { status: 200, body: comments },
    });
    renderPanel(true);
    await screen.findByRole('heading', { name: 'コメント' });
    expect(document.body.textContent).not.toMatch(/@|bobby|alice/);
    expect(document.body.innerHTML).not.toMatch(/bobby|alice@/);
  });
});

// US6-3: 本人の画面を開くと、表示した反応が既読になる(監査 M1: 表示していない反応は既読にしない)
describe('ReactionsPanel marks the shown reactions as read for the owner', () => {
  const READ = `/api/v1/me/diaries/2026-12-01/reactions/read`;
  const UNREAD = '/api/v1/me/reactions/unread-count';
  const owned = (id: string, body: string) => ({ id, body, author: { nickname: 'ぼび', avatarUrl: null, isMe: false }, canDelete: true });
  const commentPage = (items: ReturnType<typeof owned>[], nextCursor: string | null = null): CommentPage => ({ items, nextCursor });
  const renderOwner = (isOwner: boolean) =>
    renderRoutes(
      [
        {
          path: '/',
          element: (
            <UnreadProvider>
              <ReactionsPanel handle="alice" date="2026-12-01" isOwner={isOwner} />
            </UnreadProvider>
          ),
        },
      ],
      ['/'],
    );
  const posts = (calls: { url: string; init: RequestInit | undefined }[]) => calls.filter((c) => c.init?.method === 'POST' && c.url === READ);

  it('sends the ids of the shown likes and comments once, then checks the mark again (US6-3)', async () => {
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList({ canLike: false, liked: false }) },
      [`GET ${BASE}/comments`]: { status: 200, body: commentPage([owned('c1', 'いち'), owned('c2', 'に')]) },
      [`POST ${READ}`]: { status: 204 },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderOwner(true);
    await screen.findByRole('heading', { name: 'コメント' });
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(JSON.parse(posts(calls)[0]?.init?.body as string)).toEqual({ ids: ['like-1', 'like-2', 'c1', 'c2'] });
    // 既読化の後に、共通メニューの印を確認し直す(最初の確認と合わせて2回)
    await waitFor(() => {
      expect(calls.filter((c) => c.url === UNREAD)).toHaveLength(2);
    });
    expect(calls.map((c) => c.url).indexOf(READ)).toBeGreaterThan(calls.map((c) => c.url).indexOf(`${BASE}/comments`));
  });

  it('splits more than 1000 shown ids into requests the server accepts (レビュー: 既読化の上限)', async () => {
    const items = Array.from({ length: 1500 }, (_, i) => ({ id: `like-${String(i)}`, author: { nickname: 'ぼび', avatarUrl: null, isMe: false } }));
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList({ canLike: false, liked: false, items }) },
      [`GET ${BASE}/comments`]: { status: 200, body: commentPage([owned('c1', 'いち')]) },
      [`POST ${READ}`]: { status: 204 },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderOwner(true);
    await screen.findByRole('heading', { name: 'コメント' });
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(2);
    });
    const sent = posts(calls).map((c) => (JSON.parse(c.init?.body as string) as { ids: string[] }).ids);
    expect(sent.map((ids) => ids.length)).toEqual([1000, 501]);
    expect(new Set(sent.flat()).size).toBe(1501);
  });

  it('sends only the newly shown ids when 「もっと見る」 adds comments', async () => {
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList({ canLike: false, items: [], liked: false }) },
      [`GET ${BASE}/comments`]: { status: 200, body: commentPage([owned('c1', 'いち')], 'n1') },
      [`GET ${BASE}/comments?cursor=n1`]: { status: 200, body: commentPage([owned('c2', 'に')]) },
      [`POST ${READ}`]: { status: 204 },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderOwner(true);
    await userEvent.click(await screen.findByRole('button', { name: 'もっと見る' }));
    await screen.findByText('に');
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(2);
    });
    expect(posts(calls).map((c) => JSON.parse(c.init?.body as string) as unknown)).toEqual([{ ids: ['c1'] }, { ids: ['c2'] }]);
  });

  it('does not send anything when there are no reactions', async () => {
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList({ canLike: false, items: [], liked: false }) },
      [`GET ${BASE}/comments`]: { status: 200, body: NO_COMMENTS },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderOwner(true);
    await screen.findByText('まだコメントはありません');
    expect(posts(calls)).toHaveLength(0);
  });

  it('never sends it for a follower’s screen (US6-3)', async () => {
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList() },
      [`GET ${BASE}/comments`]: { status: 200, body: commentPage([owned('c1', 'いち')]) },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderOwner(false);
    await screen.findByRole('heading', { name: 'コメント' });
    expect(posts(calls)).toHaveLength(0);
    expect(calls.some((c) => c.url.includes('/reactions/read'))).toBe(false);
  });

  it('shows an error without changing the display when marking as read fails (憲章 VIII)', async () => {
    mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList({ canLike: false, liked: false }) },
      [`GET ${BASE}/comments`]: { status: 200, body: commentPage([owned('c1', 'いち')]) },
      [`POST ${READ}`]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderOwner(true);
    expect((await screen.findByRole('alert')).textContent).toBe('新しい反応の印を更新できませんでした');
    expect(screen.getByText('いち')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'いいね' })).toBeTruthy();
  });
});

// 020 US4: 閲覧画面の「いいね」ボタンは記号と件数だけ(FR-016)
// 042 FR-024b による仕様変更: ボタンの見える内容は記号だけ。件数は名前(aria-label)に含まれ、見える件数は列の LikeLink が出す(likes-page.test.tsx)
describe('ReactionsPanel like button shows only the symbol (020 US4)', () => {
  const others = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `like-${String(i)}`, author: { nickname: `ひと${String(i)}`, avatarUrl: null, isMe: false } }));
  const button = () => screen.getByRole('button', { name: /^いいね/ });

  it('shows the number of listed likes, without the diary in the name (US4-1、US4-5)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList({ items: others(1), liked: false }) } });
    renderPanel();
    await screen.findByRole('heading', { name: 'いいね' });
    expect(button().getAttribute('aria-label')).toBe('いいね 1件');
    expect(button().textContent).toBe('♡');
    expect(button().getAttribute('aria-label')).toBe('いいね 1件');
    expect(within(screen.getByRole('list', { name: 'いいねした人' })).getAllByRole('listitem')).toHaveLength(1);
  });

  it('shows the count of the response right after success, then follows the reloaded list (US4-2、FR-009)', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let liked = false;
    mockFetch({
      [`GET ${BASE}/likes`]: () => ({ status: 200, body: likeList({ items: others(liked ? 3 : 1), liked }) }),
      [`PUT ${BASE}/like`]: () => {
        liked = true;
        return { status: 200, body: { liked: true, likeCount: 2 } };
      },
    });
    const mocked = globalThis.fetch;
    let reads = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      // 操作の後の「いいね」の読み直しだけを止めて、応答の件数が表示されることを確かめる
      if (init?.method !== 'PUT' && typeof input === 'string' && input.endsWith('/likes') && (reads += 1) > 1) await gate;
      return mocked(input, init);
    });
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: 'いいね 1件' }));
    await waitFor(() => {
      expect(button().textContent).toBe('♥');
      expect(button().getAttribute('aria-label')).toBe('いいね 2件');
    });
    expect(button().getAttribute('aria-label')).toBe('いいね 2件');
    release();
    await waitFor(() => {
      expect(button().textContent).toBe('♥');
      expect(button().getAttribute('aria-label')).toBe('いいね 3件');
    });
  });

  it('keeps the symbol and the count when the toggle fails (US4-3)', async () => {
    mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList({ items: others(4), liked: false }) },
      [`PUT ${BASE}/like`]: { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } },
    });
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: 'いいね 4件' }));
    expect((await screen.findByRole('alert')).textContent).toBe('見つかりません');
    expect(button().textContent).toBe('♡');
    expect(button().getAttribute('aria-label')).toBe('いいね 4件');
    expect(button().getAttribute('aria-pressed')).toBe('false');
  });

  it('adds neither a button nor a count to the owner’s screen (US4-6)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList({ items: others(4), canLike: false, liked: false }) } });
    renderPanel(true);
    const heading = await screen.findByRole('heading', { name: 'いいね' });
    expect(screen.queryByRole('button', { name: /^いいね \d+件/ })).toBeNull();
    expect(heading.closest('section')?.textContent).not.toMatch(/[♡♥]|4/);
  });
});

// 続けて押したとき、前の操作の後の読み直しが遅れて届いても、後の状態を古い内容で上書きしない(020 SC-005、FR-009)
describe('ReactionsPanel ignores a likes reload that was overtaken (020 US4)', () => {
  const mine = { id: 'like-mine', author: { nickname: 'ぼび', avatarUrl: null, isMe: true } };
  const button = () => screen.getByRole('button', { name: /^いいね/ });

  /** 「いいね」済みの画面を開き、次の読み直しだけを、内容は要求の時点のまま、届くのを release まで遅らせる */
  async function toggleTwiceWithHeldReload(held: (response: Response) => Response) {
    let liked = true;
    mockFetch({
      [`GET ${BASE}/likes`]: () => ({ status: 200, body: likeList({ items: liked ? [mine] : [], liked }) }),
      [`PUT ${BASE}/like`]: (init) => {
        liked = (JSON.parse(init?.body as string) as { liked: boolean }).liked;
        return { status: 200, body: { liked, likeCount: liked ? 1 : 0 } };
      },
    });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const mocked = globalThis.fetch;
    let reads = 0;
    let delivered = false;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const isRead = init?.method !== 'PUT' && typeof input === 'string' && input.endsWith('/likes');
      const nth = isRead ? (reads += 1) : 0;
      const response = await mocked(input, init);
      if (nth !== 2) return response;
      await gate;
      delivered = true;
      return held(response);
    });
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: 'いいね 1件' }));
    await userEvent.click(await screen.findByRole('button', { name: 'いいね 0件' }));
    await waitFor(() => {
      expect(reads).toBe(3);
      expect(button().textContent).toBe('♥');
      expect(button().getAttribute('aria-label')).toBe('いいね 1件');
    });
    return async () => {
      await act(async () => {
        release();
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(delivered).toBe(true);
    };
  }

  const expectLatest = () => {
    expect(button().textContent).toBe('♥');
    expect(button().getAttribute('aria-label')).toBe('いいね 1件');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(within(screen.getByRole('list', { name: 'いいねした人' })).getAllByRole('listitem')).toHaveLength(1);
  };

  it('keeps the latest state, count and people when the older reload arrives last', async () => {
    const deliver = await toggleTwiceWithHeldReload((response) => response);
    await deliver();
    expectLatest();
  });

  it('does not switch to the error view when the older reload fails last', async () => {
    const deliver = await toggleTwiceWithHeldReload(() => new Response(null, { status: 500 }));
    await deliver();
    expect(screen.queryByRole('alert')).toBeNull();
    expectLatest();
  });
});
