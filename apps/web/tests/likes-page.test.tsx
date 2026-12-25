// 042: 「いいね」のページ(contracts/ui.md の DiaryLikesPage・LikesPanel)。
// reactions-panel.test.tsx の「いいね」の確認の移し先(E1)。件数の列は DiarySubpage、既読の送信は useMarkReactionsRead
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LikeList, ListedDiary } from '@diary/shared';
import { DiaryLikesPage } from '../src/features/diary/DiaryLikesPage.tsx';
import { UnreadProvider } from '../src/features/reactions/unread.tsx';
import { heartOf, mockFetch, tallyOf, renderRoutes, signedIn } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const DATE = '2026-12-01';
const VIEW = `/api/v1/users/alice/diaries/${DATE}`;
const READ = `/api/v1/me/diaries/${DATE}/reactions/read`;
const UNREAD = '/api/v1/me/reactions/unread-count';
const AVATAR = `${VIEW}/reactions/like-2/avatar`;
const ERROR_500 = { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } };

const diaryOf = (handle: string, over: { likeCount?: number; liked?: boolean } = {}): ListedDiary => ({
  date: DATE,
  style: 'text',
  body: 'にっき',
  weather: 'sunny',
  imageUrl: null,
  author: { handle, nickname: handle === 'alice' ? 'ありす' : 'ぼぶ', hasAvatar: false },
  favorite: false,
  tags: [],
  likeCount: over.likeCount ?? 2,
  commentCount: 0,
  liked: over.liked ?? false,
  canLike: handle !== 'alice',
});
const likeList = (over: Partial<LikeList> = {}): LikeList => ({
  items: [
    { id: 'like-1', author: { nickname: 'ぼび', avatarUrl: null, isMe: false } },
    { id: 'like-2', author: { nickname: 'ふぃおな', avatarUrl: AVATAR, isMe: true } },
  ],
  liked: true,
  canLike: true,
  ...over,
});

function renderPage(path = `/users/alice/diaries/${DATE}/likes`) {
  return renderRoutes(
    [
      {
        path: '/users/:handle/diaries/:date/likes',
        element: signedIn(
          <UnreadProvider>
            <DiaryLikesPage />
          </UnreadProvider>,
        ),
      },
    ],
    [path],
  );
}
const baseRoutes = (handle: string, diary: ListedDiary, likes: LikeList | (() => LikeList)) => ({
  [`/api/v1/users/${handle}/diaries/${DATE}`]: { status: 200, body: diary },
  [`GET /api/v1/users/${handle}/diaries/${DATE}/likes`]: () => ({ status: 200, body: typeof likes === 'function' ? likes() : likes }),
  [UNREAD]: { status: 200, body: { count: 0 } },
  [`POST ${READ}`]: { status: 204 },
});

describe('DiaryLikesPage', () => {
  it('lists the people who liked with nicknames and decorative avatars, and never loads the comments (US2-1)', async () => {
    const calls = mockFetch(baseRoutes('alice', diaryOf('alice'), likeList()));
    renderPage();
    const items = within(await screen.findByRole('list', { name: 'いいねした人' })).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual(['ぼび', 'ふぃおな(あなた)']);
    const images = document.querySelectorAll('.reaction-list img');
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute('alt')).toBe('');
    expect(images[0]?.getAttribute('src')).toBe(AVATAR);
    expect(calls.some((c) => c.url.endsWith('/comments'))).toBe(false);
    expect(document.body.textContent).not.toMatch(/@|bobby/);
  });

  it('says there are no likes yet, without any number (US2-2)', async () => {
    mockFetch(baseRoutes('alice', diaryOf('alice', { likeCount: 0 }), likeList({ items: [], liked: false, canLike: false })));
    renderPage();
    expect(await screen.findByText('まだ「いいね」はありません')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'いいねした人' })).toBeNull();
  });

  it('shows an error with a retry button instead of "no likes yet" when loading fails, then reloads (FR-015)', async () => {
    let fail = true;
    const routes = baseRoutes('alice', diaryOf('alice'), likeList());
    const calls = mockFetch({
      ...routes,
      [`GET /api/v1/users/alice/diaries/${DATE}/likes`]: () => (fail ? ERROR_500 : { status: 200, body: likeList() }),
    });
    renderPage();
    expect((await screen.findByText('反応を読み込めませんでした')).getAttribute('role')).toBe('alert');
    // 043 Edge: 中身だけが失敗しても、日記は残る
    expect(document.querySelector('.diary-page')?.textContent).toContain('にっき');
    expect(screen.queryByText('まだ「いいね」はありません')).toBeNull();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));
    expect(await screen.findByRole('list', { name: 'いいねした人' })).toBeTruthy();
    expect(calls.filter((c) => c.url === `${VIEW}/likes`)).toHaveLength(2);
  });

  it('sends only the ids of the shown likes for your own diary, then checks the unread mark again (FR-018)', async () => {
    const calls = mockFetch(baseRoutes('alice', diaryOf('alice'), likeList({ canLike: false, liked: false })));
    renderPage();
    await screen.findByRole('list', { name: 'いいねした人' });
    await waitFor(() => {
      expect(calls.filter((c) => c.url === READ)).toHaveLength(1);
    });
    expect(JSON.parse(calls.find((c) => c.url === READ)?.init?.body as string)).toEqual({ ids: ['like-1', 'like-2'] });
    await waitFor(() => {
      expect(calls.filter((c) => c.url === UNREAD).length).toBeGreaterThanOrEqual(2);
    });
  });

  it('sends nothing as read for someone else’s diary', async () => {
    const calls = mockFetch(baseRoutes('bob', diaryOf('bob'), likeList()));
    renderPage(`/users/bob/diaries/${DATE}/likes`);
    await screen.findByRole('list', { name: 'いいねした人' });
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.some((c) => c.url.includes('/reactions/read'))).toBe(false);
  });

  it('shows an error without changing the display when marking as read fails (憲章 VIII)', async () => {
    mockFetch({ ...baseRoutes('alice', diaryOf('alice'), likeList({ canLike: false, liked: false })), [`POST ${READ}`]: ERROR_500 });
    renderPage();
    expect((await screen.findByText('新しい反応の印を更新できませんでした')).getAttribute('role')).toBe('alert');
    expect(screen.getByRole('list', { name: 'いいねした人' })).toBeTruthy();
  });
});

// 043 US3-2・US3-3、FR-004
describe('DiaryLikesPage shows the diary (043)', () => {
  it('shows someone else’s diary with the writer and only the like button and the two links', async () => {
    mockFetch(baseRoutes('bob', diaryOf('bob'), likeList()));
    const { container } = renderPage(`/users/bob/diaries/${DATE}/likes`);
    await screen.findByRole('list', { name: 'いいねした人' });
    const page = container.querySelector('.diary-page') as HTMLElement;
    expect(page.textContent).toContain('にっき');
    expect(page.querySelector('.diary-page__nickname')?.textContent).toBe('ぼぶ');
    // 044 FR-005 による仕様変更: 「いいねを見る N件」は「いいねした人を見る N件」になり、ボタンの後ろに並ぶ
    expect([...container.querySelectorAll('.card-reactions .icon-link, .card-reactions .likers-link')].map((e) => e.getAttribute('aria-label'))).toEqual(['いいね 2件', 'いいねした人を見る 2件', 'コメントを見る 0件']);
    expect(screen.getByRole('button', { name: 'いいね 2件' })).toBeTruthy();
  });

  it('keeps the diary shown after pressing ♡, and the count follows the response', async () => {
    const calls = mockFetch({
      ...baseRoutes('bob', diaryOf('bob', { likeCount: 0 }), likeList({ items: [], liked: false })),
      [`PUT /api/v1/users/bob/diaries/${DATE}/like`]: { status: 200, body: { liked: true, likeCount: 1 } },
    });
    const { container } = renderPage(`/users/bob/diaries/${DATE}/likes`);
    await userEvent.click(await screen.findByRole('button', { name: 'いいね 0件' }));
    expect(await screen.findByRole('button', { name: 'いいね 1件' })).toBeTruthy();
    expect(container.querySelector('.diary-page')?.textContent).toContain('にっき');
    expect(calls.some((c) => c.init?.method === 'PUT')).toBe(true);
  });
});

describe('DiaryLikesPage like button (someone else’s diary)', () => {
  it('toggles with the keyboard, changes the count in the icons from the response and reloads the list (US6-2)', async () => {
    let state = likeList({ items: [], liked: false });
    const calls = mockFetch({
      ...baseRoutes('bob', diaryOf('bob', { likeCount: 0 }), () => state),
      [`PUT /api/v1/users/bob/diaries/${DATE}/like`]: () => {
        state = likeList({ items: [{ id: 'like-9', author: { nickname: 'わたし', avatarUrl: null, isMe: true } }], liked: true });
        return { status: 200, body: { liked: true, likeCount: 1 } };
      },
    });
    renderPage(`/users/bob/diaries/${DATE}/likes`);
    const button = await screen.findByRole('button', { name: 'いいね 0件' });
    expect(heartOf(button)).toBe('♡');
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: '日記に戻る' }));
    await user.tab();
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');
    const pressed = await screen.findByRole('button', { name: 'いいね 1件' });
    expect(pressed.getAttribute('aria-pressed')).toBe('true');
    expect(heartOf(pressed)).toBe('♥');
    expect(tallyOf(pressed)).toBe('1');
    expect(screen.getByRole('link', { name: 'いいねした人を見る 1件' })).toBeTruthy();
    expect((await screen.findAllByRole('listitem')).map((i) => i.textContent)).toEqual(['わたし(あなた)']);
    expect(calls.filter((c) => c.url === `/api/v1/users/bob/diaries/${DATE}/likes`)).toHaveLength(2);
    expect(JSON.parse(calls.find((c) => c.init?.method === 'PUT')?.init?.body as string)).toEqual({ liked: true });
  });

  it('keeps the display and shows an error when the toggle fails', async () => {
    mockFetch({
      ...baseRoutes('bob', diaryOf('bob', { likeCount: 0 }), likeList({ items: [], liked: false })),
      [`PUT /api/v1/users/bob/diaries/${DATE}/like`]: ERROR_500,
    });
    renderPage(`/users/bob/diaries/${DATE}/likes`);
    await userEvent.click(await screen.findByRole('button', { name: 'いいね 0件' }));
    expect((await screen.findByText('サーバーでエラーが発生しました')).getAttribute('role')).toBe('alert');
    expect(screen.getByRole('button', { name: 'いいね 0件' }).getAttribute('aria-pressed')).toBe('false');
    expect(heartOf(screen.getByRole('button', { name: 'いいね 0件' }))).toBe('♡');
    expect(tallyOf(screen.getByRole('button', { name: 'いいね 0件' }))).toBe('0');
    // 044 FR-006: 「いいね」のページでは 0件でも出す
    expect(screen.getByRole('link', { name: 'いいねした人を見る 0件' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByText('まだ「いいね」はありません')).toBeTruthy();
  });
});

// 続けて押したとき、前の操作の後の読み直しが遅れて届いても、後の状態を古い内容で上書きしない(020 SC-005。ReactionsPanel の確認の移し先)
describe('DiaryLikesPage ignores a likes reload that was overtaken', () => {
  const mine = { id: 'like-mine', author: { nickname: 'ぼび', avatarUrl: null, isMe: true } };
  const button = () => screen.getByRole('button', { name: /^いいね \d+件$/ });
  const countLink = () => screen.getByRole('link', { name: /^いいねした人を見る/ });

  async function toggleTwiceWithHeldReload(held: (response: Response) => Response) {
    let liked = true;
    mockFetch({
      ...baseRoutes('bob', diaryOf('bob', { likeCount: 1, liked: true }), () => likeList({ items: liked ? [mine] : [], liked })),
      [`PUT /api/v1/users/bob/diaries/${DATE}/like`]: (init) => {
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
    renderPage(`/users/bob/diaries/${DATE}/likes`);
    await userEvent.click(await screen.findByRole('button', { name: 'いいね 1件' }));
    await userEvent.click(await screen.findByRole('button', { name: 'いいね 0件' }));
    await waitFor(() => {
      expect(reads).toBe(3);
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
    expect(heartOf(button())).toBe('♥');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(tallyOf(button())).toBe('1');
    expect(countLink().getAttribute('aria-label')).toBe('いいねした人を見る 1件');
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
    expect(screen.queryByText('反応を読み込めませんでした')).toBeNull();
    expectLatest();
  });
});
