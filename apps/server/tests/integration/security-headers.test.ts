import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createTextDiaries } from '../helpers/notebook.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext();
afterAll(closeDb);

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

describe('security headers', () => {
  it.each(['/api/v1/does-not-exist', '/', '/calendar'])('are set on %s', async (path) => {
    const res = await ctx.client().get(path);
    expect(res.headers.get('content-security-policy')).toBe(CSP);
    expect(res.headers.get('strict-transport-security')).toBe('max-age=63072000; includeSubDomains');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('permissions-policy')).toBe('camera=(), microphone=(self), geolocation=()');
  });
});

// 023 T31: ノートの2つの API が、既存の仕組み(apiGuard のキャッシュ禁止・セキュリティヘッダー)の下にあることの回帰テスト
describe('notebook endpoints (023)', () => {
  beforeEach(resetDb);

  it.each(['/api/v1/feed/notebooks', '/api/v1/users/b_san/notebook', '/api/v1/users/b_san/notebook?before=2026-01-02'])(
    'are served with no-store and the common security headers: %s',
    async (path) => {
      const viewer = await createUser(ctx, { handle: 'viewer' });
      const owner = await createUser(ctx, { handle: 'b_san', visibility: 'public' });
      await follow(ctx, viewer, owner);
      await createTextDiaries(await loginAs(ctx, owner), ['2026-01-01', '2026-01-03']);
      const res = await (await loginAs(ctx, viewer)).get(path);
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('content-security-policy')).toBe(CSP);
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    },
  );

  it('keeps no-store and the headers on a 404 and on a 401', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer' });
    const notFound = await (await loginAs(ctx, viewer)).get('/api/v1/users/nobody/notebook');
    const anonymous = await ctx.client().get('/api/v1/feed/notebooks');
    expect(notFound.status).toBe(404);
    expect(anonymous.status).toBe(401);
    for (const res of [notFound, anonymous]) {
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    }
  });
});

describe('origin check', () => {
  it('rejects state-changing API requests without an Origin header', async () => {
    const res = await ctx.app.request('https://localhost/api/v1/auth/logout', { method: 'POST' });
    expect(res.status).toBe(403);
  });

  it('rejects state-changing API requests from another origin', async () => {
    const res = await ctx.client().request('POST', '/api/v1/auth/logout', {
      headers: { origin: 'https://evil.example' },
    });
    expect(res.status).toBe(403);
  });

  // 010 T15: お気に入りの登録・解除も Origin の検証を通る
  it('rejects the favorite toggle without an Origin header or from another origin', async () => {
    const init = { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ favorite: true }) };
    expect((await ctx.app.request('https://localhost/api/v1/me/diaries/2026-11-01/favorite', init)).status).toBe(403);
    const res = await ctx.app.request('https://localhost/api/v1/me/diaries/2026-11-01/favorite', {
      ...init,
      headers: { ...init.headers, origin: 'https://evil.example' },
    });
    expect(res.status).toBe(403);
  });

  // 011: 「いいね」・コメントの書き込みも Origin の検証と Content-Type の制限を通る
  it('rejects the reaction writes without an Origin header or from another origin', async () => {
    const id = '4f0c1c1e-3c5f-4f6e-9a39-0f7a3f6b9a11';
    const writes = [
      ['PUT', 'like', { liked: true }],
      ['POST', 'comments', { body: 'こんにちは' }],
      ['DELETE', `comments/${id}`, undefined],
    ] as const;
    for (const [method, path, json] of writes) {
      const init = {
        method,
        headers: { 'content-type': 'application/json' },
        ...(json === undefined ? {} : { body: JSON.stringify(json) }),
      };
      const url = `https://localhost/api/v1/users/alice/diaries/2026-11-01/${path}`;
      expect((await ctx.app.request(url, init)).status, `${method} ${path}`).toBe(403);
      const foreign = { ...init, headers: { ...init.headers, origin: 'https://evil.example' } };
      expect((await ctx.app.request(url, foreign)).status, `${method} ${path}`).toBe(403);
    }
  });

  // 022 plan.md T10: 検索も Origin の検証と Content-Type の制限を通る
  it('rejects the search without an Origin header or from another origin, and a non-JSON body', async () => {
    const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tags: ['旅行'] }) };
    expect((await ctx.app.request('https://localhost/api/v1/search', init)).status).toBe(403);
    expect((await ctx.app.request('https://localhost/api/v1/search', { ...init, headers: { ...init.headers, origin: 'https://evil.example' } })).status).toBe(403);
    const plain = { method: 'POST', headers: { origin: 'https://localhost:5173', 'content-type': 'text/plain' }, body: 'x' };
    expect((await ctx.app.request('https://localhost/api/v1/search', plain)).status).toBe(415);
  });

  it('rejects bodies that are not JSON or multipart', async () => {
    const res = await ctx.app.request('https://localhost/api/v1/auth/logout', {
      method: 'POST',
      headers: { origin: 'https://localhost:5173', 'content-type': 'text/plain' },
      body: 'x',
    });
    expect(res.status).toBe(415);
  });
});
