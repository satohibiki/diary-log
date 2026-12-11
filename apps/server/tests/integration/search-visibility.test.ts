// 022: 検索で見つかる日記は、閲覧できるものだけ(spec US4、FR-016、FR-017、plan.md T2・T6)
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary } from '../../src/diaries/repository.ts';
import { users } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { block, createUser, follow, loginAs, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-06-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

const SECRET_BODY = '秘密の計画';
const SECRET_TAG = '秘密';
const EMPTY = { items: [], nextCursor: null };

type Page = { items: { date: string; author: { handle: string } }[]; nextCursor: string | null };

async function world() {
  const a = await createUser(ctx, { handle: 'alice' });
  const b = await createUser(ctx, { handle: 'bobby', visibility: 'public' });
  await insertDiary(ctx.deps, b.id, '2026-11-01', { content: { style: 'line', body: SECRET_BODY }, image: null }, false, [SECRET_TAG]);
  return { a, b, ca: await loginAs(ctx, a), cb: await loginAs(ctx, b) };
}

const bySecret = async (c: TestClient) => ({
  tag: await (await c.post('/api/v1/search', { tags: [SECRET_TAG] })).text(),
  keyword: await (await c.post('/api/v1/search', { keywords: [SECRET_BODY] })).text(),
});
const items = async (c: TestClient) => ((await (await c.post('/api/v1/search', { tags: [SECRET_TAG] })).json()) as Page).items;

describe('search never finds diaries the viewer may not see', () => {
  it('finds the diary of an approved follower of a public user (control)', async () => {
    const { a, b, ca } = await world();
    await follow(ctx, a, b);
    expect((await items(ca)).map((i) => i.author.handle)).toEqual(['bobby']);
  });

  it.each([
    ['the owner is private (US4-1)', 'private'],
    ['the follow request is pending (US4-2)', 'pending'],
    ['the viewer does not follow (US5-4)', 'none'],
  ])('returns the same empty answer when %s', async (_name, mode) => {
    const { a, b, ca, cb } = await world();
    if (mode === 'private') {
      await follow(ctx, a, b);
      await cb.patch('/api/v1/me', { visibility: 'private' });
    } else if (mode === 'pending') {
      await follow(ctx, a, b, 'pending');
    }
    const none = await ca.post('/api/v1/search', { tags: ['ぜんぜんない'] });
    const noneText = await none.text();
    const secret = await bySecret(ca);
    // 「該当なし」と、閲覧できない日記がある場合で、応答が同じ
    expect(secret.tag).toBe(noneText);
    expect(secret.keyword).toBe(noneText);
    expect(JSON.parse(noneText)).toEqual(EMPTY);
  });

  it.each([
    ['unfollowing (US4-3)', async (c: { a: TestUser; b: TestUser; ca: TestClient }) => c.ca.delete('/api/v1/users/bobby/follow')],
    ['the owner blocking the viewer (US4-4)', async (c: { a: TestUser; b: TestUser; cb: TestClient }) => c.cb.put('/api/v1/me/blocks/alice')],
    ['the viewer blocking the owner (US4-4)', async (c: { a: TestUser; b: TestUser; ca: TestClient }) => c.ca.put('/api/v1/me/blocks/bobby')],
    ['the owner removing the follower (US4-4)', async (c: { a: TestUser; b: TestUser; cb: TestClient }) => c.cb.delete('/api/v1/me/followers/alice')],
    ['the owner turning private (US4-5)', async (c: { a: TestUser; b: TestUser; cb: TestClient }) => c.cb.patch('/api/v1/me', { visibility: 'private' })],
    ['deleting the diary (US4-6)', async (c: { a: TestUser; b: TestUser; cb: TestClient }) => c.cb.delete('/api/v1/me/diaries/2026-11-01')],
  ])('stops finding the diary right after %s', async (_name, revoke) => {
    const w = await world();
    await follow(ctx, w.a, w.b);
    expect(await items(w.ca)).toHaveLength(1);
    const res = await revoke(w as never);
    expect(res.status).toBeLessThan(300);
    expect(await items(w.ca)).toEqual([]);
    const view = await w.ca.get('/api/v1/users/bobby/diaries/2026-11-01');
    expect(view.status).toBe(404);
    expect(await view.text()).not.toContain(SECRET_TAG);
    expect(await (await w.ca.get('/api/v1/feed')).text()).not.toContain(SECRET_TAG);
  });

  it('does not find the diaries of a deleted account (US4-6)', async () => {
    const { a, b, ca } = await world();
    await follow(ctx, a, b);
    expect(await items(ca)).toHaveLength(1);
    await ctx.deps.db.delete(users).where(eq(users.id, b.id));
    expect(await items(ca)).toEqual([]);
  });

  it('finds neither tags nor words of a blocked-either-way pair, even for keyword searches', async () => {
    const { a, b, ca } = await world();
    await follow(ctx, a, b);
    await block(ctx, b, a);
    expect((await bySecret(ca)).keyword).toBe(JSON.stringify(EMPTY));
  });

  it('drops my own deleted diary from search and from my tag candidates (US4-9)', async () => {
    const a = await createUser(ctx, { handle: 'alice' });
    const ca = await loginAs(ctx, a);
    await insertDiary(ctx.deps, a.id, '2026-11-01', { content: { style: 'line', body: 'ひとつめ' }, image: null }, false, ['きえる']);
    expect(((await (await ca.post('/api/v1/search', { tags: ['きえる'] })).json()) as Page).items).toHaveLength(1);
    expect((await ca.delete('/api/v1/me/diaries/2026-11-01')).status).toBe(204);
    expect(((await (await ca.post('/api/v1/search', { tags: ['きえる'] })).json()) as Page).items).toEqual([]);
    expect(await (await ca.get('/api/v1/me/tags')).json()).toEqual({ tags: [] });
  });

  it('requires a sign-in (US4-8)', async () => {
    expect((await ctx.client().post('/api/v1/search', { tags: [SECRET_TAG] })).status).toBe(401);
  });
});
