// 022: タグの閲覧範囲と入力候補。contracts/api.md の「共通」「GET /me/tags」、research.md §5、plan.md T5・T6
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { block, createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

type Item = { date: string; tags: string[] };

async function world() {
  const a = await createUser(ctx, { handle: 'alice' });
  const b = await createUser(ctx, { handle: 'bobby', visibility: 'public' });
  const ca = await loginAs(ctx, a);
  const cb = await loginAs(ctx, b);
  await createDiary(cb, '2026-11-01', 'bの にっき', ['ひみつ', '旅行']);
  return { a, b, ca, cb };
}

describe('tags on diaries a viewer may see', () => {
  it('shows the tags of a public diary to an approved follower in the view, the feed and the user page (US1-13)', async () => {
    const { a, b, ca } = await world();
    await follow(ctx, a, b);
    const view = (await (await ca.get('/api/v1/users/bobby/diaries/2026-11-01')).json()) as Item;
    expect(view.tags).toEqual(['ひみつ', '旅行']);
    const feed = (await (await ca.get('/api/v1/feed')).json()) as { items: Item[] };
    expect(feed.items.map((i) => i.tags)).toEqual([['ひみつ', '旅行']]);
    const page = (await (await ca.get('/api/v1/users/bobby/diaries')).json()) as { items: Item[] };
    expect(page.items.map((i) => i.tags)).toEqual([['ひみつ', '旅行']]);
  });

  it('hides diaries and tags when the owner is private (US1-14, FR-016a)', async () => {
    const { a, b, ca, cb } = await world();
    await follow(ctx, a, b);
    expect((await cb.patch('/api/v1/me', { visibility: 'private' })).status).toBe(200);
    const res = await ca.get('/api/v1/users/bobby/diaries/2026-11-01');
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('ひみつ');
    const feed = await (await ca.get('/api/v1/feed')).text();
    expect(feed).not.toContain('ひみつ');
    const page = await ca.get('/api/v1/users/bobby/diaries');
    expect(page.status).toBe(404);
    expect(await page.text()).not.toContain('ひみつ');
  });

  it('hides tags from a pending follower, a blocked pair in either direction and anonymous visitors', async () => {
    const { a, b, ca } = await world();
    await follow(ctx, a, b, 'pending');
    const texts: string[] = [];
    texts.push(await (await ca.get('/api/v1/users/bobby/diaries/2026-11-01')).text());
    texts.push(await (await ca.get('/api/v1/feed')).text());
    texts.push(await (await ctx.client().get('/api/v1/users/bobby/diaries/2026-11-01')).text());
    expect((await ctx.client().get('/api/v1/users/bobby/diaries/2026-11-01')).status).toBe(401);
    for (const text of texts) expect(text).not.toContain('ひみつ');
  });

  it.each([
    ['the owner blocks the viewer', 'owner'],
    ['the viewer blocks the owner', 'viewer'],
  ])('hides tags when %s', async (_name, who) => {
    const { a, b, ca } = await world();
    await follow(ctx, a, b);
    if (who === 'owner') await block(ctx, b, a);
    else await block(ctx, a, b);
    const res = await ca.get('/api/v1/users/bobby/diaries/2026-11-01');
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('ひみつ');
    expect(await (await ca.get('/api/v1/feed')).text()).not.toContain('ひみつ');
  });
});

describe('GET /me/tags', () => {
  it('returns my tags without duplicates, newest diary first, using the newest spelling (US1-8)', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const ca = await loginAs(ctx, a);
    await createDiary(ca, '2026-11-01', 'a', ['Travel', '家族']);
    await createDiary(ca, '2026-11-02', 'b', ['旅行']);
    await createDiary(ca, '2026-11-03', 'c', ['travel']);
    const res = await ca.get('/api/v1/me/tags');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as { tags: string[] };
    expect(Object.keys(body)).toEqual(['tags']);
    expect(body.tags).toEqual(['travel', '旅行', '家族']);
  });

  it('does not include the tags of followed users (US5-5, FR-009)', async () => {
    const { a, b, ca } = await world();
    await follow(ctx, a, b);
    await createDiary(ca, '2026-11-05', 'mine', ['わたしの']);
    expect(((await (await ca.get('/api/v1/me/tags')).json()) as { tags: string[] }).tags).toEqual(['わたしの']);
  });

  it('drops the tags of a deleted diary (US4-9)', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const ca = await loginAs(ctx, a);
    await createDiary(ca, '2026-11-01', 'a', ['きえる']);
    await createDiary(ca, '2026-11-02', 'b', ['のこる']);
    expect((await ca.delete('/api/v1/me/diaries/2026-11-01')).status).toBe(204);
    expect(((await (await ca.get('/api/v1/me/tags')).json()) as { tags: string[] }).tags).toEqual(['のこる']);
  });

  it('returns an empty list when there are no tags', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const ca = await loginAs(ctx, a);
    await createDiary(ca, '2026-11-01');
    expect(await (await ca.get('/api/v1/me/tags')).json()).toEqual({ tags: [] });
  });

  it('requires a sign-in', async () => {
    expect((await ctx.client().get('/api/v1/me/tags')).status).toBe(401);
  });
});
