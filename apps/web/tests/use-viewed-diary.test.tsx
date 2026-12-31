// 050: useViewedDiary の「古い応答を捨てる」規則(最初の読み込みと読み直しを 1 つの規則に通す)
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ListedDiary } from '@diary/shared';
import { useViewedDiary } from '../src/features/diary/DiarySubpage.tsx';
import { deferredFetch } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DATE = '2026-12-05';
const listed = (handle: string, commentCount: number): ListedDiary => ({
  draft: false, date: DATE,
  style: 'text',
  body: 'にっき',
  weather: 'sunny',
  imageUrl: null,
  author: { handle, nickname: handle, hasAvatar: false },
  favorite: false,
  tags: [],
  likeCount: 2,
  commentCount,
  liked: false,
  canLike: true,
});
const ok = (handle: string, commentCount: number) => ({ status: 200, body: listed(handle, commentCount) });
const NOT_FOUND = { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } };
const FAILURE = { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } };

type Props = { handle: string; date: string };
const BOB: Props = { handle: 'bob', date: DATE };
const CAROL: Props = { handle: 'carol', date: '2026-12-06' };

function setup() {
  const calls = deferredFetch();
  const view = renderHook(({ handle, date }: Props) => useViewedDiary(handle, date), { initialProps: BOB });
  return { calls, ...view };
}

type Outcome = { state: 'resolved' } | { state: 'rejected'; error: unknown };

/** reload() を act の中で始め、解決・失敗の結果を後から読めるようにする */
function startReload(reload: () => Promise<void>) {
  const box: { outcome: Outcome | null } = { outcome: null };
  let promise = Promise.resolve();
  act(() => {
    promise = reload().then(
      () => {
        box.outcome = { state: 'resolved' };
      },
      (error: unknown) => {
        box.outcome = { state: 'rejected', error };
      },
    );
  });
  return { box, settled: promise };
}

describe('useViewedDiary (050)', () => {
  it('V5/US1-4: keeps the diary while reloading and replaces the count afterwards (050)', async () => {
    const { calls, result } = setup();
    await act(async () => {
      calls[0]?.resolve(ok('bob', 1));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary?.commentCount).toBe(1);
    });
    const reloading = startReload(result.current.reload);
    expect(result.current.diary?.commentCount).toBe(1);
    expect(result.current.loading).toBe(false);
    await act(async () => {
      calls[1]?.resolve(ok('bob', 2));
      await reloading.settled;
    });
    expect(reloading.box.outcome).toEqual({ state: 'resolved' });
    expect(result.current.diary?.commentCount).toBe(2);
  });

  it('V6/US1-5: rejects reload() with the failure and neither sets error nor drops the diary (050)', async () => {
    const { calls, result } = setup();
    await act(async () => {
      calls[0]?.resolve(ok('bob', 1));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary).not.toBeNull();
    });
    const reloading = startReload(result.current.reload);
    await act(async () => {
      calls[1]?.resolve(FAILURE);
      await reloading.settled;
    });
    expect(reloading.box.outcome?.state).toBe('rejected');
    expect(result.current.error).toBeNull();
    expect(result.current.diary?.commentCount).toBe(1);
  });

  it('US1-6: keeps the later reload when the earlier reload arrives last (050)', async () => {
    const { calls, result } = setup();
    await act(async () => {
      calls[0]?.resolve(ok('bob', 0));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary).not.toBeNull();
    });
    const first = startReload(result.current.reload);
    const second = startReload(result.current.reload);
    await act(async () => {
      calls[2]?.resolve(ok('bob', 2));
      await second.settled;
    });
    expect(result.current.diary?.commentCount).toBe(2);
    await act(async () => {
      calls[1]?.resolve(ok('bob', 1));
      await first.settled;
    });
    expect(result.current.diary?.commentCount).toBe(2);
  });

  it('US1-7a: keeps the new diary when an old reload arrives after the handle and date changed (050)', async () => {
    const { calls, result, rerender } = setup();
    await act(async () => {
      calls[0]?.resolve(ok('bob', 1));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary).not.toBeNull();
    });
    const reloading = startReload(result.current.reload);
    rerender(CAROL);
    await act(async () => {
      calls[2]?.resolve(ok('carol', 7));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary?.author.handle).toBe('carol');
    });
    await act(async () => {
      calls[1]?.resolve(ok('bob', 9));
      await reloading.settled;
    });
    expect(result.current.diary?.author.handle).toBe('carol');
    expect(result.current.diary?.commentCount).toBe(7);
  });

  it('US1-7b: does not show the old diary when its first load arrives before the new one (050)', async () => {
    const { calls, result, rerender } = setup();
    rerender(CAROL);
    expect(result.current.diary).toBeNull();
    await act(async () => {
      calls[0]?.resolve(ok('bob', 9));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current.diary).toBeNull();
    expect(result.current.loading).toBe(true);
    await act(async () => {
      calls[1]?.resolve(ok('carol', 7));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary?.author.handle).toBe('carol');
    });
  });

  it('US1-8: resolves reload() without an error when the screen is left and the response succeeds (050)', async () => {
    const { calls, result, unmount } = setup();
    await act(async () => {
      calls[0]?.resolve(ok('bob', 1));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary).not.toBeNull();
    });
    const reloading = startReload(result.current.reload);
    unmount();
    await act(async () => {
      calls[1]?.resolve(ok('bob', 2));
      await reloading.settled;
    });
    expect(reloading.box.outcome).toEqual({ state: 'resolved' });
  });

  it('V7: resolves an overtaken reload() even when its response fails (050)', async () => {
    const { calls, result } = setup();
    await act(async () => {
      calls[0]?.resolve(ok('bob', 0));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary).not.toBeNull();
    });
    const first = startReload(result.current.reload);
    const second = startReload(result.current.reload);
    await act(async () => {
      calls[2]?.resolve(ok('bob', 2));
      await second.settled;
    });
    await act(async () => {
      calls[1]?.resolve(FAILURE);
      await first.settled;
    });
    expect(first.box.outcome).toEqual({ state: 'resolved' });
    expect(result.current.diary?.commentCount).toBe(2);
  });

  it('V7b: resolves an old reload() that fails after the handle and date changed (050)', async () => {
    const { calls, result, rerender } = setup();
    await act(async () => {
      calls[0]?.resolve(ok('bob', 1));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary).not.toBeNull();
    });
    const reloading = startReload(result.current.reload);
    rerender(CAROL);
    await act(async () => {
      calls[2]?.resolve(ok('carol', 7));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary?.author.handle).toBe('carol');
    });
    await act(async () => {
      calls[1]?.resolve(FAILURE);
      await reloading.settled;
    });
    expect(reloading.box.outcome).toEqual({ state: 'resolved' });
    expect(result.current.error).toBeNull();
  });

  it('V8: ignores a failed first load of the old diary after the handle and date changed (050)', async () => {
    const { calls, result, rerender } = setup();
    rerender(CAROL);
    await act(async () => {
      calls[1]?.resolve(ok('carol', 7));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary?.author.handle).toBe('carol');
    });
    await act(async () => {
      calls[0]?.resolve(NOT_FOUND);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current.error).toBeNull();
    expect(result.current.diary?.author.handle).toBe('carol');
  });

  it('V9: resolves reload() without an error when the screen is left and the response fails (050)', async () => {
    const { calls, result, unmount } = setup();
    await act(async () => {
      calls[0]?.resolve(ok('bob', 1));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.diary).not.toBeNull();
    });
    const reloading = startReload(result.current.reload);
    unmount();
    await act(async () => {
      calls[1]?.resolve(FAILURE);
      await reloading.settled;
    });
    expect(reloading.box.outcome).toEqual({ state: 'resolved' });
  });
});
