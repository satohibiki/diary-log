// 057: 下書きの作成・更新・公開・一覧(contracts/api.md)
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { insertDiary, readStored } from '../../src/diaries/repository.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { diaryForm } from '../helpers/diaries.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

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

type Client = Awaited<ReturnType<typeof signedIn>>['client'];

const sqlPublic = (id: string) => sql`UPDATE users SET visibility = 'public' WHERE id = ${id}`;
const errorsOf = async (res: Response) => ((await res.json()) as { errors: unknown }).errors;
const rowCount = async () => (await ctx.deps.db.select().from(diaries)).length;

/** 文章だけの絵日記スタイルの下書き(画像・天気なし)を作る */
const postDraft = async (client: Client, fields: Parameters<typeof diaryForm>[0] = {}) =>
  client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'かきかけ', image: null, draft: 'true', ...fields }));

describe('POST /me/diaries with draft (057 US1)', () => {
  it('creates a draft from only a body: no image, no weather (US1-1, US1-4)', async () => {
    const { client } = await signedIn();
    const res = await postDraft(client);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      date: '2026-11-07',
      draft: true,
      style: 'picture',
      body: 'かきかけ',
      imageUrl: null,
      weather: null,
      favorite: false,
      tags: [],
    });
  });

  it('creates a draft for the text and line styles without a weather, and with an empty body when a tag exists', async () => {
    const { client } = await signedIn();
    const text = await postDraft(client, { date: '2026-11-05', style: 'text' });
    expect(text.status).toBe(201);
    expect(await text.json()).toMatchObject({ draft: true, style: 'text', weather: null, imageUrl: null });
    const line = await postDraft(client, { date: '2026-11-06', style: 'line' });
    expect(line.status).toBe(201);
    const tagOnly = await postDraft(client, { date: '2026-11-04', body: '', tags: JSON.stringify(['たび']) });
    expect(tagOnly.status).toBe(201);
    expect(await tagOnly.json()).toMatchObject({ draft: true, body: '', tags: ['たび'] });
  });

  it('keeps an image sent with a picture draft', async () => {
    const { client } = await signedIn();
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: '', draft: 'true' }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { draft: boolean; imageUrl: string | null };
    expect(body.draft).toBe(true);
    expect(body.imageUrl).toMatch(/\/image\?v=/);
  });

  it('returns draft: false for a diary created without the draft field (unchanged behavior)', async () => {
    const { client } = await signedIn();
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'こうかい', weather: 'sunny' }));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ draft: false });
    const explicit = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-06', body: 'こうかい', weather: 'sunny', draft: 'false' }));
    expect(explicit.status).toBe(201);
    expect(await explicit.json()).toMatchObject({ draft: false });
  });

  it('rejects an empty draft with content/empty and stores nothing (US1-5)', async () => {
    const { client } = await signedIn();
    for (const fields of [{ body: '' }, { body: ' \n\u3000 ' }, { body: undefined }]) {
      const res = await postDraft(client, fields);
      expect(res.status).toBe(422);
      expect(await errorsOf(res)).toEqual([{ field: 'content', code: 'empty' }]);
    }
    expect(await rowCount()).toBe(0);
  });

  it('still validates the length, line breaks, future dates and tags like a published diary (US1-6)', async () => {
    const { client } = await signedIn();
    const long = await postDraft(client, { style: 'text', body: 'あ'.repeat(401) });
    expect(long.status).toBe(422);
    expect(await errorsOf(long)).toEqual([{ field: 'body', code: 'too_long' }]);
    const lineBreak = await postDraft(client, { style: 'line', body: 'a\nb' });
    expect(lineBreak.status).toBe(422);
    expect(await errorsOf(lineBreak)).toEqual([{ field: 'body', code: 'line_break' }]);
    const future = await postDraft(client, { date: '2026-11-30' });
    expect(future.status).toBe(422);
    expect(await errorsOf(future)).toEqual([{ field: 'date', code: 'future' }]);
    const badTag = await postDraft(client, { tags: JSON.stringify(['a b']) });
    expect(badTag.status).toBe(422);
    // 画像のないスタイルの画像は、下書きでも不可
    const image = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', style: 'text', body: 'ぶん', draft: 'true' }));
    expect(image.status).toBe(422);
    expect(await errorsOf(image)).toEqual([{ field: 'image', code: 'not_allowed' }]);
    expect(await rowCount()).toBe(0);
  });

  it('rejects an invalid draft value or a file with draft/invalid', async () => {
    const { client } = await signedIn();
    const yes = await postDraft(client, { draft: 'yes' });
    expect(yes.status).toBe(422);
    expect(await errorsOf(yes)).toEqual([{ field: 'draft', code: 'invalid' }]);
    const form = await diaryForm({ date: '2026-11-07', body: 'ぶん', image: null });
    form.set('draft', new Blob(['true']), 'draft.txt');
    const file = await client.postForm('/api/v1/me/diaries', form);
    expect(file.status).toBe(422);
    expect(await errorsOf(file)).toEqual([{ field: 'draft', code: 'invalid' }]);
    expect(await rowCount()).toBe(0);
  });

  it('answers 409 diary-exists when the date already has a draft or a published diary', async () => {
    const { client } = await signedIn();
    expect((await postDraft(client)).status).toBe(201);
    const second = await postDraft(client, { body: 'べつ' });
    expect(second.status).toBe(409);
    expect(((await second.json()) as { type: string }).type).toContain('diary-exists');
    const published = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'こうかい', weather: 'sunny' }));
    expect(published.status).toBe(409);
  });

  it('stores the draft state only inside the encrypted content', async () => {
    const { client } = await signedIn();
    await postDraft(client);
    const [row] = await ctx.deps.db.select().from(diaries).where(eq(diaries.diaryDate, '2026-11-07'));
    expect(row?.contentEnc.toString('latin1')).not.toContain('draft');
    expect(row?.imageEnc).toBeNull();
  });
});

const putDraftForm = (client: Client, date: string, fields: Parameters<typeof diaryForm>[0]) =>
  diaryForm({ date, image: null, ...fields }).then((form) => client.putForm(`/api/v1/me/diaries/${date}`, form));

describe('PUT /me/diaries/:date with draft (057 US2)', () => {
  it('keeps a draft a draft when draft=true, and it stays invisible to the follower (US2-3)', async () => {
    const { user, client } = await signedIn();
    const bob = await createUser(ctx, { handle: 'bobby' });
    await ctx.deps.db.execute(sqlPublic(user.id));
    await follow(ctx, bob, user);
    await postDraft(client);
    const res = await putDraftForm(client, '2026-11-07', { body: 'かきたした', draft: 'true' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ draft: true, body: 'かきたした' });
    const bobClient = await loginAs(ctx, bob);
    expect((await bobClient.get('/api/v1/users/alice/diaries/2026-11-07')).status).toBe(404);
  });

  it('publishes the draft when draft is omitted, with the same validation as 保存する (US2-2)', async () => {
    const { user, client } = await signedIn();
    const bob = await createUser(ctx, { handle: 'bobby' });
    await ctx.deps.db.execute(sqlPublic(user.id));
    await follow(ctx, bob, user);
    await postDraft(client);
    const missing = await putDraftForm(client, '2026-11-07', { body: 'かんせい' });
    expect(missing.status).toBe(422);
    const ok = await client.putForm('/api/v1/me/diaries/2026-11-07', await diaryForm({ date: '2026-11-07', body: 'かんせい', weather: 'sunny' }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ draft: false, body: 'かんせい' });
    const bobClient = await loginAs(ctx, bob);
    expect((await bobClient.get('/api/v1/users/alice/diaries/2026-11-07')).status).toBe(200);
  });

  it('refuses to turn a published diary back into a draft with 409 diary-published and writes nothing (FR-015a)', async () => {
    const { client } = await signedIn();
    const created = await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'こうかい', weather: 'sunny' }));
    expect(created.status).toBe(201);
    const [before] = await ctx.deps.db.select().from(diaries);
    const res = await putDraftForm(client, '2026-11-07', { body: 'かえる', weather: 'sunny', draft: 'true' });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { type: string }).type).toContain('diary-published');
    const [after] = await ctx.deps.db.select().from(diaries);
    expect(after?.contentEnc.equals(before?.contentEnc ?? Buffer.alloc(0))).toBe(true);
    expect(after?.updatedAt.getTime()).toBe(before?.updatedAt.getTime());
  });

  it('orders the checks: 404, then draft invalid 422, then 409, then content 422', async () => {
    const { client } = await signedIn();
    expect((await putDraftForm(client, '2026-11-07', { body: 'x', draft: 'true' })).status).toBe(404);
    await client.postForm('/api/v1/me/diaries', await diaryForm({ date: '2026-11-07', body: 'こうかい', weather: 'sunny' }));
    const invalid = await putDraftForm(client, '2026-11-07', { body: 'x', draft: 'yes' });
    expect(invalid.status).toBe(422);
    expect(await errorsOf(invalid)).toEqual([{ field: 'draft', code: 'invalid' }]);
    // 公開済みへの draft=true は、内容が不正でも 409 が先
    expect((await putDraftForm(client, '2026-11-07', { body: 'あ'.repeat(500), draft: 'true' })).status).toBe(409);
  });

  it('keeps the state when the favorite mark changes or the tags are omitted', async () => {
    const { user, client } = await signedIn();
    await postDraft(client, { tags: JSON.stringify(['たび']) });
    expect((await client.put('/api/v1/me/diaries/2026-11-07/favorite', { favorite: true })).status).toBe(200);
    expect((await putDraftForm(client, '2026-11-07', { body: 'へんしゅう', draft: 'true' })).status).toBe(200);
    const [row] = await ctx.deps.db.select().from(diaries).where(eq(diaries.userId, user.id));
    if (!row) throw new Error('行がありません');
    expect(readStored(ctx.deps, row)).toMatchObject({ draft: true, favorite: true, tags: ['たび'] });
  });

  it('keeps the draft state, content and mark after 20 concurrent updates and favorite toggles', async () => {
    const { user, client } = await signedIn();
    await postDraft(client);
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        i % 2 === 0
          ? putDraftForm(client, '2026-11-07', { body: `こうしん${String(i)}`, draft: 'true' })
          : client.put('/api/v1/me/diaries/2026-11-07/favorite', { favorite: true }),
      ),
    );
    const [row] = await ctx.deps.db.select().from(diaries).where(eq(diaries.userId, user.id));
    if (!row) throw new Error('行がありません');
    const stored = readStored(ctx.deps, row);
    expect(stored.draft).toBe(true);
    expect(stored.favorite).toBe(true);
    expect(stored.content.body).toMatch(/^こうしん\d+$/);
  });

  it('deletes a draft', async () => {
    const { client } = await signedIn();
    await postDraft(client);
    expect((await client.delete('/api/v1/me/diaries/2026-11-07')).status).toBe(204);
    expect(await rowCount()).toBe(0);
  });
});

describe('GET /me/drafts (057)', () => {
  it('returns only the own draft dates, newest first, and [] when none', async () => {
    const { user, client } = await signedIn();
    const other = await createUser(ctx, { handle: 'bobby' });
    expect(await (await client.get('/api/v1/me/drafts')).json()).toEqual({ dates: [] });
    await insertDiary(ctx.deps, user.id, '2026-11-01', { content: { style: 'line', body: 'a' }, image: null }, false, [], true);
    await insertDiary(ctx.deps, user.id, '2026-11-03', { content: { style: 'line', body: 'b' }, image: null }, false, [], true);
    await insertDiary(ctx.deps, user.id, '2026-11-02', { content: { style: 'line', body: 'c' }, image: null }, false, [], false);
    await insertDiary(ctx.deps, other.id, '2026-11-04', { content: { style: 'line', body: 'd' }, image: null }, false, [], true);
    const res = await client.get('/api/v1/me/drafts');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ dates: ['2026-11-03', '2026-11-01'] });
  });

  it('requires a login', async () => {
    expect((await ctx.client().get('/api/v1/me/drafts')).status).toBe(401);
  });
});
