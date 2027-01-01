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

// ---- T004: 一覧の応答 ----
type Item = { date: string; likeCount: number; commentCount: number } & Record<string, unknown>;
type Page = { items: Item[]; nextCursor: string | null };

const DIARY = ['author', 'body', 'date', 'draft', 'favorite', 'imageUrl', 'style', 'tags', 'weather'];
const LISTED_KEYS = [...DIARY, 'canLike', 'commentCount', 'likeCount', 'liked'].sort();
const OWN_KEYS = [...DIARY, 'commentCount', 'likeCount'].sort();
const FOLLOWER_LISTS = ['/api/v1/feed', `/api/v1/feed?date=${DATE}`, '/api/v1/users/alice/diaries'];
const OWN_LISTS = ['/api/v1/me/favorites', '/api/v1/me/reactions/unread'];

async function list(client: TestClient, path: string): Promise<Page> {
  const res = await client.get(path);
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return (await res.json()) as Page;
}
const countsOf = (page: Page, date: string = DATE) => {
  const item = page.items.find((i) => i.date === date);
  return item && { likeCount: item.likeCount, commentCount: item.commentCount };
};

/** すべての日記をお気に入りにし、反応を付ける(自分の一覧にも現れるようにする) */
async function setupLists() {
  const w = await setup();
  await react(w);
  for (const date of DATES) expect((await w.a.put(`/api/v1/me/diaries/${date}/favorite`, { favorite: true })).status).toBeLessThan(300);
  return w;
}

describe('counts on the diary lists (T004)', () => {
  it('adds exactly likeCount and commentCount to the follower lists', async () => {
    const w = await setupLists();
    for (const path of FOLLOWER_LISTS) {
      const page = await list(w.b, path);
      expect(page.items.length).toBeGreaterThan(0);
      for (const item of page.items) expect(Object.keys(item).sort()).toEqual(LISTED_KEYS);
      expect(countsOf(page)).toEqual({ likeCount: 1, commentCount: 2 });
    }
    expect(countsOf(await list(w.b, '/api/v1/feed'), SECOND)).toEqual(none);
  });

  it('adds only likeCount and commentCount to the owner’s favorites and new reactions', async () => {
    const w = await setupLists();
    for (const path of OWN_LISTS) {
      const page = await list(w.a, path);
      expect(page.items.length).toBeGreaterThan(0);
      for (const item of page.items) expect(Object.keys(item).sort()).toEqual(OWN_KEYS);
      expect(countsOf(page)).toEqual({ likeCount: 1, commentCount: 2 });
    }
  });

  it.each([
    ['the viewer blocked the writer', (w: World) => block(ctx, w.bobby, w.fiona)],
    ['the writer blocked the viewer', (w: World) => block(ctx, w.fiona, w.bobby)],
  ])('leaves the writer out for the viewer but not for the owner when %s', async (_name, arrange) => {
    const w = await setupLists();
    await arrange(w);
    for (const path of FOLLOWER_LISTS) expect(countsOf(await list(w.b, path))).toEqual({ likeCount: 0, commentCount: 1 });
    for (const path of ['/api/v1/users/alice/diaries', ...OWN_LISTS]) {
      expect(countsOf(await list(w.a, path))).toEqual({ likeCount: 1, commentCount: 2 });
    }
  });

  it('counts correctly on every following page', async () => {
    const w = await setupLists();
    await insertLike(ctx.deps, w.third.id, w.fiona.id);
    await insertLike(ctx.deps, w.third.id, w.bobby.id);
    for (const [client, path] of [[w.b, '/api/v1/feed'], [w.b, '/api/v1/users/alice/diaries'], [w.a, '/api/v1/me/favorites']] as const) {
      const seen: Record<string, unknown> = {};
      let cursor: string | null = null;
      do {
        const page: Page = await list(client, `${path}?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        for (const item of page.items) seen[item.date] = countsOf(page, item.date);
        cursor = page.nextCursor;
      } while (cursor);
      expect(seen).toEqual({
        [DATES[0]]: { likeCount: 1, commentCount: 2 },
        [DATES[1]]: none,
        [DATES[2]]: { likeCount: 2, commentCount: 0 },
      });
    }
  });

  it.each([
    ['the owner is private', (w: World) => ctx.deps.db.execute(sql`UPDATE users SET visibility = 'private' WHERE id = ${w.alice.id}`)],
    ['the follow is not approved', (w: World) => ctx.deps.db.execute(sql`UPDATE follows SET status = 'pending', approved_at = NULL WHERE follower_id = ${w.bobby.id}`)],
    ['the viewer unfollowed', (w: World) => ctx.deps.db.execute(sql`DELETE FROM follows WHERE follower_id = ${w.bobby.id}`)],
    ['the owner blocked the viewer', (w: World) => block(ctx, w.alice, w.bobby)],
    ['the viewer blocked the owner', (w: World) => block(ctx, w.bobby, w.alice)],
  ])('shows neither the diaries nor their counts when %s (FR-010、T1)', async (_name, arrange) => {
    const w = await setupLists();
    await arrange(w);
    for (const path of ['/api/v1/feed', `/api/v1/feed?date=${DATE}`]) expect((await list(w.b, path)).items).toEqual([]);
    const page = await w.b.get('/api/v1/users/alice/diaries');
    expect(page.status).toBe(404);
    expect(await page.text()).not.toMatch(/likeCount|commentCount/);
  });

  it('fails the whole list when a reaction row is tampered with (T4、T5)', async () => {
    const w = await setupLists();
    const [like] = await ctx.deps.db.select().from(diaryLikes);
    if (!like) throw new Error('行がありません');
    await ctx.deps.db.update(diaryLikes).set({ authorTag: Buffer.alloc(like.authorTag.length) }).where(eq(diaryLikes.id, like.id));
    for (const [client, path] of [
      ...FOLLOWER_LISTS.map((p) => [w.b, p] as const),
      ...OWN_LISTS.map((p) => [w.a, p] as const),
    ]) {
      const res = await client.get(path);
      expect(res.status).toBe(500);
      expect(await res.text()).not.toMatch(/likeCount|commentCount|items/);
    }
  });

  it('does not mark anything as read (FR-013)', async () => {
    const w = await setupLists();
    const unread = async () => (await (await w.a.get('/api/v1/me/reactions/unread-count')).json()) as { count: number };
    expect(await unread()).toEqual({ count: 2 });
    await list(w.a, '/api/v1/me/reactions/unread');
    await list(w.a, '/api/v1/users/alice/diaries');
    await list(w.a, '/api/v1/me/favorites');
    expect(await unread()).toEqual({ count: 2 });
  });
});

// ---- T006: 「いいね」の操作の応答 ----
describe('likeCount on PUT like (FR-009、T11)', () => {
  const put = (client: TestClient, liked: unknown, path = diaryPath()) => client.put(`${path}/like`, { liked });
  const stateOf = async (res: Response) => {
    expect(res.status).toBe(200);
    return await res.json();
  };

  it('returns the number visible after the write, including others’ likes', async () => {
    const w = await setup();
    await insertLike(ctx.deps, w.first.id, w.fiona.id);
    expect(await stateOf(await put(w.b, true))).toEqual({ liked: true, likeCount: 2 });
    expect(await stateOf(await put(w.b, true))).toEqual({ liked: true, likeCount: 2 });
    expect(await stateOf(await put(w.b, false))).toEqual({ liked: false, likeCount: 1 });
    expect(await stateOf(await put(w.b, false))).toEqual({ liked: false, likeCount: 1 });
  });

  it('leaves out the likes of a blocked writer', async () => {
    const w = await setup();
    await insertLike(ctx.deps, w.first.id, w.fiona.id);
    await block(ctx, w.bobby, w.fiona);
    expect(await stateOf(await put(w.b, true))).toEqual({ liked: true, likeCount: 1 });
  });

  it('adds no count to any refusal', async () => {
    const w = await setup();
    await insertLike(ctx.deps, w.first.id, w.fiona.id);
    const carol = await createUser(ctx, { handle: 'carol' });
    const c = await loginAs(ctx, carol);
    const missing = await put(c, true, '/api/v1/users/nobody/diaries/2026-12-01');
    const denied = await put(c, true);
    expect(denied.status).toBe(404);
    expect(await denied.text()).toBe(await missing.text());
    const refusals = [await put(w.a, true), await put(w.b, 'yes'), await put(ctx.client(), true)];
    for (let i = 0; i < 30; i += 1) await put(w.b, true);
    refusals.push(await put(w.b, true));
    expect(refusals.map((r) => r.status)).toEqual([409, 422, 401, 429]);
    for (const res of refusals) expect(await res.text()).not.toContain('likeCount');
  });
});
