// 057: 下書きの作成・更新・公開・一覧(contracts/api.md)
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { diaryForm } from '../helpers/diaries.ts';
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

type Client = Awaited<ReturnType<typeof signedIn>>['client'];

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
