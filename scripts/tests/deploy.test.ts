import { describe, expect, it, vi } from 'vitest';
import { deploy, type DeployDeps } from '../private/deploy.ts';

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
