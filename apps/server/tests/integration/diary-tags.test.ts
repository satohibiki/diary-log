// 022: 日記の作成・編集のタグ。contracts/api.md の POST・PUT /me/diaries、research.md §10、plan.md T12・T15
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { readImage, readStored } from '../../src/diaries/repository.ts';
import { aad } from '../../src/platform/crypto.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, loginAs, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2026-12-31T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

type Problem = { errors?: { field: string; code: string }[] };

async function signedIn(handle = 'alice') {
  const user = await createUser(ctx, { handle });
  return { user, client: await loginAs(ctx, user) };
}

const create = async (client: TestClient, date: string, tags?: string, fields: Parameters<typeof diaryForm>[0] = {}) =>
  client.postForm(
    '/api/v1/me/diaries',
    await diaryForm({ date, style: 'text', body: 'ほんぶん', weather: 'sunny', image: null, ...(tags === undefined ? {} : { tags }), ...fields }),
  );

const edit = async (client: TestClient, date: string, tags?: string, fields: Parameters<typeof diaryForm>[0] = {}) =>
  client.putForm(
    `/api/v1/me/diaries/${date}`,
    await diaryForm({ style: 'text', body: 'へんしゅう', weather: 'sunny', image: null, ...(tags === undefined ? {} : { tags }), ...fields }),
  );

const storedTags = async (userId: string, date: string) => {
  const rows = await ctx.deps.db.select().from(diaries).where(eq(diaries.userId, userId));
  const target = rows.find((r) => r.diaryDate === date);
  if (!target) throw new Error('日記がありません');
  return readStored(ctx.deps, target).tags;
};

describe('POST /me/diaries with tags', () => {
  it('saves the tags in the given order and returns them (US1-1)', async () => {
    const { client } = await signedIn();
    const res = await create(client, '2026-11-01', '["旅行","家族"]');
    expect(res.status).toBe(201);
    expect(((await res.json()) as { tags: string[] }).tags).toEqual(['旅行', '家族']);
    const view = (await (await client.get('/api/v1/users/alice/diaries/2026-11-01')).json()) as { tags: string[] };
    expect(view.tags).toEqual(['旅行', '家族']);
  });

  it('creates a diary without tags when the field is omitted', async () => {
    const { client } = await signedIn();
    const res = await create(client, '2026-11-01');
    expect(((await res.json()) as { tags: string[] }).tags).toEqual([]);
  });

  it('normalizes the tags: NFKC and leading # (US1-3, US1-7)', async () => {
    const { client } = await signedIn();
    const res = await create(client, '2026-11-01', '["ｔｒａｖｅｌ","#旅行"]');
    expect(res.status).toBe(201);
    expect(((await res.json()) as { tags: string[] }).tags).toEqual(['travel', '旅行']);
  });

  it('keeps <script> as an ordinary string (US1-11)', async () => {
    const { client } = await signedIn();
    const res = await create(client, '2026-11-01', '["<script>"]');
    expect(((await res.json()) as { tags: string[] }).tags).toEqual(['<script>']);
  });

  it.each([
    ['not JSON', '旅行', 'invalid'],
    ['not an array', '{"a":1}', 'invalid'],
    ['contains a number', '[1]', 'invalid'],
    ['11 tags', JSON.stringify(Array.from({ length: 11 }, (_, i) => `t${String(i)}`)), 'too_many'],
    ['21 graphemes (never truncated)', JSON.stringify(['あ'.repeat(21)]), 'too_long'],
    ['only #', '["#"]', 'empty'],
    ['contains a space', '["a b"]', 'invalid_character'],
    ['duplicate by case', '["Travel","travel"]', 'duplicate'],
  ])('rejects %s with 422 and saves nothing', async (_name, tags, code) => {
    const { user, client } = await signedIn();
    const res = await create(client, '2026-11-01', tags);
    expect(res.status).toBe(422);
    const text = await res.text();
    expect((JSON.parse(text) as Problem).errors).toEqual([{ field: 'tags', code }]);
    expect(text).not.toContain('旅行');
    expect(text).not.toContain('あああ');
    expect(await ctx.deps.db.select().from(diaries).where(eq(diaries.userId, user.id))).toHaveLength(0);
  });
});

describe('PUT /me/diaries/:date with tags', () => {
  it('replaces the tags (US1-2) and removes all with []', async () => {
    const { user, client } = await signedIn();
    await create(client, '2026-11-01', '["旅行","家族"]');
    const res = await edit(client, '2026-11-01', '["旅行"]');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { tags: string[] }).tags).toEqual(['旅行']);
    expect(await storedTags(user.id, '2026-11-01')).toEqual(['旅行']);
    const cleared = await edit(client, '2026-11-01', '[]');
    expect(((await cleared.json()) as { tags: string[] }).tags).toEqual([]);
  });

  it('keeps the saved tags when the field is omitted (T12)', async () => {
    const { user, client } = await signedIn();
    await create(client, '2026-11-01', '["旅行","家族"]');
    const res = await edit(client, '2026-11-01');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { tags: string[] }).tags).toEqual(['旅行', '家族']);
    expect(await storedTags(user.id, '2026-11-01')).toEqual(['旅行', '家族']);
  });

  it('keeps the tags when the style changes from picture to text (discardImage)', async () => {
    const { user, client } = await signedIn();
    await createDiary(client, '2026-11-01', 'え', ['旅行']);
    const res = await edit(client, '2026-11-01', undefined, { discardImage: 'true' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { tags: string[] }).tags).toEqual(['旅行']);
    expect(await storedTags(user.id, '2026-11-01')).toEqual(['旅行']);
  });

  it('rejects invalid tags with 422 and keeps the saved diary', async () => {
    const { user, client } = await signedIn();
    await create(client, '2026-11-01', '["旅行"]');
    const res = await edit(client, '2026-11-01', '["a b"]');
    expect(res.status).toBe(422);
    expect(((await res.json()) as Problem).errors).toEqual([{ field: 'tags', code: 'invalid_character' }]);
    expect(await storedTags(user.id, '2026-11-01')).toEqual(['旅行']);
  });

  it('keeps the order 404 → validation: a missing diary is 404 even with invalid tags', async () => {
    const { client } = await signedIn();
    expect((await edit(client, '2026-11-02', '[1]')).status).toBe(404);
  });
});

describe('favorite does not change tags', () => {
  it('keeps the tags on register and unregister', async () => {
    const { user, client } = await signedIn();
    await create(client, '2026-11-01', '["旅行","家族"]');
    for (const favorite of [true, false]) {
      expect((await client.put('/api/v1/me/diaries/2026-11-01/favorite', { favorite })).status).toBe(200);
      expect(await storedTags(user.id, '2026-11-01')).toEqual(['旅行', '家族']);
    }
  });
});

describe('editing diaries saved in older formats', () => {
  async function insertRaw(user: TestUser, date: string, json: unknown, image: Buffer | null) {
    const id = randomUUID();
    const content = ctx.deps.cipher.encrypt(Buffer.from(JSON.stringify(json)), aad('diary.content', id));
    const imageEnc = image ? ctx.deps.cipher.encrypt(image, aad('diary.image', id)).ciphertext : null;
    await ctx.deps.db.insert(diaries).values({ id, userId: user.id, diaryDate: date, contentEnc: content.ciphertext, imageEnc, keyVersion: content.keyVersion });
  }

  it('reseals a pre-008 row and a pre-022 row in the current format when tags are added', async () => {
    const { user, client } = await signedIn();
    const image = await makeImage('webp');
    await insertRaw(user, '2026-11-01', { body: 'むかし', weather: 'rainy' }, image);
    await insertRaw(user, '2026-11-02', { style: 'picture', body: 'まえ', weather: 'sunny', favorite: 1 }, image);
    await insertRaw(user, '2026-11-03', { style: 'text', body: 'ぶん', weather: 'cloudy', favorite: 0 }, null);

    const form1 = await diaryForm({ style: 'picture', body: 'むかし', weather: 'rainy', image: null, tags: '["旅行"]' });
    expect((await client.putForm('/api/v1/me/diaries/2026-11-01', form1)).status).toBe(200);
    const form2 = await diaryForm({ style: 'picture', body: 'まえ', weather: 'sunny', image: null, tags: '["家族"]' });
    expect((await client.putForm('/api/v1/me/diaries/2026-11-02', form2)).status).toBe(200);
    expect((await edit(client, '2026-11-03', '["海"]', { body: 'ぶん', weather: 'cloudy' })).status).toBe(200);

    const rows = await ctx.deps.db.select().from(diaries).where(eq(diaries.userId, user.id));
    const byDate = new Map(rows.map((r) => [r.diaryDate, r]));
    const [r1, r2, r3] = ['2026-11-01', '2026-11-02', '2026-11-03'].map((d) => byDate.get(d));
    if (!r1 || !r2 || !r3) throw new Error('行がありません');
    expect(readStored(ctx.deps, r1)).toEqual({ content: { style: 'picture', body: 'むかし', weather: 'rainy' }, favorite: false, tags: ['旅行'], draft: false });
    expect(readStored(ctx.deps, r2)).toEqual({ content: { style: 'picture', body: 'まえ', weather: 'sunny' }, favorite: true, tags: ['家族'], draft: false });
    expect(readStored(ctx.deps, r3)).toEqual({ content: { style: 'text', body: 'ぶん', weather: 'cloudy' }, favorite: false, tags: ['海'], draft: false });
    expect(readImage(ctx.deps, r1).equals(image)).toBe(true);
    expect(readImage(ctx.deps, r2).equals(image)).toBe(true);
    expect(JSON.parse(ctx.deps.cipher.decrypt(r1.contentEnc, r1.keyVersion, aad('diary.content', r1.id)).toString('utf8'))).toHaveProperty('style', 'picture');
  });
});

describe('concurrency (T15)', () => {
  it('keeps both the tags and the favorite when an edit and a favorite are sent at the same time', async () => {
    const { user, client } = await signedIn();
    for (let i = 0; i < 20; i++) {
      const date = `2026-10-${String(i + 1).padStart(2, '0')}`;
      await create(client, date, '["もと"]');
      const [editRes, favRes] = await Promise.all([
        edit(client, date, `["へんこう${String(i)}"]`),
        client.put(`/api/v1/me/diaries/${date}/favorite`, { favorite: true }),
      ]);
      expect(editRes.status).toBe(200);
      expect(favRes.status).toBe(200);
      const view = (await (await client.get(`/api/v1/users/${user.handle}/diaries/${date}`)).json()) as { tags: string[]; favorite: boolean };
      expect(view.tags).toEqual([`へんこう${String(i)}`]);
      expect(view.favorite).toBe(true);
    }
  });
});
