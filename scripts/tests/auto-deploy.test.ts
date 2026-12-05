import { describe, expect, it, vi } from 'vitest';
import {
  check,
  createLogger,
  fetchOutcome,
  gitInvocation,
  parseSha,
  type CheckDeps,
} from '../private/auto-deploy.ts';
import { StateError, type AutoDeployState, type StateChange } from '../private/auto-deploy-state.ts';
import { deployedLine } from '../private/deploy.ts';

// 開発用の作業ディレクトリに触れないこと(US1-5)は、CheckDeps にその場所を渡す手段がないことで構造的に保証する。
// git はすべてデプロイ専用のチェックアウト(カレントディレクトリ)で実行される

const HEAD = '1'.repeat(40);
const MAIN = '2'.repeat(40);
const NOW = new Date('2026-12-05T09:00:00.000Z');
const BACKUP = 'diary-2026-12-05T180000+0900.dump.age';
const REPO_URL = 'https://github.com/o/r.git';

/** 状態の偽物。実装(auto-deploy-state.ts)と同じく、書く直前に最新の値を読み直して1項目だけを変える */
function stateStore(initial: Partial<AutoDeployState> = {}) {
  const store = {
    value: { version: 1, paused: false, lastFailure: null, ...initial } as AutoDeployState,
    broken: false,
    writes: [] as StateChange[],
  };
  const read = () => {
    if (store.broken) throw new StateError('/state.json');
    return structuredClone(store.value);
  };
  return {
    store,
    readState: vi.fn(read),
    updateState: vi.fn((change: StateChange) => {
      const latest = read();
      store.writes.push(change);
      store.value = { ...latest, ...change };
    }),
  };
}

function fakeDeps(overrides: Partial<CheckDeps> = {}, initial: Partial<AutoDeployState> = {}) {
  const logs: string[] = [];
  const notices: string[] = [];
  const calls: string[] = [];
  const state = stateStore(initial);
  const track =
    <T>(name: string, value: T) =>
    () => {
      calls.push(name);
      return Promise.resolve(value);
    };
  const deps: CheckDeps = {
    readState: state.readState,
    updateState: state.updateState,
    acquireLock: vi.fn(() => ({ acquired: true as const, stale: false })),
    releaseLock: vi.fn(),
    originUrl: track('originUrl', REPO_URL),
    fetchMain: vi.fn(track('fetchMain', 'ok' as const)),
    head: track('head', HEAD),
    mainHead: track('mainHead', MAIN),
    isAncestor: vi.fn(track('isAncestor', true)),
    ciResult: vi.fn(track('ciResult', 'success' as const)),
    dockerReady: vi.fn(track('dockerReady', true)),
    sleep: vi.fn(() => Promise.resolve()),
    isClean: vi.fn(track('isClean', true)),
    fastForward: vi.fn(track('fastForward', true)),
    resetTo: vi.fn(track('resetTo', true)),
    runDeploy: vi.fn(track('runDeploy', { code: 0, stdout: `building\n${deployedLine(BACKUP)}\n` })),
    log: (message) => logs.push(message),
    notify: (message) => {
      notices.push(message);
      return Promise.resolve();
    },
    now: () => NOW,
    ...overrides,
  };
  return { deps, logs, notices, calls, state: state.store };
}

describe('check (US1)', () => {
  it('does nothing and writes no log when main is the production version (US1-4)', async () => {
    const { deps, logs, notices } = fakeDeps({ mainHead: () => Promise.resolve(HEAD) });
    await expect(check(deps)).resolves.toBe('up-to-date');
    expect(deps.ciResult).not.toHaveBeenCalled();
    expect(deps.runDeploy).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
    expect(logs).toEqual([]);
  });

  it('waits while CI is running (US1-2)', async () => {
    const { deps, logs, notices } = fakeDeps({ ciResult: vi.fn(() => Promise.resolve('pending' as const)) });
    await expect(check(deps)).resolves.toBe('ci-pending');
    expect(deps.ciResult).toHaveBeenCalledWith({ owner: 'o', repo: 'r' }, MAIN);
    expect(deps.fastForward).not.toHaveBeenCalled();
    expect(deps.runDeploy).not.toHaveBeenCalled();
    expect(logs).toEqual([`waiting for CI: ${MAIN}`]);
    expect(notices).toEqual([]);
  });

  it('does not update or notify when CI failed (US1-3)', async () => {
    const { deps, logs, notices, state } = fakeDeps({ ciResult: () => Promise.resolve('failure' as const) });
    await expect(check(deps)).resolves.toBe('ci-failed');
    expect(deps.runDeploy).not.toHaveBeenCalled();
    expect(logs).toEqual([`CI failed: ${MAIN}`]);
    expect(notices).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it('fast-forwards and runs the deploy when CI succeeded, and logs the backup (US1-1, US1-6)', async () => {
    const { deps, logs, notices, calls, state } = fakeDeps();
    await expect(check(deps)).resolves.toBe('deployed');
    expect(calls.filter((c) => ['dockerReady', 'isClean', 'fastForward', 'runDeploy'].includes(c))).toEqual([
      'dockerReady',
      'isClean',
      'fastForward',
      'runDeploy',
    ]);
    expect(deps.fastForward).toHaveBeenCalledWith(MAIN);
    expect(deps.isAncestor).toHaveBeenCalledWith(HEAD, MAIN);
    expect(deps.resetTo).not.toHaveBeenCalled();
    expect(logs).toEqual([`deployed ${MAIN}. backup before the update: ${BACKUP}`]);
    expect(state.writes).toEqual([{ lastFailure: null }]);
    expect(notices).toEqual([]);
  });

  it.each([
    ['the fetch', { fetchMain: () => Promise.resolve('transient' as const) }, 'transient: fetch'],
    ['the CI lookup', { ciResult: () => Promise.resolve('transient' as const) }, 'transient: ci'],
  ])('treats a temporary failure of %s as transient (FR-013)', async (_label, overrides, line) => {
    const { deps, logs, notices, state } = fakeDeps(overrides);
    await expect(check(deps)).resolves.toBe('transient');
    expect(deps.runDeploy).not.toHaveBeenCalled();
    expect(logs).toEqual([line]);
    expect(notices).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it('skips when another run holds the lock (FR-010)', async () => {
    const { deps, logs } = fakeDeps({ acquireLock: vi.fn(() => ({ acquired: false as const })) });
    await expect(check(deps)).resolves.toBe('busy');
    expect(deps.fetchMain).not.toHaveBeenCalled();
    expect(deps.releaseLock).not.toHaveBeenCalled();
    expect(logs).toEqual(['skipped: another run in progress']);
  });

  it('logs a warning when it removed a stale lock', async () => {
    const { deps, logs } = fakeDeps({
      acquireLock: vi.fn(() => ({ acquired: true as const, stale: true })),
      mainHead: () => Promise.resolve(HEAD),
    });
    await expect(check(deps)).resolves.toBe('up-to-date');
    expect(logs).toEqual(['warning: removed stale lock']);
  });

  it.each([
    ['up to date', { mainHead: () => Promise.resolve(HEAD) }],
    ['deployed', {}],
    ['failed', { runDeploy: () => Promise.resolve({ code: 1, stdout: '' }) }],
  ])('releases the lock whatever the result (%s)', async (_label, overrides) => {
    const { deps } = fakeDeps(overrides);
    await check(deps);
    expect(deps.releaseLock).toHaveBeenCalledTimes(1);
  });

  it('releases the lock even when something throws unexpectedly', async () => {
    const { deps } = fakeDeps({ isClean: () => Promise.reject(new Error('boom')) });
    await expect(check(deps)).rejects.toThrow('boom');
    expect(deps.releaseLock).toHaveBeenCalledTimes(1);
  });

  it('decides only by the head of main (Edge: an earlier commit succeeded, the latest did not)', async () => {
    const { deps } = fakeDeps({ ciResult: vi.fn(() => Promise.resolve('failure' as const)) });
    await check(deps);
    expect(deps.ciResult).toHaveBeenCalledTimes(1);
    expect(deps.ciResult).toHaveBeenCalledWith(expect.anything(), MAIN);
  });
});

describe('gitInvocation', () => {
  it('disables credential helpers and the global and system git configuration (FR-011, M4)', () => {
    expect(gitInvocation(['fetch', '--quiet', 'origin', 'main'])).toEqual({
      command: 'git',
      args: ['-c', 'credential.helper=', 'fetch', '--quiet', 'origin', 'main'],
      env: { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    });
  });
});

describe('fetchOutcome', () => {
  it('is ok only when git succeeded within the time limit', () => {
    expect(fetchOutcome({ code: 0, timedOut: false })).toBe('ok');
    expect(fetchOutcome({ code: 128, timedOut: false })).toBe('transient');
    expect(fetchOutcome({ code: 1, timedOut: true })).toBe('transient');
    expect(fetchOutcome({ code: 0, timedOut: true })).toBe('transient');
  });
});

describe('createLogger', () => {
  it('appends a timestamped line, and also prints it only on a terminal', () => {
    const append = vi.fn();
    const write = vi.fn();
    createLogger({ append, write, isTTY: true, now: () => NOW })('deployed');
    expect(append).toHaveBeenCalledWith(`${NOW.toISOString()} deployed\n`);
    expect(write).toHaveBeenCalledWith('deployed\n');
  });

  it('does not print when the output is not a terminal (launchd writes it to the same log)', () => {
    const append = vi.fn();
    const write = vi.fn();
    createLogger({ append, write, isTTY: false, now: () => NOW })('paused');
    expect(append).toHaveBeenCalledWith(`${NOW.toISOString()} paused\n`);
    expect(write).not.toHaveBeenCalled();
  });
});

describe('parseSha', () => {
  it('accepts a SHA with surrounding whitespace', () => {
    expect(parseSha(` ${MAIN}\n`)).toBe(MAIN);
  });

  it.each(['', 'main', 'A'.repeat(40), '1'.repeat(39), `${MAIN} extra`])('rejects %j', (text) => {
    expect(parseSha(text)).toBeUndefined();
  });
});
