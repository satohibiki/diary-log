// 010: お気に入りの登録・解除(PUT /me/diaries/:date/favorite)。contracts/api.md、research.md §4・§7、plan.md T3・T6・T9・T10
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary, readImage, readStored } from '../../src/diaries/repository.ts';
import { aad } from '../../src/platform/crypto.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

// updated_at と imageUrl の比較が同じミリ秒で終わって誤判定しないように、now は呼ばれるたびに 1 秒進める(監査 L4)
let tick = 0;
const BASE = Date.UTC(2026, 10, 7, 3, 0, 0);
const ctx = buildTestContext({ now: () => new Date(BASE + tick++ * 1000) });
beforeEach(async () => {
  await resetDb();
  tick = 0;
});
afterAll(closeDb);

const favorite = (client: TestClient, date: string, value: boolean) =>
  client.put(`/api/v1/me/diaries/${date}/favorite`, { favorite: value });

const viewDiary = async (client: TestClient, handle: string, date: string) => {
  const res = await client.get(`/api/v1/users/${handle}/diaries/${date}`);
  expect(res.status).toBe(200);
  return (await res.json()) as { favorite: boolean; body: string; style: string; weather: string | null; imageUrl: string | null };
};

const rowOf = async (userId: string, date: string) => {
  const rows = await ctx.deps.db.select().from(diaries).where(eq(diaries.userId, userId));
  const row = rows.find((r) => r.diaryDate === date);
  if (!row) throw new Error('行がありません');
  return row;
};

async function setup() {
  const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const bob = await createUser(ctx, { handle: 'bobby' });
  return { alice, bob, a: await loginAs(ctx, alice), b: await loginAs(ctx, bob) };
}

const createStyled = async (client: TestClient, style: 'picture' | 'text' | 'line', date: string) => {
  const res = await client.postForm(
    '/api/v1/me/diaries',
    await diaryForm({
      date,
      style,
      body: `${style}の ぶん`,
      ...(style === 'line' ? {} : { weather: 'cloudy' }),
      ...(style === 'picture' ? {} : { image: null }),
    }),
  );
  expect(res.status).toBe(201);
};

describe('PUT /me/diaries/:date/favorite', () => {
  it('registers and unregisters a favorite', async () => {
    const { a } = await setup();
    await createDiary(a, '2026-11-01');
    expect((await viewDiary(a, 'alice', '2026-11-01')).favorite).toBe(false);

    const on = await favorite(a, '2026-11-01', true);
    expect(on.status).toBe(200);
    expect(on.headers.get('cache-control')).toBe('no-store');
    expect(await on.json()).toEqual({ favorite: true });
    expect((await viewDiary(a, 'alice', '2026-11-01')).favorite).toBe(true);

    const off = await favorite(a, '2026-11-01', false);
    expect(off.status).toBe(200);
    expect(await off.json()).toEqual({ favorite: false });
    expect((await viewDiary(a, 'alice', '2026-11-01')).favorite).toBe(false);
  });

  it('is idempotent and writes nothing when the state does not change', async () => {
    const { alice, a } = await setup();
    await createDiary(a, '2026-11-01');
    const initial = await rowOf(alice.id, '2026-11-01');

    // 未登録を解除
    expect(await (await favorite(a, '2026-11-01', false)).json()).toEqual({ favorite: false });
    const afterOff = await rowOf(alice.id, '2026-11-01');
    expect(afterOff.updatedAt.getTime()).toBe(initial.updatedAt.getTime());
    expect(afterOff.contentEnc.equals(initial.contentEnc)).toBe(true);

    await favorite(a, '2026-11-01', true);
    const registered = await rowOf(alice.id, '2026-11-01');
    // 登録済みを登録
    const again = await favorite(a, '2026-11-01', true);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ favorite: true });
    const afterOn = await rowOf(alice.id, '2026-11-01');
    expect(afterOn.updatedAt.getTime()).toBe(registered.updatedAt.getTime());
    expect(afterOn.contentEnc.equals(registered.contentEnc)).toBe(true);
  });

  it.each(['picture', 'text', 'line'] as const)(
    'reseals the content without touching updated_at, imageUrl or the content for a %s diary (T3、FR-007)',
    async (style) => {
      const { alice, a } = await setup();
      await createStyled(a, style, '2026-11-01');
      const before = await rowOf(alice.id, '2026-11-01');
      const viewBefore = await viewDiary(a, 'alice', '2026-11-01');
      const imageBefore = style === 'picture' ? readImage(ctx.deps, before) : null;

      for (const value of [true, false]) {
        const stateBefore = await rowOf(alice.id, '2026-11-01');
        expect((await favorite(a, '2026-11-01', value)).status).toBe(200);
        const after = await rowOf(alice.id, '2026-11-01');
        // 状態が変わったので暗号文は封印し直される。updated_at は変わらない
        expect(after.contentEnc.equals(stateBefore.contentEnc)).toBe(false);
        expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
        const viewAfter = await viewDiary(a, 'alice', '2026-11-01');
        expect(viewAfter).toEqual({ ...viewBefore, favorite: value });
        expect(viewAfter.imageUrl).toBe(viewBefore.imageUrl);
        // 本人の内容は元と同じ
        expect(readStored(ctx.deps, after).content).toEqual(readStored(ctx.deps, before).content);
        if (imageBefore) {
          expect(readImage(ctx.deps, after).equals(imageBefore)).toBe(true);
          const served = await a.get(`/api/v1/users/alice/diaries/2026-11-01/image`);
          expect(Buffer.from(await served.arrayBuffer()).equals(imageBefore)).toBe(true);
        } else {
          expect(after.imageEnc).toBeNull();
        }
      }
    },
  );

  it('changes updated_at and imageUrl on edit, unlike on favorite (T3)', async () => {
    const { a } = await setup();
    await createDiary(a, '2026-11-01');
    const before = await viewDiary(a, 'alice', '2026-11-01');
    await favorite(a, '2026-11-01', true);
    expect((await viewDiary(a, 'alice', '2026-11-01')).imageUrl).toBe(before.imageUrl);
    const edited = await a.putForm('/api/v1/me/diaries/2026-11-01', await diaryForm({ body: 'かきなおし', weather: 'rainy', image: null }));
    expect(edited.status).toBe(200);
    const after = await viewDiary(a, 'alice', '2026-11-01');
    expect(after.imageUrl).not.toBe(before.imageUrl);
  });

  it('keeps the same imageUrl seen by an approved follower (T3)', async () => {
    const { alice, a } = await setup();
    const carol = await createUser(ctx, { handle: 'carol' });
    await follow(ctx, carol, alice);
    const c = await loginAs(ctx, carol);
    await createDiary(a, '2026-11-01');
    const before = await viewDiary(c, 'alice', '2026-11-01');
    await favorite(a, '2026-11-01', true);
    const after = await viewDiary(c, 'alice', '2026-11-01');
    expect(after.imageUrl).toBe(before.imageUrl);
    expect(after.favorite).toBe(true);
  });

  it('reseals a pre-008 row in the current format with the same content and image', async () => {
    const { alice, a } = await setup();
    const id = randomUUID();
    const image = await makeImage('webp');
    const content = ctx.deps.cipher.encrypt(Buffer.from(JSON.stringify({ body: 'むかし', weather: 'rainy' })), aad('diary.content', id));
    await ctx.deps.db.insert(diaries).values({
      id,
      userId: alice.id,
      diaryDate: '2026-11-01',
      contentEnc: content.ciphertext,
      imageEnc: ctx.deps.cipher.encrypt(image, aad('diary.image', id)).ciphertext,
      keyVersion: content.keyVersion,
    });
    expect((await favorite(a, '2026-11-01', true)).status).toBe(200);
    const row = await rowOf(alice.id, '2026-11-01');
    const json = JSON.parse(ctx.deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.content', id)).toString('utf8')) as unknown;
    expect(json).toEqual({ style: 'picture', body: 'むかし', weather: 'rainy', favorite: 1, tags: [], draft: 0 });
    expect(readImage(ctx.deps, row).equals(image)).toBe(true);
  });

  describe('validation and not found (T6、T9)', () => {
    it.each([
      ['an empty object', {}],
      ['a string value', { favorite: 'true' }],
      ['a number value', { favorite: 1 }],
      ['an extra key', { favorite: true, extra: 1 }],
    ])('rejects %s with 422 favorite / invalid', async (_name, body) => {
      const { a } = await setup();
      await createDiary(a, '2026-11-01');
      const res = await a.put('/api/v1/me/diaries/2026-11-01/favorite', body);
      expect(res.status).toBe(422);
      expect(((await res.json()) as { errors: unknown }).errors).toEqual([{ field: 'favorite', code: 'invalid' }]);
      expect((await viewDiary(a, 'alice', '2026-11-01')).favorite).toBe(false);
    });

    it('checks the body before the existence of the diary', async () => {
      const { a } = await setup();
      const res = await a.put('/api/v1/me/diaries/2026-10-01/favorite', {});
      expect(res.status).toBe(422);
    });

    it('returns the identical 404 for a missing, a deleted and a malformed date', async () => {
      const { a } = await setup();
      await createDiary(a, '2026-11-01');
      await a.delete('/api/v1/me/diaries/2026-11-01');
      const responses = await Promise.all(
        ['2026-10-01', '2026-11-01', 'not-a-date'].map(async (date) => {
          const res = await favorite(a, date, true);
          return { status: res.status, type: res.headers.get('content-type'), body: await res.text() };
        }),
      );
      for (const r of responses) expect(r.status).toBe(404);
      expect(new Set(responses.map((r) => JSON.stringify(r))).size).toBe(1);
    });

    it('does not touch another user’s favorite and returns the same 404 (FR-003a)', async () => {
      const { alice, a, b } = await setup();
      await createDiary(a, '2026-11-01');
      await favorite(a, '2026-11-01', true);
      const mine = await rowOf(alice.id, '2026-11-01');

      const other = await favorite(b, '2026-11-01', false);
      const missing = await favorite(b, '2026-10-01', false);
      expect(other.status).toBe(404);
      expect({ status: other.status, type: other.headers.get('content-type'), body: await other.text() }).toEqual({
        status: missing.status,
        type: missing.headers.get('content-type'),
        body: await missing.text(),
      });
      const after = await rowOf(alice.id, '2026-11-01');
      expect(after.contentEnc.equals(mine.contentEnc)).toBe(true);
      expect((await viewDiary(a, 'alice', '2026-11-01')).favorite).toBe(true);
    });

    it('returns the same status and headers for register and unregister (T6)', async () => {
      const { a } = await setup();
      await createDiary(a, '2026-11-01');
      const on = await favorite(a, '2026-11-01', true);
      const off = await favorite(a, '2026-11-01', false);
      expect(on.status).toBe(off.status);
      for (const name of ['content-type', 'cache-control']) expect(on.headers.get(name)).toBe(off.headers.get(name));
    });

    it('requires a login', async () => {
      const { a } = await setup();
      await createDiary(a, '2026-11-01');
      const res = await ctx.client().put('/api/v1/me/diaries/2026-11-01/favorite', { favorite: true });
      expect(res.status).toBe(401);
    });
  });

  describe('edits keep the favorite (FR-008)', () => {
    it('keeps it when the body or the style changes', async () => {
      const { a } = await setup();
      await createDiary(a, '2026-11-01');
      await favorite(a, '2026-11-01', true);

      const body = await a.putForm('/api/v1/me/diaries/2026-11-01', await diaryForm({ body: 'かえた', weather: 'rainy', image: null }));
      expect(((await body.json()) as { favorite: boolean }).favorite).toBe(true);

      const style = await a.putForm(
        '/api/v1/me/diaries/2026-11-01',
        await diaryForm({ style: 'text', body: 'てきすとに', weather: 'sunny', image: null, discardImage: 'true' }),
      );
      expect(style.status).toBe(200);
      expect(((await style.json()) as { favorite: boolean }).favorite).toBe(true);
      expect((await viewDiary(a, 'alice', '2026-11-01')).favorite).toBe(true);
    });

    it('keeps it when the visibility changes', async () => {
      const { a } = await setup();
      await createDiary(a, '2026-11-01');
      await favorite(a, '2026-11-01', true);
      expect((await a.patch('/api/v1/me', { visibility: 'private' })).status).toBe(200);
      expect((await a.patch('/api/v1/me', { visibility: 'public' })).status).toBe(200);
      expect((await viewDiary(a, 'alice', '2026-11-01')).favorite).toBe(true);
    });
  });

  describe('concurrency (T10)', () => {
    it('keeps both the edit and the favorite when sent at the same time', async () => {
      const { a } = await setup();
      for (let i = 0; i < 20; i++) {
        const date = `2026-10-${String(i + 1).padStart(2, '0')}`;
        await createDiary(a, date, 'もとの ぶん');
        const form = await diaryForm({ body: `へんしゅう${String(i)}`, weather: 'rainy', image: null });
        const [edit, fav] = await Promise.all([a.putForm(`/api/v1/me/diaries/${date}`, form), favorite(a, date, true)]);
        expect(edit.status).toBe(200);
        expect(fav.status).toBe(200);
        const view = await viewDiary(a, 'alice', date);
        expect(view.favorite).toBe(true);
        expect(view.body).toBe(`へんしゅう${String(i)}`);
      }
    });

    it('never errors and ends in one of the two states for simultaneous register and unregister', async () => {
      const { alice, a } = await setup();
      await createDiary(a, '2026-11-01');
      const original = readStored(ctx.deps, await rowOf(alice.id, '2026-11-01')).content;
      const image = readImage(ctx.deps, await rowOf(alice.id, '2026-11-01'));
      for (let i = 0; i < 20; i++) {
        const [x, y] = await Promise.all([favorite(a, '2026-11-01', true), favorite(a, '2026-11-01', false)]);
        expect(x.status).toBe(200);
        expect(y.status).toBe(200);
        const row = await rowOf(alice.id, '2026-11-01');
        expect(typeof readStored(ctx.deps, row).favorite).toBe('boolean');
        expect(readStored(ctx.deps, row).content).toEqual(original);
        expect(readImage(ctx.deps, row).equals(image)).toBe(true);
      }
    });
  });
});

type FavoritePage = { items: { date: string; favorite: boolean; tags: string[]; body: string }[]; nextCursor: string | null };

const favoritesPage = async (client: TestClient, query = '') => {
  const res = await client.get(`/api/v1/me/favorites${query}`);
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return (await res.json()) as FavoritePage;
};

describe('GET /me/favorites (US2)', () => {
  it('lists only my favorite diaries, newest first, never other users’ (SC-002)', async () => {
    const { alice, bob, a, b } = await setup();
    await follow(ctx, bob, alice);
    for (const date of ['2026-11-01', '2026-11-02', '2026-11-03']) await createDiary(a, date, `a${date}`);
    await createDiary(b, '2026-11-02', 'bobの にっき');
    await favorite(a, '2026-11-01', true);
    await favorite(a, '2026-11-03', true);
    await favorite(b, '2026-11-02', true);

    const mine = await favoritesPage(a);
    expect(mine.items.map((d) => d.date)).toEqual(['2026-11-03', '2026-11-01']);
    expect(mine.items.every((d) => d.favorite)).toBe(true);
    expect(mine.nextCursor).toBeNull();
    // 承認済みでフォローしている相手(alice)のお気に入りは、bob の一覧に入らない
    expect((await favoritesPage(b)).items.map((d) => d.body)).toEqual(['bobの にっき']);
  });

  it('returns only items and nextCursor (no counts)', async () => {
    const { a } = await setup();
    await createDiary(a, '2026-11-01');
    await favorite(a, '2026-11-01', true);
    expect(Object.keys(await favoritesPage(a)).sort()).toEqual(['items', 'nextCursor']);
  });

  it('includes tags on every item (022)', async () => {
    const { a } = await setup();
    await createDiary(a, '2026-11-01');
    await createDiary(a, '2026-11-02');
    await favorite(a, '2026-11-01', true);
    await favorite(a, '2026-11-02', true);
    const page = await favoritesPage(a);
    expect(page.items).toHaveLength(2);
    for (const item of page.items) expect(item.tags).toEqual([]);
  });

  it('returns an empty page when there are no favorites', async () => {
    const { a } = await setup();
    await createDiary(a, '2026-11-01');
    expect(await favoritesPage(a)).toEqual({ items: [], nextCursor: null });
  });

  it('follows the cursor across the scan batches of 100 without gaps or duplicates', async () => {
    const { alice, a } = await setup();
    const start = Date.UTC(2026, 0, 1);
    const dates = Array.from({ length: 230 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
    // お気に入りは古い側に散らばらせる(新しい側の100件の走査には1件も入らない)
    const favoriteIndexes = new Set([0, 3, 60, 120, 129, 130]);
    for (const [i, date] of dates.entries()) {
      await insertDiary(ctx.deps, alice.id, date, { content: { style: 'line', body: `d${String(i)}` }, image: null }, favoriteIndexes.has(i), []);
    }
    const expected = [...favoriteIndexes].sort((x, y) => y - x).map((i) => dates[i]);

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 20; guard++) {
      const page: FavoritePage = await favoritesPage(a, `?limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...page.items.map((d) => d.date));
      cursor = page.nextCursor;
      if (cursor === null) break;
    }
    expect(seen).toEqual(expected);
    expect(cursor).toBeNull();
  });

  it('rejects an invalid cursor and a too large limit with 422, and requires a login', async () => {
    const { a } = await setup();
    const bad = await a.get('/api/v1/me/favorites?cursor=xxxx');
    expect(bad.status).toBe(422);
    expect(((await bad.json()) as { errors: unknown }).errors).toEqual([{ field: 'cursor', code: 'invalid' }]);
    expect((await a.get('/api/v1/me/favorites?limit=51')).status).toBe(422);
    expect((await ctx.client().get('/api/v1/me/favorites')).status).toBe(401);
  });

  it('drops unregistered and deleted diaries from the list (US2-4、US2-5)', async () => {
    const { a } = await setup();
    await createDiary(a, '2026-11-01');
    await createDiary(a, '2026-11-02');
    await favorite(a, '2026-11-01', true);
    await favorite(a, '2026-11-02', true);
    expect((await favoritesPage(a)).items).toHaveLength(2);
    await favorite(a, '2026-11-01', false);
    await a.delete('/api/v1/me/diaries/2026-11-02');
    expect(await favoritesPage(a)).toEqual({ items: [], nextCursor: null });
  });
});
