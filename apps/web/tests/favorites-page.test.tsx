// 010: お気に入り画面(contracts/ui.md の「お気に入り画面」)
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FavoritesPage } from '../src/features/favorites/FavoritesPage.tsx';
import { me, mockFetch } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const author = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
const entry = (date: string, body: string) => ({ date, style: 'line', body, weather: null, imageUrl: null, author, favorite: true, tags: [], likeCount: 1, commentCount: 2 });

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/favorites']}>
      <Routes>
        <Route path="/favorites" element={<FavoritesPage />} />
        <Route path="/users/:handle/diaries/:date/comments" element={<p>閲覧画面</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('FavoritesPage', () => {
  it('reads /me/favorites and shows each diary as a card with a link to the view screen', async () => {
    const calls = mockFetch({
      '/api/v1/me/favorites': {
        status: 200,
        body: { items: [entry('2026-11-03', 'みっかめ'), entry('2026-11-01', 'ついたち')], nextCursor: null },
      },
    });
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'お気に入り' })).toBeTruthy();
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(calls[0]?.url).toBe('/api/v1/me/favorites');
    expect(container.querySelectorAll('article.diary-page')).toHaveLength(2);
    // 012 FR-010: 一覧の「いいね」はお気に入り画面には出ない
    expect(screen.queryByRole('button', { name: /いいね/ })).toBeNull();
    expect(screen.getAllByRole('img', { name: 'お気に入り' })).toHaveLength(2);

    const links = screen.getAllByRole('link', { name: /^コメントを見る/ });
    // 042 FR-009 による仕様変更: コメントのリンクの移動先は閲覧画面ではなくコメントのページ
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/users/alice/diaries/2026-11-03/comments', '/users/alice/diaries/2026-11-01/comments']);
    // 039 FR-022 による仕様変更: 見える文字は件数だけ
    expect(links[0]?.querySelector('.comment-link__count')?.textContent).toBe('2');
    expect(links[0]?.getAttribute('aria-label')).toBe('コメントを見る 2件(ありすさんの2026年11月3日(火)の日記)');
    expect(screen.queryByText('この日記を開く')).toBeNull();
    await userEvent.click(links[0] as HTMLElement);
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
  });

  it('loads more with the cursor', async () => {
    mockFetch({
      '/api/v1/me/favorites': { status: 200, body: { items: [entry('2026-11-03', 'みっかめ')], nextCursor: 'abc' } },
      '/api/v1/me/favorites?cursor=abc': { status: 200, body: { items: [entry('2026-11-01', 'ついたち')], nextCursor: null } },
    });
    renderPage();
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(await screen.findByText('ついたち')).toBeTruthy();
  });

  it('explains how to add favorites when there are none (US2-3)', async () => {
    mockFetch({ '/api/v1/me/favorites': { status: 200, body: { items: [], nextCursor: null } } });
    renderPage();
    expect(
      await screen.findByText('お気に入りの日記はまだありません。日記を開いて「お気に入りに登録」を押すと、ここに表示されます。'),
    ).toBeTruthy();
  });

  it('shows an error and not the empty text when loading fails (US2-7)', async () => {
    mockFetch({ '/api/v1/me/favorites': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderPage();
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
    expect(screen.queryByText(/お気に入りの日記はまだありません/)).toBeNull();
    expect(document.querySelector('article.diary-page, .card-reactions')).toBeNull();
    expect(document.body.textContent).not.toContain('0');
  });
});
