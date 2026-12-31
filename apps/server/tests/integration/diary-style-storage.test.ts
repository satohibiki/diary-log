// 008: 内容の JSON(スタイル・文章・天気)の保存形式と、スタイルと画像の有無の整合(data-model.md、research.md §4)
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary, readStored, toDiary } from '../../src/diaries/repository.ts';
import { aad } from '../../src/platform/crypto.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, loginAs, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

const SECRET = 'ひみつの いちぎょう';
const author = { handle: 'alice', nickname: 'alice', hasAvatar: false };

const decryptContent = (row: { id: string; contentEnc: Buffer; keyVersion: number }) =>
  ctx.deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.content', row.id)).toString('utf8');

/** 任意の内容の JSON と画像で行を直接作る(不整合のある行や旧形式の行を作るため) */
async function insertRaw(user: TestUser, date: string, json: unknown, image: Buffer | null) {
  const id = randomUUID();
  const content = ctx.deps.cipher.encrypt(Buffer.from(JSON.stringify(json)), aad('diary.content', id));
  const imageEnc = image ? ctx.deps.cipher.encrypt(image, aad('diary.image', id)).ciphertext : null;
  const [row] = await ctx.deps.db
    .insert(diaries)
    .values({ id, userId: user.id, diaryDate: date, contentEnc: content.ciphertext, imageEnc, keyVersion: content.keyVersion })
    .returning();
  if (!row) throw new Error('行を作れませんでした');
  return row;
}

describe('diary style storage', () => {
  it('stores and reads each style with or without an image', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const text = await insertDiary(ctx.deps, alice.id, '2026-11-01', { content: { style: 'text', body: 'ぶん', weather: 'cloudy' }, image: null }, false, []);
    const line = await insertDiary(ctx.deps, alice.id, '2026-11-02', { content: { style: 'line', body: SECRET }, image: null }, false, []);
    const picture = await insertDiary(ctx.deps, alice.id, '2026-11-03', {
      content: { style: 'picture', body: 'え', weather: 'sunny' },
      image: await makeImage('webp'),
    }, false, []);

    expect(text.imageEnc).toBeNull();
    expect(line.imageEnc).toBeNull();
    expect(picture.imageEnc).toBeInstanceOf(Buffer);
    expect(readStored(ctx.deps, text)).toEqual({ content: { style: 'text', body: 'ぶん', weather: 'cloudy' }, favorite: false, tags: [], draft: false });
    const lineStored = readStored(ctx.deps, line);
    expect(lineStored).toEqual({ content: { style: 'line', body: SECRET }, favorite: false, tags: [], draft: false });
    expect('weather' in lineStored.content).toBe(false);
    expect(readStored(ctx.deps, picture)).toEqual({ content: { style: 'picture', body: 'え', weather: 'sunny' }, favorite: false, tags: [], draft: false });
  });

  it('keeps the style only inside the encrypted content (FR-016)', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertDiary(ctx.deps, alice.id, '2026-11-02', { content: { style: 'line', body: SECRET }, image: null }, false, []);
    expect(JSON.parse(decryptContent(row))).toEqual({ style: 'line', body: SECRET, favorite: 0, tags: [], draft: 0 });
    expect(decryptContent(row)).toBe(JSON.stringify({ style: 'line', body: SECRET, favorite: 0, tags: [], draft: 0 }));
    const [stored] = await ctx.deps.db.select().from(diaries).where(eq(diaries.id, row.id));
    for (const value of Object.values(stored ?? {})) {
      const plain = Buffer.isBuffer(value) ? value.toString('latin1') : String(value);
      expect(plain).not.toContain('line');
    }
  });

  it('reads a legacy row with an image as a picture diary', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertRaw(alice, '2026-11-01', { body: 'むかし', weather: 'rainy' }, await makeImage('webp'));
    expect(readStored(ctx.deps, row)).toEqual({ content: { style: 'picture', body: 'むかし', weather: 'rainy' }, favorite: false, tags: [], draft: false });
  });

  it.each([
    ['picture without an image', { style: 'picture', body: SECRET, weather: 'sunny' }, false],
    ['text with an image', { style: 'text', body: SECRET, weather: 'sunny' }, true],
    ['line with an image', { style: 'line', body: SECRET }, true],
    ['legacy content without an image', { body: SECRET, weather: 'sunny' }, false],
    ['an unknown style', { style: 'photo', body: SECRET, weather: 'sunny' }, false],
    ['an empty body', { style: 'text', body: '', weather: 'sunny' }, false],
  ])('throws for %s without exposing the body', async (_name, json, withImage) => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertRaw(alice, '2026-11-01', json, withImage ? await makeImage('webp') : null);
    let caught: unknown;
    try {
      readStored(ctx.deps, row);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).not.toContain(SECRET);
    expect(String((caught as Error).stack)).not.toContain(SECRET);
  });

  it('returns a broken row as a server error and logs no body', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await insertRaw(alice, '2026-11-01', { style: 'picture', body: SECRET, weather: 'sunny' }, null);
    ctx.logs.length = 0;
    const res = await (await loginAs(ctx, alice)).get('/api/v1/users/alice/diaries/2026-11-01');
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain(SECRET);
    expect(ctx.logs.join('\n')).not.toContain(SECRET);
  });

  it('builds responses with style, weather and imageUrl per style', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const picture = await insertDiary(ctx.deps, alice.id, '2026-11-01', {
      content: { style: 'picture', body: 'え', weather: 'sunny' },
      image: await makeImage('webp'),
    }, false, []);
    const text = await insertDiary(ctx.deps, alice.id, '2026-11-02', { content: { style: 'text', body: 'ぶん', weather: 'cloudy' }, image: null }, false, []);
    const line = await insertDiary(ctx.deps, alice.id, '2026-11-03', { content: { style: 'line', body: 'いち' }, image: null }, false, []);

    const pictureDiary = toDiary(picture, readStored(ctx.deps, picture), author);
    expect(pictureDiary).toMatchObject({ style: 'picture', weather: 'sunny' });
    expect(typeof pictureDiary.imageUrl).toBe('string');
    expect(toDiary(text, readStored(ctx.deps, text), author)).toMatchObject({ style: 'text', weather: 'cloudy', imageUrl: null });
    expect(toDiary(line, readStored(ctx.deps, line), author)).toMatchObject({ style: 'line', body: 'いち', weather: null, imageUrl: null });
  });

  it('returns the same 404 as a missing diary for the image of a text diary', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await insertDiary(ctx.deps, alice.id, '2026-11-02', { content: { style: 'text', body: 'ぶん', weather: 'cloudy' }, image: null }, false, []);
    const a = await loginAs(ctx, alice);
    for (const [path, missing] of [
      ['/api/v1/users/alice/diaries/2026-11-02/image', '/api/v1/users/alice/diaries/2026-10-02/image'],
      ['/api/v1/me/diaries/2026-11-02/image', '/api/v1/me/diaries/2026-10-02/image'],
    ] as const) {
      const res = await a.get(path);
      const notFound = await a.get(missing);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe(await notFound.text());
    }
  });

  it('returns text and line diaries through the API with their style', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await insertDiary(ctx.deps, alice.id, '2026-11-03', { content: { style: 'line', body: 'いち' }, image: null }, false, []);
    const res = await (await loginAs(ctx, alice)).get('/api/v1/users/alice/diaries/2026-11-03');
    expect(await res.json()).toMatchObject({ style: 'line', body: 'いち', weather: null, imageUrl: null });
  });
});
