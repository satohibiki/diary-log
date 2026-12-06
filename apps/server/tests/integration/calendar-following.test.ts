// 013: GET /me/diaries?month= の followingDates(カレンダーの「みんなの日記がある日」の印)
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { users as usersTable } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { block, createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

type Month = { dates: string[]; favoriteDates: string[]; followingDates: string[] };

async function month(client: TestClient, m = '2026-12'): Promise<Month> {
  const res = await client.get(`/api/v1/me/diaries?month=${m}`);
  expect(res.status).toBe(200);
  // 脅威 T4: カレンダーの応答は端末・中継にキャッシュされない
  expect(res.headers.get('cache-control')).toBe('no-store');
  return (await res.json()) as Month;
}

async function setup() {
  const bUser = await createUser(ctx, { handle: 'viewer' });
  const aUser = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const cUser = await createUser(ctx, { handle: 'carol', visibility: 'public' });
  await follow(ctx, bUser, aUser);
  await follow(ctx, bUser, cUser);
  return { bUser, aUser, cUser, b: await loginAs(ctx, bUser), a: await loginAs(ctx, aUser), c: await loginAs(ctx, cUser) };
}

describe('followingDates (US2、FR-007)', () => {
  it('returns the month’s dates of viewable followees once each, oldest first, including month boundaries', async () => {
    const { a, c, b } = await setup();
    for (const d of ['2026-11-30', '2026-12-01', '2026-12-15', '2026-12-31', '2027-01-01']) await createDiary(a, d);
    await createDiary(c, '2026-12-15'); // A と同じ日: 1回だけ
    await createDiary(c, '2026-12-03');
    expect((await month(b)).followingDates).toEqual(['2026-12-01', '2026-12-03', '2026-12-15', '2026-12-31']);
  });

  it('excludes dates only I wrote and includes dates both I and a followee wrote (US2-1、US2-3)', async () => {
    const { a, b } = await setup();
    await createDiary(b, '2026-12-02');
    await createDiary(b, '2026-12-03');
    await createDiary(a, '2026-12-03');
    const res = await month(b);
    expect(res.dates).toEqual(['2026-12-02', '2026-12-03']);
    expect(res.followingDates).toEqual(['2026-12-03']);
  });

  it('has exactly three keys and plain YYYY-MM-DD strings, with no writer or count (threat T2)', async () => {
    const { a, c, b } = await setup();
    await createDiary(a, '2026-12-03');
    await createDiary(c, '2026-12-03');
    const res = await month(b);
    expect(Object.keys(res).sort()).toEqual(['dates', 'favoriteDates', 'followingDates']);
    expect(res.followingDates).toEqual(['2026-12-03']);
    expect(res.followingDates.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))).toBe(true);
  });

  it('is empty for a user who follows nobody, and the writer’s own calendar does not show their followers’ diaries', async () => {
    const { a, b } = await setup();
    await createDiary(b, '2026-12-03');
    await createDiary(a, '2026-12-04');
    expect((await month(a)).followingDates).toEqual([]);
  });

  it('requires sign-in (threat T6)', async () => {
    expect((await ctx.client().get('/api/v1/me/diaries?month=2026-12')).status).toBe(401);
  });
});

describe('followingDates scope and immediacy (US3、FR-001、FR-004、FR-009、SC-002、SC-004)', () => {
  const D = '2026-12-04';

  it('does not include pending, private, blocked-either-way, or unrelated users’ dates', async () => {
    const { bUser, a, b } = await setup();
    const others = {
      pend: await createUser(ctx, { handle: 'pendy', visibility: 'public' }),
      priv: await createUser(ctx, { handle: 'privy', visibility: 'private' }),
      blocker: await createUser(ctx, { handle: 'blocker', visibility: 'public' }),
      blocked: await createUser(ctx, { handle: 'blocked', visibility: 'public' }),
      stranger: await createUser(ctx, { handle: 'stranger', visibility: 'public' }),
    };
    await follow(ctx, bUser, others.pend, 'pending');
    await follow(ctx, bUser, others.priv);
    await follow(ctx, bUser, others.blocker);
    await follow(ctx, bUser, others.blocked);
    await block(ctx, others.blocker, bUser);
    await block(ctx, bUser, others.blocked);
    for (const u of Object.values(others)) await createDiary(await loginAs(ctx, u), D);
    expect((await month(b)).followingDates).toEqual([]);
    await createDiary(a, '2026-12-09');
    expect((await month(b)).followingDates).toEqual(['2026-12-09']);
  });

  it('drops the dates right after the writer leaves the service', async () => {
    const { aUser, a, b } = await setup();
    await createDiary(a, D);
    expect((await month(b)).followingDates).toEqual([D]);
    await ctx.deps.db.delete(usersTable).where(eq(usersTable.id, aUser.id));
    expect((await month(b)).followingDates).toEqual([]);
  });

  it('reflects each relationship change in the very next request, only for the writer who changed it', async () => {
    const { bUser, aUser, a, c, b } = await setup();
    await createDiary(a, D);
    await createDiary(c, '2026-12-06');
    const dates = async () => (await month(b)).followingDates;
    expect(await dates()).toEqual([D, '2026-12-06']);
    // 非公開化
    await a.patch('/api/v1/me', { visibility: 'private' });
    expect(await dates()).toEqual(['2026-12-06']);
    await a.patch('/api/v1/me', { visibility: 'public' });
    expect(await dates()).toEqual([D, '2026-12-06']);
    // A による B のフォロワー削除
    expect((await a.delete('/api/v1/me/followers/viewer')).status).toBe(204);
    expect(await dates()).toEqual(['2026-12-06']);
    await follow(ctx, bUser, aUser);
    // B のフォロー解除
    expect((await b.delete('/api/v1/users/alice/follow')).status).toBe(204);
    expect(await dates()).toEqual(['2026-12-06']);
    await follow(ctx, bUser, aUser);
    // A による B のブロック
    expect((await a.put('/api/v1/me/blocks/viewer')).status).toBe(204);
    expect(await dates()).toEqual(['2026-12-06']);
    await a.delete('/api/v1/me/blocks/viewer');
    await follow(ctx, bUser, aUser);
    expect(await dates()).toEqual([D, '2026-12-06']);
    // A の日記の削除
    expect((await a.delete(`/api/v1/me/diaries/${D}`)).status).toBe(204);
    expect(await dates()).toEqual(['2026-12-06']);
  });
});
