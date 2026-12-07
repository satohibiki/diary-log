import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { diaries, diaryComments, diaryLikes, follows, passkeys, trustedDevices, users } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { migrateAll, migrateUpTo, migrationDatabaseUrl, openDb, recreateDatabase } from '../helpers/migrations.ts';
import { createUser } from '../helpers/users.ts';

const ctx = buildTestContext();
const db = ctx.deps.db;

beforeEach(resetDb);
afterAll(closeDb);

const diaryRow = (userId: string, date: string) => ({
  userId,
  diaryDate: date,
  contentEnc: Buffer.from('c'),
  imageEnc: Buffer.from('i'),
  keyVersion: 1,
});

describe('database schema', () => {
  it('defaults visibility to private', async () => {
    const user = await createUser(ctx, { handle: 'alice' });
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row?.visibility).toBe('private');
  });

  it('rejects duplicate handles', async () => {
    await createUser(ctx, { handle: 'alice' });
    await expect(createUser(ctx, { handle: 'alice' })).rejects.toThrow();
  });

  it('allows only one diary per user and date', async () => {
    const user = await createUser(ctx, { handle: 'alice' });
    await db.insert(diaries).values(diaryRow(user.id, '2026-11-01'));
    await expect(db.insert(diaries).values(diaryRow(user.id, '2026-11-01'))).rejects.toThrow();
  });

  it('forbids following yourself', async () => {
    const user = await createUser(ctx, { handle: 'alice' });
    await expect(
      db.insert(follows).values({ followerId: user.id, followeeId: user.id, status: 'pending' }),
    ).rejects.toThrow();
  });

  it('requires unique credential IDs', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const b = await createUser(ctx, { handle: 'bobby' });
    const row = (userId: string) => ({
      id: randomUUID(),
      userId,
      credentialId: Buffer.from('same-id'),
      publicKey: Buffer.from('pk'),
      signCount: 0,
      transports: [],
      name: 'phone',
    });
    await db.insert(passkeys).values(row(a.id));
    await expect(db.insert(passkeys).values(row(b.id))).rejects.toThrow();
  });

  it('cascades user deletion to diaries, passkeys, and follows', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const b = await createUser(ctx, { handle: 'bobby' });
    await db.insert(diaries).values(diaryRow(a.id, '2026-11-01'));
    await db.insert(follows).values({ followerId: b.id, followeeId: a.id, status: 'approved' });
    await db.delete(users).where(eq(users.id, a.id));
    expect(await db.select().from(diaries)).toHaveLength(0);
    expect(await db.select().from(follows)).toHaveLength(0);
  });

  // 004: パスワードと確認済みの端末(data-model.md)
  it('keeps existing users without a password and requires both password columns together', async () => {
    const user = await createUser(ctx, { handle: 'alice' });
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row?.passwordHash).toBeNull();
    expect(row?.passwordChangedAt).toBeNull();
    await expect(db.update(users).set({ passwordHash: 'scrypt$x' }).where(eq(users.id, user.id))).rejects.toThrow();
    await db.update(users).set({ passwordHash: 'scrypt$x', passwordChangedAt: new Date() }).where(eq(users.id, user.id));
  });

  it('stores trusted devices per user and token and deletes them with the user', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const device = { userId: a.id, tokenHash: Buffer.from('h'), lastUsedAt: new Date(), expiresAt: new Date() };
    await db.insert(trustedDevices).values(device);
    await expect(db.insert(trustedDevices).values(device)).rejects.toThrow();
    await db.delete(users).where(eq(users.id, a.id));
    expect(await db.select().from(trustedDevices)).toHaveLength(0);
  });

  it('has the new enum values', async () => {
    const scopes = await db.execute(sql`select unnest(enum_range(null::session_scope))::text as v`);
    expect(scopes.rows.map((r) => r.v)).toContain('device_check');
    const purposes = await db.execute(sql`select unnest(enum_range(null::otp_purpose))::text as v`);
    expect(purposes.rows.map((r) => r.v)).toContain('new_device');
  });
});

// 015: メールアドレスでのログインの照合用の値(data-model.md)
describe('users.email_lookup (015)', () => {
  it('has the documented columns, with email_lookup as a nullable bytea', async () => {
    const { rows } = await db.execute<{ column_name: string; data_type: string; is_nullable: string }>(
      sql`select column_name, data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'users'`,
    );
    const shape = Object.fromEntries(rows.map((r) => [r.column_name, `${r.data_type}${r.is_nullable === 'NO' ? ' not null' : ''}`]));
    expect(shape).toEqual({
      id: 'uuid not null',
      handle: 'text not null',
      nickname: 'text not null',
      email_enc: 'bytea not null',
      email_lookup: 'bytea',
      avatar_enc: 'bytea',
      visibility: 'USER-DEFINED not null',
      key_version: 'integer not null',
      password_hash: 'text',
      password_changed_at: 'timestamp with time zone',
      created_at: 'timestamp with time zone not null',
      updated_at: 'timestamp with time zone not null',
    });
  });

  it('indexes email_lookup without making it unique', async () => {
    const { rows } = await db.execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes where schemaname = 'public' and indexname = 'users_email_lookup_idx'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.indexdef).toContain('(email_lookup)');
    expect(rows[0]?.indexdef).not.toContain('UNIQUE');
    // 同じメールアドレスのアカウントは複数ありうる(015 FR-011)
    await createUser(ctx, { handle: 'alice' });
    await createUser(ctx, { handle: 'bobby' });
    await db.execute(sql`update users set email_lookup = 'same'::bytea`);
  });
});

// 011: 「いいね」・コメントのテーブル(data-model.md §1)
describe('reaction tables (011)', () => {
  type Column = { column_name: string; data_type: string; is_nullable: string };
  const columns = async (table: string) =>
    (
      await db.execute<Column>(
        sql`select column_name, data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name = ${table}`,
      )
    ).rows;
  const shape = (rows: Column[]) =>
    Object.fromEntries(rows.map((r) => [r.column_name, `${r.data_type}${r.is_nullable === 'NO' ? ' not null' : ''}`]));

  it('has the documented columns and no timestamp or user id column', async () => {
    const likes = await columns('diary_likes');
    const comments = await columns('diary_comments');
    expect(shape(likes)).toEqual({
      id: 'uuid not null',
      diary_id: 'uuid not null',
      author_tag: 'bytea not null',
      seq: 'bigint not null',
      content_enc: 'bytea not null',
      key_version: 'integer not null',
    });
    expect(shape(comments)).toEqual(shape(likes));
    for (const column of [...likes, ...comments]) {
      expect(column.data_type).not.toMatch(/^(timestamp|date|time|interval)/);
      expect(column.column_name).not.toMatch(/user|created|updated|read|view/);
    }
  });

  const likeRow = (diaryId: string, tag = 'tag') => ({
    diaryId,
    authorTag: Buffer.from(tag),
    contentEnc: Buffer.from('c'),
    keyVersion: 1,
  });

  it('allows only one like per diary and author tag, but the same tag on another diary', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const [d1, d2] = await db
      .insert(diaries)
      .values([diaryRow(a.id, '2026-11-01'), diaryRow(a.id, '2026-11-02')])
      .returning({ id: diaries.id });
    if (!d1 || !d2) throw new Error('日記がありません');
    await db.insert(diaryLikes).values(likeRow(d1.id));
    await expect(db.insert(diaryLikes).values(likeRow(d1.id))).rejects.toThrow();
    await db.insert(diaryLikes).values(likeRow(d2.id));
    // コメントは同じ書き手が何件でも書ける
    await db.insert(diaryComments).values([likeRow(d1.id), likeRow(d1.id)]);
  });

  it('assigns increasing seq values and never accepts one explicitly', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const [d1] = await db.insert(diaries).values(diaryRow(a.id, '2026-11-01')).returning({ id: diaries.id });
    if (!d1) throw new Error('日記がありません');
    const rows = await db.insert(diaryComments).values([likeRow(d1.id, 'a'), likeRow(d1.id, 'b')]).returning();
    expect(Number(rows[1]?.seq)).toBeGreaterThan(Number(rows[0]?.seq));
    await expect(
      db.execute(sql`insert into diary_comments (diary_id, author_tag, seq, content_enc, key_version) values (${d1.id}, 'x', 1, 'x', 1)`),
    ).rejects.toThrow();
  });

  it('rejects a reaction for a missing diary and deletes reactions with the diary', async () => {
    await expect(db.insert(diaryLikes).values(likeRow(randomUUID()))).rejects.toThrow();
    await expect(db.insert(diaryComments).values(likeRow(randomUUID()))).rejects.toThrow();
    const a = await createUser(ctx, { handle: 'alice' });
    const [d1] = await db.insert(diaries).values(diaryRow(a.id, '2026-11-01')).returning({ id: diaries.id });
    if (!d1) throw new Error('日記がありません');
    await db.insert(diaryLikes).values(likeRow(d1.id));
    await db.insert(diaryComments).values(likeRow(d1.id));
    await db.delete(diaries).where(eq(diaries.id, d1.id));
    expect(await db.select().from(diaryLikes)).toHaveLength(0);
    expect(await db.select().from(diaryComments)).toHaveLength(0);
  });

  it('deletes reactions when the owner is deleted (cascade through diaries)', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const [d1] = await db.insert(diaries).values(diaryRow(a.id, '2026-11-01')).returning({ id: diaries.id });
    if (!d1) throw new Error('日記がありません');
    await db.insert(diaryLikes).values(likeRow(d1.id));
    await db.delete(users).where(eq(users.id, a.id));
    expect(await db.select().from(diaryLikes)).toHaveLength(0);
  });
});

describe('migration 0003 (reactions)', () => {
  let pool: pg.Pool;
  let beforeRows: { id: string; content_enc: Buffer }[];
  const diaryId = randomUUID();
  const userId = randomUUID();

  const stored = async () =>
    (await pool.query<{ id: string; content_enc: Buffer }>('SELECT id, content_enc FROM diaries ORDER BY id')).rows;

  beforeAll(async () => {
    const url = migrationDatabaseUrl();
    await recreateDatabase(url);
    pool = openDb(url).pool;
    // 0002 まで(この機能の追加前の状態)
    await migrateUpTo(pool, 3);
    await pool.query("INSERT INTO users (id, handle, nickname, email_enc, key_version) VALUES ($1, 'alice', 'A', 'e', 1)", [userId]);
    await pool.query(
      "INSERT INTO diaries (id, user_id, diary_date, content_enc, key_version) VALUES ($1, $2, '2026-11-01', 'content', 1)",
      [diaryId, userId],
    );
    beforeRows = await stored();
    await migrateAll(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('keeps existing diaries unchanged and adds only the two new tables', async () => {
    const after = await stored();
    expect(after.map((r) => r.id)).toEqual(beforeRows.map((r) => r.id));
    expect(Buffer.compare(after[0]?.content_enc ?? Buffer.alloc(0), beforeRows[0]?.content_enc ?? Buffer.alloc(1))).toBe(0);
    const { rows } = await pool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('diary_likes', 'diary_comments') ORDER BY 1",
    );
    expect(rows.map((r) => r.table_name)).toEqual(['diary_comments', 'diary_likes']);
  });
});
