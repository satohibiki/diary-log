import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VOICE_MAX_SECONDS } from '@diary/shared';
import { useVoiceInput } from '../src/features/diary/voice/use-voice-input.ts';
import { NETWORK_ERROR_TITLE } from '../src/lib/api-client.ts';
import { deferredFetch, mockFetch } from './helpers.ts';

// MediaRecorder などは jsdom にないため、録音と変換は境界(recorder.ts・wav.ts の toMono16k)で差し替える
const fakes = vi.hoisted(() => ({
  startError: null as Error | null,
  start: vi.fn(),
  stop: vi.fn(),
  cancel: vi.fn(),
  samples: null as Float32Array | null,
}));
vi.mock('../src/features/diary/voice/recorder.ts', () => ({
  createRecorder: () => ({
    start: () => (fakes.startError ? Promise.reject(fakes.startError) : (fakes.start() as Promise<void>)),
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
  vi.stubGlobal('MediaRecorder', vi.fn());
  vi.stubGlobal('AudioContext', vi.fn());
  vi.stubGlobal('OfflineAudioContext', vi.fn());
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

// 使えない環境と、外へ出さない・残さないこと(US2)
describe('useVoiceInput unsupported and unavailable (051)', () => {
  it('U16: is unsupported without any of the required APIs or outside a secure context, and never calls the availability API', async () => {
    const cases: [string, () => void][] = [
      ['MediaRecorder', () => vi.stubGlobal('MediaRecorder', undefined)],
      ['AudioContext', () => vi.stubGlobal('AudioContext', undefined)],
      ['OfflineAudioContext', () => vi.stubGlobal('OfflineAudioContext', undefined)],
      ['getUserMedia', () => Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })],
      ['mediaDevices.getUserMedia', () => Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true })],
      ['isSecureContext', () => Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true })],
    ];
    for (const [name, remove] of cases) {
      stubSupported();
      remove();
      const calls = mockFetch({});
      const { result, unmount } = await mount();
      expect(result.current.state, name).toBe('unsupported');
      await act(async () => {
        await result.current.toggle();
      });
      expect(result.current.state, name).toBe('unsupported');
      expect(calls, name).toHaveLength(0);
      expect(fakes.start, name).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('U17: becomes unavailable when the availability API says so, and pressing does nothing', async () => {
    mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: false } } });
    const { result } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('unavailable');
    });
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.state).toBe('unavailable');
    expect(fakes.start).not.toHaveBeenCalled();
  });

  it('US2-5 and FR-011: never creates a browser SpeechRecognition (no remote recognition service)', async () => {
    const speech = vi.fn();
    vi.stubGlobal('SpeechRecognition', speech);
    vi.stubGlobal('webkitSpeechRecognition', speech);
    mockFetch({
      [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } },
      [`POST ${TRANSCRIBE}`]: { status: 200, body: { text: 'ok' } },
    });
    const { result } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    await act(async () => {
      await result.current.toggle();
    });
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    expect(speech).not.toHaveBeenCalled();
  });

  it('FR-009: writes no audio to IndexedDB, localStorage, sessionStorage or Cache Storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const idbOpen = vi.spyOn(indexedDB, 'open');
    const cachesOpen = vi.fn();
    vi.stubGlobal('caches', { open: cachesOpen, put: cachesOpen });
    mockFetch({
      [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } },
      [`POST ${TRANSCRIBE}`]: { status: 200, body: { text: 'ok' } },
    });
    const { result } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    await act(async () => {
      await result.current.toggle();
    });
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    expect(setItem).not.toHaveBeenCalled();
    expect(idbOpen).not.toHaveBeenCalled();
    expect(cachesOpen).not.toHaveBeenCalled();
    setItem.mockRestore();
    idbOpen.mockRestore();
  });
});

// 意図しない聞き取りを起こさない(US3)
describe('useVoiceInput stopping (051)', () => {
  const hide = () => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const triggers: [string, (view: { unmount: () => void }) => void][] = [
    ['the component is removed', (view) => { view.unmount(); }],
    ['the page becomes hidden (visibilitychange)', () => { hide(); }],
    ['the page is hidden (pagehide)', () => { window.dispatchEvent(new Event('pagehide')); }],
  ];
  afterEach(() => {
    Reflect.deleteProperty(document, 'visibilityState');
  });

  async function listening() {
    mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } } });
    const view = await mount();
    await vi.waitFor(() => {
      expect(view.result.current.state).toBe('idle');
    });
    await act(async () => {
      await view.result.current.toggle();
    });
    expect(view.result.current.state).toBe('listening');
    return view;
  }

  it.each(triggers)('U9: while listening, releases the microphone at once and puts nothing in when %s', async (_name, trigger) => {
    const view = await listening();
    act(() => {
      trigger(view);
    });
    // 同期に止める(SC-004: 1 秒以内)
    expect(fakes.cancel).toHaveBeenCalledTimes(1);
    expect(fakes.stop).not.toHaveBeenCalled();
    expect(view.onText).not.toHaveBeenCalled();
    if (_name !== 'the component is removed') {
      expect(view.result.current.state).toBe('idle');
      // US3-5: 自動で聞き取りに戻らない
      await act(async () => {
        await Promise.resolve();
      });
      expect(view.result.current.state).toBe('idle');
      expect(fakes.start).toHaveBeenCalledTimes(1);
    }
  });

  it.each(triggers)('U9: while transcribing, aborts the request and discards the result when %s', async (_name, trigger) => {
    const calls = deferredFetch();
    const view = await mount();
    calls.find((c) => c.url === AVAILABILITY)?.resolve({ status: 200, body: { available: true } });
    await vi.waitFor(() => {
      expect(view.result.current.state).toBe('idle');
    });
    await act(async () => {
      await view.result.current.toggle();
    });
    await act(async () => {
      void view.result.current.toggle();
      await vi.waitFor(() => {
        expect(calls.some((c) => c.url === TRANSCRIBE)).toBe(true);
      });
    });
    const send = calls.find((c) => c.url === TRANSCRIBE);
    expect((send?.init?.signal as AbortSignal).aborted).toBe(false);
    act(() => {
      trigger(view);
    });
    expect((send?.init?.signal as AbortSignal).aborted).toBe(true);
    // 中止の後に結果が届いても、文章欄へは入れない
    await act(async () => {
      send?.resolve({ status: 200, body: { text: 'とどいた' } });
      await Promise.resolve();
    });
    expect(view.onText).not.toHaveBeenCalled();
    expect(fakes.start).toHaveBeenCalledTimes(1);
  });

  it('U9: cancel() while the permission prompt is still open releases the microphone when it is granted later', async () => {
    mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } } });
    let grant: () => void = () => undefined;
    fakes.start.mockReturnValue(new Promise<void>((resolve) => { grant = resolve; }));
    const view = await mount();
    await vi.waitFor(() => {
      expect(view.result.current.state).toBe('idle');
    });
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = view.result.current.toggle();
    });
    act(() => {
      view.result.current.cancel();
    });
    await act(async () => {
      grant();
      await pending;
    });
    expect(view.result.current.state).toBe('idle');
    expect(fakes.cancel).toHaveBeenCalled();
  });

  it.each([
    ['NotAllowedError', 'マイクの利用が許可されていません。ブラウザーの設定で、このサイトのマイクを許可してください'],
    ['SecurityError', 'マイクの利用が許可されていません。ブラウザーの設定で、このサイトのマイクを許可してください'],
  ])('U11 and FR-015: %s does not start and tells how to allow the microphone', async (name, message) => {
    mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } } });
    fakes.startError = new DOMException('denied', name);
    const { result, onText } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.state).toBe('idle');
    expect(result.current.notice).toBe(message);
    expect(onText).not.toHaveBeenCalled();
  });
});

// 失敗しても書いた内容が失われない(US4。SC-006: どの失敗でも文章欄は変わらない)
describe('useVoiceInput failures (051)', () => {
  const NOT_HEARD = '聞き取れませんでした';
  const FAILED = '文字にできませんでした。もう一度お試しください';

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'onLine');
  });

  /** 録音して止めるまでを行い、onText が呼ばれていないことと idle に戻ることを確かめる */
  async function recordAndStop(expectedText?: string) {
    const view = await mount();
    await vi.waitFor(() => {
      expect(view.result.current.state).toBe('idle');
    });
    await act(async () => {
      await view.result.current.toggle();
    });
    await act(async () => {
      await view.result.current.toggle();
    });
    await vi.waitFor(() => {
      expect(view.result.current.state).toBe('idle');
    });
    if (expectedText === undefined) expect(view.onText).not.toHaveBeenCalled();
    else expect(view.onText).toHaveBeenCalledWith(expectedText);
    return view;
  }
  const posts = (calls: { url: string; init: RequestInit | undefined }[]) => calls.filter((c) => c.url === TRANSCRIBE);

  it('U12 and FR-017: offline, does not start the microphone and says a connection is needed', async () => {
    mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } } });
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const { result, onText } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    expect(fakes.start).not.toHaveBeenCalled();
    expect(result.current.state).toBe('idle');
    expect(result.current.notice).toBe('音声入力にはインターネットへの接続が必要です');
    expect(onText).not.toHaveBeenCalled();
  });

  it('U13: a network failure while sending shows the existing connection message and keeps the text field as it is', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input.endsWith('/availability')
          ? Promise.resolve(new Response(JSON.stringify({ available: true }), { status: 200, headers: { 'content-type': 'application/json' } }))
          : Promise.reject(new TypeError('Failed to fetch')),
      ),
    );
    const view = await recordAndStop();
    expect(view.result.current.notice).toBe(NETWORK_ERROR_TITLE);
  });

  it('U14: an empty result says nothing was heard', async () => {
    mockFetch({
      [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } },
      [`POST ${TRANSCRIBE}`]: { status: 200, body: { text: '' } },
    });
    const view = await recordAndStop();
    expect(view.result.current.notice).toBe(NOT_HEARD);
  });

  it.each([
    ['silent', () => new Float32Array(16000).fill(0.001)],
    ['shorter than 0.5 seconds', () => new Float32Array(4000).fill(0.5)],
  ])('U14: audio that is %s is not sent and says nothing was heard', async (_name, make) => {
    fakes.samples = make();
    const calls = mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } } });
    const view = await recordAndStop();
    expect(posts(calls)).toHaveLength(0);
    expect(view.result.current.notice).toBe(NOT_HEARD);
  });

  it.each([
    ['422 invalid-audio', problem('invalid-audio', '音声として読み込めませんでした', 422)],
    ['500 transcription-failed', problem('transcription-failed', '文字にできませんでした', 500)],
    ['500 server-error', problem('server-error', 'サーバーでエラーが発生しました', 500)],
  ])('U15: %s says it could not be turned into text and to try again', async (_name, reply) => {
    mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } }, [`POST ${TRANSCRIBE}`]: reply });
    const view = await recordAndStop();
    expect(view.result.current.notice).toBe(FAILED);
  });

  it('shows the existing wording for 429', async () => {
    const title = '試行回数が上限に達しました。しばらく待ってから再度お試しください';
    mockFetch({
      [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } },
      [`POST ${TRANSCRIBE}`]: problem('too-many-requests', title, 429),
    });
    const view = await recordAndStop();
    expect(view.result.current.notice).toBe(title);
  });

  it('shows a failure to decode the recording as a failure to turn it into text', async () => {
    fakes.stop.mockRejectedValue(new Error('recorder failed'));
    mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } } });
    const view = await recordAndStop();
    expect(view.result.current.notice).toBe(FAILED);
  });

  it.each([
    ['NotFoundError', 'マイクが見つかりません'],
    ['OverconstrainedError', 'マイクが見つかりません'],
    ['NotReadableError', 'マイクを使えません。ほかのアプリがマイクを使っていないか確かめてください'],
    ['AbortError', 'マイクを使えません。ほかのアプリがマイクを使っていないか確かめてください'],
    ['TypeError', '音声入力を始められませんでした'],
  ])('%s while starting shows its own message and does not put text in', async (name, message) => {
    mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } } });
    fakes.startError = name === 'TypeError' ? new TypeError('x') : new DOMException('x', name);
    const { result, onText } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.state).toBe('idle');
    expect(result.current.notice).toBe(message);
    expect(onText).not.toHaveBeenCalled();
  });

  it('clears the previous notice when the next listening starts', async () => {
    mockFetch({
      [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } },
      [`POST ${TRANSCRIBE}`]: { status: 200, body: { text: '' } },
    });
    const view = await recordAndStop();
    expect(view.result.current.notice).toBe(NOT_HEARD);
    await act(async () => {
      await view.result.current.toggle();
    });
    expect(view.result.current.state).toBe('listening');
    expect(view.result.current.notice).toBeNull();
  });
});

// コードレビュー(PR #59)の必須 1・提案 2
describe('useVoiceInput review fixes (051)', () => {
  it('must-fix 1: a recording slightly over 60 seconds (Firefox: 960,171 samples) is cut to 60 seconds before it is sent', async () => {
    fakes.samples = new Float32Array(960_800).fill(0.5);
    const calls = mockFetch({
      [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } },
      [`POST ${TRANSCRIBE}`]: { status: 200, body: { text: 'ながい' } },
    });
    const { result, onText } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    await act(async () => {
      await result.current.toggle();
    });
    await vi.waitFor(() => {
      expect(onText).toHaveBeenCalledWith('ながい');
    });
    const sent = calls.find((c) => c.url === TRANSCRIBE);
    const audio = (sent?.init?.body as FormData).get('audio') as Blob;
    expect(audio.size).toBe(44 + VOICE_MAX_SECONDS * 16000 * 2);
  });

  it('suggestion 2: an empty recording says nothing was heard instead of a failure, and sends nothing', async () => {
    fakes.stop.mockResolvedValue(new Blob([]));
    const calls = mockFetch({ [`GET ${AVAILABILITY}`]: { status: 200, body: { available: true } } });
    const { result } = await mount();
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    await act(async () => {
      await result.current.toggle();
    });
    await act(async () => {
      await result.current.toggle();
    });
    await vi.waitFor(() => {
      expect(result.current.state).toBe('idle');
    });
    expect(result.current.notice).toBe('聞き取れませんでした');
    expect(calls.filter((c) => c.url === TRANSCRIBE)).toHaveLength(0);
  });
});
