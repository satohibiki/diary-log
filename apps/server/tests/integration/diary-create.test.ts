import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { createUser, loginAs } from '../helpers/users.ts';

let clock = new Date('2026-11-07T03:00:00Z');
const ctx = buildTestContext({ now: () => clock });
beforeEach(async () => {
  await resetDb();
  clock = new Date('2026-11-07T03:00:00Z');
});
afterAll(closeDb);

async function signedIn(handle = 'alice') {
  const user = await createUser(ctx, { handle, nickname: 'ありす' });
  return { user, client: await loginAs(ctx, user) };
}

describe('POST /me/diaries', () => {
  it('creates a diary and returns it', async () => {
    const { client } = await signedIn();
    const res = await client.postForm(
      '/api/v1/me/diaries',
      await diaryForm({ date: '2026-11-07', body: 'あさがおが さきました。', weather: 'sunny' }),
    );
    expect(res.status).toBe(201);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      date: '2026-11-07',
      body: 'あさがおが さきました。',
      weather: 'sunny',
      author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
    });
    expect(body.imageUrl).toMatch(/^\/api\/v1\/users\/alice\/diaries\/2026-11-07\/image/);
  });

  it('returns tags: [] for a new diary without tags (022)', async () => {
    const { client } = await signedIn();
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'あさ', weather: 'sunny' }));
    expect(res.status).toBe(201);
    expect(((await res.json()) as Record<string, unknown>).tags).toEqual([]);
  });

  it('returns favorite: false for a new diary (010)', async () => {
    const { client } = await signedIn();
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'あさ', weather: 'sunny' }));
    expect(res.status).toBe(201);
    expect(((await res.json()) as Record<string, unknown>).favorite).toBe(false);
  });

  // 010 FR-010: インポート用の任意の項目 favorite
  it('creates a favorite diary when favorite=true is sent, and not otherwise', async () => {
    const { client } = await signedIn();
    const form = await diaryForm({ date: '2026-11-05', body: 'あさ', weather: 'sunny' });
    form.set('favorite', 'true');
    const on = await client.postForm('/api/v1/me/diaries', form);
    expect(on.status).toBe(201);
    expect(((await on.json()) as { favorite: boolean }).favorite).toBe(true);
    const off = await diaryForm({ date: '2026-11-06', body: 'ひる', weather: 'sunny' });
    off.set('favorite', 'false');
    expect(((await (await client.postForm('/api/v1/me/diaries', off)).json()) as { favorite: boolean }).favorite).toBe(false);
    expect(((await (await client.get('/api/v1/users/alice/diaries/2026-11-05')).json()) as { favorite: boolean }).favorite).toBe(true);
  });

  it.each([
    ['yes', 'yes'],
    ['1', '1'],
    ['TRUE', 'TRUE'],
    ['a file', new File(['true'], 'favorite.txt')],
  ])('rejects favorite=%s with 422 favorite / invalid, together with other errors', async (_name, value) => {
    const { client } = await signedIn();
    const form = await diaryForm({ date: '2026-11-05', body: '', weather: 'sunny' });
    form.set('favorite', value);
    const res = await client.postForm('/api/v1/me/diaries', form);
    expect(res.status).toBe(422);
    const errorList = ((await res.json()) as { errors: { field: string; code: string }[] }).errors;
    expect(errorList).toContainEqual({ field: 'favorite', code: 'invalid' });
    expect(errorList.length).toBeGreaterThan(1);
    expect((await client.get('/api/v1/users/alice/diaries/2026-11-05')).status).toBe(404);
  });

  it('does not change the favorite of an existing diary when the date already exists (409)', async () => {
    const { client } = await signedIn();
    await createDiary(client, '2026-11-05', 'さいしょ');
    await client.put('/api/v1/me/diaries/2026-11-05/favorite', { favorite: true });
    const form = await diaryForm({ date: '2026-11-05', body: 'にどめ', weather: 'sunny' });
    form.set('favorite', 'false');
    expect((await client.postForm('/api/v1/me/diaries', form)).status).toBe(409);
    const kept = (await (await client.get('/api/v1/users/alice/diaries/2026-11-05')).json()) as { favorite: boolean; body: string };
    expect(kept).toMatchObject({ favorite: true, body: 'さいしょ' });
  });

  it('can be read back by its owner with no-store', async () => {
    const { client } = await signedIn();
    await createDiary(client, '2026-11-01', 'きのうの にっき');
    const res = await client.get('/api/v1/users/alice/diaries/2026-11-01');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toMatchObject({ body: 'きのうの にっき' });
  });

  it.each([
    ['date', { body: 'a', weather: 'sunny' }],
    ['body', { date: '2026-11-07', weather: 'sunny' }],
    ['weather', { date: '2026-11-07', body: 'a' }],
  ])('requires %s', async (field, fields) => {
    const { client } = await signedIn();
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm(fields));
    expect(res.status).toBe(422);
    const body = (await res.json()) as { errors: { field: string }[] };
    expect(body.errors.map((e) => e.field)).toContain(field);
  });

  it('requires an image', async () => {
    const { client } = await signedIn();
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'a', weather: 'sunny', image: null }));
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ errors: [{ field: 'image' }] });
  });

  it('rejects more than 400 characters', async () => {
    const { client } = await signedIn();
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'あ'.repeat(401), weather: 'sunny' }));
    expect(res.status).toBe(422);
  });

  it('returns 409 for a second diary on the same date', async () => {
    const { client } = await signedIn();
    await createDiary(client, '2026-11-07');
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'b', weather: 'rainy' }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ type: 'diary-exists' });
  });

  it('accepts today in the earliest time zone (UTC+14) but rejects later dates', async () => {
    const { client } = await signedIn();
    clock = new Date('2026-11-07T10:30:00Z'); // UTC+14 では 2026-11-08 00:30
    expect((await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-08', body: 'a', weather: 'sunny' }))).status).toBe(201);
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-09', body: 'a', weather: 'sunny' }));
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ errors: [{ field: 'date', code: 'future' }] });
  });

  it('stores body, weather, and image only in encrypted form', async () => {
    const { client } = await signedIn();
    await createDiary(client, '2026-11-07', 'ひみつの ないよう です');
    const [row] = await ctx.deps.db.select().from(diaries);
    expect(row?.contentEnc.toString('latin1')).not.toContain('sunny');
    expect(Buffer.concat([row?.contentEnc ?? Buffer.alloc(0)]).includes(Buffer.from('ひみつ'))).toBe(false);
    expect(row?.imageEnc).toBeInstanceOf(Buffer);
    expect(row?.imageEnc?.subarray(0, 4).toString('latin1')).not.toBe('RIFF');
  });

  it('requires a full session', async () => {
    const res = await ctx.client().postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'a', weather: 'sunny' }));
    expect(res.status).toBe(401);
  });

  it('rejects files over 10MB with 413', async () => {
    const { client } = await signedIn();
    const res = await client.postForm(
      '/api/v1/me/diaries',
      await diaryForm({ date: '2026-11-07', body: 'a', weather: 'sunny', image: Buffer.alloc(10 * 1024 * 1024 + 10) }),
    );
    expect(res.status).toBe(413);
  });
});

// 008: スタイルごとの作成(contracts/api.md、FR-005、FR-007〜FR-010、FR-017)
describe('POST /me/diaries with styles', () => {
  type Problem = { type: string; errors: { field: string; code: string }[] };
  const post = async (client: Awaited<ReturnType<typeof signedIn>>['client'], fields: Parameters<typeof diaryForm>[0]) =>
    client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', ...fields }));

  it('creates a text diary without an image', async () => {
    const { client } = await signedIn();
    const res = await post(client, { style: 'text', body: 'てきすと', weather: 'cloudy', image: null });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ style: 'text', body: 'てきすと', weather: 'cloudy', imageUrl: null });
    const [row] = await ctx.deps.db.select().from(diaries);
    expect(row?.imageEnc).toBeNull();
  });

  it.each([undefined, ''])('creates a one line diary without weather (%j)', async (weather) => {
    const { client } = await signedIn();
    const res = await post(client, { style: 'line', body: 'いちぎょう', ...(weather === undefined ? {} : { weather }), image: null });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ style: 'line', weather: null, imageUrl: null });
  });

  it('accepts 50 graphemes and rejects 51 for a one line diary', async () => {
    const { client } = await signedIn();
    const tooLong = await post(client, { style: 'line', body: '👨‍👩‍👧‍👦'.repeat(51), image: null });
    expect(tooLong.status).toBe(422);
    expect(((await tooLong.json()) as Problem).errors).toContainEqual({ field: 'body', code: 'too_long' });
    expect((await post(client, { style: 'line', body: '👨‍👩‍👧‍👦'.repeat(50), image: null })).status).toBe(201);
  });

  it.each(['a\nb', 'a\r\nb'])('rejects line breaks in a one line diary (%j)', async (body) => {
    const { client } = await signedIn();
    const res = await post(client, { style: 'line', body, image: null });
    expect(res.status).toBe(422);
    expect(((await res.json()) as Problem).errors).toContainEqual({ field: 'body', code: 'line_break' });
  });

  it('requires weather for a text diary and an image for a picture diary', async () => {
    const { client } = await signedIn();
    const text = await post(client, { style: 'text', body: 'a', image: null });
    expect(text.status).toBe(422);
    expect(((await text.json()) as Problem).errors.map((e) => e.field)).toContain('weather');
    const picture = await post(client, { style: 'picture', body: 'a', weather: 'sunny', image: null });
    expect(picture.status).toBe(422);
    expect(((await picture.json()) as Problem).errors).toContainEqual({ field: 'image', code: 'required' });
  });

  it.each(['text', 'line'])('rejects an image for a %s diary without processing it (SC-005)', async (style) => {
    const { client } = await signedIn();
    // 壊れた画像: 処理されれば invalid-image になる
    const res = await post(client, { style, body: 'a', weather: 'sunny', image: Buffer.from('not an image') });
    expect(res.status).toBe(422);
    const problem = (await res.json()) as Problem;
    expect(problem.type).toContain('validation');
    expect(problem.errors).toContainEqual({ field: 'image', code: 'not_allowed' });
    expect(await ctx.deps.db.select().from(diaries)).toHaveLength(0);
  });

  it.each([null, 'photo'])('requires a known style (%j)', async (style) => {
    const { client } = await signedIn();
    const res = await post(client, { style, body: 'a', weather: 'sunny' });
    expect(res.status).toBe(422);
    expect(((await res.json()) as Problem).errors.map((e) => e.field)).toContain('style');
  });

  it('keeps one diary per date regardless of style (FR-010)', async () => {
    const { client, user } = await signedIn();
    await createDiary(client, '2026-11-07');
    const res = await post(client, { style: 'line', body: 'a', image: null });
    expect(res.status).toBe(409);
    expect(((await res.json()) as Problem).type).toContain('diary-exists');
    expect(await ctx.deps.db.select().from(diaries).where(eq(diaries.userId, user.id))).toHaveLength(1);
  });
});

