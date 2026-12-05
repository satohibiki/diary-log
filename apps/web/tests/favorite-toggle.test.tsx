// 010: 切り替えボタンと星マーク(contracts/ui.md の FavoriteToggle・FavoriteStar)
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FavoriteStar } from '../src/features/diary/FavoriteStar.tsx';
import { FavoriteToggle } from '../src/features/diary/FavoriteToggle.tsx';
import { mockFetch } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const PATH = '/api/v1/me/diaries/2026-11-08/favorite';
const NOTE = '公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。';

const renderToggle = (props: { favorite?: boolean; visibility?: 'private' | 'public'; onChange?: (favorite: boolean) => void } = {}) =>
  render(<FavoriteToggle date="2026-11-08" favorite={props.favorite ?? false} visibility={props.visibility ?? 'private'} onChange={props.onChange ?? (() => undefined)} />);

describe('FavoriteToggle', () => {
  it('is a toggle button named お気に入り with aria-pressed', () => {
    const { rerender } = renderToggle({ favorite: false });
    const off = screen.getByRole('button', { name: 'お気に入り' });
    expect(off.getAttribute('aria-pressed')).toBe('false');
    expect(off.textContent).toBe('☆ お気に入り');
    rerender(<FavoriteToggle date="2026-11-08" favorite visibility="private" onChange={() => undefined} />);
    const on = screen.getByRole('button', { name: 'お気に入り' });
    expect(on.getAttribute('aria-pressed')).toBe('true');
    // 記号(☆ / ★)は読み上げから隠し、ボタンの名前は状態によらず「お気に入り」(WCAG 2.5.3)
    expect(on.textContent).toBe('★ お気に入り');
    expect(on.querySelector('[aria-hidden="true"]')?.textContent).toBe('★');
  });

  it('sends the opposite state, is disabled while sending and reports the response only after success', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = mockFetch({
      [`PUT ${PATH}`]: { status: 200, body: { favorite: true } },
    });
    const originalFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate;
      return originalFetch(input, init);
    });
    const onChange = vi.fn();
    renderToggle({ onChange });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'お気に入り' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'お気に入り' }).disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    release();
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(true);
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.init?.method).toBe('PUT');
    expect(JSON.parse(calls[0]?.init?.body as string)).toEqual({ favorite: true });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'お気に入り' }).disabled).toBe(false);
  });

  it('sends favorite: false when it is already on', async () => {
    const calls = mockFetch({ [`PUT ${PATH}`]: { status: 200, body: { favorite: false } } });
    const onChange = vi.fn();
    renderToggle({ favorite: true, onChange });
    await userEvent.click(screen.getByRole('button', { name: 'お気に入り' }));
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(false);
    });
    expect(JSON.parse(calls[0]?.init?.body as string)).toEqual({ favorite: false });
  });

  it('can be operated with the keyboard (Enter and Space)', async () => {
    mockFetch({ [`PUT ${PATH}`]: { status: 200, body: { favorite: true } } });
    const onChange = vi.fn();
    renderToggle({ onChange });
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'お気に入り' }));
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(1);
    });
    await user.keyboard(' ');
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(2);
    });
  });

  it.each([
    ['a server error', { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } }],
  ])('keeps the display and shows the error on %s (no optimistic update)', async (_name, reply) => {
    mockFetch({ [`PUT ${PATH}`]: reply });
    const onChange = vi.fn();
    renderToggle({ onChange });
    await userEvent.click(screen.getByRole('button', { name: 'お気に入り' }));
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'お気に入り' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the display and shows the error when the connection is lost', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    const onChange = vi.fn();
    renderToggle({ onChange });
    await userEvent.click(screen.getByRole('button', { name: 'お気に入り' }));
    expect((await screen.findByRole('alert')).textContent).toContain('インターネットに接続できません');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'お気に入り' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('shows the follower notice only while public and ties it to the button (FR-013b)', () => {
    const { unmount } = renderToggle({ visibility: 'public' });
    const button = screen.getByRole('button', { name: 'お気に入り' });
    const note = screen.getByText(NOTE);
    expect(button.getAttribute('aria-describedby')).toBe(note.id);
    expect(note.id).not.toBe('');
    unmount();
    renderToggle({ visibility: 'private' });
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(screen.getByRole('button', { name: 'お気に入り' }).hasAttribute('aria-describedby')).toBe(false);
  });
});

describe('FavoriteStar', () => {
  it('shows a labelled star for a favorite', () => {
    const { container } = render(<FavoriteStar favorite />);
    const star = screen.getByRole('img', { name: 'お気に入り' });
    expect(star.textContent).toBe('★');
    expect(star.classList.contains('favorite-star')).toBe(true);
    expect(container.querySelectorAll('.favorite-star')).toHaveLength(1);
  });

  it('renders nothing when it is not a favorite', () => {
    const { container } = render(<FavoriteStar favorite={false} />);
    expect(container.innerHTML).toBe('');
  });
});
