// 音声入力(051): whisper.cpp の whisper-cli を子プロセスとして動かし、WAV を文字にする。
// 音声は標準入力へメモリーの上だけで渡す(一時ファイルを使わない)。環境変数は渡さない
import { spawn as nodeSpawn } from 'node:child_process';

export type Transcriber = { transcribe: (wav: Buffer) => Promise<string> };

export type TranscriptionErrorCode = 'exit-code' | 'timeout' | 'output-too-large' | 'spawn-failed';

/** 認識の失敗。メッセージには認識した文字・音声・標準エラーの内容を含めない */
export class TranscriptionError extends Error {
  override name = 'TranscriptionError';
  readonly code: TranscriptionErrorCode;

  constructor(code: TranscriptionErrorCode) {
    super(`transcription failed: ${code}`);
    this.code = code;
  }
}

export type WhisperTranscriberOptions = {
  cliPath: string;
  modelPath: string;
  threads: number;
  timeoutMs: number;
  maxOutputBytes: number;
  spawn?: typeof nodeSpawn;
};

const BLANK_AUDIO = '[BLANK_AUDIO]';

function normalize(raw: string): string {
  // 無音の区間は [BLANK_AUDIO] と出る。区切りが複数あっても、文章に入れない
  return raw.replace(/[\r\n]+/g, '').replaceAll(BLANK_AUDIO, '').trim();
}

export function createWhisperTranscriber(options: WhisperTranscriberOptions): Transcriber {
  const spawn = options.spawn ?? nodeSpawn;
  // `-f -` だけでは、v1.9.6 の whisper-cli は結果を何も出力しない(実機で確認)。`-otxt -of -` で、結果を標準出力へ書かせる。ファイルは作られない
  const args = ['-m', options.modelPath, '-l', 'ja', '-nt', '-np', '-t', String(options.threads), '-f', '-', '-otxt', '-of', '-'];

  const run = (wav: Buffer): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      let settled = false;
      const output: Buffer[] = [];
      let outputBytes = 0;
      const child = spawn(options.cliPath, args, { env: {}, stdio: ['pipe', 'pipe', 'ignore'], shell: false });

      const finish = (error: TranscriptionError | null, text = ''): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        output.length = 0;
        if (error) reject(error);
        else resolve(text);
      };
      const fail = (code: TranscriptionErrorCode): void => {
        child.kill('SIGKILL');
        finish(new TranscriptionError(code));
      };
      const timer = setTimeout(() => { fail('timeout'); }, options.timeoutMs);

      child.on('error', () => { finish(new TranscriptionError('spawn-failed')); });
      child.stdin.on('error', () => undefined); // 子が先に終わったときの EPIPE は終了コードで扱う
      child.stdout.on('data', (chunk: Buffer) => {
        outputBytes += chunk.length;
        if (outputBytes > options.maxOutputBytes) {
          fail('output-too-large');
          return;
        }
        output.push(chunk);
      });
      child.on('close', (code) => {
        if (code !== 0) finish(new TranscriptionError('exit-code'));
        else finish(null, normalize(Buffer.concat(output).toString('utf8')));
      });
      child.stdin.end(wav);
    });

  // 同時に動かす子プロセスは 1 つだけ(CPU を使い切らないため)
  let queue: Promise<unknown> = Promise.resolve();
  return {
    transcribe(wav) {
      const result = queue.then(() => run(wav));
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
