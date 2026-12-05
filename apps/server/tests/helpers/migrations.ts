// 008: マイグレーションの途中までを適用したデータベースを作る(憲章 IV: 既存データを失わないことの確認)
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, type Db } from '../../src/platform/db/client.ts';

const MIGRATIONS = fileURLToPath(new URL('../../drizzle', import.meta.url));

/** 統合テストのデータベース名に _migration を付けた名前(_test で終わることを確かめる) */
export function migrationDatabaseUrl(): string {
  const url = new URL(process.env.DATABASE_URL ?? '');
  const name = url.pathname.slice(1);
  if (!name.endsWith('_test')) throw new Error('統合テストのデータベース名は _test で終わる必要があります');
  url.pathname = `/${name.slice(0, -'_test'.length)}_migration_test`;
  return url.toString();
}

/** データベースを空の状態で作り直す */
export async function recreateDatabase(connectionString: string): Promise<void> {
  const url = new URL(connectionString);
  const name = url.pathname.slice(1);
  if (!name.endsWith('_test')) throw new Error('統合テストのデータベース名は _test で終わる必要があります');
  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
}

/** 先頭から count 件のマイグレーションだけを一時フォルダーに写して適用する */
export async function migrateUpTo(pool: pg.Pool, count: number): Promise<void> {
  const journal = JSON.parse(readFileSync(join(MIGRATIONS, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string }[];
  };
  const entries = journal.entries.slice(0, count);
  if (entries.length !== count) throw new Error(`マイグレーションが ${count} 件ありません`);
  const folder = mkdtempSync(join(tmpdir(), 'diary-migrations-'));
  cpSync(join(MIGRATIONS, 'meta'), join(folder, 'meta'), { recursive: true });
  for (const entry of entries) cpSync(join(MIGRATIONS, `${entry.tag}.sql`), join(folder, `${entry.tag}.sql`));
  writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries }));
  await migrate(drizzle(pool), { migrationsFolder: folder });
}

/** すべてのマイグレーションを適用する */
export async function migrateAll(pool: pg.Pool): Promise<void> {
  await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS });
}

export function openDb(connectionString: string): { pool: pg.Pool; db: Db } {
  const pool = new pg.Pool({ connectionString });
  return { pool, db: createDb(pool) };
}
