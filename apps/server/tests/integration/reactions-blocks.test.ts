// 011 US5・FR-008c・SC-013・ADR-0013 決定6: ブロックの関係にある利用者どうしの反応は、第三者の日記の上でも互いに見えない
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { blocks } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { block, createUser, follow, loginAs, type TestUser } from '../helpers/users.ts';

// 回数制限(1分に10件のコメント)に達しないよう、時刻は進めながら使う
let clock = new Date('2027-01-01T00:00:00Z');
const ctx = buildTestContext({ now: () => clock });
beforeEach(async () => {
  await resetDb();
  clock = new Date('2027-01-01T00:00:00Z');
});
afterAll(closeDb);

const DATE = '2026-12-01';
const base = `/api/v1/users/alice/diaries/${DATE}`;

type Author = { nickname: string; avatarUrl: string | null; isMe: boolean };
type Likes = { items: { id: string; author: Author }[]; liked: boolean; canLike: boolean };
type Comments = { items: { id: string; body: string; author: Author; canDelete: boolean }[]; nextCursor: string | null };

type World = { alice: TestUser; bobby: TestUser; fiona: TestUser; a: TestClient; b: TestClient; f: TestClient };

async function setup(): Promise<World> {
  const alice = await createUser(ctx, { handle: 'alice', nickname: 'アリス', visibility: 'public' });
  const bobby = await createUser(ctx, { handle: 'bobby', nickname: 'ボブ' });
  const fiona = await createUser(ctx, { handle: 'fiona', nickname: 'フィオナ' });
  await follow(ctx, bobby, alice);
  await follow(ctx, fiona, alice);
  const a = await loginAs(ctx, alice);
  await createDiary(a, DATE, 'ひみつの にっき');
  return { alice, bobby, fiona, a, b: await loginAs(ctx, bobby), f: await loginAs(ctx, fiona) };
}

const likes = async (c: TestClient) => (await (await c.get(`${base}/likes`)).json()) as Likes;
const comments = async (c: TestClient, query = '') => (await (await c.get(`${base}/comments${query}`)).json()) as Comments;
const nicknames = (items: { author: Author }[]) => items.map((i) => i.author.nickname);

async function react({ b, f }: World) {
  expect((await b.put(`${base}/like`, { liked: true })).status).toBe(200);
  expect((await f.put(`${base}/like`, { liked: true })).status).toBe(200);
  expect((await b.post(`${base}/comments`, { body: 'ぼぶの こめんと' })).status).toBe(201);
  expect((await f.post(`${base}/comments`, { body: 'ふぃおなの こめんと' })).status).toBe(201);
}

describe('without a block', () => {
  it('shows every reaction to the owner and to the other followers (US5-1、US5-5)', async () => {
    const w = await setup();
    await react(w);
    for (const client of [w.a, w.b, w.f]) {
      expect(nicknames((await likes(client)).items)).toEqual(['ボブ', 'フィオナ']);
      expect(nicknames((await comments(client)).items)).toEqual(['ボブ', 'フィオナ']);
    }
  });
});

describe.each([
  ['F blocks B', (w: World) => block(ctx, w.fiona, w.bobby)],
  ['B blocks F', (w: World) => block(ctx, w.bobby, w.fiona)],
])('%s (US5-6、FR-008c)', (_name, makeBlock) => {
  it('hides the reactions of each from the other, but not from the owner', async () => {
    const w = await setup();
    await react(w);
    await makeBlock(w);
    // F から B の反応は見えない。F 自身の反応は見える
    expect(nicknames((await likes(w.f)).items)).toEqual(['フィオナ']);
    expect(nicknames((await comments(w.f)).items)).toEqual(['フィオナ']);
    // B から F の反応は見えない
    expect(nicknames((await likes(w.b)).items)).toEqual(['ボブ']);
    expect(nicknames((await comments(w.b)).items)).toEqual(['ボブ']);
    // 本人には両方見える
    expect(nicknames((await likes(w.a)).items)).toEqual(['ボブ', 'フィオナ']);
    expect(nicknames((await comments(w.a)).items)).toEqual(['ボブ', 'フィオナ']);
    // 自分の「いいね」の有無は変わらない
    expect((await likes(w.f)).liked).toBe(true);
    expect((await likes(w.b)).liked).toBe(true);
  });

  it('does not serve the hidden writer’s avatar (404), but serves it to the owner', async () => {
    const w = await setup();
    for (const [client, name] of [[w.b, 'bobby'], [w.f, 'fiona']] as const) {
      const form = new FormData();
      form.set('image', new Blob([new Uint8Array(await makeImage('png', 100, 100))], { type: 'image/png' }), name);
      expect((await client.putForm('/api/v1/me/avatar', form)).status).toBe(204);
    }
    await react(w);
    const bobbyLike = (await likes(w.f)).items[0];
    const bobbyUrl = (await likes(w.a)).items.find((i) => i.author.nickname === 'ボブ')?.author.avatarUrl;
    const bobbyComment = (await comments(w.a)).items.find((i) => i.author.nickname === 'ボブ')?.author.avatarUrl;
    expect(bobbyUrl).toBeTruthy();
    expect(bobbyComment).toBeTruthy();
    await makeBlock(w);
    expect(bobbyLike).toBeDefined();
    // F が B のアバター(「いいね」と、コメントのもの)を取得しても 404。本人は取得できる
    expect((await w.f.get(bobbyUrl ?? '')).status).toBe(404);
    expect((await w.f.get(bobbyComment ?? '')).status).toBe(404);
    expect((await w.a.get(bobbyUrl ?? '')).status).toBe(200);
    expect((await w.a.get(bobbyComment ?? '')).status).toBe(200);
  });

  it('shows the reactions again after the block is lifted', async () => {
    const w = await setup();
    await react(w);
    await makeBlock(w);
    expect(nicknames((await likes(w.f)).items)).toEqual(['フィオナ']);
    await ctx.deps.db.delete(blocks);
    expect(nicknames((await likes(w.f)).items)).toEqual(['ボブ', 'フィオナ']);
    expect(nicknames((await comments(w.f)).items)).toEqual(['ボブ', 'フィオナ']);
  });

  it('adds no marker, count or hint about hidden reactions to the responses', async () => {
    const w = await setup();
    await react(w);
    await makeBlock(w);
    const likesText = await (await w.f.get(`${base}/likes`)).text();
    const commentsText = await (await w.f.get(`${base}/comments`)).text();
    expect(Object.keys(JSON.parse(likesText) as object).sort()).toEqual(['canLike', 'items', 'liked']);
    expect(Object.keys(JSON.parse(commentsText) as object).sort()).toEqual(['items', 'nextCursor']);
    for (const text of [likesText, commentsText]) {
      for (const word of ['hidden', 'blocked', 'block', 'ボブ', 'bobby']) expect(text).not.toContain(word);
    }
  });
});

describe('pagination with hidden comments', () => {
  it('lets the viewer walk to the end through pages that lose items', async () => {
    const w = await setup();
    // B と F が交互に6件。1分に10件までの制限に合わせて時刻を進める
    for (const [i, client] of [w.b, w.f, w.b, w.f, w.b, w.f].entries()) {
      expect((await client.post(`${base}/comments`, { body: `こめんと${String(i)}` })).status).toBe(201);
    }
    await block(ctx, w.fiona, w.bobby);
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page: Comments = await comments(w.f, `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      seen.push(...page.items.map((c) => c.body));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(seen).toEqual(['こめんと1', 'こめんと3', 'こめんと5']);
    expect(pages).toBe(3);
    // 本人は、同じ設定で6件すべてを辿れる
    const all: string[] = [];
    cursor = null;
    pages = 0;
    do {
      const page: Comments = await comments(w.a, `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      all.push(...page.items.map((c) => c.body));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(all).toHaveLength(6);
  });

  it('may return a page with no items but a cursor when every comment on it is hidden', async () => {
    const w = await setup();
    for (const client of [w.b, w.b, w.f]) await client.post(`${base}/comments`, { body: 'x' });
    await block(ctx, w.fiona, w.bobby);
    const first = await comments(w.f, '?limit=2');
    expect(first.items).toEqual([]);
    expect(first.nextCursor).not.toBeNull();
    const second = await comments(w.f, `?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
  });
});
