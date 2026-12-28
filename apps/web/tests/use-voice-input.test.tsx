import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VOICE_MAX_SECONDS } from '@diary/shared';
import { useVoiceInput } from '../src/features/diary/voice/use-voice-input.ts';
import { deferredFetch, mockFetch } from './helpers.ts';

// MediaRecorder などは jsdom にないため、録音と変換は境界(recorder.ts・wav.ts の toMono16k)で差し替える
const fakes = vi.hoisted(() => ({
  startError: null as unknown,
  start: vi.fn(),
  stop: vi.fn(),
  cancel: vi.fn(),
  samples: null as Float32Array | null,
}));
vi.mock('../src/features/diary/voice/recorder.ts', () => ({
  createRecorder: () => ({
    start: () => (fakes.startError ? Promise.reject(fakes.startError as Error) : (fakes.start() as Promise<void>)),
    stop: () => fakes.stop() as Promise<Blob>,
    cancel: () => {
      fakes.cancel();
    },
  }),
}));
vi.mock('../src/features/diary/voice/wav.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/features/diary/voice/wav.ts')>();
  return { ...actual, toMono16k: () => Promise.resolve(fakes.samples ?? new Float32Array(0)) };
});

const AVAILABILITY = '/api/v1/me/voice-transcriptions/availability';
const TRANSCRIBE = '/api/v1/me/voice-transcriptions';
const problem = (type: string, title: string, status: number) => ({ status, body: { type, title, status } });

/** ブラウザーに必要な API がそろっている状態にする(未対応の判定は T020 で確かめる) */
function stubSupported() {
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  vi.stubGlobal('MediaRecorder', class {});
  vi.stubGlobal('AudioContext', class {});
  vi.stubGlobal('OfflineAudioContext', class {});
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn() }, configurable: true });
}

beforeEach(() => {
  fakes.startError = null;
  fakes.start.mockReset().mockResolvedValue(undefined);
  fakes.stop.mockReset().mockResolvedValue(new Blob([new Uint8Array([1, 2, 3])]));
  fakes.cancel.mockReset();
  fakes.samples = new Float32Array(16000).fill(0.5);
  stubSupported();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'isSecureContext');
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

async function mount(onText = vi.fn()) {
  const view = renderHook(() => useVoiceInput({ onText }));
  await act(async () => {
    await Promise.resolve();
  });
  return { ...view, onText };
}

describe('useVoiceInput (051)', () => {
  it('U1: does not touch the microphone on open; checks availability, then becomes idle', async () => {
    const calls = deferredFetch();
    const { result } = renderHook(() => useVoiceInput({ onText: vi.fn() }));
    expect(result.current.state).toBe('checking');
    const check = calls.find((c) => c.url === AVAILABILITY);
    expect(check).toBeDefined();
    await act(async () => {
      check?.resolve({ status: 200, body: { available: true } });
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    expect(fakes.start).not.toHaveBeenCalled();
    expect(calls.some((c) => c.url === TRANSCRIBE)).toBe(false);
  });

  it('L2: when the availability check fails the state is idle; pressing checks again by sending, and a 503 voice-unavailable makes it unavailable', async () => {
    mockFetch({
      [`GET ${AVAILABILITY}`]: { status: 500, body: { type: 'server-error', title: 'エラー', status: 500 } },
      [`POST ${TRANSCRIBE}`]: problem('voice-unavailable', 'このサービスでは音声入力を使えません', 503),
    });
    const { result, onText } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.state).toBe('listening');
    await act(async () => {
      await result.current.toggle();
    });
    await vi.waitFor(() => {
      expect(result.current.state).toBe('unavailable');
    });
    expect(onText).not.toHaveBeenCalled();
  });

  it('U2: toggle on idle starts the microphone and listens', async () => {
    mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } } });
    const { result } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    expect(fakes.start).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('listening');
  });

  it('U3: toggle while listening stops the recording first, sends the WAV, passes the text to onText and returns to idle', async () => {
    const calls = deferredFetch();
    const { result, onText } = await mount();
    calls.find((c) => c.url === AVAILABILITY)?.resolve({ status: 200, body: { available: true } });
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    await act(async () => {
      void result.current.toggle();
      await vi.waitFor(() => {
        expect(calls.some((c) => c.url === TRANSCRIBE)).toBe(true);
      });
    });
    expect(result.current.state).toBe('transcribing');
    const send = calls.find((c) => c.url === TRANSCRIBE);
    expect(send?.method).toBe('POST');
    const audio = (send?.init?.body as FormData).get('audio');
    expect(audio).toBeInstanceOf(Blob);
    expect(fakes.stop.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(fetch).mock.invocationCallOrder.at(-1) ?? 0);
    await act(async () => {
      send?.resolve({ status: 200, body: { text: '晴れでした' } });
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    expect(onText).toHaveBeenCalledWith('晴れでした');
  });

  it('U10: stops automatically at 60 seconds, transcribes, and says that it stopped', async () => {
    mockFetch({
      [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } },
      [`POST ${TRANSCRIBE}`]: { status: 200, body: { text: 'ながい はなし' } },
    });
    const { result, onText } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.state).toBe('listening');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VOICE_MAX_SECONDS * 1000 - 1);
    });
    expect(result.current.state).toBe('listening');
    expect(fakes.stop).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    vi.useRealTimers();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    expect(fakes.stop).toHaveBeenCalledTimes(1);
    expect(onText).toHaveBeenCalledWith('ながい はなし');
    expect(result.current.notice).toBe('60秒で聞き取りを止めました');
  });
});
