// 本人の日記を新しい順に走査し、暗号化された内容で絞り込んだ一覧を返す(お気に入り 010・新しい反応 011 で共通)。
// 絞り込みの条件は暗号文の中にあって SQL では絞れないため、読んで復号して判定する
import { and, desc, eq, lt, or } from 'drizzle-orm';
import type { CountedDiaryPage, Diary } from '@diary/shared';
import type { AppDeps } from '../app.ts';
import type { Db } from '../platform/db/client.ts';
import { diaries } from '../platform/db/schema.ts';
import type { UserRow } from '../profile/account.ts';
import { countsFor, countVisibleReactions } from '../reactions/visibility.ts';
import { summaryOf } from './routes.ts';
import { decodeCursor, encodeCursor, type Cursor } from './cursor.ts';
import { diaryListColumns, readStored, toDiary, type DiaryListRow } from './repository.ts';

/** 1回に読む日記の数 */
const SCAN_SIZE = 100;

type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * 本人(owner)の日記を、日付の新しい順に limit + 1 件たまるか行がなくなるまで走査し、本人に見える反応の件数を加える(020)。
 * pick は読んだ日記の行から、一覧に含める日記の ID を返す(DB を読む場合は、渡された実行者を使う)。
 * 走査・pick・件数の読み込みは、1つの読み取り専用トランザクションで同じ時点を見る
 */
export async function pageOwnDiaries(
  deps: Pick<AppDeps, 'db' | 'cipher' | 'secrets'>,
  owner: UserRow,
  query: { limit: number; cursor?: string | undefined },
  pick: (rows: DiaryListRow[], db: Transaction) => Promise<ReadonlySet<string>> | ReadonlySet<string>,
): Promise<CountedDiaryPage> {
  const author = summaryOf(owner);
  return deps.db.transaction(
    async (tx) => {
      let position: Cursor | undefined = query.cursor ? decodeCursor(query.cursor) : undefined;
      const found: { diary: Diary; at: Cursor }[] = [];
      while (found.length <= query.limit) {
        const after = position
          ? or(lt(diaries.diaryDate, position.date), and(eq(diaries.diaryDate, position.date), lt(diaries.id, position.id)))
          : undefined;
        const rows = await tx
          .select(diaryListColumns)
          .from(diaries)
          .where(and(eq(diaries.userId, owner.id), after))
          .orderBy(desc(diaries.diaryDate), desc(diaries.id))
          .limit(SCAN_SIZE);
        const picked = await pick(rows, tx);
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
      const counts = await countVisibleReactions(deps, items.map((f) => ({ id: f.at.id, ownerId: owner.id })), owner.id, tx);
      return {
        items: items.map((f) => ({ ...f.diary, ...countsFor(counts, f.at.id) })),
        nextCursor: found.length > query.limit && last ? encodeCursor(last.at) : null,
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}
