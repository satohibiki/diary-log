import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as stateModule from '../private/auto-deploy-state.ts';
import {
  acquireLock,
  isAlive,
  readLock,
  readState,
  releaseLock,
  StateError,
  updateState,
  type LastFailure,
} from '../private/auto-deploy-state.ts';

const SHA = 'a'.repeat(40);
const PREV = 'b'.repeat(40);
const AT = '2026-12-05T09:00:00.000Z';

let dir: string;
let statePath: string;
let lockPath: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'auto-deploy-state-'));
  statePath = join(dir, 'config', 'auto-deploy.json');
  lockPath = join(dir, 'auto-deploy.lock');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const write = (path: string, value: unknown) => {
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
};

describe('readState', () => {
  it('returns the initial state when the file does not exist', () => {
    expect(readState(statePath)).toEqual({ version: 1, paused: false, lastFailure: null });
  });

  it('reads a valid state with a failure', () => {
    const state = { version: 1, paused: true, lastFailure: { commit: SHA, stage: 'build', at: AT } };
    write(join(dir, 'state.json'), state);
    expect(readState(join(dir, 'state.json'))).toEqual(state);
  });

  it.each(['network', 'lock'])('reads a failure at the %s stage (T003)', (stage) => {
    const state = { version: 1, paused: false, lastFailure: { commit: SHA, stage, at: AT } };
    write(join(dir, 'state.json'), state);
    expect(readState(join(dir, 'state.json'))).toEqual(state);
  });

  it.each(['network', 'lock'])('does not accept %s as the stage a rollback happened after (T003)', (failedStage) => {
    write(join(dir, 'state.json'), {
      version: 1,
      paused: false,
      lastFailure: { commit: SHA, stage: 'rollback', failedStage, previous: PREV, at: AT },
    });
    expect(() => readState(join(dir, 'state.json'))).toThrow(StateError);
  });

  it('reads a rollback failure with the failed stage and the previous version', () => {
    const lastFailure = { commit: SHA, stage: 'rollback', failedStage: 'migrate', previous: PREV, at: AT };
    write(join(dir, 'state.json'), { version: 1, paused: false, lastFailure });
    expect(readState(join(dir, 'state.json')).lastFailure).toEqual(lastFailure);
  });

  it.each([
    ['not JSON', '{'],
    ['an array', '[]'],
    ['another version', { version: 2, paused: false, lastFailure: null }],
    ['paused that is not a boolean', { version: 1, paused: 'no', lastFailure: null }],
    ['no paused', { version: 1, lastFailure: null }],
    ['no lastFailure', { version: 1, paused: false }],
    ['a short commit', { version: 1, paused: false, lastFailure: { commit: 'abc', stage: 'build', at: AT } }],
    ['an unknown stage', { version: 1, paused: false, lastFailure: { commit: SHA, stage: 'other', at: AT } }],
    ['the config stage', { version: 1, paused: false, lastFailure: { commit: SHA, stage: 'config', at: AT } }],
    ['an invalid time', { version: 1, paused: false, lastFailure: { commit: SHA, stage: 'build', at: 'yesterday' } }],
    [
      'a rollback without the previous version',
      { version: 1, paused: false, lastFailure: { commit: SHA, stage: 'rollback', failedStage: 'build', at: AT } },
    ],
    [
      'a rollback without the failed stage',
      { version: 1, paused: false, lastFailure: { commit: SHA, stage: 'rollback', previous: PREV, at: AT } },
    ],
    [
      'a rollback after a stage that cannot be rolled back',
      {
        version: 1,
        paused: false,
        lastFailure: { commit: SHA, stage: 'rollback', failedStage: 'clean', previous: PREV, at: AT },
      },
    ],
    [
      'previous on another stage',
      { version: 1, paused: false, lastFailure: { commit: SHA, stage: 'build', previous: PREV, at: AT } },
    ],
    [
      'failedStage on another stage',
      { version: 1, paused: false, lastFailure: { commit: SHA, stage: 'build', failedStage: 'build', at: AT } },
    ],
  ])('throws StateError for %s instead of using the defaults', (_label, value) => {
    const path = join(dir, 'state.json');
    write(path, value);
    expect(() => readState(path)).toThrow(StateError);
  });
});

describe('updateState', () => {
  const failure: LastFailure = { commit: SHA, stage: 'build', at: AT };

  it('creates the directory (700) and the file (600) and can be read back', () => {
    updateState(statePath, { lastFailure: failure });
    expect(readState(statePath)).toEqual({ version: 1, paused: false, lastFailure: failure });
    expect(statSync(statePath).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, 'config')).mode & 0o777).toBe(0o700);
  });

  it('re-reads the file just before writing, so a pause made in the meantime is kept (H2)', () => {
    updateState(statePath, { paused: false });
    // 別のプロセス(運営者の pause)が書き換える
    write(statePath, { version: 1, paused: true, lastFailure: null });
    updateState(statePath, { lastFailure: failure });
    expect(readState(statePath)).toEqual({ version: 1, paused: true, lastFailure: failure });
  });

  it('changes only paused and keeps the last failure', () => {
    updateState(statePath, { lastFailure: failure });
    updateState(statePath, { paused: true });
    expect(readState(statePath)).toEqual({ version: 1, paused: true, lastFailure: failure });
    updateState(statePath, { paused: false });
    expect(readState(statePath)).toEqual({ version: 1, paused: false, lastFailure: failure });
  });

  it('does not write when the current file is broken', () => {
    updateState(statePath, { paused: true });
    write(statePath, '{broken');
    expect(() => {
      updateState(statePath, { lastFailure: null });
    }).toThrow(StateError);
    expect(readFileSync(statePath, 'utf8')).toBe('{broken');
  });

  it('rejects a change that is not exactly one of paused or lastFailure', () => {
    // 型では1項目だけに見えても、実行時に2項目や0項目を渡された場合は書かない
    const both = { paused: true, lastFailure: null };
    expect(() => {
      updateState(statePath, both);
    }).toThrow();
    expect(() => {
      updateState(statePath, {} as never);
    }).toThrow();
    expect(existsSync(statePath)).toBe(false);
  });

  it('is the only function that writes the state', () => {
    const writers = Object.keys(stateModule).filter((name) => /^(write|save|set)/i.test(name));
    expect(writers).toEqual([]);
  });
});

describe('acquireLock', () => {
  const now = new Date('2026-12-05T10:00:00.000Z');
  const bootTime = new Date('2026-12-05T08:00:00.000Z');
  const options = (overrides: Partial<Parameters<typeof acquireLock>[1]> = {}) => ({
    pid: 100,
    now,
    bootTime,
    isAlive: () => true,
    ...overrides,
  });

  it('creates the lock when there is none', () => {
    expect(acquireLock(lockPath, options())).toEqual({ acquired: true, stale: false });
    expect(readLock(lockPath)).toEqual({ pid: 100, startedAt: now.toISOString() });
    expect(statSync(lockPath).mode & 0o777).toBe(0o600);
  });

  it('does not take or change a lock held by a live process started after the boot', () => {
    const held = { pid: 200, startedAt: '2026-12-05T09:58:00.000Z' };
    write(lockPath, held);
    const alive = vi.fn(() => true);
    expect(acquireLock(lockPath, options({ isAlive: alive }))).toEqual({ acquired: false });
    expect(alive).toHaveBeenCalledWith(200);
    expect(JSON.parse(readFileSync(lockPath, 'utf8'))).toEqual(held);
  });

  it('replaces a lock whose process is gone', () => {
    write(lockPath, { pid: 200, startedAt: '2026-12-05T09:58:00.000Z' });
    expect(acquireLock(lockPath, options({ isAlive: () => false }))).toEqual({ acquired: true, stale: true });
    expect(readLock(lockPath)).toEqual({ pid: 100, startedAt: now.toISOString() });
  });

  it('replaces a lock created before the boot even if its PID is in use again (L1)', () => {
    write(lockPath, { pid: 200, startedAt: '2026-12-05T07:00:00.000Z' });
    expect(acquireLock(lockPath, options({ isAlive: () => true }))).toEqual({ acquired: true, stale: true });
    expect(readLock(lockPath)?.pid).toBe(100);
  });

  it.each([
    ['not JSON', 'x'],
    ['no pid', { startedAt: '2026-12-05T09:58:00.000Z' }],
    ['a negative pid', { pid: -1, startedAt: '2026-12-05T09:58:00.000Z' }],
    ['an invalid time', { pid: 200, startedAt: 'now' }],
  ])('replaces a lock that is %s', (_label, value) => {
    write(lockPath, value);
    expect(acquireLock(lockPath, options())).toEqual({ acquired: true, stale: true });
    expect(readLock(lockPath)?.pid).toBe(100);
  });

  it('removes its own lock on release', () => {
    acquireLock(lockPath, options());
    releaseLock(lockPath, 100);
    expect(existsSync(lockPath)).toBe(false);
    expect(readLock(lockPath)).toBeUndefined();
  });

  it('does not remove a lock that another run took over (review suggestion 2)', () => {
    const other = { pid: 200, startedAt: '2026-12-05T09:59:00.000Z' };
    write(lockPath, other);
    releaseLock(lockPath, 100);
    expect(readLock(lockPath)).toEqual(other);
  });

  it('does nothing on release when there is no lock', () => {
    expect(() => {
      releaseLock(lockPath, 100);
    }).not.toThrow();
  });
});

describe('isAlive', () => {
  const error = (code: string) => Object.assign(new Error(code), { code });

  it('is true when the signal 0 can be sent', () => {
    const kill = vi.fn(() => true);
    expect(isAlive(42, kill)).toBe(true);
    expect(kill).toHaveBeenCalledWith(42, 0);
  });

  it('is false when there is no such process', () => {
    expect(
      isAlive(42, () => {
        throw error('ESRCH');
      }),
    ).toBe(false);
  });

  it('is true when the process belongs to someone else', () => {
    expect(
      isAlive(42, () => {
        throw error('EPERM');
      }),
    ).toBe(true);
  });

  it('rethrows other errors', () => {
    expect(() =>
      isAlive(42, () => {
        throw error('EINVAL');
      }),
    ).toThrow('EINVAL');
  });
});
