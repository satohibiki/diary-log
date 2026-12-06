// 本人の日記を新しい順に走査し、暗号化された内容で絞り込んだ一覧を返す(お気に入り 010・新しい反応 011 で共通)。
// 絞り込みの条件は暗号文の中にあって SQL では絞れないため、読んで復号して判定する
import { and, desc, eq, lt, or } from 'drizzle-orm';
import type { Diary, DiaryPage } from '@diary/shared';
import type { AppDeps } from '../app.ts';
import { diaries } from '../platform/db/schema.ts';
import type { UserRow } from '../profile/account.ts';
import { summaryOf } from './routes.ts';
import { decodeCursor, encodeCursor, type Cursor } from './cursor.ts';
import { diaryListColumns, readStored, toDiary, type DiaryListRow } from './repository.ts';

/** 1回に読む日記の数 */
const SCAN_SIZE = 100;

/**
 * 本人(owner)の日記を、日付の新しい順に limit + 1 件たまるか行がなくなるまで走査する。
 * pick は読んだ日記の行から、一覧に含める日記の ID を返す
 */
export async function pageOwnDiaries(
  deps: Pick<AppDeps, 'db' | 'cipher'>,
  owner: UserRow,
  query: { limit: number; cursor?: string | undefined },
  pick: (rows: DiaryListRow[]) => Promise<ReadonlySet<string>> | ReadonlySet<string>,
): Promise<DiaryPage> {
  const author = summaryOf(owner);
  let position: Cursor | undefined = query.cursor ? decodeCursor(query.cursor) : undefined;
  const found: { diary: Diary; at: Cursor }[] = [];
  while (found.length <= query.limit) {
    const after = position
      ? or(lt(diaries.diaryDate, position.date), and(eq(diaries.diaryDate, position.date), lt(diaries.id, position.id)))
      : undefined;
    const rows = await deps.db
      .select(diaryListColumns)
      .from(diaries)
      .where(and(eq(diaries.userId, owner.id), after))
      .orderBy(desc(diaries.diaryDate), desc(diaries.id))
      .limit(SCAN_SIZE);
    const picked = await pick(rows);
    for (const row of rows) {
      if (!picked.has(row.id)) continue;
      found.push({ diary: toDiary(row, readStored(deps, row), author), at: { date: row.diaryDate, id: row.id } });
      if (found.length > query.limit) break;
    }
    const last = rows.at(-1);
    if (!last || rows.length < SCAN_SIZE) break;
    position = { date: last.diaryDate, id: last.id };
  }

  const items = found.slice(0, query.limit);
  const last = items.at(-1);
  return {
    items: items.map((f) => f.diary),
    nextCursor: found.length > query.limit && last ? encodeCursor(last.at) : null,
  };
}
