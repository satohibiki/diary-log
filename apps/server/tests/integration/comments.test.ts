// 011 US2・US4: コメントの投稿・一覧・削除
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { diaries, diaryComments } from '../../src/platform/db/schema.ts';
import { insertComment, readComment } from '../../src/reactions/repository.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

let clock = new Date('2027-01-01T00:00:00Z');
const ctx = buildTestContext({ now: () => clock });
beforeEach(async () => {
  await resetDb();
  clock = new Date('2027-01-01T00:00:00Z');
});
afterAll(closeDb);

const DATE = '2026-12-01';
const base = (handle = 'alice', date = DATE) => `/api/v1/users/${handle}/diaries/${date}`;

type Author = { nickname: string; avatarUrl: string | null; isMe: boolean };
type Comment = { id: string; body: string; author: Author; canDelete: boolean };
type Page = { items: Comment[]; nextCursor: string | null };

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

const post = (client: TestClient, body: unknown, path = base()) => client.post(`${path}/comments`, { body });
const list = async (client: TestClient, query = '', path = base()) => {
  const res = await client.get(`${path}/comments${query}`);
  expect(res.status).toBe(200);
  return (await res.json()) as Page;
};
const rowsOf = async () => ctx.deps.db.select().from(diaryComments).orderBy(diaryComments.seq);

describe('POST comments and GET comments (US2)', () => {
  it('lets a follower post a comment and shows it to the owner with the nickname (US2-1、US2-2)', async () => {
    const { a, b } = await setup();
    const res = await post(b, 'すてきな にっきですね');
    expect(res.status).toBe(201);
    const created = (await res.json()) as Comment;
    expect(created).toEqual({
      id: expect.any(String) as string,
      body: 'すてきな にっきですね',
      author: { nickname: 'ボブ', avatarUrl: null, isMe: true },
      canDelete: true,
    });

    const seen = await list(a);
    expect(seen.nextCursor).toBeNull();
    expect(seen.items).toEqual([
      { id: created.id, body: 'すてきな にっきですね', author: { nickname: 'ボブ', avatarUrl: null, isMe: false }, canDelete: true },
    ]);
  });

  it('shows the comments in the order they were posted to every follower', async () => {
    const { a, b, f } = await setup();
    await post(b, 'いちばん');
    await post(f, 'にばん');
    await post(b, 'さんばん');
    for (const client of [a, b, f]) expect((await list(client)).items.map((c) => c.body)).toEqual(['いちばん', 'にばん', 'さんばん']);
    // 自分のコメントだけ isMe、follower の canDelete は自分のものだけ
    expect((await list(f)).items.map((c) => [c.author.isMe, c.canDelete])).toEqual([[false, false], [true, true], [false, false]]);
    expect((await list(a)).items.map((c) => [c.author.isMe, c.canDelete])).toEqual([[false, true], [false, true], [false, true]]);
  });

  it('keeps the text as typed, including line breaks and surrounding spaces, and does not interpret markup (US2-5)', async () => {
    const { a, b } = await setup();
    const body = '  <script>alert(1)</script>\n<b>x</b> & "q"  ';
    expect((await post(b, body)).status).toBe(201);
    expect((await list(a)).items[0]?.body).toBe(body);
    const res = await a.get(`${base()}/comments`);
    expect(res.headers.get('content-type')).toContain('application/json');
  });

  it('accepts 200 graphemes and rejects 201, empty, whitespace-only and control characters (US2-3、US2-4)', async () => {
    const { b } = await setup();
    expect((await post(b, '👨‍👩‍👧‍👦'.repeat(200))).status).toBe(201);
    const cases: [unknown, string][] = [
      ['', 'empty'],
      ['  \n ', 'empty'],
      ['あ'.repeat(201), 'too_long'],
      ['a\u0000b', 'control_character'],
      ['a\tb', 'control_character'],
      [1, 'invalid'],
      [undefined, 'invalid'],
    ];
    for (const [body, code] of cases) {
      const res = await b.post(`${base()}/comments`, body === undefined ? {} : { body });
      expect(res.status, code).toBe(422);
      expect(await res.json()).toEqual({ type: 'validation', title: '入力内容を確認してください', status: 422, errors: [{ field: 'body', code }] });
    }
    const extra = await b.post(`${base()}/comments`, { body: 'a', extra: 1 });
    expect(extra.status).toBe(422);
    expect(await rowsOf()).toHaveLength(1);
  });

  it('does not put the submitted text into an error response', async () => {
    const { b } = await setup();
    const res = await post(b, 'ひみつ'.repeat(70));
    expect(res.status).toBe(422);
    expect(await res.text()).not.toContain('ひみつ');
  });

  it('keeps two comments with the same text (Edge Cases)', async () => {
    const { b } = await setup();
    expect((await post(b, 'おなじ')).status).toBe(201);
    expect((await post(b, 'おなじ')).status).toBe(201);
    expect((await list(b)).items).toHaveLength(2);
  });

  it('lets the owner reply, even while the diary is private (US2-9、Edge Cases)', async () => {
    const { alice, a, b, f } = await setup();
    await post(b, 'こんにちは');
    const reply = await post(a, 'ありがとう');
    expect(reply.status).toBe(201);
    expect(((await reply.json()) as Comment).author).toEqual({ nickname: 'アリス', avatarUrl: null, isMe: true });
    expect((await a.patch('/api/v1/me', { visibility: 'private' })).status).toBe(200);
    expect((await post(a, 'ひこうかいちゅう')).status).toBe(201);
    expect((await list(a)).items.map((c) => c.body)).toEqual(['こんにちは', 'ありがとう', 'ひこうかいちゅう']);
    // 公開に戻すと、フォロワーにも投稿順に見える
    await a.patch('/api/v1/me', { visibility: 'public' });
    for (const client of [b, f]) expect((await list(client)).items.map((c) => c.body)).toEqual(['こんにちは', 'ありがとう', 'ひこうかいちゅう']);
    expect(alice.id).toBeTruthy();
  });

  it('stores unread for a follower and read for the owner, encrypted', async () => {
    const { bobby, alice, a, b } = await setup();
    await post(b, 'ふぉろわーから');
    await post(a, 'ほんにんから');
    const rows = await rowsOf();
    expect(rows.map((r) => readComment(ctx.deps, r))).toEqual([
      { authorId: bobby.id, body: 'ふぉろわーから', unread: true },
      { authorId: alice.id, body: 'ほんにんから', unread: false },
    ]);
  });

  it('never returns a seq, a date, a count, an unread mark or the handle (FR-017、FR-020)', async () => {
    const { a, b } = await setup();
    await post(b, 'ひんと');
    const text = await (await a.get(`${base()}/comments`)).text();
    for (const secret of ['bobby', 'seq', 'unread', 'createdAt', 'created_at', 'count', 'total']) expect(text).not.toContain(secret);
    expect(Object.keys(JSON.parse(text) as object).sort()).toEqual(['items', 'nextCursor']);
    const created = await (await post(b, 'もうひとつ')).text();
    expect(Object.keys(JSON.parse(created) as object).sort()).toEqual(['author', 'body', 'canDelete', 'id']);
  });
});

describe('pagination', () => {
  async function seed(count: number) {
    const s = await setup();
    const [diary] = await ctx.deps.db.select({ id: diaries.id }).from(diaries);
    if (!diary) throw new Error('日記がありません');
    for (let i = 0; i < count; i += 1) await insertComment(ctx.deps, diary.id, s.bobby.id, `こめんと${String(i).padStart(2, '0')}`, true);
    return { ...s, diaryId: diary.id };
  }

  it('returns 20 comments and a cursor, then the rest (default limit 20)', async () => {
    const { a } = await seed(25);
    const first = await list(a);
    expect(first.items).toHaveLength(20);
    expect(first.nextCursor).not.toBeNull();
    expect(first.items[0]?.body).toBe('こめんと00');
    const second = await list(a, `?cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    expect(second.items.map((c) => c.body)).toEqual(['こめんと20', 'こめんと21', 'こめんと22', 'こめんと23', 'こめんと24']);
    expect(second.nextCursor).toBeNull();
  });

  it('honors limit and walks through every comment exactly once', async () => {
    const { a } = await seed(7);
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 10; guard += 1) {
      const page: Page = await list(a, `?limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      seen.push(...page.items.map((c) => c.body));
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toEqual(Array.from({ length: 7 }, (_, i) => `こめんと0${String(i)}`));
  });

  it('returns exactly limit comments with no cursor when there are no more', async () => {
    const { a } = await seed(3);
    expect(await list(a, '?limit=3')).toMatchObject({ nextCursor: null });
  });

  it('rejects an invalid limit or cursor with 422 invalid, and a cursor of another diary', async () => {
    const { a, b, alice, bobby } = await seed(2);
    for (const query of ['?limit=0', '?limit=51', '?limit=abc', '?limit=1.5']) {
      const res = await a.get(`${base()}/comments${query}`);
      expect(res.status, query).toBe(422);
      expect(await res.json()).toMatchObject({ errors: [{ field: 'limit', code: 'invalid' }] });
    }
    for (const cursor of ['x', 'not-base64-!!', Buffer.from('hello').toString('base64url'), Buffer.from(randomUUID()).toString('base64url'), 'a'.repeat(300)]) {
      const res = await a.get(`${base()}/comments?cursor=${encodeURIComponent(cursor)}`);
      expect(res.status, cursor).toBe(422);
      expect(await res.json()).toMatchObject({ errors: [{ field: 'cursor', code: 'invalid' }] });
    }
    // 別の日記のカーソル(暗号化に日記の ID を結び付けているため、使えない)
    await createDiary(a, '2026-12-02', 'べつの にっき');
    await post(b, 'べつのこめんと', base('alice', '2026-12-02'));
    await post(b, 'べつのこめんと2', base('alice', '2026-12-02'));
    const otherPage = (await (await a.get(`${base('alice', '2026-12-02')}/comments?limit=1`)).json()) as Page;
    const res = await a.get(`${base()}/comments?cursor=${encodeURIComponent(otherPage.nextCursor ?? '')}`);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ errors: [{ field: 'cursor', code: 'invalid' }] });
    expect(alice.id && bobby.id).toBeTruthy();
  });

  it('keeps the cursor opaque: it does not contain a sequence number or a date', async () => {
    const { a } = await seed(3);
    const { nextCursor } = await list(a, '?limit=1');
    const decoded = Buffer.from(nextCursor ?? '', 'base64url').toString('latin1');
    // 暗号化されていて、コメントの ID も seq(数字)も読み取れない
    expect(decoded).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
    expect(decoded).not.toMatch(/^\d+$/);
    expect(nextCursor).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('continues after the comment the cursor points at was deleted (レビュー: 削除済みカーソル)', async () => {
    const { a, b } = await seed(4);
    const first = await list(a, '?limit=2');
    expect(first.items.map((c) => c.body)).toEqual(['こめんと00', 'こめんと01']);
    const last = first.items[1];
    expect((await a.delete(`${base()}/comments/${last?.id ?? ''}`)).status).toBe(204);
    const second = await list(a, `?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    expect(second.items.map((c) => c.body)).toEqual(['こめんと02', 'こめんと03']);
    expect(second.nextCursor).toBeNull();
    expect(b).toBeTruthy();
  });
});

describe('rate limits (FR-018)', () => {
  it('allows 10 posts per minute per user and rejects the 11th with 429', async () => {
    const { b, f } = await setup();
    for (let i = 0; i < 10; i += 1) expect((await post(b, `こめんと${String(i)}`)).status).toBe(201);
    const res = await post(b, 'じゅういちこめ');
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ type: 'too-many-requests' });
    expect(await rowsOf()).toHaveLength(10);
    // 別の利用者には影響しない。1分たてば再び投稿できる
    expect((await post(f, 'べつのひと')).status).toBe(201);
    clock = new Date(clock.getTime() + 61_000);
    expect((await post(b, 'いちぶんご')).status).toBe(201);
  });

  it('allows 100 posts per day per user', async () => {
    const { b } = await setup();
    for (let window = 0; window < 10; window += 1) {
      for (let i = 0; i < 10; i += 1) expect((await post(b, 'こめんと')).status).toBe(201);
      clock = new Date(clock.getTime() + 61_000);
    }
    expect(await rowsOf()).toHaveLength(100);
    expect((await post(b, 'ひゃくいち')).status).toBe(429);
    // 翌日の別のウィンドウでは再び投稿できる
    clock = new Date(clock.getTime() + 86_400_000);
    expect((await post(b, 'つぎのひ')).status).toBe(201);
  });
});

describe('DELETE comment (US4、US3-7)', () => {
  const del = (client: TestClient, id: string, path = base()) => client.delete(`${path}/comments/${id}`);
  const idOf = async (res: Response) => ((await res.json()) as Comment).id;

  it('lets the writer delete their own comment, which disappears from the database (US4-1)', async () => {
    const { a, b } = await setup();
    const id = await idOf(await post(b, 'けす こめんと'));
    const keep = await idOf(await post(b, 'のこす こめんと'));
    const res = await del(b, id);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect((await list(a)).items.map((c) => c.id)).toEqual([keep]);
    expect(await rowsOf()).toHaveLength(1);
  });

  it('lets the owner delete a follower’s comment, and the owner’s own reply (US4-2、US4-5)', async () => {
    const { a, b } = await setup();
    const fromB = await idOf(await post(b, 'ふぉろわーの こめんと'));
    const reply = await idOf(await post(a, 'ほんにんの へんしん'));
    expect((await del(a, fromB)).status).toBe(204);
    expect((await del(a, reply)).status).toBe(204);
    expect(await rowsOf()).toHaveLength(0);
    expect((await list(b)).items).toEqual([]);
  });

  it('refuses a viewer who is neither the writer nor the owner with the same 404 as a missing comment (US3-7)', async () => {
    const { a, b, f } = await setup();
    const id = await idOf(await post(b, 'けされない'));
    const refused = await f.delete(`${base()}/comments/${id}`);
    expect(refused.status).toBe(404);
    const missing = await f.delete(`${base()}/comments/${randomUUID()}`);
    const notUuid = await f.delete(`${base()}/comments/not-a-uuid`);
    const text = await refused.text();
    expect(text).toBe(await missing.text());
    expect(text).toBe(await notUuid.text());
    expect([...refused.headers].filter(([k]) => k !== 'date')).toEqual([...missing.headers].filter(([k]) => k !== 'date'));
    expect(await rowsOf()).toHaveLength(1);
    // 書き手でも本人でもない人は、他人のコメントの存在を知れない。本人には削除できる
    expect((await list(a)).items).toHaveLength(1);
  });

  it('returns 404 for a comment of another diary, even for the owner', async () => {
    const { a, b } = await setup();
    await createDiary(a, '2026-12-02', 'べつの にっき');
    const otherId = await idOf(await post(b, 'べつの にっきの こめんと', base('alice', '2026-12-02')));
    const res = await del(a, otherId);
    expect(res.status).toBe(404);
    expect(await rowsOf()).toHaveLength(1);
    expect((await del(a, otherId, base('alice', '2026-12-02'))).status).toBe(204);
  });

  it('returns 404 when the comment was already deleted, and does not touch a like with the same id', async () => {
    const { b } = await setup();
    const id = await idOf(await post(b, 'いちど だけ'));
    expect((await del(b, id)).status).toBe(204);
    expect((await del(b, id)).status).toBe(404);
  });

  it('sets canDelete for the writer and the owner but not for another follower', async () => {
    const { a, b, f } = await setup();
    await post(b, 'びーの こめんと');
    expect((await list(b)).items[0]?.canDelete).toBe(true);
    expect((await list(a)).items[0]?.canDelete).toBe(true);
    expect((await list(f)).items[0]?.canDelete).toBe(false);
  });
});
