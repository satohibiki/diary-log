// 010: お気に入りの星マークの閲覧条件(FR-013、FR-013a)。印は日記と同じ経路・同じ閲覧条件でだけ見える(research.md §5)
// T006 で印が既存の閲覧経路に乗っているため、このテストは回帰の防止が主目的である
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { follows, users } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { block, createUser, follow, loginAs } from '../helpers/users.ts';

// updated_at と imageUrl の比較が同じミリ秒で終わって誤判定しないように、now は呼ばれるたびに 1 秒進める(監査 L4)
let tick = 0;
const BASE = Date.UTC(2026, 10, 7, 3, 0, 0);
const ctx = buildTestContext({ now: () => new Date(BASE + tick++ * 1000) });
beforeEach(async () => {
  await resetDb();
  tick = 0;
});
afterAll(closeDb);

const FAVORITE_DATE = '2026-11-01';
const PLAIN_DATE = '2026-11-02';

type Item = { date: string; favorite: boolean; imageUrl: string | null };

/** A(公開)が2件(1件はお気に入り)を持ち、B が承認済みフォロワー */
async function setup() {
  const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const bob = await createUser(ctx, { handle: 'bobby' });
  const carol = await createUser(ctx, { handle: 'carol' });
  await follow(ctx, bob, alice);
  await follow(ctx, carol, alice, 'pending');
  const a = await loginAs(ctx, alice);
  await createDiary(a, FAVORITE_DATE, 'おきにいり');
  await createDiary(a, PLAIN_DATE, 'ふつう');
  expect((await a.put(`/api/v1/me/diaries/${FAVORITE_DATE}/favorite`, { favorite: true })).status).toBe(200);
  return { alice, bob, carol, a, b: await loginAs(ctx, bob), c: await loginAs(ctx, carol) };
}

const items = async (client: TestClient, path: string) => {
  const res = await client.get(path);
  expect(res.status).toBe(200);
  return ((await res.json()) as { items: Item[] }).items;
};

const flags = (list: Item[]) => Object.fromEntries(list.map((d) => [d.date, d.favorite]));

describe('favorite visibility for followers', () => {
  it('shows the star only on the favorite diary to an approved follower, on every route (US4-1、US4-2、SC-004)', async () => {
    const { b } = await setup();
    const expected = { [FAVORITE_DATE]: true, [PLAIN_DATE]: false };
    expect(flags(await items(b, '/api/v1/feed'))).toEqual(expected);
    expect(flags(await items(b, '/api/v1/users/alice/diaries'))).toEqual(expected);
    const one = await (await b.get(`/api/v1/users/alice/diaries/${FAVORITE_DATE}`)).json();
    expect((one as Item).favorite).toBe(true);
    const plain = await (await b.get(`/api/v1/users/alice/diaries/${PLAIN_DATE}`)).json();
    expect((plain as Item).favorite).toBe(false);
  });

  it('does not give the follower the owner’s favorites or favorite dates through /me (US4-7、T4、T5)', async () => {
    const { b } = await setup();
    expect(await items(b, '/api/v1/me/favorites')).toEqual([]);
    // 013: フォロワーのカレンダーには、お気に入りかどうかを区別しない日付(followingDates)だけが現れ、favoriteDates には現れない
    expect(await (await b.get('/api/v1/me/diaries?month=2026-11')).json()).toEqual({
      dates: [],
      favoriteDates: [],
      followingDates: [FAVORITE_DATE, PLAIN_DATE],
    });
  });

  it('returns only the contracted keys: no favorite counts, totals or aggregates (T4)', async () => {
    const { b } = await setup();
    for (const path of ['/api/v1/feed', '/api/v1/users/alice/diaries']) {
      const page = (await (await b.get(path)).json()) as Record<string, unknown>;
      expect(Object.keys(page).sort()).toEqual(['items', 'nextCursor']);
    }
    const diaryKeys = ['author', 'body', 'date', 'draft', 'favorite', 'imageUrl', 'style', 'tags', 'weather'];
    const one = (await (await b.get(`/api/v1/users/alice/diaries/${FAVORITE_DATE}`)).json()) as Record<string, unknown>;
    // 042 ADR-0027(E11)による仕様変更: 日記1件の取得も、一覧の項目と同じ件数・閲覧者の状態(ListedDiary)を持つ。お気に入りの件数・集計はない
    expect(Object.keys(one).sort()).toEqual([...diaryKeys, 'canLike', 'commentCount', 'likeCount', 'liked'].sort());
    const listed = (await items(b, '/api/v1/feed'))[0] as unknown as Record<string, unknown>;
    // 012・020: 一覧の項目は、閲覧者自身の状態(liked・canLike)と反応の件数だけを加えて持つ。お気に入りの件数・集計はない
    expect(Object.keys(listed).sort()).toEqual([...diaryKeys, 'canLike', 'commentCount', 'likeCount', 'liked'].sort());
  });

  it('keeps the imageUrl the follower receives when the owner registers and unregisters (T3、監査 H1)', async () => {
    const { a, b } = await setup();
    const urls = async () =>
      Object.fromEntries(
        (await items(b, '/api/v1/feed')).map((d) => [d.date, d.imageUrl]),
      );
    const viewed = async () => ((await (await b.get(`/api/v1/users/alice/diaries/${FAVORITE_DATE}`)).json()) as Item).imageUrl;
    const listBefore = await urls();
    const viewBefore = await viewed();
    expect((await a.put(`/api/v1/me/diaries/${FAVORITE_DATE}/favorite`, { favorite: false })).status).toBe(200);
    expect(await urls()).toEqual(listBefore);
    expect(await viewed()).toBe(viewBefore);
    expect((await items(b, `/api/v1/users/alice/diaries`)).map((d) => d.imageUrl)).toEqual((await items(b, '/api/v1/feed')).map((d) => d.imageUrl));
    expect((await a.put(`/api/v1/me/diaries/${FAVORITE_DATE}/favorite`, { favorite: true })).status).toBe(200);
    expect(await urls()).toEqual(listBefore);
    expect(await viewed()).toBe(viewBefore);
    // 変わるのは favorite だけ
    expect(flags(await items(b, '/api/v1/feed'))[FAVORITE_DATE]).toBe(true);
  });

  it('shows a favorite registered while private once the owner goes public again (Edge Cases、監査 L2)', async () => {
    const { a, b } = await setup();
    await a.patch('/api/v1/me', { visibility: 'private' });
    expect((await b.get(`/api/v1/users/alice/diaries/${PLAIN_DATE}`)).status).toBe(404);
    expect((await a.put(`/api/v1/me/diaries/${PLAIN_DATE}/favorite`, { favorite: true })).status).toBe(200);
    expect((await b.get(`/api/v1/users/alice/diaries/${PLAIN_DATE}`)).status).toBe(404);
    await a.patch('/api/v1/me', { visibility: 'public' });
    const seen = (await (await b.get(`/api/v1/users/alice/diaries/${PLAIN_DATE}`)).json()) as Item;
    expect(seen.favorite).toBe(true);
  });
});

describe('favorite visibility disappears with the diary (US4-5、US4-6、T7)', () => {
  const cases: [string, (s: Awaited<ReturnType<typeof setup>>) => Promise<void>][] = [
    [
      'the owner switches to private', async (s) => {
        await s.a.patch('/api/v1/me', { visibility: 'private' });
      },
    ],
    [
      'the owner removes the follower', async (s) => {
        await ctx.deps.db.delete(follows).where(eq(follows.followerId, s.bob.id));
      },
    ],
    ['the owner blocks the follower', (s) => block(ctx, s.alice, s.bob)],
    ['the follower blocks the owner', (s) => block(ctx, s.bob, s.alice)],
    [
      'the owner leaves', async (s) => {
        await ctx.deps.db.delete(users).where(eq(users.id, s.alice.id));
      },
    ],
  ];

  it.each(cases)('hides the diary and its star right after %s', async (_name, change) => {
    const s = await setup();
    expect(flags(await items(s.b, '/api/v1/feed'))[FAVORITE_DATE]).toBe(true);
    await change(s);
    expect((await s.b.get(`/api/v1/users/alice/diaries/${FAVORITE_DATE}`)).status).toBe(404);
    expect((await s.b.get('/api/v1/users/alice/diaries')).status).toBe(404);
    expect(await items(s.b, '/api/v1/feed')).toEqual([]);
  });

  it('shows nothing to a pending follower, and returns 401 when signed out', async () => {
    const { c } = await setup();
    expect((await c.get(`/api/v1/users/alice/diaries/${FAVORITE_DATE}`)).status).toBe(404);
    expect((await c.get('/api/v1/users/alice/diaries')).status).toBe(404);
    expect(await items(c, '/api/v1/feed')).toEqual([]);
    for (const path of ['/api/v1/feed', '/api/v1/users/alice/diaries', `/api/v1/users/alice/diaries/${FAVORITE_DATE}`]) {
      expect((await ctx.client().get(path)).status).toBe(401);
    }
  });

  it('returns the same 404 for a missing diary and for a diary the viewer may not see (T6)', async () => {
    const { b, c } = await setup();
    const missing = await b.get('/api/v1/users/alice/diaries/2026-10-01');
    const hidden = await c.get(`/api/v1/users/alice/diaries/${FAVORITE_DATE}`);
    const hiddenPlain = await c.get(`/api/v1/users/alice/diaries/${PLAIN_DATE}`);
    const snapshot = async (res: Response) => ({ status: res.status, type: res.headers.get('content-type'), body: await res.text() });
    const expected = await snapshot(missing);
    expect(expected.status).toBe(404);
    expect(await snapshot(hidden)).toEqual(expected);
    expect(await snapshot(hiddenPlain)).toEqual(expected);
  });
});

describe('who can toggle', () => {
  it('lets the follower neither toggle nor learn from toggling the owner’s diary (FR-003a)', async () => {
    const { b, a } = await setup();
    const res = await b.put(`/api/v1/me/diaries/${FAVORITE_DATE}/favorite`, { favorite: false });
    expect(res.status).toBe(404);
    expect(((await (await a.get(`/api/v1/users/alice/diaries/${FAVORITE_DATE}`)).json()) as Item).favorite).toBe(true);
  });
});

