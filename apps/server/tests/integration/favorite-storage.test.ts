// 010: お気に入りの印の保存形式(content_enc の JSON の favorite)。data-model.md、research.md §1〜§3、plan.md T1・T2
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary, readStored, type DiaryEntry } from '../../src/diaries/repository.ts';
import { aad } from '../../src/platform/crypto.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { makeImage } from '../helpers/images.ts';
import { strFromU8, unzipSync } from 'fflate';
import { createUser, loginAs, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

const SECRET = 'ひみつの おきにいり';

const decryptContent = (row: { id: string; contentEnc: Buffer; keyVersion: number }) =>
  ctx.deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.content', row.id)).toString('utf8');

/** 任意の内容の JSON で行を直接作る(010 より前・008 より前の形式や不正な形式を作るため) */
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

describe('favorite storage', () => {
  it('stores favorite as 0 / 1 inside the encrypted JSON for every style, and reads it back', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const all = await entries();
    let day = 1;
    for (const style of ['picture', 'text', 'line'] as const) {
      for (const favorite of [false, true]) {
        const date = `2026-11-${String(day++).padStart(2, '0')}`;
        const row = await insertDiary(ctx.deps, alice.id, date, all[style], favorite, []);
        const json = JSON.parse(decryptContent(row)) as Record<string, unknown>;
        expect(json.favorite).toBe(favorite ? 1 : 0);
        expect('favorite' in json).toBe(true);
        expect(readStored(ctx.deps, row)).toEqual({ content: all[style].content, favorite, tags: [], draft: false });
      }
    }
  });

  it('keeps the ciphertext length the same regardless of favorite (T2)', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const all = await entries();
    for (const style of ['picture', 'text', 'line'] as const) {
      const off = await insertDiary(ctx.deps, alice.id, style === 'picture' ? '2026-11-01' : style === 'text' ? '2026-11-02' : '2026-11-03', all[style], false, []);
      const on = await insertDiary(ctx.deps, alice.id, style === 'picture' ? '2026-12-01' : style === 'text' ? '2026-12-02' : '2026-12-03', all[style], true, []);
      expect(on.contentEnc.length).toBe(off.contentEnc.length);
    }
  });

  it('has no plaintext column that shows favorite, and no plaintext "favorite" in content_enc (T1)', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertDiary(ctx.deps, alice.id, '2026-11-02', { content: { style: 'line', body: SECRET }, image: null }, true, []);
    const [stored] = await ctx.deps.db.select().from(diaries).where(eq(diaries.id, row.id));
    expect(Object.keys(stored ?? {}).filter((k) => /fav/i.test(k))).toEqual([]);
    for (const [key, value] of Object.entries(stored ?? {})) {
      if (key === 'diaryDate') continue;
      const plain = Buffer.isBuffer(value) ? value.toString('latin1') : String(value);
      expect(plain).not.toContain('favorite');
    }
  });

  it('reads pre-010 and pre-008 rows as not favorite without rewriting them (FR-011)', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const pre010 = await insertRaw(alice, '2026-11-01', { style: 'text', body: 'ぶん', weather: 'cloudy' }, null);
    const pre010Picture = await insertRaw(alice, '2026-11-02', { style: 'picture', body: 'え', weather: 'sunny' }, await makeImage('webp'));
    const pre008 = await insertRaw(alice, '2026-11-03', { body: 'むかし', weather: 'rainy' }, await makeImage('webp'));
    const before = new Map<string, Buffer>();
    for (const row of [pre010, pre010Picture, pre008]) before.set(row.id, Buffer.from(row.contentEnc));

    expect(readStored(ctx.deps, pre010)).toEqual({ content: { style: 'text', body: 'ぶん', weather: 'cloudy' }, favorite: false, tags: [], draft: false });
    expect(readStored(ctx.deps, pre010Picture)).toEqual({ content: { style: 'picture', body: 'え', weather: 'sunny' }, favorite: false, tags: [], draft: false });
    expect(readStored(ctx.deps, pre008)).toEqual({ content: { style: 'picture', body: 'むかし', weather: 'rainy' }, favorite: false, tags: [], draft: false });

    const after = await ctx.deps.db.select().from(diaries);
    expect(after).toHaveLength(3);
    for (const row of after) expect(row.contentEnc.equals(before.get(row.id) ?? Buffer.alloc(0))).toBe(true);
  });

  // 010 FR-010・FR-011: 010 より前・008 より前の行もエクスポートでは favorite: false になる
  it('exports pre-010 and pre-008 rows with favorite: false', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await insertRaw(alice, '2026-11-01', { style: 'text', body: 'ぶん', weather: 'cloudy' }, null);
    await insertRaw(alice, '2026-11-02', { body: 'むかし', weather: 'rainy' }, await makeImage('webp'));
    const files = unzipSync(new Uint8Array(await (await (await loginAs(ctx, alice)).get('/api/v1/me/export')).arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as { diaries: { date: string; favorite: boolean; style: string }[] };
    expect(manifest.diaries.map((d) => [d.date, d.style, d.favorite])).toEqual([
      ['2026-11-01', 'text', false],
      ['2026-11-02', 'picture', false],
    ]);
  });

  it.each([
    ['favorite is true', { style: 'text', body: SECRET, weather: 'sunny', favorite: true }],
    ['favorite is "1"', { style: 'text', body: SECRET, weather: 'sunny', favorite: '1' }],
    ['favorite is null', { style: 'text', body: SECRET, weather: 'sunny', favorite: null }],
    ['favorite is 2', { style: 'text', body: SECRET, weather: 'sunny', favorite: 2 }],
    ['favorite without style', { body: SECRET, weather: 'sunny', favorite: 1 }],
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
