// 035 data-model.md §2、憲章 IV: 0005(cover_decorations の追加)が既存のデータを変えないこと
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aad } from '../../src/platform/crypto.ts';
import { buildTestContext } from '../helpers/app.ts';
import { migrateAll, migrateUpTo, migrationDatabaseUrl, openDb, recreateDatabase } from '../helpers/migrations.ts';

type StoredDiary = { id: string; content_enc: Buffer; key_version: number };

let pool: pg.Pool;
let userId: string;
let before: StoredDiary[];

const diaries = async () =>
  (await pool.query<StoredDiary>('SELECT id, content_enc, key_version FROM diaries ORDER BY diary_date')).rows;

beforeAll(async () => {
  const url = migrationDatabaseUrl();
  await recreateDatabase(url);
  const opened = openDb(url);
  pool = opened.pool;
  const ctx = buildTestContext({ db: opened.db });
  // 0004 まで(この機能の追加前の状態)
  await migrateUpTo(pool, 5);
  userId = randomUUID();
  const email = ctx.deps.cipher.encrypt(Buffer.from('alice@example.com'), aad('user.email', userId));
  await pool.query('INSERT INTO users (id, handle, nickname, email_enc, key_version) VALUES ($1, $2, $2, $3, $4)', [
    userId,
    'alice',
    email.ciphertext,
    email.keyVersion,
  ]);
  for (const date of ['2026-11-01', '2026-11-02']) {
    const id = randomUUID();
    // タグ・お気に入りは内容の暗号文の中にある
    const content = ctx.deps.cipher.encrypt(
      Buffer.from(JSON.stringify({ style: 'text', body: 'こんにちは', weather: 'sunny', tags: ['散歩'], favorite: true })),
      aad('diary.content', id),
    );
    await pool.query(
      'INSERT INTO diaries (id, user_id, diary_date, content_enc, key_version) VALUES ($1, $2, $3, $4, $5)',
      [id, userId, date, content.ciphertext, content.keyVersion],
    );
  }
  before = await diaries();
  await migrateAll(pool);
});

afterAll(async () => {
  await pool.end();
});

describe('0005 cover_decorations migration', () => {
  it('keeps existing users and diaries unchanged', async () => {
    expect(await diaries()).toEqual(before);
    const users = await pool.query('SELECT id FROM users');
    expect(users.rows).toEqual([{ id: userId }]);
  });

  it('starts with no cover decorations', async () => {
    const rows = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM cover_decorations');
    expect(rows.rows[0]?.n).toBe(0);
  });

  // 038 data-model.md §3: 0006 で面 side が加わり、主キーが (user_id, side) になる。日時の列がないことは変わらない
  it('has only user_id, side, content_enc and key_version (no timestamps)', async () => {
    const cols = await pool.query<{ column_name: string; data_type: string; is_nullable: string }>(
      "SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'cover_decorations' ORDER BY column_name",
    );
    expect(cols.rows).toEqual([
      { column_name: 'content_enc', data_type: 'bytea', is_nullable: 'NO' },
      { column_name: 'key_version', data_type: 'integer', is_nullable: 'NO' },
      { column_name: 'side', data_type: 'USER-DEFINED', is_nullable: 'NO' },
      { column_name: 'user_id', data_type: 'uuid', is_nullable: 'NO' },
    ]);
    const pk = await pool.query<{ column_name: string }>(
      `SELECT a.attname AS column_name FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
       WHERE i.indrelid = 'cover_decorations'::regclass AND i.indisprimary`,
    );
    expect(pk.rows.map((r) => r.column_name).sort()).toEqual(['side', 'user_id']);
  });

  it('deletes the row when the user is deleted (ON DELETE CASCADE)', async () => {
    await pool.query("INSERT INTO cover_decorations (user_id, side, content_enc, key_version) VALUES ($1, 'front', 'x', 1)", [userId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    const rows = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM cover_decorations');
    expect(rows.rows[0]?.n).toBe(0);
  });
});
