// 音声入力(051): 録音した WAV をサーバーの中で文字にする。音声・認識した文字は保存せず、ログにも出さない
import { voiceTranscriptionSchema, type VoiceAvailability } from '@diary/shared';
import { bodyLimit } from 'hono/body-limit';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { errors, problem } from '../platform/errors.ts';
import { TranscriptionError, type Transcriber } from './transcriber.ts';
import { buildWav, parseWav } from './wav.ts';

/** 要求の上限。60 秒の WAV(約 1.9MB)と multipart の枠が収まる大きさ */
const voiceLimit = bodyLimit({
  maxSize: 2.5 * 1024 * 1024,
  onError: (c) => problem(c, errors.payloadTooLarge('音声が大きすぎます')),
});

/** 認識の失敗は 500 transcription-failed にする。ログには名前とコードだけを記録する(FR-019) */
async function transcribe(deps: AppDeps, transcriber: Transcriber, wav: Buffer): Promise<string> {
  try {
    return await transcriber.transcribe(wav);
  } catch (error) {
    if (!(error instanceof TranscriptionError)) throw error;
    deps.logger.errorFrom('voice-transcription-failed', error);
    throw errors.transcriptionFailed();
  }
}

export function voiceRoutes(api: ApiApp, deps: AppDeps): void {
  const full = requireAuth('full');

  api.get('/me/voice-transcriptions/availability', full, (c) => {
    const body: VoiceAvailability = { available: deps.transcriber !== null };
    return c.json(body);
  });

  api.post('/me/voice-transcriptions', full, voiceLimit, async (c) => {
    const transcriber = deps.transcriber;
    if (!transcriber) throw errors.voiceUnavailable();
    // 1 時間に 60 回まで(利用者ごと)。音声を読む前に数える
    await deps.rateLimiter.consume('voice-transcription-user', c.get('session').userId, 60, 3600);

    const form = await c.req.parseBody();
    const file = form.audio;
    if (!(file instanceof File) || file.size === 0) throw errors.validation([{ field: 'audio', code: 'required' }]);

    const received = Buffer.from(await file.arrayBuffer());
    let rebuilt: Buffer | null = null;
    try {
      // 解読器へ渡すのは、検証した標本から作り直した WAV だけ
      rebuilt = buildWav(parseWav(received));
      const text = (await transcribe(deps, transcriber, rebuilt)).replace(/[\r\n]+/g, '');
      const result = voiceTranscriptionSchema.safeParse({ text });
      if (!result.success) throw errors.transcriptionFailed();
      return c.json(result.data);
    } finally {
      received.fill(0);
      rebuilt?.fill(0);
    }
  });
}
