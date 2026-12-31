// 057: 下書きの状態(draft)の保存形式と、既存の形式の行の移行(research.md §2、data-model.md §1、FR-023)
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary, readStored } from '../../src/diaries/repository.ts';
import { setFavorite } from '../../src/diaries/service.ts';
import { aad } from '../../src/platform/crypto.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

const SECRET = 'ひみつの かきかけ';

const decryptContent = (row: { id: string; contentEnc: Buffer; keyVersion: number }) =>
  ctx.deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.content', row.id)).toString('utf8');

/** 任意の内容の JSON と画像で行を直接作る(旧形式の行・不正な行を作るため) */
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

describe('draft storage format (057)', () => {
  it.each([
    ['before 008 ({ body, weather })', { body: SECRET, weather: 'sunny' }],
    ['010-021 (favorite, no tags)', { style: 'picture', body: SECRET, weather: 'sunny', favorite: 1 }],
    ['022-056 (tags, no draft)', { style: 'picture', body: SECRET, weather: 'sunny', favorite: 0, tags: ['a'] }],
  ])('reads a %s row as published without changing the ciphertext', async (_name, json) => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertRaw(alice, '2026-11-01', json, await makeImage('webp'));
    const before = Buffer.from(row.contentEnc);
    const stored = readStored(ctx.deps, row);
    expect(stored.draft).toBe(false);
    expect(stored.content.body).toBe(SECRET);
    const [after] = await ctx.deps.db.select().from(diaries).where(eq(diaries.id, row.id));
    expect(after?.contentEnc.equals(before)).toBe(true);
  });

  it('always writes draft as 0 or 1, and the ciphertext length does not depend on the state', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const entry = { content: { style: 'text' as const, body: SECRET, weather: 'cloudy' as const }, image: null };
    const published = await insertDiary(ctx.deps, alice.id, '2026-11-01', entry, false, [], false);
    const draft = await insertDiary(ctx.deps, alice.id, '2026-11-02', entry, false, [], true);
    expect(JSON.parse(decryptContent(published))).toMatchObject({ draft: 0 });
    expect(JSON.parse(decryptContent(draft))).toMatchObject({ draft: 1 });
    expect(published.contentEnc.length).toBe(draft.contentEnc.length);
    expect(readStored(ctx.deps, published).draft).toBe(false);
    expect(readStored(ctx.deps, draft).draft).toBe(true);
  });

  it('defaults to published when draft is not given to insertDiary', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertDiary(ctx.deps, alice.id, '2026-11-01', { content: { style: 'line', body: SECRET }, image: null }, false, []);
    expect(decryptContent(row)).toBe(JSON.stringify({ style: 'line', body: SECRET, favorite: 0, tags: [], draft: 0 }));
  });

  it.each([
    ['2', { style: 'text', body: SECRET, weather: 'sunny', draft: 2 }],
    ['true', { style: 'text', body: SECRET, weather: 'sunny', draft: true }],
    ["'1'", { style: 'text', body: SECRET, weather: 'sunny', draft: '1' }],
    ['null', { style: 'text', body: SECRET, weather: 'sunny', draft: null }],
    ['a legacy row with draft', { body: SECRET, weather: 'sunny', draft: 0 }],
  ])('throws for an invalid draft (%s) without the content in the message', async (_name, json) => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertRaw(alice, '2026-11-01', json, 'style' in json ? null : await makeImage('webp'));
    let message = '';
    try {
      readStored(ctx.deps, row);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe('');
    expect(message).not.toContain(SECRET);
  });

  it('reads a draft picture diary without an image, but not a draft text diary with one', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const noImage = await insertRaw(alice, '2026-11-01', { style: 'picture', body: '', favorite: 0, tags: [], draft: 1 }, null);
    expect(readStored(ctx.deps, noImage)).toEqual({ content: { style: 'picture', body: '' }, favorite: false, tags: [], draft: true });
    const textWithImage = await insertRaw(alice, '2026-11-02', { style: 'text', body: SECRET, favorite: 0, tags: [], draft: 1 }, await makeImage('webp'));
    expect(() => readStored(ctx.deps, textWithImage)).toThrow();
  });

  it('still requires an image for a published picture diary', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const row = await insertRaw(alice, '2026-11-01', { style: 'picture', body: SECRET, weather: 'sunny', favorite: 0, tags: [], draft: 0 }, null);
    expect(() => readStored(ctx.deps, row)).toThrow();
  });

  it('keeps draft when toggling the favorite mark, and reseals old rows with draft 0', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const draft = await insertDiary(ctx.deps, alice.id, '2026-11-01', { content: { style: 'picture', body: SECRET }, image: null }, false, ['t'], true);
    await setFavorite(ctx.deps, alice.id, '2026-11-01', true);
    const [afterDraft] = await ctx.deps.db.select().from(diaries).where(eq(diaries.id, draft.id));
    if (!afterDraft) throw new Error('行がありません');
    expect(readStored(ctx.deps, afterDraft)).toEqual({ content: { style: 'picture', body: SECRET }, favorite: true, tags: ['t'], draft: true });

    await insertRaw(alice, '2026-11-02', { style: 'text', body: SECRET, weather: 'sunny' }, null);
    await setFavorite(ctx.deps, alice.id, '2026-11-02', true);
    const [old] = await ctx.deps.db.select().from(diaries).where(eq(diaries.diaryDate, '2026-11-02'));
    if (!old) throw new Error('行がありません');
    expect(JSON.parse(decryptContent(old))).toEqual({ style: 'text', body: SECRET, weather: 'sunny', favorite: 1, tags: [], draft: 0 });
  });
});
