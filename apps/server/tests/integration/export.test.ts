import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import sharp from 'sharp';
import { unzipSync, strFromU8 } from 'fflate';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';
import { DEFAULT_PASSWORD, registerUser } from '../helpers/flows.ts';
import { aad } from '../../src/platform/crypto.ts';
import { diaries, users } from '../../src/platform/db/schema.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

type Manifest = { schemaVersion: number; diaries: { date: string; body: string; weather: string; image: string }[] };

describe('GET /me/export', () => {
  // 010: エクスポート形式を schemaVersion 3 に改訂したため、版の期待値を 3 にし、各日記に favorite を加えた(contracts/export-format.md)
  // 022: schemaVersion 4(各日記に tags)に改訂したため、版の期待値を 4 にした
  // 035 FR-023 による仕様変更: 最上位に coverDecorations が加わり schemaVersion 5 になったため、版の期待値を 5 にした
  // 038 FR-014 による仕様変更: 最上位に backCoverDecorations が加わり schemaVersion 6 になったため、版の期待値を 6 にした
  it('returns a ZIP with manifest.json (schemaVersion 7) and every image', async () => {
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
    expect(manifest.schemaVersion).toBe(7);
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

// 008: 3スタイルのエクスポート(contracts/export-format.md。010 で favorite、022 で tags を加えた)
describe('GET /me/export with diary styles', () => {
  it('exports the style of each diary and images only for picture diaries', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await createDiary(client, '2026-11-01', 'え');
    expect((await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy', image: null }))).status).toBe(201);
    expect((await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-03', style: 'line', body: 'いち', weather: 'sunny', image: null }))).status).toBe(201);
    expect((await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-04', style: 'line', body: 'なし', image: null }))).status).toBe(201);
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as { schemaVersion: number; diaries: Record<string, unknown>[] };
    expect(manifest.schemaVersion).toBe(7);
    expect(manifest.diaries).toEqual([
      { date: '2026-11-01', style: 'picture', body: 'え', weather: 'sunny', image: 'images/2026-11-01.webp', favorite: false, tags: [], draft: false },
      { date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy', favorite: false, tags: [], draft: false },
      { date: '2026-11-03', style: 'line', body: 'いち', weather: 'sunny', favorite: false, tags: [], draft: false },
      { date: '2026-11-04', style: 'line', body: 'なし', favorite: false, tags: [], draft: false },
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
    expect(manifest.diaries).toEqual([{ date: '2026-11-01', style: 'text', body: 'もじだけ', weather: 'sunny', favorite: false, tags: [], draft: false }]);
    expect(Object.keys(files).filter((name) => name.startsWith('images/'))).toEqual([]);
  });

  // 010 FR-010: お気に入りの印を含めてエクスポートする。登録日時・件数は含めない
  it('exports favorite per diary and nothing else about it', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await createDiary(client, '2026-11-01', 'え');
    await createDiary(client, '2026-11-02', 'ふつう');
    await client.put('/api/v1/me/diaries/2026-11-01/favorite', { favorite: true });
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    const raw = strFromU8(files['manifest.json'] ?? new Uint8Array());
    const manifest = JSON.parse(raw) as { schemaVersion: number; diaries: Record<string, unknown>[]; [key: string]: unknown };
    // 035 FR-023 による仕様変更: 最上位に coverDecorations が加わる
    // 038 FR-014 による仕様変更: 最上位に backCoverDecorations が加わる
    expect(Object.keys(manifest).sort()).toEqual(['backCoverDecorations', 'coverDecorations', 'diaries', 'exportedAt', 'schemaVersion']);
    expect(manifest.diaries.map((d) => [d.date, d.favorite])).toEqual([
      ['2026-11-01', true],
      ['2026-11-02', false],
    ]);
    for (const d of manifest.diaries) expect(Object.keys(d).sort()).toEqual(['body', 'date', 'draft', 'favorite', 'image', 'style', 'tags', 'weather']);
  });
});

// 011 FR-019: 「いいね」・コメントはエクスポートに含めない(エクスポートの形式は変えない)
describe('GET /me/export with reactions (011)', () => {
  async function exported(client: Awaited<ReturnType<typeof loginAs>>) {
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    return { files, manifest: strFromU8(files['manifest.json'] ?? new Uint8Array()) };
  }

  it('is the same with and without reactions, and contains neither comment text nor writers', async () => {
    const alice = await createUser(ctx, { handle: 'alice', nickname: 'アリス', visibility: 'public' });
    const bob = await createUser(ctx, { handle: 'bobby', nickname: 'ボブ' });
    await follow(ctx, bob, alice);
    const a = await loginAs(ctx, alice);
    const b = await loginAs(ctx, bob);
    await createDiary(a, '2026-11-01', 'こめんと される にっき');
    const before = await exported(a);

    expect((await b.put('/api/v1/users/alice/diaries/2026-11-01/like', { liked: true })).status).toBe(200);
    expect((await b.post('/api/v1/users/alice/diaries/2026-11-01/comments', { body: 'エクスポートに でない こめんと' })).status).toBe(201);
    expect((await a.post('/api/v1/users/alice/diaries/2026-11-01/comments', { body: 'ほんにんの へんしん' })).status).toBe(201);

    const after = await exported(a);
    expect(Object.keys(after.files).sort()).toEqual(Object.keys(before.files).sort());
    // 書き出した時刻だけが違う
    const withoutTime = (text: string) => ({ ...(JSON.parse(text) as Record<string, unknown>), exportedAt: undefined });
    expect(withoutTime(after.manifest)).toEqual(withoutTime(before.manifest));
    for (const secret of ['エクスポートに でない', 'ほんにんの へんしん', 'ボブ', 'bobby', 'liked', 'comment', 'unread']) {
      expect(after.manifest).not.toContain(secret);
      for (const [name, file] of Object.entries(after.files)) {
        if (name !== 'manifest.json') expect(Buffer.from(file).includes(Buffer.from(secret))).toBe(false);
      }
    }
    expect((JSON.parse(after.manifest) as Manifest).schemaVersion).toBe(7);
  });
});

// 022 FR-022: schemaVersion 4。各日記に tags を必ず含める(contracts/export-format.md)
describe('GET /me/export with tags (022)', () => {
  const manifestOf = async (client: Awaited<ReturnType<typeof loginAs>>) => {
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    return JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as { schemaVersion: number; diaries: { date: string; tags: string[] }[] };
  };

  it('exports the saved tags in order, in the normalized spelling, and [] when there are none', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await createDiary(client, '2026-11-01', 'a', ['旅行', 'Travel']);
    await createDiary(client, '2026-11-02', 'b');
    await createDiary(client, '2026-11-03', 'c', ['ｔｒａｖｅｌ']);
    const manifest = await manifestOf(client);
    expect(manifest.schemaVersion).toBe(7);
    expect(manifest.diaries.map((d) => [d.date, d.tags])).toEqual([
      ['2026-11-01', ['旅行', 'Travel']],
      ['2026-11-02', []],
      ['2026-11-03', ['travel']],
    ]);
  });

  it('exports diaries saved before this feature with tags: []', async () => {
    const user = await createUser(ctx, { handle: 'alice' });
    const id = randomUUID();
    const sealed = ctx.deps.cipher.encrypt(Buffer.from(JSON.stringify({ style: 'text', body: 'まえの', weather: 'sunny', favorite: 1 })), aad('diary.content', id));
    await ctx.deps.db.insert(diaries).values({ id, userId: user.id, diaryDate: '2026-11-01', contentEnc: sealed.ciphertext, imageEnc: null, keyVersion: sealed.keyVersion });
    const manifest = await manifestOf(await loginAs(ctx, user));
    expect(manifest.diaries).toMatchObject([{ date: '2026-11-01', tags: [] }]);
  });

  it('never writes the tags to the logs when the export fails', async () => {
    const user = await createUser(ctx, { handle: 'alice' });
    const client = await loginAs(ctx, user);
    await createDiary(client, '2026-11-01', 'a', ['ひみつのタグ']);
    await ctx.deps.db.execute(sql`UPDATE diaries SET content_enc = '\\x00'::bytea`);
    ctx.logs.length = 0;
    await client.get('/api/v1/me/export').then((res) => res.arrayBuffer()).catch(() => undefined);
    expect(ctx.logs.join('\n')).not.toContain('ひみつのタグ');
  });
});

// 035 FR-023、contracts/export-format.md: schemaVersion 5。最上位に coverDecorations を必ず含める
describe('GET /me/export with cover decorations (035)', () => {
  const manifestOf = async (client: Awaited<ReturnType<typeof loginAs>>) => {
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    return JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as { schemaVersion: number; coverDecorations: unknown };
  };
  const decorations = [
    { kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 },
    { kind: 'emoji', text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
  ];

  it('has schemaVersion 7 and coverDecorations: [] when there are none', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    const manifest = await manifestOf(client);
    expect(manifest.schemaVersion).toBe(7);
    expect(manifest.coverDecorations).toEqual([]);
  });

  it('exports the saved decorations in order', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await client.put('/api/v1/me/cover', { decorations });
    expect((await manifestOf(client)).coverDecorations).toEqual(decorations);
  });

  it("does not include another user's decorations", async () => {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    const bob = await loginAs(ctx, await createUser(ctx, { handle: 'bobby' }));
    await bob.put('/api/v1/me/cover', { decorations });
    expect((await manifestOf(alice)).coverDecorations).toEqual([]);
  });
});

// 038 FR-014、contracts/export-format.md: schemaVersion 6。最上位に backCoverDecorations を必ず含める
describe('GET /me/export with back cover decorations (038)', () => {
  const manifestOf = async (client: Awaited<ReturnType<typeof loginAs>>) => {
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    return JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as { schemaVersion: number; coverDecorations: unknown; backCoverDecorations: unknown };
  };
  const front = [{ kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 }];
  const back = [
    { kind: 'text', text: 'おしまい', x: 0.5, y: 0.5, size: 0.12 },
    { kind: 'emoji', text: '🌙', x: 0.7, y: 0.8, size: 0.2 },
  ];

  it('has schemaVersion 6 and backCoverDecorations: [] when there are none', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    const manifest = await manifestOf(client);
    expect(manifest.schemaVersion).toBe(7);
    expect(manifest.backCoverDecorations).toEqual([]);
  });

  it('exports the front and back decorations separately, in order', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await client.put('/api/v1/me/cover', { decorations: front });
    await client.put('/api/v1/me/back-cover', { decorations: back });
    const manifest = await manifestOf(client);
    expect(manifest.coverDecorations).toEqual(front);
    expect(manifest.backCoverDecorations).toEqual(back);
  });

  it('exports only the back cover when the front is empty (no mix-up)', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await client.put('/api/v1/me/back-cover', { decorations: back });
    const manifest = await manifestOf(client);
    expect(manifest.coverDecorations).toEqual([]);
    expect(manifest.backCoverDecorations).toEqual(back);
  });

  it("does not include another user's back cover decorations", async () => {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    const bob = await loginAs(ctx, await createUser(ctx, { handle: 'bobby' }));
    await bob.put('/api/v1/me/back-cover', { decorations: back });
    expect((await manifestOf(alice)).backCoverDecorations).toEqual([]);
  });
});

// 057 FR-021、contracts/export-format.md: schemaVersion 7。各日記に draft を必ず含める
describe('GET /me/export with drafts (057)', () => {
  it('exports every diary with draft, and drafts without image or weather when they have none (US4-1)', async () => {
    const client = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await createDiary(client, '2026-11-01', 'こうかい');
    const draft = (date: string, fields: Parameters<typeof diaryForm>[0]) =>
      diaryForm({ date, image: null, draft: 'true', ...fields }).then((form) => client.postForm('/api/v1/me/diaries', form));
    expect((await draft('2026-11-02', { body: '', tags: JSON.stringify(['たび']) })).status).toBe(201);
    expect((await draft('2026-11-03', { style: 'text', body: 'かきかけ' })).status).toBe(201);
    const files = unzipSync(new Uint8Array(await (await client.get('/api/v1/me/export')).arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files['manifest.json'] ?? new Uint8Array())) as { schemaVersion: number; diaries: Record<string, unknown>[] };
    expect(manifest.schemaVersion).toBe(7);
    expect(manifest.diaries).toEqual([
      { date: '2026-11-01', style: 'picture', body: 'こうかい', weather: 'sunny', image: 'images/2026-11-01.webp', favorite: false, tags: [], draft: false },
      { date: '2026-11-02', style: 'picture', body: '', favorite: false, tags: ['たび'], draft: true },
      { date: '2026-11-03', style: 'text', body: 'かきかけ', favorite: false, tags: [], draft: true },
    ]);
    expect(Object.keys(files).sort()).toEqual(['images/2026-11-01.webp', 'manifest.json']);
  });
});
