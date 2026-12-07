// 015 research.md §7、憲章 IV: 0004 の適用前からあるアカウントを、失わずにメールアドレスで照合できるようにする
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../../src/auth/password.ts';
import { aad } from '../../src/platform/crypto.ts';
import { backfillEmailLookup, emailLookupOf } from '../../src/profile/email-lookup.ts';
import { buildTestContext, type TestContext } from '../helpers/app.ts';
import { DEFAULT_PASSWORD, loginWithPassword } from '../helpers/flows.ts';
import { migrateAll, migrateUpTo, migrationDatabaseUrl, openDb, recreateDatabase } from '../helpers/migrations.ts';

type Legacy = { id: string; handle: string; email: string };
type StoredRow = { id: string; email_enc: Buffer; email_lookup: Buffer | null; key_version: number };

let pool: pg.Pool;
let ctx: TestContext;
let legacy: Legacy[];

const storedRows = async () =>
  (await pool.query<StoredRow>('SELECT id, email_enc, email_lookup, key_version FROM users ORDER BY handle')).rows;

/** 0004 の適用前の列だけで利用者を作る */
async function insertLegacy(handle: string, email: string): Promise<Legacy> {
  const id = randomUUID();
  const sealed = ctx.deps.cipher.encrypt(Buffer.from(email), aad('user.email', id));
  await pool.query('INSERT INTO users (id, handle, nickname, email_enc, key_version) VALUES ($1, $2, $2, $3, $4)', [
    id,
    handle,
    sealed.ciphertext,
    sealed.keyVersion,
  ]);
  return { id, handle, email };
}

beforeAll(async () => {
  const url = migrationDatabaseUrl();
  await recreateDatabase(url);
  const opened = openDb(url);
  pool = opened.pool;
  ctx = buildTestContext({ db: opened.db });
});

beforeEach(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS drizzle CASCADE');
  // 0000〜0003 まで(この機能の追加前の状態)
  await migrateUpTo(pool, 4);
  legacy = [await insertLegacy('alice', 'alice@example.com'), await insertLegacy('bobby', 'Bobby@Example.COM')];
});

afterAll(async () => {
  await pool.end();
});

describe('backfill of email_lookup (015)', () => {
  it('fills every existing account without changing the encrypted address', async () => {
    const before = await pool.query<StoredRow>('SELECT id, email_enc, key_version FROM users ORDER BY handle');
    await migrateAll(pool);
    expect(await backfillEmailLookup(ctx.deps)).toBe(2);
    const after = await storedRows();
    expect(after.map((r) => r.id)).toEqual(legacy.map((u) => u.id));
    after.forEach((row, i) => {
      expect(row.email_lookup).toEqual(emailLookupOf(ctx.deps.secrets, legacy[i]?.email ?? ''));
      expect(row.email_enc).toEqual(before.rows[i]?.email_enc);
      expect(row.key_version).toBe(before.rows[i]?.key_version);
    });
  });

  it('leaves rows that already have a value, and does nothing the second time', async () => {
    await migrateAll(pool);
    await pool.query("UPDATE users SET email_lookup = 'kept' WHERE handle = 'alice'");
    expect(await backfillEmailLookup(ctx.deps)).toBe(1);
    expect(await backfillEmailLookup(ctx.deps)).toBe(0);
    const [alice] = await storedRows();
    expect(alice?.email_lookup).toEqual(Buffer.from('kept'));
  });

  it('throws when an address cannot be decrypted, instead of skipping it', async () => {
    await migrateAll(pool);
    // 別の行の暗号文は AAD が違うため復号できない
    await pool.query("UPDATE users SET email_enc = (SELECT email_enc FROM users WHERE handle = 'bobby') WHERE handle = 'alice'");
    await expect(backfillEmailLookup(ctx.deps)).rejects.toThrow();
  });

  // SC-002: この機能の追加前からある ID とパスワードのアカウントが、ID でもメールアドレスでもログインできる
  it('keeps an existing password account usable by ID and by email', async () => {
    await pool.query("UPDATE users SET password_hash = $1, password_changed_at = now() WHERE handle = 'bobby'", [
      await hashPassword(DEFAULT_PASSWORD),
    ]);
    await migrateAll(pool);
    await backfillEmailLookup(ctx.deps);
    for (const identifier of ['bobby', 'bobby@example.com']) {
      const { res } = await loginWithPassword(ctx, identifier);
      expect(res.status, identifier).toBe(202);
    }
  });

  it('writes no address, ID or user id to the logs', async () => {
    await migrateAll(pool);
    ctx.logs.length = 0;
    await backfillEmailLookup(ctx.deps);
    const logs = ctx.logs.join('\n');
    for (const user of legacy) {
      for (const secret of [user.email, user.email.toLowerCase(), user.handle, user.id]) expect(logs).not.toContain(secret);
    }
  });
});
