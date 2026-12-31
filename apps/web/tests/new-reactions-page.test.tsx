// 011 US6: 新しい反応の画面(contracts/ui.md の NewReactionsPage)
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CountedDiary } from '@diary/shared';
import { NewReactionsPage } from '../src/features/reactions/NewReactionsPage.tsx';
import { heartOf, mockFetch, renderRoutes, tallyOf } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const diary = (date: string, body: string): CountedDiary => ({
  draft: false,
  date,
  style: 'text',
  body,
  weather: 'sunny',
  imageUrl: null,
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
  favorite: false,
  tags: [],
  likeCount: 3,
  commentCount: 4,
});

const renderPage = () => renderRoutes([{ path: '/reactions', element: <NewReactionsPage /> }], ['/reactions']);

describe('NewReactionsPage', () => {
  it('lists the diaries with new reactions, newest first, each with a link to open it (US6-2)', async () => {
    const calls = mockFetch({
      '/api/v1/me/reactions/unread': { status: 200, body: { items: [diary('2026-12-02', 'ふつかめ'), diary('2026-12-01', 'いちにちめ')], nextCursor: null } },
    });
    renderPage();
    expect((await screen.findByRole('heading', { level: 1, name: '新しい反応' })).tagName).toBe('H1');
    expect(await screen.findByText('ふつかめ')).toBeTruthy();
    expect(screen.getByText('いちにちめ')).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /^コメントを見る/ });
    // 042 FR-009 による仕様変更: コメントのリンクの移動先は閲覧画面ではなくコメントのページ
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/users/alice/diaries/2026-12-02/comments', '/users/alice/diaries/2026-12-01/comments']);
    // 012 FR-010: 一覧の「いいね」は新しい反応の画面には出ない
    expect(screen.queryByRole('button', { name: /いいね/ })).toBeNull();
    expect(links[0]?.getAttribute('aria-label')).toBe('コメントを見る 4件(ありすさんの2026年12月2日(水)の日記)');
    // 039 FR-022 による仕様変更: 見える文字は件数だけ
    expect(links.map((l) => l.querySelector('.comment-link__count')?.textContent)).toEqual(['4', '4']);
    expect(screen.queryByText('この日記を開く')).toBeNull();
    // 020 FR-004a・044 FR-004〜FR-006 による仕様変更: 押せない「いいね」の件数は操作できない表示(♡ と件数。LikeCount)で、「いいねした人」のリンクが続く
    const likeCounts = [...document.querySelectorAll('.like-count')];
    expect(likeCounts.map((l) => l.querySelector('.visually-hidden')?.textContent)).toEqual([
      'いいね 3件(ありすさんの2026年12月2日(水)の日記)',
      'いいね 3件(ありすさんの2026年12月1日(火)の日記)',
    ]);
    expect(likeCounts.map((l) => tallyOf(l))).toEqual(['3', '3']);
    expect(likeCounts.map((l) => heartOf(l))).toEqual(['♡', '♡']);
    const likers = screen.getAllByRole('link', { name: /^いいねした人を見る/ });
    expect(likers.map((l) => l.getAttribute('aria-label'))).toEqual([
      'いいねした人を見る 3件(ありすさんの2026年12月2日(水)の日記)',
      'いいねした人を見る 3件(ありすさんの2026年12月1日(火)の日記)',
    ]);
    expect(document.querySelectorAll('.card-reactions')).toHaveLength(2);
    // 020 FR-013: 件数を表示しても、既読化の API を呼ばない
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/me/reactions/unread']);
  });

  it('says there is nothing new when the list is empty (US6-8)', async () => {
    mockFetch({ '/api/v1/me/reactions/unread': { status: 200, body: { items: [], nextCursor: null } } });
    renderPage();
    expect(await screen.findByText('新しい「いいね」やコメントはありません')).toBeTruthy();
  });

  it('shows the error, not the empty message, when loading fails (US6-7)', async () => {
    mockFetch({ '/api/v1/me/reactions/unread': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderPage();
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
    expect(screen.queryByText('新しい「いいね」やコメントはありません')).toBeNull();
    expect(document.querySelector('article.diary-page, .card-reactions')).toBeNull();
    expect(document.body.textContent).not.toContain('0');
  });

  it('reads the list again each time the screen is opened (US6-3)', async () => {
    const calls = mockFetch({ '/api/v1/me/reactions/unread': { status: 200, body: { items: [], nextCursor: null } } });
    const first = renderPage();
    await screen.findByText('新しい「いいね」やコメントはありません');
    first.unmount();
    renderPage();
    await screen.findByText('新しい「いいね」やコメントはありません');
    expect(calls.filter((c) => c.url === '/api/v1/me/reactions/unread')).toHaveLength(2);
  });
});
