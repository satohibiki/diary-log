import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { clean, restore, writeIdentityFile, type RestoreDeps } from '../private/restore.ts';

const ENV_FILE = '/x/production.env';
const NAME = 'diary-2026-11-29T120000+0900.dump.age';
const COMPOSE = ['compose', '-p', 'diary-restore', '--env-file', ENV_FILE, '-f', 'deploy/private/compose.yaml'];

function fakeDeps(overrides: Partial<RestoreDeps> = {}) {
  const calls: string[] = [];
  const removed = vi.fn(() => Promise.resolve());
  const deps: RestoreDeps = {
    envFile: ENV_FILE,
    readIdentity: () => Promise.resolve('AGE-SECRET-KEY-1TEST'),
    writeIdentity: (identity) => {
      calls.push(`write ${identity}`);
      return Promise.resolve({ path: '/tmp/x/identity', remove: removed });
    },
    docker: (args) => {
      calls.push(`docker ${args.slice(COMPOSE.length).join(' ')}`);
      return Promise.resolve(0);
    },
    restorePipeline: (name, identityPath) => {
      calls.push(`pipeline ${name} ${identityPath}`);
      return Promise.resolve(undefined);
    },
    error: vi.fn(),
    ...overrides,
  };
  return { deps, calls, removed };
}

describe('restore', () => {
  it('starts a separate database, restores the backup into it, then checks every row can be decrypted', async () => {
    const { deps, calls, removed } = fakeDeps();
    await expect(restore(deps, NAME)).resolves.toBe(0);
    expect(calls).toEqual([
      'write AGE-SECRET-KEY-1TEST',
      'docker up -d --wait db',
      `pipeline ${NAME} /tmp/x/identity`,
      'docker run --rm --no-deps app node apps/server/src/platform/db/verify-restore.ts',
    ]);
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it('never touches the diary-prod project', async () => {
    const docker = vi.fn<(args: string[]) => Promise<number>>(() => Promise.resolve(0));
    const { deps } = fakeDeps({ docker });
    await restore(deps, NAME);
    await clean(deps);
    for (const [args] of docker.mock.calls) {
      expect(args.slice(0, COMPOSE.length)).toEqual(COMPOSE);
      expect(args).not.toContain('diary-prod');
    }
  });

  it('rejects a name that is not a backup name, before doing anything', async () => {
    const { deps, calls } = fakeDeps();
    await expect(restore(deps, '../../etc/passwd')).resolves.toBe(1);
    expect(calls).toEqual([]);
    expect(deps.error).toHaveBeenCalledWith('バックアップの名前ではありません: ../../etc/passwd');
  });

  it('stops at the failing stage and still removes the identity file', async () => {
    const { deps, calls, removed } = fakeDeps({ restorePipeline: () => Promise.resolve('decrypt' as const) });
    await expect(restore(deps, NAME)).resolves.toBe(1);
    expect(calls.some((c) => c.includes('verify-restore'))).toBe(false);
    expect(deps.error).toHaveBeenCalledWith('restore failed: decrypt');
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it('reports a failed decryption check as a failure', async () => {
    const { deps } = fakeDeps({ docker: (args) => Promise.resolve(args.includes('run') ? 1 : 0) });
    await expect(restore(deps, NAME)).resolves.toBe(1);
    expect(deps.error).toHaveBeenCalledWith('restore failed: verify');
  });

  it('removes the identity file even when an unexpected error is thrown', async () => {
    const { deps, removed } = fakeDeps({ docker: () => Promise.reject(new Error('boom')) });
    await expect(restore(deps, NAME)).rejects.toThrow('boom');
    expect(removed).toHaveBeenCalledTimes(1);
  });
});

describe('clean', () => {
  it('removes the containers and the volume of diary-restore', async () => {
    const docker = vi.fn<(args: string[]) => Promise<number>>(() => Promise.resolve(0));
    const { deps } = fakeDeps({ docker });
    await expect(clean(deps)).resolves.toBe(0);
    expect(docker).toHaveBeenCalledWith([...COMPOSE, 'down', '-v'], { DIARY_ENV_FILE: ENV_FILE });
  });
});

describe('writeIdentityFile', () => {
  it('writes the key to a file only the owner can read, and removes it', async () => {
    const file = await writeIdentityFile('AGE-SECRET-KEY-1TEST');
    expect(readFileSync(file.path, 'utf8')).toBe('AGE-SECRET-KEY-1TEST\n');
    expect(statSync(file.path).mode & 0o777).toBe(0o600);
    await file.remove();
    expect(existsSync(file.path)).toBe(false);
  });
});
