import { randomBytes } from 'node:crypto';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/platform/config.ts';

const secret = randomBytes(32).toString('base64');
const validEnv = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  APP_ORIGIN: 'https://localhost:5173',
  RP_ID: 'localhost',
  RP_NAME: 'diary-log',
  DATA_ENCRYPTION_KEYS: `1:${secret},2:${randomBytes(32).toString('base64')}`,
  ACTIVE_KEY_VERSION: '2',
  HMAC_SECRET: randomBytes(32).toString('base64'),
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'diary-log <no-reply@localhost>',
  PORT: '3000',
};

describe('loadConfig', () => {
  it('parses a valid environment', () => {
    const config = loadConfig(validEnv);
    expect(config.port).toBe(3000);
    expect(config.activeKeyVersion).toBe(2);
    expect([...config.encryptionKeys.keys()]).toEqual([1, 2]);
    expect(config.encryptionKeys.get(1)?.length).toBe(32);
  });

  it.each(Object.keys(validEnv))('fails when %s is missing', (name) => {
    const env = Object.fromEntries(Object.entries(validEnv).filter(([key]) => key !== name));
    expect(() => loadConfig(env)).toThrow(name);
  });

  it('fails when an encryption key is not 32 bytes', () => {
    expect(() => loadConfig({ ...validEnv, DATA_ENCRYPTION_KEYS: '1:c2hvcnQ=' })).toThrow(
      'DATA_ENCRYPTION_KEYS',
    );
  });

  it('fails when DATA_ENCRYPTION_KEYS is malformed', () => {
    expect(() => loadConfig({ ...validEnv, DATA_ENCRYPTION_KEYS: secret })).toThrow(
      'DATA_ENCRYPTION_KEYS',
    );
  });

  it('fails when the active key version has no key', () => {
    expect(() => loadConfig({ ...validEnv, ACTIVE_KEY_VERSION: '3' })).toThrow('ACTIVE_KEY_VERSION');
  });

  it('never includes secret values in error messages', () => {
    try {
      loadConfig({ ...validEnv, ACTIVE_KEY_VERSION: '3' });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });
});

describe('loadConfig whisper settings (051)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'whisper-config-'));
  const cli = join(dir, 'whisper-cli');
  const model = join(dir, 'model.bin');
  writeFileSync(cli, '#!/bin/sh\n');
  chmodSync(cli, 0o755);
  writeFileSync(model, 'x');
  const notExecutable = join(dir, 'not-executable');
  writeFileSync(notExecutable, 'x');
  chmodSync(notExecutable, 0o644);

  it('sets whisper to null when both variables are absent', () => {
    expect(loadConfig(validEnv).whisper).toBeNull();
  });

  it('reads both variables when both are valid', () => {
    const config = loadConfig({ ...validEnv, WHISPER_CLI_PATH: cli, WHISPER_MODEL_PATH: model });
    expect(config.whisper).toEqual({ cliPath: cli, modelPath: model });
  });

  it('fails when only WHISPER_CLI_PATH is set', () => {
    expect(() => loadConfig({ ...validEnv, WHISPER_CLI_PATH: cli })).toThrow('WHISPER');
  });

  it('fails when only WHISPER_MODEL_PATH is set', () => {
    expect(() => loadConfig({ ...validEnv, WHISPER_MODEL_PATH: model })).toThrow('WHISPER');
  });

  it('fails when a path is relative', () => {
    expect(() =>
      loadConfig({ ...validEnv, WHISPER_CLI_PATH: 'whisper-cli', WHISPER_MODEL_PATH: model }),
    ).toThrow('WHISPER_CLI_PATH');
    expect(() =>
      loadConfig({ ...validEnv, WHISPER_CLI_PATH: cli, WHISPER_MODEL_PATH: 'model.bin' }),
    ).toThrow('WHISPER_MODEL_PATH');
  });

  it('fails when a file is missing', () => {
    expect(() =>
      loadConfig({ ...validEnv, WHISPER_CLI_PATH: join(dir, 'none'), WHISPER_MODEL_PATH: model }),
    ).toThrow('WHISPER_CLI_PATH');
    expect(() =>
      loadConfig({ ...validEnv, WHISPER_CLI_PATH: cli, WHISPER_MODEL_PATH: join(dir, 'none') }),
    ).toThrow('WHISPER_MODEL_PATH');
  });

  it('fails when the command is not executable', () => {
    expect(() =>
      loadConfig({ ...validEnv, WHISPER_CLI_PATH: notExecutable, WHISPER_MODEL_PATH: model }),
    ).toThrow('WHISPER_CLI_PATH');
  });
});
