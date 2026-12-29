import { VOICE_MAX_SECONDS, VOICE_SAMPLE_RATE } from '@diary/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildWav } from '../../src/voice/wav.ts';
import { sql } from 'drizzle-orm';
import { TranscriptionError, type Transcriber } from '../../src/voice/transcriber.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createUser, loginAs } from '../helpers/users.ts';

const received: Buffer[] = [];
const fake: Transcriber = {
  transcribe: (wav) => {
    received.push(Buffer.from(wav));
    return Promise.resolve('今日は晴れでした');
  },
};

const withTranscriber = buildTestContext({ transcriber: fake });
const withoutTranscriber = buildTestContext();
beforeEach(async () => {
  await resetDb();
  received.length = 0;
});
afterAll(closeDb);

const samples = (seconds: number) => {
  const n = Math.round(seconds * VOICE_SAMPLE_RATE);
  return Int16Array.from({ length: n }, (_, i) => Math.round(6000 * Math.sin(i / 8)));
};
const wavForm = (wav: Buffer, name = 'audio') => {
  const form = new FormData();
  form.set(name, new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'voice.wav');
  return form;
};
const validForm = (seconds = 1) => wavForm(buildWav(samples(seconds)));
const URL_AVAILABILITY = '/api/v1/me/voice-transcriptions/availability';
const URL_TRANSCRIBE = '/api/v1/me/voice-transcriptions';

async function client(ctx = withTranscriber) {
  return loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
}

describe('GET availability (051 V1)', () => {
  it('V1: returns available:true when a transcriber is configured', async () => {
    const res = await (await client()).get(URL_AVAILABILITY);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ available: true });
  });

  it('V1: returns available:false when nothing is configured', async () => {
    const res = await (await client(withoutTranscriber)).get(URL_AVAILABILITY);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ available: false });
  });

  it('V1: requires login', async () => {
    expect((await withTranscriber.client().get(URL_AVAILABILITY)).status).toBe(401);
  });
});

describe('POST /me/voice-transcriptions (051 V2)', () => {
  it('V2-1: returns the recognised text', async () => {
    const res = await (await client()).postForm(URL_TRANSCRIBE, validForm());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: '今日は晴れでした' });
  });

  it('V2-S2: hands the transcriber a rebuilt 44-byte-header WAV, not the uploaded bytes', async () => {
    const original = buildWav(samples(1));
    // 同じ標本のまま、余計な塊(LIST)を足した WAV を送る
    const extra = Buffer.concat([Buffer.from('LIST', 'latin1'), Buffer.from([8, 0, 0, 0]), Buffer.from('INFOhide')]);
    const withList = Buffer.concat([original.subarray(0, 36), extra, original.subarray(36)]);
    withList.writeUInt32LE(withList.length - 8, 4);
    const res = await (await client()).postForm(URL_TRANSCRIBE, wavForm(withList));
    expect(res.status).toBe(200);
    expect(received).toHaveLength(1);
    expect(received[0]?.length).toBe(44 + VOICE_SAMPLE_RATE * 2);
    expect(received[0]?.includes(Buffer.from('LIST'))).toBe(false);
    expect(received[0]?.equals(original)).toBe(true);
  });

  it('V2-S4: never returns line breaks', async () => {
    const ctx = buildTestContext({ transcriber: { transcribe: () => Promise.resolve('a\nb\r\nc') } });
    const res = await (await client(ctx)).postForm(URL_TRANSCRIBE, validForm());
    expect(await res.json()).toEqual({ text: 'abc' });
  });

  it('V2-2: returns an empty text when nothing was heard', async () => {
    const ctx = buildTestContext({ transcriber: { transcribe: () => Promise.resolve('') } });
    const res = await (await client(ctx)).postForm(URL_TRANSCRIBE, validForm());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: '' });
  });

  it('V2-3: rejects a request without audio or with an empty file', async () => {
    const c = await client();
    for (const form of [wavForm(buildWav(samples(1)), 'other'), wavForm(Buffer.alloc(0))]) {
      const res = await c.postForm(URL_TRANSCRIBE, form);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ type: 'validation', errors: [{ field: 'audio', code: 'required' }] });
    }
    expect(received).toHaveLength(0);
  });

  it('V2-4: rejects audio that is not a valid WAV, wrong in format or out of range', async () => {
    const c = await client();
    const stereo = buildWav(samples(1));
    stereo.writeUInt16LE(2, 22);
    for (const wav of [Buffer.from('not a wav at all'), stereo, buildWav(samples(0.3)), buildWav(samples(VOICE_MAX_SECONDS + 1))]) {
      const res = await c.postForm(URL_TRANSCRIBE, wavForm(wav));
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ type: 'invalid-audio' });
    }
    expect(received).toHaveLength(0);
  });

  it('V2-5: rejects a request larger than 2.5MiB with 413', async () => {
    const res = await (await client()).postForm(URL_TRANSCRIBE, wavForm(Buffer.alloc(2.5 * 1024 * 1024 + 1024)));
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ type: 'payload-too-large' });
  });

  it('V2-6: returns 503 voice-unavailable when nothing is configured', async () => {
    const res = await (await client(withoutTranscriber)).postForm(URL_TRANSCRIBE, validForm());
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ type: 'voice-unavailable' });
  });

  it('V2-9: requires login', async () => {
    expect((await withTranscriber.client().postForm(URL_TRANSCRIBE, validForm())).status).toBe(401);
  });

  it('V2-10: rejects a request from another origin', async () => {
    const c = await client();
    const res = await c.request('POST', URL_TRANSCRIBE, { form: validForm(), headers: { origin: 'https://evil.example' } });
    expect(res.status).toBe(403);
    expect(received).toHaveLength(0);
  });
});

// 保存しない・ログに出さない・失敗の扱い・回数制限(US2)
describe('voice transcription safety (051)', () => {
  const SECRET_TEXT = 'ひみつの はなし 12345';

  async function rowCounts(ctx = withTranscriber): Promise<Record<string, number>> {
    const tables = await ctx.deps.db.execute<{ table_name: string }>(
      sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    const counts: Record<string, number> = {};
    for (const { table_name: name } of tables.rows) {
      // 回数制限の行と、セッションの更新は、この機能の保存ではない
      if (name === 'rate_limits' || name === 'sessions') continue;
      const result = await ctx.deps.db.execute<{ n: string }>(sql.raw(`SELECT count(*)::text AS n FROM "${name}"`));
      counts[name] = Number(result.rows[0]?.n);
    }
    return counts;
  }

  it('V2-S1: neither the recognised text nor the audio is written to the log or the database', async () => {
    const ctx = buildTestContext({ transcriber: { transcribe: () => Promise.resolve(SECRET_TEXT) } });
    const c = await client(ctx);
    const before = await rowCounts(ctx);
    ctx.logs.length = 0;
    const res = await c.postForm(URL_TRANSCRIBE, validForm());
    expect(await res.json()).toEqual({ text: SECRET_TEXT });
    expect(ctx.logs.length).toBeGreaterThan(0);
    expect(ctx.logs.filter((line) => line.includes(SECRET_TEXT) || line.includes('ひみつ'))).toEqual([]);
    expect(await rowCounts(ctx)).toEqual(before);
  });

  it('V2-7 and V2-S5: a recognition failure returns 500 transcription-failed and logs only the error name and code', async () => {
    for (const code of ['exit-code', 'timeout', 'output-too-large'] as const) {
      const ctx = buildTestContext({ transcriber: { transcribe: () => Promise.reject(new TranscriptionError(code)) } });
      const c = await client(ctx);
      ctx.logs.length = 0;
      const res = await c.postForm(URL_TRANSCRIBE, validForm());
      expect(res.status).toBe(500);
      expect(await res.json()).toMatchObject({ type: 'transcription-failed', title: '文字にできませんでした' });
      const failed = ctx.logs.map((line) => JSON.parse(line) as Record<string, unknown>).find((l) => l.event === 'voice-transcription-failed');
      expect(failed).toMatchObject({ level: 'error', errorName: 'TranscriptionError', errorCode: code });
      expect(Object.keys(failed ?? {}).sort()).toEqual(['errorCode', 'errorName', 'event', 'level', 'time']);
      await resetDb();
    }
  });

  it('V2-8: the 61st request in an hour for the same user is 429', async () => {
    const ctx = buildTestContext({ now: () => new Date('2026-12-28T10:00:00Z'), transcriber: fake });
    const c = await client(ctx);
    for (let i = 0; i < 60; i++) {
      expect((await c.postForm(URL_TRANSCRIBE, validForm(0.5))).status).toBe(200);
    }
    const res = await c.postForm(URL_TRANSCRIBE, validForm(0.5));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ type: 'too-many-requests' });
    // 別の利用者には影響しない
    const other = await loginAs(ctx, await createUser(ctx, { handle: 'carol' }));
    expect((await other.postForm(URL_TRANSCRIBE, validForm(0.5))).status).toBe(200);
  });
});
