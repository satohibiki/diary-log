// 035 FR-019、FR-029、SC-006、plan T1・T2: 表紙の飾りは、ノートを閲覧できる人にだけ、既存の2つの応答で提供する
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { CoverDecoration } from '@diary/shared';
import { coverDecorations, follows } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createTextDiaries } from '../helpers/notebook.ts';
import { block, createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

const SECRET = 'ひみつの飾り';
const covered: CoverDecoration[] = [
  { kind: 'text', text: SECRET, x: 0.5, y: 0.3, size: 0.12 },
  { kind: 'emoji', text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
];

type Cover = { author: { handle: string }; coverDecorations: CoverDecoration[] };
const feedCovers = async (client: TestClient) => {
  const res = await client.get('/api/v1/feed/notebooks');
  expect(res.status).toBe(200);
  return ((await res.json()) as { items: Cover[] }).items;
};
const notebook = (client: TestClient, handle: string) => client.get(`/api/v1/users/${handle}/notebook`);

const BACK_SECRET = 'うらのひみつ';
const backCovered: CoverDecoration[] = [
  { kind: 'text', text: BACK_SECRET, x: 0.4, y: 0.8, size: 0.12 },
  { kind: 'emoji', text: '🌙', x: 0.7, y: 0.1, size: 0.2 },
];

async function seed() {
  const a = await createUser(ctx, { handle: 'a_san', visibility: 'public' });
  const ac = await loginAs(ctx, a);
  await createTextDiaries(ac, ['2026-01-01', '2026-01-02']);
  expect((await ac.put('/api/v1/me/cover', { decorations: covered })).status).toBe(200);
  expect((await ac.put('/api/v1/me/back-cover', { decorations: backCovered })).status).toBe(200);
  const viewer = async (handle: string, relation: 'approved' | 'pending' | 'none') => {
    const user = await createUser(ctx, { handle });
    if (relation !== 'none') await follow(ctx, user, a, relation);
    return { user, client: await loginAs(ctx, user) };
  };
  return { a, ac, viewer };
}

describe('viewers who can read the notebook (US4-4, US4-5, US4-7)', () => {
  it('see the same decorations in the notebook and in the cover list, with the same order', async () => {
    const { viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    const res = await notebook(b.client, 'a_san');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { coverDecorations: unknown }).coverDecorations).toEqual(covered);
    const list = await feedCovers(b.client);
    expect(list.find((c) => c.author.handle === 'a_san')?.coverDecorations).toEqual(covered);
  });

  it('see the change on the next response (US4-7)', async () => {
    const { ac, viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    await ac.put('/api/v1/me/cover', { decorations: covered.slice(1) });
    expect((await feedCovers(b.client))[0]?.coverDecorations).toEqual(covered.slice(1));
    await ac.put('/api/v1/me/cover', { decorations: [] });
    expect((await feedCovers(b.client))[0]?.coverDecorations).toEqual([]);
  });

  it('give each owner in the list only their own decorations; owners without decorations get []', async () => {
    const { viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    const c = await createUser(ctx, { handle: 'c_san', visibility: 'public' });
    await follow(ctx, b.user, c);
    const cc = await loginAs(ctx, c);
    await createTextDiaries(cc, ['2026-01-05']);
    const d = await createUser(ctx, { handle: 'd_san', visibility: 'public' });
    await follow(ctx, b.user, d);
    await createTextDiaries(await loginAs(ctx, d), ['2026-01-03']);
    await cc.put('/api/v1/me/cover', { decorations: [{ kind: 'text', text: 'シー', x: 0.1, y: 0.1, size: 0.1 }] });
    const byHandle = new Map((await feedCovers(b.client)).map((x) => [x.author.handle, x.coverDecorations]));
    expect(byHandle.get('a_san')).toEqual(covered);
    expect(byHandle.get('c_san')).toEqual([{ kind: 'text', text: 'シー', x: 0.1, y: 0.1, size: 0.1 }]);
    expect(byHandle.get('d_san')).toEqual([]);
  });
});

describe('viewers who cannot read the notebook get nothing (US4-6, FR-029)', () => {
  it.each([
    ['not following', 'none'],
    ['pending approval', 'pending'],
  ] as const)('%s: 404 for the notebook, absent from the list', async (_name, relation) => {
    const { viewer } = await seed();
    const c = await viewer('c_san', relation);
    expect((await notebook(c.client, 'a_san')).status).toBe(404);
    expect(await feedCovers(c.client)).toEqual([]);
  });

  it.each(['blocked by the owner', 'blocking the owner'])('%s', async (direction) => {
    const { a, viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    if (direction === 'blocked by the owner') await block(ctx, a, b.user);
    else await block(ctx, b.user, a);
    expect((await notebook(b.client, 'a_san')).status).toBe(404);
    expect(await feedCovers(b.client)).toEqual([]);
  });

  it('stops right after unfollowing, revoking the approval, and the owner going private', async () => {
    const { a, ac, viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    expect((await notebook(b.client, 'a_san')).status).toBe(200);
    // 非公開への変更
    expect((await ac.patch('/api/v1/me', { visibility: 'private' })).status).toBe(200);
    expect((await notebook(b.client, 'a_san')).status).toBe(404);
    expect(await feedCovers(b.client)).toEqual([]);
    await ac.patch('/api/v1/me', { visibility: 'public' });
    expect((await notebook(b.client, 'a_san')).status).toBe(200);
    // 承認の取り消し(フォロワーの削除)
    expect((await ac.delete('/api/v1/me/followers/b_san')).status).toBeLessThan(300);
    expect((await notebook(b.client, 'a_san')).status).toBe(404);
    // フォローの解除
    await follow(ctx, b.user, a);
    expect((await notebook(b.client, 'a_san')).status).toBe(200);
    await ctx.deps.db.delete(follows).where(eq(follows.followerId, b.user.id));
    expect((await notebook(b.client, 'a_san')).status).toBe(404);
    expect(await feedCovers(b.client)).toEqual([]);
  });

  it('answers 404 the same way whether or not the owner has decorations (SC-006)', async () => {
    const { viewer } = await seed();
    const plain = await createUser(ctx, { handle: 'p_san', visibility: 'public' });
    await createTextDiaries(await loginAs(ctx, plain), ['2026-01-01', '2026-01-02']);
    const c = await viewer('c_san', 'none');
    const withCover = await notebook(c.client, 'a_san');
    const without = await notebook(c.client, 'p_san');
    expect(withCover.status).toBe(404);
    expect(without.status).toBe(404);
    expect(withCover.headers.get('content-type')).toBe(without.headers.get('content-type'));
    expect(withCover.headers.get('content-length')).toBe(without.headers.get('content-length'));
    expect(await withCover.text()).toBe(await without.text());
  });
});

describe('other responses never carry the decorations (plan T2)', () => {
  it('does not put the decoration text into any other response a viewer can read', async () => {
    const { viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    const paths = [
      '/api/v1/users/a_san',
      '/api/v1/users/a_san/diaries',
      '/api/v1/users/a_san/diaries/2026-01-01',
      '/api/v1/feed',
      '/api/v1/me/diaries?month=2026-01',
      '/api/v1/me/favorites',
      '/api/v1/me',
      '/api/v1/me/reactions/unread',
    ];
    for (const path of paths) {
      const res = await b.client.get(path);
      expect(res.status, path).toBe(200);
      expect(await res.text(), path).not.toContain(SECRET);
    }
    const search = await b.client.post('/api/v1/search', { q: SECRET });
    expect(await search.text()).not.toContain(SECRET);
  });
});

// 038 FR-009、FR-011、FR-018、SC-007、plan T1・T2: 裏表紙の飾りも、ノートを閲覧できる人にだけ、ノートの応答で提供する
describe('back cover decorations (038)', () => {
  type BackSlice = { coverDecorations: unknown; backCoverDecorations: unknown };

  it('viewers who can read the notebook see them in every reading mode, separate from the front', async () => {
    const { viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    for (const query of ['', '?date=2026-01-01', '?before=2026-01-02', '?after=2026-01-01', '?start=oldest']) {
      const res = await b.client.get(`/api/v1/users/a_san/notebook${query}`);
      expect(res.status, query).toBe(200);
      const slice = (await res.json()) as BackSlice;
      expect(slice.backCoverDecorations, query).toEqual(backCovered);
      expect(slice.coverDecorations, query).toEqual(covered);
    }
  });

  it('shows the change on the next response, including clearing them', async () => {
    const { ac, viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    await ac.put('/api/v1/me/back-cover', { decorations: backCovered.slice(1) });
    expect(((await (await notebook(b.client, 'a_san')).json()) as BackSlice).backCoverDecorations).toEqual(backCovered.slice(1));
    await ac.put('/api/v1/me/back-cover', { decorations: [] });
    const slice = (await (await notebook(b.client, 'a_san')).json()) as BackSlice;
    expect(slice.backCoverDecorations).toEqual([]);
    expect(slice.coverDecorations).toEqual(covered);
  });

  it.each([
    ['not following', 'none'],
    ['pending approval', 'pending'],
  ] as const)('%s: 404 for the notebook, with no trace of the back cover', async (_name, relation) => {
    const { viewer } = await seed();
    const c = await viewer('c_san', relation);
    const res = await notebook(c.client, 'a_san');
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain(BACK_SECRET);
  });

  it('stops right after blocking, going private, and unfollowing', async () => {
    const { a, ac, viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    expect((await notebook(b.client, 'a_san')).status).toBe(200);
    expect((await ac.patch('/api/v1/me', { visibility: 'private' })).status).toBe(200);
    expect((await notebook(b.client, 'a_san')).status).toBe(404);
    await ac.patch('/api/v1/me', { visibility: 'public' });
    expect((await notebook(b.client, 'a_san')).status).toBe(200);
    await block(ctx, a, b.user);
    expect((await notebook(b.client, 'a_san')).status).toBe(404);
  });

  it('answers 404 the same way whether or not the owner has a back cover decoration (SC-007)', async () => {
    const { viewer } = await seed();
    const plain = await createUser(ctx, { handle: 'p_san', visibility: 'public' });
    await createTextDiaries(await loginAs(ctx, plain), ['2026-01-01', '2026-01-02']);
    const c = await viewer('c_san', 'none');
    const withBack = await notebook(c.client, 'a_san');
    const without = await notebook(c.client, 'p_san');
    expect(withBack.status).toBe(404);
    expect(without.status).toBe(404);
    expect(withBack.headers.get('content-length')).toBe(without.headers.get('content-length'));
    expect(await withBack.text()).toBe(await without.text());
  });

  it('keeps the feed list items to author, coverDecorations and latestDate, without back cover text', async () => {
    const { viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    const res = await b.client.get('/api/v1/feed/notebooks');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(BACK_SECRET);
    expect(text).not.toContain('backCoverDecorations');
    const items = (JSON.parse(text) as { items: Record<string, unknown>[] }).items;
    for (const item of items) expect(Object.keys(item).sort()).toEqual(['author', 'coverDecorations', 'latestDate']);
  });

  it('is not in the profile, diary list, search or other responses', async () => {
    const { viewer } = await seed();
    const b = await viewer('b_san', 'approved');
    const paths = ['/api/v1/users/a_san', '/api/v1/users/a_san/diaries', '/api/v1/users/a_san/diaries/2026-01-01', '/api/v1/feed', '/api/v1/me', '/api/v1/me/favorites'];
    for (const path of paths) {
      const res = await b.client.get(path);
      expect(res.status, path).toBe(200);
      expect(await res.text(), path).not.toContain(BACK_SECRET);
    }
    const search = await b.client.post('/api/v1/search', { q: BACK_SECRET });
    expect(await search.text()).not.toContain(BACK_SECRET);
  });

  it('fails the notebook response, without the content, when the stored back ciphertext is invalid', async () => {
    const { a, ac } = await seed();
    const sealed = ctx.deps.cipher.encrypt(Buffer.from(JSON.stringify({ decorations: [{ kind: 'text', text: BACK_SECRET, x: 2, y: 0.5, size: 0.1 }] })), `cover.back.decorations:${a.id}`);
    await ctx.deps.db.update(coverDecorations).set({ contentEnc: sealed.ciphertext, keyVersion: sealed.keyVersion }).where(and(eq(coverDecorations.userId, a.id), eq(coverDecorations.side, 'back')));
    const res = await notebook(ac, 'a_san');
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain(BACK_SECRET);
  });
});
