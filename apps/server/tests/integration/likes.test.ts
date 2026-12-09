// 011 US1・US2-10: 「いいね」の付け外しと一覧、書き手のアバター
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { diaryLikes } from '../../src/platform/db/schema.ts';
import { aad } from '../../src/platform/crypto.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, follow, loginAs, type TestUser } from '../helpers/users.ts';

// 回数制限のウィンドウを固定するため、時刻は固定する
const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

const DATE = '2026-12-01';
const base = (handle = 'alice', date = DATE) => `/api/v1/users/${handle}/diaries/${date}`;

type Author = { nickname: string; avatarUrl: string | null; isMe: boolean };
type LikeList = { items: { id: string; author: Author }[]; liked: boolean; canLike: boolean };

async function setup() {
  const alice = await createUser(ctx, { handle: 'alice', nickname: 'アリス', visibility: 'public' });
  const bobby = await createUser(ctx, { handle: 'bobby', nickname: 'ボブ' });
  const fiona = await createUser(ctx, { handle: 'fiona', nickname: 'フィオナ' });
  await follow(ctx, bobby, alice);
  await follow(ctx, fiona, alice);
  const a = await loginAs(ctx, alice);
  await createDiary(a, DATE, 'ひみつの にっき');
  return { alice, bobby, fiona, a, b: await loginAs(ctx, bobby), f: await loginAs(ctx, fiona) };
}

const likes = async (client: TestClient, path = base()) => {
  const res = await client.get(`${path}/likes`);
  expect(res.status).toBe(200);
  return (await res.json()) as LikeList;
};
const put = (client: TestClient, liked: unknown, path = base()) => client.put(`${path}/like`, { liked });

describe('PUT like and GET likes (US1)', () => {
  it('lets a follower like and unlike, and shows it to them (US1-1、US1-2)', async () => {
    const { b } = await setup();
    const res = await put(b, true);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ liked: true, likeCount: 1 });
    const list = await likes(b);
    expect(list.liked).toBe(true);
    expect(list.canLike).toBe(true);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.author).toEqual({ nickname: 'ボブ', avatarUrl: null, isMe: true });

    const off = await put(b, false);
    expect(off.status).toBe(200);
    expect(await off.json()).toEqual({ liked: false, likeCount: 0 });
    expect(await likes(b)).toEqual({ items: [], liked: false, canLike: true });
  });

  it('shows the like to the owner with the nickname only, never the handle or email (US1-3、FR-020)', async () => {
    const { a, b } = await setup();
    await put(b, true);
    const res = await a.get(`${base()}/likes`);
    const text = await res.text();
    const list = JSON.parse(text) as LikeList;
    expect(list.canLike).toBe(false);
    expect(list.liked).toBe(false);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.author).toEqual({ nickname: 'ボブ', avatarUrl: null, isMe: false });
    expect(Object.keys(list).sort()).toEqual(['canLike', 'items', 'liked']);
    expect(Object.keys(list.items[0] ?? {}).sort()).toEqual(['author', 'id']);
    expect(Object.keys(list.items[0]?.author ?? {}).sort()).toEqual(['avatarUrl', 'isMe', 'nickname']);
    for (const secret of ['bobby', 'bobby@example.com', 'unread', 'seq', 'count', 'createdAt']) expect(text).not.toContain(secret);
  });

  it('shows the like on another device of the same user (US1-4)', async () => {
    const { bobby, b } = await setup();
    await put(b, true);
    const other = await loginAs(ctx, bobby);
    expect((await likes(other)).liked).toBe(true);
  });

  it('orders the likes by the time they were given and shows them to every follower', async () => {
    const { f, b } = await setup();
    await put(f, true);
    await put(b, true);
    expect((await likes(b)).items.map((i) => i.author.nickname)).toEqual(['フィオナ', 'ボブ']);
    expect((await likes(f)).items.map((i) => i.author.isMe)).toEqual([true, false]);
  });

  it('is idempotent (FR-002)', async () => {
    const { b } = await setup();
    expect((await put(b, false)).status).toBe(200);
    expect(await (await put(b, false)).json()).toEqual({ liked: false, likeCount: 0 });
    await put(b, true);
    expect(await (await put(b, true)).json()).toEqual({ liked: true, likeCount: 1 });
    expect(await ctx.deps.db.select().from(diaryLikes)).toHaveLength(1);
  });

  it('keeps at most one like under concurrent operations (Edge Cases)', async () => {
    const { b } = await setup();
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => put(b, i % 2 === 0)));
    for (const res of results) expect(res.status).toBe(200);
    expect((await ctx.deps.db.select().from(diaryLikes)).length).toBeLessThanOrEqual(1);
    await put(b, true);
    expect(await ctx.deps.db.select().from(diaryLikes)).toHaveLength(1);
  });

  it.each(['picture', 'text', 'line'] as const)('can like a %s diary (US1-7)', async (style) => {
    const { a, b } = await setup();
    const date = '2026-12-05';
    const form = await diaryForm({ date, style, body: 'いちぎょう', weather: 'sunny', image: style === 'picture' ? await makeImage('jpeg') : null });
    expect((await a.postForm('/api/v1/me/diaries', form)).status).toBe(201);
    expect(await (await put(b, true, base('alice', date))).json()).toEqual({ liked: true, likeCount: 1 });
    expect((await likes(a, base('alice', date))).items).toHaveLength(1);
  });

  it('does not let the owner like their own diary (US2-10)', async () => {
    const { a } = await setup();
    const res = await put(a, true);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ type: 'cannot-like-own-diary', status: 409 });
    expect(await likes(a)).toEqual({ items: [], liked: false, canLike: false });
    expect(await ctx.deps.db.select().from(diaryLikes)).toHaveLength(0);
    // 外す操作も同じ(本人の「いいね」は存在しない)
    expect((await put(a, false)).status).toBe(409);
  });

  it('keeps the likes after the diary is edited or its style is changed (FR-009)', async () => {
    const { a, b } = await setup();
    await put(b, true);
    const edit = await diaryForm({ style: 'text', body: 'かきなおした', weather: 'cloudy', image: null, discardImage: 'true' });
    expect((await a.putForm(`/api/v1/me/diaries/${DATE}`, edit)).status).toBe(200);
    expect((await likes(b)).liked).toBe(true);
    expect((await likes(a)).items).toHaveLength(1);
  });

  it('rejects an invalid body with 422 liked / invalid (FR-018 の検証)', async () => {
    const { b } = await setup();
    for (const body of [{}, { liked: 'true' }, { liked: 1 }, { liked: null }, { liked: true, extra: 1 }]) {
      const res = await b.put(`${base()}/like`, body);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ type: 'validation', errors: [{ field: 'liked', code: 'invalid' }] });
    }
    expect(await ctx.deps.db.select().from(diaryLikes)).toHaveLength(0);
  });

  it('limits the like toggles to 30 per minute per user (FR-018)', async () => {
    const { b, f } = await setup();
    for (let i = 0; i < 30; i += 1) expect((await put(b, i % 2 === 0)).status).toBe(200);
    expect((await put(b, true)).status).toBe(429);
    expect((await put(f, true)).status).toBe(200);
  });

  it('stores the like encrypted with an unread mark (data-model.md §2)', async () => {
    const { b, bobby } = await setup();
    await put(b, true);
    const [row] = await ctx.deps.db.select().from(diaryLikes).where(eq(diaryLikes.diaryId, (await ctx.deps.db.select().from(diaryLikes))[0]?.diaryId ?? ''));
    if (!row) throw new Error('「いいね」がありません');
    const json = JSON.parse(ctx.deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.like', `${row.diaryId}:${row.id}`)).toString('utf8')) as unknown;
    expect(json).toEqual({ userId: bobby.id, unread: 1 });
  });
});

describe('reaction avatars (US1、research.md §9)', () => {
  const uploadAvatar = async (client: TestClient) => {
    const form = new FormData();
    form.set('image', new Blob([new Uint8Array(await makeImage('png', 200, 200))], { type: 'image/png' }), 'avatar');
    expect((await client.putForm('/api/v1/me/avatar', form)).status).toBe(204);
  };

  async function withAvatar(): Promise<{ b: TestClient; f: TestClient; a: TestClient; bobby: TestUser; likeId: string; avatarUrl: string }> {
    const ctxs = await setup();
    await uploadAvatar(ctxs.b);
    await put(ctxs.b, true);
    const item = (await likes(ctxs.f)).items[0];
    if (!item?.author.avatarUrl) throw new Error('アバターの URL がありません');
    return { ...ctxs, likeId: item.id, avatarUrl: item.author.avatarUrl };
  }

  it('serves the writer’s avatar at a per-reaction URL to anyone who can view the diary', async () => {
    const { b, f, a, avatarUrl, likeId } = await withAvatar();
    expect(avatarUrl).toBe(`/api/v1/users/alice/diaries/${DATE}/reactions/${likeId}/avatar`);
    const own = Buffer.from(await (await b.get('/api/v1/users/bobby/avatar')).arrayBuffer());
    for (const viewer of [f, a, b]) {
      const res = await viewer.get(avatarUrl);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/webp');
      expect(Buffer.compare(Buffer.from(await res.arrayBuffer()), own)).toBe(0);
    }
    // URL に書き手のハンドルは含まれない
    expect(avatarUrl).not.toContain('bobby');
  });

  it('returns null and 404 when the writer has no avatar', async () => {
    const { b, f } = await setup();
    await put(b, true);
    const item = (await likes(f)).items[0];
    expect(item?.author.avatarUrl).toBeNull();
    expect((await f.get(`${base()}/reactions/${item?.id ?? ''}/avatar`)).status).toBe(404);
  });

  it('returns 404 for a reaction of another diary, a missing id or an id that is not a UUID', async () => {
    const { f, a, likeId } = await withAvatar();
    await createDiary(a, '2026-12-02', 'べつの にっき');
    for (const id of [likeId, '4f0c1c1e-3c5f-4f6e-9a39-0f7a3f6b9a11', 'not-a-uuid', '']) {
      const res = await f.get(`${base('alice', '2026-12-02')}/reactions/${id}/avatar`);
      expect(res.status, id).toBe(404);
    }
    expect((await f.get(`${base()}/reactions/not-a-uuid/avatar`)).status).toBe(404);
  });

  it('returns 404 to a viewer who cannot view the diary', async () => {
    const { avatarUrl } = await withAvatar();
    const carol = await loginAs(ctx, await createUser(ctx, { handle: 'carol' }));
    expect((await carol.get(avatarUrl)).status).toBe(404);
  });
});
