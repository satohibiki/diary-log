// 011: 反応の欄(contracts/ui.md の ReactionsPanel・「いいね」の一覧)
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommentPage, LikeList } from '@diary/shared';
import { ReactionsPanel } from '../src/features/reactions/ReactionsPanel.tsx';
import { mockFetch as rawMockFetch, renderRoutes } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const BASE = '/api/v1/users/alice/diaries/2026-12-01';
const NO_COMMENTS: CommentPage = { items: [], nextCursor: null };

/** コメントの一覧は、指定がなければ0件で返す(この画面のテストは「いいね」が主題) */
const mockFetch = (routes: Parameters<typeof rawMockFetch>[0]) => rawMockFetch({ [`GET ${BASE}/comments`]: { status: 200, body: NO_COMMENTS }, ...routes });
const AVATAR = `${BASE}/reactions/like-2/avatar`;

const likeList = (over: Partial<LikeList> = {}): LikeList => ({
  items: [
    { id: 'like-1', author: { nickname: 'ぼび', avatarUrl: null, isMe: false } },
    { id: 'like-2', author: { nickname: 'ふぃおな', avatarUrl: AVATAR, isMe: true } },
  ],
  liked: true,
  canLike: true,
  ...over,
});

const renderPanel = (isOwner = false) =>
  renderRoutes([{ path: '/', element: <ReactionsPanel handle="alice" date="2026-12-01" isOwner={isOwner} /> }], ['/']);

describe('ReactionsPanel likes', () => {
  it('shows a loading message, then the like button and the list with nicknames and avatars (US1-1)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList() } });
    renderPanel();
    expect(screen.getByText('読み込んでいます')).toBeTruthy();
    const heading = await screen.findByRole('heading', { name: 'いいね' });
    expect(heading.tagName).toBe('H3');
    const button = screen.getByRole('button', { name: 'いいね' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    const items = within(screen.getByRole('list', { name: 'いいねした人' })).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual(['ぼび', 'ふぃおな(あなた)']);
    // アバターは装飾(名前は文字で伝える)
    const images = document.querySelectorAll('.reaction-list img');
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute('alt')).toBe('');
    expect(images[0]?.getAttribute('src')).toBe(AVATAR);
  });

  it('does not show the like button on your own diary (US2-10), but still lists the likes', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList({ canLike: false, liked: false }) } });
    renderPanel(true);
    await screen.findByRole('heading', { name: 'いいね' });
    expect(screen.queryByRole('button', { name: 'いいね' })).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('says there are no likes yet, without any number (US5-2)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList({ items: [], liked: false }) } });
    renderPanel();
    expect(await screen.findByText('まだ「いいね」はありません')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\d+\s*(件|人)/);
  });

  it('shows an error instead of "no likes yet" when loading fails (US5-3)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderPanel();
    expect((await screen.findByRole('alert')).textContent).toContain('反応を読み込めませんでした');
    expect(screen.queryByText('まだ「いいね」はありません')).toBeNull();
    expect(screen.queryByRole('button', { name: 'いいね' })).toBeNull();
  });

  it('reloads when the retry button is pressed', async () => {
    let fail = true;
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: () => (fail ? { status: 500, body: { type: 'server-error', title: 'x', status: 500 } } : { status: 200, body: likeList() }),
    });
    renderPanel();
    await screen.findByRole('alert');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));
    expect(await screen.findByRole('heading', { name: 'いいね' })).toBeTruthy();
    expect(calls.filter((c) => c.url === `${BASE}/likes`)).toHaveLength(2);
  });

  it('presses the button, then switches the display to the response and reloads the list (US1-1、US1-2)', async () => {
    let state = likeList({ items: [], liked: false });
    const calls = mockFetch({
      [`GET ${BASE}/likes`]: () => ({ status: 200, body: state }),
      [`PUT ${BASE}/like`]: () => {
        state = likeList({ items: [{ id: 'like-9', author: { nickname: 'わたし', avatarUrl: null, isMe: true } }], liked: true });
        return { status: 200, body: { liked: true } };
      },
    });
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: 'いいね' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'いいね' }).getAttribute('aria-pressed')).toBe('true');
    });
    expect((await screen.findAllByRole('listitem')).map((i) => i.textContent)).toEqual(['わたし(あなた)']);
    expect(calls.map((c) => `${c.init?.method ?? 'GET'} ${c.url}`)).toEqual([`GET ${BASE}/likes`, `GET ${BASE}/comments`, `PUT ${BASE}/like`, `GET ${BASE}/likes`]);
    expect(JSON.parse(calls[2]?.init?.body as string)).toEqual({ liked: true });
  });

  it('keeps the display and shows an error when the toggle fails (US1-6、FR-022)', async () => {
    mockFetch({
      [`GET ${BASE}/likes`]: { status: 200, body: likeList({ items: [], liked: false }) },
      [`PUT ${BASE}/like`]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } },
    });
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: 'いいね' }));
    expect((await screen.findByRole('alert')).textContent).toBe('サーバーでエラーが発生しました');
    expect(screen.getByRole('button', { name: 'いいね' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('まだ「いいね」はありません')).toBeTruthy();
  });

  it('can toggle with the keyboard (US1-5)', async () => {
    let liked = false;
    mockFetch({
      [`GET ${BASE}/likes`]: () => ({ status: 200, body: likeList({ items: [], liked }) }),
      [`PUT ${BASE}/like`]: () => {
        liked = true;
        return { status: 200, body: { liked: true } };
      },
    });
    renderPanel();
    await screen.findByRole('button', { name: 'いいね' });
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'いいね' }));
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'いいね' }).getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('never shows a handle, an email address or a count (US5-4)', async () => {
    mockFetch({ [`GET ${BASE}/likes`]: { status: 200, body: likeList() } });
    renderPanel();
    await screen.findByRole('heading', { name: 'いいね' });
    expect(document.body.textContent).not.toMatch(/@|bobby|alice/);
  });
});
