import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { insertDiary } from '../../src/diaries/repository.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { createUser, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

describe('GET /me/diaries?month=', () => {
  it('returns the dates with diaries in the month, including month boundaries', async () => {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    for (const date of ['2026-10-31', '2026-11-01', '2026-11-15', '2026-11-30', '2026-12-01']) {
      await createDiary(alice, date);
    }
    const res = await alice.get('/api/v1/me/diaries?month=2026-11');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ dates: ['2026-11-01', '2026-11-15', '2026-11-30'], favoriteDates: [], followingDates: [] });
  });

  // 008 US3-1、FR-012: スタイルにかかわらず日記のある日として返し、スタイルは含めない
  it('returns the dates of diaries of every style without their style', async () => {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    await createDiary(alice, '2026-11-01');
    const text = await diaryForm({ date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy', image: null });
    expect((await alice.postForm('/api/v1/me/diaries', text)).status).toBe(201);
    const line = await diaryForm({ date: '2026-11-03', style: 'line', body: 'いち', image: null });
    expect((await alice.postForm('/api/v1/me/diaries', line)).status).toBe(201);
    const res = await alice.get('/api/v1/me/diaries?month=2026-11');
    expect(await res.json()).toEqual({ dates: ['2026-11-01', '2026-11-02', '2026-11-03'], favoriteDates: [], followingDates: [] });
  });

  // 022 plan.md T13: カレンダーの応答にタグのキーも値もない
  it('does not expose tags in the calendar response (022)', async () => {
    const user = await createUser(ctx, { handle: 'alice' });
    await insertDiary(ctx.deps, user.id, '2026-11-01', { content: { style: 'line', body: 'いち' }, image: null }, true, ['ひみつの旅行']);
    const res = await (await loginAs(ctx, user)).get('/api/v1/me/diaries?month=2026-11');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ dates: ['2026-11-01'], favoriteDates: ['2026-11-01'], followingDates: [] });
    expect(text).not.toContain('ひみつの旅行');
    expect(text).not.toContain('tags');
  });

  it('does not include other users’ diaries', async () => {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    const bob = await loginAs(ctx, await createUser(ctx, { handle: 'bobby' }));
    await createDiary(bob, '2026-11-02');
    expect(await (await alice.get('/api/v1/me/diaries?month=2026-11')).json()).toEqual({ dates: [], favoriteDates: [], followingDates: [] });
  });

  // 010 SC-003: お気に入りの日だけが favoriteDates に古い順で入り、dates の部分集合になる
  it('returns favoriteDates as an oldest-first subset of dates and drops unregistered ones', async () => {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    for (const date of ['2026-10-31', '2026-11-01', '2026-11-15', '2026-11-30', '2026-12-01']) await createDiary(alice, date);
    for (const date of ['2026-11-30', '2026-11-01', '2026-10-31', '2026-12-01']) {
      expect((await alice.put(`/api/v1/me/diaries/${date}/favorite`, { favorite: true })).status).toBe(200);
    }
    expect(await (await alice.get('/api/v1/me/diaries?month=2026-11')).json()).toEqual({
      dates: ['2026-11-01', '2026-11-15', '2026-11-30'],
      favoriteDates: ['2026-11-01', '2026-11-30'],
      followingDates: [],
    });
    await alice.put('/api/v1/me/diaries/2026-11-01/favorite', { favorite: false });
    expect(await (await alice.get('/api/v1/me/diaries?month=2026-11')).json()).toEqual({
      dates: ['2026-11-01', '2026-11-15', '2026-11-30'],
      favoriteDates: ['2026-11-30'],
      followingDates: [],
    });
  });

  it('does not include other users’ favorites in favoriteDates (plan.md T5)', async () => {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    const bobUser = await createUser(ctx, { handle: 'bobby', visibility: 'public' });
    const bob = await loginAs(ctx, bobUser);
    await createDiary(alice, '2026-11-02');
    await createDiary(bob, '2026-11-02');
    await createDiary(bob, '2026-11-03');
    await bob.put('/api/v1/me/diaries/2026-11-02/favorite', { favorite: true });
    await bob.put('/api/v1/me/diaries/2026-11-03/favorite', { favorite: true });
    expect(await (await alice.get('/api/v1/me/diaries?month=2026-11')).json()).toEqual({ dates: ['2026-11-02'], favoriteDates: [], followingDates: [] });
  });

  it.each(['2026-13', '2026-1', 'abc', ''])('rejects the month %s with 422', async (month) => {
    const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
    expect((await alice.get(`/api/v1/me/diaries?month=${month}`)).status).toBe(422);
  });

  it('requires sign-in', async () => {
    expect((await ctx.client().get('/api/v1/me/diaries?month=2026-11')).status).toBe(401);
  });
});
