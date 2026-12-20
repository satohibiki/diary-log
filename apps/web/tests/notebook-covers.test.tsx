import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeedPage } from '../src/features/social/FeedPage.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { mockFetch } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const cover = (handle: string, nickname: string, latestDate: string, hasAvatar = false, coverDecorations: unknown[] = []) => ({
  author: { handle, nickname, hasAvatar },
  latestDate,
  coverDecorations,
});
const page = (items: unknown[], nextCursor: string | null = null) => ({ status: 200, body: { items, nextCursor } });

function renderFeed() {
  return render(
    <MemoryRouter initialEntries={['/feed']}>
      <Routes>
        <Route path="/feed" element={<FeedPage />} />
        <Route path="/connections" element={<p>フォローの管理の画面</p>} />
        <Route path="/users/:handle" element={<p>相手のページ</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('FeedPage covers (023)', () => {
  it('lists the covers in the returned order as named links to the user page (US1-1, FR-001a)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05'), cover('b_san', 'ビー', '2026-01-03')]) });
    renderFeed();
    const links = await screen.findAllByRole('link', { name: /さんのノート/ });
    expect(links.map((l) => l.textContent)).toEqual([
      `シーさんのノート 最新 ${formatJapaneseDate('2026-01-05')}`,
      `ビーさんのノート 最新 ${formatJapaneseDate('2026-01-03')}`,
    ]);
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/users/c_san', '/users/b_san']);
    expect(screen.getByRole('heading', { name: 'みんなの日記' })).toBeTruthy();
  });

  it('shows the profile image when there is one and the default icon otherwise (FR-001a)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05', true), cover('b_san', 'ビー', '2026-01-03', false)]) });
    renderFeed();
    const [first, second] = await screen.findAllByRole('link', { name: /さんのノート/ });
    expect(first?.querySelector('img')?.getAttribute('src')).toMatch(/^\/api\/v1\/users\/c_san\/avatar\?v=\d+$/);
    expect(second?.querySelector('img')).toBeNull();
    expect(second?.querySelector('svg')).not.toBeNull();
  });

  it('shows no diary content and does not request the diary feed (FR-001)', async () => {
    const calls = mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05')]) });
    const { container } = renderFeed();
    await screen.findByRole('link', { name: /さんのノート/ });
    expect(container.querySelector('article, .diary-page, .card-reactions, img[alt$="の絵"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /^いいね/ })).toBeNull();
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/feed/notebooks']);
  });

  it('explains what to do with no notebook, with a link to manage follows (US1-6, FR-003a)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': page([]) });
    renderFeed();
    expect(await screen.findByText('まだ読めるノートがありません。フォローを申請し、承認されると、その人のノートがここに並びます。')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'フォローの管理' }).length).toBeGreaterThan(0);
  });

  it('shows an error instead of the empty sentence on failure (憲章 VIII)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderFeed();
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
    expect(screen.queryByText(/まだ読めるノートがありません/)).toBeNull();
  });

  it('loads more covers with the cursor and keeps the earlier ones', async () => {
    mockFetch({
      '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05')], 'abc'),
      '/api/v1/feed/notebooks?cursor=abc': page([cover('b_san', 'ビー', '2026-01-03')]),
    });
    renderFeed();
    await screen.findByRole('link', { name: /^シーさんのノート/ });
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(await screen.findByRole('link', { name: /^ビーさんのノート/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^シーさんのノート/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'もっと見る' })).toBeNull();
  });

  it('moves focus to each cover by Tab and opens the user page by Enter (US1-8)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05'), cover('b_san', 'ビー', '2026-01-03')]) });
    renderFeed();
    const [first, second] = await screen.findAllByRole('link', { name: /さんのノート/ });
    await userEvent.tab();
    expect(document.activeElement).toBe(first);
    await userEvent.tab();
    expect(document.activeElement).toBe(second);
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText('相手のページ')).toBeTruthy();
  });

  it('renders a nickname with markup as plain text (FR-020)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', '<script>alert(1)</script>', '2026-01-05')]) });
    const { container } = renderFeed();
    const link = await screen.findByRole('link', { name: /さんのノート/ });
    expect(within(link).getByText('<script>alert(1)</script>さんのノート')).toBeTruthy();
    expect(container.querySelector('script')).toBeNull();
  });

  // 027 US1: 表紙をリングノートの見た目の部品にする
  it('puts one front cover board in each link, with the icon, name and latest date in its label (US1-1、US1-2、FR-003)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05'), cover('b_san', 'ビー', '2026-01-03', true)]) });
    renderFeed();
    const links = await screen.findAllByRole('link', { name: /さんのノート/ });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.querySelectorAll('.cover-board--front')).toHaveLength(1);
      const label = link.querySelector('.cover-board--front .cover-board__label');
      expect(label?.querySelector('img, svg')).not.toBeNull();
      expect(label?.querySelector('.cover-board__name')?.textContent).toMatch(/さんのノート$/);
      expect(label?.querySelector('.cover-board__latest')?.textContent).toMatch(/^最新 \d+年\d+月\d+日/);
    }
  });

  it('keeps the accessible name of each link as “nickname さんのノート 最新 date” (FR-010)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05')]) });
    renderFeed();
    expect(await screen.findByRole('link', { name: `シーさんのノート 最新 ${formatJapaneseDate('2026-01-05')}` })).toBeTruthy();
  });

  it('keeps the whole of a 200-character nickname in the DOM (FR-027)', async () => {
    const nickname = 'あ'.repeat(200);
    mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', nickname, '2026-01-05')]) });
    const { container } = renderFeed();
    await screen.findByRole('link', { name: /さんのノート/ });
    expect(container.querySelector('.cover-board__name')?.textContent).toBe(`${nickname}さんのノート`);
  });
});

// 035 contracts/ui.md §1: 一覧の表紙の飾りと読み上げ
describe('FeedPage cover decorations (035 FR-018、FR-019)', () => {
  const decorations = [
    { kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 },
    { kind: 'emoji', text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
  ];

  it('draws each cover with its own decorations', async () => {
    mockFetch({
      '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05', false, decorations), cover('b_san', 'ビー', '2026-01-03')]),
    });
    renderFeed();
    const [first, second] = await screen.findAllByRole('link', { name: /さんのノート/ });
    expect([...(first?.querySelectorAll('.cover-decoration') ?? [])].map((e) => e.textContent)).toEqual(['2027年の日記', '🌸']);
    expect(second?.querySelector('.cover-decorations')).toBeNull();
  });

  it('keeps the link name as in 027 and adds the decorations as a description (FR-018)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05', false, decorations)]) });
    renderFeed();
    const name = `シーさんのノート 最新 ${formatJapaneseDate('2026-01-05')}`;
    const link = await screen.findByRole('link', { name });
    const describedBy = link.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? '')?.textContent).toBe('表紙の飾り: 2027年の日記、🌸');
  });

  it('has no description for a cover without decorations, and no "表紙を編集" in the list (FR-002)', async () => {
    mockFetch({ '/api/v1/feed/notebooks': page([cover('b_san', 'ビー', '2026-01-03')]) });
    renderFeed();
    const link = await screen.findByRole('link', { name: /さんのノート/ });
    expect(link.getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByRole('link', { name: '表紙を編集' })).toBeNull();
  });

  it('renders markup-like decoration text as plain text', async () => {
    const text = '<img src=x onerror=alert(1)>';
    mockFetch({ '/api/v1/feed/notebooks': page([cover('c_san', 'シー', '2026-01-05', false, [{ kind: 'text', text, x: 0.5, y: 0.5, size: 0.1 }])]) });
    const { container } = renderFeed();
    await screen.findByRole('link', { name: /さんのノート/ });
    expect(container.querySelector('.cover-decoration')?.textContent).toBe(text);
    expect(container.querySelector('img[src="x"]')).toBeNull();
  });
});

// 038 FR-011: 「みんなの日記」の一覧は裏表紙も裏表紙の飾りも描かない(応答に含まれても描かない。一覧は表紙だけ)
describe('FeedPage does not draw back covers (038 FR-011)', () => {
  it('draws no back cover and no back decoration, even if the payload carried one', async () => {
    mockFetch({
      '/api/v1/feed/notebooks': page([{ ...cover('c_san', 'シー', '2026-01-05', false, [{ kind: 'text', text: 'おもて', x: 0.5, y: 0.5, size: 0.1 }]), backCoverDecorations: [{ kind: 'text', text: 'うらのかざり', x: 0.5, y: 0.5, size: 0.1 }] }]),
    });
    const { container } = renderFeed();
    await screen.findByRole('link', { name: /さんのノート/ });
    expect(container.querySelector('.cover-board--back')).toBeNull();
    expect(container.textContent).not.toContain('うらのかざり');
    expect([...container.querySelectorAll('.cover-decoration')].map((e) => e.textContent)).toEqual(['おもて']);
  });
});
