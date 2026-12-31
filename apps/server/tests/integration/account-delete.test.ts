import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteReactionsBy, insertComment, insertLike } from '../../src/reactions/repository.ts';
import { coverDecorations, diaries, diaryComments, diaryLikes, follows, passkeys, sessions, trustedDevices, users } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { registerUser, stepUpWithPassword } from '../helpers/flows.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(async () => {
  await resetDb();
  ctx.outbox.length = 0;
});
afterAll(closeDb);

describe('DELETE /me', () => {
  it('requires a step-up', async () => {
    const { client } = await registerUser(ctx, 'alice');
    expect((await client.delete('/api/v1/me')).status).toBe(403);
  });

  // 004: パスワードで登録し、パスワードで本人確認をする(パスキーでの登録の経路を削除したため)。確認済みの端末も消える
  // 010 FR-009: 退会するとお気に入りの印を含む日記の行が残らない
  it('removes favorite diaries together with the account', async () => {
    const { client } = await registerUser(ctx, 'alice');
    await createDiary(client, '2026-11-01');
    expect((await client.put('/api/v1/me/diaries/2026-11-01/favorite', { favorite: true })).status).toBe(200);
    await stepUpWithPassword(client);
    expect((await client.delete('/api/v1/me')).status).toBe(204);
    expect(await ctx.deps.db.select().from(diaries)).toHaveLength(0);
  });

  // 057 FR-022: 退会すると下書きの行も残らない
  it('removes drafts together with the account', async () => {
    const { client } = await registerUser(ctx, 'alice');
    expect((await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-01', body: 'したがき', image: null, draft: 'true' }))).status).toBe(201);
    await stepUpWithPassword(client);
    expect((await client.delete('/api/v1/me')).status).toBe(204);
    expect(await ctx.deps.db.select().from(diaries)).toHaveLength(0);
  });

  // 035 FR-025: 退会すると表紙の飾りの行が残らない(ON DELETE CASCADE。既存の振る舞いの確認のため、書いた時点で通る)
  it('removes the cover decorations together with the account', async () => {
    const { client } = await registerUser(ctx, 'alice');
    expect((await client.put('/api/v1/me/cover', { decorations: [{ kind: 'text', text: 'ひみつ', x: 0.5, y: 0.5, size: 0.1 }] })).status).toBe(200);
    expect(await ctx.deps.db.select().from(coverDecorations)).toHaveLength(1);
    await stepUpWithPassword(client);
    expect((await client.delete('/api/v1/me')).status).toBe(204);
    expect(await ctx.deps.db.select().from(coverDecorations)).toHaveLength(0);
  });

  // 038 FR-016: 退会すると表紙・裏表紙の両方の飾りの行が残らない(ON DELETE CASCADE は変わらないため、書いた時点で通る)
  it('removes both the front and the back cover decorations together with the account', async () => {
    const { client } = await registerUser(ctx, 'alice');
    const decorations = [{ kind: 'text', text: 'ひみつ', x: 0.5, y: 0.5, size: 0.1 }];
    expect((await client.put('/api/v1/me/cover', { decorations })).status).toBe(200);
    expect((await client.put('/api/v1/me/back-cover', { decorations })).status).toBe(200);
    expect(await ctx.deps.db.select().from(coverDecorations)).toHaveLength(2);
    await stepUpWithPassword(client);
    expect((await client.delete('/api/v1/me')).status).toBe(204);
    expect(await ctx.deps.db.select().from(coverDecorations)).toHaveLength(0);
  });

  // 022 FR-024: 退会するとタグ付きの日記の行(タグを含む暗号文)が残らない
  it('removes diaries with tags together with the account', async () => {
    const { client } = await registerUser(ctx, 'alice');
    await createDiary(client, '2026-11-01', 'ぶん', ['旅行', '家族']);
    expect(await ctx.deps.db.select().from(diaries)).toHaveLength(1);
    await stepUpWithPassword(client);
    expect((await client.delete('/api/v1/me')).status).toBe(204);
    expect(await ctx.deps.db.select().from(diaries)).toHaveLength(0);
  });

  it('deletes all of the user’s data and signs out', async () => {
    const { client } = await registerUser(ctx, 'alice');
    expect(await ctx.deps.db.select().from(trustedDevices)).toHaveLength(1);
    await createDiary(client, '2026-11-01');
    const bob = await createUser(ctx, { handle: 'bobby' });
    const [alice] = await ctx.deps.db.select().from(users);
    if (!alice) throw new Error('alice がいません');
    await follow(ctx, bob, { id: alice.id, handle: 'alice', email: '' });
    await stepUpWithPassword(client);

    const res = await client.delete('/api/v1/me');
    expect(res.status).toBe(204);
    expect(res.headers.getSetCookie().join()).toContain('Max-Age=0');

    const db = ctx.deps.db;
    expect((await db.select().from(users)).map((u) => u.handle)).toEqual(['bobby']);
    expect(await db.select().from(diaries)).toHaveLength(0);
    expect(await db.select().from(passkeys)).toHaveLength(0);
    expect(await db.select().from(follows)).toHaveLength(0);
    expect(await db.select().from(sessions)).toHaveLength(0);
    expect(await db.select().from(trustedDevices)).toHaveLength(0);

    const b = await loginAs(ctx, bob);
    expect((await b.get('/api/v1/users/alice')).status).toBe(404);
    expect((await b.get('/api/v1/users/alice/avatar')).status).toBe(404);
  });
});

// 011 FR-011・FR-012・SC-006・SC-012: 日記の削除・退会で、関係する「いいね」・コメント・未読の印を削除する
describe('reactions and deletion (011)', () => {
  const DATE = '2026-11-01';
  const reactionCounts = async () => ({
    likes: (await ctx.deps.db.select().from(diaryLikes)).length,
    comments: (await ctx.deps.db.select().from(diaryComments)).length,
  });

  /** A(公開)・B・F が登録し、B と F が A の日記に、A が B の日記に反応する */
  async function world() {
    const a = await registerUser(ctx, 'alice');
    const b = await registerUser(ctx, 'bobby');
    const f = await registerUser(ctx, 'fiona');
    await a.client.patch('/api/v1/me', { visibility: 'public' });
    await b.client.patch('/api/v1/me', { visibility: 'public' });
    await follow(ctx, { id: b.userId, handle: 'bobby', email: '' }, { id: a.userId, handle: 'alice', email: '' });
    await follow(ctx, { id: f.userId, handle: 'fiona', email: '' }, { id: a.userId, handle: 'alice', email: '' });
    await follow(ctx, { id: a.userId, handle: 'alice', email: '' }, { id: b.userId, handle: 'bobby', email: '' });
    await createDiary(a.client, DATE);
    await createDiary(b.client, DATE);
    const path = (handle: string) => `/api/v1/users/${handle}/diaries/${DATE}`;
    for (const who of [b, f]) {
      expect((await who.client.put(`${path('alice')}/like`, { liked: true })).status).toBe(200);
      expect((await who.client.post(`${path('alice')}/comments`, { body: `${who.handle}の こめんと` })).status).toBe(201);
    }
    // A が B の日記に反応する
    expect((await a.client.put(`${path('bobby')}/like`, { liked: true })).status).toBe(200);
    expect((await a.client.post(`${path('bobby')}/comments`, { body: 'ありすの こめんと' })).status).toBe(201);
    return { a, b, f, path };
  }

  it('deletes the reactions of a user who deletes their account, and keeps the others (US7-4)', async () => {
    const { a, b, f, path } = await world();
    expect(await reactionCounts()).toEqual({ likes: 3, comments: 3 });
    await stepUpWithPassword(b.client);
    expect((await b.client.delete('/api/v1/me')).status).toBe(204);
    // B の日記(への A の反応を含む)と、B が A の日記に付けた反応が消え、F の反応は残る
    expect(await reactionCounts()).toEqual({ likes: 1, comments: 1 });
    const comments = (await (await a.client.get(`${path('alice')}/comments`)).json()) as { items: { body: string }[] };
    expect(comments.items.map((c) => c.body)).toEqual(['fionaの こめんと']);
    const likes = (await (await f.client.get(`${path('alice')}/likes`)).json()) as { items: unknown[] };
    expect(likes.items).toHaveLength(1);
  });

  it('deletes every reaction on the diaries of a user who deletes their account, and the ones they wrote elsewhere (cascade)', async () => {
    const { a } = await world();
    await stepUpWithPassword(a.client);
    expect((await a.client.delete('/api/v1/me')).status).toBe(204);
    expect(await reactionCounts()).toEqual({ likes: 0, comments: 0 });
  });

  // レビュー: 退会と同時の書き込みが、削除されずに残らない(憲章 II)
  it('rejects a reaction written after the account deletion started, and leaves no reaction of the deleted user', async () => {
    const { a, b } = await world();
    const diary = (await ctx.deps.db.select().from(diaries).where(eq(diaries.userId, a.userId)))[0];
    if (!diary) throw new Error('diary');
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked: () => void = () => undefined;
    const lockTaken = new Promise<void>((resolve) => {
      locked = resolve;
    });
    // 退会の処理(利用者の行を排他ロックして反応を削除する)を、確定の直前で止めておく
    const deleting = ctx.deps.db.transaction(async (tx) => {
      await deleteReactionsBy(ctx.deps, b.userId, tx);
      locked();
      await gate;
      await tx.delete(users).where(eq(users.id, b.userId));
    });
    await lockTaken;
    const writes = Promise.allSettled([
      insertComment(ctx.deps, diary.id, b.userId, 'おそい こめんと', true),
      insertLike(ctx.deps, diary.id, b.userId),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await deleting;
    const results = await writes;
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    const rows = [...(await ctx.deps.db.select().from(diaryLikes)), ...(await ctx.deps.db.select().from(diaryComments))];
    const tag = (await import('../../src/reactions/repository.ts')).authorTag(ctx.deps, diary.id, b.userId);
    expect(rows.filter((r) => r.authorTag.equals(tag))).toHaveLength(0);
  });

  it('deletes the reactions of a diary when the diary is deleted (FR-011)', async () => {
    const { a, b, path } = await world();
    expect((await a.client.delete(`/api/v1/me/diaries/${DATE}`)).status).toBe(204);
    // B の日記への A の反応だけが残る
    expect(await reactionCounts()).toEqual({ likes: 1, comments: 1 });
    expect((await b.client.get(`${path('alice')}/likes`)).status).toBe(404);
  });
});
