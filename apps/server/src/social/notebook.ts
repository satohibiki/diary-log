// 023: みんなの日記のノート。人ごとの表紙の一覧(GET /feed/notebooks)と、1人のノートのページ(GET /users/:handle/notebook)。
// 閲覧範囲は feedOwnerCondition・viewableOwnerCondition をそのまま使い、ここで再定義しない(憲章 VII)
import { and, asc, desc, eq, gt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { diaryDateSchema, handleSchema, type NotebookCover, type NotebookCoverPage, type NotebookSlice } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { summaryOf } from '../diaries/routes.ts';
import { diaryListColumns } from '../diaries/repository.ts';
import { diaries, users } from '../platform/db/schema.ts';
import { errors } from '../platform/errors.ts';
import { parse } from '../platform/validation.ts';
import { feedOwnerCondition, toListedItems } from './feed.ts';
import { resolveVisibleUser } from './users.ts';
import { canViewDiaries, viewableOwnerCondition } from './view-policy.ts';

const coverQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
});

/** ページの取得の件数。指定なしは 10、1〜50 */
const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

/** 表紙のカーソル: base64url("<latestDate>|<handle>")。復号後に日付と ID の形を検証する */
function decodeCoverCursor(raw: string): { date: string; handle: string } {
  const [date, handle, ...rest] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  const parsed = z.object({ date: diaryDateSchema, handle: handleSchema }).safeParse({ date, handle });
  if (!parsed.success || rest.length > 0) throw errors.validation([{ field: 'cursor', code: 'invalid' }]);
  return parsed.data;
}

const encodeCoverCursor = (c: { date: string; handle: string }) => Buffer.from(`${c.date}|${c.handle}`).toString('base64url');

async function coverPage(deps: AppDeps, viewerId: string, query: z.infer<typeof coverQuerySchema>): Promise<NotebookCoverPage> {
  const cursor = query.cursor ? decodeCoverCursor(query.cursor) : undefined;
  // その利用者の日記のうち最新の日付。日記が0件の利用者は結合の時点で現れない
  const latest = sql<string>`max(${diaries.diaryDate})`;
  const after = cursor
    ? or(sql`${latest} < ${cursor.date}`, and(sql`${latest} = ${cursor.date}`, gt(users.handle, cursor.handle)))
    : undefined;
  const rows = await deps.db
    .select({ owner: users, latestDate: latest })
    .from(diaries)
    .innerJoin(users, eq(users.id, diaries.userId))
    .where(feedOwnerCondition(viewerId))
    .groupBy(users.id)
    .having(after)
    .orderBy(sql`${latest} desc`, asc(users.handle))
    .limit(query.limit + 1);
  const covers: NotebookCover[] = rows.slice(0, query.limit).map((r) => ({ author: summaryOf(r.owner), latestDate: r.latestDate }));
  const last = covers.at(-1);
  return { items: covers, nextCursor: rows.length > query.limit && last ? encodeCoverCursor({ date: last.latestDate, handle: last.author.handle }) : null };
}

export function notebookRoutes(api: ApiApp, deps: AppDeps): void {
  const full = requireAuth('full');

  api.get('/feed/notebooks', full, async (c) => {
    const { userId } = c.get('session');
    const query = parse(coverQuerySchema, c.req.query());
    return c.json(await coverPage(deps, userId, query));
  });

  api.get('/users/:handle/notebook', full, async (c) => {
    const { userId } = c.get('session');
    // 既存の /users/:handle/diaries に合わせ、クエリの検証(422)を所有者の判定(404)より先にする
    const query = parse(pageQuerySchema, c.req.query());
    const owner = await resolveVisibleUser(deps, userId, c.req.param('handle'));
    if (!(await canViewDiaries(deps.db, userId, owner.id))) throw errors.notFound();
    const where = and(eq(users.id, owner.id), viewableOwnerCondition(userId));
    if (!where) throw new Error('閲覧条件を組み立てられませんでした');
    const slice: NotebookSlice = await deps.db.transaction(
      async (tx) => {
        // 新しい側から limit + 1 行を読み、limit 件を古い順に並べる
        const rows = await tx
          .select({ diary: diaryListColumns, owner: users })
          .from(diaries)
          .innerJoin(users, eq(users.id, diaries.userId))
          .where(where)
          .orderBy(desc(diaries.diaryDate))
          .limit(query.limit + 1);
        const items = rows.slice(0, query.limit).reverse();
        return {
          items: await toListedItems(deps, tx, userId, items),
          hasOlder: rows.length > query.limit,
          hasNewer: false,
        };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    return c.json(slice);
  });
}
