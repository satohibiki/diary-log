// 042 ADR-0027: 日記1件の取得(GET /users/:handle/diaries/:date)に、一覧と同じ件数と閲覧者の状態を加える
import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { block, createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

const DATE = '2026-12-01';
const path = (handle = 'alice', date = DATE) => `/api/v1/users/${handle}/diaries/${date}`;

type View = { date: string; likeCount: number; commentCount: number; liked: boolean; canLike: boolean } & Record<string, unknown>;

async function setup() {
  const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const bobby = await createUser(ctx, { handle: 'bobby' });
  const dora = await createUser(ctx, { handle: 'dora' });
  const erin = await createUser(ctx, { handle: 'erin' });
  await follow(ctx, bobby, alice);
  await follow(ctx, dora, alice);
  const a = await loginAs(ctx, alice);
  await createDiary(a, DATE);
  return { alice, bobby, dora, erin, a, b: await loginAs(ctx, bobby), d: await loginAs(ctx, dora), e: await loginAs(ctx, erin) };
}

describe('GET /users/:handle/diaries/:date carries counts and the viewer state (042)', () => {
  it('gives the owner every like and comment count with liked false and canLike false', async () => {
    const { a, b, d } = await setup();
    await b.put(`${path()}/like`, { liked: true });
    await d.put(`${path()}/like`, { liked: true });
    await b.post(`${path()}/comments`, { body: 'こんにちは' });
    await d.post(`${path()}/comments`, { body: 'いいね' });
    await a.post(`${path()}/comments`, { body: 'ありがとう' });
    const res = await a.get(path());
    expect(res.status).toBe(200);
    const view = (await res.json()) as View;
    expect(view).toMatchObject({ date: DATE, likeCount: 2, commentCount: 3, liked: false, canLike: false });
  });

  it('gives an approved follower liked and canLike, matching the card in the feed', async () => {
    const { b, d } = await setup();
    await b.put(`${path()}/like`, { liked: true });
    await d.post(`${path()}/comments`, { body: 'こんにちは' });
    const view = (await (await b.get(path())).json()) as View;
    expect(view).toMatchObject({ likeCount: 1, commentCount: 1, liked: true, canLike: true });
    const feed = (await (await b.get('/api/v1/feed')).json()) as { items: View[] };
    const card = feed.items.find((i) => i.date === DATE);
    expect(card).toBeDefined();
    expect({ likeCount: view.likeCount, commentCount: view.commentCount, liked: view.liked, canLike: view.canLike }).toEqual({
      likeCount: card?.likeCount,
      commentCount: card?.commentCount,
      liked: card?.liked,
      canLike: card?.canLike,
    });
    const other = (await (await d.get(path())).json()) as View;
    expect(other.liked).toBe(false);
  });

  it('excludes reactions by an author the viewer has a block with, but not for the owner (ADR-0013)', async () => {
    const { bobby, dora, a, b, d } = await setup();
    await b.put(`${path()}/like`, { liked: true });
    await b.post(`${path()}/comments`, { body: 'ボブのコメント' });
    await d.put(`${path()}/like`, { liked: true });
    await d.post(`${path()}/comments`, { body: 'ドラのコメント' });
    // ドラとボブがブロックの関係になる。ドラが見る日記の件数から、ボブの反応を除く
    await block(ctx, dora, bobby);
    const asDora = (await (await d.get(path())).json()) as View;
    expect(asDora).toMatchObject({ likeCount: 1, commentCount: 1 });
    const asOwner = (await (await a.get(path())).json()) as View;
    expect(asOwner).toMatchObject({ likeCount: 2, commentCount: 2 });
  });

  it('returns the same 404 without any field for a viewer who may not see it, a missing diary and malformed parameters', async () => {
    const { alice, bobby, erin, e, b } = await setup();
    await follow(ctx, erin, alice, 'pending');
    const bodies: unknown[] = [];
    for (const target of [path(), path('alice', '2026-12-02'), path('alice', '2026-13-40'), path('no-such-user'), path('al!ce')]) {
      const res = await e.get(target);
      expect(res.status).toBe(404);
      bodies.push(await res.json());
    }
    for (const body of bodies) expect(body).toEqual(bodies[0]);
    expect(bodies[0]).toMatchObject({ type: 'not-found' });
    expect(Object.keys(bodies[0] as object)).not.toContain('likeCount');
    // 非公開にしてブロックしても同じ 404
    await ctx.deps.db.execute(sql`UPDATE users SET visibility = 'private' WHERE id = ${alice.id}`);
    await block(ctx, alice, bobby);
    const res = await b.get(path());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(bodies[0]);
  });
});
