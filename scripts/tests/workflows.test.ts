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
