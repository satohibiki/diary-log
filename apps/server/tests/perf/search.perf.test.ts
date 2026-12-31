// 022 SC-002: 閲覧できる日記が約 40,000 件(自分 3,650 件 + フォロー中 10 人 × 3,650 件)のときの検索の応答時間。
// 既定のテストには含めない(`npm run test:perf`)。ADR-0021 決定6、quickstart.md §5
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
const LIMIT_MS = 2000;
const RUNS = 5;

const dateOf = (daysAgo: number) => new Date(Date.UTC(2027, 4, 31) - daysAgo * 86_400_000).toISOString().slice(0, 10);

/** 400 文字の本文。検索語(下の ABSENT)を含まない文字だけで作る */
const BODY = 'きょうはてんきがよくてこうえんでさんぽをしたあとにともだちとおひるごはんをたべてかえりました。'.repeat(8).slice(0, 400);
const ABSENT = 'ぜんぜんない語';

async function insertMany(userId: string): Promise<void> {
  const rows = Array.from({ length: DAYS }, (_, i) => {
    const id = randomUUID();
    const json = JSON.stringify({ style: 'text', body: `${BODY}${String(i)}`, weather: 'sunny', favorite: 0, tags: ['日常', i % 2 === 0 ? 'よくある' : '旅行', '家族'], draft: i % 10 === 0 ? 1 : 0 });
    const sealed = ctx.deps.cipher.encrypt(Buffer.from(json), aad('diary.content', id));
    return { id, userId, diaryDate: dateOf(i), contentEnc: sealed.ciphertext, imageEnc: null, keyVersion: sealed.keyVersion };
  });
  for (let i = 0; i < rows.length; i += 1000) await ctx.deps.db.insert(diaries).values(rows.slice(i, i + 1000));
}

async function timed(client: TestClient, body: unknown): Promise<{ ms: number; count: number }> {
  const started = performance.now();
  const res = await client.post('/api/v1/search', body);
  const json = (await res.json()) as { items: unknown[] };
  const ms = performance.now() - started;
  expect(res.status).toBe(200);
  return { ms, count: json.items.length };
}

describe('search performance (SC-002)', () => {
  let client: TestClient;
  beforeAll(async () => {
    await resetDb();
    const me = await createUser(ctx, { handle: 'alice' });
    client = await loginAs(ctx, me);
    await insertMany(me.id);
    for (let i = 0; i < FOLLOWED; i++) {
      const other = await createUser(ctx, { handle: `friend${String(i)}`, visibility: 'public' });
      await follow(ctx, me, other);
      await insertMany(other.id);
    }
  });
  afterAll(closeDb);

  it.each([
    ['a keyword that matches nothing (full scan)', { keywords: [ABSENT] }],
    ['a tag that matches nothing (full scan)', { tags: ['ないタグ'] }],
    ['a tag that matches most diaries', { tags: ['よくある'] }],
  ])('answers %s within 2 seconds', async (_name, body) => {
    const times: number[] = [];
    for (let i = 0; i < RUNS; i++) times.push((await timed(client, body)).ms);
    const max = Math.max(...times);
    console.log(`[perf] ${JSON.stringify(body)} runs(ms)=${times.map((t) => t.toFixed(0)).join(',')} max=${max.toFixed(0)}`);
    expect(max).toBeLessThan(LIMIT_MS);
  });
});
