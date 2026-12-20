import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary } from '../../src/diaries/repository.ts';
import { coverDecorations, diaries, diaryComments, diaryLikes } from '../../src/platform/db/schema.ts';
import { insertComment, insertLike } from '../../src/reactions/repository.ts';
import { formatResult, verifyRestore } from '../../src/platform/db/verify-restore.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

const BODY = 'ひみつの ほんぶん です。';

async function seed() {
  const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
  const bob = await loginAs(ctx, await createUser(ctx, { handle: 'bob' }));
  await createDiary(alice, '2026-11-27', BODY);
  await createDiary(alice, '2026-11-28', BODY);
  await createDiary(bob, '2026-11-28', BODY);
  const avatar = new FormData();
  avatar.set('image', new Blob([new Uint8Array(await makeImage('png', 600, 400))], { type: 'image/png' }), 'avatar');
  expect((await alice.putForm('/api/v1/me/avatar', avatar)).status).toBe(204);
}

describe('verifyRestore', () => {
  it('decrypts every diary, image, email address and avatar of the restored database', async () => {
    await seed();
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toEqual({ diaries: 3, users: 2, likes: 0, comments: 0, covers: 0, failed: 0 });
  });

  it('counts a row that cannot be decrypted and keeps checking the rest', async () => {
    await seed();
    const [first] = await ctx.deps.db.select({ id: diaries.id }).from(diaries).limit(1);
    if (!first) throw new Error('絵日記がありません');
    // 暗号文の1バイトを書き換え、認証付きの暗号の検証に失敗させる
    await ctx.deps.db
      .update(diaries)
      .set({ imageEnc: sql`set_byte(${diaries.imageEnc}, 20, (get_byte(${diaries.imageEnc}, 20) + 1) % 256)` })
      .where(eq(diaries.id, first.id));
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toEqual({ diaries: 3, users: 2, likes: 0, comments: 0, covers: 0, failed: 1 });
  });
});

// 008: 画像のないテキスト日記を含む復元でも、すべて復号できる
describe('verifyRestore with diary styles', () => {
  it('skips the image of a text diary and still decrypts everything else', async () => {
    await seed();
    const carol = await createUser(ctx, { handle: 'carol' });
    await insertDiary(ctx.deps, carol.id, '2026-11-29', { content: { style: 'text', body: BODY, weather: 'cloudy' }, image: null }, false, []);
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toEqual({ diaries: 4, users: 3, likes: 0, comments: 0, covers: 0, failed: 0 });
  });
});

// 011 plan.md T21: 反応の暗号文も復元の確認の対象にする
describe('verifyRestore with reactions', () => {
  async function seedReactions() {
    await seed();
    const [diary] = await ctx.deps.db.select({ id: diaries.id }).from(diaries).limit(1);
    const dave = await createUser(ctx, { handle: 'dave' });
    if (!diary) throw new Error('絵日記がありません');
    await insertLike(ctx.deps, diary.id, dave.id);
    await insertComment(ctx.deps, diary.id, dave.id, BODY, true);
    await insertComment(ctx.deps, diary.id, dave.id, BODY, false);
    return diary.id;
  }

  it('decrypts every like and comment and reports their counts', async () => {
    await seedReactions();
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toEqual({ diaries: 3, users: 3, likes: 1, comments: 2, covers: 0, failed: 0 });
  });

  it('counts a like or a comment that cannot be decrypted', async () => {
    await seedReactions();
    await ctx.deps.db.update(diaryLikes).set({ contentEnc: sql`set_byte(${diaryLikes.contentEnc}, 20, (get_byte(${diaryLikes.contentEnc}, 20) + 1) % 256)` });
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toMatchObject({ likes: 1, comments: 2, failed: 1 });
    await ctx.deps.db.update(diaryComments).set({ contentEnc: sql`set_byte(${diaryComments.contentEnc}, 20, (get_byte(${diaryComments.contentEnc}, 20) + 1) % 256)` });
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toMatchObject({ failed: 3 });
  });

  it('counts a reaction moved to another diary (AAD mismatch)', async () => {
    const diaryId = await seedReactions();
    const [other] = await ctx.deps.db.select({ id: diaries.id }).from(diaries).where(sql`${diaries.id} <> ${diaryId}`).limit(1);
    if (!other) throw new Error('別の日記がありません');
    await ctx.deps.db.update(diaryLikes).set({ diaryId: other.id });
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toMatchObject({ failed: 1 });
  });
});

describe('formatResult', () => {
  it('reports counts only, never the content', () => {
    expect(formatResult({ diaries: 3, users: 2, likes: 4, comments: 5, covers: 0, failed: 0 })).toBe(
      'restored: 3 diaries, 2 users, 4 likes, 5 comments, decrypted: all',
    );
    expect(formatResult({ diaries: 3, users: 2, likes: 4, comments: 5, covers: 0, failed: 1 })).toBe(
      'restored: 3 diaries, 2 users, 4 likes, 5 comments, decrypted: failed 1',
    );
  });
});

// 035 research.md §10: 表紙の飾りの暗号文も復元の確認の対象にする(件数と、復号できない数)
describe('verifyRestore with cover decorations (035)', () => {
  const decorations = [{ kind: 'text', text: 'ひみつの かざり', x: 0.5, y: 0.5, size: 0.1 }];
  async function seedCovers() {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    const bob = await loginAs(ctx, await createUser(ctx, { handle: 'bobby' }));
    await alice.put('/api/v1/me/cover', { decorations });
    await bob.put('/api/v1/me/cover', { decorations });
  }

  it('decrypts every cover row and reports the count', async () => {
    await seedCovers();
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toEqual({ diaries: 0, users: 2, likes: 0, comments: 0, covers: 2, failed: 0 });
  });

  it('counts a cover row that cannot be decrypted (tampered, or moved to another user)', async () => {
    await seedCovers();
    const rows = await ctx.deps.db.select().from(coverDecorations);
    const [first, second] = rows;
    if (!first || !second) throw new Error('飾りの行がありません');
    await ctx.deps.db.update(coverDecorations).set({ contentEnc: second.contentEnc }).where(eq(coverDecorations.userId, first.userId));
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toMatchObject({ covers: 2, failed: 1 });
  });

  it('does not put the decoration text in the reported line', async () => {
    await seedCovers();
    const result = await verifyRestore(ctx.deps.db, ctx.deps.cipher);
    expect(formatResult(result)).toBe('restored: 0 diaries, 2 users, 0 likes, 0 comments, 2 covers, decrypted: all');
  });
});

// 038 data-model.md §3: 裏表紙の行(AAD cover.back.decorations)も復元の確認の対象にする
describe('verifyRestore with back cover decorations (038)', () => {
  const decorations = [{ kind: 'text', text: 'うらの ひみつ', x: 0.5, y: 0.5, size: 0.1 }];
  async function seedBoth() {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    const bob = await loginAs(ctx, await createUser(ctx, { handle: 'bobby' }));
    for (const client of [alice, bob]) {
      await client.put('/api/v1/me/cover', { decorations });
      await client.put('/api/v1/me/back-cover', { decorations });
    }
  }

  it('decrypts every front and back row, and counts them all', async () => {
    await seedBoth();
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toEqual({ diaries: 0, users: 2, likes: 0, comments: 0, covers: 4, failed: 0 });
  });

  it('counts a back row sealed with the front AAD as failed', async () => {
    await seedBoth();
    const [front] = await ctx.deps.db.select().from(coverDecorations).where(eq(coverDecorations.side, 'front'));
    if (!front) throw new Error('表紙の行がありません');
    await ctx.deps.db.update(coverDecorations).set({ contentEnc: front.contentEnc, keyVersion: front.keyVersion }).where(and(eq(coverDecorations.userId, front.userId), eq(coverDecorations.side, 'back')));
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toMatchObject({ covers: 4, failed: 1 });
  });

  it('counts a back row moved to another user as failed', async () => {
    await seedBoth();
    const backs = await ctx.deps.db.select().from(coverDecorations).where(eq(coverDecorations.side, 'back'));
    const [first, second] = backs;
    if (!first || !second) throw new Error('裏表紙の行がありません');
    await ctx.deps.db.update(coverDecorations).set({ contentEnc: second.contentEnc }).where(and(eq(coverDecorations.userId, first.userId), eq(coverDecorations.side, 'back')));
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toMatchObject({ failed: 1 });
  });
});
