// 021: 日記の見出しのアイコンが前提にする既存の動作の確認(research.md §1)。サーバーのコードは変えない
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { block, createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

const DATE = '2026-12-01';

type Author = { handle: string; hasAvatar: boolean };

async function setAvatar(client: TestClient) {
  const form = new FormData();
  form.set('image', new Blob([new Uint8Array(await makeImage('png'))], { type: 'image/png' }), 'avatar');
  expect((await client.putForm('/api/v1/me/avatar', form)).status).toBe(204);
}

/** 一覧の応答の書き手、または閲覧の応答の書き手 */
async function authors(client: TestClient, path: string): Promise<Author[]> {
  const res = await client.get(path);
  expect(res.status, path).toBe(200);
  const body = (await res.json()) as { items: { author: Author }[] } | { author: Author };
  return 'items' in body ? body.items.map((i) => i.author) : [body.author];
}

/** A(alice)が B(bobby)の承認済みフォロワー。両者に日記が1件ある */
async function setup() {
  const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const bobby = await createUser(ctx, { handle: 'bobby', visibility: 'public' });
  await follow(ctx, alice, bobby);
  await follow(ctx, bobby, alice);
  const a = await loginAs(ctx, alice);
  const b = await loginAs(ctx, bobby);
  await createDiary(a, DATE);
  await createDiary(b, DATE);
  return { alice, bobby, a, b };
}

describe('author.hasAvatar of the diary responses (FR-010)', () => {
  it('follows the upload and deletion on the feed, the user page and the view screen', async () => {
    const { a, b } = await setup();
    const paths = ['/api/v1/feed', '/api/v1/users/bobby/diaries', `/api/v1/users/bobby/diaries/${DATE}`];
    await setAvatar(b);
    for (const path of paths) expect(await authors(a, path), path).toMatchObject([{ handle: 'bobby', hasAvatar: true }]);
    expect((await b.delete('/api/v1/me/avatar')).status).toBe(204);
    for (const path of paths) expect(await authors(a, path), path).toMatchObject([{ handle: 'bobby', hasAvatar: false }]);
  });

  it('follows the upload and deletion on one’s own favorites, new reactions and view screen', async () => {
    const { a, b } = await setup();
    expect((await a.put(`/api/v1/me/diaries/${DATE}/favorite`, { favorite: true })).status).toBe(200);
    expect((await b.put(`/api/v1/users/alice/diaries/${DATE}/like`, { liked: true })).status).toBe(200);
    const paths = ['/api/v1/me/favorites', '/api/v1/me/reactions/unread', `/api/v1/users/alice/diaries/${DATE}`];
    await setAvatar(a);
    for (const path of paths) expect(await authors(a, path), path).toMatchObject([{ handle: 'alice', hasAvatar: true }]);
    expect((await a.delete('/api/v1/me/avatar')).status).toBe(204);
    for (const path of paths) expect(await authors(a, path), path).toMatchObject([{ handle: 'alice', hasAvatar: false }]);
  });
});

describe('GET /users/:handle/avatar for the diary heading (FR-004、FR-005)', () => {
  it('serves the avatar to a viewer of the diaries, without caching and ignoring the v query', async () => {
    const { a, b } = await setup();
    await setAvatar(b);
    const plain = await a.get('/api/v1/users/bobby/avatar');
    const versioned = await a.get('/api/v1/users/bobby/avatar?v=12');
    for (const res of [plain, versioned]) {
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/webp');
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    expect(Buffer.from(await versioned.arrayBuffer())).toEqual(Buffer.from(await plain.arrayBuffer()));
  });

  it.each([
    ['the author blocked the viewer', 'author'],
    ['the viewer blocked the author', 'viewer'],
  ])('hides both the diaries and the avatar when %s (SC-005)', async (_name, blocker) => {
    const { alice, bobby, a, b } = await setup();
    await setAvatar(b);
    if (blocker === 'author') await block(ctx, bobby, alice);
    else await block(ctx, alice, bobby);
    expect(await authors(a, '/api/v1/feed')).toEqual([]);
    expect((await a.get('/api/v1/users/bobby/diaries')).status).toBe(404);
    expect((await a.get(`/api/v1/users/bobby/diaries/${DATE}`)).status).toBe(404);
    expect((await a.get('/api/v1/users/bobby/avatar')).status).toBe(404);
  });
});
