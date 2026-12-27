import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// contracts/deploy-workflow.md の規則 W1〜W9 を、ワークフローのファイルを文字列として読んで確かめる
// (YAML の依存を加えない。deploy.yml は形が決まっている)

const dir = new URL('../../.github/workflows/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), 'utf8');
const names = readdirSync(dir).filter((name) => /\.ya?ml$/.test(name));
const lines = (text: string) => text.split('\n');
const deploy = read('deploy.yml');
const codeLines = (text: string) => lines(text).filter((line) => !/^\s*#/.test(line));

const EXPECTED_RUN = 'exec 2>/dev/null; cd "${DIARY_LOG_DEPLOY_DIR:?}" && exec node scripts/private/auto-deploy.ts job';

describe('deploy.yml', () => {
  it('W1: the only trigger is workflow_run of CI (completed, main)', () => {
    const body = codeLines(deploy).join('\n');
    const on = /^on:\n((?:[ ]{2,}.*\n|\n)+)/m.exec(body);
    expect(on).not.toBeNull();
    const block = on?.[1] ?? '';
    const topKeys = [...block.matchAll(/^ {2}([A-Za-z_]+):/gm)].map((m) => m[1]);
    expect(topKeys).toEqual(['workflow_run']);
    expect(block).toMatch(/^ {4}workflows: \[CI\]$/m);
    expect(block).toMatch(/^ {4}types: \[completed\]$/m);
    expect(block).toMatch(/^ {4}branches: \[main\]$/m);
    for (const trigger of [
      'push',
      'pull_request',
      'pull_request_target',
      'workflow_dispatch',
      'schedule',
      'repository_dispatch',
      'workflow_call',
    ]) {
      expect(block).not.toMatch(new RegExp(`\\b${trigger}\\b`));
    }
  });

  it('W2: permissions: {} at the top level', () => {
    expect(lines(deploy)).toContain('permissions: {}');
  });

  it('W3: has no uses:', () => {
    expect(codeLines(deploy).join('\n')).not.toMatch(/\buses:/);
  });

  it('W4: runs-on is [diary-log-deploy], one job, one run step with the exact command', () => {
    const body = codeLines(deploy).join('\n');
    expect(body.match(/^ {4}runs-on: .*$/gm)).toEqual(['    runs-on: [diary-log-deploy]']);
    const jobs = /^jobs:\n((?: {2,}.*\n?)+)/m.exec(body)?.[1] ?? '';
    expect(jobs.match(/^ {2}[A-Za-z0-9_-]+:\s*$/gm)).toEqual(['  deploy:']);
    expect(body.match(/^\s*(?:- )?run:/gm)).toHaveLength(1);
    expect(body).toContain(`        run: ${EXPECTED_RUN}`);
    expect(body.match(/^\s+- name:/gm)).toHaveLength(1);
  });

  it('W5: the job runs only when CI succeeded for a push', () => {
    const condition = codeLines(deploy).find((line) => /^ {4}if:/.test(line));
    expect(condition).toBe(
      "    if: github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push'",
    );
  });

  it('W6: concurrency does not cancel a running deploy', () => {
    const body = codeLines(deploy).join('\n');
    expect(body).toMatch(/^concurrency:\n {2}group: deploy-production\n {2}cancel-in-progress: false$/m);
  });

  it('W9: the step discards stderr as a whole and has no Mac path', () => {
    const run = codeLines(deploy).find((line) => /^\s+run:/.test(line)) ?? '';
    const command = run.replace(/^\s+run:\s*/, '');
    expect(command.startsWith('exec 2>/dev/null;')).toBe(true);
    expect(command).toContain('"${DIARY_LOG_DEPLOY_DIR:?}"');
    expect(deploy).not.toMatch(/\/Users\//);
    expect(deploy).not.toMatch(/~\//);
  });
});

describe('other workflows', () => {
  it('W7: only deploy.yml mentions self-hosted or diary-log-deploy', () => {
    for (const name of names.filter((n) => n !== 'deploy.yml')) {
      const text = read(name);
      expect(text, name).not.toMatch(/self-hosted/);
      expect(text, name).not.toMatch(/diary-log-deploy/);
    }
    expect(names).toContain('deploy.yml');
  });

  it('W8: ci.yml still runs on a GitHub-hosted runner', () => {
    expect(read('ci.yml')).toMatch(/^ {4}runs-on: ubuntu-latest$/m);
  });
});

// 045 contracts/ci-workflow.md の規則 C1〜C4 と FR-011: ci.yml のジョブの構成を、ファイルを文字列として読んで確かめる
// (YAML の依存を加えない。ci.yml は形が決まっている)
describe('ci.yml', () => {
  const ci = read('ci.yml');
  const ciCode = codeLines(ci).join('\n');

  /** `jobs:` の下の、ジョブ id ごとの本文(インデント 2 のキーから、次のキーの手前まで) */
  function jobs(): Map<string, string> {
    const body = /^jobs:\n((?:(?: {2,}.*)?\n?)+)/m.exec(ciCode)?.[1] ?? '';
    const found = new Map<string, string>();
    let current: string | undefined;
    for (const line of body.split('\n')) {
      const key = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line)?.[1];
      if (key) {
        current = key;
        found.set(key, '');
      } else if (current !== undefined) {
        found.set(current, `${found.get(current) ?? ''}${line}\n`);
      }
    }
    return found;
  }
  const job = (id: string) => jobs().get(id) ?? '';

  it('C1: the workflow is named CI and keeps the same triggers', () => {
    expect(lines(ci)[0]).toBe('name: CI');
    expect(ciCode).toMatch(/^on:\n {2}push:\n {4}branches: \[main\]\n {2}pull_request:\n/m);
    const on = /^on:\n((?: {2,}.*\n)+)/m.exec(ciCode)?.[1] ?? '';
    expect([...on.matchAll(/^ {2}([A-Za-z_]+):/gm)].map((m) => m[1])).toEqual(['push', 'pull_request']);
  });

  it('C1: permissions is contents: read only, at the top level, with no per-job permissions', () => {
    const block = /^permissions:\n((?: {2,}.*\n)+)/m.exec(ciCode)?.[1];
    expect(block?.trimEnd().split('\n')).toEqual(['  contents: read']);
    expect(ciCode.match(/^\s*permissions:/gm)).toHaveLength(1);
  });

  it('C2: has exactly the jobs checks, e2e and verify', () => {
    expect([...jobs().keys()].sort()).toEqual(['checks', 'e2e', 'verify']);
  });

  it('C2: e2e runs every shard on its own runner, does not stop the others, and the shard count matches the --shard denominator', () => {
    const e2e = job('e2e');
    expect(e2e).toMatch(/^ {6}fail-fast: false$/m);
    const shards = /^ {8}shard: \[([0-9, ]+)\]$/m.exec(e2e)?.[1];
    expect(shards).toBeDefined();
    const list = (shards ?? '').split(',').map((n) => Number(n.trim()));
    expect(list).toEqual(Array.from({ length: list.length }, (_, i) => i + 1));
    // 分母は e2e の env に 1 回だけ書き、matrix の数と同じにする
    const total = /^ {6}E2E_SHARD_TOTAL: "?(\d+)"?$/m.exec(e2e)?.[1];
    expect(Number(total)).toBe(list.length);
    expect(e2e).toContain('--shard=${{ matrix.shard }}/${{ env.E2E_SHARD_TOTAL }}');
    expect(e2e).toContain('--reporter=list,json');
    expect(e2e).toMatch(/runs-on: ubuntu-latest/);
    expect(e2e).not.toContain('npm run verify');
  });

  it('C2: e2e writes the counts with the report script even when tests fail', () => {
    const e2e = job('e2e');
    const step = /- name: [^\n]*\n(?: {8}.*\n)*? {8}if: always\(\)\n(?: {8}.*\n)*? {8}run: node scripts\/e2e-report\.ts [^\n]+\n/.exec(e2e);
    expect(step).not.toBeNull();
  });

  it('C2: checks runs npm run verify but not the e2e tests', () => {
    const checks = job('checks');
    expect(checks).toContain('npm run verify');
    expect(checks).not.toContain('test:e2e');
    expect(checks).toMatch(/runs-on: ubuntu-latest/);
  });

  it('C3: verify needs checks and e2e, always runs, and fails unless both succeeded', () => {
    const verify = job('verify');
    expect(verify).toMatch(/^ {4}needs: \[checks, e2e\]$/m);
    expect(verify).toMatch(/^ {4}if: always\(\)$/m);
    expect(verify).toContain('${{ needs.checks.result }}');
    expect(verify).toContain('${{ needs.e2e.result }}');
    expect(verify).toMatch(/!= "?success"?/);
    expect(verify).toContain('exit 1');
    expect(verify).not.toContain('actions/checkout');
  });

  it('C3: the required check keeps the name verify (the job id, with no different name)', () => {
    const verify = job('verify');
    const name = /^ {4}name: (.*)$/m.exec(verify)?.[1];
    expect(name === undefined || name.replaceAll(/["']/g, '') === 'verify').toBe(true);
    // 他のジョブの name が verify と衝突しない
    for (const id of ['checks', 'e2e']) expect(/^ {4}name: ["']?verify["']?$/m.test(job(id))).toBe(false);
  });

  it('C4: does not upload artifacts (traces and reports stay in the runner)', () => {
    expect(ciCode).not.toMatch(/upload-artifact/);
  });

  it('FR-011: every job that runs the app generates its keys with openssl rand and has no literal secrets', () => {
    for (const id of ['checks', 'e2e']) {
      const text = job(id);
      expect(text.match(/openssl rand -base64 32/g)?.length, id).toBeGreaterThanOrEqual(2);
      expect(text, id).toContain('DATA_ENCRYPTION_KEYS=1:$(openssl rand');
      expect(text, id).toContain('HMAC_SECRET=$(openssl rand');
    }
    expect(ciCode).not.toMatch(/\$\{\{\s*secrets\./);
    expect(ciCode).not.toMatch(/(DATA_ENCRYPTION_KEYS|HMAC_SECRET): ["']?[A-Za-z0-9+/=]{16,}/);
  });

  it('FR-011: the shared environment is written once at the top level, not in each job', () => {
    expect(ciCode).toMatch(/^env:\n(?: {2}.*\n)*? {2}DATABASE_URL: /m);
    expect(ciCode.match(/^\s+APP_ORIGIN:/gm)).toHaveLength(1);
  });
});
