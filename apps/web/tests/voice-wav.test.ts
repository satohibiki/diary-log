import { describe, expect, it, vi } from 'vitest';
import { VOICE_SAMPLE_RATE } from '@diary/shared';
import { encodeWav, peak, toMono16k } from '../src/features/diary/voice/wav.ts';

const bytesOf = async (blob: Blob) => new DataView(await blob.arrayBuffer());

describe('encodeWav (051)', () => {
  it('writes a 44-byte RIFF/PCM/mono/16kHz/16bit header with the right lengths', async () => {
    const wav = await bytesOf(encodeWav(new Float32Array(100)));
    const text = (offset: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => wav.getUint8(offset + i)));
    expect(wav.byteLength).toBe(44 + 200);
    expect(text(0)).toBe('RIFF');
    expect(wav.getUint32(4, true)).toBe(36 + 200);
    expect(text(8)).toBe('WAVE');
    expect(text(12)).toBe('fmt ');
    expect(wav.getUint32(16, true)).toBe(16);
    expect(wav.getUint16(20, true)).toBe(1);
    expect(wav.getUint16(22, true)).toBe(1);
    expect(wav.getUint32(24, true)).toBe(VOICE_SAMPLE_RATE);
    expect(wav.getUint32(28, true)).toBe(VOICE_SAMPLE_RATE * 2);
    expect(wav.getUint16(32, true)).toBe(2);
    expect(wav.getUint16(34, true)).toBe(16);
    expect(text(36)).toBe('data');
    expect(wav.getUint32(40, true)).toBe(200);
  });

  it('converts -1..1 to 16-bit integers and clips values out of range', async () => {
    const wav = await bytesOf(encodeWav(Float32Array.of(0, 0.5, -0.5, 1, -1, 2, -2)));
    const at = (i: number) => wav.getInt16(44 + i * 2, true);
    expect([0, 1, 2, 3, 4, 5, 6].map(at)).toEqual([0, 16384, -16384, 32767, -32768, 32767, -32768]);
  });

  it('gives a Blob of type audio/wav', () => {
    expect(encodeWav(new Float32Array(10)).type).toBe('audio/wav');
  });
});

describe('peak (051)', () => {
  it('returns the largest absolute value', () => {
    expect(peak(Float32Array.of(0.1, -0.7, 0.3))).toBeCloseTo(0.7);
    expect(peak(new Float32Array(0))).toBe(0);
    expect(peak(new Float32Array(50))).toBe(0);
  });
});

describe('toMono16k (051)', () => {
  it('decodes the recording and renders it with an OfflineAudioContext(1, ceil(duration*16000), 16000)', async () => {
    const decoded = { duration: 1.2345, numberOfChannels: 2, sampleRate: 48000 };
    const rendered = Float32Array.of(0.25, -0.25);
    const close = vi.fn(() => Promise.resolve());
    const decodeAudioData = vi.fn(() => Promise.resolve(decoded));
    const offlineArgs: unknown[] = [];
    const source = { buffer: null as unknown, connect: vi.fn(), start: vi.fn() };
    class FakeAudioContext {
      decodeAudioData = decodeAudioData;
      close = close;
    }
    class FakeOffline {
      destination = {};
      constructor(...args: unknown[]) {
        offlineArgs.push(...args);
      }
      createBufferSource() {
        return source;
      }
      startRendering() {
        return Promise.resolve({ getChannelData: (channel: number) => (channel === 0 ? rendered : new Float32Array(0)) });
      }
    }
    const out = await toMono16k(new Blob([new Uint8Array([1, 2, 3, 4])]), {
      AudioContext: FakeAudioContext as unknown as typeof AudioContext,
      OfflineAudioContext: FakeOffline as unknown as typeof OfflineAudioContext,
    });
    expect(offlineArgs).toEqual([1, Math.ceil(1.2345 * 16000), 16000]);
    expect(decodeAudioData).toHaveBeenCalledTimes(1);
    expect(source.buffer).toBe(decoded);
    expect(source.start).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(out).toBe(rendered);
  });

  it('releases the AudioContext when decoding fails', async () => {
    const close = vi.fn(() => Promise.resolve());
    class FakeAudioContext {
      decodeAudioData = () => Promise.reject(new Error('bad data'));
      close = close;
    }
    await expect(
      toMono16k(new Blob([new Uint8Array([1])]), {
        AudioContext: FakeAudioContext as unknown as typeof AudioContext,
        OfflineAudioContext: class {} as unknown as typeof OfflineAudioContext,
      }),
    ).rejects.toThrow('bad data');
    expect(close).toHaveBeenCalled();
  });
});
