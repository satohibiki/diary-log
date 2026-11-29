import { describe, expect, it, vi } from 'vitest';
import { up } from '../private/up.ts';

const ENV_FILE = '/x/production.env';

describe('up', () => {
  it('starts db and app of the diary-prod project with the env file passed to compose', async () => {
    const docker = vi.fn(() => Promise.resolve(0));
    const code = await up({ envFile: ENV_FILE, stat: () => ({ mode: 0o100600 }), docker, error: vi.fn() });
    expect(code).toBe(0);
    expect(docker).toHaveBeenCalledTimes(1);
    expect(docker).toHaveBeenCalledWith(
      ['compose', '-p', 'diary-prod', '--env-file', ENV_FILE, '-f', 'deploy/private/compose.yaml', 'up', '-d', 'db', 'app'],
      { DIARY_ENV_FILE: ENV_FILE },
    );
  });

  it('returns the exit code of docker when it fails', async () => {
    const code = await up({ envFile: ENV_FILE, stat: () => ({ mode: 0o100600 }), docker: () => Promise.resolve(17), error: vi.fn() });
    expect(code).toBe(1);
  });

  it('does not call docker when the env file is unsafe, and says why', async () => {
    const docker = vi.fn(() => Promise.resolve(0));
    const error = vi.fn();
    const code = await up({ envFile: ENV_FILE, stat: () => ({ mode: 0o100644 }), docker, error });
    expect(code).toBe(1);
    expect(docker).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(`本番の設定のファイルの権限を 600 にしてください: ${ENV_FILE}`);
  });
});
