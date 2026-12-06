// 012: 一覧の「いいね」。閲覧者自身の状態だけを求め、他人の行は読まない(research.md §2・§3)
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { diaries, diaryLikes } from '../../src/platform/db/schema.ts';
import { insertLike, likedDiaryIds } from '../../src/reactions/repository.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { createUser, follow, loginAs } from '../helpers/users.ts';

const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

async function diaryId(date: string): Promise<string> {
  const [row] = await ctx.deps.db.select({ id: diaries.id }).from(diaries).where(eq(diaries.diaryDate, date));
  if (!row) throw new Error('日記がありません');
  return row.id;
}

async function setup() {
  const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const bobby = await createUser(ctx, { handle: 'bobby' });
  const dora = await createUser(ctx, { handle: 'dora' });
  await follow(ctx, bobby, alice);
  await follow(ctx, dora, alice);
  const a = await loginAs(ctx, alice);
  await createDiary(a, '2026-12-01');
  await createDiary(a, '2026-12-02');
  await createDiary(a, '2026-12-03');
  return { alice, bobby, dora, ids: [await diaryId('2026-12-01'), await diaryId('2026-12-02'), await diaryId('2026-12-03')] as const };
}

describe('likedDiaryIds (T7)', () => {
  it('returns only the diaries the viewer liked, not those only others liked', async () => {
    const { bobby, dora, ids } = await setup();
    await insertLike(ctx.deps, ids[0], bobby.id);
    await insertLike(ctx.deps, ids[1], dora.id);
    const liked = await likedDiaryIds(ctx.deps, ids, bobby.id);
    expect([...liked]).toEqual([ids[0]]);
  });

  it('returns an empty set without querying for an empty list', async () => {
    const { bobby } = await setup();
    const db = new Proxy(ctx.deps.db, {
      get() {
        throw new Error('問い合わせてはいけません');
      },
    });
    expect((await likedDiaryIds(ctx.deps, [], bobby.id, db)).size).toBe(0);
  });

  it('fails when the author_tag is moved to another diary or the sealed user id is swapped', async () => {
    const { bobby, dora, ids } = await setup();
    await insertLike(ctx.deps, ids[0], bobby.id);
    const [row] = await ctx.deps.db.select().from(diaryLikes);
    if (!row) throw new Error('行がありません');
    // 別の日記の値に書き換える
    const [other] = await ctx.deps.db.insert(diaryLikes).values({ id: crypto.randomUUID(), diaryId: ids[1], authorTag: row.authorTag, contentEnc: row.contentEnc, keyVersion: row.keyVersion }).returning();
    await expect(likedDiaryIds(ctx.deps, [ids[0], ids[1]], bobby.id)).rejects.toThrow('保存されている反応の内容が不正です');
    await ctx.deps.db.delete(diaryLikes).where(eq(diaryLikes.id, other?.id ?? ''));
    // 封印された利用者 ID を差し替える(別の利用者の行の暗号文を、閲覧者の仮名の行へ)
    await insertLike(ctx.deps, ids[2], dora.id);
    const rows = await ctx.deps.db.select().from(diaryLikes).where(eq(diaryLikes.diaryId, ids[2]));
    const doraRow = rows[0];
    if (!doraRow) throw new Error('行がありません');
    await ctx.deps.db
      .update(diaryLikes)
      .set({ contentEnc: row.contentEnc, keyVersion: row.keyVersion })
      .where(eq(diaryLikes.id, doraRow.id));
    await expect(likedDiaryIds(ctx.deps, ids, dora.id)).rejects.toThrow();
  });
});
