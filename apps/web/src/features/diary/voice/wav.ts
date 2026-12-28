// 音声入力(051): 録音を 16kHz・モノラル・16bit の WAV にする。メモリーの上だけで扱い、端末の保存領域に書かない
import { VOICE_SAMPLE_RATE } from '@diary/shared';

/** 標本(-1〜1)を、44 バイトの見出しの 16bit PCM の WAV にする。範囲外の値は切り詰める */
export function encodeWav(samples: Float32Array): Blob {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, VOICE_SAMPLE_RATE, true);
  view.setUint32(28, VOICE_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const clipped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, Math.round(clipped < 0 ? clipped * 32768 : clipped * 32767), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/** これより小さい最大の振幅は無音とみなす(FR-016)。送らずに「聞き取れませんでした」とする */
export const VOICE_SILENCE_PEAK = 0.01;

/** 標本の最大の振幅(0〜1)。無音の判定に使う */
export function peak(samples: Float32Array): number {
  let max = 0;
  for (const sample of samples) max = Math.max(max, Math.abs(sample));
  return max;
}

export type AudioDeps = {
  AudioContext: typeof AudioContext;
  OfflineAudioContext: typeof OfflineAudioContext;
};

/** 録音(webm・mp4 など)を解読し、16kHz・モノラルの標本にする */
export async function toMono16k(
  recording: Blob,
  deps: AudioDeps = { AudioContext, OfflineAudioContext },
): Promise<Float32Array> {
  const context = new deps.AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(await recording.arrayBuffer());
  } finally {
    await context.close();
  }
  const offline = new deps.OfflineAudioContext(1, Math.ceil(decoded.duration * VOICE_SAMPLE_RATE), VOICE_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}
