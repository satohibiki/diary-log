// 042: その日付のみんなの日記のページ(contracts/ui.md の DayFriendsPage)。013 の「友達の日記」の確認(範囲・空の文言)の移し先(E2)
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ListedDiary } from '@diary/shared';
import { DayFriendsPage } from '../src/features/diary/DayFriendsPage.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { NETWORK_ERROR_TITLE } from '../src/lib/api-client.ts';
import { mockFetch, renderRoutes, signedIn } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const DAY = '2026-11-05';
const FUTURE = '2999-12-31';
const notFound = { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } };
const failure = { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } };

const listed = (handle: string, nickname: string, body: string, date = DAY): ListedDiary => ({
  date,
  style: 'text',
  body,
  weather: 'sunny',
  imageUrl: null,
  author: { handle, nickname, hasAvatar: false },
  favorite: false,
  tags: [],
  likeCount: 0,
  commentCount: 0,
  liked: false,
  canLike: handle !== 'alice',
});
const own = (date = DAY) => listed('alice', 'ありす', 'じぶんの日記', date);

function renderPage(handle = 'alice', date = DAY) {
  return renderRoutes([{ path: '/users/:handle/diaries/:date/friends', element: signedIn(<DayFriendsPage />) }], [`/users/${handle}/diaries/${date}/friends`]);
}
const FEED = (date = DAY) => `/api/v1/feed?date=${date}`;
const friendsFeed = (date = DAY) => ({ status: 200, body: { items: [listed('carol', 'きゃろる', 'きゃろるの日記', date), listed('ann', 'あん', 'あんの日記', date)], nextCursor: null } });

describe('DayFriendsPage for a date with your own diary', () => {
  it('shows the back link, the heading, the 7 icons with みんなの日記 as the current page, and the friends’ diaries (US4-1)', async () => {
    const calls = mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: own() }, [FEED()]: friendsFeed() });
    const { container } = renderPage();
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(`${formatJapaneseDate(DAY)}のみんなの日記`);
    expect(screen.getByRole('link', { name: '日記に戻る' }).getAttribute('href')).toBe(`/users/alice/diaries/${DAY}`);
    const friends = await screen.findByRole('region', { name: 'みんなの日記' });
    expect(await within(friends).findByText('きゃろるの日記')).toBeTruthy();
    expect(within(friends).getByText('あんの日記')).toBeTruthy();
    expect(calls.some((c) => c.url === FEED())).toBe(true);
    // 7つの列(ページの先頭の列)。今のページは みんなの日記
    const row = container.querySelector('.card-reactions');
    const names = [...(row?.querySelectorAll('.icon-link') ?? [])].map((e) => e.getAttribute('aria-label') ?? e.querySelector('.icon-link__name')?.textContent);
    expect(names).toEqual(['いいねを見る 0件', 'コメントを見る 0件', 'みんなの日記を見る', 'お気に入り', '編集する', '削除する', '共有する']);
    expect(screen.getAllByRole('link', { name: 'みんなの日記を見る' })[0]?.getAttribute('aria-current')).toBe('page');
  });

  it('gives each friend’s diary the like button and the comment link of the list, and the author icon (013 US1-1〜US1-3、021 FR-002)', async () => {
    const withAvatar = { ...listed('carol', 'きゃろる', 'きゃろるの日記'), author: { handle: 'carol', nickname: 'きゃろる', hasAvatar: true } };
    mockFetch({
      [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: own() },
      [FEED()]: { status: 200, body: { items: [withAvatar], nextCursor: null } },
    });
    renderPage();
    const friends = await screen.findByRole('region', { name: 'みんなの日記' });
    await within(friends).findByText('きゃろるの日記');
    expect(within(friends).getByRole('button', { name: /^いいね \d+件\(きゃろるさんの/ })).toBeTruthy();
    expect(within(friends).getByRole('link', { name: /^コメントを見る 0件\(きゃろるさんの/ }).getAttribute('href')).toBe(`/users/carol/diaries/${DAY}/comments`);
    expect(within(friends).queryByText('この日記を開く')).toBeNull();
    expect(friends.querySelector('.diary-page__author img')?.getAttribute('src')).toMatch(/^\/api\/v1\/users\/carol\/avatar\?v=\d+$/);
  });

  // 013 US4-1、US4-3、FR-016、FR-017: 「みんなの日記」だけが失敗しても、ページの見出しと列は表示したまま、一覧の欄にエラーを出す
  it.each([
    ['500', failure, 'サーバーでエラーが発生しました'],
    ['offline', undefined, NETWORK_ERROR_TITLE],
  ])('keeps the heading and the icons and shows the error in the section when only the list fails (%s)', async (_name, feedReply, message) => {
    mockFetch({
      [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: own() },
      ...(feedReply ? { [FEED()]: feedReply } : {}),
    });
    renderPage();
    const section = await screen.findByRole('region', { name: 'みんなの日記' });
    expect((await within(section).findByRole('alert')).textContent).toBe(message);
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'みんなの日記を見る' })).toHaveLength(1);
    expect(screen.queryByText('この日のみんなの日記はありません。')).toBeNull();
  });

  it('says there are none when nobody wrote on the date (US4-2、013 FR-016)', async () => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: own() }, [FEED()]: { status: 200, body: { items: [], nextCursor: null } } });
    renderPage();
    expect(await screen.findByText('この日のみんなの日記はありません。')).toBeTruthy();
  });
});

describe('DayFriendsPage for a date without your own diary (FR-025)', () => {
  it('offers to write and shows only the friends icon, with the back link to the date screen', async () => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: notFound, [FEED()]: friendsFeed() });
    const { container } = renderPage();
    const write = await screen.findByRole('link', { name: 'この日の日記を書く' });
    expect(write.getAttribute('href')).toBe(`/diaries/new?date=${DAY}`);
    expect(screen.getByRole('link', { name: 'この日の画面に戻る' }).getAttribute('href')).toBe(`/users/alice/diaries/${DAY}`);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${formatJapaneseDate(DAY)}のみんなの日記`);
    const row = container.querySelector('.card-reactions');
    expect(row?.querySelectorAll('.icon-link')).toHaveLength(1);
    expect(within(row as HTMLElement).getByRole('link', { name: 'みんなの日記を見る' }).getAttribute('aria-current')).toBe('page');
    expect(await screen.findByText('きゃろるの日記')).toBeTruthy();
  });

  it('has no write link for a future date but still shows the friends and the icon', async () => {
    mockFetch({ [`/api/v1/users/alice/diaries/${FUTURE}`]: notFound, [FEED(FUTURE)]: friendsFeed(FUTURE) });
    renderPage('alice', FUTURE);
    expect(await screen.findByText('きゃろるの日記')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'この日の日記を書く' })).toBeNull();
    expect(screen.getByRole('link', { name: 'みんなの日記を見る' })).toBeTruthy();
  });
});

describe('DayFriendsPage failures and someone else’s URL', () => {
  it('shows only the error for other failures, without a list or icons', async () => {
    const calls = mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: failure, [FEED()]: friendsFeed() });
    const { container } = renderPage();
    expect((await screen.findByRole('alert')).textContent).toBe('サーバーでエラーが発生しました');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.querySelector('.card-reactions')).toBeNull();
    expect(screen.queryByText('きゃろるの日記')).toBeNull();
    expect(calls.some((c) => c.url.startsWith('/api/v1/feed'))).toBe(false);
  });

  it.each([
    ['another user’s handle', 'bobby', DAY],
    ['an invalid date', 'alice', '2026-13-40'],
  ])('shows only “見つかりません” without any request for %s (US8-1、US8-4)', async (_name, handle, date) => {
    const calls = mockFetch({});
    renderPage(handle, date);
    expect((await screen.findByRole('alert')).textContent).toBe('見つかりません');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(calls.filter((c) => c.url !== '/api/v1/me')).toHaveLength(0);
  });
});
