// 038 data-model.md §3、憲章 IV: 0006(cover_decorations への面 side の追加)が既存のデータを変えないこと
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CoverDecoration } from '@diary/shared';
import { loadCover } from '../../src/cover/repository.ts';
import { aad } from '../../src/platform/crypto.ts';
import { buildTestContext } from '../helpers/app.ts';
import { migrateAll, migrateUpTo, migrationDatabaseUrl, openDb, recreateDatabase } from '../helpers/migrations.ts';

type Stored = { content_enc: Buffer; key_version: number };

const sample: CoverDecoration[] = [
  { kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 },
  { kind: 'emoji', text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
];

let pool: pg.Pool;
let ctx: ReturnType<typeof buildTestContext>;
let aliceId: string;
let bobId: string;
let before: Stored;

const rowsOf = async () =>
  (await pool.query<Stored & { side: string }>('SELECT user_id, side, content_enc, key_version FROM cover_decorations')).rows;

beforeAll(async () => {
  const url = migrationDatabaseUrl();
  await recreateDatabase(url);
  const opened = openDb(url);
  pool = opened.pool;
  ctx = buildTestContext({ db: opened.db });
  // 0005 まで(0006 の追加前。journal の 6 件)
  await migrateUpTo(pool, 6);
  aliceId = randomUUID();
  bobId = randomUUID();
  for (const [id, handle] of [
    [aliceId, 'alice'],
    [bobId, 'bobby'],
  ] as const) {
    const email = ctx.deps.cipher.encrypt(Buffer.from(`${handle}@example.com`), aad('user.email', id));
    await pool.query('INSERT INTO users (id, handle, nickname, email_enc, key_version) VALUES ($1, $2, $2, $3, $4)', [
      id,
      handle,
      email.ciphertext,
      email.keyVersion,
    ]);
  }
  // 035 の形式・AAD で封印した表紙の行
  const sealed = ctx.deps.cipher.encrypt(Buffer.from(JSON.stringify({ decorations: sample })), aad('cover.decorations', aliceId));
  await pool.query('INSERT INTO cover_decorations (user_id, content_enc, key_version) VALUES ($1, $2, $3)', [
    aliceId,
    sealed.ciphertext,
    sealed.keyVersion,
  ]);
  before = { content_enc: sealed.ciphertext, key_version: sealed.keyVersion };
  await migrateAll(pool);
});

afterAll(async () => {
  await pool.end();
});

describe('0006 back cover decorations migration', () => {
  it('turns the existing rows into the front side without changing the ciphertext', async () => {
    const rows = await rowsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.side).toBe('front');
    expect(rows[0]?.content_enc.equals(before.content_enc)).toBe(true);
    expect(rows[0]?.key_version).toBe(before.key_version);
    expect(await loadCover(ctx.deps, aliceId, 'front')).toEqual(sample);
  });

  it('has no back cover rows', async () => {
    const rows = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM cover_decorations WHERE side = 'back'");
    expect(rows.rows[0]?.n).toBe(0);
    expect(await loadCover(ctx.deps, aliceId, 'back')).toEqual([]);
  });

  it('has the primary key (user_id, side) and no default for side', async () => {
    const pk = await pool.query<{ column_name: string }>(
      `SELECT a.attname AS column_name FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
       WHERE i.indrelid = 'cover_decorations'::regclass AND i.indisprimary ORDER BY a.attname`,
    );
    expect(pk.rows).toEqual([{ column_name: 'side' }, { column_name: 'user_id' }]);
    const col = await pool.query<{ column_default: string | null }>(
      "SELECT column_default FROM information_schema.columns WHERE table_name = 'cover_decorations' AND column_name = 'side'",
    );
    expect(col.rows[0]?.column_default).toBeNull();
    await expect(
      pool.query("INSERT INTO cover_decorations (user_id, content_enc, key_version) VALUES ($1, 'x', 1)", [bobId]),
    ).rejects.toThrow();
  });

  it('allows one front and one back row per user, but not two on the same side', async () => {
    await pool.query("INSERT INTO cover_decorations (user_id, side, content_enc, key_version) VALUES ($1, 'front', 'x', 1)", [bobId]);
    await pool.query("INSERT INTO cover_decorations (user_id, side, content_enc, key_version) VALUES ($1, 'back', 'x', 1)", [bobId]);
    await expect(
      pool.query("INSERT INTO cover_decorations (user_id, side, content_enc, key_version) VALUES ($1, 'back', 'y', 1)", [bobId]),
    ).rejects.toThrow();
  });

  it('keeps existing users readable and deletes both rows with the user (ON DELETE CASCADE)', async () => {
    const users = await pool.query('SELECT id FROM users ORDER BY handle');
    expect(users.rows).toEqual([{ id: aliceId }, { id: bobId }]);
    await pool.query('DELETE FROM users WHERE id = $1', [bobId]);
    const rows = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM cover_decorations WHERE user_id = $1', [bobId]);
    expect(rows.rows[0]?.n).toBe(0);
  });
});
