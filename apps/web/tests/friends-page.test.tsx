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
  draft: false,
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
  it('shows the back link, the heading, your diary, the 7 icons with みんなの日記 as the current page, and the friends’ diaries (US4-1, 043 US2-1)', async () => {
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
    const names = [...(row?.querySelectorAll('.icon-link:not(.like-count), .likers-link') ?? [])].map((e) => e.getAttribute('aria-label') ?? e.querySelector('.icon-link__name')?.textContent);
    // 044 FR-006 による仕様変更: 0件の日記には「いいねした人」が出ない(「いいね」のページではないため)
    expect(names).toEqual(['コメントを見る 0件', 'みんなの日記を見る', 'お気に入り', '編集する', '削除する', '共有する']);
    expect(screen.getAllByRole('link', { name: 'みんなの日記を見る' })[0]?.getAttribute('aria-current')).toBe('page');
    // 043 FR-003: 戻る → 見出し → 自分の日記(欄の外)→ 列 → みんなの日記の欄
    const ownPage = [...container.querySelectorAll('.diary-page')].find((e) => !friends.contains(e)) as HTMLElement;
    expect(ownPage.textContent).toContain('じぶんの日記');
    const order = [screen.getByRole('link', { name: '日記に戻る' }), screen.getByRole('heading', { level: 1 }), ownPage, row as HTMLElement, friends];
    for (let i = 0; i < order.length - 1; i++) {
      expect(order[i]?.compareDocumentPosition(order[i + 1] as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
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
    // 043 Edge: 一覧だけが失敗しても、自分の日記は残る
    expect(screen.getByText('じぶんの日記')).toBeTruthy();
    expect(screen.queryByText('この日のみんなの日記はありません。')).toBeNull();
  });

  it('says there are none when nobody wrote on the date (US4-2、013 FR-016)', async () => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: own() }, [FEED()]: { status: 200, body: { items: [], nextCursor: null } } });
    renderPage();
    expect(await screen.findByText('この日のみんなの日記はありません。')).toBeTruthy();
    expect(screen.getByText('じぶんの日記')).toBeTruthy();
  });

  // 043 M3: 自分の日記の書き手のアイコンの URL に番号が付く
  it('passes avatarVersion to your diary so the avatar URL has a numeric version (043)', async () => {
    const withAvatar = { ...own(), author: { handle: 'alice', nickname: 'ありす', hasAvatar: true } };
    mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: withAvatar }, [FEED()]: { status: 200, body: { items: [], nextCursor: null } } });
    const { container } = renderPage();
    await screen.findByText('この日のみんなの日記はありません。');
    expect(container.querySelector('.diary-page__author img')?.getAttribute('src')).toMatch(/^\/api\/v1\/users\/alice\/avatar\?v=\d+$/);
  });
});

// 046 US3-1、US3-5、US3-6、FR-011: 戻るリンクは、見える文字を持たない戻るアイコンで、見出しより前にある
describe('DayFriendsPage back icon (046)', () => {
  it.each([
    ['with your diary', '日記に戻る', { status: 200, body: own() }],
    ['without your diary', 'この日の画面に戻る', notFound],
  ] as const)('shows the back link as an icon without visible text, before the heading, %s', async (_label, name, reply) => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: reply, [FEED()]: friendsFeed() });
    renderPage();
    const heading = await screen.findByRole('heading', { level: 1 });
    const link = screen.getByRole('link', { name });
    expect(link.classList.contains('back-link')).toBe(true);
    expect(link.querySelector('svg')).not.toBeNull();
    expect(link.textContent).toBe(name);
    expect(link.querySelector('.icon-link__name')?.textContent).toBe(name);
    expect(link.compareDocumentPosition(heading)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

// 055 FR-004・FR-005: 戻るリンクと見出しは同じ .back-link-heading の中。見出しの文言は変えない
describe('DayFriendsPage back icon in the same row as the heading (055)', () => {
  it.each([
    ['with your diary', '日記に戻る', { status: 200, body: own() }],
    ['without your diary', 'この日の画面に戻る', notFound],
  ] as const)('puts the back link and the heading in the same .back-link-heading, %s', async (_label, name, reply) => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: reply, [FEED()]: friendsFeed() });
    renderPage();
    const heading = await screen.findByRole('heading', { level: 1 });
    const link = screen.getByRole('link', { name });
    expect(link.closest('.back-link-heading')).not.toBeNull();
    expect(link.closest('.back-link-heading')).toBe(heading.parentElement);
    expect(heading.textContent).toBe(`${formatJapaneseDate(DAY)}のみんなの日記`);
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
    // 043 FR-005: 自分の日記の欄も「日記がありません」も出さない。日記は友達のものだけ
    expect(screen.queryByText(/日記がありません/)).toBeNull();
    const region = screen.getByRole('region', { name: 'みんなの日記' });
    expect([...container.querySelectorAll('.diary-page')].filter((e) => !region.contains(e))).toHaveLength(0);
  });

  it('has no write link for a future date but still shows the friends and the icon', async () => {
    mockFetch({ [`/api/v1/users/alice/diaries/${FUTURE}`]: notFound, [FEED(FUTURE)]: friendsFeed(FUTURE) });
    renderPage('alice', FUTURE);
    expect(await screen.findByText('きゃろるの日記')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'この日の日記を書く' })).toBeNull();
    expect(screen.getByRole('link', { name: 'みんなの日記を見る' })).toBeTruthy();
  });
});

// 043 US1-5、FR-007、脅威 T1
describe('DayFriendsPage shows your diary as text (043)', () => {
  it('shows markup in the body, tags and nickname as text and creates no elements', async () => {
    const risky: ListedDiary = { ...own(), body: '<script>alert(1)</script>', tags: ['<img src=x onerror=alert(1)>'], author: { handle: 'alice', nickname: '<b>ありす</b>', hasAvatar: false } };
    mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: risky }, [FEED()]: { status: 200, body: { items: [], nextCursor: null } } });
    const { container } = renderPage();
    await screen.findByText('この日のみんなの日記はありません。');
    const page = container.querySelector('.diary-page') as HTMLElement;
    expect(within(page).getByLabelText('文章').textContent).toBe('<script>alert(1)</script>');
    expect(page.textContent).toContain('#<img src=x onerror=alert(1)>');
    expect(page.querySelector('.diary-page__nickname')?.textContent).toBe('<b>ありす</b>');
    expect(page.querySelector('script, img[onerror], b')).toBeNull();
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
    // 043 FR-006: 日記の内容も出さない
    expect(container.querySelector('.diary-page')).toBeNull();
    expect(screen.queryByText('じぶんの日記')).toBeNull();
    expect(calls.some((c) => c.url.startsWith('/api/v1/feed'))).toBe(false);
  });

  it.each([
    ['another user’s handle', 'bobby', DAY],
    ['an invalid date', 'alice', '2026-13-40'],
  ])('shows only “見つかりません” without any request for %s (US8-1、US8-4)', async (_name, handle, date) => {
    const calls = mockFetch({});
    const { container } = renderPage(handle, date);
    expect((await screen.findByRole('alert')).textContent).toBe('見つかりません');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.querySelector('.diary-page')).toBeNull();
    expect(calls.filter((c) => c.url !== '/api/v1/me')).toHaveLength(0);
  });
});
