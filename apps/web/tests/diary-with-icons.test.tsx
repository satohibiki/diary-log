// 043: 日記1件と、その下のアイコンの列を1つの部品で描く(contracts/ui.md「DiaryWithIcons」)
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ListedDiary } from '@diary/shared';
import { DiaryWithIcons } from '../src/features/diary/DiaryWithIcons.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { me, mockFetch } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DATE = '2026-11-08';
const own: ListedDiary = {
  draft: false, date: DATE,
  style: 'picture',
  body: 'じぶんの日記',
  weather: 'sunny',
  imageUrl: `/api/v1/users/alice/diaries/${DATE}/image?v=1`,
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
  favorite: false,
  tags: ['旅行'],
  likeCount: 2,
  commentCount: 3,
  liked: false,
  canLike: false,
};
const other: ListedDiary = { ...own, body: 'ぼぶの日記', author: { handle: 'bob', nickname: 'ぼぶ', hasAvatar: false }, canLike: true };

function renderIt(diary: ListedDiary, props: Partial<Parameters<typeof DiaryWithIcons>[0]> = {}) {
  const onLikeChange = vi.fn();
  const onFavoriteChange = vi.fn();
  const result = render(
    <MemoryRouter initialEntries={['/here']}>
      <Routes>
        <Route path="/here" element={<DiaryWithIcons diary={diary} avatarVersion={1} onLikeChange={onLikeChange} onFavoriteChange={onFavoriteChange} {...props} />} />
        <Route path="/calendar" element={<p>カレンダー</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { ...result, onLikeChange, onFavoriteChange };
}

describe('DiaryWithIcons', () => {
  it('puts the diary before the icon row', () => {
    const { container } = renderIt(own);
    const page = container.querySelector('.diary-page');
    const row = container.querySelector('.diary-view__icons .card-reactions');
    expect(page).not.toBeNull();
    expect(row).not.toBeNull();
    expect(page?.compareDocumentPosition(row as Node) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(page?.textContent).toContain('じぶんの日記');
  });

  it('shows 7 icons on your own diary', () => {
    const { container } = renderIt(own);
    const row = container.querySelector('.card-reactions') as HTMLElement;
    for (const name of ['いいねした人を見る 2件', 'コメントを見る 3件', 'みんなの日記を見る', '編集する']) {
      expect(within(row).getByRole('link', { name })).toBeTruthy();
    }
    for (const name of ['お気に入り', '削除する', '共有する']) expect(within(row).getByRole('button', { name })).toBeTruthy();
    expect(row.querySelectorAll('.icon-link')).toHaveLength(7);
  });

  it('shows 4 icons on your own draft: no like, comment or share (057)', () => {
    const { container } = renderIt({ ...own, draft: true, weather: null, likeCount: 0, commentCount: 0 });
    const row = container.querySelector('.card-reactions') as HTMLElement;
    expect(row.querySelectorAll('.icon-link')).toHaveLength(4);
    expect(within(row).queryByRole('link', { name: /コメント/ })).toBeNull();
    expect(within(row).queryByRole('button', { name: '共有する' })).toBeNull();
  });

  it('shows 2 icons and the nickname of the writer on someone else’s diary', () => {
    const { container } = renderIt(other);
    const row = container.querySelector('.card-reactions') as HTMLElement;
    expect(within(row).getByRole('link', { name: 'いいねした人を見る 2件' })).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'コメントを見る 3件' })).toBeTruthy();
    expect(within(row).queryByRole('link', { name: 'みんなの日記を見る' })).toBeNull();
    expect(within(row).queryByRole('button', { name: '削除する' })).toBeNull();
    expect(container.querySelector('.diary-page__nickname')?.textContent).toBe('ぼぶ');
  });

  it.each([
    ['likes', 'いいねした人を見る 2件'],
    ['comments', 'コメントを見る 3件'],
    ['friends', 'みんなの日記を見る'],
  ] as const)('marks only the %s icon as the current page', (current, name) => {
    renderIt(own, { current });
    const marked = document.querySelectorAll('[aria-current="page"]');
    expect(marked).toHaveLength(1);
    expect(screen.getByRole('link', { name }).getAttribute('aria-current')).toBe('page');
  });

  it('marks no icon without current', () => {
    renderIt(own);
    expect(document.querySelectorAll('[aria-current]')).toHaveLength(0);
  });

  it('calls onFavoriteChange(true) after the favorite is saved', async () => {
    mockFetch({ [`PUT /api/v1/me/diaries/${DATE}/favorite`]: { status: 200, body: { favorite: true } } });
    const { onFavoriteChange } = renderIt(own);
    await userEvent.click(screen.getByRole('button', { name: 'お気に入り' }));
    await vi.waitFor(() => {
      expect(onFavoriteChange).toHaveBeenCalledWith(true);
    });
  });

  it('goes to the calendar, replacing the page, after the diary is deleted', async () => {
    mockFetch({ [`DELETE /api/v1/me/diaries/${DATE}`]: { status: 204 } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderIt(own);
    await userEvent.click(screen.getByRole('button', { name: '削除する' }));
    expect(await screen.findByText('カレンダー')).toBeTruthy();
  });

  it('shows the picture with its alt text only for a picture diary', () => {
    const { container, unmount } = renderIt(own);
    expect(screen.getByRole('img', { name: `${formatJapaneseDate(DATE)}の絵` })).toBeTruthy();
    unmount();
    const line = renderIt({ ...own, style: 'line', imageUrl: null });
    expect(line.container.querySelector('.diary-page__picture')).toBeNull();
    expect(container).toBeTruthy();
  });

  it('passes avatarVersion to the diary card (the avatar URL has ?v=)', () => {
    const { container } = renderIt({ ...own, author: { ...own.author, hasAvatar: true } }, { avatarVersion: 5 });
    expect(container.querySelector('.diary-page__author img')?.getAttribute('src')).toBe('/api/v1/users/alice/avatar?v=5');
  });
});
