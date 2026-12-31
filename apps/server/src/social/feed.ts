// フォロー中のユーザーの絵日記の一覧と、ユーザーごとの絵日記の一覧。
// 閲覧条件は viewableOwnerCondition を使い、ここで再定義しない(憲章の原則 VII)
import { and, asc, desc, eq, gte, lt, ne, or, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { diaryDateSchema, type ListedDiary, type ListedDiaryPage } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { decodeCursor, encodeCursor, querySchema } from '../diaries/cursor.ts';
import { summaryOf } from '../diaries/routes.ts';
import { readStored, toDiary, type DiaryListRow, type Tx } from '../diaries/repository.ts';
import { diaries, users } from '../platform/db/schema.ts';
import { errors } from '../platform/errors.ts';
import { parse } from '../platform/validation.ts';
import type { UserRow } from '../profile/account.ts';
import { likedDiaryIds } from '../reactions/repository.ts';
import { countsFor, countVisibleReactions } from '../reactions/visibility.ts';
import { resolveVisibleUser } from './users.ts';
import { attachOwners, canViewDiaries, scanViewableDiaries, viewableOwnerCondition } from './view-policy.ts';

/**
 * 「みんなの日記」の一覧に出る所有者の条件(閲覧を許可された、本人以外の利用者)。
 * GET /feed とカレンダーの印(followingDiaryDates)が同じ条件を使い、範囲が必ず一致する(013 FR-001、憲章 VII)
 */
export function feedOwnerCondition(viewerId: string): SQL {
  const where = and(viewableOwnerCondition(viewerId), ne(users.id, viewerId));
  if (!where) throw new Error('閲覧条件を組み立てられませんでした');
  return where;
}

/** 一覧の1行: 日記の行と、その所有者 */
export type ListedRow = { diary: DiaryListRow; owner: UserRow };

/**
 * 一覧の項目を作る。各項目に閲覧者自身の「いいね」の状態(liked)と操作の可否(canLike)(012)、
 * 閲覧者に見える反応の件数(020)を加える。件数は、閲覧条件を通って応答に含める日記についてだけ求める。
 * みんなの日記・ユーザーページ・検索(022)で共通。呼び出し側が、1つの読み取り専用トランザクション(tx)で
 * 行の取得とこの関数を実行し、同じ時点を見る(research.md §3)。
 * 閲覧者本人の日記は「いいね」を読まず、liked: false・canLike: false にする
 */
export async function toListedItems(deps: AppDeps, tx: Tx, viewerId: string, rows: ListedRow[]): Promise<ListedDiary[]> {
  const others = rows.filter((r) => r.owner.id !== viewerId).map((r) => r.diary.id);
  const liked = await likedDiaryIds(deps, others, viewerId, tx);
  const targets = rows.map((r) => ({ id: r.diary.id, ownerId: r.owner.id }));
  const counts = await countVisibleReactions(deps, targets, viewerId, tx);
  return rows.map((r) => ({
    ...toDiary(r.diary, readStored(deps, r.diary), summaryOf(r.owner)),
    ...countsFor(counts, r.diary.id),
    liked: liked.has(r.diary.id),
    canLike: r.owner.id !== viewerId,
  }));
}

/** 一覧の1ページ。行の取得と「いいね」の判定・件数は、1つの読み取り専用トランザクションで同じ時点を見る(research.md §3) */
async function page(deps: AppDeps, viewerId: string, where: SQL, query: z.infer<typeof querySchema>): Promise<ListedDiaryPage> {
  const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
  const after = cursor
    ? or(lt(diaries.diaryDate, cursor.date), and(eq(diaries.diaryDate, cursor.date), lt(diaries.id, cursor.id)))
    : undefined;
  return deps.db.transaction(
    async (tx) => {
      // 057: 本人以外には下書きを含めない。走査の関数が、第2段を通った行だけを limit + 1 件集める
      const found = await scanViewableDiaries(deps, tx, {
        viewerId,
        where: and(where, after) ?? where,
        order: [desc(diaries.diaryDate), desc(diaries.id)],
        limit: query.limit + 1,
      });
      const rows = await attachOwners(tx, found);
      const items = rows.slice(0, query.limit);
      const last = items.at(-1);
      return {
        items: await toListedItems(deps, tx, viewerId, items),
        nextCursor: rows.length > query.limit && last ? encodeCursor({ date: last.diary.diaryDate, id: last.diary.id }) : null,
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

/** GET /feed のクエリ。date は任意で、指定したときはその日付の日記だけを返す(013) */
const feedQuerySchema = querySchema.extend({ date: diaryDateSchema.optional() });

/**
 * カレンダーの印: その月(first 以上 next 未満)に、みんなの日記の一覧へ出る日記がある日付。
 * 書いた人・件数を返さず、重複のない日付だけを古い順に返す(013 FR-007)。範囲は feedOwnerCondition と同じで、要求のたびに求める
 */
export async function followingDiaryDates(deps: AppDeps, viewerId: string, first: string, next: string): Promise<string[]> {
  // 057: 下書きの日付を含めない(FR-003)。その月の行(最大 31 件 × 人数)を走査し、公開済みの日付だけを集める
  const rows = await deps.db.transaction(
    (tx) =>
      scanViewableDiaries(deps, tx, {
        viewerId,
        where: and(feedOwnerCondition(viewerId), gte(diaries.diaryDate, first), lt(diaries.diaryDate, next)) ?? feedOwnerCondition(viewerId),
        order: [asc(diaries.diaryDate), asc(diaries.id)],
        limit: Number.POSITIVE_INFINITY,
      }),
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
  return [...new Set(rows.map((r) => r.diaryDate))];
}

export function feedRoutes(api: ApiApp, deps: AppDeps): void {
  const full = requireAuth('full');

  api.get('/feed', full, async (c) => {
    const { userId } = c.get('session');
    // 同じキーが複数あると c.req.query() は1つしか返さないため、date は queries() で数えて複数指定を 422 にする。
    // date[] は別のキーで、未知のクエリとして無視する(既存の動作を変えない)
    if ((c.req.queries('date')?.length ?? 0) > 1) {
      throw errors.validation([{ field: 'date', code: 'invalid' }]);
    }
    const query = parse(feedQuerySchema, c.req.query());
    const where = and(feedOwnerCondition(userId), query.date ? eq(diaries.diaryDate, query.date) : undefined);
    if (!where) throw new Error('閲覧条件を組み立てられませんでした');
    return c.json(await page(deps, userId, where, query));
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
