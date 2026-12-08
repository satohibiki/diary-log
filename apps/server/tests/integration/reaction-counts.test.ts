// 020: 日記カードの件数。閲覧者が閲覧画面で見られる「いいね」・コメントだけを数える(research.md §2)
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { diaries, diaryComments, diaryLikes } from '../../src/platform/db/schema.ts';
import { insertComment, insertLike, readComment, readLike } from '../../src/reactions/repository.ts';
import { countVisibleReactions } from '../../src/reactions/visibility.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { block, createUser, follow, loginAs, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

const DATES = ['2026-12-01', '2026-12-02', '2026-12-03'] as const;
const [DATE, SECOND] = DATES;
const diaryPath = (date: string = DATE) => `/api/v1/users/alice/diaries/${date}`;

async function diaryId(date: string): Promise<string> {
  const [row] = await ctx.deps.db.select({ id: diaries.id }).from(diaries).where(eq(diaries.diaryDate, date));
  if (!row) throw new Error('日記がありません');
  return row.id;
}

/** A = alice(公開、日記3件)。B = bobby と F = fiona は承認済みのフォロワー */
async function setup() {
  const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const bobby = await createUser(ctx, { handle: 'bobby' });
  const fiona = await createUser(ctx, { handle: 'fiona' });
  await follow(ctx, bobby, alice);
  await follow(ctx, fiona, alice);
  const a = await loginAs(ctx, alice);
  for (const date of DATES) await createDiary(a, date);
  const targets = await Promise.all(DATES.map(async (date) => ({ id: await diaryId(date), ownerId: alice.id })));
  const [first, second, third] = targets;
  if (!first || !second || !third) throw new Error('日記がありません');
  return { alice, bobby, fiona, a, b: await loginAs(ctx, bobby), f: await loginAs(ctx, fiona), targets, first, second, third };
}

type World = Awaited<ReturnType<typeof setup>>;

/** 1件目の日記に、F の「いいね」1件と、F・A のコメント各1件 */
async function react(w: World): Promise<void> {
  await insertLike(ctx.deps, w.first.id, w.fiona.id);
  await insertComment(ctx.deps, w.first.id, w.fiona.id, 'ふぃおなの コメント', true);
  await insertComment(ctx.deps, w.first.id, w.alice.id, 'へんじ', false);
}

async function counts(w: World, viewer: TestUser) {
  const result = await countVisibleReactions(ctx.deps, w.targets, viewer.id, ctx.deps.db);
  return w.targets.map((t) => result.get(t.id));
}
const none = { likeCount: 0, commentCount: 0 };

describe('countVisibleReactions (T002)', () => {
  it('(a) includes diaries without reactions as zero', async () => {
    const w = await setup();
    expect(await counts(w, w.bobby)).toEqual([none, none, none]);
    expect((await countVisibleReactions(ctx.deps, [], w.bobby.id, ctx.deps.db)).size).toBe(0);
  });

  it('(b) counts others’ reactions and the owner’s replies, read or unread', async () => {
    const w = await setup();
    await react(w);
    await insertLike(ctx.deps, w.second.id, w.bobby.id);
    expect(await counts(w, w.bobby)).toEqual([{ likeCount: 1, commentCount: 2 }, { likeCount: 1, commentCount: 0 }, none]);
    expect(await counts(w, w.alice)).toEqual([{ likeCount: 1, commentCount: 2 }, { likeCount: 1, commentCount: 0 }, none]);
  });

  it.each([
    ['the viewer blocked the writer', (w: World) => block(ctx, w.bobby, w.fiona)],
    ['the writer blocked the viewer', (w: World) => block(ctx, w.fiona, w.bobby)],
  ])('(c) leaves out reactions when %s (T2)', async (_name, arrange) => {
    const w = await setup();
    await react(w);
    await arrange(w);
    expect((await counts(w, w.bobby))[0]).toEqual({ likeCount: 0, commentCount: 1 });
  });

  it('(d) gives the owner the totals, including followers who block each other', async () => {
    const w = await setup();
    await react(w);
    await insertLike(ctx.deps, w.first.id, w.bobby.id);
    await block(ctx, w.bobby, w.fiona);
    expect((await counts(w, w.alice))[0]).toEqual({ likeCount: 2, commentCount: 2 });
  });

  it('(e) does not count reactions whose writer no longer exists', async () => {
    const w = await setup();
    await react(w);
    await ctx.deps.db.execute(sql`DELETE FROM users WHERE id = ${w.fiona.id}`);
    expect((await counts(w, w.bobby))[0]).toEqual({ likeCount: 0, commentCount: 1 });
    expect((await counts(w, w.alice))[0]).toEqual({ likeCount: 0, commentCount: 1 });
  });

  it('(f) fails on a tampered like or comment instead of counting around it (T4)', async () => {
    const w = await setup();
    await react(w);
    const [like] = await ctx.deps.db.select().from(diaryLikes);
    if (!like) throw new Error('行がありません');
    await ctx.deps.db.update(diaryLikes).set({ authorTag: Buffer.alloc(like.authorTag.length) }).where(eq(diaryLikes.id, like.id));
    await expect(counts(w, w.bobby)).rejects.toThrow('保存されている反応の内容が不正です');

    await ctx.deps.db.delete(diaryLikes);
    const [first, other] = await ctx.deps.db.select().from(diaryComments);
    if (!first || !other) throw new Error('行がありません');
    await ctx.deps.db.update(diaryComments).set({ contentEnc: other.contentEnc }).where(eq(diaryComments.id, first.id));
    await expect(counts(w, w.bobby)).rejects.toThrow();
  });

  it('(g) leaves every unread mark as it was (FR-013、T7)', async () => {
    const w = await setup();
    await react(w);
    const marks = async () => [
      ...(await ctx.deps.db.select().from(diaryLikes)).map((row) => [row.id, readLike(ctx.deps, row).unread]),
      ...(await ctx.deps.db.select().from(diaryComments)).map((row) => [row.id, readComment(ctx.deps, row).unread]),
    ].sort();
    const before = await marks();
    await counts(w, w.alice);
    await counts(w, w.bobby);
    expect(await marks()).toEqual(before);
  });

  it.each([
    ['nobody is blocked', () => Promise.resolve()],
    ['the viewer and a writer are blocked', (w: World) => block(ctx, w.fiona, w.bobby)],
  ])('(h) matches what the view page shows when %s (SC-003、T3)', async (_name, arrange) => {
    const w = await setup();
    await react(w);
    await insertLike(ctx.deps, w.first.id, w.bobby.id);
    for (let i = 0; i < 3; i += 1) await insertComment(ctx.deps, w.first.id, w.bobby.id, `こめんと ${i}`, true);
    await arrange(w);
    for (const [viewer, client] of [[w.alice, w.a], [w.bobby, w.b]] as const) {
      const likes = (await (await client.get(`${diaryPath()}/likes`)).json()) as { items: unknown[] };
      let comments = 0;
      let cursor: string | null = null;
      do {
        const query: string = `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        const page = (await (await client.get(`${diaryPath()}/comments${query}`)).json()) as { items: unknown[]; nextCursor: string | null };
        comments += page.items.length;
        cursor = page.nextCursor;
      } while (cursor);
      expect((await counts(w, viewer))[0]).toEqual({ likeCount: likes.items.length, commentCount: comments });
    }
  });
});
