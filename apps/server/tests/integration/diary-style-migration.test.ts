// 008 FR-013、SC-003、憲章 IV: 0002 の適用前に保存した日記が、適用後も同じ内容で扱えること
import { randomUUID } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aad } from '../../src/platform/crypto.ts';
import { buildTestContext, type TestContext } from '../helpers/app.ts';
import { diaryForm } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { migrateAll, migrateUpTo, migrationDatabaseUrl, openDb, recreateDatabase } from '../helpers/migrations.ts';
import { loginAs, type TestUser } from '../helpers/users.ts';

type LegacyDiary = { id: string; date: string; body: string; weather: string; image: Buffer };
type StoredRow = { id: string; content_enc: Buffer; image_enc: Buffer | null };

let pool: pg.Pool;
let ctx: TestContext;
let alice: TestUser;
let before: StoredRow[];
const legacy: LegacyDiary[] = [];

const storedRows = async () =>
  (await pool.query<StoredRow>('SELECT id, content_enc, image_enc FROM diaries ORDER BY diary_date')).rows;

beforeAll(async () => {
  const url = migrationDatabaseUrl();
  await recreateDatabase(url);
  const opened = openDb(url);
  pool = opened.pool;
  // 0000_init と 0001_password_login まで(この機能の追加前の状態)
  await migrateUpTo(pool, 2);
  ctx = buildTestContext({ db: opened.db });
  // 適用前の DB には後のマイグレーションの列(015 の email_lookup など)がないため、当時の列だけを SQL で書く
  alice = { id: randomUUID(), handle: 'alice', email: 'alice@example.com' };
  const email = ctx.deps.cipher.encrypt(Buffer.from(alice.email), aad('user.email', alice.id));
  await pool.query('INSERT INTO users (id, handle, nickname, email_enc, key_version) VALUES ($1, $2, $2, $3, $4)', [
    alice.id,
    alice.handle,
    email.ciphertext,
    email.keyVersion,
  ]);

  const image = await makeImage('webp');
  legacy.push(
    { id: randomUUID(), date: '2026-11-01', body: 'こうえんで あそびました。', weather: 'sunny', image },
    { id: randomUUID(), date: '2026-11-02', body: `${'あ'.repeat(199)}\n${'い'.repeat(200)}`, weather: 'rainy', image: await makeImage('webp', 32, 32) },
  );
  for (const diary of legacy) {
    // この機能の追加前の保存形式: 内容は { body, weather } の JSON、画像は WebP
    const content = ctx.deps.cipher.encrypt(Buffer.from(JSON.stringify({ body: diary.body, weather: diary.weather })), aad('diary.content', diary.id));
    const sealedImage = ctx.deps.cipher.encrypt(diary.image, aad('diary.image', diary.id));
    await pool.query(
      'INSERT INTO diaries (id, user_id, diary_date, content_enc, image_enc, key_version) VALUES ($1, $2, $3, $4, $5, $6)',
      [diary.id, alice.id, diary.date, content.ciphertext, sealedImage.ciphertext, content.keyVersion],
    );
  }
  before = await storedRows();

  await migrateAll(pool);
});

afterAll(async () => {
  await pool.end();
});

describe('migration 0002 (diary styles)', () => {
  it('keeps the existing rows and their ciphertext unchanged', async () => {
    const after = await storedRows();
    expect(after).toHaveLength(2);
    expect(after.map((r) => r.id)).toEqual(before.map((r) => r.id));
    after.forEach((row, i) => {
      expect(Buffer.compare(row.content_enc, before[i]?.content_enc ?? Buffer.alloc(0))).toBe(0);
      expect(Buffer.compare(row.image_enc ?? Buffer.alloc(0), before[i]?.image_enc ?? Buffer.alloc(1))).toBe(0);
    });
  });

  it('makes image_enc nullable', async () => {
    const { rows } = await pool.query<{ is_nullable: string }>(
      "SELECT is_nullable FROM information_schema.columns WHERE table_name = 'diaries' AND column_name = 'image_enc'",
    );
    expect(rows[0]?.is_nullable).toBe('YES');
  });

  it('reads the legacy diaries with the same body, weather and image', async () => {
    const a = await loginAs(ctx, alice);
    for (const diary of legacy) {
      const res = await a.get(`/api/v1/users/alice/diaries/${diary.date}`);
      expect(res.status).toBe(200);
      const json = (await res.json()) as { style: string; body: string; weather: string; imageUrl: unknown };
      expect(json.style).toBe('picture');
      expect(typeof json.imageUrl).toBe('string');
      expect(json.body).toBe(diary.body);
      expect(json.weather).toBe(diary.weather);
      const image = await a.get(`/api/v1/users/alice/diaries/${diary.date}/image`);
      expect(image.status).toBe(200);
      expect(Buffer.compare(Buffer.from(await image.arrayBuffer()), diary.image)).toBe(0);
    }
    const month = await a.get('/api/v1/me/diaries?month=2026-11');
    expect(await month.json()).toEqual({ dates: ['2026-11-01', '2026-11-02'], favoriteDates: [], followingDates: [] });
  });

  it('exports the legacy diaries as picture diaries with the same content and images (SC-003)', async () => {
    const a = await loginAs(ctx, alice);
    const files = unzipSync(new Uint8Array(await (await a.get('/api/v1/me/export')).arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as {
      diaries: { date: string; style: string; body: string; weather: string; image: string }[];
    };
    expect(manifest.diaries.map((d) => [d.date, d.style, d.body, d.weather])).toEqual(legacy.map((d) => [d.date, 'picture', d.body, d.weather]));
    for (const [i, d] of manifest.diaries.entries()) {
      expect(Buffer.compare(Buffer.from(files[d.image] ?? new Uint8Array()), legacy[i]?.image ?? Buffer.alloc(0))).toBe(0);
    }
  });

  // 最後に実行する(行を書き換えるため)
  it('updates the body of a legacy diary, keeping its image and writing the style (FR-013)', async () => {
    const a = await loginAs(ctx, alice);
    const diary = legacy[0];
    if (!diary) throw new Error('旧形式の日記がありません');
    const form = await diaryForm({ style: 'picture', body: 'かきなおした', weather: 'cloudy', image: null });
    expect((await a.putForm(`/api/v1/me/diaries/${diary.date}`, form)).status).toBe(200);
    const image = await a.get(`/api/v1/users/alice/diaries/${diary.date}/image`);
    expect(Buffer.compare(Buffer.from(await image.arrayBuffer()), diary.image)).toBe(0);
    const { rows } = await pool.query<{ content_enc: Buffer; key_version: number }>('SELECT content_enc, key_version FROM diaries WHERE id = $1', [diary.id]);
    const row = rows[0];
    if (!row) throw new Error('行がありません');
    const json = JSON.parse(ctx.deps.cipher.decrypt(row.content_enc, row.key_version, aad('diary.content', diary.id)).toString('utf8')) as unknown;
    expect(json).toEqual({ style: 'picture', body: 'かきなおした', weather: 'cloudy', favorite: 0, tags: [], draft: 0 });
  });
});

