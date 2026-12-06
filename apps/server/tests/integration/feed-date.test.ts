// 013: GET /feed?date=YYYY-MM-DD(日付の画面の「みんなの日記」)
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

type Listed = { date: string; body: string; liked: boolean; canLike: boolean; author: { handle: string } } & Record<string, unknown>;
type Page = { items: Listed[]; nextCursor: string | null };

const DIARY_KEYS = ['author', 'body', 'canLike', 'date', 'favorite', 'imageUrl', 'liked', 'style', 'weather'];
const D = '2026-12-05';

async function feed(client: TestClient, query: string): Promise<Page> {
  const res = await client.get(`/api/v1/feed${query}`);
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return (await res.json()) as Page;
}

/** B が承認済みで A・C をフォローし、3人がそれぞれ複数の日付に書いた状態 */
async function setup() {
  const bUser = await createUser(ctx, { handle: 'viewer' });
  const aUser = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const cUser = await createUser(ctx, { handle: 'carol', visibility: 'public' });
  await follow(ctx, bUser, aUser);
  await follow(ctx, bUser, cUser);
  const a = await loginAs(ctx, aUser);
  const c = await loginAs(ctx, cUser);
  const b = await loginAs(ctx, bUser);
  await createDiary(a, D, 'a-d');
  await createDiary(a, '2026-12-04', 'a-prev');
  await createDiary(c, D, 'c-d');
  await createDiary(c, '2026-12-06', 'c-next');
  await createDiary(b, D, 'b-d');
  return { a, b, c };
}

describe('GET /feed?date= (US1、FR-010、FR-013、FR-014)', () => {
  it('returns only the viewable followed users’ diaries of that date, never other dates or my own', async () => {
    const { b } = await setup();
    const page = await feed(b, `?date=${D}`);
    expect(page.items.map((i) => i.body).sort()).toEqual(['a-d', 'c-d']);
    expect(page.items.every((i) => i.date === D && i.author.handle !== 'viewer')).toBe(true);
    expect(page.nextCursor).toBeNull();
  });

  it('keeps the order of the unfiltered feed for the same date (FR-014)', async () => {
    const { b } = await setup();
    const all = await feed(b, '');
    const expected = all.items.filter((i) => i.date === D).map((i) => i.body);
    expect(expected).toHaveLength(2);
    expect((await feed(b, `?date=${D}`)).items.map((i) => i.body)).toEqual(expected);
  });

  it('pages with limit and cursor without duplicates or gaps (FR-014)', async () => {
    const { b } = await setup();
    const first = await feed(b, `?date=${D}&limit=1`);
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const second = await feed(b, `?date=${D}&limit=1&cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    const all = await feed(b, `?date=${D}`);
    expect([...first.items, ...second.items].map((i) => i.body)).toEqual(all.items.map((i) => i.body));
  });

  it('has exactly the ListedDiary keys, with liked and canLike for the viewer (US1-3)', async () => {
    const { b } = await setup();
    const page = await feed(b, `?date=${D}`);
    for (const item of page.items) {
      expect(Object.keys(item).sort()).toEqual(DIARY_KEYS);
      expect(item.liked).toBe(false);
      expect(item.canLike).toBe(true);
    }
    expect((await b.put(`/api/v1/users/alice/diaries/${D}/like`, { liked: true })).status).toBe(200);
    const liked = Object.fromEntries((await feed(b, `?date=${D}`)).items.map((i) => [i.author.handle, i.liked]));
    expect(liked).toEqual({ alice: true, carol: false });
  });

  it('returns an empty page when nothing matches (US1-4)', async () => {
    const { b } = await setup();
    expect(await feed(b, '?date=2026-12-01')).toEqual({ items: [], nextCursor: null });
  });

  it('does not change the feed without date', async () => {
    const { b } = await setup();
    const page = await feed(b, '');
    expect(page.items.map((i) => i.body).sort()).toEqual(['a-d', 'a-prev', 'c-d', 'c-next']);
  });

  // 脅威 T5: 不正な date は 422。複数指定は検出して 422、date[] は未知のクエリとして無視する(既存の動作)
  it.each(['2026-13-01', 'abc', '2026-02-30', '', '2026-12-5'])('rejects date=%s with 422', async (date) => {
    const { b } = await setup();
    const res = await b.get(`/api/v1/feed?date=${date}`);
    expect(res.status).toBe(422);
    expect(JSON.stringify(await res.json())).toContain('date');
  });

  it('rejects two date parameters with 422 even when both are valid', async () => {
    const { b } = await setup();
    expect((await b.get(`/api/v1/feed?date=${D}&date=2026-12-04`)).status).toBe(422);
    expect((await b.get(`/api/v1/feed?date=${D}&date=${D}`)).status).toBe(422);
  });

  it('ignores date[] as an unknown query, like any other unknown key', async () => {
    const { b } = await setup();
    const page = await feed(b, `?date[]=${D}`);
    expect(page.items.map((i) => i.body).sort()).toEqual(['a-d', 'a-prev', 'c-d', 'c-next']);
  });

  it('requires sign-in (FR-003、US3-6)', async () => {
    await setup();
    expect((await ctx.client().get(`/api/v1/feed?date=${D}`)).status).toBe(401);
  });
});
