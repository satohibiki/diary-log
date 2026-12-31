import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { and, desc, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { insertDiary } from '../../src/diaries/repository.ts';
import { AppError } from '../../src/platform/errors.ts';
import {
  blockedUserIds,
  canSeeProfile,
  canViewDiaries,
  isDiaryVisibleTo,
  resolveReactableDiary,
  resolveViewableDiary,
  scanViewableDiaries,
  viewableOwnerCondition,
} from '../../src/social/view-policy.ts';
import { diaries, users } from '../../src/platform/db/schema.ts';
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

// 057: 下書きの閲覧条件の第2段(復号後)。規則は view-policy.ts の isDiaryVisibleTo の1箇所(research.md §3、憲章 VII)
describe('draft visibility (057)', () => {
  const entry = { content: { style: 'text' as const, body: 'ぶん', weather: 'sunny' as const }, image: null };
  const notFound = async (promise: Promise<unknown>) => {
    const error = await promise.then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(404);
    expect((error as AppError).type).toBe('not-found');
    return error as AppError;
  };

  /** 2026-01-01 から n 日目の日付 */
  const dayOf = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);

  describe('isDiaryVisibleTo', () => {
    it('shows drafts and published diaries to the owner, but only published diaries to others', () => {
      expect(isDiaryVisibleTo('a', 'a', true)).toBe(true);
      expect(isDiaryVisibleTo('a', 'a', false)).toBe(true);
      expect(isDiaryVisibleTo('b', 'a', false)).toBe(true);
      expect(isDiaryVisibleTo('b', 'a', true)).toBe(false);
    });
  });

  describe('scanViewableDiaries', () => {
    /** 250 件(3 件に 1 件が下書き)。日付の新しい順(日付が新しいほど大きい n) */
    async function setup() {
      const owner = await createUser(ctx, { handle: 'owner', visibility: 'public' });
      const viewer = await createUser(ctx, { handle: 'viewer' });
      await follow(ctx, viewer, owner);
      const published: string[] = [];
      const all: string[] = [];
      for (let n = 0; n < 250; n++) {
        const draft = n % 3 === 1;
        await insertDiary(ctx.deps, owner.id, dayOf(n), entry, false, [], draft);
        all.push(dayOf(n));
        if (!draft) published.push(dayOf(n));
      }
      return { owner, viewer, published: published.reverse(), all: all.reverse() };
    }
    const scan = (viewerId: string, ownerId: string, limit: number) =>
      db.transaction((tx) =>
        scanViewableDiaries(ctx.deps, tx, {
          viewerId,
          where: and(eq(users.id, ownerId), viewableOwnerCondition(viewerId)) ?? viewableOwnerCondition(viewerId),
          order: [desc(diaries.diaryDate), desc(diaries.id)],
          limit,
        }),
      );

    it('returns exactly limit published rows in order, across the 100-row scan boundary, without gaps or duplicates', async () => {
      const { owner, viewer, published } = await setup();
      for (const limit of [1, 7, 99, 100, 101, 150, 166]) {
        const rows = await scan(viewer.id, owner.id, limit);
        expect(rows.map((r) => r.diaryDate)).toEqual(published.slice(0, limit));
      }
      expect((await scan(viewer.id, owner.id, 1000)).map((r) => r.diaryDate)).toEqual(published);
    });

    it('includes the drafts when the viewer is the owner', async () => {
      const { owner, all } = await setup();
      expect((await scan(owner.id, owner.id, 1000)).map((r) => r.diaryDate)).toEqual(all);
    });

    it('applies the accept predicate to the same rows, counting only accepted rows toward the limit', async () => {
      const { owner, viewer, published } = await setup();
      const rows = await db.transaction((tx) =>
        scanViewableDiaries(ctx.deps, tx, {
          viewerId: viewer.id,
          where: and(eq(users.id, owner.id), viewableOwnerCondition(viewer.id)) ?? viewableOwnerCondition(viewer.id),
          order: [desc(diaries.diaryDate), desc(diaries.id)],
          limit: 20,
          size: 7,
          accept: (parsed) => parsed.rest.body === 'ぶん',
        }),
      );
      expect(rows.map((r) => r.diaryDate)).toEqual(published.slice(0, 20));
    });
  });

  describe('resolveViewableDiary / resolveReactableDiary', () => {
    async function setup() {
      const owner = await createUser(ctx, { handle: 'owner', visibility: 'public' });
      const viewer = await createUser(ctx, { handle: 'viewer' });
      await follow(ctx, viewer, owner);
      await insertDiary(ctx.deps, owner.id, '2026-11-01', entry, false, [], true);
      await insertDiary(ctx.deps, owner.id, '2026-11-02', entry, false, [], false);
      return { owner, viewer };
    }

    it('answers a draft for another user with the same 404 as a missing date', async () => {
      const { viewer } = await setup();
      const draft = await notFound(resolveViewableDiary(ctx.deps, viewer.id, 'owner', '2026-11-01'));
      const missing = await notFound(resolveViewableDiary(ctx.deps, viewer.id, 'owner', '2026-11-03'));
      expect({ status: draft.status, type: draft.type, message: draft.message, errors: draft.errors }).toEqual({
        status: missing.status,
        type: missing.type,
        message: missing.message,
        errors: missing.errors,
      });
    });

    it('lets the owner view a draft and a published diary', async () => {
      const { owner } = await setup();
      expect((await resolveViewableDiary(ctx.deps, owner.id, 'owner', '2026-11-01')).row.diaryDate).toBe('2026-11-01');
      expect((await resolveViewableDiary(ctx.deps, owner.id, 'owner', '2026-11-02')).row.diaryDate).toBe('2026-11-02');
    });

    it('does not let anyone, even the owner, add reactions to a draft', async () => {
      const { owner, viewer } = await setup();
      await notFound(resolveReactableDiary(ctx.deps, owner.id, 'owner', '2026-11-01'));
      await notFound(resolveReactableDiary(ctx.deps, viewer.id, 'owner', '2026-11-01'));
      expect((await resolveReactableDiary(ctx.deps, viewer.id, 'owner', '2026-11-02')).row.diaryDate).toBe('2026-11-02');
      expect((await resolveReactableDiary(ctx.deps, owner.id, 'owner', '2026-11-02')).row.diaryDate).toBe('2026-11-02');
    });
  });

  // 番人: 絵日記の行を読むファイルが増えたら、第2段(isDiaryVisibleTo)を通し忘れていないかの確認を促す
  it('lists the server files that read the diaries table (add a new reader only after routing it through the second stage)', () => {
    const readers: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith('.ts') && /from\(diaries\)|[jJ]oin\(diaries/.test(readFileSync(path, 'utf8'))) readers.push(path);
      }
    };
    const root = join(import.meta.dirname, '../../src');
    walk(root);
    expect(readers.map((p) => p.slice(root.length + 1)).sort()).toEqual([
      'diaries/export.ts',
      'diaries/own-list.ts',
      'diaries/repository.ts',
      'diaries/routes.ts',
      'diaries/search.ts',
      'diaries/tags.ts',
      'platform/db/verify-restore.ts',
      'reactions/repository.ts',
      'social/feed.ts',
      'social/notebook.ts',
      'social/view-policy.ts',
    ]);
  });
});
