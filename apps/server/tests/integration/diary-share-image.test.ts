// 006: 共有用の画像の取得(GET /api/v1/me/diaries/:date/image)。本人の絵日記だけを返す(FR-002、FR-017)
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { diaryForm } from '../helpers/diaries.ts';
import { makeJpegWithGps } from '../helpers/images.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

describe('GET /me/diaries/:date/image', () => {
  it("returns the owner's image as WebP with no-store and nosniff, without embedded metadata", async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const a = await loginAs(ctx, alice);
    await a.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-01', body: 'x', weather: 'sunny', image: await makeJpegWithGps() }));
    const res = await a.get('/api/v1/me/diaries/2026-11-01/image');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/webp');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const image = Buffer.from(await res.arrayBuffer());
    expect((await sharp(image).metadata()).exif).toBeUndefined();
    expect(image.includes(Buffer.from('TestCamera'))).toBe(false);
  });

  it("never returns a followed user's image, with the same 404 as a missing diary", async () => {
    const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
    const bob = await createUser(ctx, { handle: 'bobby' });
    await follow(ctx, bob, alice);
    const a = await loginAs(ctx, alice);
    await a.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-01', body: 'x', weather: 'sunny' }));
    const b = await loginAs(ctx, bob);
    // 閲覧用のエンドポイントでは見られるが、共有用のエンドポイントは本人の絵日記しか返さない
    expect((await b.get('/api/v1/users/alice/diaries/2026-11-01/image')).status).toBe(200);
    const forbidden = await b.get('/api/v1/me/diaries/2026-11-01/image');
    const missing = await b.get('/api/v1/me/diaries/2026-10-01/image');
    expect(forbidden.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await forbidden.text()).toBe(await missing.text());
  });

  it('returns 404 for invalid dates', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const a = await loginAs(ctx, alice);
    const missing = await (await a.get('/api/v1/me/diaries/2026-10-01/image')).text();
    for (const date of ['2026-13-01', 'abc']) {
      const res = await a.get(`/api/v1/me/diaries/${date}/image`);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe(missing);
    }
  });

  it('returns 404 after the diary is deleted', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const a = await loginAs(ctx, alice);
    await a.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-01', body: 'x', weather: 'sunny' }));
    expect((await a.get('/api/v1/me/diaries/2026-11-01/image')).status).toBe(200);
    expect((await a.delete('/api/v1/me/diaries/2026-11-01')).status).toBe(204);
    expect((await a.get('/api/v1/me/diaries/2026-11-01/image')).status).toBe(404);
  });

  it('requires a session', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const a = await loginAs(ctx, alice);
    await a.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-01', body: 'x', weather: 'sunny' }));
    expect((await ctx.client().get('/api/v1/me/diaries/2026-11-01/image')).status).toBe(401);
  });
});
