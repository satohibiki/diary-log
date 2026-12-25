// 011: 「いいね」ボタン(contracts/ui.md の LikeButton)
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LikeState } from '@diary/shared';
import { LikeButton } from '../src/features/reactions/LikeButton.tsx';
import { heartOf, mockFetch, tallyOf } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const PATH = '/api/v1/users/alice/diaries/2026-12-01/like';
const renderButton = (props: { liked?: boolean; count?: number; onChange?: (state: LikeState) => void } = {}) =>
  render(
    <LikeButton
      handle="alice"
      date="2026-12-01"
      liked={props.liked ?? false}
      count={props.count ?? 3}
      onChange={props.onChange ?? (() => undefined)}
    />,
  );

describe('LikeButton', () => {
  // 044 FR-002・FR-003 による仕様変更: 見える内容はハート + 件数(042 の「記号だけ」をやめる)。状態は aria-pressed とハートの fill(線だけ/塗りつぶし)で確かめる。名前に件数を含める(020 FR-014、WCAG 2.5.3)
  it('shows the heart and the count, and names itself いいね <n>件 with aria-pressed', () => {
    const { rerender } = renderButton({ liked: false, count: 0 });
    const off = screen.getByRole('button', { name: 'いいね 0件' });
    expect(off.getAttribute('aria-pressed')).toBe('false');
    expect(heartOf(off)).toBe('♡');
    expect(tallyOf(off)).toBe('0');
    expect(off.classList.contains('icon-link')).toBe(true);
    expect(off.classList.contains('like-button__toggle')).toBe(true);
    rerender(<LikeButton handle="alice" date="2026-12-01" liked count={1234} onChange={() => undefined} />);
    const on = screen.getByRole('button', { name: 'いいね 1234件' });
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(heartOf(on)).toBe('♥');
    expect(tallyOf(on)).toBe('1234');
    // ハートは読み上げから隠す
    expect(on.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('sends the opposite state without confirmation, is disabled while sending, and reports the response after success', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = mockFetch({ [`PUT ${PATH}`]: { status: 200, body: { liked: true, likeCount: 4 } } });
    const mocked = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate;
      return mocked(input, init);
    });
    const confirm = vi.spyOn(window, 'confirm');
    const onChange = vi.fn();
    renderButton({ onChange });
    await userEvent.click(screen.getByRole('button', { name: 'いいね 3件' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'いいね 3件' }).disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    release();
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith({ liked: true, likeCount: 4 });
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.init?.method).toBe('PUT');
    expect(JSON.parse(calls[0]?.init?.body as string)).toEqual({ liked: true });
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'いいね 3件' }).disabled).toBe(false);
  });

  it('sends liked: false when it is already on', async () => {
    const calls = mockFetch({ [`PUT ${PATH}`]: { status: 200, body: { liked: false, likeCount: 2 } } });
    const onChange = vi.fn();
    renderButton({ liked: true, onChange });
    await userEvent.click(screen.getByRole('button', { name: 'いいね 3件' }));
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith({ liked: false, likeCount: 2 });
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
    await userEvent.click(screen.getByRole('button', { name: 'いいね 3件' }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'いいね 3件' }).getAttribute('aria-pressed')).toBe('false');
    expect(heartOf(screen.getByRole('button', { name: 'いいね 3件' }))).toBe('♡');
    expect(tallyOf(screen.getByRole('button', { name: 'いいね 3件' }))).toBe('3');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'いいね 3件' }).disabled).toBe(false);
  });

  it('keeps the display and shows an error when the connection is lost', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    const onChange = vi.fn();
    renderButton({ onChange });
    await userEvent.click(screen.getByRole('button', { name: 'いいね 3件' }));
    expect((await screen.findByRole('alert')).textContent).toContain('インターネットに接続できません');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('can be operated with the keyboard (Tab, Enter and Space) (US1-5)', async () => {
    mockFetch({ [`PUT ${PATH}`]: { status: 200, body: { liked: true, likeCount: 4 } } });
    const onChange = vi.fn();
    renderButton({ onChange });
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'いいね 3件' }));
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'いいね 3件' }).disabled).toBe(false);
    });
    // 送信が終わったらボタンにフォーカスが戻り、続けて Space で操作できる
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'いいね 3件' }));
    await user.keyboard(' ');
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(2);
    });
  });

  // 012・020: 一覧では、どの日記への「いいね」かを名前で伝える
  it('adds the target to the accessible name while keeping the heart, the count and aria-pressed', () => {
    render(<LikeButton handle="alice" date="2026-12-01" liked count={3} target="ありすさんの2026年12月1日の日記" onChange={() => undefined} />);
    const button = screen.getByRole('button', { name: 'いいね 3件(ありすさんの2026年12月1日の日記)' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(heartOf(button)).toBe('♥');
    expect(tallyOf(button)).toBe('3');
    expect(screen.queryByRole('button', { name: /^いいね \d+件$/ })).toBeNull();
  });

  it('puts a target containing markup only into the attribute as text (T10)', () => {
    const target = '<script>alert(1)</script>さんの日記';
    const { container } = render(<LikeButton handle="alice" date="2026-12-01" liked={false} count={0} target={target} onChange={() => undefined} />);
    const name = `いいね 0件(${target})`;
    expect(screen.getByRole('button', { name }).getAttribute('aria-label')).toBe(name);
    expect(container.querySelector('script')).toBeNull();
  });
});
