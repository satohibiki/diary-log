import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../../src/platform/errors.ts';
import { blockedUserIds, canSeeProfile, canViewDiaries, resolveViewableDiary, viewableOwnerCondition } from '../../src/social/view-policy.ts';
import { users } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { block, createUser, follow, loginAs, type TestUser } from '../helpers/users.ts';

const ctx = buildTestContext();
const db = ctx.deps.db;

beforeEach(resetDb);
afterAll(closeDb);

async function viewableByQuery(viewer: TestUser): Promise<string[]> {
  const rows = await db.select({ id: users.id }).from(users).where(viewableOwnerCondition(viewer.id));
  return rows.map((r) => r.id).sort();
}

describe('canViewDiaries', () => {
  it('lets owners view their own diaries even when private', async () => {
    const owner = await createUser(ctx, { handle: 'owner' });
    expect(await canViewDiaries(db, owner.id, owner.id)).toBe(true);
  });

  it('denies anonymous viewers', async () => {
    const owner = await createUser(ctx, { handle: 'owner', visibility: 'public' });
    expect(await canViewDiaries(db, null, owner.id)).toBe(false);
  });

  type Case = {
    name: string;
    visibility: 'private' | 'public';
    follow?: 'pending' | 'approved';
    block?: 'owner-blocks-viewer' | 'viewer-blocks-owner';
    expected: boolean;
  };
  const cases: Case[] = [
    { name: 'public + approved follower', visibility: 'public', follow: 'approved', expected: true },
    { name: 'public + not following', visibility: 'public', expected: false },
    { name: 'public + pending follow', visibility: 'public', follow: 'pending', expected: false },
    { name: 'private + approved follower', visibility: 'private', follow: 'approved', expected: false },
    { name: 'public + approved but owner blocked viewer', visibility: 'public', follow: 'approved', block: 'owner-blocks-viewer', expected: false },
    { name: 'public + approved but viewer blocked owner', visibility: 'public', follow: 'approved', block: 'viewer-blocks-owner', expected: false },
  ];

  it.each(cases)('$name → $expected (function and SQL agree)', async (c) => {
    const owner = await createUser(ctx, { handle: 'owner', visibility: c.visibility });
    const viewer = await createUser(ctx, { handle: 'viewer' });
    if (c.follow) await follow(ctx, viewer, owner, c.follow);
    if (c.block === 'owner-blocks-viewer') await block(ctx, owner, viewer);
    if (c.block === 'viewer-blocks-owner') await block(ctx, viewer, owner);
    expect(await canViewDiaries(db, viewer.id, owner.id)).toBe(c.expected);
    const visible = await viewableByQuery(viewer);
    expect(visible.includes(owner.id)).toBe(c.expected);
    expect(visible.includes(viewer.id)).toBe(true);
  });

  it('returns false for a missing owner', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer' });
    expect(await canViewDiaries(db, viewer.id, '00000000-0000-4000-8000-000000000000')).toBe(false);
  });
});

// 011 research.md §1: 反応のすべてのエンドポイントが最初に通す閲覧判定
describe('resolveViewableDiary', () => {
  const DATE = '2026-11-01';

  async function setup() {
    const owner = await createUser(ctx, { handle: 'owner', visibility: 'public' });
    const viewer = await createUser(ctx, { handle: 'viewer' });
    await createDiary(await loginAs(ctx, owner), DATE);
    return { owner, viewer };
  }
  const resolve = (viewerId: string, handle: string, date: string) => resolveViewableDiary(ctx.deps, viewerId, handle, date);
  const denied = async (promise: Promise<unknown>) => {
    const error = await promise.then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(404);
    expect((error as AppError).type).toBe('not-found');
  };

  it('returns the owner and the diary row for the owner, even when private', async () => {
    const { owner } = await setup();
    await ctx.deps.db.update(users).set({ visibility: 'private' });
    const result = await resolve(owner.id, 'owner', DATE);
    expect(result.owner.id).toBe(owner.id);
    expect(result.row.diaryDate).toBe(DATE);
  });

  it('returns the owner and the diary row for an approved follower of a public owner', async () => {
    const { owner, viewer } = await setup();
    await follow(ctx, viewer, owner);
    const result = await resolve(viewer.id, 'owner', DATE);
    expect(result.owner.id).toBe(owner.id);
    expect(result.row.userId).toBe(owner.id);
  });

  it('throws notFound for pending, unfollowed, private-owner and blocked (both directions) viewers', async () => {
    const { owner, viewer } = await setup();
    await denied(resolve(viewer.id, 'owner', DATE));
    await follow(ctx, viewer, owner, 'pending');
    await denied(resolve(viewer.id, 'owner', DATE));

    const other = await createUser(ctx, { handle: 'other' });
    await follow(ctx, other, owner);
    await ctx.deps.db.update(users).set({ visibility: 'private' });
    await denied(resolve(other.id, 'owner', DATE));
    await ctx.deps.db.update(users).set({ visibility: 'public' });
    await resolve(other.id, 'owner', DATE);

    await block(ctx, owner, other);
    await denied(resolve(other.id, 'owner', DATE));

    const third = await createUser(ctx, { handle: 'third' });
    await follow(ctx, third, owner);
    await block(ctx, third, owner);
    await denied(resolve(third.id, 'owner', DATE));
  });

  it('throws notFound for invalid handles and dates and for missing users and diaries', async () => {
    const { owner } = await setup();
    for (const [handle, date] of [
      ['OWNER!', DATE],
      ['owner', '2026-13-01'],
      ['owner', 'not-a-date'],
      ['nobody', DATE],
      ['owner', '2026-11-02'],
    ] as const) {
      await denied(resolve(owner.id, handle, date));
    }
  });
});

describe('blockedUserIds', () => {
  it('returns the ids of users blocked by, or blocking, the viewer', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer' });
    const blockedByMe = await createUser(ctx, { handle: 'bymeee' });
    const blockingMe = await createUser(ctx, { handle: 'atmeee' });
    const unrelated = await createUser(ctx, { handle: 'unrel' });
    await block(ctx, viewer, blockedByMe);
    await block(ctx, blockingMe, viewer);
    await block(ctx, unrelated, blockedByMe);
    const ids = await blockedUserIds(db, viewer.id);
    expect([...ids].sort()).toEqual([blockedByMe.id, blockingMe.id].sort());
    expect((await blockedUserIds(db, unrelated.id)).size).toBe(1);
  });

  // 憲章 VII(監査 M4): 「どちらかの向きのブロック」の判定は1つで、canSeeProfile も同じ関数に従う
  it('agrees with canSeeProfile for every pair', async () => {
    const a = await createUser(ctx, { handle: 'aaaaa' });
    const b = await createUser(ctx, { handle: 'bbbbb' });
    const c = await createUser(ctx, { handle: 'ccccc' });
    await block(ctx, a, b);
    for (const [viewer, other] of [[a, b], [b, a], [a, c], [c, a], [b, c]] as const) {
      const blocked = (await blockedUserIds(db, viewer.id)).has(other.id);
      expect(await canSeeProfile(db, viewer.id, other.id)).toBe(!blocked);
    }
  });

  // 監査 M4: SQL の述語(viewableOwnerCondition)と集合(blockedUserIds)の「ブロック」の定義が食い違わない
  it('agrees with viewableOwnerCondition: a blocked public followee is never viewable, the others are', async () => {
    const viewer = await createUser(ctx, { handle: 'viewer' });
    const fine = await createUser(ctx, { handle: 'finefe', visibility: 'public' });
    const blockedByMe = await createUser(ctx, { handle: 'bymeee', visibility: 'public' });
    const blockingMe = await createUser(ctx, { handle: 'atmeee', visibility: 'public' });
    for (const owner of [fine, blockedByMe, blockingMe]) await follow(ctx, viewer, owner);
    await block(ctx, viewer, blockedByMe);
    await block(ctx, blockingMe, viewer);
    const hidden = await blockedUserIds(db, viewer.id);
    const viewable = new Set(await viewableByQuery(viewer));
    for (const owner of [fine, blockedByMe, blockingMe]) {
      expect(viewable.has(owner.id)).toBe(!hidden.has(owner.id));
    }
  });
});
