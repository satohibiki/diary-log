// 011 US6・FR-014〜FR-014d・SC-010・SC-011・監査 M1: 未読の印(本人専用・真偽だけ)
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { diaryComments, diaryLikes } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { block, createUser, follow, loginAs, type TestUser } from '../helpers/users.ts';

let clock = new Date('2027-01-01T00:00:00Z');
const ctx = buildTestContext({ now: () => clock });
beforeEach(async () => {
  await resetDb();
  clock = new Date('2027-01-01T00:00:00Z');
});
afterAll(closeDb);

const X = '2026-12-01';
const Y = '2026-12-02';
const base = (date: string, handle = 'alice') => `/api/v1/users/${handle}/diaries/${date}`;

type Page = { items: { date: string; body: string }[]; nextCursor: string | null };
type World = { alice: TestUser; bobby: TestUser; fiona: TestUser; a: TestClient; b: TestClient; f: TestClient };

async function setup(): Promise<World> {
  const alice = await createUser(ctx, { handle: 'alice', nickname: 'アリス', visibility: 'public' });
  const bobby = await createUser(ctx, { handle: 'bobby', nickname: 'ボブ' });
  const fiona = await createUser(ctx, { handle: 'fiona', nickname: 'フィオナ' });
  await follow(ctx, bobby, alice);
  await follow(ctx, fiona, alice);
  const a = await loginAs(ctx, alice);
  await createDiary(a, X, 'いちにちめ');
  await createDiary(a, Y, 'ふつかめ');
  return { alice, bobby, fiona, a, b: await loginAs(ctx, bobby), f: await loginAs(ctx, fiona) };
}

const unread = async (c: TestClient, query = '') => {
  const res = await c.get(`/api/v1/me/reactions/unread${query}`);
  expect(res.status).toBe(200);
  return (await res.json()) as Page;
};
const unreadDates = async (c: TestClient) => (await unread(c)).items.map((i) => i.date);
const like = (c: TestClient, date: string, liked = true) => c.put(`${base(date)}/like`, { liked });
const comment = async (c: TestClient, date: string, body = 'こめんと') => {
  const res = await c.post(`${base(date)}/comments`, { body });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
};
/** 本人の画面に表示された反応の ID(「いいね」とコメント) */
async function shownIds(a: TestClient, date: string): Promise<string[]> {
  const likes = (await (await a.get(`${base(date)}/likes`)).json()) as { items: { id: string }[] };
  const comments = (await (await a.get(`${base(date)}/comments`)).json()) as { items: { id: string }[] };
  return [...likes.items.map((i) => i.id), ...comments.items.map((i) => i.id)];
}
const markRead = (a: TestClient, date: string, ids: string[]) => a.post(`/api/v1/me/diaries/${date}/reactions/read`, { ids });

describe('GET /me/reactions/unread (US6-1、US6-2)', () => {
  it('lists the owner’s diaries that have an unread reaction, newest date first, with a cursor', async () => {
    const { a, b } = await setup();
    await like(b, X);
    await comment(b, Y);
    const page = await unread(a);
    expect(page.items.map((i) => i.date)).toEqual([Y, X]);
    expect(page.nextCursor).toBeNull();
    expect(Object.keys(page).sort()).toEqual(['items', 'nextCursor']);

    const first = await unread(a, '?limit=1');
    expect(first.items.map((i) => i.date)).toEqual([Y]);
    expect(first.nextCursor).not.toBeNull();
    const second = await unread(a, `?limit=1&cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    expect(second.items.map((i) => i.date)).toEqual([X]);
    expect(second.nextCursor).toBeNull();
  });

  it('returns an empty list when there is nothing unread (US6-8)', async () => {
    const { a } = await setup();
    expect(await unread(a)).toEqual({ items: [], nextCursor: null });
  });

  it('shows a diary once however many reactions it has, with no count', async () => {
    const { a, b, f } = await setup();
    await like(b, X);
    await like(f, X);
    await comment(b, X);
    const page = await unread(a);
    expect(page.items).toHaveLength(1);
    expect(JSON.stringify(page)).not.toMatch(/unread|count|total/);
  });

  it('does not count the owner’s own reply as unread (US6-4)', async () => {
    const { a } = await setup();
    await comment(a, X, 'じぶんの へんしん');
    expect(await unreadDates(a)).toEqual([]);
  });

  it('removes a diary when its only unread like is withdrawn or its only unread comment is deleted (US6-5)', async () => {
    const { a, b } = await setup();
    await like(b, X);
    const id = await comment(b, Y);
    expect(await unreadDates(a)).toEqual([Y, X]);
    await like(b, X, false);
    expect(await unreadDates(a)).toEqual([Y]);
    expect((await b.delete(`${base(Y)}/comments/${id}`)).status).toBe(204);
    expect(await unreadDates(a)).toEqual([]);
  });

  it('only covers the session user’s own diaries, never another user’s (a user with no reactions sees nothing)', async () => {
    const { a, b, f } = await setup();
    await like(b, X);
    expect(await unreadDates(b)).toEqual([]);
    expect(await unreadDates(f)).toEqual([]);
    expect(await unreadDates(a)).toEqual([X]);
    // :handle を受け取らない(別のパスは存在しない)
    expect((await b.get('/api/v1/users/alice/reactions/unread')).status).toBe(404);
  });

  it('rejects an invalid limit or cursor with 422', async () => {
    const { a } = await setup();
    for (const query of ['?limit=0', '?limit=51', '?cursor=zzz']) expect((await a.get(`/api/v1/me/reactions/unread${query}`)).status, query).toBe(422);
  });

  it('requires a full session', async () => {
    await setup();
    expect((await ctx.client().get('/api/v1/me/reactions/unread')).status).toBe(401);
  });
});

describe('POST /me/diaries/:date/reactions/read (US6-3、M1)', () => {
  it('marks the shown reactions of that diary as read and leaves other diaries unread', async () => {
    const { a, b } = await setup();
    await like(b, X);
    await comment(b, X);
    await like(b, Y);
    expect(await unreadDates(a)).toEqual([Y, X]);
    const res = await markRead(a, X, await shownIds(a, X));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(await unreadDates(a)).toEqual([Y]);
    expect((await markRead(a, Y, await shownIds(a, Y))).status).toBe(204);
    expect(await unreadDates(a)).toEqual([]);
  });

  it('is idempotent and returns 204 when nothing is unread', async () => {
    const { a, b } = await setup();
    await like(b, X);
    const ids = await shownIds(a, X);
    expect((await markRead(a, X, ids)).status).toBe(204);
    expect((await markRead(a, X, ids)).status).toBe(204);
    expect((await markRead(a, Y, [])).status).toBe(204);
    expect(await unreadDates(a)).toEqual([]);
  });

  // 監査 M1: 本人の画面が読み込んだ後に付いた反応は、表示されないまま既読にならない
  it('keeps a reaction that arrived after the owner’s screen loaded unread (M1、SC-010)', async () => {
    const { a, b, f } = await setup();
    const first = await comment(b, X, 'さきの こめんと');
    await like(b, X);
    const shown = await shownIds(a, X);
    expect(shown).toContain(first);
    // 画面を読み込んだ後に、別のフォロワーの反応が付く
    const late = await comment(f, X, 'あとの こめんと');
    await like(f, X);
    expect((await markRead(a, X, shown)).status).toBe(204);
    expect(await unreadDates(a)).toEqual([X]);
    // その後に表示した反応を既読にすると消える
    const shownLater = await shownIds(a, X);
    expect(shownLater).toContain(late);
    expect((await markRead(a, X, shownLater)).status).toBe(204);
    expect(await unreadDates(a)).toEqual([]);
  });

  it('marks only the given ids: other unread reactions of the same diary stay unread (comments not shown yet)', async () => {
    const { a, b } = await setup();
    const one = await comment(b, X, 'ひとつめ');
    await comment(b, X, 'ふたつめ');
    expect((await markRead(a, X, [one])).status).toBe(204);
    expect(await unreadDates(a)).toEqual([X]);
  });

  it('ignores ids that are unknown, or that belong to another diary', async () => {
    const { a, b } = await setup();
    await comment(b, X);
    const other = await comment(b, Y, 'べつの にっき');
    expect((await markRead(a, X, [other, '4f0c1c1e-3c5f-4f6e-9a39-0f7a3f6b9a11'])).status).toBe(204);
    expect(await unreadDates(a)).toEqual([Y, X]);
  });

  it('returns 404 for an invalid date or a date with no diary of the session user', async () => {
    const { a, b } = await setup();
    for (const date of ['2026-13-01', 'not-a-date', '2026-01-01']) {
      expect((await markRead(a, date, [])).status, date).toBe(404);
    }
    // B は A の日記を対象にできない(B の日記がない日付は 404。URL に :handle はない)
    await like(b, X);
    expect((await markRead(b, X, await shownIds(a, X))).status).toBe(404);
    expect(await unreadDates(a)).toEqual([X]);
  });

  it('cannot touch another user’s diary even if that user has a diary on the same date', async () => {
    const { a, b } = await setup();
    await createDiary(b, X, 'ぼぶの にっき');
    await like(b, X);
    const ids = await shownIds(a, X);
    expect((await markRead(b, X, ids)).status).toBe(204);
    expect(await unreadDates(a)).toEqual([X]);
  });

  it('rejects an invalid body with 422 ids / invalid before looking at the diary', async () => {
    const { a } = await setup();
    const big = Array.from({ length: 1001 }, () => '4f0c1c1e-3c5f-4f6e-9a39-0f7a3f6b9a11');
    for (const body of [{}, { ids: 'x' }, { ids: ['not-a-uuid'] }, { ids: [1] }, { ids: [], extra: 1 }, { ids: big }]) {
      for (const date of [X, '2026-01-01', 'not-a-date']) {
        const res = await a.post(`/api/v1/me/diaries/${date}/reactions/read`, body);
        expect(res.status, JSON.stringify(body).slice(0, 40)).toBe(422);
        expect(await res.json()).toMatchObject({ errors: [{ field: 'ids', code: 'invalid' }] });
      }
    }
    expect((await a.request('POST', `/api/v1/me/diaries/${X}/reactions/read`)).status).toBe(422);
  });

  it('requires a full session', async () => {
    await setup();
    expect((await ctx.client().post(`/api/v1/me/diaries/${X}/reactions/read`, { ids: [] })).status).toBe(401);
  });
});

describe('what the read state does not change (US6-6、FR-014c、FR-014d)', () => {
  it('leaves what other viewers receive byte for byte the same, with no unread key', async () => {
    const { a, b, f } = await setup();
    await like(b, X);
    await comment(b, X, 'よみました?');
    const fetchAll = async () => [
      await (await b.get(`${base(X)}/likes`)).text(),
      await (await b.get(`${base(X)}/comments`)).text(),
      await (await f.get(`${base(X)}/likes`)).text(),
      await (await f.get(`${base(X)}/comments`)).text(),
    ];
    const before = await fetchAll();
    expect((await markRead(a, X, await shownIds(a, X))).status).toBe(204);
    const after = await fetchAll();
    expect(after).toEqual(before);
    for (const text of after) expect(text).not.toMatch(/unread|read/i);
  });

  it('changes only the ciphertext of the rows: plaintext columns, row count and ciphertext length stay the same, and no date column appears', async () => {
    const { a, b } = await setup();
    await like(b, X);
    await comment(b, X);
    const snapshot = async () => ({
      likes: (await ctx.deps.db.select().from(diaryLikes)).map(({ contentEnc, keyVersion, ...rest }) => ({ ...rest, authorTag: rest.authorTag.toString('hex'), length: contentEnc.length, keyVersion })),
      comments: (await ctx.deps.db.select().from(diaryComments)).map(({ contentEnc, keyVersion, ...rest }) => ({ ...rest, authorTag: rest.authorTag.toString('hex'), length: contentEnc.length, keyVersion })),
    });
    const ciphertexts = async () => [...(await ctx.deps.db.select().from(diaryLikes)), ...(await ctx.deps.db.select().from(diaryComments))].map((r) => r.contentEnc.toString('hex'));
    const before = await snapshot();
    const beforeCipher = await ciphertexts();
    expect((await markRead(a, X, await shownIds(a, X))).status).toBe(204);
    expect(await snapshot()).toEqual(before);
    const afterCipher = await ciphertexts();
    expect(afterCipher).toHaveLength(beforeCipher.length);
    for (const [i, hex] of afterCipher.entries()) expect(hex).not.toBe(beforeCipher[i]);
  });

  it('does not tell the reactor anything: the like toggle and the comment responses are the same after reading', async () => {
    const { a, b } = await setup();
    await like(b, X);
    const before = await (await like(b, X)).text();
    expect((await markRead(a, X, await shownIds(a, X))).status).toBe(204);
    expect(await (await like(b, X)).text()).toBe(before);
  });
});

describe('GET /me/reactions/unread-count (014)', () => {
  const count = async (c: TestClient, query = '') => {
    const res = await c.get(`/api/v1/me/reactions/unread-count${query}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { count: number };
    expect(Object.keys(body)).toEqual(['count']);
    return body.count;
  };
  /** B が日記 X に「いいね」1件・コメント2件、日記 Y に「いいね」1件(spec US2 の Independent Test) */
  async function fourUnread() {
    const world = await setup();
    await like(world.b, X);
    const first = await comment(world.b, X, 'ひとつめ');
    const second = await comment(world.b, X, 'ふたつめ');
    await like(world.b, Y);
    return { ...world, first, second };
  }

  it('counts each like and each comment as one, not each diary (US2-1)', async () => {
    const { a } = await fourUnread();
    expect(await count(a)).toBe(4);
  });

  it('returns 0 when there is nothing unread (US2-2)', async () => {
    const { a } = await setup();
    expect(await count(a)).toBe(0);
  });

  it('goes down by what has been marked as read and reaches 0 (US2-3、US2-4)', async () => {
    const { a } = await fourUnread();
    expect((await markRead(a, X, await shownIds(a, X))).status).toBe(204);
    expect(await count(a)).toBe(1);
    expect((await markRead(a, Y, await shownIds(a, Y))).status).toBe(204);
    expect(await count(a)).toBe(0);
  });

  it('keeps counting the reactions that were not marked as read (011 M1)', async () => {
    const { a, first } = await fourUnread();
    expect((await markRead(a, X, [first])).status).toBe(204);
    expect(await count(a)).toBe(3);
  });

  it('does not change when the list of unread diaries is opened (US2-5)', async () => {
    const { a } = await fourUnread();
    await unread(a);
    await unread(a, '?limit=1');
    expect(await count(a)).toBe(4);
  });

  it('goes down when a like is withdrawn, a comment is deleted or a diary is deleted (US2-7)', async () => {
    const { a, b, first } = await fourUnread();
    await like(b, X, false);
    expect(await count(a)).toBe(3);
    expect((await b.delete(`${base(X)}/comments/${first}`)).status).toBe(204);
    expect(await count(a)).toBe(2);
    expect((await a.delete(`/api/v1/me/diaries/${X}`)).status).toBe(204);
    expect(await count(a)).toBe(1);
  });

  it('does not count the owner’s own reply (US2-8)', async () => {
    const { a, b } = await setup();
    await comment(b, X);
    await comment(a, X, 'じぶんの へんしん');
    expect(await count(a)).toBe(1);
  });

  it('counts the unread reactions of a writer in a block relation, as the owner still sees them', async () => {
    const { alice, bobby, a, b } = await setup();
    await like(b, X);
    await comment(b, X);
    await block(ctx, alice, bobby);
    expect(await shownIds(a, X)).toHaveLength(2);
    expect(await count(a)).toBe(2);
  });

  it('never includes another user’s diaries, whatever the query says (US2-10、T1)', async () => {
    const { a, b, f } = await fourUnread();
    expect(await count(b)).toBe(0);
    expect(await count(f)).toBe(0);
    expect(await count(b, '?handle=alice')).toBe(0);
    await createDiary(b, X, 'ぼぶの にっき');
    expect(await count(a, '?handle=bobby&userId=x')).toBe(4);
    expect((await b.get('/api/v1/users/alice/reactions/unread-count')).status).toBe(404);
  });

  it('rejects a missing, recovery or device-check session exactly like the unread list (T2)', async () => {
    const { alice } = await fourUnread();
    const clients = [ctx.client(), await loginAs(ctx, alice, 'recovery'), await loginAs(ctx, alice, 'device_check')];
    for (const client of clients) {
      const expected = await client.get('/api/v1/me/reactions/unread');
      const actual = await client.get('/api/v1/me/reactions/unread-count');
      expect(expected.status).not.toBe(200);
      expect(actual.status).toBe(expected.status);
      expect(await actual.json()).toEqual(await expected.json());
    }
  });

  // 憲章 VIII: 読めない行があるときに 0 や少ない件数を返さない(T4)
  it('fails with 500 when the author_tag of a like has been tampered with', async () => {
    const { a, b } = await setup();
    await like(b, X);
    await ctx.deps.db.update(diaryLikes).set({ authorTag: Buffer.alloc(32, 1) });
    expect((await a.get('/api/v1/me/reactions/unread-count')).status).toBe(500);
  });

  it('fails with 500 when the content of a comment has been swapped with another row', async () => {
    const { a, b } = await setup();
    await comment(b, X, 'ひとつめ');
    await comment(b, X, 'ふたつめ');
    const [one, two] = await ctx.deps.db.select().from(diaryComments).orderBy(diaryComments.seq);
    if (!one || !two) throw new Error('コメントがありません');
    await ctx.deps.db.update(diaryComments).set({ contentEnc: two.contentEnc }).where(eq(diaryComments.id, one.id));
    expect((await a.get('/api/v1/me/reactions/unread-count')).status).toBe(500);
  });
});
