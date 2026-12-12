import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserPage } from '../src/features/social/UserPage.tsx';
import { mockFetch } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const author = { handle: 'carol', nickname: 'きゃろる', hasAvatar: false };
const item = (date: string, body: string, extra: Record<string, unknown> = {}) => ({
  date,
  style: 'text',
  body,
  weather: 'sunny',
  imageUrl: null,
  author,
  favorite: false,
  tags: [],
  liked: false,
  canLike: true,
  likeCount: 0,
  commentCount: 0,
  ...extra,
});
const slice = (items: unknown[], hasOlder = false, hasNewer = false) => ({ status: 200, body: { items, hasOlder, hasNewer } });
const NOTEBOOK = '/api/v1/users/carol/notebook?limit=10';
const USER = { '/api/v1/users/carol': { status: 200, body: author } };

function renderUser(path = '/users/carol') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/users/:handle" element={<UserPage />} />
        <Route path="/users/:handle/diaries/:date" element={<p>閲覧画面</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Notebook first display (023 US1)', () => {
  it('shows the notebook region under the user header with only the latest page (US1-2, US1-3, FR-004, FR-006)', async () => {
    const calls = mockFetch({
      ...USER,
      [NOTEBOOK]: slice([item('2026-01-01', 'ついたち'), item('2026-01-02', 'ふつかめ'), item('2026-01-03', 'みっかめ')], false, false),
    });
    const { container } = renderUser();
    expect(await screen.findByRole('heading', { name: 'きゃろる' })).toBeTruthy();
    const region = await screen.findByRole('region', { name: 'きゃろるさんのノート' });
    expect(within(region).getByText('みっかめ')).toBeTruthy();
    expect(within(region).queryByText('ふつかめ')).toBeNull();
    expect(container.querySelectorAll('article.diary-page')).toHaveLength(1);
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/users/carol', NOTEBOOK]);
  });

  it('shows the approval sentence and no notebook region on 404 (US1-9, FR-001b)', async () => {
    mockFetch({ ...USER, [NOTEBOOK]: { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } } });
    renderUser();
    expect(await screen.findByText('フォローの申請が承認されると、この人が公開している絵日記を読めます。')).toBeTruthy();
    expect(screen.queryByRole('region', { name: /のノート$/ })).toBeNull();
  });

  it('says there are no diaries yet with zero items', async () => {
    mockFetch({ ...USER, [NOTEBOOK]: slice([]) });
    renderUser();
    expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
  });

  it.each([
    ['missing', { likeCount: undefined, commentCount: undefined }],
    ['a string', { likeCount: '1' }],
    ['null', { commentCount: null }],
  ])('fails loading when a count is %s (020 FR-012)', async (_name, counts) => {
    mockFetch({ ...USER, [NOTEBOOK]: slice([item('2026-01-03', 'みっかめ', counts)]) });
    renderUser();
    expect((await screen.findByRole('alert')).textContent).toBe('一覧を読み込めませんでした');
    expect(screen.queryByText('みっかめ')).toBeNull();
    expect(screen.queryByText('まだ絵日記がありません。')).toBeNull();
  });

  it('shows the notebook of one’s own page with a count only and no like button', async () => {
    mockFetch({ ...USER, [NOTEBOOK]: slice([item('2026-01-03', 'みっかめ', { canLike: false, likeCount: 2 })]) });
    renderUser();
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^いいね/ })).toBeNull();
    expect(document.querySelector('.like-count')?.textContent.replace(/\s+/g, '')).toBe('♡いいね2件');
  });
});
