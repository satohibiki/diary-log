import { describe, expect, it } from 'vitest';
import {
  VOICE_MAX_SECONDS,
  VOICE_MIN_SECONDS,
  VOICE_SAMPLE_RATE,
  voiceAvailabilitySchema,
  voiceTranscriptionSchema,
} from '../src/index.ts';

describe('voice constants and schemas', () => {
  it('defines the shared audio constants (051)', () => {
    expect(VOICE_SAMPLE_RATE).toBe(16000);
    expect(VOICE_MAX_SECONDS).toBe(60);
    expect(VOICE_MIN_SECONDS).toBe(0.5);
  });

  it('accepts a transcription of 10,000 characters and rejects 10,001 (051)', () => {
    expect(voiceTranscriptionSchema.safeParse({ text: 'あ'.repeat(10_000) }).success).toBe(true);
    expect(voiceTranscriptionSchema.safeParse({ text: 'あ'.repeat(10_001) }).success).toBe(false);
  });

  it('rejects a transcription without text (051)', () => {
    expect(voiceTranscriptionSchema.safeParse({}).success).toBe(false);
  });

  it('accepts a boolean availability and rejects other values (051)', () => {
    expect(voiceAvailabilitySchema.safeParse({ available: true }).success).toBe(true);
    expect(voiceAvailabilitySchema.safeParse({ available: false }).success).toBe(true);
    expect(voiceAvailabilitySchema.safeParse({ available: 'yes' }).success).toBe(false);
  });
});
