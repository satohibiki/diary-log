import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  GUARD_CONFIG_PATH,
  evaluateJob,
  logPathFor,
  parseGuardConfig,
  runGuard,
  sanitizeForLog,
  type GuardConfig,
  type GuardDeps,
} from '../private/runner-guard.ts';

// contracts/runner-guard.md の判定の例の表を、1行につき1つのテストで確かめる(FR-017、SC-007)

const REPO = 'owner/diary-log';
const ROOT = '/Users/operator/actions-runner-diary-log/_work/_temp/_github_workflow';
const SHA = 'a'.repeat(40);

const config: GuardConfig = {
  version: 1,
  repository: REPO,
  deployWorkflow: '.github/workflows/deploy.yml',
  ciWorkflow: '.github/workflows/ci.yml',
  eventPathRoot: ROOT,
};

type Env = Record<string, string | undefined>;

const goodEnv = (): Env => ({
  GITHUB_REPOSITORY: REPO,
  GITHUB_EVENT_NAME: 'workflow_run',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_WORKFLOW_REF: `${REPO}/.github/workflows/deploy.yml@refs/heads/main`,
  GITHUB_EVENT_PATH: `${ROOT}/event.json`,
  GITHUB_RUN_ID: '123456',
  GITHUB_RUN_ATTEMPT: '1',
  DIARY_LOG_GUARD_TAINTED: '0',
});

type Json = Record<string, unknown>;
const goodEvent = (): Json => ({
  repository: { full_name: REPO },
  workflow_run: {
    event: 'push',
    head_branch: 'main',
    head_repository: { full_name: REPO },
    path: '.github/workflows/ci.yml',
    conclusion: 'success',
    head_sha: SHA,
  },
});
const withRun = (patch: Json): Json => {
  const event = goodEvent();
  event['workflow_run'] = { ...(event['workflow_run'] as Json), ...patch };
  return event;
};

const failed = (decision: ReturnType<typeof evaluateJob>) => (decision.accepted ? [] : [...decision.failed].sort());

describe('parseGuardConfig', () => {
  const text = (patch: Json = {}) => JSON.stringify({ ...config, ...patch });

  it('accepts a valid config', () => {
    expect(parseGuardConfig(text())).toEqual(config);
  });

  it('accepts ciWorkflow with @refs/heads/main only as the second exact value', () => {
    expect(parseGuardConfig(text({ ciWorkflow: '.github/workflows/ci.yml@refs/heads/main' }))?.ciWorkflow).toBe(
      '.github/workflows/ci.yml@refs/heads/main',
    );
  });

  it.each([
    ['not JSON', 'nope'],
    ['an array', '[]'],
    ['version 2', text({ version: 2 })],
    ['version as a string', text({ version: '1' })],
    ['missing repository', JSON.stringify({ ...config, repository: undefined })],
    ['bad repository', text({ repository: 'no-slash' })],
    ['bad deployWorkflow', text({ deployWorkflow: 'deploy.yml' })],
    ['deployWorkflow with a path escape', text({ deployWorkflow: '.github/workflows/../x.yml' })],
    ['ciWorkflow with another ref', text({ ciWorkflow: '.github/workflows/ci.yml@refs/heads/feature' })],
    ['ciWorkflow other file', text({ ciWorkflow: '.github/workflows/other.yml' })],
    ['relative eventPathRoot', text({ eventPathRoot: 'relative/dir' })],
    ['eventPathRoot with ..', text({ eventPathRoot: '/a/../b' })],
    ['missing eventPathRoot', JSON.stringify({ ...config, eventPathRoot: undefined })],
  ])('rejects %s', (_name, body) => {
    expect(parseGuardConfig(body)).toBeUndefined();
  });

  it('ignores extra fields', () => {
    expect(parseGuardConfig(text({ extra: 1 }))).toEqual(config);
  });
});

describe('evaluateJob (examples table)', () => {
  it('accepts the merge deploy job and returns the head_sha', () => {
    expect(evaluateJob(goodEnv(), goodEvent(), config)).toEqual({ accepted: true, sha: SHA });
  });

  it('accepts a re-run of the same job (attempt 2)', () => {
    expect(evaluateJob({ ...goodEnv(), GITHUB_RUN_ATTEMPT: '2' }, goodEvent(), config)).toEqual({
      accepted: true,
      sha: SHA,
    });
  });

  it('rejects pull_request from the same repository or a fork', () => {
    const env = { ...goodEnv(), GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/1/merge' };
    const prEvent = { repository: { full_name: REPO }, pull_request: { number: 1 } };
    const decision = failed(evaluateJob(env, prEvent, config));
    expect(decision).toContain('event');
    expect(decision).toContain('trigger');
  });

  it('rejects pull_request_target with the event condition', () => {
    const decision = failed(evaluateJob({ ...goodEnv(), GITHUB_EVENT_NAME: 'pull_request_target' }, goodEvent(), config));
    expect(decision).toEqual(['event']);
  });

  it('rejects workflow_dispatch on main with event and trigger', () => {
    const env = { ...goodEnv(), GITHUB_EVENT_NAME: 'workflow_dispatch' };
    const event = { repository: { full_name: REPO }, inputs: {} };
    expect(failed(evaluateJob(env, event, config))).toEqual(['event', 'trigger']);
  });

  it('rejects a push on a feature branch with event, branch, workflow and trigger', () => {
    const env = {
      ...goodEnv(),
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF: 'refs/heads/feature',
      GITHUB_WORKFLOW_REF: `${REPO}/.github/workflows/deploy.yml@refs/heads/feature`,
    };
    const event = { repository: { full_name: REPO }, ref: 'refs/heads/feature' };
    expect(failed(evaluateJob(env, event, config))).toEqual(['branch', 'event', 'trigger', 'workflow']);
  });

  it('rejects a push on main with event and trigger', () => {
    const env = { ...goodEnv(), GITHUB_EVENT_NAME: 'push' };
    const event = { repository: { full_name: REPO }, ref: 'refs/heads/main' };
    expect(failed(evaluateJob(env, event, config))).toEqual(['event', 'trigger']);
  });

  it('rejects a push of a tag with event and branch', () => {
    const env = { ...goodEnv(), GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/tags/v1' };
    expect(failed(evaluateJob(env, goodEvent(), config))).toEqual(['branch', 'event']);
  });

  it.each(['schedule', 'repository_dispatch'])('rejects %s with the event condition', (name) => {
    expect(failed(evaluateJob({ ...goodEnv(), GITHUB_EVENT_NAME: name }, goodEvent(), config))).toEqual(['event']);
  });

  it('rejects another workflow file', () => {
    const env = { ...goodEnv(), GITHUB_WORKFLOW_REF: `${REPO}/.github/workflows/other.yml@refs/heads/main` };
    expect(failed(evaluateJob(env, goodEvent(), config))).toEqual(['workflow']);
  });

  it('rejects deploy.yml from another ref', () => {
    const env = { ...goodEnv(), GITHUB_WORKFLOW_REF: `${REPO}/.github/workflows/deploy.yml@refs/heads/feature` };
    expect(failed(evaluateJob(env, goodEvent(), config))).toEqual(['workflow']);
  });

  it('rejects a workflow_run of a pull request CI', () => {
    expect(failed(evaluateJob(goodEnv(), withRun({ event: 'pull_request' }), config))).toEqual(['trigger']);
  });

  it('rejects a workflow_run whose head repository is a fork', () => {
    const event = withRun({ head_repository: { full_name: 'fork/diary-log' }, head_branch: 'main' });
    expect(failed(evaluateJob(goodEnv(), event, config))).toEqual(['trigger']);
  });

  it('rejects a workflow_run of a CI file other than ci.yml', () => {
    expect(failed(evaluateJob(goodEnv(), withRun({ path: '.github/workflows/other.yml' }), config))).toEqual(['trigger']);
  });

  it('rejects a workflow_run whose branch is not main', () => {
    expect(failed(evaluateJob(goodEnv(), withRun({ head_branch: 'feature' }), config))).toEqual(['trigger']);
  });

  it('rejects a failed CI', () => {
    expect(failed(evaluateJob(goodEnv(), withRun({ conclusion: 'failure' }), config))).toEqual(['trigger']);
  });

  it.each(['abc', 'A'.repeat(40), 'a'.repeat(39), 'a'.repeat(41), ' ' + 'a'.repeat(40)])(
    'rejects a head_sha that is not 40 lowercase hex digits (%s)',
    (sha) => {
      expect(failed(evaluateJob(goodEnv(), withRun({ head_sha: sha }), config))).toEqual(['trigger']);
    },
  );

  it('rejects another repository in the environment', () => {
    expect(failed(evaluateJob({ ...goodEnv(), GITHUB_REPOSITORY: 'other/diary-log' }, goodEvent(), config))).toContain(
      'repository',
    );
  });

  it('rejects another repository in the event content', () => {
    const event = { ...goodEvent(), repository: { full_name: 'other/diary-log' } };
    expect(failed(evaluateJob(goodEnv(), event, config))).toEqual(['repository']);
  });

  it('does not treat upper and lower case as the same repository', () => {
    const env = { ...goodEnv(), GITHUB_REPOSITORY: 'Owner/Diary-Log' };
    expect(failed(evaluateJob(env, goodEvent(), config))).toContain('repository');
  });

  it('does not trim spaces when comparing', () => {
    const env = { ...goodEnv(), GITHUB_REF: 'refs/heads/main ' };
    expect(failed(evaluateJob(env, goodEvent(), config))).toEqual(['branch']);
    expect(failed(evaluateJob({ ...goodEnv(), GITHUB_EVENT_NAME: 'Workflow_Run' }, goodEvent(), config))).toEqual([
      'event',
    ]);
  });

  it.each([
    'GITHUB_REPOSITORY',
    'GITHUB_EVENT_NAME',
    'GITHUB_REF',
    'GITHUB_WORKFLOW_REF',
    'GITHUB_EVENT_PATH',
    'GITHUB_RUN_ID',
    'GITHUB_RUN_ATTEMPT',
    'DIARY_LOG_GUARD_TAINTED',
  ])('rejects with input when %s is missing or empty (and only input)', (key) => {
    const missing = Object.fromEntries(Object.entries(goodEnv()).filter(([name]) => name !== key));
    expect(failed(evaluateJob(missing, goodEvent(), config))).toEqual(['input']);
    expect(failed(evaluateJob({ ...goodEnv(), [key]: '' }, goodEvent(), config))).toEqual(['input']);
  });

  it.each([undefined, null, 'text', 3, [], [goodEvent()]])('rejects with input when the event is %j', (event) => {
    expect(failed(evaluateJob(goodEnv(), event, config))).toEqual(['input']);
  });

  it('rejects with environment only when the hook environment was tainted', () => {
    expect(failed(evaluateJob({ ...goodEnv(), DIARY_LOG_GUARD_TAINTED: '1' }, goodEvent(), config))).toEqual([
      'environment',
    ]);
    // 受け付けるはずの値でも、ほかの条件は確かめずに environment の1つだけ
    const env = { ...goodEnv(), DIARY_LOG_GUARD_TAINTED: '1', GITHUB_REF: 'refs/heads/x' };
    expect(failed(evaluateJob(env, goodEvent(), config))).toEqual(['environment']);
  });

  it.each(['2', 'true', ' 0', '01'])('rejects with input when DIARY_LOG_GUARD_TAINTED is %j', (value) => {
    expect(failed(evaluateJob({ ...goodEnv(), DIARY_LOG_GUARD_TAINTED: value }, goodEvent(), config))).toEqual(['input']);
  });

  it('rejects a faked environment when the event content is a pull request (trigger from the content only)', () => {
    const faked = {
      ...goodEnv(),
      GITHUB_EVENT_NAME: 'workflow_run',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_WORKFLOW_REF: `${REPO}/.github/workflows/deploy.yml@refs/heads/main`,
    };
    const prEvent = { repository: { full_name: REPO }, pull_request: { number: 7, title: 'x' } };
    expect(failed(evaluateJob(faked, prEvent, config))).toEqual(['trigger']);
  });
});

describe('sanitizeForLog', () => {
  it('replaces control characters with ? and cuts at 200 characters', () => {
    expect(sanitizeForLog('a\nb\u0000c\u007fd\re')).toBe('a?b?c?d?e');
    expect(sanitizeForLog('x'.repeat(250))).toHaveLength(200);
  });
});

describe('logPathFor', () => {
  it('builds the log path from the given home directory', () => {
    expect(logPathFor('/Users/someone')).toBe('/Users/someone/Library/Logs/diary-log/runner-guard.log');
  });
});

type Harness = ReturnType<typeof harness>;
function harness(options: {
  env?: Env;
  config?: string | Error;
  event?: string | Error;
  realpath?: (path: string) => string;
  isFile?: (path: string) => boolean;
  appendLog?: (line: string) => void;
  notify?: (message: string) => Promise<void>;
} = {}) {
  const logs: string[] = [];
  const out: string[] = [];
  const notifications: string[] = [];
  const readFile = vi.fn((path: string, ...rest: [number]): string => {
    expect(rest[0]).toBeGreaterThan(0);
    const value = path === GUARD_CONFIG_PATH ? (options.config ?? JSON.stringify(config)) : (options.event ?? JSON.stringify(goodEvent()));
    if (value instanceof Error) throw value;
    return value;
  });
  const deps: GuardDeps = {
    env: options.env ?? goodEnv(),
    realpath: options.realpath ?? ((path) => path),
    isFile: options.isFile ?? (() => true),
    readFile,
    appendLog:
      options.appendLog ??
      ((line) => {
        logs.push(line);
      }),
    notify:
      options.notify ??
      ((message) => {
        notifications.push(message);
        return Promise.resolve();
      }),
    stdout: (text) => out.push(text),
    now: () => new Date('2026-12-19T12:00:00.000Z'),
  };
  return { deps, logs, out, notifications, readFile };
}
const run = (h: Harness) => runGuard(h.deps);

describe('runGuard', () => {
  it('accepts: prints only accepted, logs the run, no notification, exit 0', async () => {
    const h = harness();
    expect(await run(h)).toBe(0);
    expect(h.out.join('')).toBe('runner-guard: accepted\n');
    expect(h.logs).toEqual([`2026-12-19T12:00:00.000Z accepted run=123456 attempt=1 sha=${SHA}`]);
    expect(h.notifications).toEqual([]);
  });

  it('rejects: prints only job rejected, logs conditions and values, one fixed notification, exit 1', async () => {
    const h = harness({ env: { ...goodEnv(), GITHUB_EVENT_NAME: 'schedule' } });
    expect(await run(h)).toBe(1);
    expect(h.out.join('')).toBe('runner-guard: job rejected\n');
    expect(h.out.join('')).not.toContain('event');
    expect(h.logs).toHaveLength(1);
    expect(h.logs[0]).toContain('rejected: event run=123456');
    expect(h.logs[0]).toContain('event=schedule');
    expect(h.logs[0]).toContain('ref=refs/heads/main');
    expect(h.notifications).toEqual(['本番の Mac で、条件に合わないジョブを拒否しました']);
  });

  it('keeps a branch name with a newline on one log line', async () => {
    const h = harness({ env: { ...goodEnv(), GITHUB_REF: 'refs/heads/a\nrejected: none' } });
    expect(await run(h)).toBe(1);
    expect(h.logs[0]).not.toMatch(/\n/);
    expect(h.logs[0]).toContain('ref=refs/heads/a?rejected: none');
  });

  it('rejects with config when the config file cannot be read or is invalid', async () => {
    for (const bad of [new Error('ENOENT'), 'not json']) {
      const h = harness({ config: bad });
      expect(await run(h)).toBe(1);
      expect(h.logs[0]).toContain('rejected: config');
      expect(h.notifications).toHaveLength(1);
    }
  });

  it('rejects with input when the event file cannot be read or is too large', async () => {
    const h = harness({ event: new Error('too large') });
    expect(await run(h)).toBe(1);
    expect(h.logs[0]).toContain('rejected: input');
  });

  it('reads the event with the 1 MiB limit', async () => {
    const h = harness();
    await run(h);
    expect(h.readFile).toHaveBeenCalledWith(`${ROOT}/event.json`, 1024 * 1024);
  });

  it.each([
    ['outside the root', '/tmp/event.json'],
    ['with ..', `${ROOT}/../x/event.json`],
    ['a different file name', `${ROOT}/other.json`],
    ['a nested directory', `${ROOT}/sub/event.json`],
  ])('rejects with input without reading the event when the path is %s', async (_name, path) => {
    const h = harness({ env: { ...goodEnv(), GITHUB_EVENT_PATH: path }, realpath: (p) => (p.includes('..') ? '/Users/operator/actions-runner-diary-log/_work/_temp/x/event.json' : p) });
    expect(await run(h)).toBe(1);
    expect(h.logs[0]).toContain('rejected: input');
    expect(h.readFile).not.toHaveBeenCalledWith(expect.stringMatching(/event|other/), expect.anything());
  });

  it('rejects a symbolic link that points outside the root', async () => {
    const h = harness({ realpath: (p) => (p === `${ROOT}/event.json` ? '/tmp/evil/event.json' : p) });
    expect(await run(h)).toBe(1);
    expect(h.logs[0]).toContain('rejected: input');
    expect(h.readFile).not.toHaveBeenCalledWith('/tmp/evil/event.json', expect.anything());
  });

  it('rejects a directory named event.json', async () => {
    const h = harness({ isFile: () => false });
    expect(await run(h)).toBe(1);
    expect(h.logs[0]).toContain('rejected: input');
    expect(h.readFile).not.toHaveBeenCalledWith(`${ROOT}/event.json`, expect.anything());
  });

  it('rejects with input when realpath throws', async () => {
    const h = harness({
      realpath: () => {
        throw new Error('ENOENT');
      },
    });
    expect(await run(h)).toBe(1);
    expect(h.logs[0]).toContain('rejected: input');
  });

  it('rejects a tainted hook environment with environment', async () => {
    const h = harness({ env: { ...goodEnv(), DIARY_LOG_GUARD_TAINTED: '1' } });
    expect(await run(h)).toBe(1);
    expect(h.logs[0]).toContain('rejected: environment');
    expect(h.out.join('')).toBe('runner-guard: job rejected\n');
    expect(h.notifications).toHaveLength(1);
  });

  it('does not read env.HOME; the log path comes from the given home directory only', async () => {
    const h = harness({ env: { ...goodEnv(), HOME: '/tmp/x' } });
    expect(await run(h)).toBe(0);
    expect(h.logs.join('')).not.toContain('/tmp/x');
    const source = readFileSync(new URL('../private/runner-guard.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/\bHOME\b/);
  });

  it('keeps exit code 1 when appendLog or notify throw on a rejection', async () => {
    const h = harness({
      env: { ...goodEnv(), GITHUB_EVENT_NAME: 'schedule' },
      appendLog: () => {
        throw new Error('disk full');
      },
      notify: () => Promise.reject(new Error('no notification')),
    });
    expect(await run(h)).toBe(1);
    expect(h.out.join('')).toBe('runner-guard: job rejected\n');
  });

  it('keeps exit code 0 when only the log write fails after acceptance', async () => {
    // ログの書き込みの失敗で、正しいジョブを拒否に変えない(運用の都合で止めない)。
    // 設定やイベントが読めない場合は、この経路に来ず必ず拒否される(上のテスト)
    const h = harness({
      appendLog: () => {
        throw new Error('disk full');
      },
    });
    expect(await run(h)).toBe(0);
    expect(h.out.join('')).toBe('runner-guard: accepted\n');
  });

  it('rejects with error <name> when an unexpected exception happens', async () => {
    const h = harness({
      realpath: () => {
        throw new TypeError('boom with /Users/secret');
      },
    });
    // realpath の失敗は input だが、想定外の例外(env が壊れているなど)は error として拒否する
    const broken = { ...h.deps, env: undefined as unknown as Env };
    expect(await runGuard(broken)).toBe(1);
    expect(h.logs.join('')).not.toContain('/Users/secret');
    expect(h.out.join('')).toBe('runner-guard: job rejected\n');
    expect(h.logs[0]).toMatch(/rejected: error TypeError/);
  });

  it('uses a fixed config path that the environment cannot change', async () => {
    expect(GUARD_CONFIG_PATH).toBe('/usr/local/etc/diary-log-runner/guard.json');
    const h = harness({ env: { ...goodEnv(), DIARY_LOG_GUARD_CONFIG: '/tmp/guard.json', GUARD_CONFIG: '/tmp/guard.json' } });
    await run(h);
    expect(h.readFile).toHaveBeenCalledWith(GUARD_CONFIG_PATH, expect.any(Number));
    expect(h.readFile).not.toHaveBeenCalledWith('/tmp/guard.json', expect.anything());
  });
});

describe('runner-guard.ts as a single file', () => {
  it('imports only node: modules', () => {
    const source = readFileSync(new URL('../private/runner-guard.ts', import.meta.url), 'utf8');
    const specifiers = [...source.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s+['"]([^'"]+)['"]/gms)].map((m) => m[1]);
    expect(specifiers.length).toBeGreaterThan(0);
    for (const specifier of specifiers) expect(specifier).toMatch(/^node:/);
    expect(source).not.toMatch(/\bimport\s*\(/);
    expect(source).not.toMatch(/\brequire\s*\(/);
  });
});

describe('guard.example.json', () => {
  it('is accepted by parseGuardConfig once the placeholders are replaced', () => {
    const text = readFileSync(new URL('../../deploy/private/runner/guard.example.json', import.meta.url), 'utf8')
      .replace('<owner>/<repo>', 'owner/diary-log')
      .replace('<eventPathRoot>', ROOT);
    expect(parseGuardConfig(text)).toBeDefined();
  });
});

// job-started.sh を実際に動かし、ガードの Node に届く環境を確かめる(監査 C1)
describe('job-started.sh (real execution)', () => {
  const template = new URL('../../deploy/private/runner/job-started.sh', import.meta.url);

  function setup() {
    const dir = mkdtempSync(join(tmpdir(), 'job-started-'));
    const probeOut = join(dir, 'env.json');
    const breach = join(dir, 'node-options-ran');
    const probe = join(dir, 'probe.js');
    writeFileSync(
      probe,
      `require('node:fs').writeFileSync(${JSON.stringify(probeOut)}, JSON.stringify(process.env));\n`,
    );
    const preload = join(dir, 'preload.cjs');
    writeFileSync(preload, `require('node:fs').writeFileSync(${JSON.stringify(breach)}, 'ran');\n`);
    const text = readFileSync(template, 'utf8')
      .replace('<Node の絶対パス>', process.execPath)
      .replace('/usr/local/libexec/diary-log-runner/runner-guard.ts', probe);
    const script = join(dir, 'job-started.sh');
    writeFileSync(script, text);
    chmodSync(script, 0o755);
    return { dir, probeOut, breach, preload, script };
  }

  const runHook = (script: string, env: Record<string, string>) =>
    new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
      // runner はフックの .sh を shebang ではなく、この引数の bash で起動する(pipefail を含む。レビュー R1、R2)
      execFile('/bin/bash', ['--noprofile', '--norc', '-e', '-o', 'pipefail', script], { env, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
        resolve({ code: error ? ((error as { code?: number }).code ?? 1) : 0, stdout, stderr });
      });
    });

  const github = {
    GITHUB_REPOSITORY: REPO,
    GITHUB_EVENT_NAME: 'workflow_run',
    GITHUB_REF: 'refs/heads/main',
    GITHUB_WORKFLOW_REF: `${REPO}/.github/workflows/deploy.yml@refs/heads/main`,
    GITHUB_EVENT_PATH: `${ROOT}/event.json`,
    GITHUB_RUN_ID: '123456',
    GITHUB_RUN_ATTEMPT: '1',
  };
  // macOS は env -i の後でも __CF_USER_TEXT_ENCODING を子に加える(OS の仕様。ジョブ側の値ではない)
  const keysOf = (received: Record<string, string>) =>
    Object.keys(received)
      .filter((key) => key !== '__CF_USER_TEXT_ENCODING')
      .sort();
  const allowed = [...Object.keys(github), 'DIARY_LOG_GUARD_TAINTED', 'PATH'].sort();

  it('passes only PATH, the seven GITHUB_* and the taint flag, even when the parent has dangerous values', async () => {
    const s = setup();
    const result = await runHook(s.script, {
      ...github,
      PATH: '/usr/bin:/bin',
      NODE_OPTIONS: `--require ${s.preload}`,
      HOME: '/tmp/x',
      FOO: 'bar',
      GITHUB_TOKEN: 'x',
    });
    const received = JSON.parse(readFileSync(s.probeOut, 'utf8')) as Record<string, string>;
    expect(keysOf(received)).toEqual(allowed);
    expect(received['PATH']).toBe('/usr/bin:/bin');
    expect(received['GITHUB_REPOSITORY']).toBe(REPO);
    expect(received['DIARY_LOG_GUARD_TAINTED']).toBe('1');
    expect(existsSync(s.breach)).toBe(false);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
  });

  it('sets the taint flag to 0 when there is no dangerous variable', async () => {
    const s = setup();
    const result = await runHook(s.script, { ...github, PATH: '/usr/bin:/bin', HOME: '/tmp/x', FOO: 'bar' });
    const received = JSON.parse(readFileSync(s.probeOut, 'utf8')) as Record<string, string>;
    expect(received['DIARY_LOG_GUARD_TAINTED']).toBe('0');
    expect(keysOf(received)).toEqual(allowed);
    expect(result.stderr).toBe('');
  });

  // DYLD_* は、macOS が /bin/sh(保護された実行ファイル)の起動時に取り除くため、ここでは確かめられない
  it.each(['BASH_ENV', 'ENV', 'SHELLOPTS', 'BASHOPTS', 'PS4', 'LD_PRELOAD', 'NODE_PATH'])(
    'sets the taint flag when %s is present',
    async (name) => {
      const s = setup();
      await runHook(s.script, { ...github, PATH: '/usr/bin:/bin', [name]: '/nonexistent' });
      const received = JSON.parse(readFileSync(s.probeOut, 'utf8')) as Record<string, string>;
      expect(received['DIARY_LOG_GUARD_TAINTED']).toBe('1');
      expect(name in received).toBe(false);
    },
  );

  it('sets the taint flag even when a dangerous variable comes with very large variables (pipefail, SIGPIPE)', async () => {
    const s = setup();
    // grep -q が最初の一致で終わると env が SIGPIPE で失敗し、pipefail で TAINTED=0 になっていた(レビュー R1)
    for (let i = 0; i < 3; i++) {
      await runHook(s.script, {
        ...github,
        PATH: '/usr/bin:/bin',
        NODE_OPTIONS: '--max-old-space-size=100',
        // Linux は1つの変数を 128 KiB までしか許さない(E2BIG)ため、100 KB を4つにして env の出力をパイプの上限より大きくする
        ZZ_BIG1: 'x'.repeat(100 * 1000),
        ZZ_BIG2: 'x'.repeat(100 * 1000),
        ZZ_BIG3: 'x'.repeat(100 * 1000),
        ZZ_BIG4: 'x'.repeat(100 * 1000),
      });
      const received = JSON.parse(readFileSync(s.probeOut, 'utf8')) as Record<string, string>;
      expect(received['DIARY_LOG_GUARD_TAINTED']).toBe('1');
    }
  });

  it('prints nothing to the standard error even when the guard cannot be started', async () => {
    const s = setup();
    writeFileSync(s.script, readFileSync(s.script, 'utf8').replace(process.execPath, '/nonexistent/node'));
    const result = await runHook(s.script, { ...github, PATH: '/usr/bin:/bin' });
    expect(result.stderr).toBe('');
    expect(result.code).not.toBe(0);
  });

  it('is valid bash syntax (bash -n) and uses only absolute commands', async () => {
    const text = readFileSync(template, 'utf8');
    const syntax = await new Promise<{ error: boolean; stderr: string }>((resolve) => {
      execFile('/bin/bash', ['-n', fileURLToPath(template)], (error, _stdout, stderr) => {
        resolve({ error: error !== null, stderr });
      });
    });
    expect(syntax).toEqual({ error: false, stderr: '' });
    expect(text.startsWith('#!/bin/sh\n')).toBe(true);
    expect(text).toContain('exec 2>/dev/null');
    expect(text).toContain('/usr/bin/env -i PATH=/usr/bin:/bin');
    const code = text.split('\n').filter((line) => !line.startsWith('#')).join('\n');
    expect(code).not.toMatch(/grep -[A-Za-z]*q/);
  });
});
