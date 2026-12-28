// 音声入力(051)で、画面とサーバーが共有する定数と応答の型(憲章 VII)
import { z } from 'zod';

/** 画面が送る WAV の標本化周波数(Hz) */
export const VOICE_SAMPLE_RATE = 16000;
/** 録音の最長(秒)。画面は自動で止め、サーバーは超える音声を拒む */
export const VOICE_MAX_SECONDS = 60;
/** 録音の最短(秒)。これより短い音声は文字にしない */
export const VOICE_MIN_SECONDS = 0.5;

export const voiceTranscriptionSchema = z.object({ text: z.string().max(10_000) });
export type VoiceTranscription = z.infer<typeof voiceTranscriptionSchema>;

export const voiceAvailabilitySchema = z.object({ available: z.boolean() });
export type VoiceAvailability = z.infer<typeof voiceAvailabilitySchema>;
