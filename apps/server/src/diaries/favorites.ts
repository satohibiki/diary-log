// 010: お気に入りの日記の一覧。セッションの本人の日記だけを返し、:handle を受け取らない(FR-013a)
import { and, desc, eq, lt, or } from 'drizzle-orm';
import type { Diary, DiaryPage } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { diaries } from '../platform/db/schema.ts';
import { parse } from '../platform/validation.ts';
import { findUserById } from '../profile/account.ts';
import { decodeCursor, encodeCursor, querySchema, type Cursor } from './cursor.ts';
import { diaryListColumns, readStored, toDiary } from './repository.ts';
import { summaryOf } from './routes.ts';

/** 1回に読む日記の数。印は暗号化されていて SQL で絞れないため、新しい順に読んで復号して絞り込む(research.md §6) */
const SCAN_SIZE = 100;

export function favoritesRoutes(api: ApiApp, deps: AppDeps): void {
  const full = requireAuth('full');

  api.get('/me/favorites', full, async (c) => {
    const { userId } = c.get('session');
    const query = parse(querySchema, c.req.query());
    const owner = summaryOf(await findUserById(deps, userId));

    let position: Cursor | undefined = query.cursor ? decodeCursor(query.cursor) : undefined;
    const found: { diary: Diary; at: Cursor }[] = [];
    // limit + 1 件たまるか、行がなくなるまで、新しい順に走査する
    while (found.length <= query.limit) {
      const after = position
        ? or(lt(diaries.diaryDate, position.date), and(eq(diaries.diaryDate, position.date), lt(diaries.id, position.id)))
        : undefined;
      const rows = await deps.db
        .select(diaryListColumns)
        .from(diaries)
        .where(and(eq(diaries.userId, userId), after))
        .orderBy(desc(diaries.diaryDate), desc(diaries.id))
        .limit(SCAN_SIZE);
      for (const row of rows) {
        const stored = readStored(deps, row);
        if (stored.favorite) found.push({ diary: toDiary(row, stored, owner), at: { date: row.diaryDate, id: row.id } });
        if (found.length > query.limit) break;
      }
      const last = rows.at(-1);
      if (!last || rows.length < SCAN_SIZE) break;
      position = { date: last.diaryDate, id: last.id };
    }

    const items = found.slice(0, query.limit);
    const last = items.at(-1);
    const page: DiaryPage = {
      items: items.map((f) => f.diary),
      nextCursor: found.length > query.limit && last ? encodeCursor(last.at) : null,
    };
    return c.json(page);
  });
}
