import { VOICE_MAX_SECONDS, VOICE_SAMPLE_RATE } from '@diary/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildWav } from '../../src/voice/wav.ts';
import type { Transcriber } from '../../src/voice/transcriber.ts';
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
