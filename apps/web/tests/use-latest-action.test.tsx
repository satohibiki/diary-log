import { act, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLatestAction } from '../src/lib/use-action.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

/** 手で解決する読み込み。呼ばれた順に deferreds へ積む */
function setup() {
  const deferreds: PromiseWithResolvers<string>[] = [];
  const applied: string[] = [];
  const argsLog: string[][] = [];
  const read = (...args: string[]) => {
    argsLog.push(args);
    const d = Promise.withResolvers<string>();
    deferreds.push(d);
    return d.promise;
  };
  const apply = (value: string) => {
    applied.push(value);
  };
  return { deferreds, applied, read, apply };
}

describe('useLatestAction', () => {
  it('L1: applies only the latest run, in either arrival order', async () => {
    for (const order of [
      [0, 1],
      [1, 0],
    ] as const) {
      const { deferreds, applied, read, apply } = setup();
      const { result } = renderHook(() => useLatestAction(read, apply));
      let first!: Promise<void>;
      let second!: Promise<void>;
      act(() => {
        first = result.current.run('a');
        second = result.current.run('b');
      });
      for (const i of order) {
        await act(async () => {
          deferreds[i]?.resolve(i === 0 ? 'old' : 'new');
          await Promise.resolve();
        });
      }
      await act(async () => {
        await Promise.all([first, second]);
      });
      expect(applied).toEqual(['new']);
    }
  });

  it('L2: a stale failure leaves error alone; the latest failure sets it', async () => {
    const { deferreds, read, apply } = setup();
    const { result } = renderHook(() => useLatestAction(read, apply));
    act(() => {
      void result.current.run('a');
      void result.current.run('b');
    });
    await act(async () => {
      deferreds[0]?.reject(new Error('old'));
      await Promise.resolve();
    });
    expect(result.current.error).toBeNull();
    const failure = new Error('new');
    await act(async () => {
      deferreds[1]?.reject(failure);
      await Promise.resolve();
    });
    expect(result.current.error).toBe(failure);
  });

  it('L3: pending stays true until the latest run ends', async () => {
    const { deferreds, read, apply } = setup();
    const { result } = renderHook(() => useLatestAction(read, apply));
    act(() => {
      void result.current.run('a');
      void result.current.run('b');
    });
    expect(result.current.pending).toBe(true);
    await act(async () => {
      deferreds[0]?.resolve('old');
      await Promise.resolve();
    });
    expect(result.current.pending).toBe(true);
    await act(async () => {
      deferreds[1]?.resolve('new');
      await Promise.resolve();
    });
    expect(result.current.pending).toBe(false);
  });

  it('L4: clears error at the start of run', async () => {
    const { deferreds, read, apply } = setup();
    const { result } = renderHook(() => useLatestAction(read, apply));
    act(() => {
      void result.current.run('a');
    });
    await act(async () => {
      deferreds[0]?.reject(new Error('x'));
      await Promise.resolve();
    });
    expect(result.current.error).not.toBeNull();
    act(() => {
      void result.current.run('b');
    });
    expect(result.current.error).toBeNull();
  });

  it('L5: does not apply or set error after unmount', async () => {
    const { deferreds, applied, read, apply } = setup();
    const { result, unmount } = renderHook(() => useLatestAction(read, apply));
    let p!: Promise<void>;
    act(() => {
      p = result.current.run('a');
    });
    unmount();
    deferreds[0]?.resolve('late');
    await p;
    expect(applied).toEqual([]);
  });

  it('L6: supersede drops an in-flight run and returns true; false when idle', async () => {
    const { deferreds, applied, read, apply } = setup();
    const { result } = renderHook(() => useLatestAction(read, apply));
    expect(result.current.supersede()).toBe(false);
    act(() => {
      void result.current.run('a');
    });
    let dropped = false;
    act(() => {
      dropped = result.current.supersede();
    });
    expect(dropped).toBe(true);
    expect(result.current.pending).toBe(false);
    await act(async () => {
      deferreds[0]?.resolve('late');
      await Promise.resolve();
    });
    expect(applied).toEqual([]);
    expect(result.current.supersede()).toBe(false);
  });

  it('L7: the promise of a dropped run resolves, even when it fails', async () => {
    const { deferreds, read, apply } = setup();
    const { result } = renderHook(() => useLatestAction(read, apply));
    let first!: Promise<void>;
    act(() => {
      first = result.current.run('a');
      void result.current.run('b');
    });
    deferreds[0]?.reject(new Error('x'));
    await expect(first).resolves.toBeUndefined();
  });

  it('L8: logs nothing for dropped values or errors', async () => {
    const spies = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')];
    const { deferreds, read, apply } = setup();
    const { result } = renderHook(() => useLatestAction(read, apply));
    act(() => {
      void result.current.run('a');
      void result.current.run('b');
    });
    await act(async () => {
      deferreds[0]?.reject(new Error('secret'));
      await Promise.resolve();
    });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('L10: run and supersede keep their identity across re-renders', () => {
    const { read, apply } = setup();
    const { result, rerender } = renderHook(() => useLatestAction(read, apply));
    const { run, supersede } = result.current;
    rerender();
    expect(result.current.run).toBe(run);
    expect(result.current.supersede).toBe(supersede);
  });

  it('M1: run stays stable even when read and apply are new functions each render', () => {
    const { result, rerender } = renderHook(() =>
      useLatestAction(
        () => Promise.resolve('v'),
        () => undefined,
      ),
    );
    const { run } = result.current;
    rerender();
    expect(result.current.run).toBe(run);
  });

  it('keeps working under StrictMode (effects mounted twice)', async () => {
    const { deferreds, applied, read, apply } = setup();
    const { result } = renderHook(() => useLatestAction(read, apply), { wrapper: StrictMode });
    act(() => {
      void result.current.run('a');
    });
    await act(async () => {
      deferreds[0]?.resolve('ok');
      await Promise.resolve();
    });
    expect(applied).toEqual(['ok']);
  });
});
