import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { users } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createTextDiaries } from '../helpers/notebook.ts';
import { block, createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

type Cover = { author: { handle: string; nickname: string; hasAvatar: boolean }; latestDate: string };
type Covers = { items: Cover[]; nextCursor: string | null };

async function covers(client: TestClient, query = ''): Promise<Covers> {
  const res = await client.get(`/api/v1/feed/notebooks${query}`);
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return (await res.json()) as Covers;
}

/** 閲覧者 viewer が b_san・c_san をフォローしている */
async function seedBasic() {
  const viewer = await createUser(ctx, { handle: 'viewer' });
  const b = await createUser(ctx, { handle: 'b_san', nickname: 'B', visibility: 'public' });
  const c = await createUser(ctx, { handle: 'c_san', nickname: 'C', visibility: 'public' });
  await follow(ctx, viewer, b);
  await follow(ctx, viewer, c);
  await createTextDiaries(await loginAs(ctx, b), ['2026-01-01', '2026-01-03']);
  await createTextDiaries(await loginAs(ctx, c), ['2026-01-05']);
  return { viewer, b, c, v: await loginAs(ctx, viewer) };
}

describe('GET /feed/notebooks', () => {
  it('lists covers by latest date descending with only author and latestDate (US1-1, FR-001a)', async () => {
    const { v } = await seedBasic();
    const page = await covers(v);
    expect(page.items).toEqual([
      { author: { handle: 'c_san', nickname: 'C', hasAvatar: false }, latestDate: '2026-01-05', coverDecorations: [] },
      { author: { handle: 'b_san', nickname: 'B', hasAvatar: false }, latestDate: '2026-01-03', coverDecorations: [] },
    ]);
    // 035 FR-019 による仕様変更: 表紙の一覧に coverDecorations が加わる(飾りを表示するため)。これ以外が増えないことの確認は残す
    for (const item of page.items) expect(Object.keys(item).sort()).toEqual(['author', 'coverDecorations', 'latestDate']);
    expect(page.nextCursor).toBeNull();
  });

  it('uses the maximum diary date, even when an older diary is created later', async () => {
    const { b, v } = await seedBasic();
    await createTextDiaries(await loginAs(ctx, b), ['2025-12-01']);
    expect((await covers(v)).items.map((i) => [i.author.handle, i.latestDate])).toEqual([
      ['c_san', '2026-01-05'],
      ['b_san', '2026-01-03'],
    ]);
  });

  it('orders ties by handle ascending, regardless of creation order (research §2)', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer' });
    const x = await createUser(ctx, { handle: 'x_san', visibility: 'public' });
    const a = await createUser(ctx, { handle: 'a_san', visibility: 'public' });
    await follow(ctx, viewer, x);
    await follow(ctx, viewer, a);
    await createTextDiaries(await loginAs(ctx, x), ['2026-01-02']);
    await createTextDiaries(await loginAs(ctx, a), ['2026-01-02']);
    expect((await covers(await loginAs(ctx, viewer))).items.map((i) => i.author.handle)).toEqual(['a_san', 'x_san']);
  });

  it('excludes pending, unfollowed, private, blocked (both ways), self, empty and deleted users, with an identical response (US1-5, US1-7, FR-002)', async () => {
    const { viewer, v } = await seedBasic();
    const before = await (await v.get('/api/v1/feed/notebooks')).text();

    const d = await createUser(ctx, { handle: 'd_san', visibility: 'public' });
    const e = await createUser(ctx, { handle: 'e_san', visibility: 'private' });
    const f = await createUser(ctx, { handle: 'f_san', visibility: 'public' });
    const g = await createUser(ctx, { handle: 'g_san', visibility: 'public' });
    const h = await createUser(ctx, { handle: 'h_san', visibility: 'public' });
    const i = await createUser(ctx, { handle: 'i_san', visibility: 'public' });
    const gone = await createUser(ctx, { handle: 'gone_san', visibility: 'public' });
    await follow(ctx, viewer, d, 'pending');
    await follow(ctx, viewer, e);
    await follow(ctx, viewer, f);
    await follow(ctx, viewer, g);
    await follow(ctx, viewer, h);
    await follow(ctx, viewer, gone);
    for (const u of [d, e, f, h, i, gone]) await createTextDiaries(await loginAs(ctx, u), ['2026-02-01']);
    await createTextDiaries(v, ['2026-02-02']);
    await block(ctx, viewer, f); // A→F
    await block(ctx, h, viewer); // F→A に当たる向き
    await ctx.deps.db.delete(users).where(eq(users.id, gone.id));

    expect(await (await v.get('/api/v1/feed/notebooks')).text()).toBe(before);
  });

  it('returns an empty page when there is no readable notebook (US1-6)', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer' });
    expect(await covers(await loginAs(ctx, viewer))).toEqual({ items: [], nextCursor: null });
  });

  it('paginates with a cursor, without duplicates or gaps across the same date', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer' });
    const handles = ['a_san', 'b_san', 'c_san'];
    for (const handle of handles) {
      const u = await createUser(ctx, { handle, visibility: 'public' });
      await follow(ctx, viewer, u);
      await createTextDiaries(await loginAs(ctx, u), ['2026-01-02']);
    }
    const v = await loginAs(ctx, viewer);
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let n = 0; n < 5; n++) {
      const page: Covers = await covers(v, `?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      seen.push(...page.items.map((i) => i.author.handle));
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toEqual(handles);
    expect(cursor).toBeNull();
  });

  it('rejects an invalid limit or cursor with 422 and an anonymous request with 401', async () => {
    const { v } = await seedBasic();
    const b64 = (s: string) => Buffer.from(s).toString('base64url');
    for (const query of [
      '?limit=0',
      '?limit=51',
      '?cursor=***',
      `?cursor=${b64('2026-02-30|b_san')}`,
      `?cursor=${b64('2026-01-01|B!')}`,
      `?cursor=${b64('nothing')}`,
      `?cursor=${'a'.repeat(201)}`,
    ]) {
      expect((await v.get(`/api/v1/feed/notebooks${query}`)).status, query).toBe(422);
    }
    expect((await ctx.client().get('/api/v1/feed/notebooks')).status).toBe(401);
  });
});
