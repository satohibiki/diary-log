import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  check,
  createLogger,
  fetchOutcome,
  gitInvocation,
  parseCommand,
  pause,
  resume,
  status,
  type StatusDeps,
  parseSha,
  retry,
  type CheckDeps,
} from '../private/auto-deploy.ts';
import { StateError, type AutoDeployState, type StateChange } from '../private/auto-deploy-state.ts';
import { deployedLine, failedLine } from '../private/deploy.ts';
import { runCapture } from '../private/process.ts';

// 開発用の作業ディレクトリに触れないこと(US1-5)は、CheckDeps にその場所を渡す手段がないことで構造的に保証する。
// git はすべてデプロイ専用のチェックアウト(カレントディレクトリ)で実行される

const HEAD = '1'.repeat(40);
const MAIN = '2'.repeat(40);
const NOW = new Date('2026-12-05T09:00:00.000Z');
const BACKUP = 'diary-2026-12-05T180000+0900.dump.age';
const REPO_URL = 'https://github.com/o/r.git';
const SECRET = 'SECRET-VALUE';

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
  it('disables credential helpers, askpass prompts and the global and system git configuration (FR-011, M4)', () => {
    expect(gitInvocation(['fetch', '--quiet', 'origin', 'main'])).toEqual({
      command: 'git',
      args: ['-c', 'credential.helper=', '-c', 'core.askPass=', 'fetch', '--quiet', 'origin', 'main'],
      env: {
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1',
        // 親(VS Code のターミナルなど)から継承した askpass で、開発用の認証情報が送られないようにする
        GIT_ASKPASS: '',
        SSH_ASKPASS: '',
        GIT_TERMINAL_PROMPT: '0',
      },
    });
  });

  it('never runs an askpass program inherited from the parent, even when the server asks for credentials', async () => {
    // 認証を求める(401)だけのサーバー。実際の git で確かめる(レビューの必須の指摘)
    const dir = mkdtempSync(join(tmpdir(), 'auto-deploy-askpass-'));
    const marker = join(dir, 'askpass-called');
    const askpass = join(dir, 'askpass.sh');
    writeFileSync(askpass, `#!/bin/sh\ntouch '${marker}'\necho secret-token\n`, { mode: 0o700 });
    const requests: (string | undefined)[] = [];
    const server = createServer((request, response) => {
      requests.push(request.headers.authorization);
      response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="test"' }).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const inherited = { GIT_ASKPASS: process.env.GIT_ASKPASS, SSH_ASKPASS: process.env.SSH_ASKPASS };
    process.env.GIT_ASKPASS = askpass;
    process.env.SSH_ASKPASS = askpass;
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      const invocation = gitInvocation(['ls-remote', `http://127.0.0.1:${String(port)}/o/r.git`]);
      const result = await runCapture(invocation.command, invocation.args, {
        cwd: dir,
        env: invocation.env,
        timeoutMs: 10_000,
      });
      expect(result.code).not.toBe(0);
      expect(result.timedOut).toBe(false);
      expect(existsSync(marker)).toBe(false);
      expect(requests.length).toBeGreaterThan(0);
      expect(requests.every((header) => header === undefined)).toBe(true);
    } finally {
      vi.restoreAllMocks();
      for (const [key, value] of Object.entries(inherited)) {
        if (value === undefined) Reflect.deleteProperty(process.env, key);
        else process.env[key] = value;
      }
      await new Promise((resolve) => server.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    }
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

describe('check failures (US2)', () => {
  const notice = (stage: string) => `自動デプロイに失敗しました(${stage}、${MAIN.slice(0, 7)})`;
  const recorded = (stage: string) => ({ lastFailure: { commit: MAIN, stage, at: NOW.toISOString() } });

  it.each(['build', 'db', 'backup', 'migrate', 'restart'] as const)(
    'rolls back, records and notifies once when the deploy fails at %s (US2-1, US2-5)',
    async (stage) => {
      const { deps, logs, notices, state } = fakeDeps({
        runDeploy: vi.fn(() => Promise.resolve({ code: 1, stdout: `docker output\n${failedLine(stage)}\n` })),
      });
      await expect(check(deps)).resolves.toBe('failed');
      expect(deps.resetTo).toHaveBeenCalledWith(HEAD);
      expect(state.writes).toEqual([recorded(stage)]);
      expect(notices).toEqual([notice(stage)]);
      expect(logs).toEqual([`auto-deploy failed: ${stage} ${MAIN}`]);
    },
  );

  it('uses the deploy stage when the output has no stage line', async () => {
    const { deps, logs, notices, state } = fakeDeps({ runDeploy: () => Promise.resolve({ code: 1, stdout: 'x\n' }) });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.resetTo).toHaveBeenCalledWith(HEAD);
    expect(state.writes).toEqual([recorded('deploy')]);
    expect(notices).toEqual([notice('deploy')]);
    expect(logs).toEqual([`auto-deploy failed: deploy ${MAIN}`]);
  });

  it('uses the deploy stage when the deploy exits with 0 without the success line', async () => {
    const { deps, state } = fakeDeps({ runDeploy: () => Promise.resolve({ code: 0, stdout: 'done\n' }) });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.resetTo).toHaveBeenCalledWith(HEAD);
    expect(state.writes).toEqual([recorded('deploy')]);
  });

  it('treats an exception from the deploy as the deploy stage, logging only its name', async () => {
    const { deps, logs, notices, state } = fakeDeps({
      runDeploy: () => Promise.reject(new TypeError(`spawn failed ${SECRET}`)),
    });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.resetTo).toHaveBeenCalledWith(HEAD);
    expect(state.writes).toEqual([recorded('deploy')]);
    expect(notices).toEqual([notice('deploy')]);
    expect(logs).toContain('error: TypeError');
    expect(logs).toContain(`auto-deploy failed: deploy ${MAIN}`);
    expect(logs.join('\n')).not.toContain(SECRET);
  });

  it('does nothing for the commit that failed last time (US2-2)', async () => {
    const { deps, logs, notices, state } = fakeDeps(
      {},
      { lastFailure: { commit: MAIN, stage: 'build', at: NOW.toISOString() } },
    );
    await expect(check(deps)).resolves.toBe('known-failure');
    expect(deps.isAncestor).not.toHaveBeenCalled();
    expect(deps.ciResult).not.toHaveBeenCalled();
    expect(deps.runDeploy).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
    expect(logs).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it('tries a new commit after a failed one (US2-3)', async () => {
    const { deps, state } = fakeDeps({}, { lastFailure: { commit: '3'.repeat(40), stage: 'build', at: NOW.toISOString() } });
    await expect(check(deps)).resolves.toBe('deployed');
    expect(deps.runDeploy).toHaveBeenCalledTimes(1);
    expect(state.value.lastFailure).toBeNull();
  });

  it('does not update when the production version is not an ancestor of main (FR-003)', async () => {
    const { deps, notices, state } = fakeDeps({ isAncestor: vi.fn(() => Promise.resolve(false)) });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.ciResult).not.toHaveBeenCalled();
    expect(deps.fastForward).not.toHaveBeenCalled();
    expect(state.writes).toEqual([recorded('not-fast-forward')]);
    expect(notices).toEqual([notice('not-fast-forward')]);
  });

  it('waits up to 3 minutes for Docker and then fails at the docker stage', async () => {
    const { deps, notices, state } = fakeDeps({ dockerReady: vi.fn(() => Promise.resolve(false)) });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.dockerReady).toHaveBeenCalledTimes(13);
    expect(deps.sleep).toHaveBeenCalledTimes(12);
    expect(deps.sleep).toHaveBeenCalledWith(15_000);
    expect(deps.fastForward).not.toHaveBeenCalled();
    expect(state.writes).toEqual([recorded('docker')]);
    expect(notices).toEqual([notice('docker')]);
  });

  it('continues once Docker becomes ready', async () => {
    let calls = 0;
    const { deps } = fakeDeps({ dockerReady: vi.fn(() => Promise.resolve(++calls >= 3)) });
    await expect(check(deps)).resolves.toBe('deployed');
    expect(deps.dockerReady).toHaveBeenCalledTimes(3);
    expect(deps.sleep).toHaveBeenCalledTimes(2);
  });

  it('fails at the clean stage when the deploy checkout has changes', async () => {
    const { deps, state } = fakeDeps({ isClean: () => Promise.resolve(false) });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.fastForward).not.toHaveBeenCalled();
    expect(state.writes).toEqual([recorded('clean')]);
  });

  it('fails at the checkout stage when the fast-forward fails, without rolling back', async () => {
    const { deps, state } = fakeDeps({ fastForward: vi.fn(() => Promise.resolve(false)) });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.runDeploy).not.toHaveBeenCalled();
    expect(deps.resetTo).not.toHaveBeenCalled();
    expect(state.writes).toEqual([recorded('checkout')]);
  });

  it('fails at the checkout stage when HEAD is not a SHA', async () => {
    const { deps, notices, state } = fakeDeps({ head: () => Promise.resolve(undefined) });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.ciResult).not.toHaveBeenCalled();
    expect(state.writes).toEqual([recorded('checkout')]);
    expect(notices).toEqual([notice('checkout')]);
  });

  it('fails at the checkout stage without a record when the head of main is not a SHA', async () => {
    const { deps, logs, notices, state } = fakeDeps({ mainHead: () => Promise.resolve('not-a-sha') });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.ciResult).not.toHaveBeenCalled();
    expect(state.writes).toEqual([]);
    expect(notices).toEqual(['自動デプロイに失敗しました(checkout)']);
    expect(logs).toEqual(['auto-deploy failed: checkout']);
  });

  it('fails at the ci stage when the CI response is invalid', async () => {
    const { deps, state } = fakeDeps({ ciResult: () => Promise.resolve('invalid' as const) });
    await expect(check(deps)).resolves.toBe('failed');
    expect(deps.runDeploy).not.toHaveBeenCalled();
    expect(state.writes).toEqual([recorded('ci')]);
  });

  it('records a rollback failure when the version cannot be put back (M3)', async () => {
    const { deps, logs, notices, state } = fakeDeps({
      runDeploy: () => Promise.resolve({ code: 1, stdout: `${failedLine('migrate')}\n` }),
      resetTo: vi.fn(() => Promise.resolve(false)),
    });
    await expect(check(deps)).resolves.toBe('failed');
    expect(state.writes).toEqual([
      {
        lastFailure: { commit: MAIN, stage: 'rollback', failedStage: 'migrate', previous: HEAD, at: NOW.toISOString() },
      },
    ]);
    expect(notices).toEqual([`自動デプロイの後に版を戻せませんでした(migrate、${MAIN.slice(0, 7)})`]);
    expect(logs).toEqual([`auto-deploy failed: rollback after migrate ${MAIN}`]);
  });

  it('records the deploy stage when the rollback fails after a clean failure inside the deploy', async () => {
    const { deps, state } = fakeDeps({
      runDeploy: () => Promise.resolve({ code: 1, stdout: `${failedLine('clean')}\n` }),
      resetTo: () => Promise.resolve(false),
    });
    await check(deps);
    expect(state.value.lastFailure).toMatchObject({ stage: 'rollback', failedStage: 'deploy' });
  });

  it('stays silent and does nothing while a rollback failure is recorded, even if HEAD equals main', async () => {
    const { deps, logs, notices, state } = fakeDeps(
      { mainHead: () => Promise.resolve(MAIN), head: () => Promise.resolve(MAIN) },
      {
        lastFailure: { commit: MAIN, stage: 'rollback', failedStage: 'build', previous: HEAD, at: NOW.toISOString() },
      },
    );
    await expect(check(deps)).resolves.toBe('known-failure');
    expect(deps.fetchMain).not.toHaveBeenCalled();
    expect(deps.ciResult).not.toHaveBeenCalled();
    expect(deps.runDeploy).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
    expect(logs).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it.each([
    ['success', { code: 0, stdout: deployedLine(BACKUP) }, 'deployed'],
    ['failure', { code: 1, stdout: failedLine('build') }, 'failed'],
  ] as const)('keeps a pause made during the deploy (%s, H2)', async (_label, result, outcome) => {
    const fake = fakeDeps();
    fake.deps.runDeploy = () => {
      // 更新の途中で運営者が pause する
      fake.state.value = { ...fake.state.value, paused: true };
      return Promise.resolve(result);
    };
    await expect(check(fake.deps)).resolves.toBe(outcome);
    expect(fake.state.value.paused).toBe(true);
  });

  it.each([
    ['the state file is broken', (fake: ReturnType<typeof fakeDeps>) => (fake.state.broken = true)],
    [
      'origin is not an accepted URL',
      (fake: ReturnType<typeof fakeDeps>) => (fake.deps.originUrl = () => Promise.resolve('git@github.com:o/r.git')),
    ],
  ])('notifies a config failure every time when %s, without writing the state (L4)', async (_label, breakIt) => {
    const fake = fakeDeps();
    breakIt(fake);
    for (let i = 0; i < 2; i++) await expect(check(fake.deps)).resolves.toBe('failed');
    expect(fake.notices).toEqual(['自動デプロイの設定を確かめてください(config)', '自動デプロイの設定を確かめてください(config)']);
    expect(fake.logs).toEqual(['auto-deploy failed: config', 'auto-deploy failed: config']);
    expect(fake.state.writes).toEqual([]);
    expect(fake.deps.fetchMain).not.toHaveBeenCalled();
  });

  it('never writes the deploy output to the log or the notification', async () => {
    const { deps, logs, notices } = fakeDeps({
      runDeploy: () => Promise.resolve({ code: 1, stdout: `${SECRET}\n${failedLine('build')}\n` }),
    });
    await check(deps);
    expect([...logs, ...notices].join('\n')).not.toContain(SECRET);
  });
});

describe('parseCommand', () => {
  it.each([
    [[], 'check'],
    [['status'], 'status'],
    [['pause'], 'pause'],
    [['resume'], 'resume'],
    [['retry'], 'retry'],
  ] as const)('reads %j as %s', (argv, command) => {
    expect(parseCommand([...argv])).toBe(command);
  });

  it.each([[['deploy']], [['--force']], [['status', 'extra']], [['retry', 'retry']], [['']]])(
    'rejects %j',
    (argv) => {
      expect(parseCommand(argv)).toBeUndefined();
    },
  );
});

describe('retry (US2-4, FR-008)', () => {
  const failure = { commit: MAIN, stage: 'build' as const, at: NOW.toISOString() };
  const retryDeps = (overrides: Partial<CheckDeps> = {}, initial: Partial<AutoDeployState> = {}) => {
    const fake = fakeDeps(overrides, initial);
    const warnings: string[] = [];
    return { ...fake, warnings, deps: { ...fake.deps, warn: (message: string) => warnings.push(message) } };
  };

  it('clears the last failure and then checks once', async () => {
    const { deps, state } = retryDeps({}, { lastFailure: failure });
    await expect(retry(deps)).resolves.toBe('deployed');
    expect(state.writes[0]).toEqual({ lastFailure: null });
    expect(deps.runDeploy).toHaveBeenCalledTimes(1);
  });

  it('returns the result of the check', async () => {
    const { deps } = retryDeps({ ciResult: () => Promise.resolve('pending' as const) }, { lastFailure: failure });
    await expect(retry(deps)).resolves.toBe('ci-pending');
  });

  it('clears a rollback record once the operator has put the version back', async () => {
    const { deps, state } = retryDeps(
      {},
      { lastFailure: { commit: MAIN, stage: 'rollback', failedStage: 'build', previous: HEAD, at: NOW.toISOString() } },
    );
    await expect(retry(deps)).resolves.toBe('deployed');
    expect(state.writes[0]).toEqual({ lastFailure: null });
  });

  it('keeps a rollback record while production is still the failed commit (M5)', async () => {
    const { deps, state, warnings, notices } = retryDeps(
      { head: () => Promise.resolve(MAIN), mainHead: () => Promise.resolve(MAIN) },
      { lastFailure: { commit: MAIN, stage: 'rollback', failedStage: 'build', previous: HEAD, at: NOW.toISOString() } },
    );
    await expect(retry(deps)).resolves.toBe('failed');
    expect(warnings).toEqual([`production is still ${MAIN}; reset to ${HEAD} first`]);
    expect(state.writes).toEqual([]);
    expect(state.value.lastFailure).toMatchObject({ stage: 'rollback' });
    expect(deps.fetchMain).not.toHaveBeenCalled();
    expect(deps.runDeploy).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
  });

  it('keeps a rollback record when HEAD cannot be read (M5)', async () => {
    const { deps, state, warnings } = retryDeps(
      { head: () => Promise.resolve(undefined) },
      { lastFailure: { commit: MAIN, stage: 'rollback', failedStage: 'build', previous: HEAD, at: NOW.toISOString() } },
    );
    await expect(retry(deps)).resolves.toBe('failed');
    expect(warnings).toEqual([`production is still unknown; reset to ${HEAD} first`]);
    expect(state.writes).toEqual([]);
  });

  it('does not write and fails as config when the state file is broken', async () => {
    const fake = retryDeps();
    fake.state.broken = true;
    await expect(retry(fake.deps)).resolves.toBe('failed');
    expect(fake.state.writes).toEqual([]);
    expect(fake.notices).toEqual(['自動デプロイの設定を確かめてください(config)']);
    expect(fake.logs).toEqual(['auto-deploy failed: config']);
  });
});

describe('pause (US3)', () => {
  it('does nothing while paused, without taking the lock or fetching (US3-1)', async () => {
    const { deps, logs } = fakeDeps({}, { paused: true });
    await expect(check(deps)).resolves.toBe('paused');
    expect(deps.acquireLock).not.toHaveBeenCalled();
    expect(deps.fetchMain).not.toHaveBeenCalled();
    expect(logs).toEqual(['paused']);
  });

  it('reads paused again after taking the lock, so a pause just before it is respected (L5)', async () => {
    const fake = fakeDeps();
    fake.deps.acquireLock = vi.fn(() => {
      // 状態を読んでからロックを取るまでの間に、運営者が pause した
      fake.state.value = { ...fake.state.value, paused: true };
      return { acquired: true as const, stale: false };
    });
    await expect(check(fake.deps)).resolves.toBe('paused');
    expect(fake.deps.fetchMain).not.toHaveBeenCalled();
    expect(fake.deps.releaseLock).toHaveBeenCalledTimes(1);
    expect(fake.logs).toEqual(['paused']);
  });

  const commandDeps = (initial: Partial<AutoDeployState> = {}) => {
    const fake = fakeDeps({}, initial);
    const warnings: string[] = [];
    return {
      ...fake,
      warnings,
      deps: { ...fake.deps, warn: (message: string) => warnings.push(message), statePath: '/state.json' },
    };
  };

  it.each([
    ['pause', pause, true],
    ['resume', resume, false],
  ] as const)('%s changes only paused (FR-009)', (_label, command, paused) => {
    const failure = { commit: MAIN, stage: 'build' as const, at: NOW.toISOString() };
    const { deps, state } = commandDeps({ paused: !paused, lastFailure: failure });
    expect(command(deps)).toBe(0);
    expect(state.writes).toEqual([{ paused }]);
    expect(state.value).toEqual({ version: 1, paused, lastFailure: failure });
  });

  it.each([
    ['pause', pause],
    ['resume', resume],
  ] as const)('%s fails without writing when the state file is broken', (_label, command) => {
    const { deps, state, warnings } = commandDeps();
    state.broken = true;
    expect(command(deps)).toBe(1);
    expect(state.writes).toEqual([]);
    expect(warnings).toEqual([expect.stringContaining('state file is invalid: /state.json')]);
  });

  it('retry while paused only clears the failure and does not check', async () => {
    const fake = fakeDeps({}, { paused: true, lastFailure: { commit: MAIN, stage: 'build', at: NOW.toISOString() } });
    const deps = { ...fake.deps, warn: vi.fn() };
    await expect(retry(deps)).resolves.toBe('paused');
    expect(fake.state.value).toEqual({ version: 1, paused: true, lastFailure: null });
    expect(deps.fetchMain).not.toHaveBeenCalled();
    expect(deps.acquireLock).not.toHaveBeenCalled();
  });

  it('updates once to the latest commit after resuming, whatever was merged while paused (US3-2)', async () => {
    const fake = fakeDeps({}, { paused: true });
    await expect(check(fake.deps)).resolves.toBe('paused');
    fake.state.value = { ...fake.state.value, paused: false };
    await expect(check(fake.deps)).resolves.toBe('deployed');
    expect(fake.deps.ciResult).toHaveBeenCalledTimes(1);
    expect(fake.deps.ciResult).toHaveBeenCalledWith(expect.anything(), MAIN);
    expect(fake.deps.fastForward).toHaveBeenCalledWith(MAIN);
    expect(fake.deps.runDeploy).toHaveBeenCalledTimes(1);
  });
});

describe('status (US3-3)', () => {
  const statusDeps = (overrides: Partial<StatusDeps> = {}, initial: Partial<AutoDeployState> = {}) => {
    const { readState } = (() => {
      const fake = fakeDeps({}, initial);
      return fake.deps;
    })();
    const deps: StatusDeps = {
      readState,
      readLock: () => undefined,
      lockActive: () => true,
      head: () => Promise.resolve(HEAD),
      headSubject: () => Promise.resolve('feat: add something (007)'),
      mainHead: () => Promise.resolve(MAIN),
      statePath: '~/.config/diary-log/auto-deploy.json',
      logPath: '~/Library/Logs/diary-log/auto-deploy.log',
      ...overrides,
    };
    return deps;
  };

  it('shows that it is enabled and idle, with the versions and no failure', async () => {
    await expect(status(statusDeps())).resolves.toEqual([
      'auto-deploy: enabled',
      'running: no',
      `production: ${HEAD.slice(0, 12)} feat: add something (007)`,
      `main (last fetched): ${MAIN.slice(0, 12)}`,
      'last failure: none',
      'state file: ~/.config/diary-log/auto-deploy.json',
      'log: ~/Library/Logs/diary-log/auto-deploy.log',
    ]);
  });

  it('shows a pause, a running check and the last failure', async () => {
    const lines = await status(
      statusDeps(
        { readLock: () => ({ pid: 4321, startedAt: '2026-12-05T08:55:00.000Z' }) },
        { paused: true, lastFailure: { commit: MAIN, stage: 'migrate', at: NOW.toISOString() } },
      ),
    );
    expect(lines).toContain('auto-deploy: paused');
    expect(lines).toContain('running: yes (since 2026-12-05T08:55:00.000Z, pid 4321)');
    expect(lines).toContain(`last failure: ${MAIN.slice(0, 12)} migrate at ${NOW.toISOString()}`);
  });

  it('does not show a stale lock as running', async () => {
    const lines = await status(
      statusDeps({ readLock: () => ({ pid: 4321, startedAt: '2026-12-05T08:55:00.000Z' }), lockActive: () => false }),
    );
    expect(lines).toContain('running: no');
  });

  it('shows that the production version is uncertain after a failed rollback (M3)', async () => {
    const lines = await status(
      statusDeps(
        {},
        { lastFailure: { commit: MAIN, stage: 'rollback', failedStage: 'restart', previous: HEAD, at: NOW.toISOString() } },
      ),
    );
    expect(lines).toContain(`production: uncertain (rollback failed; expected ${HEAD.slice(0, 12)})`);
    expect(lines).toContain(`last failure: ${MAIN.slice(0, 12)} rollback after restart at ${NOW.toISOString()}`);
  });

  it('shows unknown when git cannot tell the versions', async () => {
    const lines = await status(statusDeps({ head: () => Promise.resolve(undefined), mainHead: () => Promise.resolve(undefined) }));
    expect(lines).toContain('production: unknown');
    expect(lines).toContain('main (last fetched): unknown');
  });

  it('fails with StateError when the state file is broken', async () => {
    const deps = statusDeps({
      readState: () => {
        throw new StateError('/state.json');
      },
    });
    await expect(status(deps)).rejects.toThrow('state file is invalid: /state.json');
  });
});
