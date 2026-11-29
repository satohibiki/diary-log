import { describe, expect, it } from 'vitest';
import { EnvFileError, checkEnvFile, composeArgs, envFilePath, readEnvFile } from '../private/env.ts';

const enoent = () => {
  throw Object.assign(new Error('missing'), { code: 'ENOENT' });
};

describe('envFilePath', () => {
  it('uses ~/.config/diary-log/production.env by default', () => {
    expect(envFilePath({}, '/Users/someone')).toBe('/Users/someone/.config/diary-log/production.env');
  });

  it('lets DIARY_ENV_FILE override the location', () => {
    expect(envFilePath({ DIARY_ENV_FILE: '/tmp/test.env' }, '/Users/someone')).toBe('/tmp/test.env');
  });
});

describe('checkEnvFile', () => {
  it('accepts a file readable only by its owner', () => {
    expect(() => {
      checkEnvFile('/x/production.env', () => ({ mode: 0o100600 }));
    }).not.toThrow();
  });

  it('rejects a missing file', () => {
    expect(() => {
      checkEnvFile('/x/production.env', enoent);
    }).toThrow(new EnvFileError('本番の設定のファイルがありません: /x/production.env'));
  });

  it.each([0o100644, 0o100640, 0o100700, 0o100400])('rejects permissions %o', (mode) => {
    expect(() => {
      checkEnvFile('/x/production.env', () => ({ mode }));
    }).toThrow(new EnvFileError('本番の設定のファイルの権限を 600 にしてください: /x/production.env'));
  });

  it('propagates other errors instead of hiding them', () => {
    const denied = () => {
      throw Object.assign(new Error('denied'), { code: 'EACCES' });
    };
    expect(() => {
      checkEnvFile('/x/production.env', denied);
    }).toThrow('denied');
  });
});

describe('readEnvFile', () => {
  it('parses KEY=value lines and ignores comments', () => {
    const values = readEnvFile('/x/production.env', () => '# comment\nBACKUP_REMOTE=r2:bucket\nPORT=3000\n');
    expect(values.BACKUP_REMOTE).toBe('r2:bucket');
    expect(values.PORT).toBe('3000');
  });
});

describe('composeArgs', () => {
  it('pins the project name, the env file and the private compose file', () => {
    expect(composeArgs('diary-prod', '/x/production.env')).toEqual([
      'compose',
      '-p',
      'diary-prod',
      '--env-file',
      '/x/production.env',
      '-f',
      'deploy/private/compose.yaml',
    ]);
  });

  it('keeps the restore project separate', () => {
    expect(composeArgs('diary-restore', '/x/production.env')[2]).toBe('diary-restore');
  });
});
