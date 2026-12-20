import { useCallback, useRef, useState } from 'react';

/** 非同期の操作を実行し、実行中の状態とエラーを保持する。エラーは握りつぶさず画面に渡す */
export function useAction<A extends unknown[]>(action: (...args: A) => Promise<void>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(
    async (...args: A) => {
      setPending(true);
      setError(null);
      try {
        await action(...args);
      } catch (e) {
        setError(e);
      } finally {
        setPending(false);
      }
    },
    [action],
  );
  return { run, pending, error, setError };
}

/**
 * 039: 操作の送信中・失敗を、部品の外(ノートなど)で持たせるための入れ物。キーは「操作の種類:日付」など。
 * 部品が作り直されても(ページをめくっても)、送信中は押せず、失敗は表示に残る
 */
export type ActionTracker = {
  state: Record<string, { pending: boolean; error: unknown } | undefined>;
  run: (key: string, action: () => Promise<void>) => Promise<void>;
};

/** tracker があればその key の状態を使い、なければ useAction と同じに部品の中で持つ(閲覧画面) */
export function useTrackedAction(tracker: ActionTracker | undefined, key: string, action: () => Promise<void>) {
  const local = useAction(action);
  if (!tracker) return local;
  const tracked = tracker.state[key];
  return {
    run: () => tracker.run(key, action),
    pending: tracked?.pending === true,
    error: tracked?.error ?? null,
    setError: local.setError,
  };
}

/** 039: ActionTracker を作る。同じキーの操作が送信中なら、2回目は送らない */
export function useActionTracker(): ActionTracker {
  const [state, setState] = useState<ActionTracker['state']>({});
  const inflight = useRef(new Set<string>());
  const run = useCallback(async (key: string, action: () => Promise<void>) => {
    if (inflight.current.has(key)) return;
    inflight.current.add(key);
    setState((s) => ({ ...s, [key]: { pending: true, error: null } }));
    try {
      await action();
      setState((s) => {
        const rest = { ...s };
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
        delete rest[key];
        return rest;
      });
    } catch (e) {
      setState((s) => ({ ...s, [key]: { pending: false, error: e } }));
    } finally {
      inflight.current.delete(key);
    }
  }, []);
  return { state, run };
}
