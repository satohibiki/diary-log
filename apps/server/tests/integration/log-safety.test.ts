import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext, lastOtp } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { loginWithPassword, registerUser, stepUpWithPassword } from '../helpers/flows.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(async () => {
  await resetDb();
  ctx.outbox.length = 0;
  ctx.logs.length = 0;
});
afterAll(closeDb);

describe('log safety', () => {
  it('never writes diary content, email addresses, or one-time passwords to logs', async () => {
    // 004: パスワードで登録し、パスワードで本人確認する(パスキーでの登録の経路を削除したため)
    const { client } = await registerUser(ctx, 'alice', 'log-secret@example.com');
    const otps = [lastOtp(ctx.outbox)];
    await createDiary(client, '2026-12-24', 'ログに でては いけない ひみつの ぶんしょう');
    await client.get('/api/v1/users/alice/diaries/2026-12-24');
    await stepUpWithPassword(client);
    await client.post('/api/v1/me/email-change/start', { email: 'log-new@example.com' });
    otps.push(lastOtp(ctx.outbox));
    // 失敗する要求もログに残る
    await client.post('/api/v1/me/email-change/verify', { code: '00000000' });
    await ctx.client().post('/api/v1/auth/recovery/start', { handle: 'alice' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    otps.push(lastOtp(ctx.outbox));

    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(5);
    for (const secret of ['ひみつの ぶんしょう', 'log-secret@example.com', 'log-new@example.com', ...otps]) {
      expect(logs).not.toContain(secret);
    }
    expect(logs).not.toContain('month=');
  });

  // 006 FR-016: 共有用の画像の取得でも、文章・画像のバイト列・メールアドレスをログに出さない
  it('never writes diary content or email addresses to logs when fetching an image to share', async () => {
    const { client } = await registerUser(ctx, 'alice', 'share-secret@example.com');
    await createDiary(client, '2026-12-24', 'きょうゆうの ひみつの ぶんしょう');
    ctx.logs.length = 0;
    const res = await client.get('/api/v1/me/diaries/2026-12-24/image');
    expect(res.status).toBe(200);
    const image = Buffer.from(await res.arrayBuffer());
    await client.get('/api/v1/me/diaries/2026-12-25/image');

    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(0);
    for (const secret of ['ひみつの ぶんしょう', 'share-secret@example.com', image.subarray(0, 64).toString('base64'), image.subarray(0, 64).toString('hex')]) {
      expect(logs).not.toContain(secret);
    }
  });

  // 008 FR-016: テキスト日記・1行日記の作成と検証エラーでも文章をログに出さない
  it('never writes the body of text and one line diaries to logs', async () => {
    const { client } = await registerUser(ctx, 'alice', 'style-secret@example.com');
    ctx.logs.length = 0;
    const send = async (fields: Parameters<typeof diaryForm>[0]) =>
      client.postForm('/api/v1/me/diaries', await diaryForm({ image: null, ...fields }));
    expect((await send({ date: '2026-12-20', style: 'text', body: 'てきすとの ひみつ', weather: 'sunny' })).status).toBe(201);
    expect((await send({ date: '2026-12-21', style: 'line', body: 'いちぎょうの ひみつ' })).status).toBe(201);
    expect((await send({ date: '2026-12-22', style: 'line', body: 'かいぎょうの\nひみつ' })).status).toBe(422);
    expect((await send({ date: '2026-12-23', style: 'line', body: `ちょうかの ひみつ${'あ'.repeat(50)}` })).status).toBe(422);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(3);
    for (const secret of ['てきすとの ひみつ', 'いちぎょうの ひみつ', 'かいぎょうの', 'ちょうかの ひみつ', 'style-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 008 FR-016: スタイルの変更の要求でも文章をログに出さない
  it('never writes the body to logs when changing the style', async () => {
    const { client } = await registerUser(ctx, 'alice', 'change-secret@example.com');
    await createDiary(client, '2026-12-19', 'へんこうまえの ひみつ');
    ctx.logs.length = 0;
    const change = async (fields: Parameters<typeof diaryForm>[0]) =>
      client.putForm('/api/v1/me/diaries/2026-12-19', await diaryForm({ image: null, ...fields }));
    expect((await change({ style: 'line', body: 'かいぎょうの\nひみつ', discardImage: 'true' })).status).toBe(422);
    expect((await change({ style: 'text', body: 'へんこうごの ひみつ', weather: 'sunny' })).status).toBe(422);
    expect((await change({ style: 'text', body: 'へんこうごの ひみつ', weather: 'sunny', discardImage: 'true' })).status).toBe(200);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(2);
    for (const secret of ['へんこうまえの ひみつ', 'かいぎょうの', 'へんこうごの ひみつ', 'change-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 010 FR-014: お気に入りの登録・解除で、本文・印の値をログに出さない
  it('never writes the body or the favorite value to logs when toggling a favorite', async () => {
    const { client } = await registerUser(ctx, 'alice', 'fav-secret@example.com');
    await createDiary(client, '2026-12-18', 'おきにいりの ひみつの ぶんしょう');
    ctx.logs.length = 0;
    expect((await client.put('/api/v1/me/diaries/2026-12-18/favorite', { favorite: true })).status).toBe(200);
    expect((await client.put('/api/v1/me/diaries/2026-12-18/favorite', { favorite: false })).status).toBe(200);
    expect((await client.put('/api/v1/me/diaries/2026-12-18/favorite', { favorite: 'おきにいりの ひみつ' })).status).toBe(422);
    expect((await client.put('/api/v1/me/diaries/2026-12-19/favorite', { favorite: true })).status).toBe(404);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(3);
    for (const secret of ['ひみつの ぶんしょう', 'おきにいりの ひみつ', '"favorite"', 'fav-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 010 FR-014: お気に入り一覧の取得で、本文・印の値・お気に入りの日付をログに出さない
  it('never writes the body, the favorite value or favorite dates to logs when listing favorites', async () => {
    const { client } = await registerUser(ctx, 'alice', 'list-secret@example.com');
    await createDiary(client, '2026-12-17', 'いちらんの ひみつの ぶんしょう');
    await client.put('/api/v1/me/diaries/2026-12-17/favorite', { favorite: true });
    ctx.logs.length = 0;
    expect((await client.get('/api/v1/me/favorites')).status).toBe(200);
    expect((await client.get('/api/v1/me/favorites?cursor=xxxx')).status).toBe(422);
    // 読み込みの失敗(内容が不正な行)
    await createDiary(client, '2026-12-16', 'こわれる ぶんしょう');
    await ctx.deps.db.execute(sql`UPDATE diaries SET content_enc = '\\x00'::bytea WHERE diary_date = '2026-12-16'`);
    expect((await client.get('/api/v1/me/favorites')).status).toBe(500);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(2);
    for (const secret of ['ひみつの ぶんしょう', 'こわれる ぶんしょう', '"favorite"', '2026-12-17', 'list-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 010 FR-014: カレンダーの取得で、本文・印の値・お気に入りの日付をログに出さない
  it('never writes the body, the favorite value or favorite dates to logs when loading the calendar', async () => {
    const { client } = await registerUser(ctx, 'alice', 'cal-secret@example.com');
    await createDiary(client, '2026-12-15', 'かれんだーの ひみつの ぶんしょう');
    await client.put('/api/v1/me/diaries/2026-12-15/favorite', { favorite: true });
    ctx.logs.length = 0;
    const ok = await client.get('/api/v1/me/diaries?month=2026-12');
    expect(await ok.json()).toEqual({ dates: ['2026-12-15'], favoriteDates: ['2026-12-15'] });
    expect((await client.get('/api/v1/me/diaries?month=2026-13')).status).toBe(422);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(1);
    for (const secret of ['ひみつの ぶんしょう', '"favorite"', 'favoriteDates', '2026-12-15', 'month=', 'cal-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 004 SC-005: パスワードはログにもメールにも出ない
  it('never writes passwords to logs or emails', async () => {
    const password = 'log-secret-passphrase-2026';
    await registerUser(ctx, 'alice', 'alice@example.com', password);
    await loginWithPassword(ctx, 'alice', password);
    await loginWithPassword(ctx, 'alice', 'log-wrong-passphrase-2026');
    const { client } = await loginWithPassword(ctx, 'alice', password);
    await client.post('/api/v1/auth/login/device/verify', { code: lastOtp(ctx.outbox) });
    await ctx.client().post('/api/v1/auth/registration/start', { handle: 'bobby', email: 'b@example.com' });

    const everything = [...ctx.logs, ...ctx.outbox.map((m) => `${m.subject}\n${m.text}`)].join('\n');
    expect(ctx.logs.length).toBeGreaterThan(3);
    for (const secret of [password, 'log-wrong-passphrase-2026']) expect(everything).not.toContain(secret);
  });

  // 011 FR-021: コメントの投稿(成功・検証エラー・回数制限)で、本文・ハンドル・日付をログに出さない
  it('never writes the comment text, the handles or the diary date to logs when posting comments', async () => {
    const owner = await createUser(ctx, { handle: 'ownerlog', visibility: 'public' });
    const writer = await createUser(ctx, { handle: 'writerlog' });
    await follow(ctx, writer, owner);
    await createDiary(await loginAs(ctx, owner), '2026-12-11', 'こめんと される にっき');
    const w = await loginAs(ctx, writer);
    ctx.logs.length = 0;
    const path = '/api/v1/users/ownerlog/diaries/2026-12-11/comments';
    expect((await w.post(path, { body: 'ひみつの こめんと' })).status).toBe(201);
    expect((await w.post(path, { body: '' })).status).toBe(422);
    expect((await w.post(path, { body: `ちょうか ひみつ${'あ'.repeat(200)}` })).status).toBe(422);
    for (let i = 0; i < 10; i += 1) await w.post(path, { body: 'くりかえし' });
    expect((await w.post(path, { body: 'ひみつの こめんと' })).status).toBe(429);
    expect((await w.get(path)).status).toBe(200);
    expect((await w.get('/api/v1/users/nobody/diaries/2026-12-11/comments')).status).toBe(404);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(10);
    for (const secret of ['ひみつの こめんと', 'ちょうか ひみつ', 'くりかえし', 'ownerlog', 'writerlog', 'nobody', '2026-12-11', writer.id, owner.id]) {
      expect(logs).not.toContain(secret);
    }
  });

  // 011 FR-021: 要求のログの path は一致したルートのパターンで、対象の日記(ハンドルと日付)が残らない
  describe('request log path (011)', () => {
    const requestLogs = () =>
      ctx.logs.map((line) => JSON.parse(line) as { event: string; path?: string; status?: number }).filter((l) => l.event === 'request');

    it('logs the matched route pattern instead of the actual path', async () => {
      const { client } = await registerUser(ctx, 'alice', 'path-secret@example.com');
      await createDiary(client, '2026-12-14', 'ぱすの ひみつ');
      ctx.logs.length = 0;
      expect((await client.get('/api/v1/users/alice/diaries/2026-12-14')).status).toBe(200);
      expect((await client.get('/api/v1/users/alice/diaries/2026-12-14/image')).status).toBe(200);
      expect((await client.get('/api/v1/users/nobody/diaries/2026-12-14')).status).toBe(404);
      expect((await client.get('/api/v1/me/diaries/2026-12-14/image')).status).toBe(200);

      const logs = requestLogs();
      expect(logs.map((l) => l.path)).toEqual([
        '/api/v1/users/:handle/diaries/:date',
        '/api/v1/users/:handle/diaries/:date/image',
        '/api/v1/users/:handle/diaries/:date',
        '/api/v1/me/diaries/:date/image',
      ]);
      const text = ctx.logs.join('\n');
      for (const secret of ['alice', 'nobody', '2026-12-14']) expect(text).not.toContain(secret);
    });

    it('logs a catch-all pattern for requests that match no concrete route', async () => {
      const { client } = await registerUser(ctx, 'alice', 'path2-secret@example.com');
      ctx.logs.length = 0;
      expect((await client.get('/api/v1/secret-handle-xyz/2026-12-13')).status).toBe(404);
      expect((await ctx.client().get('/users/secret-handle-xyz/2026-12-13')).status).toBe(200);
      const paths = requestLogs().map((l) => l.path);
      expect(paths).toHaveLength(2);
      // どのルートにも一致しない要求は、ワイルドカードのパターン(または unmatched)で、実際のパスを含まない
      for (const path of paths) expect(path === 'unmatched' || path?.includes('*')).toBe(true);
      expect(ctx.logs.join('\n')).not.toContain('secret-handle-xyz');
      expect(ctx.logs.join('\n')).not.toContain('2026-12-13');
    });

    it('also logs the route pattern for unhandled errors', async () => {
      const { client } = await registerUser(ctx, 'alice', 'path3-secret@example.com');
      await createDiary(client, '2026-12-12', 'こわれる ぶんしょう');
      await ctx.deps.db.execute(sql`UPDATE diaries SET content_enc = '\\x00'::bytea WHERE diary_date = '2026-12-12'`);
      ctx.logs.length = 0;
      expect((await client.get('/api/v1/users/alice/diaries/2026-12-12')).status).toBe(500);
      const text = ctx.logs.join('\n');
      expect(text).toContain('unhandled-error');
      expect(text).not.toContain('2026-12-12');
      expect(text).not.toContain('alice');
    });
  });
});
