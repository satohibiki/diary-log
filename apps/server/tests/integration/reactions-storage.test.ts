// 011 FR-014c・FR-016・FR-017: 「いいね」・コメントの保存形式(暗号化・仮名・未読の真偽)
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { aad } from '../../src/platform/crypto.ts';
import { isForeignKeyViolation } from '../../src/platform/db/errors.ts';
import { diaries, diaryComments, diaryLikes } from '../../src/platform/db/schema.ts';
import {
  authorTag,
  insertComment,
  insertLike,
  readComment,
  readLike,
} from '../../src/reactions/repository.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createUser, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext();
const { deps } = ctx;

beforeEach(resetDb);
afterAll(closeDb);

async function setup() {
  const owner = await createUser(ctx, { handle: 'alice' });
  const writer = await createUser(ctx, { handle: 'bobby' });
  const diary = async (date: string) => {
    const [row] = await deps.db
      .insert(diaries)
      .values({ userId: owner.id, diaryDate: date, contentEnc: Buffer.from('c'), keyVersion: 1 })
      .returning({ id: diaries.id });
    if (!row) throw new Error('日記がありません');
    return row.id;
  };
  return { owner, writer, d1: await diary('2026-12-01'), d2: await diary('2026-12-02') };
}

const decryptJson = (kind: 'diary.like' | 'diary.comment', row: { id: string; diaryId: string; contentEnc: Buffer; keyVersion: number }) =>
  JSON.parse(deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad(kind, `${row.diaryId}:${row.id}`)).toString('utf8')) as unknown;

const INVALID = '保存されている反応の内容が不正です';

describe('reaction storage', () => {
  it('stores a like as { userId, unread } with a numeric unread flag', async () => {
    const { writer, d1 } = await setup();
    const row = await insertLike(deps, d1, writer.id);
    if (!row) throw new Error('「いいね」を作れませんでした');
    expect(decryptJson('diary.like', row)).toEqual({ userId: writer.id, unread: 1 });
    expect(readLike(deps, row)).toEqual({ userId: writer.id, unread: true });
  });

  it('stores a comment as { authorId, body, unread } with a numeric unread flag', async () => {
    const { writer, owner, d1 } = await setup();
    const fromFollower = await insertComment(deps, d1, writer.id, 'すてきな にっき', true);
    const reply = await insertComment(deps, d1, owner.id, 'ありがとう', false);
    expect(decryptJson('diary.comment', fromFollower)).toEqual({ authorId: writer.id, body: 'すてきな にっき', unread: 1 });
    expect(decryptJson('diary.comment', reply)).toEqual({ authorId: owner.id, body: 'ありがとう', unread: 0 });
    expect(readComment(deps, fromFollower)).toEqual({ authorId: writer.id, body: 'すてきな にっき', unread: true });
    expect(readComment(deps, reply).unread).toBe(false);
  });

  it('does not change the ciphertext length with the unread flag', async () => {
    const { writer, owner, d1 } = await setup();
    const unread = await insertComment(deps, d1, writer.id, 'おなじ ほんぶん', true);
    const read = await insertComment(deps, d1, writer.id, 'おなじ ほんぶん', false);
    expect(unread.contentEnc.length).toBe(read.contentEnc.length);
    // 書き手の違い(同じ長さの UUID)でも、未読の違いでも長さは変わらない
    const other = await insertComment(deps, d1, owner.id, 'おなじ ほんぶん', false);
    expect(other.contentEnc.length).toBe(read.contentEnc.length);
  });

  it('keeps user ids and comment text out of the plaintext columns', async () => {
    const { writer, d1 } = await setup();
    await insertLike(deps, d1, writer.id);
    await insertComment(deps, d1, writer.id, 'ひみつの こめんと', true);
    const rows = [...(await deps.db.select().from(diaryLikes)), ...(await deps.db.select().from(diaryComments))];
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const plain = JSON.stringify({ ...row, authorTag: row.authorTag.toString('hex'), contentEnc: undefined });
      expect(plain).not.toContain(writer.id);
      expect(plain).not.toContain('ひみつの');
      expect(row.contentEnc.toString('latin1')).not.toContain(writer.id);
      expect(row.contentEnc.toString('utf8')).not.toContain('ひみつの');
    }
  });

  it('derives author_tag as HMAC("reaction-author", "<diary id>:<user id>"), different for each diary', async () => {
    const { writer, d1, d2 } = await setup();
    const like = await insertLike(deps, d1, writer.id);
    const other = await insertLike(deps, d2, writer.id);
    expect(Buffer.compare(like?.authorTag ?? Buffer.alloc(0), deps.secrets.hmac('reaction-author', `${d1}:${writer.id}`))).toBe(0);
    expect(Buffer.compare(authorTag(deps, d1, writer.id), like?.authorTag ?? Buffer.alloc(0))).toBe(0);
    expect(like?.authorTag.length).toBe(32);
    expect(Buffer.compare(like?.authorTag ?? Buffer.alloc(0), other?.authorTag ?? Buffer.alloc(0))).not.toBe(0);
  });

  it('insertLike returns nothing when the like already exists', async () => {
    const { writer, d1 } = await setup();
    expect(await insertLike(deps, d1, writer.id)).toBeDefined();
    expect(await insertLike(deps, d1, writer.id)).toBeUndefined();
    expect(await deps.db.select().from(diaryLikes)).toHaveLength(1);
  });

  it('reports a foreign key violation for a missing diary', async () => {
    const { writer } = await setup();
    const error = await insertLike(deps, randomUUID(), writer.id).then(
      () => null,
      (e: unknown) => e,
    );
    expect(isForeignKeyViolation(error)).toBe(true);
    expect(isForeignKeyViolation(new Error('x'))).toBe(false);
    expect(isForeignKeyViolation(null)).toBe(false);
  });

  it('fails to decrypt a ciphertext moved to another diary or another reaction (AAD)', async () => {
    const { writer, d1, d2 } = await setup();
    const like = await insertLike(deps, d1, writer.id);
    const comment = await insertComment(deps, d1, writer.id, 'こんにちは', true);
    if (!like) throw new Error('「いいね」がありません');
    expect(() => readLike(deps, { ...like, diaryId: d2 })).toThrow();
    expect(() => readLike(deps, { ...like, id: randomUUID() })).toThrow();
    expect(() => readComment(deps, { ...comment, diaryId: d2 })).toThrow();
    expect(() => readComment(deps, { ...comment, id: randomUUID() })).toThrow();
    // 「いいね」の暗号文をコメントとして読むこともできない
    expect(() => readComment(deps, { ...comment, contentEnc: like.contentEnc, keyVersion: like.keyVersion })).toThrow();
  });
});

describe('reaction storage validation (fixed message, no content)', () => {
  type Row = Parameters<typeof readLike>[1];
  const seal = (kind: 'diary.like' | 'diary.comment', diaryId: string, user: TestUser, content: unknown, tagUser: TestUser = user): Row => {
    const id = randomUUID();
    const sealed = deps.cipher.encrypt(Buffer.from(JSON.stringify(content)), aad(kind, `${diaryId}:${id}`));
    return { id, diaryId, authorTag: authorTag(deps, diaryId, tagUser.id), seq: 1, contentEnc: sealed.ciphertext, keyVersion: sealed.keyVersion };
  };

  it.each([
    ['unread is true', (u: TestUser) => ({ userId: u.id, unread: true })],
    ['unread is 2', (u: TestUser) => ({ userId: u.id, unread: 2 })],
    ['unread is a string', (u: TestUser) => ({ userId: u.id, unread: '1' })],
    ['unread is missing', (u: TestUser) => ({ userId: u.id })],
    ['userId is not a UUID', () => ({ userId: 'not-a-uuid', unread: 0 })],
    ['has an extra key', (u: TestUser) => ({ userId: u.id, unread: 0, extra: 1 })],
    ['is not an object', () => 'text'],
  ])('rejects a like when %s', async (_name, content) => {
    const { writer, d1 } = await setup();
    const row = seal('diary.like', d1, writer, content(writer));
    expect(() => readLike(deps, row)).toThrow(INVALID);
  });

  it.each([
    ['unread is missing', (u: TestUser) => ({ authorId: u.id, body: 'ひみつの ほんぶん' })],
    ['unread is 2', (u: TestUser) => ({ authorId: u.id, body: 'ひみつの ほんぶん', unread: 2 })],
    ['unread is true', (u: TestUser) => ({ authorId: u.id, body: 'ひみつの ほんぶん', unread: true })],
    ['authorId is not a UUID', () => ({ authorId: 'x', body: 'ひみつの ほんぶん', unread: 0 })],
    ['body is empty', (u: TestUser) => ({ authorId: u.id, body: '  ', unread: 0 })],
    ['body is too long', (u: TestUser) => ({ authorId: u.id, body: 'あ'.repeat(201), unread: 0 })],
    ['body has a control character', (u: TestUser) => ({ authorId: u.id, body: 'ひみつ\u0000', unread: 0 })],
  ])('rejects a comment when %s, without the content in the message', async (_name, content) => {
    const { writer, d1 } = await setup();
    const row = seal('diary.comment', d1, writer, content(writer));
    const error = (() => {
      try {
        readComment(deps, row);
        return null;
      } catch (e) {
        return e as Error;
      }
    })();
    expect(error?.message).toBe(INVALID);
    expect(error?.message).not.toContain('ひみつ');
  });

  it('rejects a row whose author_tag does not match the decrypted author', async () => {
    const { writer, owner, d1 } = await setup();
    const like = seal('diary.like', d1, writer, { userId: writer.id, unread: 1 }, owner);
    expect(() => readLike(deps, like)).toThrow(INVALID);
    const comment = seal('diary.comment', d1, writer, { authorId: writer.id, body: 'こんにちは', unread: 1 }, owner);
    expect(() => readComment(deps, comment)).toThrow(INVALID);
  });

  it('accepts a correctly sealed row (control)', async () => {
    const { writer, d1 } = await setup();
    const row = seal('diary.like', d1, writer, { userId: writer.id, unread: 0 });
    expect(readLike(deps, row)).toEqual({ userId: writer.id, unread: false });
    await deps.db.delete(diaries).where(eq(diaries.id, d1));
  });
});
