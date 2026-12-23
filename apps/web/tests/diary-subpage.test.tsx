// 042: 「いいね」・コメントのページの共通の枠(contracts/ui.md「共通の枠」)
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ListedDiary } from '@diary/shared';
import { DiarySubpage } from '../src/features/diary/DiarySubpage.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { mockFetch, renderRoutes, signedIn } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DATE = '2026-12-05';
const FULL = formatJapaneseDate(DATE);
const listed = (handle: string, nickname: string, over: { date?: string } = {}): ListedDiary => ({
  date: DATE,
  style: 'text',
  body: 'にっき',
  weather: 'sunny',
  imageUrl: null,
  author: { handle, nickname, hasAvatar: false },
  favorite: false,
  tags: [],
  likeCount: 2,
  commentCount: 3,
  liked: false,
  canLike: handle !== 'alice',
  ...over,
});
const NOT_FOUND = { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } };

function renderPage(kind: 'likes' | 'comments', path: string) {
  return renderRoutes(
    [
      {
        path: '/users/:handle/diaries/:date/likes',
        element: signedIn(<DiarySubpage kind={kind}>{({ diary }) => <p>中身 {diary.likeCount}</p>}</DiarySubpage>),
      },
      { path: '/users/:handle/diaries/:date/comments', element: signedIn(<DiarySubpage kind={kind}>{() => <p>中身</p>}</DiarySubpage>) },
      { path: '/calendar', element: <p>カレンダー</p> },
    ],
    [path],
  );
}

describe('DiarySubpage', () => {
  it('shows a loading message, then the back link, the heading, the icons and the content for your own diary', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockFetch({ [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') } });
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof input === 'string' && input.includes('/diaries/')) await gate;
      return inner(input, init);
    });
    renderPage('likes', `/users/alice/diaries/${DATE}/likes`);
    expect(await screen.findByText('読み込んでいます')).toBeTruthy();
    release();
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(`${FULL}の日記の「いいね」`);
    expect(screen.getByRole('link', { name: '日記に戻る' }).getAttribute('href')).toBe(`/users/alice/diaries/${DATE}`);
    expect(screen.getByText('中身 2')).toBeTruthy();
  });

  it('puts the 7 icons in order for your own diary, with names that do not include the diary, and marks the current page', async () => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') } });
    const { container } = renderPage('comments', `/users/alice/diaries/${DATE}/comments`);
    await screen.findByRole('heading', { level: 1 });
    const row = container.querySelector('.card-reactions');
    const names = [...(row?.querySelectorAll('.icon-link') ?? [])].map((e) => e.getAttribute('aria-label') ?? e.querySelector('.icon-link__name')?.textContent);
    expect(names).toEqual(['いいねを見る 2件', 'コメントを見る 3件', 'みんなの日記を見る', 'お気に入り', '編集する', '削除する', '共有する']);
    expect(screen.getByRole('link', { name: 'コメントを見る 3件' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'いいねを見る 2件' }).hasAttribute('aria-current')).toBe(false);
  });

  it('shows only the like button, its count link and the comment link for someone else’s diary, with the nickname in the heading as text', async () => {
    mockFetch({ [`/api/v1/users/bob/diaries/${DATE}`]: { status: 200, body: listed('bob', '<b>ボブ</b>') } });
    const { container } = renderPage('likes', `/users/bob/diaries/${DATE}/likes`);
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading.textContent).toBe(`<b>ボブ</b>さんの${FULL}の日記の「いいね」`);
    expect(heading.querySelector('b')).toBeNull();
    expect(screen.getByRole('button', { name: 'いいね 2件' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'いいねを見る 2件' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'コメントを見る 3件' })).toBeTruthy();
    for (const name of ['お気に入り', '編集する', '削除する', '共有する']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByRole('link', { name: /編集する|みんなの日記を見る/ })).toBeNull();
    expect(container.querySelectorAll('.card-reactions .icon-link')).toHaveLength(2);
  });

  it('uses the comments heading for the comments page', async () => {
    mockFetch({ [`/api/v1/users/bob/diaries/${DATE}`]: { status: 200, body: listed('bob', 'ボブ') } });
    renderPage('comments', `/users/bob/diaries/${DATE}/comments`);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(`ボブさんの${FULL}の日記のコメント`);
  });

  it.each([
    ['a 404', NOT_FOUND],
    ['a server error', { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } }],
  ])('shows only the error, without heading, icons or content, on %s', async (_name, reply) => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DATE}`]: reply });
    const { container } = renderPage('likes', `/users/alice/diaries/${DATE}/likes`);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByText('中身', { exact: false })).toBeNull();
    expect(screen.queryByRole('link', { name: '日記に戻る' })).toBeNull();
    expect(container.querySelector('.card-reactions')).toBeNull();
  });

  it('does not keep the previous diary when the handle or the date changes', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockFetch({
      [`/api/v1/users/bob/diaries/${DATE}`]: { status: 200, body: listed('bob', 'ボブ') },
      '/api/v1/users/carol/diaries/2026-12-06': { status: 200, body: listed('carol', 'キャロル', { date: '2026-12-06' }) },
    });
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof input === 'string' && input.includes('carol')) await gate;
      return inner(input, init);
    });
    const { router } = renderPage('likes', `/users/bob/diaries/${DATE}/likes`);
    await screen.findByText(/^ボブさんの/);
    await router.navigate('/users/carol/diaries/2026-12-06/likes');
    expect(await screen.findByText('読み込んでいます')).toBeTruthy();
    expect(screen.queryByText(/^ボブさんの/)).toBeNull();
    release();
    expect(await screen.findByText(/^キャロルさんの/)).toBeTruthy();
  });

  it('goes to the calendar with replace after deleting from the page', async () => {
    mockFetch({
      [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') },
      [`DELETE /api/v1/me/diaries/${DATE}`]: { status: 204 },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { router } = renderPage('likes', `/users/alice/diaries/${DATE}/likes`);
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    expect(await screen.findByText('カレンダー')).toBeTruthy();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/calendar');
    });
    expect(router.state.historyAction).toBe('REPLACE');
  });
});
