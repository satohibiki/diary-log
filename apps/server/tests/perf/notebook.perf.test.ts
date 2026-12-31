// 023 SC-002 / research.md §13: 日記が約 3,650 件ある人のノートのページと、フォロー先 10 人の表紙の応答時間。
// 既定のテストには含めない(`npm run test:perf`)。ADR-0022
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aad } from '../../src/platform/crypto.ts';
import { diaries } from '../../src/platform/db/schema.ts';
import { buildTestContext, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-06-01T00:00:00Z') });
const DAYS = 3650;
const FOLLOWED = 10;
const LIMIT_MS = 500;
const RUNS = 10;

const dateOf = (daysAgo: number) => new Date(Date.UTC(2027, 4, 31) - daysAgo * 86_400_000).toISOString().slice(0, 10);

/** 057: allDrafts のときは全件を下書きに、そうでなければ 10 件に 1 件(1 割)を下書きにする */
async function insertMany(userId: string, allDrafts = false): Promise<void> {
  const rows = Array.from({ length: DAYS }, (_, i) => {
    const id = randomUUID();
    const json = JSON.stringify({ style: 'text', body: `ぺーじ${String(i)}`, weather: 'sunny', favorite: 0, tags: ['日常'], draft: allDrafts || i % 10 === 0 ? 1 : 0 });
    const sealed = ctx.deps.cipher.encrypt(Buffer.from(json), aad('diary.content', id));
    return { id, userId, diaryDate: dateOf(i), contentEnc: sealed.ciphertext, imageEnc: null, keyVersion: sealed.keyVersion };
  });
  for (let i = 0; i < rows.length; i += 1000) await ctx.deps.db.insert(diaries).values(rows.slice(i, i + 1000));
}

async function timed(client: TestClient, path: string): Promise<number> {
  const started = performance.now();
  const res = await client.get(path);
  await res.text();
  const ms = performance.now() - started;
  expect(res.status, path).toBe(200);
  return ms;
}

describe('notebook performance (023)', () => {
  let client: TestClient;
  beforeAll(async () => {
    await resetDb();
    const me = await createUser(ctx, { handle: 'alice' });
    client = await loginAs(ctx, me);
    await insertMany(me.id, true);
    for (let i = 0; i < FOLLOWED; i++) {
      const other = await createUser(ctx, { handle: `friend${String(i)}`, visibility: 'public' });
      await follow(ctx, me, other);
      await insertMany(other.id);
    }
  });
  afterAll(closeDb);

  const middle = dateOf(DAYS / 2);
  it.each([
    ['the latest pages of a person with 3,650 diaries', '/api/v1/users/friend0/notebook'],
    ['a page in the middle by date', `/api/v1/users/friend0/notebook?date=${middle}`],
    ['the older side from the middle', `/api/v1/users/friend0/notebook?before=${middle}&limit=20`],
    ['the newer side from the middle', `/api/v1/users/friend0/notebook?after=${middle}&limit=20`],
    ['the covers of 10 followed people (10% drafts)', '/api/v1/feed/notebooks'],
    ['the calendar marks with 10 followees (L4)', '/api/v1/me/diaries?month=2027-05'],
    ['my draft dates (3,650 drafts, 1 s)', '/api/v1/me/drafts'],
  ])('answers %s within 500 ms', async (_name, path) => {
    const times: number[] = [];
    for (let i = 0; i < RUNS; i++) times.push(await timed(client, path));
    const max = Math.max(...times);
    console.log(`[perf] ${path} runs(ms)=${times.map((t) => t.toFixed(0)).join(',')} max=${max.toFixed(0)}`);
    expect(max).toBeLessThan(path === '/api/v1/me/drafts' ? 1000 : LIMIT_MS);
  });
});
