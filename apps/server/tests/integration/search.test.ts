// 022: POST /search(タグ)。contracts/api.md、research.md §4・§7・§8・§12、plan.md T8・T9
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary, type DiaryEntry } from '../../src/diaries/repository.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, loginAs, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-06-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

type Item = {
  date: string;
  style: string;
  body: string;
  tags: string[];
  author: { handle: string; nickname: string; hasAvatar: boolean };
  liked: boolean;
  canLike: boolean;
  likeCount: number;
  commentCount: number;
};
type Page = { items: Item[]; nextCursor: string | null };
type Problem = { errors?: { field: string; code: string }[] };

const line = (body: string): DiaryEntry => ({ content: { style: 'line', body }, image: null });
const text = (body: string): DiaryEntry => ({ content: { style: 'text', body, weather: 'sunny' }, image: null });

const add = (user: TestUser, date: string, body: string, tags: string[], entry?: DiaryEntry) =>
  insertDiary(ctx.deps, user.id, date, entry ?? line(body), false, tags);

const search = (client: TestClient, body: unknown) => client.post('/api/v1/search', body);
const found = async (client: TestClient, body: unknown) => {
  const res = await search(client, body);
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return (await res.json()) as Page;
};
const problem = async (res: Response) => ((await res.json()) as Problem).errors;

async function alice() {
  const user = await createUser(ctx, { handle: 'alice' });
  return { user, client: await loginAs(ctx, user) };
}

describe('POST /search by tags', () => {
  it('returns the diaries with the tag, newest first (US2-1)', async () => {
    const { user, client } = await alice();
    await add(user, '2026-08-10', 'うみ', ['旅行']);
    await add(user, '2026-10-05', 'いえ', []);
    await add(user, '2026-12-01', 'やま', ['旅行']);
    const page = await found(client, { tags: ['旅行'] });
    expect(page.items.map((i) => i.date)).toEqual(['2026-12-01', '2026-08-10']);
    expect(page.nextCursor).toBeNull();
  });

  it('matches the whole tag only, not a part of it (US2-2)', async () => {
    const { user, client } = await alice();
    await add(user, '2026-08-10', 'うみ', ['旅行']);
    expect(await found(client, { tags: ['旅'] })).toEqual({ items: [], nextCursor: null });
  });

  it('ignores case and width, on both sides (US2-3)', async () => {
    const { user, client } = await alice();
    await add(user, '2026-08-10', 'a', ['Travel']);
    await add(user, '2026-08-11', 'b', ['ｔｒａｖｅｌ'.normalize('NFKC')]);
    expect((await found(client, { tags: ['travel'] })).items).toHaveLength(2);
    expect((await found(client, { tags: ['ｔｒａｖｅｌ'] })).items).toHaveLength(2);
    expect((await found(client, { tags: ['#TRAVEL'] })).items).toHaveLength(2);
  });

  it('requires every given tag (AND) (US2-4)', async () => {
    const { user, client } = await alice();
    await add(user, '2026-08-10', 'a', ['旅行', '家族']);
    await add(user, '2026-08-11', 'b', ['旅行']);
    await add(user, '2026-08-12', 'c', ['家族']);
    expect((await found(client, { tags: ['旅行', '家族'] })).items.map((i) => i.date)).toEqual(['2026-08-10']);
  });

  it('returns the contracted item for my own diary, with only items and nextCursor', async () => {
    const { user, client } = await alice();
    await add(user, '2026-08-10', 'うみ', ['旅行', '家族']);
    const page = await found(client, { tags: ['旅行'] });
    expect(Object.keys(page).sort()).toEqual(['items', 'nextCursor']);
    const [item] = page.items;
    expect(item).toMatchObject({
      date: '2026-08-10',
      style: 'line',
      body: 'うみ',
      tags: ['旅行', '家族'],
      author: { handle: 'alice', hasAvatar: false },
      liked: false,
      canLike: false,
      likeCount: 0,
      commentCount: 0,
    });
    expect(Number.isInteger(item?.likeCount)).toBe(true);
    expect(Number.isInteger(item?.commentCount)).toBe(true);
  });

  it('finds my private diaries and diaries of every style', async () => {
    const { user, client } = await alice();
    await add(user, '2026-08-10', 'え', ['旅行'], { content: { style: 'picture', body: 'え', weather: 'sunny' }, image: await makeImage('webp') });
    await add(user, '2026-08-11', 'ぶん', ['旅行'], text('ぶん'));
    await add(user, '2026-08-12', 'いち', ['旅行']);
    const page = await found(client, { tags: ['旅行'] });
    expect(page.items.map((i) => i.style)).toEqual(['line', 'text', 'picture']);
  });

  it('walks more than one scan batch without gaps or duplicates (research.md §4)', async () => {
    const { user, client } = await alice();
    const start = Date.UTC(2023, 0, 1);
    const expected: string[] = [];
    for (let chunk = 0; chunk < 1200; chunk += 100) {
      await Promise.all(
        Array.from({ length: 100 }, (_, k) => {
          const i = chunk + k;
          const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
          const hit = i % 97 === 0;
          if (hit) expected.push(date);
          return add(user, date, `d${String(i)}`, hit ? ['旅行'] : ['その他']);
        }),
      );
    }
    expected.sort().reverse();
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 30; guard++) {
      const page = await found(client, { tags: ['旅行'], limit: 2, ...(cursor ? { cursor } : {}) });
      expect(page.items.length).toBeLessThanOrEqual(2);
      seen.push(...page.items.map((i) => i.date));
      if (page.nextCursor === null) break;
      cursor = page.nextCursor;
    }
    expect(seen).toEqual(expected);
    expect(new Set(seen).size).toBe(seen.length);
  });
});

describe('POST /search validation', () => {
  it('rejects a request with neither tags nor keywords (FR-014)', async () => {
    const { client } = await alice();
    for (const body of [{}, { tags: [], keywords: [] }]) {
      const res = await search(client, body);
      expect(res.status).toBe(422);
      expect(await problem(res)).toEqual([{ field: 'query', code: 'empty' }]);
    }
  });

  it.each([
    [{ tags: Array.from({ length: 11 }, (_, i) => `t${String(i)}`) }, 'too_many'],
    [{ tags: ['あ'.repeat(21)] }, 'too_long'],
    [{ tags: ['Travel', 'travel'] }, 'duplicate'],
    [{ tags: ['a b'] }, 'invalid_character'],
  ])('rejects invalid tags %# with the code and without echoing the value', async (body, code) => {
    const { client } = await alice();
    const res = await search(client, body);
    expect(res.status).toBe(422);
    const textBody = await res.text();
    expect((JSON.parse(textBody) as Problem).errors?.map((e) => e.code)).toContain(code);
    for (const value of body.tags) expect(textBody).not.toContain(value.slice(0, 5));
  });

  it('rejects unknown keys, a limit of 51 and a malformed cursor', async () => {
    const { client } = await alice();
    expect((await search(client, { tags: ['旅行'], extra: 1 })).status).toBe(422);
    expect((await search(client, { tags: ['旅行'], limit: 51 })).status).toBe(422);
    const res = await search(client, { tags: ['旅行'], cursor: 'not-a-cursor' });
    expect(res.status).toBe(422);
    expect(await problem(res)).toEqual([{ field: 'cursor', code: 'invalid' }]);
  });

  it('rejects a body that is not JSON with 422', async () => {
    const { client } = await alice();
    const cookie = [...client.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await ctx.app.request('https://localhost/api/v1/search', {
      method: 'POST',
      headers: { origin: 'https://localhost:5173', 'content-type': 'application/json', cookie },
      body: '{旅行',
    });
    expect(res.status).toBe(422);
    expect(await res.text()).not.toContain('旅行');
  });

  it('requires a sign-in (US4-8)', async () => {
    expect((await search(ctx.client(), { tags: ['旅行'] })).status).toBe(401);
  });

  it('allows 30 searches per minute per user and answers 429 after that, without affecting others (T9)', async () => {
    const { client } = await alice();
    const other = await createUser(ctx, { handle: 'bobby' });
    for (let i = 0; i < 30; i++) expect((await search(client, { tags: ['旅行'] })).status).toBe(200);
    expect((await search(client, { tags: ['旅行'] })).status).toBe(429);
    expect((await search(await loginAs(ctx, other), { tags: ['旅行'] })).status).toBe(200);
  });
});
