// 012: 一覧の「いいね」。閲覧者自身の状態だけを求め、他人の行は読まない(research.md §2・§3)
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { diaries, diaryLikes } from '../../src/platform/db/schema.ts';
import { insertLike, likedDiaryIds } from '../../src/reactions/repository.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { block, createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

async function diaryId(date: string): Promise<string> {
  const [row] = await ctx.deps.db.select({ id: diaries.id }).from(diaries).where(eq(diaries.diaryDate, date));
  if (!row) throw new Error('日記がありません');
  return row.id;
}

async function setup() {
  const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const bobby = await createUser(ctx, { handle: 'bobby' });
  const dora = await createUser(ctx, { handle: 'dora' });
  await follow(ctx, bobby, alice);
  await follow(ctx, dora, alice);
  const a = await loginAs(ctx, alice);
  await createDiary(a, '2026-12-01');
  await createDiary(a, '2026-12-02');
  await createDiary(a, '2026-12-03');
  return { alice, bobby, dora, ids: [await diaryId('2026-12-01'), await diaryId('2026-12-02'), await diaryId('2026-12-03')] as const };
}

describe('likedDiaryIds (T7)', () => {
  it('returns only the diaries the viewer liked, not those only others liked', async () => {
    const { bobby, dora, ids } = await setup();
    await insertLike(ctx.deps, ids[0], bobby.id);
    await insertLike(ctx.deps, ids[1], dora.id);
    const liked = await likedDiaryIds(ctx.deps, ids, bobby.id);
    expect([...liked]).toEqual([ids[0]]);
  });

  it('returns an empty set without querying for an empty list', async () => {
    const { bobby } = await setup();
    const db = new Proxy(ctx.deps.db, {
      get() {
        throw new Error('問い合わせてはいけません');
      },
    });
    expect((await likedDiaryIds(ctx.deps, [], bobby.id, db)).size).toBe(0);
  });

  it('fails when the author_tag is moved to another diary or the sealed user id is swapped', async () => {
    const { bobby, dora, ids } = await setup();
    await insertLike(ctx.deps, ids[0], bobby.id);
    const [row] = await ctx.deps.db.select().from(diaryLikes);
    if (!row) throw new Error('行がありません');
    // 別の日記の値に書き換える
    const [other] = await ctx.deps.db.insert(diaryLikes).values({ id: crypto.randomUUID(), diaryId: ids[1], authorTag: row.authorTag, contentEnc: row.contentEnc, keyVersion: row.keyVersion }).returning();
    await expect(likedDiaryIds(ctx.deps, [ids[0], ids[1]], bobby.id)).rejects.toThrow();
    await ctx.deps.db.delete(diaryLikes).where(eq(diaryLikes.id, other?.id ?? ''));
    // 封印された利用者 ID を差し替える(別の利用者の行の暗号文を、閲覧者の仮名の行へ)
    await insertLike(ctx.deps, ids[2], dora.id);
    const rows = await ctx.deps.db.select().from(diaryLikes).where(eq(diaryLikes.diaryId, ids[2]));
    const doraRow = rows[0];
    if (!doraRow) throw new Error('行がありません');
    await ctx.deps.db
      .update(diaryLikes)
      .set({ contentEnc: row.contentEnc, keyVersion: row.keyVersion })
      .where(eq(diaryLikes.id, doraRow.id));
    await expect(likedDiaryIds(ctx.deps, ids, dora.id)).rejects.toThrow();
  });
});

// ---- T004: 一覧の応答 ----
type Listed = { date: string; liked: boolean; canLike: boolean; author: { handle: string } } & Record<string, unknown>;
type ListedPage = { items: Listed[]; nextCursor: string | null };

const DATES = ['2026-12-01', '2026-12-02', '2026-12-03'] as const;
const DIARY_KEYS = ['author', 'body', 'canLike', 'commentCount', 'date', 'draft', 'favorite', 'imageUrl', 'likeCount', 'liked', 'style', 'tags', 'weather'];
const diaryPath = (date: string) => `/api/v1/users/alice/diaries/${date}`;

async function listed(client: Awaited<ReturnType<typeof loginAs>>, path: string): Promise<ListedPage> {
  const res = await client.get(path);
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return (await res.json()) as ListedPage;
}
const likedMap = (page: ListedPage) => Object.fromEntries(page.items.map((i) => [i.date, i.liked]));

async function setupList() {
  const base = await setup();
  return { ...base, a: await loginAs(ctx, base.alice), b: await loginAs(ctx, base.bobby), d: await loginAs(ctx, base.dora) };
}

describe('list responses carry only the viewer’s like state (US1、FR-002、FR-004、SC-005)', () => {
  it('has exactly the Diary keys plus liked and canLike on the feed and the user page', async () => {
    const { b } = await setupList();
    for (const path of ['/api/v1/feed', '/api/v1/users/alice/diaries']) {
      const page = await listed(b, path);
      expect(page.items).toHaveLength(3);
      for (const item of page.items) expect(Object.keys(item).sort()).toEqual(DIARY_KEYS);
    }
  });

  it('shows liked only for the viewer’s own likes, not for other followers’ (T1、US1-6)', async () => {
    const { b, d } = await setupList();
    expect((await b.put(`${diaryPath(DATES[0])}/like`, { liked: true })).status).toBe(200);
    expect((await d.put(`${diaryPath(DATES[1])}/like`, { liked: true })).status).toBe(200);
    const expected = { [DATES[0]]: true, [DATES[1]]: false, [DATES[2]]: false };
    expect(likedMap(await listed(b, '/api/v1/feed'))).toEqual(expected);
    expect(likedMap(await listed(b, '/api/v1/users/alice/diaries'))).toEqual(expected);
    expect((await listed(b, '/api/v1/feed')).items.every((i) => i.canLike)).toBe(true);
  });

  it('reflects an unlike in the next list (US1-2、US1-7)', async () => {
    const { b } = await setupList();
    await b.put(`${diaryPath(DATES[0])}/like`, { liked: true });
    await b.put(`${diaryPath(DATES[0])}/like`, { liked: false });
    expect(Object.values(likedMap(await listed(b, '/api/v1/feed'))).every((v) => !v)).toBe(true);
  });

  it('gives the owner liked false and canLike false for every item on their own page (US1-8)', async () => {
    const { a, b } = await setupList();
    await b.put(`${diaryPath(DATES[0])}/like`, { liked: true });
    const page = await listed(a, '/api/v1/users/alice/diaries');
    expect(page.items).toHaveLength(3);
    expect(page.items.every((i) => !i.liked && !i.canLike)).toBe(true);
  });

  it('keeps liked correct on every page when paging (FR-008)', async () => {
    const { b } = await setupList();
    await b.put(`${diaryPath(DATES[0])}/like`, { liked: true });
    await b.put(`${diaryPath(DATES[2])}/like`, { liked: true });
    const collected: Record<string, boolean> = {};
    let cursor: string | null = null;
    let pages = 0;
    do {
      const query: string = `?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const page = await listed(b, `/api/v1/feed${query}`);
      Object.assign(collected, likedMap(page));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(collected).toEqual({ [DATES[0]]: true, [DATES[1]]: false, [DATES[2]]: true });
  });

  it('shows neither items nor state for private, unapproved or blocked owners (US3-4、T3)', async () => {
    const { alice, bobby, b } = await setupList();
    await b.put(`${diaryPath(DATES[0])}/like`, { liked: true });
    const erin = await createUser(ctx, { handle: 'erin' });
    const e = await loginAs(ctx, erin);
    await follow(ctx, erin, alice, 'pending');
    expect((await e.get('/api/v1/users/alice/diaries')).status).toBe(404);
    expect((await listed(e, '/api/v1/feed')).items).toHaveLength(0);
    await ctx.deps.db.execute(sql`UPDATE users SET visibility = 'private' WHERE id = ${alice.id}`);
    await block(ctx, alice, bobby);
    expect((await b.get('/api/v1/users/alice/diaries')).status).toBe(404);
    expect((await listed(b, '/api/v1/feed')).items).toHaveLength(0);
  });

  it('turns a list like into an unread mark for the owner that the user page does not clear (US1-5、FR-006)', async () => {
    const { a, b } = await setupList();
    await b.put(`${diaryPath(DATES[0])}/like`, { liked: true });
    const unread = async () => ((await (await a.get('/api/v1/me/reactions/unread')).json()) as { items: { date: string }[] }).items.map((i) => i.date);
    expect(await unread()).toEqual([DATES[0]]);
    await listed(a, '/api/v1/users/alice/diaries');
    await listed(a, '/api/v1/feed');
    expect(await unread()).toEqual([DATES[0]]);
  });
});

// ---- T012: 入口が増えても、許可の範囲と回数制限は 011 から広がらない(回帰) ----
type Shape = { status: number; body: string; headers: [string, string][] };
async function shape(res: Response): Promise<Shape> {
  const headers = [...res.headers.entries()].filter(([k]) => k !== 'date').sort(([x], [y]) => x.localeCompare(y));
  return { status: res.status, body: await res.text(), headers };
}

describe('liking from a stale list is rejected like a missing diary (US3、FR-005、SC-004)', () => {
  const likeOf = (c: Awaited<ReturnType<typeof loginAs>>, handle: string, date: string, liked: boolean) =>
    c.put(`/api/v1/users/${handle}/diaries/${date}/like`, { liked });
  const likeCount = async () => (await ctx.deps.db.select().from(diaryLikes)).length;

  async function expectRejected(viewer: Awaited<ReturnType<typeof loginAs>>, item: { handle: string; date: string }) {
    const before = await likeCount();
    const missing = await shape(await likeOf(viewer, 'nobody', item.date, true));
    const missingDate = await shape(await likeOf(viewer, item.handle, '2020-01-01', true));
    for (const liked of [true, false]) {
      const denied = await shape(await likeOf(viewer, item.handle, item.date, liked));
      expect(denied.status).toBe(404);
      expect(denied).toEqual(missing);
      expect(denied).toEqual(missingDate);
    }
    expect(await likeCount()).toBe(before);
  }

  async function listItem() {
    const w = await setupList();
    const page = await listed(w.b, '/api/v1/feed');
    const first = page.items[0];
    if (!first) throw new Error('一覧が空です');
    return { ...w, item: { handle: first.author.handle, date: first.date } };
  }

  it('after the owner becomes private', async () => {
    const { a, b, item } = await listItem();
    expect((await a.patch('/api/v1/me', { visibility: 'private' })).status).toBe(200);
    await expectRejected(b, item);
  });

  it('after the viewer unfollows', async () => {
    const { b, item } = await listItem();
    expect((await b.delete('/api/v1/users/alice/follow')).status).toBe(204);
    await expectRejected(b, item);
  });

  it('after the owner removes the viewer from the followers', async () => {
    const { a, b, item } = await listItem();
    expect((await a.delete('/api/v1/me/followers/bobby')).status).toBe(204);
    await expectRejected(b, item);
  });

  it('after a block in either direction', async () => {
    const w = await listItem();
    await block(ctx, w.alice, w.bobby);
    await expectRejected(w.b, w.item);
    await ctx.deps.db.execute(sql`DELETE FROM blocks`);
    await block(ctx, w.dora, w.alice);
    await expectRejected(w.d, w.item);
  });

  it('after the diary is deleted', async () => {
    const { a, b, item } = await listItem();
    expect((await a.delete(`/api/v1/me/diaries/${item.date}`)).status).toBe(204);
    await expectRejected(b, item);
  });

  it('for a user who never followed, with the same 404', async () => {
    const { item } = await listItem();
    const carol = await createUser(ctx, { handle: 'carol' });
    await expectRejected(await loginAs(ctx, carol), item);
  });

  it('counts list and view likes together toward the 30 per minute limit (T4)', async () => {
    const { b } = await setupList();
    for (let i = 0; i < 30; i += 1) {
      const res = await likeOf(b, 'alice', DATES[i % 3] ?? DATES[0], i % 2 === 0);
      expect(res.status).toBe(200);
    }
    expect((await likeOf(b, 'alice', DATES[0], true)).status).toBe(429);
  });
});
