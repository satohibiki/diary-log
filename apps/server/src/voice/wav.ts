// 音声入力(051): 画面から届いた WAV を検証し、標本だけから 44 バイトの見出しの WAV を作り直す。
// 解読器(whisper.cpp)に届くのは、サーバーが作った単純な WAV だけにする
import { VOICE_MAX_SECONDS, VOICE_MIN_SECONDS, VOICE_SAMPLE_RATE } from '@diary/shared';
import { errors } from '../platform/errors.ts';

const HEADER_BYTES = 44;

/** 16kHz・モノラル・16bit PCM の WAV を読み、標本を返す。満たさなければ 422 invalid-audio */
export function parseWav(buf: Buffer): Int16Array {
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') {
    throw errors.invalidAudio();
  }
  let fmtOk = false;
  let data: Buffer | null = null;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('latin1', offset, offset + 4);
    const length = buf.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (length > buf.length - start) throw errors.invalidAudio();
    if (id === 'fmt ') {
      if (fmtOk || length < 16) throw errors.invalidAudio();
      const format = buf.readUInt16LE(start);
      const channels = buf.readUInt16LE(start + 2);
      const rate = buf.readUInt32LE(start + 4);
      const blockAlign = buf.readUInt16LE(start + 12);
      const bits = buf.readUInt16LE(start + 14);
      if (format !== 1 || channels !== 1 || rate !== VOICE_SAMPLE_RATE || bits !== 16 || blockAlign !== 2) {
        throw errors.invalidAudio();
      }
      fmtOk = true;
    } else if (id === 'data') {
      if (data !== null || length % 2 !== 0) throw errors.invalidAudio();
      data = buf.subarray(start, start + length);
    }
    offset = start + length + (length % 2);
  }
  if (!fmtOk || data === null) throw errors.invalidAudio();

  const count = data.length / 2;
  if (count < VOICE_MIN_SECONDS * VOICE_SAMPLE_RATE || count > VOICE_MAX_SECONDS * VOICE_SAMPLE_RATE) {
    throw errors.invalidAudio();
  }
  const samples = new Int16Array(count);
  for (let i = 0; i < count; i++) samples[i] = data.readInt16LE(i * 2);
  return samples;
}

/** 標本から 44 バイトの見出しの WAV を作る */
export function buildWav(samples: Int16Array): Buffer {
  const dataBytes = samples.length * 2;
  const out = Buffer.alloc(HEADER_BYTES + dataBytes);
  out.write('RIFF', 0, 'latin1');
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write('WAVE', 8, 'latin1');
  out.write('fmt ', 12, 'latin1');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(VOICE_SAMPLE_RATE, 24);
  out.writeUInt32LE(VOICE_SAMPLE_RATE * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'latin1');
  out.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) out.writeInt16LE(samples[i] ?? 0, HEADER_BYTES + i * 2);
  return out;
}
