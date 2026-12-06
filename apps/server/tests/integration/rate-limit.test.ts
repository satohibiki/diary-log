import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createRateLimiter } from '../../src/platform/rate-limit.ts';
import { rateLimits } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext();
let clock = new Date('2026-11-07T00:00:00Z');
const now = () => clock;
const limiter = () => createRateLimiter({ db: ctx.deps.db, secrets: ctx.deps.secrets, now });

beforeEach(async () => {
  await resetDb();
  clock = new Date('2026-11-07T00:00:00Z');
});
afterAll(closeDb);

describe('rate limiter', () => {
  it('allows requests up to the limit and rejects the next one with 429', async () => {
    const rl = limiter();
    for (let i = 0; i < 3; i += 1) await rl.consume('login', '1.2.3.4', 3, 60);
    await expect(rl.consume('login', '1.2.3.4', 3, 60)).rejects.toMatchObject({ status: 429 });
  });

  it('counts keys separately', async () => {
    const rl = limiter();
    await rl.consume('login', 'a', 1, 60);
    await expect(rl.consume('login', 'b', 1, 60)).resolves.toBeUndefined();
  });

  it('starts a new window after the window passes', async () => {
    const rl = limiter();
    await rl.consume('login', 'a', 1, 60);
    clock = new Date(clock.getTime() + 61_000);
    await expect(rl.consume('login', 'a', 1, 60)).resolves.toBeUndefined();
  });

  it('keeps counts across limiter instances (restart)', async () => {
    await limiter().consume('login', 'a', 1, 60);
    await expect(limiter().consume('login', 'a', 1, 60)).rejects.toMatchObject({ status: 429 });
  });

  it('stores keys only as HMACs', async () => {
    await limiter().consume('login', '198.51.100.7', 5, 60);
    const rows = await ctx.deps.db.select().from(rateLimits);
    expect(JSON.stringify(rows)).not.toContain('198.51.100.7');
  });
});

// 011 FR-018: 「いいね」・コメントの大量の操作を抑える(research.md §10)。拒否された要求も数え、利用者ごとに数える
describe('reaction rate limits', () => {
  // 時刻を進められる別のコンテキスト(上の clock を共有する)
  const reactions = buildTestContext({ now });
  async function setup() {
    const owner = await createUser(reactions, { handle: 'alice', visibility: 'public' });
    const [bob, carol] = [await createUser(reactions, { handle: 'bobby' }), await createUser(reactions, { handle: 'carol' })];
    await follow(reactions, bob, owner);
    await follow(reactions, carol, owner);
    await createDiary(await loginAs(reactions, owner), '2026-11-01');
    return { b: await loginAs(reactions, bob), c: await loginAs(reactions, carol) };
  }
  const like = '/api/v1/users/alice/diaries/2026-11-01/like';
  const comments = '/api/v1/users/alice/diaries/2026-11-01/comments';

  it('limits like toggles to 30 per minute per user', async () => {
    const { b, c } = await setup();
    for (let i = 0; i < 30; i += 1) expect((await b.put(like, { liked: i % 2 === 0 })).status).toBe(200);
    expect((await b.put(like, { liked: true })).status).toBe(429);
    expect((await c.put(like, { liked: true })).status).toBe(200);
    clock = new Date(clock.getTime() + 61_000);
    expect((await b.put(like, { liked: true })).status).toBe(200);
  });

  it('limits comment posts to 10 per minute per user, counting rejected requests', async () => {
    const { b, c } = await setup();
    for (let i = 0; i < 5; i += 1) expect((await b.post(comments, { body: 'こんにちは' })).status).toBe(201);
    for (let i = 0; i < 5; i += 1) expect((await b.post(comments, { body: '' })).status).toBe(422);
    expect((await b.post(comments, { body: 'こんにちは' })).status).toBe(429);
    expect((await c.post(comments, { body: 'こんにちは' })).status).toBe(201);
  });
});
