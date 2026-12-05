import sharp from 'sharp';
import { unzipSync, strFromU8 } from 'fflate';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';
import { DEFAULT_PASSWORD, registerUser } from '../helpers/flows.ts';
import { users } from '../../src/platform/db/schema.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

type Manifest = { schemaVersion: number; diaries: { date: string; body: string; weather: string; image: string }[] };

describe('GET /me/export', () => {
  // 008: エクスポート形式を schemaVersion 2 に改訂したため、版の期待値を 2 にした(contracts/export-format.md)
  it('returns a ZIP with manifest.json (schemaVersion 2) and every image', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await createDiary(client, '2026-11-02', 'ふつかめ');
    await createDiary(client, '2026-11-01', 'ついたち');
    const res = await client.get('/api/v1/me/export');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/zip');
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename="diary-export-\d{8}\.zip"$/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as Manifest;
    expect(manifest.schemaVersion).toBe(2);
    expect(manifest.diaries.map((d) => [d.date, d.body, d.weather])).toEqual([
      ['2026-11-01', 'ついたち', 'sunny'],
      ['2026-11-02', 'ふつかめ', 'sunny'],
    ]);
    for (const d of manifest.diaries) {
      const image = files[d.image];
      expect(image).toBeDefined();
      expect((await sharp(Buffer.from(image ?? new Uint8Array())).metadata()).format).toBe('webp');
    }
  });

  it('contains only the requesting user’s diaries', async () => {
    const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
    const bob = await createUser(ctx, { handle: 'bobby' });
    await follow(ctx, bob, alice);
    await createDiary(await loginAs(ctx, alice), '2026-11-01', 'ありすの');
    const b = await loginAs(ctx, bob);
    const files = unzipSync(new Uint8Array(await (await b.get('/api/v1/me/export')).arrayBuffer()));
    expect((JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as Manifest).diaries).toEqual([]);
  });

  // 004 SC-005: エクスポートにパスワードもそのハッシュも含めない
  it('contains neither the password nor its hash', async () => {
    const { client } = await registerUser(ctx, 'alice');
    await createDiary(client, '2026-11-01', 'ついたち');
    const [row] = await ctx.deps.db.select({ hash: users.passwordHash }).from(users);
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    const manifest = strFromU8(files['manifest.json'] ?? new Uint8Array());
    expect(manifest).not.toContain(DEFAULT_PASSWORD);
    expect(manifest).not.toContain(row?.hash ?? 'scrypt$');
    expect(manifest).not.toMatch(/password/i);
  });

  it('requires sign-in', async () => {
    expect((await ctx.client().get('/api/v1/me/export')).status).toBe(401);
  });
});

// 008: 3スタイルのエクスポート(contracts/export-format.md の schemaVersion 2)
describe('GET /me/export with diary styles', () => {
  it('exports the style of each diary and images only for picture diaries', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await createDiary(client, '2026-11-01', 'え');
    expect((await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy', image: null }))).status).toBe(201);
    expect((await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-03', style: 'line', body: 'いち', weather: 'sunny', image: null }))).status).toBe(201);
    expect((await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-04', style: 'line', body: 'なし', image: null }))).status).toBe(201);
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as { schemaVersion: number; diaries: Record<string, unknown>[] };
    expect(manifest.schemaVersion).toBe(2);
    expect(manifest.diaries).toEqual([
      { date: '2026-11-01', style: 'picture', body: 'え', weather: 'sunny', image: 'images/2026-11-01.webp' },
      { date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy' },
      { date: '2026-11-03', style: 'line', body: 'いち', weather: 'sunny' },
      { date: '2026-11-04', style: 'line', body: 'なし' },
    ]);
    expect(Object.keys(files).filter((name) => name.startsWith('images/'))).toEqual(['images/2026-11-01.webp']);
  });

  // US5-3: スタイルの変更で画像を削除した日記は、画像なしでエクスポートされる
  it('exports a diary whose image was deleted by a style change without an image', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await createDiary(client, '2026-11-01', 'え');
    const change = await diaryForm({ style: 'text', body: 'もじだけ', weather: 'sunny', image: null, discardImage: 'true' });
    expect((await client.putForm('/api/v1/me/diaries/2026-11-01', change)).status).toBe(200);
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as { diaries: Record<string, unknown>[] };
    expect(manifest.diaries).toEqual([{ date: '2026-11-01', style: 'text', body: 'もじだけ', weather: 'sunny' }]);
    expect(Object.keys(files).filter((name) => name.startsWith('images/'))).toEqual([]);
  });
});

