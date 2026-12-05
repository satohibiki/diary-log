import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { diaries } from '../../src/platform/db/schema.ts';
import { formatResult, verifyRestore } from '../../src/platform/db/verify-restore.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary, diaryForm } from '../helpers/diaries.ts';
import { makeImage } from '../helpers/images.ts';
import { createUser, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext();
beforeEach(resetDb);
afterAll(closeDb);

const BODY = 'ひみつの ほんぶん です。';

async function seed() {
  const alice = await loginAs(ctx, await createUser(ctx, { handle: 'alice' }));
  const bob = await loginAs(ctx, await createUser(ctx, { handle: 'bob' }));
  await createDiary(alice, '2026-11-27', BODY);
  await createDiary(alice, '2026-11-28', BODY);
  await createDiary(bob, '2026-11-28', BODY);
  const avatar = new FormData();
  avatar.set('image', new Blob([new Uint8Array(await makeImage('png', 600, 400))], { type: 'image/png' }), 'avatar');
  expect((await alice.putForm('/api/v1/me/avatar', avatar)).status).toBe(204);
}

describe('verifyRestore', () => {
  it('decrypts every diary, image, email address and avatar of the restored database', async () => {
    await seed();
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toEqual({ diaries: 3, users: 2, failed: 0 });
  });

  it('counts a row that cannot be decrypted and keeps checking the rest', async () => {
    await seed();
    const [first] = await ctx.deps.db.select({ id: diaries.id }).from(diaries).limit(1);
    if (!first) throw new Error('絵日記がありません');
    // 暗号文の1バイトを書き換え、認証付きの暗号の検証に失敗させる
    await ctx.deps.db
      .update(diaries)
      .set({ imageEnc: sql`set_byte(${diaries.imageEnc}, 20, (get_byte(${diaries.imageEnc}, 20) + 1) % 256)` })
      .where(eq(diaries.id, first.id));
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toEqual({ diaries: 3, users: 2, failed: 1 });
  });
});

// 008: 画像のないテキスト日記を含む復元でも、すべて復号できる
describe('verifyRestore with diary styles', () => {
  it('skips the image of a text diary and still decrypts everything else', async () => {
    await seed();
    const carol = await loginAs(ctx, await createUser(ctx, { handle: 'carol' }));
    const form = await diaryForm({ date: '2026-11-29', style: 'text', body: BODY, weather: 'cloudy', image: null });
    expect((await carol.postForm('/api/v1/me/diaries', form)).status).toBe(201);
    await expect(verifyRestore(ctx.deps.db, ctx.deps.cipher)).resolves.toEqual({ diaries: 4, users: 3, failed: 0 });
  });
});

describe('formatResult', () => {
  it('reports counts only, never the content', () => {
    expect(formatResult({ diaries: 3, users: 2, failed: 0 })).toBe('restored: 3 diaries, 2 users, decrypted: all');
    expect(formatResult({ diaries: 3, users: 2, failed: 1 })).toBe('restored: 3 diaries, 2 users, decrypted: failed 1');
  });
});
