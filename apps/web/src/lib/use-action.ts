import { useCallback, useEffect, useRef, useState } from 'react';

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
 * 047: 読み込みの応答を、「最後に始めた読み込み」のものだけ表示に反映する(それより前の応答は、成功も失敗も捨てる)。
 * 通信は止めない(応答を反映しないだけで足り、取り消しの扱いを増やさないため)。画面を離れた後の応答も反映しない。
 * `read`・`apply` が毎回作り直されても、`run`・`supersede` の参照は変わらない。
 */
export function useLatestAction<A extends unknown[], T>(read: (...args: A) => Promise<T>, apply: (value: T) => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const latest = useRef(0);
  const inflight = useRef(false);
  const readRef = useRef(read);
  const applyRef = useRef(apply);
  useEffect(() => {
    readRef.current = read;
    applyRef.current = apply;
  });
  useEffect(
    () => () => {
      latest.current += 1;
      inflight.current = false;
    },
    [],
  );
  const run = useCallback(async (...args: A) => {
    latest.current += 1;
    const mine = latest.current;
    inflight.current = true;
    setPending(true);
    setError(null);
    try {
      const value = await readRef.current(...args);
      if (latest.current === mine) applyRef.current(value);
    } catch (e) {
      if (latest.current === mine) setError(e);
    } finally {
      if (latest.current === mine) {
        inflight.current = false;
        setPending(false);
      }
    }
  }, []);
  /** 進行中の最後の読み込みを捨てる。進行中だったときだけ true */
  const supersede = useCallback(() => {
    if (!inflight.current) return false;
    latest.current += 1;
    inflight.current = false;
    setPending(false);
    return true;
  }, []);
  return { run, pending, error, setError, supersede };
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
