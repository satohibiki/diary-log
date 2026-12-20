// 010: 切り替えボタンと星マーク。032: FavoriteToggle を DiaryActions(星 + children の操作を1列に並べる部品)に置き換えた。
// 032 FR-001・FR-008・FR-011・FR-012 による仕様変更: 文字の ☆ / ★ をやめて svg アイコンにし、操作の列と注記・失敗の表示を分けた。
// 名前・役割・aria-pressed・注記の結び付き・送信中・失敗の確認は残している(削除・緩和はしない)
import { act, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FavoriteStar } from '../src/features/diary/FavoriteStar.tsx';
import { DiaryActions } from '../src/features/diary/DiaryActions.tsx';
import { mockFetch } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const PATH = '/api/v1/me/diaries/2026-11-08/favorite';
const NOTE = '公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。';

const renderToggle = (
  props: { favorite?: boolean; visibility?: 'private' | 'public'; onChange?: (favorite: boolean) => void; children?: ReactNode } = {},
) =>
  render(
    <DiaryActions
      date="2026-11-08"
      favorite={props.favorite ?? false}
      visibility={props.visibility ?? 'private'}
      onFavoriteChange={props.onChange ?? (() => undefined)}
    >
      {props.children}
    </DiaryActions>,
  );

describe('DiaryActions', () => {
  it('is an icon button named お気に入り with aria-pressed, without title or aria-label (FR-001、FR-008)', () => {
    const { rerender } = renderToggle({ favorite: false });
    const off = screen.getByRole('button', { name: 'お気に入り' });
    expect(off.getAttribute('aria-pressed')).toBe('false');
    expect(off.classList.contains('icon-link')).toBe(true);
    expect(off.hasAttribute('title')).toBe(false);
    expect(off.hasAttribute('aria-label')).toBe(false);
    expect(off.querySelector('.icon-link__name')?.textContent).toBe('お気に入り');
    // 記号(☆ / ★)の文字はなく、名前の文字だけを持つ
    expect(off.textContent).toBe('お気に入り');
    rerender(
      <DiaryActions date="2026-11-08" favorite visibility="private" onFavoriteChange={() => undefined}>
        {null}
      </DiaryActions>,
    );
    const on = screen.getByRole('button', { name: 'お気に入り' });
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(on.textContent).toBe('お気に入り');
  });

  it('draws the star with an outline when off and filled when on, hidden from screen readers (FR-002、FR-011)', () => {
    const { rerender } = renderToggle({ favorite: false });
    const icon = () => screen.getByRole('button', { name: 'お気に入り' }).querySelector('svg');
    expect(icon()?.getAttribute('aria-hidden')).toBe('true');
    expect(icon()?.getAttribute('focusable')).toBe('false');
    expect(icon()?.getAttribute('fill')).toBe('none');
    rerender(
      <DiaryActions date="2026-11-08" favorite visibility="private" onFavoriteChange={() => undefined}>
        {null}
      </DiaryActions>,
    );
    expect(icon()?.getAttribute('fill')).toBe('currentColor');
  });

  it('puts the children after the star in the same row, in the given order (FR-001)', () => {
    const { container } = renderToggle({
      children: (
        <>
          <button type="button" className="icon-link">
            削除
          </button>
          <button type="button" className="icon-link">
            共有
          </button>
        </>
      ),
    });
    const row = container.querySelector('.diary-actions__row');
    expect([...(row?.querySelectorAll('button') ?? [])].map((b) => b.textContent)).toEqual(['お気に入り', '削除', '共有']);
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
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('サーバーでエラーが発生しました');
    // 失敗の表示は操作の列の外(後ろ)に出す(FR-012)
    const row = document.querySelector('.diary-actions__row');
    expect(row?.contains(alert)).toBe(false);
    expect(row?.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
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
    // 注記は操作の列の外(後ろ)に置き、列を1行に保つ(FR-012)
    const row = document.querySelector('.diary-actions__row');
    expect(row?.contains(note)).toBe(false);
    expect(row?.compareDocumentPosition(note)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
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

// 032 US2: 名前の吹き出しを Esc で消せる(WCAG 1.4.13。app-shell.test.tsx の 014 の Esc の2件と同じ書き方)
describe('DiaryActions names (032 US2)', () => {
  const renderRow = () =>
    renderToggle({
      children: (
        <>
          <button type="button" className="icon-link">
            <span className="icon-link__name">削除する</span>
          </button>
          <button type="button" className="icon-link">
            <span className="icon-link__name">共有する</span>
          </button>
        </>
      ),
    });
  const dismissed = (el: HTMLElement) => el.hasAttribute('data-name-dismissed');

  it.each(['削除する', 'お気に入り'])('hides the name of %s with Escape while focused, keeping the focus, until the focus leaves (FR-009)', async (name) => {
    renderRow();
    const button = screen.getByRole('button', { name });
    act(() => {
      button.focus();
    });
    expect(dismissed(button)).toBe(false);
    await userEvent.keyboard('{Escape}');
    expect(dismissed(button)).toBe(true);
    expect(document.activeElement).toBe(button);
    act(() => {
      button.blur();
    });
    expect(dismissed(button)).toBe(false);
  });

  it('hides the name of 共有する with Escape while hovered, until the pointer leaves (FR-009)', async () => {
    renderRow();
    const share = screen.getByRole('button', { name: '共有する' });
    await userEvent.hover(screen.getByText('共有する'));
    await userEvent.keyboard('{Escape}');
    expect(dismissed(share)).toBe(true);
    await userEvent.unhover(screen.getByText('共有する'));
    expect(dismissed(share)).toBe(false);
  });

  it('moves the focus from the star to the children in order with Tab (FR-010)', async () => {
    renderRow();
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'お気に入り' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '削除する' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '共有する' }));
  });
});

// 039: target を渡すと、お気に入りのボタンの名前に対象の日記が付く(読み上げ用。見える文字は変えない)
describe('DiaryActions target (039)', () => {
  const TARGET = 'ありすさんの2026年12月20日(日)の日記';

  it('appends the target to the accessible name while the visible name stays お気に入り', () => {
    render(
      <DiaryActions date="2026-11-08" favorite={false} visibility="private" onFavoriteChange={() => undefined} target={TARGET} />,
    );
    const button = screen.getByRole('button', { name: `お気に入り(${TARGET})` });
    expect(button.querySelector('.icon-link__name')?.textContent).toBe('お気に入り');
    expect(button.querySelector('.visually-hidden')?.textContent).toBe(`(${TARGET})`);
  });

  it('keeps the name お気に入り without a target (032)', () => {
    renderToggle();
    expect(screen.getByRole('button', { name: 'お気に入り' })).toBeTruthy();
  });
});
