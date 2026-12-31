import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { coverDecorations, users } from '../../src/platform/db/schema.ts';
import { backfillEmailLookup, emailLookupOf } from '../../src/profile/email-lookup.ts';
import { buildTestContext, lastOtp } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { createPasskeyUser, loginWithPassword, registerUser, stepUpWithPassword } from '../helpers/flows.ts';
import { requestRecoveryCode } from '../helpers/recovery.ts';
import type { SoftwareAuthenticator } from '../helpers/software-authenticator.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

// 日記の日付は過去の固定値にする。ログの各行は実行した時刻(time)を持つため、実行日以降の日付を使うと、
// 漏えいがなくても「ログに日付がない」の検査が失敗する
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
    await createDiary(client, '2020-12-24', 'ログに でては いけない ひみつの ぶんしょう');
    await client.get('/api/v1/users/alice/diaries/2020-12-24');
    await stepUpWithPassword(client);
    await client.post('/api/v1/me/email-change/start', { email: 'log-new@example.com' });
    otps.push(lastOtp(ctx.outbox));
    // 失敗する要求もログに残る
    await client.post('/api/v1/me/email-change/verify', { code: '00000000' });
    await requestRecoveryCode(ctx, ctx.client(), 'alice');
    otps.push(lastOtp(ctx.outbox));

    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(5);
    for (const secret of ['ひみつの ぶんしょう', 'log-secret@example.com', 'log-new@example.com', ...otps]) {
      expect(logs).not.toContain(secret);
    }
    expect(logs).not.toContain('month=');
  });

  // 035 FR-026: 表紙の飾りの保存・422・ノート・表紙の一覧・エクスポートの経路で、飾りの文字をログに出さない
  // (既存のログの規則の確認のため、書いた時点で通る)
  it('never writes cover decoration text to logs', async () => {
    const { client } = await registerUser(ctx, 'alice', 'cover-log@example.com');
    const bob = await createUser(ctx, { handle: 'bobby', visibility: 'public' });
    await follow(ctx, await createUser(ctx, { handle: 'carol' }), bob);
    await createDiary(client, '2020-12-24', 'ふつうの ぶん');
    const secret = 'ログに でない かざり';
    const emoji = '🫩';
    const decorations = [
      { kind: 'text', text: secret, x: 0.5, y: 0.5, size: 0.1 },
      { kind: 'emoji', text: emoji, x: 0.2, y: 0.2, size: 0.1 },
    ];
    expect((await client.put('/api/v1/me/cover', { decorations })).status).toBe(200);
    // 422(範囲外)でも値を出さない
    expect((await client.put('/api/v1/me/cover', { decorations: [{ ...decorations[0], x: 9 }] })).status).toBe(422);
    await client.get('/api/v1/me/cover');
    await client.get('/api/v1/users/alice/notebook');
    await client.get('/api/v1/feed/notebooks');
    await client.get('/api/v1/me/export');
    await new Promise((resolve) => setTimeout(resolve, 20));
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(3);
    expect(logs).not.toContain(secret);
    expect(logs).not.toContain(emoji);
    expect(logs).not.toContain('cover-log@example.com');
  });

  // 038 FR-017: 裏表紙の飾りの保存・422・ノート・エクスポート・不正な暗号文でノートが失敗する経路でも、飾りの文字をログに出さない
  it('never writes back cover decoration text to logs', async () => {
    const { client, userId } = await registerUser(ctx, 'alice', 'back-log@example.com');
    await createDiary(client, '2020-12-24', 'ふつうの ぶん');
    const secret = 'うらに でない かざり';
    const emoji = '🫨';
    const decorations = [
      { kind: 'text', text: secret, x: 0.5, y: 0.5, size: 0.1 },
      { kind: 'emoji', text: emoji, x: 0.2, y: 0.2, size: 0.1 },
    ];
    expect((await client.put('/api/v1/me/back-cover', { decorations })).status).toBe(200);
    expect((await client.put('/api/v1/me/back-cover', { decorations: [{ ...decorations[0], x: 9 }] })).status).toBe(422);
    await client.get('/api/v1/me/back-cover');
    await client.get('/api/v1/users/alice/notebook');
    await client.get('/api/v1/me/export');
    // 不正な暗号文(規則違反)でノートの応答が失敗しても、内容を出さない
    const sealed = ctx.deps.cipher.encrypt(Buffer.from(JSON.stringify({ decorations: [{ kind: 'text', text: secret, x: 9, y: 0.5, size: 0.1 }] })), `cover.back.decorations:${userId}`);
    await ctx.deps.db.update(coverDecorations).set({ contentEnc: sealed.ciphertext, keyVersion: sealed.keyVersion }).where(eq(coverDecorations.userId, userId));
    expect((await client.get('/api/v1/users/alice/notebook')).status).toBe(500);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(3);
    expect(logs).not.toContain(secret);
    expect(logs).not.toContain(emoji);
    expect(logs).not.toContain('back-log@example.com');
  });

  // 006 FR-016: 共有用の画像の取得でも、文章・画像のバイト列・メールアドレスをログに出さない
  it('never writes diary content or email addresses to logs when fetching an image to share', async () => {
    const { client } = await registerUser(ctx, 'alice', 'share-secret@example.com');
    await createDiary(client, '2020-12-24', 'きょうゆうの ひみつの ぶんしょう');
    ctx.logs.length = 0;
    const res = await client.get('/api/v1/me/diaries/2020-12-24/image');
    expect(res.status).toBe(200);
    const image = Buffer.from(await res.arrayBuffer());
    await client.get('/api/v1/me/diaries/2020-12-25/image');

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
    expect((await send({ date: '2020-12-20', style: 'text', body: 'てきすとの ひみつ', weather: 'sunny' })).status).toBe(201);
    expect((await send({ date: '2020-12-21', style: 'line', body: 'いちぎょうの ひみつ' })).status).toBe(201);
    expect((await send({ date: '2020-12-22', style: 'line', body: 'かいぎょうの\nひみつ' })).status).toBe(422);
    expect((await send({ date: '2020-12-23', style: 'line', body: `ちょうかの ひみつ${'あ'.repeat(50)}` })).status).toBe(422);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(3);
    for (const secret of ['てきすとの ひみつ', 'いちぎょうの ひみつ', 'かいぎょうの', 'ちょうかの ひみつ', 'style-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 057: 下書きの作成(成功・検証エラー)でも、本文と下書きの状態をログに出さない
  it('never writes the body or the draft state to logs when saving drafts', async () => {
    const { client } = await registerUser(ctx, 'alice', 'draft-secret@example.com');
    ctx.logs.length = 0;
    const send = async (fields: Parameters<typeof diaryForm>[0]) =>
      client.postForm('/api/v1/me/diaries', await diaryForm({ image: null, draft: 'true', ...fields }));
    expect((await send({ date: '2020-12-20', body: 'したがきの ひみつ' })).status).toBe(201);
    expect((await send({ date: '2020-12-21', style: 'line', body: 'かいぎょうの\nしたがき' })).status).toBe(422);
    expect((await send({ date: '2020-12-22', body: '' })).status).toBe(422);
    expect((await send({ date: '2020-12-23', body: 'ふせいな したがき', draft: 'ひみつの じょうたい' })).status).toBe(422);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(3);
    for (const secret of ['したがきの ひみつ', 'かいぎょうの', 'ふせいな したがき', 'ひみつの じょうたい', 'draft-secret@example.com', 'draft']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 008 FR-016: スタイルの変更の要求でも文章をログに出さない
  it('never writes the body to logs when changing the style', async () => {
    const { client } = await registerUser(ctx, 'alice', 'change-secret@example.com');
    await createDiary(client, '2020-12-19', 'へんこうまえの ひみつ');
    ctx.logs.length = 0;
    const change = async (fields: Parameters<typeof diaryForm>[0]) =>
      client.putForm('/api/v1/me/diaries/2020-12-19', await diaryForm({ image: null, ...fields }));
    expect((await change({ style: 'line', body: 'かいぎょうの\nひみつ', discardImage: 'true' })).status).toBe(422);
    expect((await change({ style: 'text', body: 'へんこうごの ひみつ', weather: 'sunny' })).status).toBe(422);
    expect((await change({ style: 'text', body: 'へんこうごの ひみつ', weather: 'sunny', discardImage: 'true' })).status).toBe(200);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(2);
    for (const secret of ['へんこうまえの ひみつ', 'かいぎょうの', 'へんこうごの ひみつ', 'change-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 022 FR-019: タグの付け外しの要求(成功・検証エラー)でも、タグの文字列をログに出さない
  it('never writes the tags to logs when creating and editing diaries', async () => {
    const { client } = await registerUser(ctx, 'alice', 'tag-secret@example.com');
    ctx.logs.length = 0;
    const send = async (date: string, tags: string) =>
      client.postForm('/api/v1/me/diaries', await diaryForm({ image: null, style: 'line', body: 'いち', date, tags }));
    expect((await send('2020-12-20', '["ひみつタグ"]')).status).toBe(201);
    expect((await send('2020-12-21', '["きょうの ひみつタグ"]')).status).toBe(422);
    expect((await send('2020-12-22', '["ひみつタグ","ひみつタグ"]')).status).toBe(422);
    const edit = await client.putForm('/api/v1/me/diaries/2020-12-20', await diaryForm({ image: null, style: 'line', body: 'に', tags: '["へんしゅうのひみつタグ"]' }));
    expect(edit.status).toBe(200);
    const bad = await client.putForm('/api/v1/me/diaries/2020-12-20', await diaryForm({ image: null, style: 'line', body: 'に', tags: '["a b ひみつ"]' }));
    expect(bad.status).toBe(422);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(3);
    for (const secret of ['ひみつタグ', 'へんしゅうのひみつタグ', 'a b ひみつ', 'tag-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 022 FR-019: 検索(成功・検証エラー・回数制限)と入力候補で、タグ・キーワード・カーソルをログに出さない
  it('never writes the search terms or the cursor to logs, and logs the route pattern only', async () => {
    const { client } = await registerUser(ctx, 'alice', 'search-secret@example.com');
    await createDiary(client, '2020-12-20', 'けんさくの ほんぶん', ['ひみつタグ']);
    ctx.logs.length = 0;
    expect((await client.post('/api/v1/search', { tags: ['ひみつタグ'], keywords: ['ひみつ語'] })).status).toBe(200);
    expect((await client.post('/api/v1/search', { tags: ['ひみつタグ'], cursor: 'ひみつカーソル' })).status).toBe(422);
    expect((await client.post('/api/v1/search', { tags: ['ひみつ タグ'] })).status).toBe(422);
    expect((await client.post('/api/v1/search', {})).status).toBe(422);
    expect((await client.get('/api/v1/me/tags')).status).toBe(200);
    for (let i = 0; i < 30; i++) await client.post('/api/v1/search', { tags: ['ひみつタグ'] });
    expect((await client.post('/api/v1/search', { tags: ['ひみつタグ'] })).status).toBe(429);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(5);
    for (const secret of ['ひみつタグ', 'ひみつ語', 'ひみつ タグ', 'ひみつカーソル', 'search-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
    expect(logs).toContain('/api/v1/search');
  });

  // 023 FR-018: ノートのページの取得で、date・before・after の値(読んでいる日付)をログに出さない。成功・404・422のどれでも
  it('never writes the date, before or after values of the notebook to logs', async () => {
    const { client } = await registerUser(ctx, 'alice', 'notebook-secret@example.com');
    await createDiary(client, '2020-11-15', 'ノートの ひみつの ぶんしょう');
    ctx.logs.length = 0;
    expect((await client.get('/api/v1/users/alice/notebook?date=2020-11-15')).status).toBe(200);
    expect((await client.get('/api/v1/users/alice/notebook?before=2020-11-16')).status).toBe(200);
    expect((await client.get('/api/v1/users/alice/notebook?after=2020-11-14')).status).toBe(200);
    expect((await client.get('/api/v1/users/alice/notebook?date=2020-11-17')).status).toBe(404);
    expect((await client.get('/api/v1/users/nobody/notebook?before=2020-11-18')).status).toBe(404);
    expect((await client.get('/api/v1/users/alice/notebook?date=2020-11-19&before=2020-11-20')).status).toBe(422);
    expect((await client.get('/api/v1/users/alice/notebook?after=2020-11-21&limit=0')).status).toBe(422);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(5);
    for (const secret of ['2020-11-1', '2020-11-2', 'ひみつの ぶんしょう', 'notebook-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
    expect(logs).toContain('/api/v1/users/:handle/notebook');
  });

  // 010 FR-014: お気に入りの登録・解除で、本文・印の値をログに出さない
  it('never writes the body or the favorite value to logs when toggling a favorite', async () => {
    const { client } = await registerUser(ctx, 'alice', 'fav-secret@example.com');
    await createDiary(client, '2020-12-18', 'おきにいりの ひみつの ぶんしょう');
    ctx.logs.length = 0;
    expect((await client.put('/api/v1/me/diaries/2020-12-18/favorite', { favorite: true })).status).toBe(200);
    expect((await client.put('/api/v1/me/diaries/2020-12-18/favorite', { favorite: false })).status).toBe(200);
    expect((await client.put('/api/v1/me/diaries/2020-12-18/favorite', { favorite: 'おきにいりの ひみつ' })).status).toBe(422);
    expect((await client.put('/api/v1/me/diaries/2020-12-19/favorite', { favorite: true })).status).toBe(404);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(3);
    for (const secret of ['ひみつの ぶんしょう', 'おきにいりの ひみつ', '"favorite"', 'fav-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 010 FR-014: お気に入り一覧の取得で、本文・印の値・お気に入りの日付をログに出さない
  it('never writes the body, the favorite value or favorite dates to logs when listing favorites', async () => {
    const { client } = await registerUser(ctx, 'alice', 'list-secret@example.com');
    await createDiary(client, '2020-12-17', 'いちらんの ひみつの ぶんしょう');
    await client.put('/api/v1/me/diaries/2020-12-17/favorite', { favorite: true });
    ctx.logs.length = 0;
    expect((await client.get('/api/v1/me/favorites')).status).toBe(200);
    expect((await client.get('/api/v1/me/favorites?cursor=xxxx')).status).toBe(422);
    // 読み込みの失敗(内容が不正な行)
    await createDiary(client, '2020-12-16', 'こわれる ぶんしょう');
    await ctx.deps.db.execute(sql`UPDATE diaries SET content_enc = '\\x00'::bytea WHERE diary_date = '2020-12-16'`);
    expect((await client.get('/api/v1/me/favorites')).status).toBe(500);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(2);
    for (const secret of ['ひみつの ぶんしょう', 'こわれる ぶんしょう', '"favorite"', '2020-12-17', 'list-secret@example.com']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 010 FR-014: カレンダーの取得で、本文・印の値・お気に入りの日付をログに出さない
  it('never writes the body, the favorite value or favorite dates to logs when loading the calendar', async () => {
    const { client } = await registerUser(ctx, 'alice', 'cal-secret@example.com');
    await createDiary(client, '2020-12-15', 'かれんだーの ひみつの ぶんしょう');
    await client.put('/api/v1/me/diaries/2020-12-15/favorite', { favorite: true });
    ctx.logs.length = 0;
    const ok = await client.get('/api/v1/me/diaries?month=2020-12');
    expect(await ok.json()).toEqual({ dates: ['2020-12-15'], favoriteDates: ['2020-12-15'], followingDates: [] });
    expect((await client.get('/api/v1/me/diaries?month=2026-13')).status).toBe(422);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(1);
    for (const secret of ['ひみつの ぶんしょう', '"favorite"', 'favoriteDates', '2020-12-15', 'month=', 'cal-secret@example.com']) {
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

  // 015 FR-009、SC-005: メールアドレスでのログイン(成功、失敗、重複、回数制限)と補完で、識別子と照合の値をログに出さない
  it('never writes the identifier, the password or the lookup value to logs when logging in with an email', async () => {
    const password = 'log-secret-passphrase-2026';
    const email = 'Mail-Secret@Example.com';
    await registerUser(ctx, 'maillog', email, password);
    await registerUser(ctx, 'twinlog', 'twin-secret@example.com', password);
    await registerUser(ctx, 'twinlog2', 'twin-secret@example.com', password);
    ctx.logs.length = 0;
    const status = async (identifier: string, secret = password) =>
      (await loginWithPassword(ctx, identifier, secret)).res.status;
    expect(await status(email)).toBe(202);
    expect(await status(email, 'log-wrong-passphrase-2026')).toBe(401);
    expect(await status('unknown-secret@example.com')).toBe(401);
    expect(await status('twin-secret@example.com')).toBe(401);
    expect(await status('maillog')).toBe(202);
    expect(await status(email)).toBe(429);
    await ctx.deps.db.update(users).set({ emailLookup: null });
    ctx.deps.logger.info('email-lookup-backfilled', { count: await backfillEmailLookup(ctx.deps) });

    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(6);
    const lookups = [email, 'unknown-secret@example.com', 'twin-secret@example.com'].map((address) =>
      emailLookupOf(ctx.deps.secrets, address).toString('hex'),
    );
    for (const secret of [email, email.toLowerCase(), 'unknown-secret@example.com', 'twin-secret@example.com', 'maillog', password, 'log-wrong-passphrase-2026', ...lookups]) {
      expect(logs).not.toContain(secret);
    }
  });

  // 019 FR-013、SC-006: メールアドレスでのパスキーのログイン(成功と失敗)で、識別子とパスキーの情報をログに出さない
  it('never writes the identifier or the credential id to logs when logging in with a passkey and an email', async () => {
    const alice = await createPasskeyUser(ctx, 'passlog', { email: 'Pass-Secret@Example.com' });
    const bobby = await createPasskeyUser(ctx, 'otherlog');
    ctx.logs.length = 0;
    const credentialIds: string[] = [];
    const status = async (identifier: string, authenticator: SoftwareAuthenticator) => {
      const client = ctx.client();
      const opts = await client.post('/api/v1/auth/login/options');
      const { challengeId, options } = (await opts.json()) as { challengeId: string; options: { challenge: string } };
      const credential = authenticator.get(options);
      credentialIds.push(credential.id);
      return (await client.post('/api/v1/auth/login/verify', { identifier, challengeId, credential })).status;
    };
    expect(await status('Pass-Secret@Example.com', alice.authenticator)).toBe(204);
    expect(await status('Pass-Secret@Example.com', bobby.authenticator)).toBe(401);
    expect(await status('unknown-pass@example.com', alice.authenticator)).toBe(401);

    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(5);
    const secrets = ['Pass-Secret@Example.com', 'pass-secret@example.com', 'unknown-pass@example.com', 'passlog', 'otherlog'];
    for (const secret of [...secrets, ...credentialIds]) expect(logs).not.toContain(secret);
  });

  // 011 FR-021: コメントの投稿(成功・検証エラー・回数制限)で、本文・ハンドル・日付をログに出さない
  it('never writes the comment text, the handles or the diary date to logs when posting comments', async () => {
    const owner = await createUser(ctx, { handle: 'ownerlog', visibility: 'public' });
    const writer = await createUser(ctx, { handle: 'writerlog' });
    await follow(ctx, writer, owner);
    await createDiary(await loginAs(ctx, owner), '2020-12-11', 'こめんと される にっき');
    const w = await loginAs(ctx, writer);
    ctx.logs.length = 0;
    const path = '/api/v1/users/ownerlog/diaries/2020-12-11/comments';
    expect((await w.post(path, { body: 'ひみつの こめんと' })).status).toBe(201);
    expect((await w.post(path, { body: '' })).status).toBe(422);
    expect((await w.post(path, { body: `ちょうか ひみつ${'あ'.repeat(200)}` })).status).toBe(422);
    for (let i = 0; i < 10; i += 1) await w.post(path, { body: 'くりかえし' });
    expect((await w.post(path, { body: 'ひみつの こめんと' })).status).toBe(429);
    expect((await w.get(path)).status).toBe(200);
    expect((await w.get('/api/v1/users/nobody/diaries/2020-12-11/comments')).status).toBe(404);
    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(10);
    for (const secret of ['ひみつの こめんと', 'ちょうか ひみつ', 'くりかえし', 'ownerlog', 'writerlog', 'nobody', '2020-12-11', writer.id, owner.id]) {
      expect(logs).not.toContain(secret);
    }
  });

  // 011 FR-021・SC-007: 「いいね」・削除・アバター・未読・既読化の成功と失敗で、ハンドル・日付・本文・利用者 ID をログに出さない
  it('never writes handles, dates, comment text or user ids to logs for likes, deletes, avatars, unread and read marking', async () => {
    const owner = await createUser(ctx, { handle: 'ownerlog2', nickname: 'おーなー', visibility: 'public' });
    const writer = await createUser(ctx, { handle: 'writerlog2', nickname: 'らいたー' });
    await follow(ctx, writer, owner);
    const o = await loginAs(ctx, owner);
    await createDiary(o, '2020-12-10', 'ろぐに でない にっき');
    const w = await loginAs(ctx, writer);
    const form = new FormData();
    form.set('image', new Blob([new Uint8Array(await makeImage('png', 64, 64))], { type: 'image/png' }), 'a');
    await w.putForm('/api/v1/me/avatar', form);
    const dayPath = '/api/v1/users/ownerlog2/diaries/2020-12-10';
    const created = (await (await w.post(`${dayPath}/comments`, { body: 'さいごまで ひみつの こめんと' })).json()) as { id: string };
    ctx.logs.length = 0;

    expect((await w.put(`${dayPath}/like`, { liked: true })).status).toBe(200);
    expect((await w.put(`${dayPath}/like`, { liked: 'ひみつ' })).status).toBe(422);
    expect((await o.put(`${dayPath}/like`, { liked: true })).status).toBe(409);
    expect((await w.put('/api/v1/users/nobody/diaries/2020-12-10/like', { liked: true })).status).toBe(404);
    const likes = (await (await w.get(`${dayPath}/likes`)).json()) as { items: { id: string }[] };
    expect((await w.get(`${dayPath}/reactions/${likes.items[0]?.id ?? ''}/avatar`)).status).toBe(200);
    expect((await w.get(`${dayPath}/reactions/not-a-uuid/avatar`)).status).toBe(404);
    expect((await o.get('/api/v1/me/reactions/unread')).status).toBe(200);
    expect((await o.get('/api/v1/me/reactions/unread?cursor=zzz')).status).toBe(422);
    const logged = ctx.logs.length;
    expect((await o.get('/api/v1/me/reactions/unread-count?handle=ownerlog2')).status).toBe(200);
    // 014 T7: 件数の確認で出すのは要求のログだけで、項目に件数を持たない
    const added = ctx.logs.slice(logged).map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ event: 'request', path: '/api/v1/me/reactions/unread-count', status: 200 });
    expect(Object.keys(added[0] ?? {})).not.toContain('count');
    expect((await o.post('/api/v1/me/diaries/2020-12-10/reactions/read', { ids: [created.id] })).status).toBe(204);
    expect((await o.post('/api/v1/me/diaries/2020-12-10/reactions/read', { ids: 'x' })).status).toBe(422);
    expect((await o.post('/api/v1/me/diaries/2020-12-09/reactions/read', { ids: [] })).status).toBe(404);
    expect((await w.delete(`${dayPath}/comments/${created.id}`)).status).toBe(204);
    expect((await w.delete(`${dayPath}/comments/${created.id}`)).status).toBe(404);

    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(10);
    for (const secret of ['ownerlog2', 'writerlog2', 'nobody', 'おーなー', 'らいたー', '2020-12-10', '2020-12-09', 'ひみつ', writer.id, owner.id, created.id, likes.items[0]?.id ?? 'x']) {
      expect(logs).not.toContain(secret);
    }
  });

  // 020 FR-011・脅威 T8: 件数を返す一覧と「いいね」の操作は、要求のログだけを出し、件数・ハンドル・日付を持たない
  it('writes only request logs, without counts, handles or dates, for the counted lists and the like toggle', async () => {
    const owner = await createUser(ctx, { handle: 'ownerlog3', visibility: 'public' });
    const writer = await createUser(ctx, { handle: 'writerlog3' });
    await follow(ctx, writer, owner);
    const o = await loginAs(ctx, owner);
    await createDiary(o, '2020-03-04', 'けんすうの にっき');
    const w = await loginAs(ctx, writer);
    ctx.logs.length = 0;

    expect((await w.put('/api/v1/users/ownerlog3/diaries/2020-03-04/like', { liked: true })).status).toBe(200);
    expect((await w.get('/api/v1/feed')).status).toBe(200);
    expect((await w.get('/api/v1/users/ownerlog3/diaries')).status).toBe(200);
    expect((await o.get('/api/v1/me/favorites')).status).toBe(200);
    expect((await o.get('/api/v1/me/reactions/unread')).status).toBe(200);

    const lines = ctx.logs.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(lines).toHaveLength(5);
    for (const line of lines) {
      expect(line.event).toBe('request');
      for (const key of ['count', 'likeCount', 'commentCount']) expect(Object.keys(line)).not.toContain(key);
    }
    const logs = ctx.logs.join('\n');
    for (const secret of ['ownerlog3', 'writerlog3', '2020-03-04', 'likeCount', 'commentCount']) expect(logs).not.toContain(secret);
  });

  // 011 FR-021: 要求のログの path は一致したルートのパターンで、対象の日記(ハンドルと日付)が残らない
  describe('request log path (011)', () => {
    const requestLogs = () =>
      ctx.logs.map((line) => JSON.parse(line) as { event: string; path?: string; status?: number }).filter((l) => l.event === 'request');

    it('logs the matched route pattern instead of the actual path', async () => {
      const { client } = await registerUser(ctx, 'alice', 'path-secret@example.com');
      await createDiary(client, '2020-12-14', 'ぱすの ひみつ');
      ctx.logs.length = 0;
      expect((await client.get('/api/v1/users/alice/diaries/2020-12-14')).status).toBe(200);
      expect((await client.get('/api/v1/users/alice/diaries/2020-12-14/image')).status).toBe(200);
      expect((await client.get('/api/v1/users/nobody/diaries/2020-12-14')).status).toBe(404);
      expect((await client.get('/api/v1/me/diaries/2020-12-14/image')).status).toBe(200);

      const logs = requestLogs();
      expect(logs.map((l) => l.path)).toEqual([
        '/api/v1/users/:handle/diaries/:date',
        '/api/v1/users/:handle/diaries/:date/image',
        '/api/v1/users/:handle/diaries/:date',
        '/api/v1/me/diaries/:date/image',
      ]);
      const text = ctx.logs.join('\n');
      for (const secret of ['alice', 'nobody', '2020-12-14']) expect(text).not.toContain(secret);
    });

    it('logs a catch-all pattern for requests that match no concrete route', async () => {
      const { client } = await registerUser(ctx, 'alice', 'path2-secret@example.com');
      ctx.logs.length = 0;
      expect((await client.get('/api/v1/secret-handle-xyz/2020-12-13')).status).toBe(404);
      expect((await ctx.client().get('/users/secret-handle-xyz/2020-12-13')).status).toBe(200);
      const paths = requestLogs().map((l) => l.path);
      expect(paths).toHaveLength(2);
      // どのルートにも一致しない要求は、ワイルドカードのパターン(または unmatched)で、実際のパスを含まない
      for (const path of paths) expect(path === 'unmatched' || path?.includes('*')).toBe(true);
      expect(ctx.logs.join('\n')).not.toContain('secret-handle-xyz');
      expect(ctx.logs.join('\n')).not.toContain('2020-12-13');
    });

    it('also logs the route pattern for unhandled errors', async () => {
      const { client } = await registerUser(ctx, 'alice', 'path3-secret@example.com');
      await createDiary(client, '2020-12-12', 'こわれる ぶんしょう');
      await ctx.deps.db.execute(sql`UPDATE diaries SET content_enc = '\\x00'::bytea WHERE diary_date = '2020-12-12'`);
      ctx.logs.length = 0;
      expect((await client.get('/api/v1/users/alice/diaries/2020-12-12')).status).toBe(500);
      const text = ctx.logs.join('\n');
      expect(text).toContain('unhandled-error');
      expect(text).not.toContain('2020-12-12');
      expect(text).not.toContain('alice');
    });
  });

  // 013 FR-019、脅威 T7: カレンダーの印と「みんなの日記」の要求でも、日付・相手のハンドル・ニックネーム・本文をログに出さない
  it('never writes dates, the friend’s handle or nickname, or the body when reading followingDates and the feed by date', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer-secret' });
    const friend = await createUser(ctx, { handle: 'friend-secret', nickname: 'ひみつの ともだち', visibility: 'public' });
    await follow(ctx, viewer, friend);
    await createDiary(await loginAs(ctx, friend), '2026-11-05', 'ともだちの ひみつの ぶんしょう');
    const client = await loginAs(ctx, viewer);
    ctx.logs.length = 0;
    const month = await client.get('/api/v1/me/diaries?month=2026-11');
    expect(((await month.json()) as { followingDates: string[] }).followingDates).toEqual(['2026-11-05']);
    const feed = await client.get('/api/v1/feed?date=2026-11-05');
    expect(((await feed.json()) as { items: unknown[] }).items).toHaveLength(1);
    await client.get('/api/v1/feed?date=2026-11-05&date=2026-11-06');
    await client.get('/api/v1/feed?date=2026-13-01');

    const logs = ctx.logs.join('\n');
    expect(ctx.logs.length).toBeGreaterThan(0);
    for (const secret of ['2026-11-05', '2026-11-06', '2026-13-01', 'month=', 'date=', 'friend-secret', 'ひみつの ともだち', 'ひみつの ぶんしょう']) {
      expect(logs).not.toContain(secret);
    }
  });
});
