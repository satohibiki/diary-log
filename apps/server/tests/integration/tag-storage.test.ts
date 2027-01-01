// 022: タグの保存形式(content_enc の JSON の tags)。data-model.md、research.md §1・§3、plan.md T1
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary, readStored, type DiaryEntry } from '../../src/diaries/repository.ts';
import { aad } from '../../src/platform/crypto.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

const SECRET = 'ひみつの タグ';
const TAGS = ['旅行', 'Travel'];

const decryptContent = (row: { id: string; contentEnc: Buffer; keyVersion: number }) =>
  ctx.deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.content', row.id)).toString('utf8');

/** 任意の内容の JSON で行を直接作る(022 より前・008 より前の形式や不正な形式を作るため) */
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

async function entries(): Promise<Record<'picture' | 'text' | 'line', DiaryEntry>> {
  return {
    picture: { content: { style: 'picture', body: 'え', weather: 'sunny' }, image: await makeImage('webp') },
    text: { content: { style: 'text', body: 'ぶん', weather: 'cloudy' }, image: null },
    line: { content: { style: 'line', body: 'いち' }, image: null },
  };
}

describe('tag storage', () => {
  it('stores tags inside the encrypted JSON for every style and reads them back', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const all = await entries();
    let day = 1;
    for (const style of ['picture', 'text', 'line'] as const) {
      for (const tags of [TAGS, []]) {
        const date = `2026-11-${String(day++).padStart(2, '0')}`;
        const row = await insertDiary(ctx.deps, alice.id, date, all[style], false, tags);
        const json = JSON.parse(decryptContent(row)) as Record<string, unknown>;
        expect(json.tags).toEqual(tags);
        expect('tags' in json).toBe(true);
        expect(readStored(ctx.deps, row)).toEqual({ content: all[style].content, favorite: false, tags, draft: false });
      }
    }
  });

  it('has no plaintext tag in the row columns or in content_enc (T1)', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertDiary(ctx.deps, alice.id, '2026-11-02', { content: { style: 'line', body: 'いち' }, image: null }, false, [SECRET.replace(' ', '')]);
    const [stored] = await ctx.deps.db.select().from(diaries).where(eq(diaries.id, row.id));
    expect(Object.keys(stored ?? {}).filter((k) => /tag/i.test(k))).toEqual([]);
    for (const [key, value] of Object.entries(stored ?? {})) {
      if (key === 'diaryDate') continue;
      const bytes = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
      expect(bytes.includes(Buffer.from(SECRET.replace(' ', ''), 'utf8'))).toBe(false);
    }
  });

  it('reads pre-022, pre-010 and pre-008 rows as tags: [] without rewriting them (FR-023)', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const pre022 = await insertRaw(alice, '2026-11-01', { style: 'text', body: 'ぶん', weather: 'cloudy', favorite: 1 }, null);
    const pre010 = await insertRaw(alice, '2026-11-02', { style: 'picture', body: 'え', weather: 'sunny' }, await makeImage('webp'));
    const pre008 = await insertRaw(alice, '2026-11-03', { body: 'むかし', weather: 'rainy' }, await makeImage('webp'));
    const before = new Map<string, Buffer>();
    for (const row of [pre022, pre010, pre008]) before.set(row.id, Buffer.from(row.contentEnc));

    expect(readStored(ctx.deps, pre022)).toEqual({ content: { style: 'text', body: 'ぶん', weather: 'cloudy' }, favorite: true, tags: [], draft: false });
    expect(readStored(ctx.deps, pre010)).toEqual({ content: { style: 'picture', body: 'え', weather: 'sunny' }, favorite: false, tags: [], draft: false });
    expect(readStored(ctx.deps, pre008)).toEqual({ content: { style: 'picture', body: 'むかし', weather: 'rainy' }, favorite: false, tags: [], draft: false });

    const after = await ctx.deps.db.select().from(diaries);
    expect(after).toHaveLength(3);
    for (const row of after) expect(row.contentEnc.equals(before.get(row.id) ?? Buffer.alloc(0))).toBe(true);
  });

  it.each([
    ['tags is a string', { style: 'text', body: SECRET, weather: 'sunny', favorite: 0, tags: '旅行' }],
    ['tags contains a number', { style: 'text', body: SECRET, weather: 'sunny', favorite: 0, tags: [1] }],
    ['tags is null', { style: 'text', body: SECRET, weather: 'sunny', favorite: 0, tags: null }],
    ['tags without style', { body: SECRET, weather: 'sunny', tags: ['旅行'] }],
  ])('throws a fixed message without the content when %s', async (_name, json) => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertRaw(alice, '2026-11-01', json, null);
    let caught: unknown;
    try {
      readStored(ctx.deps, row);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe('保存されている日記の内容が不正です');
    expect(String((caught as Error).stack)).not.toContain(SECRET);
  });
});
