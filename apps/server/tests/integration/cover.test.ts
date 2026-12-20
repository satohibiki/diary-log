// 035 contracts/api.md: GET/PUT /me/cover。FR-002、FR-014、FR-020、plan T3・T5・T6
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { CoverDecoration } from '@diary/shared';
import { loadCover } from '../../src/cover/repository.ts';
import { buildTestContext, ORIGIN, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createUser, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

const text = (t: string, over: Record<string, unknown> = {}) => ({ kind: 'text', text: t, x: 0.5, y: 0.5, size: 0.12, ...over });
const sample: CoverDecoration[] = [
  { kind: 'text', text: '2027年の日記', x: 0.123456789, y: 0.3, size: 0.12 },
  { kind: 'emoji', text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
];

async function alice() {
  const user = await createUser(ctx, { handle: 'alice' });
  return { user, client: await loginAs(ctx, user) };
}

type Problem = { errors?: { field: string; code: string }[] };
const problemOf = async (res: Response) => ((await res.json()) as Problem).errors;

/** JSON でない本文など、そのままの文字列を送る */
async function putRaw(client: TestClient, body: string) {
  const cookie = [...client.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  return ctx.app.request('https://localhost/api/v1/me/cover', {
    method: 'PUT',
    headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' },
    body,
  });
}

describe('GET /me/cover', () => {
  it('returns { decorations: [] } when there are none', async () => {
    const { client } = await alice();
    const res = await client.get('/api/v1/me/cover');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ decorations: [] });
  });

  it('requires a login', async () => {
    const res = await ctx.client().get('/api/v1/me/cover');
    expect(res.status).toBe(401);
    expect((await ctx.client().put('/api/v1/me/cover', { decorations: [] })).status).toBe(401);
  });
});

describe('PUT /me/cover', () => {
  it('saves and returns the same values and order, without rounding', async () => {
    const { client, user } = await alice();
    const res = await client.put('/api/v1/me/cover', { decorations: sample });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ decorations: sample });
    expect(await (await client.get('/api/v1/me/cover')).json()).toEqual({ decorations: sample });
    expect(await loadCover(ctx.deps, user.id, 'front')).toEqual(sample);
  });

  it('replaces the whole set: the later save stays, and 0 decorations clears it', async () => {
    const { client } = await alice();
    await client.put('/api/v1/me/cover', { decorations: sample });
    await client.put('/api/v1/me/cover', { decorations: sample.slice(1) });
    expect(await (await client.get('/api/v1/me/cover')).json()).toEqual({ decorations: sample.slice(1) });
    expect((await client.put('/api/v1/me/cover', { decorations: [] })).status).toBe(200);
    expect(await (await client.get('/api/v1/me/cover')).json()).toEqual({ decorations: [] });
  });

  describe('422 saves nothing', () => {
    const cases: [string, unknown, { field: string; code: string }[]][] = [
      ['no decorations key', {}, [{ field: 'decorations', code: 'invalid' }]],
      ['unknown top-level key', { decorations: [], extra: 1 }, [{ field: 'decorations', code: 'invalid' }]],
      ['not an array', { decorations: 'x' }, [{ field: 'decorations', code: 'invalid' }]],
      ['21 decorations', { decorations: Array.from({ length: 21 }, () => text('あ')) }, [{ field: 'decorations', code: 'too_many' }]],
      ['x out of range', { decorations: [text('あ'), text('あ', { x: 1.5 })] }, [{ field: 'decorations.1.x', code: 'out_of_range' }]],
      ['size out of range', { decorations: [text('あ', { size: 0.01 })] }, [{ field: 'decorations.0.size', code: 'out_of_range' }]],
      ['51 graphemes', { decorations: [text('あ'.repeat(51))] }, [{ field: 'decorations.0.text', code: 'too_long' }]],
      ['blank text', { decorations: [text('   ')] }, [{ field: 'decorations.0.text', code: 'empty' }]],
      ['line break', { decorations: [text('a\nb')] }, [{ field: 'decorations.0.text', code: 'invalid_char' }]],
      ['two emoji', { decorations: [text('🌸🌸', { kind: 'emoji' })] }, [{ field: 'decorations.0.text', code: 'not_single_emoji' }]],
      ['unknown decoration key', { decorations: [text('あ', { color: 'red' })] }, [{ field: 'decorations.0.color', code: 'invalid' }]],
      ['unknown kind', { decorations: [text('あ', { kind: 'image' })] }, [{ field: 'decorations.0.kind', code: 'invalid' }]],
    ];
    it.each(cases)('%s', async (_name, body, expected) => {
      const { client, user } = await alice();
      await client.put('/api/v1/me/cover', { decorations: sample });
      const res = await client.put('/api/v1/me/cover', body);
      expect(res.status).toBe(422);
      expect(await problemOf(res)).toEqual(expected);
      // 何も保存されない(前の値のまま)
      expect(await loadCover(ctx.deps, user.id, 'front')).toEqual(sample);
    });

    it('not JSON', async () => {
      const { client, user } = await alice();
      const res = await putRaw(client, '{not json');
      expect(res.status).toBe(422);
      expect(await problemOf(res)).toEqual([{ field: 'decorations', code: 'invalid' }]);
      expect(await loadCover(ctx.deps, user.id, 'front')).toEqual([]);
    });

    it('a body over 64 KiB is too_large', async () => {
      const { client, user } = await alice();
      const res = await putRaw(client, JSON.stringify({ decorations: [], pad: 'a'.repeat(65 * 1024) }));
      expect(res.status).toBe(422);
      expect(await problemOf(res)).toEqual([{ field: 'decorations', code: 'too_large' }]);
      expect(await loadCover(ctx.deps, user.id, 'front')).toEqual([]);
    });

    it('does not echo the decoration values in the response', async () => {
      const { client } = await alice();
      const res = await client.put('/api/v1/me/cover', { decorations: [text('ひみつの文字ひみつ'.repeat(20), { x: 9 })] });
      expect(res.status).toBe(422);
      expect(await res.text()).not.toContain('ひみつ');
    });
  });
});

describe('no write route for other users (FR-002)', () => {
  it.each(['PUT', 'POST', 'DELETE'])('%s /users/<other>/cover is 404 and changes nothing', async (method) => {
    const a = await alice();
    const bob = await createUser(ctx, { handle: 'bobby' });
    const bobClient = await loginAs(ctx, bob);
    await bobClient.put('/api/v1/me/cover', { decorations: sample });
    const res = await a.client.request(method, '/api/v1/users/bobby/cover', { json: { decorations: [] } });
    expect(res.status).toBe(404);
    expect(await loadCover(ctx.deps, bob.id, 'front')).toEqual(sample);
  });
});

// 038 contracts/api.md: GET/PUT /me/back-cover。FR-005、FR-002(規則は表紙と同じ定義)、plan T3・T6・T7
describe('GET/PUT /me/back-cover (038)', () => {
  const PATH = '/api/v1/me/back-cover';
  const backSample: CoverDecoration[] = [
    { kind: 'text', text: 'おしまい', x: 0.123456789, y: 0.8, size: 0.12 },
    { kind: 'emoji', text: '🌙', x: 0.7, y: 0.1, size: 0.2 },
  ];

  async function putBackRaw(client: TestClient, body: string) {
    const cookie = [...client.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    return ctx.app.request(`https://localhost${PATH}`, {
      method: 'PUT',
      headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' },
      body,
    });
  }

  it('requires a login', async () => {
    expect((await ctx.client().get(PATH)).status).toBe(401);
    expect((await ctx.client().put(PATH, { decorations: [] })).status).toBe(401);
  });

  it('returns { decorations: [] } when there are none', async () => {
    const { client } = await alice();
    const res = await client.get(PATH);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ decorations: [] });
  });

  it('saves and returns the same values and order, without rounding', async () => {
    const { client, user } = await alice();
    const res = await client.put(PATH, { decorations: backSample });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ decorations: backSample });
    expect(await (await client.get(PATH)).json()).toEqual({ decorations: backSample });
    expect(await loadCover(ctx.deps, user.id, 'back')).toEqual(backSample);
    expect(await loadCover(ctx.deps, user.id, 'front')).toEqual([]);
  });

  describe('422 saves nothing, with the same codes as /me/cover', () => {
    const cases: [string, unknown, { field: string; code: string }[]][] = [
      ['no decorations key', {}, [{ field: 'decorations', code: 'invalid' }]],
      ['unknown top-level key', { decorations: [], extra: 1 }, [{ field: 'decorations', code: 'invalid' }]],
      ['not an array', { decorations: 'x' }, [{ field: 'decorations', code: 'invalid' }]],
      ['21 decorations', { decorations: Array.from({ length: 21 }, () => text('あ')) }, [{ field: 'decorations', code: 'too_many' }]],
      ['x out of range', { decorations: [text('あ'), text('あ', { x: 1.5 })] }, [{ field: 'decorations.1.x', code: 'out_of_range' }]],
      ['NaN-like string x', { decorations: [text('あ', { x: 'NaN' })] }, [{ field: 'decorations.0.x', code: 'out_of_range' }]],
      ['size out of range', { decorations: [text('あ', { size: 0.01 })] }, [{ field: 'decorations.0.size', code: 'out_of_range' }]],
      ['51 graphemes', { decorations: [text('あ'.repeat(51))] }, [{ field: 'decorations.0.text', code: 'too_long' }]],
      ['blank text', { decorations: [text('   ')] }, [{ field: 'decorations.0.text', code: 'empty' }]],
      ['unknown decoration key', { decorations: [text('あ', { color: 'red' })] }, [{ field: 'decorations.0.color', code: 'invalid' }]],
    ];
    it.each(cases)('%s', async (_name, body, expected) => {
      const { client, user } = await alice();
      await client.put(PATH, { decorations: backSample });
      const res = await client.put(PATH, body);
      expect(res.status).toBe(422);
      expect(await problemOf(res)).toEqual(expected);
      expect(await loadCover(ctx.deps, user.id, 'back')).toEqual(backSample);
    });

    it('not JSON', async () => {
      const { client, user } = await alice();
      const res = await putBackRaw(client, '{not json');
      expect(res.status).toBe(422);
      expect(await problemOf(res)).toEqual([{ field: 'decorations', code: 'invalid' }]);
      expect(await loadCover(ctx.deps, user.id, 'back')).toEqual([]);
    });

    it('a body over 64 KiB is too_large', async () => {
      const { client, user } = await alice();
      const res = await putBackRaw(client, JSON.stringify({ decorations: [], pad: 'a'.repeat(65 * 1024) }));
      expect(res.status).toBe(422);
      expect(await problemOf(res)).toEqual([{ field: 'decorations', code: 'too_large' }]);
      expect(await loadCover(ctx.deps, user.id, 'back')).toEqual([]);
    });

    it('does not echo the decoration values in the response', async () => {
      const { client } = await alice();
      const res = await client.put(PATH, { decorations: [text('ひみつの文字ひみつ'.repeat(20), { x: 9 })] });
      expect(res.status).toBe(422);
      expect(await res.text()).not.toContain('ひみつ');
    });
  });

  it.each(['PUT', 'POST', 'DELETE'])('%s /users/<other>/back-cover is 404 and changes nothing (FR-005)', async (method) => {
    const a = await alice();
    const bob = await createUser(ctx, { handle: 'bobby' });
    const bobClient = await loginAs(ctx, bob);
    await bobClient.put(PATH, { decorations: backSample });
    const res = await a.client.request(method, '/api/v1/users/bobby/back-cover', { json: { decorations: [] } });
    expect(res.status).toBe(404);
    expect(await loadCover(ctx.deps, bob.id, 'back')).toEqual(backSample);
  });
});

// 038 FR-003・FR-004・SC-005: 表紙と裏表紙は互いに影響しない。Phase 2 の行の分離で既に満たされるため、書いた時点で通る
describe('front and back covers are independent (038)', () => {
  const twenty = (label: string): CoverDecoration[] => Array.from({ length: 20 }, (_, i) => ({ kind: 'text', text: `${label}${String(i)}`, x: 0.5, y: 0.5, size: 0.12 }));

  it('accepts 20 on each side but 21 on the back is 422 even when the front holds 20', async () => {
    const { client, user } = await alice();
    expect((await client.put('/api/v1/me/cover', { decorations: twenty('表') })).status).toBe(200);
    expect((await client.put('/api/v1/me/back-cover', { decorations: twenty('裏') })).status).toBe(200);
    const res = await client.put('/api/v1/me/back-cover', { decorations: [...twenty('裏'), text('あ')] });
    expect(res.status).toBe(422);
    expect(await problemOf(res)).toEqual([{ field: 'decorations', code: 'too_many' }]);
    expect(await loadCover(ctx.deps, user.id, 'front')).toEqual(twenty('表'));
    expect(await loadCover(ctx.deps, user.id, 'back')).toEqual(twenty('裏'));
  });

  it('clearing one side leaves the other, in both directions', async () => {
    const { client } = await alice();
    await client.put('/api/v1/me/cover', { decorations: sample });
    await client.put('/api/v1/me/back-cover', { decorations: sample.slice(1) });
    await client.put('/api/v1/me/back-cover', { decorations: [] });
    expect(await (await client.get('/api/v1/me/cover')).json()).toEqual({ decorations: sample });
    await client.put('/api/v1/me/back-cover', { decorations: sample.slice(1) });
    await client.put('/api/v1/me/cover', { decorations: [] });
    expect(await (await client.get('/api/v1/me/back-cover')).json()).toEqual({ decorations: sample.slice(1) });
  });

  it('rewriting one side never changes the other', async () => {
    const { client } = await alice();
    await client.put('/api/v1/me/back-cover', { decorations: sample });
    await client.put('/api/v1/me/cover', { decorations: sample.slice(1) });
    expect(await (await client.get('/api/v1/me/back-cover')).json()).toEqual({ decorations: sample });
    expect(await (await client.get('/api/v1/me/cover')).json()).toEqual({ decorations: sample.slice(1) });
  });

  it('keeps both when the two sides are saved at the same time, and the later save of the same side wins', async () => {
    const { client, user } = await alice();
    const [a, b] = await Promise.all([
      client.put('/api/v1/me/cover', { decorations: sample }),
      client.put('/api/v1/me/back-cover', { decorations: sample.slice(1) }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await loadCover(ctx.deps, user.id, 'front')).toEqual(sample);
    expect(await loadCover(ctx.deps, user.id, 'back')).toEqual(sample.slice(1));
    await client.put('/api/v1/me/back-cover', { decorations: sample });
    await client.put('/api/v1/me/back-cover', { decorations: sample.slice(1) });
    expect(await loadCover(ctx.deps, user.id, 'back')).toEqual(sample.slice(1));
  });
});
