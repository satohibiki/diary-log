// 039: 本人の日記の4つの操作(お気に入り・編集・削除・共有)の部品。閲覧画面(032)と同じ振る舞いを、ノートでも使えるようにする
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Diary } from '@diary/shared';
import { OwnDiaryActions } from '../src/features/diary/OwnDiaryActions.tsx';
import { me, mockFetch, renderRoutes, signedIn } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const diary: Diary = {
  date: '2026-11-08',
  style: 'line',
  body: 'きょうのにっき',
  weather: null,
  imageUrl: null,
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
  favorite: false,
  tags: [],
};
const T = 'ありすさんの2026年11月8日(日)の日記';
const DELETE_KEY = 'DELETE /api/v1/me/diaries/2026-11-08';
const FAV_KEY = 'PUT /api/v1/me/diaries/2026-11-08/favorite';

function renderActions(
  props: { target?: string; visibility?: 'private' | 'public'; onFavoriteChange?: (f: boolean) => void; onDeleted?: () => void } = {},
) {
  return renderRoutes(
    [
      {
        path: '/',
        element: signedIn(
          <OwnDiaryActions
            diary={diary}
            visibility={props.visibility ?? 'private'}
            {...(props.target === undefined ? {} : { target: props.target })}
            onFavoriteChange={props.onFavoriteChange ?? (() => undefined)}
            onDeleted={props.onDeleted ?? (() => undefined)}
          />,
        ),
      },
    ],
    ['/'],
  );
}

describe('OwnDiaryActions', () => {
  it('renders favorite, edit, delete and share in this order, with the target in the names', async () => {
    mockFetch({});
    renderActions({ target: T });
    const star = await screen.findByRole('button', { name: `お気に入り(${T})` });
    const row = star.closest('.diary-actions__row');
    expect(row).not.toBeNull();
    expect([...(row?.children ?? [])].map((e) => e.getAttribute('class'))).toEqual(['icon-link', 'icon-link', 'icon-link', 'icon-link']);
    expect([...(row?.children ?? [])].map((e) => e.querySelector('.icon-link__name')?.textContent)).toEqual([
      'お気に入り',
      '編集する',
      '削除する',
      '共有する',
    ]);
    expect(screen.getByRole('link', { name: `編集する(${T})` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `削除する(${T})` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `共有する(${T})` })).toBeTruthy();
  });

  it('keeps the 032 names without a target', async () => {
    mockFetch({});
    renderActions();
    expect(await screen.findByRole('button', { name: 'お気に入り' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '編集する' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '削除する' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '共有する' })).toBeTruthy();
  });

  it('links the edit icon to the edit screen', async () => {
    mockFetch({});
    renderActions();
    expect((await screen.findByRole('link', { name: '編集する' })).getAttribute('href')).toBe('/diaries/2026-11-08/edit');
  });

  it('sends nothing and does not call onDeleted when the confirmation is refused', async () => {
    const calls = mockFetch({});
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onDeleted = vi.fn();
    renderActions({ onDeleted });
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    expect(confirm).toHaveBeenCalledWith('2026年11月8日(日)の絵日記を削除しますか? 削除すると元に戻せません。');
    expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(false);
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('deletes after confirmation, is disabled while sending and calls onDeleted once after success', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = mockFetch({ [DELETE_KEY]: { status: 204 } });
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE') await gate;
      return inner(input, init);
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onDeleted = vi.fn();
    renderActions({ onDeleted });
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '削除する' }).disabled).toBe(true);
    expect(onDeleted).not.toHaveBeenCalled();
    release();
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });
    expect(calls.filter((c) => c.init?.method === 'DELETE')).toHaveLength(1);
  });

  it('shows an alert and does not call onDeleted when deleting fails', async () => {
    mockFetch({ [DELETE_KEY]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onDeleted = vi.fn();
    renderActions({ onDeleted });
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('calls onFavoriteChange(true) after the success response, not on failure', async () => {
    mockFetch({ [FAV_KEY]: { status: 200, body: { favorite: true } } });
    const onFavoriteChange = vi.fn();
    renderActions({ onFavoriteChange });
    await userEvent.click(await screen.findByRole('button', { name: 'お気に入り' }));
    await waitFor(() => {
      expect(onFavoriteChange).toHaveBeenCalledWith(true);
    });
  });

  it('does not call onFavoriteChange when the request fails', async () => {
    mockFetch({ [FAV_KEY]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    const onFavoriteChange = vi.fn();
    renderActions({ onFavoriteChange });
    await userEvent.click(await screen.findByRole('button', { name: 'お気に入り' }));
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
    expect(onFavoriteChange).not.toHaveBeenCalled();
  });

  it('opens the share dialog and returns the focus to 共有する when it is closed', async () => {
    mockFetch({});
    renderActions();
    await userEvent.click(await screen.findByRole('button', { name: '共有する' }));
    const dialog = screen.getByRole('dialog', { name: '絵日記を共有する' });
    await userEvent.click(within(dialog).getByRole('button', { name: /^(やめる|閉じる)$/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '共有する' }));
  });

  it('shows the note and points aria-describedby at it only when public', async () => {
    mockFetch({});
    const { unmount } = renderActions({ visibility: 'public' });
    const star = await screen.findByRole('button', { name: 'お気に入り' });
    const noteId = star.getAttribute('aria-describedby');
    expect(noteId).not.toBeNull();
    expect(document.getElementById(noteId ?? '')?.textContent).toContain('公開中は');
    unmount();
    renderActions({ visibility: 'private' });
    const privateStar = await screen.findByRole('button', { name: 'お気に入り' });
    expect(privateStar.hasAttribute('aria-describedby')).toBe(false);
    expect(document.querySelector('.diary-actions__note')).toBeNull();
  });
});

void me;
