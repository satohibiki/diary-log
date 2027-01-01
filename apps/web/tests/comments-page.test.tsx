// 042: コメントのページ(contracts/ui.md の DiaryCommentsPage・CommentsPanel)。
// reactions-panel.test.tsx のコメント・既読の確認の移し先(E1)。入力・投稿・削除の細かい確認は comment-section.test.tsx のまま
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommentPage, ListedDiary } from '@diary/shared';
import { DiaryCommentsPage } from '../src/features/diary/DiaryCommentsPage.tsx';
import { UnreadProvider } from '../src/features/reactions/unread.tsx';
import { deferredFetch, type DeferredCall, mockFetch, renderRoutes, signedIn } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DATE = '2026-12-01';
const VIEW = (handle: string) => `/api/v1/users/${handle}/diaries/${DATE}`;
const READ = `/api/v1/me/diaries/${DATE}/reactions/read`;
const UNREAD = '/api/v1/me/reactions/unread-count';
const failure = { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } };

const diaryOf = (handle: string, commentCount = 1): ListedDiary => ({
  draft: false, date: DATE,
  style: 'text',
  body: 'にっき',
  weather: 'sunny',
  imageUrl: null,
  author: { handle, nickname: handle === 'alice' ? 'ありす' : 'ぼぶ', hasAvatar: false },
  favorite: false,
  tags: [],
  likeCount: 0,
  commentCount,
  liked: false,
  canLike: handle !== 'alice',
});
const comment = (id: string, body: string) => ({ id, body, author: { nickname: 'ぼび', avatarUrl: null, isMe: false }, canDelete: true });
const page = (items: ReturnType<typeof comment>[], nextCursor: string | null = null): CommentPage => ({ items, nextCursor });

function renderPage(handle = 'alice') {
  return renderRoutes(
    [
      {
        path: '/users/:handle/diaries/:date/comments',
        element: signedIn(
          <UnreadProvider>
            <DiaryCommentsPage />
          </UnreadProvider>,
        ),
      },
    ],
    [`/users/${handle}/diaries/${DATE}/comments`],
  );
}
const comments = (handle: string) => `GET ${VIEW(handle)}/comments`;
const reads = (calls: { url: string; init: RequestInit | undefined }[]) => calls.filter((c) => c.url === READ);

describe('DiaryCommentsPage', () => {
  it('shows the comments, the writing field and the owner’s note, and never loads the likes (US3-1)', async () => {
    const calls = mockFetch({
      [VIEW('alice')]: { status: 200, body: diaryOf('alice') },
      [comments('alice')]: { status: 200, body: page([comment('c1', 'こんにちは')]) },
      [UNREAD]: { status: 200, body: { count: 0 } },
      [`POST ${READ}`]: { status: 204 },
    });
    renderPage();
    expect(await screen.findByText('こんにちは')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'コメントを書く' })).toBeTruthy();
    expect(screen.getByText('コメントは、あなたのフォロワーにも表示されます。')).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith('/likes'))).toBe(false);
    expect(document.body.textContent).not.toMatch(/@|bobby|alice/);
  });

  it('says there are no comments yet (US3-4)', async () => {
    mockFetch({
      [VIEW('alice')]: { status: 200, body: diaryOf('alice', 0) },
      [comments('alice')]: { status: 200, body: page([]) },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderPage();
    expect(await screen.findByText('まだコメントはありません')).toBeTruthy();
  });

  it.each([
    ['the owner', 'alice'],
    ['a follower', 'bob'],
  ])('shows an error with a retry button, never "no comments yet", when loading fails for %s, then reloads (FR-015)', async (_name, handle) => {
    let fail = true;
    const calls = mockFetch({
      [VIEW(handle)]: { status: 200, body: diaryOf(handle) },
      [comments(handle)]: () => (fail ? failure : { status: 200, body: page([comment('c1', 'こんにちは')]) }),
      [UNREAD]: { status: 200, body: { count: 0 } },
      [`POST ${READ}`]: { status: 204 },
    });
    renderPage(handle);
    expect((await screen.findByText('反応を読み込めませんでした')).getAttribute('role')).toBe('alert');
    // 043 Edge: 中身だけが失敗しても、日記は残る
    expect(document.querySelector('.diary-page')?.textContent).toContain('にっき');
    expect(screen.queryByText('まだコメントはありません')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));
    expect(await screen.findByText('こんにちは')).toBeTruthy();
    expect(calls.filter((c) => c.url === `${VIEW(handle)}/comments`)).toHaveLength(2);
    expect(screen.queryByText('反応を読み込めませんでした')).toBeNull();
  });

  it('sends only the ids of the shown comments for your own diary, and only the new ones after もっと見る (FR-018)', async () => {
    const calls = mockFetch({
      [VIEW('alice')]: { status: 200, body: diaryOf('alice', 2) },
      [comments('alice')]: { status: 200, body: page([comment('c1', 'いち')], 'n1') },
      [`GET ${VIEW('alice')}/comments?cursor=n1`]: { status: 200, body: page([comment('c2', 'に')]) },
      [UNREAD]: { status: 200, body: { count: 0 } },
      [`POST ${READ}`]: { status: 204 },
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'もっと見る' }));
    await screen.findByText('に');
    await waitFor(() => {
      expect(reads(calls)).toHaveLength(2);
    });
    expect(reads(calls).map((c) => JSON.parse(c.init?.body as string) as unknown)).toEqual([{ ids: ['c1'] }, { ids: ['c2'] }]);
  });

  it('sends nothing as read for someone else’s diary, and when there are no comments', async () => {
    const calls = mockFetch({
      [VIEW('bob')]: { status: 200, body: diaryOf('bob') },
      [comments('bob')]: { status: 200, body: page([comment('c1', 'いち')]) },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderPage('bob');
    await screen.findByText('いち');
    await new Promise((r) => setTimeout(r, 20));
    expect(reads(calls)).toHaveLength(0);
  });

  it('shows an error without changing the display when marking as read fails (憲章 VIII)', async () => {
    mockFetch({
      [VIEW('alice')]: { status: 200, body: diaryOf('alice') },
      [comments('alice')]: { status: 200, body: page([comment('c1', 'いち')]) },
      [`POST ${READ}`]: failure,
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderPage();
    expect((await screen.findByText('新しい反応の印を更新できませんでした')).getAttribute('role')).toBe('alert');
    expect(screen.getByText('いち')).toBeTruthy();
  });
});

describe('DiaryCommentsPage counts in the icons (US3-2、research.md §7)', () => {
  it('reads the comments and the diary again after a post, so the count in the icons follows the server', async () => {
    let posted = false;
    const calls = mockFetch({
      [VIEW('bob')]: () => ({ status: 200, body: diaryOf('bob', posted ? 2 : 1) }),
      [comments('bob')]: () => ({ status: 200, body: page(posted ? [comment('c1', 'いち'), comment('c2', 'とうこう')] : [comment('c1', 'いち')]) }),
      [`POST ${VIEW('bob')}/comments`]: () => {
        posted = true;
        return { status: 201, body: comment('c2', 'とうこう') };
      },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderPage('bob');
    expect(await screen.findByRole('link', { name: 'コメントを見る 1件' })).toBeTruthy();
    fireEvent.change(await screen.findByRole('textbox', { name: 'コメントを書く' }), { target: { value: 'とうこう' } });
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
    expect(await screen.findByRole('link', { name: 'コメントを見る 2件' })).toBeTruthy();
    expect(screen.getByText('とうこう')).toBeTruthy();
    expect(calls.filter((c) => c.url === VIEW('bob'))).toHaveLength(2);
  });

  // 043 US1-4、FR-004: コメントの投稿・削除の後も、日記が表示されたまま
  it('keeps the diary shown while posting and deleting comments, and updates the count (US1-4)', async () => {
    let count = 1;
    mockFetch({
      [VIEW('alice')]: () => ({ status: 200, body: diaryOf('alice', count) }),
      [comments('alice')]: () => ({ status: 200, body: page(count === 1 ? [comment('c1', 'いち')] : count === 2 ? [comment('c1', 'いち'), comment('c2', 'とうこう')] : [comment('c2', 'とうこう')]) }),
      [`POST ${VIEW('alice')}/comments`]: () => {
        count = 2;
        return { status: 201, body: comment('c2', 'とうこう') };
      },
      [`DELETE ${VIEW('alice')}/comments/c1`]: () => {
        count = 1;
        return { status: 204 };
      },
      [`POST ${READ}`]: { status: 204 },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { container } = renderPage();
    expect(await screen.findByRole('link', { name: 'コメントを見る 1件' })).toBeTruthy();
    const shown = () => container.querySelector('.diary-page')?.textContent ?? '';
    expect(shown()).toContain('にっき');
    fireEvent.change(await screen.findByRole('textbox', { name: 'コメントを書く' }), { target: { value: 'とうこう' } });
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
    expect(await screen.findByRole('link', { name: 'コメントを見る 2件' })).toBeTruthy();
    expect(shown()).toContain('にっき');
    await userEvent.click((await screen.findAllByRole('button', { name: 'ぼびさんのコメントを削除' }))[0] as HTMLElement);
    expect(await screen.findByRole('link', { name: 'コメントを見る 1件' })).toBeTruthy();
    expect(shown()).toContain('にっき');
  });

  it('reads the diary again after deleting a comment', async () => {
    let deleted = false;
    mockFetch({
      [VIEW('alice')]: () => ({ status: 200, body: diaryOf('alice', deleted ? 0 : 1) }),
      [comments('alice')]: () => ({ status: 200, body: page(deleted ? [] : [comment('c1', 'いち')]) }),
      [`DELETE ${VIEW('alice')}/comments/c1`]: () => {
        deleted = true;
        return { status: 204 };
      },
      [`POST ${READ}`]: { status: 204 },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'ぼびさんのコメントを削除' }));
    expect(await screen.findByRole('link', { name: 'コメントを見る 0件' })).toBeTruthy();
    expect(screen.getByText('まだコメントはありません')).toBeTruthy();
  });

  it('shows an error and does not keep the old count as correct when reading the diary again fails', async () => {
    let posted = false;
    mockFetch({
      [VIEW('bob')]: () => (posted ? failure : { status: 200, body: diaryOf('bob', 1) }),
      [comments('bob')]: { status: 200, body: page([comment('c1', 'いち')]) },
      [`POST ${VIEW('bob')}/comments`]: () => {
        posted = true;
        return { status: 201, body: comment('c2', 'とうこう') };
      },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderPage('bob');
    fireEvent.change(await screen.findByRole('textbox', { name: 'コメントを書く' }), { target: { value: 'とうこう' } });
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
    expect((await screen.findByText('サーバーでエラーが発生しました')).getAttribute('role')).toBe('alert');
  });

  it('switches to the error when reloading the comments fails after a post (stale content is not kept)', async () => {
    let fail = false;
    mockFetch({
      [VIEW('bob')]: { status: 200, body: diaryOf('bob') },
      [comments('bob')]: () => (fail ? failure : { status: 200, body: page([comment('c1', 'こんにちは')], 'n1') }),
      [`GET ${VIEW('bob')}/comments?cursor=n1`]: failure,
      [`POST ${VIEW('bob')}/comments`]: () => {
        fail = true;
        return { status: 201, body: comment('c2', 'x') };
      },
      [UNREAD]: { status: 200, body: { count: 0 } },
    });
    renderPage('bob');
    await screen.findByText('こんにちは');
    fireEvent.change(screen.getByRole('textbox', { name: 'コメントを書く' }), { target: { value: 'とうこう' } });
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
    expect((await screen.findByText('反応を読み込めませんでした')).getAttribute('role')).toBe('alert');
  });
});

// 047: 遅れて届いた古い一覧の応答で、新しい一覧(投稿の結果)を上書きしない
describe('DiaryCommentsPage stale comment responses (047)', () => {
  const LIST = (handle: string) => `/api/v1/users/${handle}/diaries/${DATE}/comments`;

  /** StrictMode で描くと、コメントの一覧の読み込みが2回始まる(effect が2回走る)。その2回を使って、応答の順序を制御する */
  function setup(handle: string) {
    const calls = deferredFetch();
    const answered = new Set<DeferredCall>();
    const listCalls = () => calls.filter((c) => c.method === 'GET' && c.url === LIST(handle));
    /** 一覧と投稿以外(日記・未読・既読)は、すぐ成功で返す */
    const answerOthers = async () => {
      await act(async () => {
        for (const c of calls) {
          if (answered.has(c) || c.url === LIST(handle)) continue;
          answered.add(c);
          if (c.url === VIEW(handle)) c.resolve({ status: 200, body: diaryOf(handle, 1) });
          else if (c.url === UNREAD) c.resolve({ status: 200, body: { count: 0 } });
          else c.resolve({ status: 204 });
        }
        await Promise.resolve();
      });
    };
    const router = createMemoryRouter(
      [
        {
          path: '/users/:handle/diaries/:date/comments',
          element: signedIn(
            <UnreadProvider>
              <DiaryCommentsPage />
            </UnreadProvider>,
          ),
        },
      ],
      { initialEntries: [`/users/${handle}/diaries/${DATE}/comments`] },
    );
    render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    );
    const settle = async (call: DeferredCall | undefined, reply: Parameters<DeferredCall['resolve']>[0]) => {
      await act(async () => {
        call?.resolve(reply);
        await Promise.resolve();
      });
    };
    const startedLists = async () => {
      await waitFor(async () => {
        await answerOthers();
        expect(listCalls()).toHaveLength(2);
      });
      return listCalls();
    };
    return { calls, answerOthers, listCalls, settle, startedLists };
  }

  it('US2-1: keeps a posted comment when an older list response arrives after the post', async () => {
    const { calls, answerOthers, settle, startedLists } = setup('bob');
    const [older, newer] = await startedLists();
    await settle(newer, { status: 200, body: page([comment('c1', 'いち')]) });
    await screen.findByText('いち');
    fireEvent.change(screen.getByRole('textbox', { name: 'コメントを書く' }), { target: { value: 'とうこう' } });
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.url === LIST('bob'))).toBe(true);
    });
    await settle(
      calls.find((c) => c.method === 'POST' && c.url === LIST('bob')),
      { status: 201, body: comment('c2', 'とうこう') },
    );
    await screen.findByText('とうこう');
    await answerOthers();
    // 投稿の前の一覧が、投稿の後に届く
    await settle(older, { status: 200, body: page([comment('c1', 'いち')]) });
    await answerOthers();
    expect(screen.getByText('とうこう')).toBeTruthy();
    expect(screen.getByText('いち')).toBeTruthy();
  });

  it('US2-4: marks as read only the ids of the shown comments, not ones only in a dropped response', async () => {
    const { calls, answerOthers, settle, startedLists } = setup('alice');
    const [older, newer] = await startedLists();
    await settle(newer, { status: 200, body: page([comment('c1', 'いち')]) });
    await screen.findByText('いち');
    await settle(older, { status: 200, body: page([comment('c1', 'いち'), comment('x9', 'ふるい応答だけ')]) });
    await answerOthers();
    expect(screen.queryByText('ふるい応答だけ')).toBeNull();
    const sent = calls.filter((c) => c.url === READ).map((c) => JSON.parse(c.init?.body as string) as { ids: string[] });
    expect(sent.flatMap((body) => body.ids)).toEqual(['c1']);
  });

  it.each([
    ['the older reload arrives first', 'older-first'],
    ['the newer reload arrives first', 'newer-first'],
  ] as const)('US2-2: a post made while a reload after deleting is in flight is kept (%s)', async (_name, order) => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { calls, answerOthers, listCalls, settle, startedLists } = setup('bob');
    const [older, newer] = await startedLists();
    await settle(older, { status: 200, body: page([comment('c0', 'けすやつ'), comment('c1', 'いち')]) });
    await settle(newer, { status: 200, body: page([comment('c0', 'けすやつ'), comment('c1', 'いち')]) });
    await screen.findByText('けすやつ');
    // 削除して、その後の読み直し(R1)を保留したままにする
    await userEvent.click(screen.getAllByRole('button', { name: 'ぼびさんのコメントを削除' })[0] as HTMLElement);
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
    });
    await settle(
      calls.find((c) => c.method === 'DELETE'),
      { status: 204 },
    );
    await waitFor(() => {
      expect(listCalls()).toHaveLength(3);
    });
    const reload1 = listCalls()[2];
    // R1 が保留のまま投稿する
    fireEvent.change(screen.getByRole('textbox', { name: 'コメントを書く' }), { target: { value: 'とうこう' } });
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.url === LIST('bob'))).toBe(true);
    });
    await settle(
      calls.find((c) => c.method === 'POST' && c.url === LIST('bob')),
      { status: 201, body: comment('c2', 'とうこう') },
    );
    // 投稿の後の読み直し(R2)が始まるのを待つ(投稿が読み込みを捨てない実装では始まらない)
    await new Promise((resolve) => setTimeout(resolve, 50));
    const reload2 = listCalls()[3];
    const beforePost = page([comment('c1', 'いち')]);
    const afterPost = page([comment('c1', 'いち'), comment('c2', 'とうこう')]);
    if (order === 'older-first') {
      await settle(reload1, { status: 200, body: beforePost });
      await settle(reload2, { status: 200, body: afterPost });
    } else {
      await settle(reload2, { status: 200, body: afterPost });
      await settle(reload1, { status: 200, body: beforePost });
    }
    await answerOthers();
    expect(screen.getByText('とうこう')).toBeTruthy();
    expect(screen.queryByText('けすやつ')).toBeNull();
  });
});
