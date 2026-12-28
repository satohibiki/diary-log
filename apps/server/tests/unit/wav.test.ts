import { describe, expect, it } from 'vitest';
import { VOICE_MAX_SECONDS, VOICE_SAMPLE_RATE } from '@diary/shared';
import { AppError } from '../../src/platform/errors.ts';
import { buildWav, parseWav } from '../../src/voice/wav.ts';

type Fmt = { format?: number; channels?: number; rate?: number; bits?: number; blockAlign?: number };

function chunk(id: string, body: Buffer, declaredLength = body.length): Buffer {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'latin1');
  head.writeUInt32LE(declaredLength, 4);
  const pad = body.length % 2 === 1 ? Buffer.alloc(1) : Buffer.alloc(0);
  return Buffer.concat([head, body, pad]);
}

function fmtChunk(o: Fmt = {}): Buffer {
  const b = Buffer.alloc(16);
  const channels = o.channels ?? 1;
  const rate = o.rate ?? VOICE_SAMPLE_RATE;
  const bits = o.bits ?? 16;
  b.writeUInt16LE(o.format ?? 1, 0);
  b.writeUInt16LE(channels, 2);
  b.writeUInt32LE(rate, 4);
  b.writeUInt32LE(rate * channels * (bits / 8), 8);
  b.writeUInt16LE(o.blockAlign ?? channels * (bits / 8), 12);
  b.writeUInt16LE(bits, 14);
  return chunk('fmt ', b);
}

function riff(chunks: Buffer[], magic = 'RIFF', form = 'WAVE'): Buffer {
  const body = Buffer.concat([Buffer.from(form, 'latin1'), ...chunks]);
  const head = Buffer.alloc(8);
  head.write(magic, 0, 'latin1');
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

function samples(seconds: number): Buffer {
  const n = Math.round(seconds * VOICE_SAMPLE_RATE);
  const b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 10)), i * 2);
  return b;
}

const good = (seconds = 1, extra: Buffer[] = []) =>
  riff([fmtChunk(), ...extra, chunk('data', samples(seconds))]);

function rejects(buf: Buffer): void {
  try {
    parseWav(buf);
    expect.unreachable();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(422);
    expect((error as AppError).type).toBe('invalid-audio');
  }
}

describe('parseWav (051)', () => {
  it('V2-4: accepts a valid 16kHz mono 16-bit WAV', () => {
    const out = parseWav(good(1));
    expect(out.length).toBe(VOICE_SAMPLE_RATE);
    expect(out[1]).toBe(Math.round(8000 * Math.sin(0.1)));
  });

  it('V2-4: skips other chunks such as LIST, including odd-length ones', () => {
    expect(parseWav(good(1, [chunk('LIST', Buffer.from('INFOabc'))])).length).toBe(VOICE_SAMPLE_RATE);
    expect(parseWav(good(1, [chunk('LIST', Buffer.from('INFO'))])).length).toBe(VOICE_SAMPLE_RATE);
  });

  it('V2-4: rejects a non-RIFF file', () => {
    rejects(riff([fmtChunk(), chunk('data', samples(1))], 'RIFX'));
    rejects(riff([fmtChunk(), chunk('data', samples(1))], 'RIFF', 'AVI '));
    rejects(Buffer.from('not a wav'));
    rejects(Buffer.alloc(0));
  });

  it('V2-4: rejects non-PCM, stereo, 44.1kHz and 8-bit WAVs', () => {
    rejects(riff([fmtChunk({ format: 3 }), chunk('data', samples(1))]));
    rejects(riff([fmtChunk({ channels: 2 }), chunk('data', samples(1))]));
    rejects(riff([fmtChunk({ rate: 44100 }), chunk('data', samples(1))]));
    rejects(riff([fmtChunk({ bits: 8, blockAlign: 1 }), chunk('data', samples(1))]));
    rejects(riff([fmtChunk({ blockAlign: 4 }), chunk('data', samples(1))]));
  });

  it('V2-4: rejects a WAV with two data chunks, none, or no fmt', () => {
    rejects(riff([fmtChunk(), chunk('data', samples(1)), chunk('data', samples(1))]));
    rejects(riff([fmtChunk()]));
    rejects(riff([chunk('data', samples(1))]));
  });

  it('V2-4: rejects a data length that is odd or exceeds the file', () => {
    rejects(riff([fmtChunk(), chunk('data', Buffer.alloc(16001))]));
    rejects(riff([fmtChunk(), chunk('data', samples(1), samples(1).length + 100)]));
  });

  it('V2-4: rejects a chunk whose length exceeds the file', () => {
    rejects(riff([fmtChunk(), chunk('LIST', Buffer.from('INFO'), 5000), chunk('data', samples(1))]));
  });

  it('V2-4: rejects audio shorter than 0.5 seconds and accepts exactly 0.5', () => {
    rejects(good(0.4));
    expect(parseWav(good(0.5)).length).toBe(VOICE_SAMPLE_RATE / 2);
  });

  it('V2-4: rejects audio longer than 60 seconds and accepts exactly 60', () => {
    rejects(good(VOICE_MAX_SECONDS + 0.1));
    expect(parseWav(good(VOICE_MAX_SECONDS)).length).toBe(VOICE_SAMPLE_RATE * VOICE_MAX_SECONDS);
  });
});

describe('buildWav (051)', () => {
  it('rebuilds a 44-byte-header WAV without the other chunks', () => {
    const original = good(1, [chunk('LIST', Buffer.from('INFOsecret-metadata'))]);
    const rebuilt = buildWav(parseWav(original));
    expect(rebuilt.length).toBe(44 + VOICE_SAMPLE_RATE * 2);
    expect(rebuilt.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(rebuilt.subarray(36, 40).toString('latin1')).toBe('data');
    expect(rebuilt.includes(Buffer.from('LIST'))).toBe(false);
    expect(rebuilt.includes(Buffer.from('secret-metadata'))).toBe(false);
    expect(parseWav(rebuilt)).toEqual(parseWav(original));
  });
});
