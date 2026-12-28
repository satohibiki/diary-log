import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecorder } from '../src/features/diary/voice/recorder.ts';

// 本物の recorder.ts を、偽の getUserMedia・MediaRecorder で確かめる(レビューの必須 2・提案 1)
type Handler = (() => void) | null;
class FakeMediaRecorder {
  static last: FakeMediaRecorder | null = null;
  static startError: Error | null = null;
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: Handler = null;
  onerror: Handler = null;
  stream: unknown;
  constructor(stream: unknown) {
    this.stream = stream;
    FakeMediaRecorder.last = this;
  }
  start() {
    if (FakeMediaRecorder.startError) throw FakeMediaRecorder.startError;
    this.state = 'recording';
  }
  stop() {
    this.endOnItsOwn();
  }
  /** マイクが外れるなど、利用者が止めていないのに録音が終わる */
  endOnItsOwn() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3])]) });
    this.onstop?.();
  }
}

const track = () => ({ stop: vi.fn() });
let tracks: ReturnType<typeof track>[];

beforeEach(() => {
  tracks = [track()];
  FakeMediaRecorder.last = null;
  FakeMediaRecorder.startError = null;
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn(() => Promise.resolve({ getTracks: () => tracks })) },
    configurable: true,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('createRecorder (051)', () => {
  it('stop() releases the microphone first and returns the recording', async () => {
    const recorder = createRecorder();
    await recorder.start();
    const blob = await recorder.stop();
    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(blob.size).toBe(3);
  });

  it('review must-fix 2: stop() finishes when the recording already ended by itself (microphone unplugged)', async () => {
    const recorder = createRecorder();
    await recorder.start();
    FakeMediaRecorder.last?.endOnItsOwn();
    const blob = await recorder.stop();
    expect(blob.size).toBe(3);
  });

  it('review must-fix 2: stop() does not hang even if the end notification never arrives', async () => {
    const recorder = createRecorder();
    await recorder.start();
    if (FakeMediaRecorder.last) FakeMediaRecorder.last.state = 'inactive';
    const blob = await recorder.stop();
    expect(blob.size).toBe(0);
  });

  it('review suggestion 1: releases the microphone when MediaRecorder cannot start', async () => {
    FakeMediaRecorder.startError = new Error('boom');
    const recorder = createRecorder();
    await expect(recorder.start()).rejects.toThrow('boom');
    expect(tracks[0]?.stop).toHaveBeenCalled();
  });

  it('cancel() releases the microphone and discards the recording', async () => {
    const recorder = createRecorder();
    await recorder.start();
    recorder.cancel();
    expect(tracks[0]?.stop).toHaveBeenCalled();
  });
});
