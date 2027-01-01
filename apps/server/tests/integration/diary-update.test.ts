import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { aad, createCipherBox } from '../../src/platform/crypto.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { loadConfig } from '../../src/platform/config.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

async function setup() {
  const alice = await createUser(ctx, { handle: 'alice' });
  const bob = await createUser(ctx, { handle: 'bobby' });
  const a = await loginAs(ctx, alice);
  const b = await loginAs(ctx, bob);
  await createDiary(a, '2026-11-01', 'もとの ぶんしょう');
  return { a, b };
}

describe('PUT /me/diaries/:date', () => {
  it('updates body and weather and keeps the image when none is sent', async () => {
    const { a } = await setup();
    const before = await (await a.get('/api/v1/users/alice/diaries/2026-11-01/image')).arrayBuffer();
    const res = await a.putForm('/api/v1/me/diaries/2026-11-01', await diaryForm({ body: 'かきなおし', weather: 'rainy', image: null }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ body: 'かきなおし', weather: 'rainy' });
    const after = await (await a.get('/api/v1/users/alice/diaries/2026-11-01/image')).arrayBuffer();
    expect(Buffer.from(after).equals(Buffer.from(before))).toBe(true);
  });

  it('returns favorite: false for an updated diary (010)', async () => {
    const { a } = await setup();
    const res = await a.putForm('/api/v1/me/diaries/2026-11-01', await diaryForm({ body: 'かきなおし', weather: 'rainy', image: null }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as Record<string, unknown>).favorite).toBe(false);
  });

  it('returns tags: [] for an updated diary without tags (022)', async () => {
    const { a } = await setup();
    const res = await a.putForm('/api/v1/me/diaries/2026-11-01', await diaryForm({ body: 'かきなおし', weather: 'rainy', image: null }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as Record<string, unknown>).tags).toEqual([]);
  });

  it('replaces the image when one is sent', async () => {
    const { a } = await setup();
    await a.putForm('/api/v1/me/diaries/2026-11-01', await diaryForm({ body: 'x', weather: 'sunny', image: await makeImage('png', 300, 100) }));
    const img = Buffer.from(await (await a.get('/api/v1/users/alice/diaries/2026-11-01/image')).arrayBuffer());
    expect((await sharp(img).metadata()).width).toBe(300);
  });

  it('returns 404 for a date without a diary and for other users', async () => {
    const { a, b } = await setup();
    expect((await a.putForm('/api/v1/me/diaries/2026-10-01', await diaryForm({ body: 'x', weather: 'sunny', image: null }))).status).toBe(404);
    expect((await b.putForm('/api/v1/me/diaries/2026-11-01', await diaryForm({ body: 'x', weather: 'sunny', image: null }))).status).toBe(404);
    expect(await (await a.get('/api/v1/users/alice/diaries/2026-11-01')).json()).toMatchObject({ body: 'もとの ぶんしょう' });
  });
});

describe('DELETE /me/diaries/:date', () => {
  it('deletes the diary and its image', async () => {
    const { a } = await setup();
    expect((await a.delete('/api/v1/me/diaries/2026-11-01')).status).toBe(204);
    expect((await a.get('/api/v1/users/alice/diaries/2026-11-01')).status).toBe(404);
    expect((await a.get('/api/v1/users/alice/diaries/2026-11-01/image')).status).toBe(404);
  });

  it('returns 404 when another user tries to delete it', async () => {
    const { a, b } = await setup();
    expect((await b.delete('/api/v1/me/diaries/2026-11-01')).status).toBe(404);
    expect((await a.get('/api/v1/users/alice/diaries/2026-11-01')).status).toBe(200);
  });
});

// 008: スタイルの変更(contracts/api.md の PUT、FR-015、FR-015a)
describe('PUT /me/diaries/:date with styles', () => {
  type Problem = { errors: { field: string; code: string }[] };
  const put = async (client: TestClient, fields: Parameters<typeof diaryForm>[0]) =>
    client.putForm('/api/v1/me/diaries/2026-11-01', await diaryForm({ image: null, ...fields }));
  const stored = async () => {
    const [row] = await ctx.deps.db.select().from(diaries);
    if (!row) throw new Error('日記がありません');
    return row;
  };
  const imageOf = async (client: TestClient) => client.get('/api/v1/users/alice/diaries/2026-11-01/image');
  const post = async (client: TestClient, fields: Parameters<typeof diaryForm>[0]) => {
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-01', image: null, ...fields }));
    expect(res.status).toBe(201);
  };

  it.each(['text', 'line'])('requires discardImage=true to change a picture diary to %s and changes nothing without it', async (style) => {
    const { a } = await setup();
    const before = await stored();
    const res = await put(a, { style, body: 'かえる', weather: 'sunny' });
    expect(res.status).toBe(422);
    expect(((await res.json()) as Problem).errors).toContainEqual({ field: 'image', code: 'discard_required' });
    const after = await stored();
    expect(Buffer.compare(after.contentEnc, before.contentEnc)).toBe(0);
    expect(Buffer.compare(after.imageEnc ?? Buffer.alloc(0), before.imageEnc ?? Buffer.alloc(1))).toBe(0);
  });

  it.each(['text', 'line'])('deletes the image when a picture diary becomes %s with discardImage=true (US5-3)', async (style) => {
    const { a } = await setup();
    const res = await put(a, { style, body: 'かえた', weather: 'sunny', discardImage: 'true' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ style, body: 'かえた', imageUrl: null });
    expect((await stored()).imageEnc).toBeNull();
    expect((await imageOf(a)).status).toBe(404);
  });

  it.each([`a\nb`, 'あ'.repeat(51)])('rejects an invalid one line body when changing to line and keeps everything (US5-7)', async (body) => {
    const { a } = await setup();
    const before = await stored();
    const res = await put(a, { style: 'line', body, discardImage: 'true' });
    expect(res.status).toBe(422);
    const after = await stored();
    expect(Buffer.compare(after.contentEnc, before.contentEnc)).toBe(0);
    expect(after.imageEnc).not.toBeNull();
    expect((await imageOf(a)).status).toBe(200);
  });

  it.each(['text', 'line'])('requires an image to change a %s diary to a picture diary (US5-6)', async (style) => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const a = await loginAs(ctx, alice);
    await post(a, { style, body: 'もと', weather: 'cloudy' });
    const missing = await put(a, { style: 'picture', body: 'え', weather: 'sunny' });
    expect(missing.status).toBe(422);
    expect(((await missing.json()) as Problem).errors).toContainEqual({ field: 'image', code: 'required' });
    expect((await stored()).imageEnc).toBeNull();
    const ok = await put(a, { style: 'picture', body: 'え', weather: 'sunny', image: await makeImage('png', 120, 90) });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ style: 'picture' });
    expect((await sharp(Buffer.from(await (await imageOf(a)).arrayBuffer())).metadata()).width).toBe(120);
  });

  it('requires weather to change a one line diary without weather to text (US5-8)', async () => {
    const a = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await post(a, { style: 'line', body: 'いち' });
    const res = await put(a, { style: 'text', body: 'いち' });
    expect(res.status).toBe(422);
    expect(((await res.json()) as Problem).errors.map((e) => e.field)).toContain('weather');
  });

  it.each(['text', 'line'])('rejects an image sent with a %s update', async (style) => {
    const a = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await post(a, { style: 'text', body: 'ぶん', weather: 'sunny' });
    const res = await put(a, { style, body: 'ぶん', weather: 'sunny', image: Buffer.from('not an image') });
    expect(res.status).toBe(422);
    expect(((await res.json()) as Problem).errors).toContainEqual({ field: 'image', code: 'not_allowed' });
  });

  it('keeps the image of a picture diary updated without an image and writes the style', async () => {
    const { a } = await setup();
    const before = Buffer.from(await (await imageOf(a)).arrayBuffer());
    const res = await put(a, { style: 'picture', body: 'ぶんだけ', weather: 'rainy' });
    expect(res.status).toBe(200);
    expect(Buffer.compare(Buffer.from(await (await imageOf(a)).arrayBuffer()), before)).toBe(0);
    const row = await stored();
    const json = JSON.parse(ctx.deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.content', row.id)).toString('utf8')) as unknown;
    expect(json).toEqual({ style: 'picture', body: 'ぶんだけ', weather: 'rainy', favorite: 0, tags: [], draft: 0 });
  });

  it('ignores discardImage=true when no image is deleted', async () => {
    const { a } = await setup();
    const res = await put(a, { style: 'picture', body: 'ぶん', weather: 'sunny', discardImage: 'true' });
    expect(res.status).toBe(200);
    expect((await imageOf(a)).status).toBe(200);
  });

  // 監査 M1: key_version は内容と画像で共有する。鍵を切り替えた後に文章だけを更新しても、画像は新しい鍵で読める
  it('re-encrypts the kept image with the active key after key rotation', async () => {
    const { a } = await setup();
    const before = Buffer.from(await (await imageOf(a)).arrayBuffer());
    const config = loadConfig(process.env);
    const oldKey = config.encryptionKeys.get(config.activeKeyVersion);
    if (!oldKey) throw new Error('鍵がありません');
    const newKey = randomBytes(32);
    const rotated = buildTestContext({
      cipher: createCipherBox(new Map([[config.activeKeyVersion, oldKey], [config.activeKeyVersion + 1, newKey]]), config.activeKeyVersion + 1),
    });
    const [owner] = await rotated.deps.db.select({ userId: diaries.userId }).from(diaries).where(eq(diaries.diaryDate, '2026-11-01'));
    const client = await loginAs(rotated, { id: owner?.userId ?? '', handle: 'alice', email: 'alice@example.com' });
    const res = await client.putForm('/api/v1/me/diaries/2026-11-01', await diaryForm({ style: 'picture', body: 'あたらしい かぎ', weather: 'sunny', image: null }));
    expect(res.status).toBe(200);

    const row = await stored();
    expect(row.keyVersion).toBe(config.activeKeyVersion + 1);
    const onlyNewKey = createCipherBox(new Map([[config.activeKeyVersion + 1, newKey]]), config.activeKeyVersion + 1);
    expect(Buffer.compare(onlyNewKey.decrypt(row.imageEnc ?? Buffer.alloc(0), row.keyVersion, aad('diary.image', row.id)), before)).toBe(0);
    const image = await client.get('/api/v1/users/alice/diaries/2026-11-01/image');
    expect(Buffer.compare(Buffer.from(await image.arrayBuffer()), before)).toBe(0);
  });
});

