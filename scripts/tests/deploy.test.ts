import { describe, expect, it, vi } from 'vitest';
import { deploy, deployedLine, failedLine, parseDeployOutput, type DeployDeps } from '../private/deploy.ts';

const BACKUP = 'diary-2026-11-29T120000+0900.dump.age';

function fakeDeps(overrides: Partial<DeployDeps> = {}) {
  const calls: string[] = [];
  const step = (name: string) => () => {
    calls.push(name);
    return Promise.resolve(true);
  };
  const deps: DeployDeps = {
    isClean: step('clean'),
    build: step('build'),
    startDb: step('db'),
    backup: (options) => {
      calls.push(`backup force=${String(options.force)}`);
      return Promise.resolve(BACKUP);
    },
    migrate: step('migrate'),
    restartApp: step('restart'),
    log: vi.fn(),
    ...overrides,
  };
  return { deps, calls };
}

describe('deploy', () => {
  it('builds, backs up, migrates and only then restarts the app', async () => {
    const { deps, calls } = fakeDeps();
    await expect(deploy(deps)).resolves.toBe(0);
    expect(calls).toEqual(['clean', 'build', 'db', 'backup force=true', 'migrate', 'restart']);
    expect(deps.log).toHaveBeenCalledWith(`deployed. backup before the update: ${BACKUP}`);
  });

  it.each([
    ['clean', 'isClean'],
    ['build', 'build'],
    ['db', 'startDb'],
    ['migrate', 'migrate'],
    ['restart', 'restartApp'],
  ] as const)('stops at the %s stage when it fails', async (stage, key) => {
    const { deps, calls } = fakeDeps({ [key]: () => Promise.resolve(false) });
    await expect(deploy(deps)).resolves.toBe(1);
    expect(deps.log).toHaveBeenCalledWith(`deploy failed: ${stage}`);
    expect(calls).not.toContain(stage);
    const order = ['clean', 'build', 'db', 'backup force=true', 'migrate', 'restart'];
    expect(calls).toEqual(order.slice(0, order.findIndex((c) => c.startsWith(stage))));
  });

  it('keeps the old app running when the migration fails', async () => {
    const restartApp = vi.fn(() => Promise.resolve(true));
    const { deps } = fakeDeps({ migrate: () => Promise.resolve(false), restartApp });
    await expect(deploy(deps)).resolves.toBe(1);
    expect(restartApp).not.toHaveBeenCalled();
  });

  it('does not migrate without a backup taken just before the update', async () => {
    const migrate = vi.fn(() => Promise.resolve(true));
    const { deps } = fakeDeps({ backup: () => Promise.reject(new Error('upload')), migrate });
    await expect(deploy(deps)).resolves.toBe(1);
    expect(deps.log).toHaveBeenCalledWith('deploy failed: backup');
    expect(migrate).not.toHaveBeenCalled();
  });
});

describe('deploy output lines', () => {
  it('defines the success and failure lines in one place', () => {
    expect(deployedLine(BACKUP)).toBe(`deployed. backup before the update: ${BACKUP}`);
    expect(failedLine('migrate')).toBe('deploy failed: migrate');
  });

  it('logs exactly the lines that the parser understands', async () => {
    const ok = fakeDeps();
    await deploy(ok.deps);
    expect(ok.deps.log).toHaveBeenCalledWith(deployedLine(BACKUP));
    const ng = fakeDeps({ build: () => Promise.resolve(false) });
    await deploy(ng.deps);
    expect(ng.deps.log).toHaveBeenCalledWith(failedLine('build'));
  });
});

describe('parseDeployOutput', () => {
  it('finds the success line among other output', () => {
    const stdout = `#1 building\n  ${deployedLine(BACKUP)}  \ncontainer started\n`;
    expect(parseDeployOutput(stdout)).toEqual({ kind: 'deployed', backup: BACKUP });
  });

  it.each(['clean', 'build', 'db', 'backup', 'migrate', 'restart'] as const)('finds the %s failure', (stage) => {
    expect(parseDeployOutput(`docker output\n${failedLine(stage)}\n`)).toEqual({ kind: 'failed', stage });
  });

  it('treats an unknown stage as unknown', () => {
    expect(parseDeployOutput('deploy failed: something-else\n')).toEqual({ kind: 'unknown' });
  });

  it('returns unknown when neither line is present', () => {
    expect(parseDeployOutput('')).toEqual({ kind: 'unknown' });
    expect(parseDeployOutput('step 1\nstep 2\n')).toEqual({ kind: 'unknown' });
  });

  it('ignores lines that only contain the format in the middle', () => {
    expect(parseDeployOutput(`echo ${failedLine('build')} done\n`)).toEqual({ kind: 'unknown' });
  });
});
