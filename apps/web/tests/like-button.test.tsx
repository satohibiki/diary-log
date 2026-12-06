// 011: 「いいね」ボタン(contracts/ui.md の LikeButton)
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LikeButton } from '../src/features/reactions/LikeButton.tsx';
import { mockFetch } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const PATH = '/api/v1/users/alice/diaries/2026-12-01/like';
const renderButton = (props: { liked?: boolean; onChange?: (liked: boolean) => void } = {}) =>
  render(<LikeButton handle="alice" date="2026-12-01" liked={props.liked ?? false} onChange={props.onChange ?? (() => undefined)} />);

describe('LikeButton', () => {
  it('is a toggle button named いいね with aria-pressed, whatever its state', () => {
    const { rerender } = renderButton({ liked: false });
    const off = screen.getByRole('button', { name: 'いいね' });
    expect(off.getAttribute('aria-pressed')).toBe('false');
    expect(off.textContent).toBe('♡ いいね');
    rerender(<LikeButton handle="alice" date="2026-12-01" liked onChange={() => undefined} />);
    const on = screen.getByRole('button', { name: 'いいね' });
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(on.textContent).toBe('♥ いいね');
    // 記号は読み上げから隠す(見える文字を名前に含める。WCAG 2.5.3)
    expect(on.querySelector('[aria-hidden="true"]')?.textContent).toBe('♥');
  });

  it('sends the opposite state without confirmation, is disabled while sending, and reports the response after success', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = mockFetch({ [`PUT ${PATH}`]: { status: 200, body: { liked: true } } });
    const mocked = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate;
      return mocked(input, init);
    });
    const confirm = vi.spyOn(window, 'confirm');
    const onChange = vi.fn();
    renderButton({ onChange });
    await userEvent.click(screen.getByRole('button', { name: 'いいね' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'いいね' }).disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    release();
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(true);
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.init?.method).toBe('PUT');
    expect(JSON.parse(calls[0]?.init?.body as string)).toEqual({ liked: true });
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'いいね' }).disabled).toBe(false);
  });

  it('sends liked: false when it is already on', async () => {
    const calls = mockFetch({ [`PUT ${PATH}`]: { status: 200, body: { liked: false } } });
    const onChange = vi.fn();
    renderButton({ liked: true, onChange });
    await userEvent.click(screen.getByRole('button', { name: 'いいね' }));
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(false);
    });
    expect(JSON.parse(calls[0]?.init?.body as string)).toEqual({ liked: false });
  });

  it.each([
    ['a server error', { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } }, 'サーバーでエラーが発生しました'],
    ['too many requests', { status: 429, body: { type: 'too-many-requests', title: '試行回数が上限に達しました。', status: 429 } }, '操作が多すぎます。しばらく待ってから再度お試しください'],
    ['a missing diary', { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } }, '見つかりません'],
  ])('keeps the display and shows an error on %s (US1-6)', async (_name, reply, message) => {
    mockFetch({ [`PUT ${PATH}`]: reply });
    const onChange = vi.fn();
    renderButton({ onChange });
    await userEvent.click(screen.getByRole('button', { name: 'いいね' }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'いいね' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'いいね' }).disabled).toBe(false);
  });

  it('keeps the display and shows an error when the connection is lost', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    const onChange = vi.fn();
    renderButton({ onChange });
    await userEvent.click(screen.getByRole('button', { name: 'いいね' }));
    expect((await screen.findByRole('alert')).textContent).toContain('インターネットに接続できません');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('can be operated with the keyboard (Tab, Enter and Space) (US1-5)', async () => {
    mockFetch({ [`PUT ${PATH}`]: { status: 200, body: { liked: true } } });
    const onChange = vi.fn();
    renderButton({ onChange });
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'いいね' }));
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'いいね' }).disabled).toBe(false);
    });
    // 送信が終わったらボタンにフォーカスが戻り、続けて Space で操作できる
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'いいね' }));
    await user.keyboard(' ');
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(2);
    });
  });

  // 012: 一覧では、どの日記への「いいね」かを名前で伝える(見える文字は「いいね」のまま。WCAG 2.5.3)
  it('uses label as the accessible name while keeping the visible text and aria-pressed (012)', () => {
    render(<LikeButton handle="alice" date="2026-12-01" liked label="いいね(ありすさんの2026年12月1日の日記)" onChange={() => undefined} />);
    const button = screen.getByRole('button', { name: 'いいね(ありすさんの2026年12月1日の日記)' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.textContent).toBe('♥ いいね');
    expect(screen.queryByRole('button', { name: 'いいね' })).toBeNull();
  });

  it('puts a label containing markup only into the attribute as text (T6)', () => {
    const label = 'いいね(<script>alert(1)</script>さんの日記)';
    const { container } = render(<LikeButton handle="alice" date="2026-12-01" liked={false} label={label} onChange={() => undefined} />);
    expect(screen.getByRole('button', { name: label }).getAttribute('aria-label')).toBe(label);
    expect(container.querySelector('script')).toBeNull();
  });
});
