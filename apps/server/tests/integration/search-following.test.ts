// 022: フォロー中の人の日記も、タグで見つかる(spec US5)
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary } from '../../src/diaries/repository.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-06-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

type Item = { date: string; body: string; canLike: boolean; author: { handle: string; nickname: string; hasAvatar: boolean } };

const line = (body: string) => ({ content: { style: 'line' as const, body }, image: null });

async function world() {
  const a = await createUser(ctx, { handle: 'alice', nickname: 'ありす' });
  const b = await createUser(ctx, { handle: 'bobby', nickname: 'ぼび', visibility: 'public' });
  await follow(ctx, a, b);
  return { a, b, ca: await loginAs(ctx, a) };
}

describe('search includes the diaries of followed users (US5)', () => {
  it('returns my diary and the followed user’s diary, newest first, with the author shown (US5-1)', async () => {
    const { a, b, ca } = await world();
    await insertDiary(ctx.deps, a.id, '2026-08-10', line('わたし'), false, ['旅行']);
    await insertDiary(ctx.deps, b.id, '2026-09-01', line('ぼびの'), false, ['旅行']);
    const page = (await (await ca.post('/api/v1/search', { tags: ['旅行'] })).json()) as { items: Item[] };
    expect(page.items.map((i) => [i.date, i.author.handle])).toEqual([
      ['2026-09-01', 'bobby'],
      ['2026-08-10', 'alice'],
    ]);
    expect(page.items[0]).toMatchObject({ author: { handle: 'bobby', nickname: 'ぼび', hasAvatar: false }, canLike: true });
    expect(page.items[1]?.canLike).toBe(false);
  });

  it('returns both diaries written on the same date (Edge Cases)', async () => {
    const { a, b, ca } = await world();
    await insertDiary(ctx.deps, a.id, '2026-09-01', line('わたし'), false, ['旅行']);
    await insertDiary(ctx.deps, b.id, '2026-09-01', line('ぼび'), false, ['旅行']);
    const page = (await (await ca.post('/api/v1/search', { tags: ['旅行'] })).json()) as { items: Item[] };
    expect(page.items.map((i) => i.author.handle).sort()).toEqual(['alice', 'bobby']);
  });

  it('finds the followed user’s diary by the tag shown on it, together with mine (US5-3)', async () => {
    const { a, b, ca } = await world();
    await insertDiary(ctx.deps, b.id, '2026-09-01', line('ぼびの'), false, ['海', '旅行']);
    await insertDiary(ctx.deps, a.id, '2026-09-02', line('わたし'), false, ['海']);
    const page = (await (await ca.post('/api/v1/search', { tags: ['海'] })).json()) as { items: Item[] };
    expect(page.items.map((i) => i.author.handle)).toEqual(['alice', 'bobby']);
  });
});
