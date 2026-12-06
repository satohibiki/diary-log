// フォロー中のユーザーの絵日記の一覧と、ユーザーごとの絵日記の一覧。
// 閲覧条件は viewableOwnerCondition を使い、ここで再定義しない(憲章の原則 VII)
import { and, desc, eq, ne, or, lt, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { ListedDiaryPage } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { decodeCursor, encodeCursor, querySchema } from '../diaries/cursor.ts';
import { summaryOf } from '../diaries/routes.ts';
import { diaryListColumns, readStored, toDiary } from '../diaries/repository.ts';
import { diaries, users } from '../platform/db/schema.ts';
import { errors } from '../platform/errors.ts';
import { parse } from '../platform/validation.ts';
import { likedDiaryIds } from '../reactions/repository.ts';
import { resolveVisibleUser } from './users.ts';
import { canViewDiaries, viewableOwnerCondition } from './view-policy.ts';

/**
 * 「みんなの日記」の一覧に出る所有者の条件(閲覧を許可された、本人以外の利用者)。
 * GET /feed とカレンダーの印(followingDiaryDates)が同じ条件を使い、範囲が必ず一致する(013 FR-001、憲章 VII)
 */
export function feedOwnerCondition(viewerId: string): SQL {
  const where = and(viewableOwnerCondition(viewerId), ne(users.id, viewerId));
  if (!where) throw new Error('閲覧条件を組み立てられませんでした');
  return where;
}

/**
 * 一覧の1ページ。各項目に閲覧者自身の「いいね」の状態(liked)と操作の可否(canLike)を加える(012)。
 * 行の取得と「いいね」の判定は、1つの読み取り専用トランザクションで同じ時点を見る(research.md §3)。
 * 閲覧者本人のユーザーページでは「いいね」を読まず、すべて liked: false・canLike: false にする
 */
async function page(deps: AppDeps, viewerId: string, where: SQL, query: z.infer<typeof querySchema>): Promise<ListedDiaryPage> {
  const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
  const after = cursor
    ? or(lt(diaries.diaryDate, cursor.date), and(eq(diaries.diaryDate, cursor.date), lt(diaries.id, cursor.id)))
    : undefined;
  return deps.db.transaction(
    async (tx) => {
      const rows = await tx
        .select({ diary: diaryListColumns, owner: users })
        .from(diaries)
        .innerJoin(users, eq(users.id, diaries.userId))
        .where(and(where, after))
        .orderBy(desc(diaries.diaryDate), desc(diaries.id))
        .limit(query.limit + 1);
      const items = rows.slice(0, query.limit);
      const last = items.at(-1);
      const others = items.filter((r) => r.owner.id !== viewerId).map((r) => r.diary.id);
      const liked = await likedDiaryIds(deps, others, viewerId, tx);
      return {
        items: items.map((r) => ({
          ...toDiary(r.diary, readStored(deps, r.diary), summaryOf(r.owner)),
          liked: liked.has(r.diary.id),
          canLike: r.owner.id !== viewerId,
        })),
        nextCursor: rows.length > query.limit && last ? encodeCursor({ date: last.diary.diaryDate, id: last.diary.id }) : null,
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

export function feedRoutes(api: ApiApp, deps: AppDeps): void {
  const full = requireAuth('full');

  api.get('/feed', full, async (c) => {
    const { userId } = c.get('session');
    const query = parse(querySchema, c.req.query());
    return c.json(await page(deps, userId, feedOwnerCondition(userId), query));
  });

  api.get('/users/:handle/diaries', full, async (c) => {
    const { userId } = c.get('session');
    const query = parse(querySchema, c.req.query());
    const owner = await resolveVisibleUser(deps, userId, c.req.param('handle'));
    if (!(await canViewDiaries(deps.db, userId, owner.id))) throw errors.notFound();
    const where = and(eq(users.id, owner.id), viewableOwnerCondition(userId));
    if (!where) throw new Error('閲覧条件を組み立てられませんでした');
    return c.json(await page(deps, userId, where, query));
  });
}
