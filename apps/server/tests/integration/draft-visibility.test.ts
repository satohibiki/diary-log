// 057: 下書きは本人以外のどの経路にも現れない(SC-001)。各経路で、本人以外の応答が
// 「その日付に日記がない場合」と同じであることを比べる(research.md §3 の表、contracts/api.md)
import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary } from '../../src/diaries/repository.ts';
import { aad } from '../../src/platform/crypto.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { makeImage } from '../helpers/images.ts';
import { block, createUser, follow, loginAs, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-06-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

const SECRET = 'ひみつのかきかけ';
const DRAFT_DATES = ['2026-12-28', '2026-12-31'];
const textEntry = (body: string) => ({ content: { style: 'text' as const, body, weather: 'sunny' as const }, image: null });

/** A(公開)の公開済み 12-27・12-29・12-30 と、下書き 12-28・12-31。B は A を承認済みでフォローする */
async function world() {
  const a = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const b = await createUser(ctx, { handle: 'bobby' });
  await follow(ctx, b, a);
  for (const date of ['2026-12-27', '2026-12-29', '2026-12-30']) {
    await insertDiary(ctx.deps, a.id, date, textEntry(`こうかい${date}`), false, []);
  }
  const putDrafts = async () => {
    for (const date of DRAFT_DATES) await insertDiary(ctx.deps, a.id, date, textEntry(`${SECRET}${date}`), false, ['ひみつ'], true);
  };
  await putDrafts();
  const removeDrafts = async () => {
    await ctx.deps.db.delete(diaries).where(and(eq(diaries.userId, a.id), inArray(diaries.diaryDate, DRAFT_DATES)));
  };
  return { a, b, ca: await loginAs(ctx, a), cb: await loginAs(ctx, b), putDrafts, removeDrafts };
}

type Call = (client: TestClient) => Promise<Response>;
const snapshot = async (call: Call, client: TestClient) => {
  const res = await call(client);
  const text = await res.text();
  return { status: res.status, type: res.headers.get('content-type'), text };
};

const UUID = randomUUID();
const GET = (path: string): Call => (c) => c.get(`/api/v1${path}`);

/** 本人以外の経路(GET)。下書きの有無で応答が変わらない */
const READ_ROUTES: [string, Call][] = [
  ['view the draft', GET('/users/alice/diaries/2026-12-31')],
  ['view the other draft', GET('/users/alice/diaries/2026-12-28')],
  ['image of the draft', GET('/users/alice/diaries/2026-12-31/image')],
  ['likes of the draft', GET('/users/alice/diaries/2026-12-31/likes')],
  ['comments of the draft', GET('/users/alice/diaries/2026-12-31/comments')],
  ['avatar of a reaction on the draft', GET(`/users/alice/diaries/2026-12-31/reactions/${UUID}/avatar`)],
  ['feed (limit crossing the drafts)', GET('/feed?limit=1')],
  ['feed (limit 2)', GET('/feed?limit=2')],
  ['feed (limit 3)', GET('/feed?limit=3')],
  ['feed (default)', GET('/feed')],
  ['feed on the draft date', GET('/feed?date=2026-12-31')],
  ['feed on the middle draft date', GET('/feed?date=2026-12-28')],
  ['user diaries (limit 1)', GET('/users/alice/diaries?limit=1')],
  ['user diaries (limit 2)', GET('/users/alice/diaries?limit=2')],
  ['user diaries', GET('/users/alice/diaries')],
  ['notebook covers', GET('/feed/notebooks')],
  ['notebook', GET('/users/alice/notebook')],
  ['notebook (limit 2)', GET('/users/alice/notebook?limit=2')],
  ['notebook on the draft date', GET('/users/alice/notebook?date=2026-12-31')],
  ['notebook before the draft date', GET('/users/alice/notebook?before=2026-12-31')],
  ['notebook after a published date', GET('/users/alice/notebook?after=2026-12-29&limit=1')],
  ['notebook from the oldest', GET('/users/alice/notebook?start=oldest&limit=2')],
  ['calendar marks', GET('/me/diaries?month=2026-12')],
  ['search by a draft word', (c) => c.post('/api/v1/search', { keywords: [SECRET] })],
  ['search by a draft tag', (c) => c.post('/api/v1/search', { tags: ['ひみつ'] })],
  ['search without terms in the draft', (c) => c.post('/api/v1/search', { keywords: ['こうかい'], limit: 2 })],
];

/** 本人以外の書き込みの経路 */
const WRITE_ROUTES: [string, Call][] = [
  ['like the draft', (c) => c.put('/api/v1/users/alice/diaries/2026-12-31/like', { liked: true })],
  ['comment on the draft', (c) => c.post('/api/v1/users/alice/diaries/2026-12-31/comments', { body: 'こんにちは' })],
  ['delete a comment of the draft', (c) => c.delete(`/api/v1/users/alice/diaries/2026-12-31/comments/${UUID}`)],
  // 監査 L1: 本人専用の既読の経路は、他人の日記の日付(下書きの日付)でも、日記がない日付と同じ 404
  ['mark reactions read on the draft date', (c) => c.post('/api/v1/me/diaries/2026-12-31/reactions/read', { ids: [UUID] })],
];

describe('drafts never appear to anyone but the owner (SC-001)', () => {
  it.each([...READ_ROUTES, ...WRITE_ROUTES])('%s: the same response as when the diary does not exist', async (_name, call) => {
    const { cb, putDrafts, removeDrafts } = await world();
    const withDraft = await snapshot(call, cb);
    await removeDrafts();
    const withoutDraft = await snapshot(call, cb);
    await putDrafts();
    expect(withDraft).toEqual(withoutDraft);
    expect(withDraft.text).not.toContain(SECRET);
    expect(withDraft.text).not.toContain('2026-12-31"');
  });

  it('never exposes the draft date in any response to the follower, unlike the published dates', async () => {
    const { cb } = await world();
    for (const [, call] of READ_ROUTES) {
      const { text } = await snapshot(call, cb);
      expect(text).not.toContain(SECRET);
    }
    const feed = (await (await cb.get('/api/v1/feed?limit=10')).json()) as { items: { date: string; draft: boolean }[] };
    expect(feed.items.map((i) => i.date)).toEqual(['2026-12-30', '2026-12-29', '2026-12-27']);
    expect(feed.items.every((i) => !i.draft)).toBe(true);
  });

  it('puts the latest published date, not the draft date, on the cover and the notebook (latestDate)', async () => {
    const { cb } = await world();
    const covers = (await (await cb.get('/api/v1/feed/notebooks')).json()) as { items: { author: { handle: string }; latestDate: string }[] };
    expect(covers.items.map((i) => [i.author.handle, i.latestDate])).toEqual([['alice', '2026-12-30']]);
    const notebook = (await (await cb.get('/api/v1/users/alice/notebook')).json()) as { latestDate: string; hasNewer: boolean };
    expect(notebook.latestDate).toBe('2026-12-30');
    expect(notebook.hasNewer).toBe(false);
  });

  it('shows no cover for an owner whose only diaries are drafts', async () => {
    const a = await createUser(ctx, { handle: 'alice', visibility: 'public' });
    const b = await createUser(ctx, { handle: 'bobby' });
    await follow(ctx, b, a);
    await insertDiary(ctx.deps, a.id, '2026-12-31', textEntry(SECRET), false, [], true);
    const cb = await loginAs(ctx, b);
    expect(await (await cb.get('/api/v1/feed/notebooks')).json()).toEqual({ items: [], nextCursor: null });
    expect(await (await cb.get('/api/v1/feed')).json()).toEqual({ items: [], nextCursor: null });
    const notebook = (await (await cb.get('/api/v1/users/alice/notebook')).json()) as { items: unknown[]; latestDate: string | null };
    expect(notebook.items).toEqual([]);
    expect(notebook.latestDate).toBeNull();
  });

  it('keeps denying access in the same way for private, pending and blocked relations', async () => {
    const a = await createUser(ctx, { handle: 'alice', visibility: 'public' });
    const pending = await createUser(ctx, { handle: 'pending' });
    const blocked = await createUser(ctx, { handle: 'blockd' });
    await follow(ctx, pending, a, 'pending');
    await follow(ctx, blocked, a);
    await block(ctx, a, blocked);
    await insertDiary(ctx.deps, a.id, '2026-12-31', textEntry(SECRET), false, [], true);
    for (const viewer of [pending, blocked]) {
      const client = await loginAs(ctx, viewer);
      for (const path of ['/users/alice/diaries/2026-12-31', '/users/alice/diaries', '/users/alice/notebook', '/feed']) {
        const text = await (await client.get(`/api/v1${path}`)).text();
        expect(text).not.toContain(SECRET);
      }
    }
  });
});

describe('the owner sees their drafts (FR-019)', () => {
  it('marks drafts with draft: true in their own diary, user page, notebook and calendar', async () => {
    const { ca } = await world();
    const view = (await (await ca.get('/api/v1/users/alice/diaries/2026-12-31')).json()) as { draft: boolean; body: string };
    expect(view).toMatchObject({ draft: true, body: `${SECRET}2026-12-31` });
    const page = (await (await ca.get('/api/v1/users/alice/diaries?limit=10')).json()) as { items: { date: string; draft: boolean }[] };
    expect(page.items.map((i) => [i.date, i.draft])).toEqual([
      ['2026-12-31', true],
      ['2026-12-30', false],
      ['2026-12-29', false],
      ['2026-12-28', true],
      ['2026-12-27', false],
    ]);
    const notebook = (await (await ca.get('/api/v1/users/alice/notebook?limit=10')).json()) as { items: { date: string; draft: boolean }[]; latestDate: string };
    expect(notebook.items.map((i) => i.date)).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
    expect(notebook.latestDate).toBe('2026-12-31');
    const calendar = (await (await ca.get('/api/v1/me/diaries?month=2026-12')).json()) as { dates: string[]; followingDates: string[] };
    expect(calendar.dates).toContain('2026-12-31');
    expect(calendar.followingDates).toEqual([]);
  });

  it('finds the owner’s own drafts by search with draft: true', async () => {
    const { ca } = await world();
    const res = (await (await ca.post('/api/v1/search', { keywords: [SECRET] })).json()) as { items: { date: string; draft: boolean }[] };
    expect(res.items.map((i) => [i.date, i.draft])).toEqual([
      ['2026-12-31', true],
      ['2026-12-28', true],
    ]);
  });

  it('refuses likes and comments on the owner’s own draft with 404 (FR-005)', async () => {
    const { ca } = await world();
    expect((await ca.put('/api/v1/users/alice/diaries/2026-12-31/like', { liked: true })).status).toBe(404);
    expect((await ca.post('/api/v1/users/alice/diaries/2026-12-31/comments', { body: 'じぶん' })).status).toBe(404);
  });
});

// 監査 M2 / SC-004: 057 より前の形式の行は、導入前と同じ経路(閲覧・フィード・ノート・カレンダーの印・検索)で見える
describe('rows saved before 057 stay visible to approved followers on every route (SC-004)', () => {
  async function insertRaw(owner: TestUser, date: string, json: unknown, image: Buffer | null) {
    const id = randomUUID();
    const content = ctx.deps.cipher.encrypt(Buffer.from(JSON.stringify(json)), aad('diary.content', id));
    const imageEnc = image ? ctx.deps.cipher.encrypt(image, aad('diary.image', id)).ciphertext : null;
    await ctx.deps.db.insert(diaries).values({ id, userId: owner.id, diaryDate: date, contentEnc: content.ciphertext, imageEnc, keyVersion: content.keyVersion });
  }

  it.each([
    ['before 008', { body: 'むかしのひみつ', weather: 'sunny' }, true],
    ['010-021', { style: 'text', body: 'むかしのひみつ', weather: 'sunny', favorite: 0 }, false],
    ['022-056', { style: 'text', body: 'むかしのひみつ', weather: 'sunny', favorite: 1, tags: ['ふるい'] }, false],
  ])('shows a row in the %s format to the follower', async (_name, json, withImage) => {
    const a = await createUser(ctx, { handle: 'alice', visibility: 'public' });
    const b = await createUser(ctx, { handle: 'bobby' });
    await follow(ctx, b, a);
    await insertRaw(a, '2026-12-30', json, withImage ? await makeImage('webp') : null);
    const cb = await loginAs(ctx, b);

    const view = await cb.get('/api/v1/users/alice/diaries/2026-12-30');
    expect(view.status).toBe(200);
    expect(await view.json()).toMatchObject({ date: '2026-12-30', body: 'むかしのひみつ', draft: false });
    const feed = (await (await cb.get('/api/v1/feed')).json()) as { items: { date: string }[] };
    expect(feed.items.map((i) => i.date)).toEqual(['2026-12-30']);
    expect(((await (await cb.get('/api/v1/feed?date=2026-12-30')).json()) as { items: unknown[] }).items).toHaveLength(1);
    const covers = (await (await cb.get('/api/v1/feed/notebooks')).json()) as { items: { latestDate: string }[] };
    expect(covers.items.map((i) => i.latestDate)).toEqual(['2026-12-30']);
    const notebook = (await (await cb.get('/api/v1/users/alice/notebook')).json()) as { items: { date: string }[]; latestDate: string };
    expect(notebook.items.map((i) => i.date)).toEqual(['2026-12-30']);
    expect(notebook.latestDate).toBe('2026-12-30');
    const calendar = (await (await cb.get('/api/v1/me/diaries?month=2026-12')).json()) as { followingDates: string[] };
    expect(calendar.followingDates).toEqual(['2026-12-30']);
    const search = (await (await cb.post('/api/v1/search', { keywords: ['むかしのひみつ'] })).json()) as { items: { date: string }[] };
    expect(search.items.map((i) => i.date)).toEqual(['2026-12-30']);
  });
});
