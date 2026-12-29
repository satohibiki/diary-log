import { spawn as realSpawn, type SpawnOptions } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { createFakeWhisper } from '../helpers/fake-whisper.ts';
import { TranscriptionError, createWhisperTranscriber } from '../../src/voice/transcriber.ts';

type SpawnCall = { command: string; args: readonly string[]; options: SpawnOptions };

function setup(behavior = {}, overrides: { timeoutMs?: number; maxOutputBytes?: number } = {}) {
  const fake = createFakeWhisper(behavior);
  const calls: SpawnCall[] = [];
  const transcriber = createWhisperTranscriber({
    cliPath: fake.cliPath,
    modelPath: fake.modelPath,
    threads: 3,
    timeoutMs: overrides.timeoutMs ?? 10_000,
    maxOutputBytes: overrides.maxOutputBytes ?? 64 * 1024,
    spawn: ((command: string, args: readonly string[], options: SpawnOptions) => {
      calls.push({ command, args, options });
      return realSpawn(command, args, options);
    }) as typeof realSpawn,
  });
  return { fake, calls, transcriber };
}

const wav = () => Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));

async function failure(promise: Promise<unknown>): Promise<TranscriptionError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(TranscriptionError);
    return error as TranscriptionError;
  }
  throw new Error('expected a TranscriptionError');
}

describe('createWhisperTranscriber (051)', () => {
  it('V2-S2: starts the command with fixed arguments, an empty environment and no shell', async () => {
    const { fake, calls, transcriber } = setup({ output: ' こんにちは\n' });
    await transcriber.transcribe(wav());
    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBe(fake.cliPath);
    expect(calls[0]?.args).toEqual(['-m', fake.modelPath, '-l', 'ja', '-nt', '-np', '-t', '3', '-f', '-', '-otxt', '-of', '-']);
    expect(calls[0]?.options.env).toEqual({});
    expect(calls[0]?.options.shell).toBe(false);
    expect(calls[0]?.options.stdio).toEqual(['pipe', 'pipe', 'ignore']);
  });

  it('V2-S2: does not hand environment variables such as encryption keys to the child', async () => {
    const { fake, transcriber } = setup({ output: 'x' });
    await transcriber.transcribe(wav());
    const keys = fake.records()[0]?.envKeys ?? [];
    for (const name of ['DATA_ENCRYPTION_KEYS', 'HMAC_SECRET', 'DATABASE_URL', 'ACTIVE_KEY_VERSION', 'PATH']) {
      expect(keys).not.toContain(name);
    }
  });

  it('passes the given bytes to standard input unchanged', async () => {
    const { fake, transcriber } = setup({ output: 'x' });
    const input = wav();
    await transcriber.transcribe(input);
    expect(Buffer.from(fake.records()[0]?.stdinBase64 ?? '', 'base64').equals(input)).toBe(true);
  });

  it('V2-S4: removes line breaks and surrounding whitespace', async () => {
    const { transcriber } = setup({ output: '  今日は\r\n晴れでした\n\n  ' });
    expect(await transcriber.transcribe(wav())).toBe('今日は晴れでした');
  });

  it('turns [BLANK_AUDIO] alone into an empty string', async () => {
    const { transcriber } = setup({ output: ' [BLANK_AUDIO]\n' });
    expect(await transcriber.transcribe(wav())).toBe('');
  });

  it('removes [BLANK_AUDIO] markers between segments, so they never reach the text (review)', async () => {
    const { transcriber } = setup({ output: ' [BLANK_AUDIO]\n 今日は\n [BLANK_AUDIO]\n' });
    expect(await transcriber.transcribe(wav())).toBe('今日は');
    const again = setup({ output: '[BLANK_AUDIO]\n[BLANK_AUDIO]\n' });
    expect(await again.transcriber.transcribe(wav())).toBe('');
  });

  it('fails with exit-code when the exit code is not 0', async () => {
    const { transcriber } = setup({ exitCode: 3, output: 'ignored' });
    expect((await failure(transcriber.transcribe(wav()))).code).toBe('exit-code');
  });

  it('fails with timeout and stops the child when it does not finish in time', async () => {
    const { fake, transcriber } = setup({ delayMs: 5000 }, { timeoutMs: 300 });
    const started = Date.now();
    expect((await failure(transcriber.transcribe(wav()))).code).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(3000);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(fake.records()).toHaveLength(0); // 書き終える前に止められた
  });

  it('fails with output-too-large when standard output exceeds the limit', async () => {
    const { transcriber } = setup({ outputBytes: 5000 }, { maxOutputBytes: 1000 });
    expect((await failure(transcriber.transcribe(wav()))).code).toBe('output-too-large');
  });

  it('fails with spawn-failed when the command cannot be started', async () => {
    const transcriber = createWhisperTranscriber({
      cliPath: '/nonexistent/whisper-cli',
      modelPath: '/nonexistent/model.bin',
      threads: 1,
      timeoutMs: 1000,
      maxOutputBytes: 1000,
      spawn: realSpawn,
    });
    expect((await failure(transcriber.transcribe(wav()))).code).toBe('spawn-failed');
  });

  it('V2-S3: runs one child at a time', async () => {
    const { fake, transcriber } = setup({ output: 'x', delayMs: 300 });
    await Promise.all([transcriber.transcribe(wav()), transcriber.transcribe(wav()), transcriber.transcribe(wav())]);
    const records = fake.records().sort((a, b) => a.startedAt - b.startedAt);
    expect(records).toHaveLength(3);
    for (let i = 1; i < records.length; i++) {
      expect(records[i]?.startedAt).toBeGreaterThanOrEqual(records[i - 1]?.endedAt ?? Infinity);
    }
  });

  it('keeps working after a failure', async () => {
    const { fake, transcriber } = setup({ exitCode: 1 });
    await failure(transcriber.transcribe(wav()));
    fake.setBehavior({ output: 'ok' });
    expect(await transcriber.transcribe(wav())).toBe('ok');
  });

  it('never includes standard error content in the result or the error', async () => {
    const { fake, transcriber } = setup({ exitCode: 1, stderr: 'SECRET-TRANSCRIPT-TEXT' });
    const error = await failure(transcriber.transcribe(wav()));
    expect(JSON.stringify({ message: error.message, code: error.code, stack: error.stack })).not.toContain(
      'SECRET-TRANSCRIPT-TEXT',
    );
    fake.setBehavior({ stderr: 'SECRET-TRANSCRIPT-TEXT', output: 'ok' });
    expect(await transcriber.transcribe(wav())).toBe('ok');
  });

  it('does not put the transcript in the error message', async () => {
    const { transcriber } = setup({ exitCode: 2, output: 'PRIVATE-WORDS' });
    const error = await failure(transcriber.transcribe(wav()));
    expect(error.message).not.toContain('PRIVATE-WORDS');
  });
});
