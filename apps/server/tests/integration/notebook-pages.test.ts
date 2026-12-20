import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { users } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { createTextDiaries, januaryDates } from '../helpers/notebook.ts';
import { block, createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

type Item = { date: string; body: string; liked: boolean; canLike: boolean; likeCount: number; commentCount: number; tags: string[]; favorite: boolean; style: string };
type Slice = { items: Item[]; hasOlder: boolean; hasNewer: boolean; latestDate: string | null; coverDecorations: unknown[]; backCoverDecorations: unknown[] };

async function notebook(client: TestClient, handle: string, query = ''): Promise<Slice> {
  const res = await client.get(`/api/v1/users/${handle}/notebook${query}`);
  expect(res.status, `${handle}${query}`).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return (await res.json()) as Slice;
}

const dates = (slice: Slice) => slice.items.map((i) => i.date);

async function seed(diaryDates: string[]) {
  const viewer = await createUser(ctx, { handle: 'viewer' });
  const b = await createUser(ctx, { handle: 'b_san', visibility: 'public' });
  await follow(ctx, viewer, b);
  await createTextDiaries(await loginAs(ctx, b), diaryDates);
  return { viewer, b, v: await loginAs(ctx, viewer), bc: await loginAs(ctx, b) };
}

describe('GET /users/:handle/notebook (no pointer)', () => {
  it('returns the newest diaries oldest first (US1-2, FR-005, FR-006)', async () => {
    const { v } = await seed(['2026-01-03', '2026-01-01', '2026-01-02']);
    const slice = await notebook(v, 'b_san');
    expect(dates(slice)).toEqual(['2026-01-01', '2026-01-02', '2026-01-03']);
    expect(slice).toMatchObject({ hasOlder: false, hasNewer: false });
  });

  it('returns the newest 10 by default, with hasOlder (FR-013)', async () => {
    const { v } = await seed(januaryDates(15));
    const slice = await notebook(v, 'b_san');
    expect(dates(slice)).toEqual(januaryDates(15).slice(5));
    expect(slice).toMatchObject({ hasOlder: true, hasNewer: false });
    expect(dates(await notebook(v, 'b_san', '?limit=3'))).toEqual(['2026-01-13', '2026-01-14', '2026-01-15']);
  });

  it('returns the same ListedDiary items as /users/:handle/diaries (FR-012)', async () => {
    const { v, bc } = await seed([]);
    await createDiary(bc, '2026-01-01', 'え', ['ねこ']);
    await createDiary(bc, '2026-01-02', 'えにっき');
    await bc.put('/api/v1/me/diaries/2026-01-02/favorite');
    expect((await v.put('/api/v1/users/b_san/diaries/2026-01-02/like', { liked: true })).status).toBe(200);
    const listed = ((await (await v.get('/api/v1/users/b_san/diaries')).json()) as { items: Item[] }).items;
    const slice = await notebook(v, 'b_san');
    expect(slice.items).toEqual([...listed].reverse());
    expect(slice.items[0]).toMatchObject({ canLike: true, liked: false, tags: ['ねこ'] });
    expect(slice.items[1]).toMatchObject({ liked: true, likeCount: 1 });
  });

  it('shows my own notebook without likes (canLike false)', async () => {
    const { v } = await seed([]);
    await createTextDiaries(v, ['2026-01-01']);
    const slice = await notebook(v, 'viewer');
    expect(slice.items[0]).toMatchObject({ canLike: false, liked: false });
  });

  it('returns an empty slice for a viewable user with no diaries', async () => {
    const { v } = await seed([]);
    // 027 contracts/api.md による仕様変更: 応答に latestDate が加わる(0件なら null。FR-026)
    // 035 FR-015 による仕様変更: 応答に coverDecorations が加わる(飾りなしは [])
    // 038 FR-007 による仕様変更: 応答に backCoverDecorations が加わる(飾りなしは [])
    expect(await notebook(v, 'b_san')).toEqual({ items: [], hasOlder: false, hasNewer: false, latestDate: null, coverDecorations: [], backCoverDecorations: [] });
  });

  it('returns byte-identical 404s for every unviewable case and 401 when anonymous (US1-9, FR-003)', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer' });
    const make = async (handle: string, visibility: 'public' | 'private') => {
      const u = await createUser(ctx, { handle, visibility });
      await createTextDiaries(await loginAs(ctx, u), ['2026-01-01']);
      return u;
    };
    const pending = await make('pend_san', 'public');
    await follow(ctx, viewer, pending, 'pending');
    await make('nofollow', 'public');
    const priv = await make('priv_san', 'private');
    await follow(ctx, viewer, priv);
    const blockedByMe = await make('bbm_san', 'public');
    await follow(ctx, viewer, blockedByMe);
    await block(ctx, viewer, blockedByMe);
    const blocksMe = await make('bm_san', 'public');
    await follow(ctx, viewer, blocksMe);
    await block(ctx, blocksMe, viewer);
    const v = await loginAs(ctx, viewer);

    const bodies = new Set<string>();
    for (const handle of ['pend_san', 'nofollow', 'priv_san', 'bbm_san', 'bm_san', 'nobody', 'B!d', 'x'.repeat(200)]) {
      const res = await v.get(`/api/v1/users/${handle}/notebook`);
      expect(res.status, handle).toBe(404);
      bodies.add(`${res.headers.get('content-type') ?? ''}|${await res.text()}`);
    }
    expect(bodies.size).toBe(1);
    expect((await ctx.client().get('/api/v1/users/pend_san/notebook')).status).toBe(401);
  });
});


describe('GET /users/:handle/notebook before / after (US2)', () => {
  it('reads older and newer pages, oldest first, with both ends flagged (contracts/api.md)', async () => {
    const { v } = await seed(januaryDates(30));
    const older = await notebook(v, 'b_san', '?before=2026-01-20&limit=5');
    expect(dates(older)).toEqual(['2026-01-15', '2026-01-16', '2026-01-17', '2026-01-18', '2026-01-19']);
    expect(older).toMatchObject({ hasOlder: true, hasNewer: true });
    const newer = await notebook(v, 'b_san', '?after=2026-01-20&limit=5');
    expect(dates(newer)).toEqual(['2026-01-21', '2026-01-22', '2026-01-23', '2026-01-24', '2026-01-25']);
    expect(newer).toMatchObject({ hasOlder: true, hasNewer: true });
  });

  it('works when the boundary day has no diary, and at the ends', async () => {
    const { v } = await seed(['2026-01-01', '2026-01-05', '2026-01-09']);
    expect(dates(await notebook(v, 'b_san', '?before=2026-01-07'))).toEqual(['2026-01-01', '2026-01-05']);
    // 027 contracts/api.md による仕様変更: 応答に latestDate が加わる(読んだ範囲が空でも、閲覧できる最新の日付を返す)
    // 035 FR-015 による仕様変更: 応答に coverDecorations が加わる(飾りなしは [])
    // 038 FR-007 による仕様変更: 応答に backCoverDecorations が加わる(飾りなしは [])
    expect(await notebook(v, 'b_san', '?before=2026-01-01')).toEqual({ items: [], hasOlder: false, hasNewer: false, latestDate: '2026-01-09', coverDecorations: [], backCoverDecorations: [] });
    expect(await notebook(v, 'b_san', '?after=2026-01-09')).toEqual({ items: [], hasOlder: false, hasNewer: false, latestDate: '2026-01-09', coverDecorations: [], backCoverDecorations: [] });
    // 日記のない日をはさんでも、隣の日記が返る
    const next = await notebook(v, 'b_san', '?after=2026-01-01&limit=1');
    expect(dates(next)).toEqual(['2026-01-05']);
    expect(next).toMatchObject({ hasOlder: true, hasNewer: true });
    const last = await notebook(v, 'b_san', '?after=2026-01-05&limit=5');
    expect(dates(last)).toEqual(['2026-01-09']);
    expect(last).toMatchObject({ hasOlder: true, hasNewer: false });
  });

  it('rejects invalid values, both pointers and repeated keys with 422', async () => {
    const { v } = await seed(januaryDates(3));
    for (const query of [
      '?before=abc',
      '?after=2026-02-30',
      '?before=2026-01-02&limit=51',
      '?after=2026-01-02&limit=0',
      '?before=2026-01-02&after=2026-01-02',
      '?before=2026-01-02&before=2026-01-03',
      '?after=2026-01-02&after=2026-01-03',
      '?limit=5&limit=6',
    ]) {
      expect((await v.get(`/api/v1/users/b_san/notebook${query}`)).status, query).toBe(422);
    }
  });

  it('validates the query before the owner (422 first), like /users/:handle/diaries', async () => {
    const { v } = await seed(januaryDates(3));
    expect((await v.get('/api/v1/users/nobody/notebook?limit=51')).status).toBe(422);
    expect((await v.get('/api/v1/users/nobody/notebook?before=abc')).status).toBe(422);
    expect((await v.get('/api/v1/users/nobody/notebook?limit=5')).status).toBe(404);
  });

  it('returns the same 404 right after access is revoked (T9, 001 FR-036)', async () => {
    const revokers: [string, (s: Awaited<ReturnType<typeof seed>>) => Promise<unknown>][] = [
      ['private', (s) => s.bc.patch('/api/v1/me', { visibility: 'private' })],
      ['unfollowed', (s) => s.bc.delete('/api/v1/me/followers/viewer')],
      ['blocked', (s) => s.bc.put('/api/v1/me/blocks/viewer')],
      ['deleted', (s) => ctx.deps.db.delete(users).where(eq(users.id, s.b.id))],
    ];
    for (const [name, revoke] of revokers) {
      await resetDb();
      const s = await seed(januaryDates(3));
      const missing = await s.v.get('/api/v1/users/nobody/notebook');
      const ref = { text: await missing.text(), type: missing.headers.get('content-type') };
      expect((await s.v.get('/api/v1/users/b_san/notebook?before=2026-01-03')).status, name).toBe(200);
      await revoke(s);
      for (const query of ['?before=2026-01-03', '?after=2026-01-01', '']) {
        const res = await s.v.get(`/api/v1/users/b_san/notebook${query}`);
        expect(res.status, `${name}${query}`).toBe(404);
        expect(await res.text(), name).toBe(ref.text);
        expect(res.headers.get('content-type')).toBe(ref.type);
      }
    }
  });
});

describe('GET /users/:handle/notebook date (US4)', () => {
  it('returns the neighbours around the date, oldest first (FR-016)', async () => {
    const { v } = await seed(januaryDates(30));
    const slice = await notebook(v, 'b_san', '?date=2026-01-15&limit=3');
    expect(dates(slice)).toEqual(['2026-01-12', '2026-01-13', '2026-01-14', '2026-01-15', '2026-01-16', '2026-01-17', '2026-01-18']);
    expect(slice).toMatchObject({ hasOlder: true, hasNewer: true });
    const first = await notebook(v, 'b_san', '?date=2026-01-01');
    expect(first).toMatchObject({ hasOlder: false, hasNewer: true });
    expect(dates(first)[0]).toBe('2026-01-01');
    const last = await notebook(v, 'b_san', '?date=2026-01-30');
    expect(last).toMatchObject({ hasOlder: true, hasNewer: false });
  });

  it('returns 404 identical to the unviewable cases for a missing or malformed date (US4-3, FR-017)', async () => {
    const { v } = await seed(['2026-01-01', '2026-01-03']);
    const reference = await v.get('/api/v1/users/nobody/notebook');
    const expected = { text: await reference.text(), type: reference.headers.get('content-type') };
    for (const date of ['2026-01-02', '2026-02-30', 'abc', '2026-1-1', '..%2Fx', 'a'.repeat(201), '']) {
      const res = await v.get(`/api/v1/users/b_san/notebook?date=${date}`);
      expect(res.status, date).toBe(404);
      expect(await res.text(), date).toBe(expected.text);
      expect(res.headers.get('content-type')).toBe(expected.type);
    }
    expect((await v.get('/api/v1/users/b_san/notebook?date=2026-01-01&before=2026-01-03')).status).toBe(422);
    expect((await v.get('/api/v1/users/b_san/notebook?date=2026-01-01&date=2026-01-03')).status).toBe(422);
  });

  it('returns the same 404 for a date right after the owner turns private (US4-2)', async () => {
    const { v, bc } = await seed(januaryDates(3));
    expect((await v.get('/api/v1/users/b_san/notebook?date=2026-01-02')).status).toBe(200);
    await bc.patch('/api/v1/me', { visibility: 'private' });
    const res = await v.get('/api/v1/users/b_san/notebook?date=2026-01-02');
    const reference = await v.get('/api/v1/users/nobody/notebook');
    expect(res.status).toBe(404);
    expect(await res.text()).toBe(await reference.text());
  });
});

// 025 US2-6: 公開設定が private の本人も、自分のノートを全件読める(FR-006)
describe('GET /users/:handle/notebook as the owner (025 US2)', () => {
  it('lets a private owner read every diary of their own notebook, in every reading mode', async () => {
    const owner = await createUser(ctx, { handle: 'owner_san', visibility: 'private' });
    const o = await loginAs(ctx, owner);
    await createTextDiaries(o, ['2026-01-01', '2026-01-02', '2026-01-03']);
    const latest = await notebook(o, 'owner_san');
    expect(dates(latest)).toEqual(['2026-01-01', '2026-01-02', '2026-01-03']);
    expect(latest).toMatchObject({ hasOlder: false, hasNewer: false });
    // 1件ずつ、古い側へたどって全件読める
    const older = await notebook(o, 'owner_san', '?before=2026-01-03&limit=1');
    expect(dates(older)).toEqual(['2026-01-02']);
    expect(older).toMatchObject({ hasOlder: true, hasNewer: true });
    expect(dates(await notebook(o, 'owner_san', '?before=2026-01-02&limit=1'))).toEqual(['2026-01-01']);
    // 新しい側へたどる
    expect(dates(await notebook(o, 'owner_san', '?after=2026-01-01&limit=1'))).toEqual(['2026-01-02']);
    expect(dates(await notebook(o, 'owner_san', '?after=2026-01-02&limit=1'))).toEqual(['2026-01-03']);
    // 日付を指定して読む
    expect(dates(await notebook(o, 'owner_san', '?date=2026-01-02&limit=1'))).toContain('2026-01-02');
  });
});

// 025 US3: 自分のノートには本人以外の日記が混ざらない(FR-006、FR-007、SC-005)
describe('GET /users/:handle/notebook never mixes in other people (025 US3)', () => {
  it('returns only the owner diaries even when a followed public user wrote on the same dates', async () => {
    const a = await createUser(ctx, { handle: 'a_san', visibility: 'private' });
    const b = await createUser(ctx, { handle: 'b_san', visibility: 'public' });
    await follow(ctx, a, b);
    const ac = await loginAs(ctx, a);
    const bc = await loginAs(ctx, b);
    await createTextDiaries(ac, ['2026-01-01', '2026-01-02', '2026-01-03'], 'Aの');
    await createTextDiaries(bc, ['2026-01-02', '2026-01-04'], 'Bの');
    const reads = ['', '?date=2026-01-02', '?before=2026-01-04', '?after=2026-01-01'];
    for (const query of reads) {
      const res = await ac.get(`/api/v1/users/a_san/notebook${query}`);
      expect(res.status, query).toBe(200);
      const text = await res.text();
      const slice = JSON.parse(text) as Slice & { items: (Item & { author: { handle: string } })[] };
      expect(slice.items.length, query).toBeGreaterThan(0);
      for (const item of slice.items) expect(item.author.handle, query).toBe('a_san');
      // B の日記の日付(1月4日)・本文は、応答のどこにも現れない
      expect(text, query).not.toContain('2026-01-04');
      expect(text, query).not.toContain('Bの');
    }
  });
});

// 027: 表紙へめくるための start=oldest と、表紙のラベル用の latestDate
describe('GET /users/:handle/notebook start=oldest and latestDate (027)', () => {
  it('start=oldest returns the oldest diaries oldest first, with hasOlder false (FR-019)', async () => {
    const { v } = await seed(januaryDates(5));
    const slice = await notebook(v, 'b_san', '?start=oldest&limit=2');
    expect(dates(slice)).toEqual(['2026-01-01', '2026-01-02']);
    expect(slice).toMatchObject({ hasOlder: false, hasNewer: true, latestDate: '2026-01-05' });
  });

  it('start=oldest has hasNewer false when the diaries fit in the limit', async () => {
    const { v } = await seed(januaryDates(3));
    expect(await notebook(v, 'b_san', '?start=oldest&limit=3')).toMatchObject({ hasOlder: false, hasNewer: false });
    expect(await notebook(v, 'b_san', '?start=oldest')).toMatchObject({ hasOlder: false, hasNewer: false });
  });

  it('start=oldest on a notebook with no diaries is empty with latestDate null', async () => {
    const { v } = await seed([]);
    expect(await notebook(v, 'b_san', '?start=oldest')).toEqual({ items: [], hasOlder: false, hasNewer: false, latestDate: null, coverDecorations: [], backCoverDecorations: [] });
  });

  it('attaches latestDate to every reading mode, even when items is empty (FR-003)', async () => {
    const { v } = await seed(['2026-01-01', '2026-01-02', '2026-01-03']);
    for (const query of ['', '?before=2026-01-03', '?after=2026-01-01', '?date=2026-01-02', '?start=oldest&limit=1']) {
      expect((await notebook(v, 'b_san', query)).latestDate, query).toBe('2026-01-03');
    }
    // 古い側に何もなくても latestDate は値を持つ
    const empty = await notebook(v, 'b_san', '?before=2026-01-01');
    expect(empty.items).toEqual([]);
    expect(empty.latestDate).toBe('2026-01-03');
  });

  it("latestDate is the owner's newest diary for the owner, and never another user's date (FR-026)", async () => {
    const a = await createUser(ctx, { handle: 'a_san', visibility: 'private' });
    const b = await createUser(ctx, { handle: 'b_san', visibility: 'public' });
    await follow(ctx, a, b);
    const ac = await loginAs(ctx, a);
    await createTextDiaries(ac, ['2026-01-01', '2026-01-02']);
    await createTextDiaries(await loginAs(ctx, b), ['2026-01-09']);
    for (const query of ['', '?start=oldest', '?before=2026-01-01']) {
      const res = await ac.get(`/api/v1/users/a_san/notebook${query}`);
      const text = await res.text();
      expect((JSON.parse(text) as Slice).latestDate, query).toBe('2026-01-02');
      expect(text, query).not.toContain('2026-01-09');
    }
  });

  it('rejects start=newest, an empty start and a non-oldest start with 422 on field start (contracts/api.md)', async () => {
    const { v } = await seed(januaryDates(3));
    for (const query of ['?start=newest', '?start=', '?start=OLDEST', '?start=oldest%20']) {
      const res = await v.get(`/api/v1/users/b_san/notebook${query}`);
      expect(res.status, query).toBe(422);
      expect(JSON.stringify(await res.json()), query).toContain('"start"');
    }
  });

  it('rejects start combined with date / before / after and repeated start with 422 on field query', async () => {
    const { v } = await seed(januaryDates(3));
    for (const query of [
      '?start=oldest&date=2026-01-02',
      '?start=oldest&before=2026-01-03',
      '?start=oldest&after=2026-01-01',
      '?start=oldest&start=oldest',
    ]) {
      const res = await v.get(`/api/v1/users/b_san/notebook${query}`);
      expect(res.status, query).toBe(422);
      expect(JSON.stringify(await res.json()), query).toContain('"query"');
    }
  });

  it('keeps the same 404 for unviewable owners even with start=oldest (FR-026)', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer' });
    const stranger = await createUser(ctx, { handle: 'nofollow', visibility: 'public' });
    await createTextDiaries(await loginAs(ctx, stranger), ['2026-01-01']);
    const pending = await createUser(ctx, { handle: 'pend_san', visibility: 'public' });
    await follow(ctx, viewer, pending, 'pending');
    const blocked = await createUser(ctx, { handle: 'bbm_san', visibility: 'public' });
    await follow(ctx, viewer, blocked);
    await block(ctx, viewer, blocked);
    const v = await loginAs(ctx, viewer);
    const reference = await v.get('/api/v1/users/nobody/notebook?start=oldest');
    expect(reference.status).toBe(404);
    const expected = await reference.text();
    for (const handle of ['nofollow', 'pend_san', 'bbm_san']) {
      const res = await v.get(`/api/v1/users/${handle}/notebook?start=oldest`);
      expect(res.status, handle).toBe(404);
      expect(await res.text(), handle).toBe(expected);
    }
  });
});

// 035 FR-015、contracts/api.md: ノートの応答に表紙の飾りを加える
describe('GET /users/:handle/notebook coverDecorations (035)', () => {
  const decorations = [
    { kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 },
    { kind: 'emoji', text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
  ];

  it('returns the saved decorations, in order, for every reading mode of the own notebook', async () => {
    const owner = await createUser(ctx, { handle: 'owner1' });
    const oc = await loginAs(ctx, owner);
    await createTextDiaries(oc, januaryDates(5));
    expect((await oc.put('/api/v1/me/cover', { decorations })).status).toBe(200);
    for (const query of ['', '?date=2026-01-03', '?before=2026-01-04', '?after=2026-01-02', '?start=oldest']) {
      expect((await notebook(oc, 'owner1', query)).coverDecorations, query).toEqual(decorations);
    }
  });

  it('is [] when there are none, and is returned even when the owner has no diary', async () => {
    const owner = await createUser(ctx, { handle: 'owner1' });
    const oc = await loginAs(ctx, owner);
    expect(await notebook(oc, 'owner1')).toEqual({ items: [], hasOlder: false, hasNewer: false, latestDate: null, coverDecorations: [], backCoverDecorations: [] });
    await oc.put('/api/v1/me/cover', { decorations });
    expect(await notebook(oc, 'owner1')).toEqual({ items: [], hasOlder: false, hasNewer: false, latestDate: null, coverDecorations: decorations, backCoverDecorations: [] });
  });
});

// 038 FR-007、contracts/api.md: ノートの応答に裏表紙の飾りを加える
describe('GET /users/:handle/notebook backCoverDecorations (038)', () => {
  const front = [{ kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 }];
  const back = [
    { kind: 'text', text: 'おしまい', x: 0.5, y: 0.8, size: 0.12 },
    { kind: 'emoji', text: '🌙', x: 0.7, y: 0.1, size: 0.2 },
  ];

  it('returns the saved back decorations, in order, for every reading mode, and never mixes them with the front', async () => {
    const owner = await createUser(ctx, { handle: 'owner1' });
    const oc = await loginAs(ctx, owner);
    await createTextDiaries(oc, januaryDates(5));
    expect((await oc.put('/api/v1/me/cover', { decorations: front })).status).toBe(200);
    expect((await oc.put('/api/v1/me/back-cover', { decorations: back })).status).toBe(200);
    for (const query of ['', '?date=2026-01-03', '?before=2026-01-04', '?after=2026-01-02', '?start=oldest']) {
      const slice = await notebook(oc, 'owner1', query);
      expect(slice.backCoverDecorations, query).toEqual(back);
      expect(slice.coverDecorations, query).toEqual(front);
    }
  });

  it('is [] when only the front is decorated, and is returned even when the owner has no diary (0 diaries)', async () => {
    const owner = await createUser(ctx, { handle: 'owner1' });
    const oc = await loginAs(ctx, owner);
    await oc.put('/api/v1/me/cover', { decorations: front });
    expect(await notebook(oc, 'owner1')).toEqual({ items: [], hasOlder: false, hasNewer: false, latestDate: null, coverDecorations: front, backCoverDecorations: [] });
    await oc.put('/api/v1/me/back-cover', { decorations: back });
    expect(await notebook(oc, 'owner1')).toEqual({ items: [], hasOlder: false, hasNewer: false, latestDate: null, coverDecorations: front, backCoverDecorations: back });
  });
});
