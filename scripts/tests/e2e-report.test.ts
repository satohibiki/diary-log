import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// 045 contracts/e2e-runner.md R4: scripts/e2e-report.ts は Playwright の JSON レポートから、
// プロジェクトごとの件数を出し、排他を指定したテストの区間の重なりを確かめる

const script = new URL('../e2e-report.ts', import.meta.url).pathname;

type Annotation = { type: string; description?: string };
type TestStatus = 'expected' | 'unexpected' | 'flaky' | 'skipped';
type TestEntry = {
  projectName: string;
  status: TestStatus;
  annotations: Annotation[];
  results: { status: string; annotations?: Annotation[] }[];
};
type Spec = { title: string; file: string; tests: TestEntry[] };

const T0 = Date.parse('2026-12-25T12:00:00.000Z');
const iso = (offsetMs: number) => new Date(T0 + offsetMs).toISOString();
const held = (from: number, to: number): Annotation => ({ type: 'lock-held', description: `${iso(from)}/${iso(to)}` });

function entry(project: string, status: TestStatus, annotations: Annotation[]): TestEntry {
  return { projectName: project, status, annotations, results: [{ status: status === 'skipped' ? 'skipped' : 'passed' }] };
}

/** ファイルごとのスイートに、テスト 1 件ずつの spec を入れた JSON レポート(入れ子のスイートも 1 つ含める) */
function report(specs: Spec[]): unknown {
  const [first, ...rest] = specs;
  return {
    config: {},
    suites: [
      { title: 'a.spec.ts', file: 'a.spec.ts', specs: first ? [first] : [], suites: [{ title: 'nested', file: 'a.spec.ts', specs: rest }] },
    ],
    stats: {},
  };
}

const spec = (title: string, ...tests: TestEntry[]): Spec => ({ title, file: 'a.spec.ts', tests });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'e2e-report-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(content: unknown, env: Record<string, string> = {}) {
  const file = join(dir, 'report.json');
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  const result = spawnSync(process.execPath, [script, file], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', ...env },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe('e2e-report: counts', () => {
  it('prints per-project counts and a total, and appends only a counts table to GITHUB_STEP_SUMMARY', () => {
    const summary = join(dir, 'summary.md');
    const result = run(
      report([
        spec('one', entry('chromium', 'expected', [held(0, 10)]), entry('firefox', 'skipped', [])),
        spec('two', entry('chromium', 'expected', [held(10, 20)]), entry('firefox', 'expected', [held(10, 20)])),
        spec('three', entry('webkit', 'flaky', [held(30, 40)]), entry('mobile-360', 'expected', [held(30, 40)])),
      ]),
      { GITHUB_STEP_SUMMARY: summary },
    );
    expect(result.status).toBe(0);
    const lines = result.stdout.trim().split('\n');
    expect(lines).toContain('chromium\texpected=2\tunexpected=0\tflaky=0\tskipped=0');
    expect(lines).toContain('firefox\texpected=1\tunexpected=0\tflaky=0\tskipped=1');
    expect(lines).toContain('webkit\texpected=0\tunexpected=0\tflaky=1\tskipped=0');
    expect(lines).toContain('mobile-360\texpected=1\tunexpected=0\tflaky=0\tskipped=0');
    expect(lines.at(-1)).toBe('total\texpected=4\tunexpected=0\tflaky=1\tskipped=1');
    const table = readFileSync(summary, 'utf8');
    expect(table).toContain('| chromium | 2 | 0 | 0 | 0 |');
    expect(table).toContain('| total | 4 | 0 | 1 | 1 |');
    expect(table).not.toMatch(/one|two|three/);
  });

  it('does not require GITHUB_STEP_SUMMARY', () => {
    expect(run(report([spec('one', entry('chromium', 'expected', [held(0, 10)]))])).status).toBe(0);
  });

  it('counts a failed test as unexpected and still reports it (the runner itself fails the job)', () => {
    const result = run(report([spec('one', entry('chromium', 'unexpected', [held(0, 10)]))]));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('chromium\texpected=0\tunexpected=1\tflaky=0\tskipped=0');
  });
});

describe('e2e-report: exclusive intervals', () => {
  const performance: Annotation = { type: 'exclusive', description: 'performance' };
  const ip: Annotation = { type: 'exclusive', description: 'ip-rate-limit' };

  it('fails when a performance test overlaps another test, and names the tests', () => {
    const result = run(
      report([
        spec('perf measure', entry('chromium', 'expected', [held(100, 200), performance])),
        spec('other test', entry('chromium', 'expected', [held(150, 250)])),
      ]),
    );
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain('perf measure');
    expect(result.stdout + result.stderr).toContain('other test');
  });

  it('fails when a performance test is contained in the interval of another test', () => {
    const result = run(
      report([
        spec('perf measure', entry('chromium', 'expected', [held(100, 200), performance])),
        spec('long test', entry('firefox', 'expected', [held(0, 1000)])),
      ]),
    );
    expect(result.status).toBe(1);
  });

  it('fails when two ip-rate-limit tests overlap', () => {
    const result = run(
      report([
        spec('auth a', entry('chromium', 'expected', [held(0, 100), ip])),
        spec('auth b', entry('firefox', 'expected', [held(50, 150), ip])),
      ]),
    );
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain('auth a');
    expect(result.stdout + result.stderr).toContain('auth b');
  });

  it('passes when an ip-rate-limit test overlaps a normal test', () => {
    const result = run(
      report([
        spec('auth a', entry('chromium', 'expected', [held(0, 100), ip])),
        spec('normal', entry('firefox', 'expected', [held(50, 150)])),
      ]),
    );
    expect(result.status).toBe(0);
  });

  it('passes when intervals touch (the end of one equals the start of the next) or do not overlap', () => {
    const result = run(
      report([
        spec('before', entry('chromium', 'expected', [held(0, 100)])),
        spec('perf measure', entry('chromium', 'expected', [held(100, 200), performance])),
        spec('after', entry('chromium', 'expected', [held(200, 300)])),
        spec('auth a', entry('chromium', 'expected', [held(300, 400), ip])),
        spec('auth b', entry('chromium', 'expected', [held(400, 500), ip])),
      ]),
    );
    expect(result.status).toBe(0);
  });

  it('does not compare skipped tests, which never took the lock', () => {
    const result = run(
      report([
        spec('perf measure', entry('chromium', 'expected', [held(100, 200), performance])),
        spec('skipped', entry('firefox', 'skipped', [])),
      ]),
    );
    expect(result.status).toBe(0);
  });
});

describe('e2e-report: tests that did not take the lock', () => {
  it('fails when a test that ran has no lock-held annotation', () => {
    const result = run(
      report([spec('with lock', entry('chromium', 'expected', [held(0, 10)])), spec('no lock', entry('chromium', 'expected', []))]),
    );
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain('no lock');
    expect(result.stdout + result.stderr).toContain('lock-held');
  });

  it('fails when the lock-held annotation is malformed', () => {
    const result = run(report([spec('bad', entry('chromium', 'expected', [{ type: 'lock-held', description: 'not-a-date' }]))]));
    expect(result.status).toBe(1);
  });
});

describe('e2e-report: broken input', () => {
  it('fails with a reason for broken JSON, without echoing the content', () => {
    const result = run('{ "secret-cookie": ');
    expect(result.status).toBe(1);
    expect(result.stderr + result.stdout).not.toContain('secret-cookie');
    expect((result.stderr + result.stdout).length).toBeGreaterThan(0);
  });

  it('fails with a reason for a JSON of an unexpected shape', () => {
    const result = run({ suites: 'oops' });
    expect(result.status).toBe(1);
    expect(result.stderr + result.stdout).not.toBe('');
  });

  it('fails when the report file does not exist', () => {
    const result = spawnSync(process.execPath, [script, join(dir, 'missing.json')], { encoding: 'utf8' });
    expect(result.status).toBe(1);
  });

  it('fails when no path is given', () => {
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(result.status).toBe(1);
  });

  it('never prints error messages, stdout or attachments from the report', () => {
    const noisy = report([spec('noisy', entry('chromium', 'unexpected', [held(0, 10)]))]) as { suites: { specs: { tests: { results: unknown[] }[] }[] }[] };
    const first = noisy.suites[0]?.specs[0]?.tests[0];
    if (first) {
      first.results = [
        {
          status: 'failed',
          error: { message: 'Cookie: __Host-session=SECRET-TOKEN' },
          stdout: [{ text: 'SECRET-STDOUT' }],
          attachments: [{ name: 'trace', path: '/SECRET/trace.zip' }],
        },
      ];
    }
    const summary = join(dir, 'summary.md');
    const result = run(noisy, { GITHUB_STEP_SUMMARY: summary });
    const all = result.stdout + result.stderr + readFileSync(summary, 'utf8');
    expect(all).not.toContain('SECRET');
  });
});
