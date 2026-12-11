// 日記の検索(POST /search)。検索した利用者の日記と、閲覧できる承認済みフォロー先の日記を、暗号化したまま走査して照合する。
// 日記の内容は暗号化されていて SQL では絞れないため、閲覧条件を満たす行だけを新しい順に読み、復号して照合する(research.md §4)
import { and, desc, eq, inArray, lt, or } from 'drizzle-orm';
import { matchKey, searchRequestSchema, tagKey, type ListedDiaryPage, type SearchRequest } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { diaries, users } from '../platform/db/schema.ts';
import { errors, type FieldError } from '../platform/errors.ts';
import { viewableOwnerCondition } from '../social/view-policy.ts';
import { toListedItems, type ListedRow } from '../social/feed.ts';
import { decodeCursor, encodeCursor, type Cursor } from './cursor.ts';
import { diaryListColumns, readSearchFields, type DiaryListRow, type SearchFields } from './repository.ts';

/** 1回に読む日記の数(research.md §4) */
const SCAN_SIZE = 500;
/** 利用者ごとに 1 分あたり 30 回まで(research.md §12) */
const SEARCH_LIMIT = { name: 'search', limit: 30, windowSeconds: 60 } as const;

/** 本文を JSON として読み、検証する。エラーは項目名とコードだけで、検索語を含めない(FR-019) */
async function parseRequest(body: () => Promise<unknown>): Promise<SearchRequest> {
  let json: unknown;
  try {
    json = await body();
  } catch {
    throw errors.validation([{ field: '(body)', code: 'invalid' }]);
  }
  const parsed = searchRequestSchema.safeParse(json);
  if (parsed.success) return parsed.data;
  const seen = new Set<string>();
  const fieldErrors: FieldError[] = [];
  for (const issue of parsed.error.issues) {
    const field = String(issue.path[0] ?? '(body)');
    const code = issue.code === 'custom' ? issue.message : issue.code;
    if (!seen.has(`${field}/${code}`)) {
      seen.add(`${field}/${code}`);
      fieldErrors.push({ field, code });
    }
  }
  throw errors.validation(fieldErrors);
}

/**
 * 条件を満たす日記か: 指定したタグをすべて持ち(FR-011)、すべてのキーワードを本文に部分一致で含む(FR-012、FR-013)。
 * 両方を指定したら両方を満たす(FR-014)。照合は NFKC・小文字化したキーで行う(research.md §8)。
 * キーワードは空白を含まないため、改行をまたぐ一致は起きない
 */
function matcher(request: SearchRequest): (fields: SearchFields) => boolean {
  const wantTags = request.tags.map(tagKey);
  const wantWords = request.keywords.map(matchKey);
  return (fields) => wantTags.every((key) => fields.tagKeys.has(key)) && wantWords.every((word) => fields.bodyKey.includes(word));
}

export async function searchDiaries(deps: AppDeps, viewerId: string, request: SearchRequest): Promise<ListedDiaryPage> {
  const matches = matcher(request);
  const cursor = request.cursor ? decodeCursor(request.cursor) : undefined;
  return deps.db.transaction(
    async (tx) => {
      let position: Cursor | undefined = cursor;
      const found: DiaryListRow[] = [];
      const scan = async (from: Cursor | undefined) => {
        const after = from ? or(lt(diaries.diaryDate, from.date), and(eq(diaries.diaryDate, from.date), lt(diaries.id, from.id))) : undefined;
        // 閲覧できない日記は、SQL の条件で先に除く(復号も照合もしない。plan.md T3)。所有者の列は、照合に使わないため読まない
        return tx
          .select(diaryListColumns)
          .from(diaries)
          .innerJoin(users, eq(users.id, diaries.userId))
          .where(and(viewableOwnerCondition(viewerId), after))
          .orderBy(desc(diaries.diaryDate), desc(diaries.id))
          .limit(SCAN_SIZE);
      };
      while (found.length <= request.limit) {
        const rows = await scan(position);
        for (const row of rows) {
          if (!matches(readSearchFields(deps, row))) continue;
          found.push(row);
          if (found.length > request.limit) break;
        }
        const last = rows.at(-1);
        if (!last || rows.length < SCAN_SIZE) break;
        position = { date: last.diaryDate, id: last.id };
      }

      const picked = found.slice(0, request.limit);
      const owners = picked.length === 0 ? [] : await tx.select().from(users).where(inArray(users.id, [...new Set(picked.map((r) => r.userId))]));
      const ownerOf = new Map(owners.map((o) => [o.id, o]));
      const rows: ListedRow[] = picked.map((diary) => {
        const owner = ownerOf.get(diary.userId);
        if (!owner) throw new Error('日記の所有者を読み込めませんでした');
        return { diary, owner };
      });
      const last = picked.at(-1);
      return {
        items: await toListedItems(deps, tx, viewerId, rows),
        nextCursor: found.length > request.limit && last ? encodeCursor({ date: last.diaryDate, id: last.id }) : null,
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

export function searchRoutes(api: ApiApp, deps: AppDeps): void {
  api.post('/search', requireAuth('full'), async (c) => {
    const { userId } = c.get('session');
    // 回数制限 → 検証の順(contracts/api.md)。キーは利用者 ID だけで、検索語を含めない
    await deps.rateLimiter.consume(SEARCH_LIMIT.name, userId, SEARCH_LIMIT.limit, SEARCH_LIMIT.windowSeconds);
    const request = await parseRequest(() => c.req.json());
    return c.json(await searchDiaries(deps, userId, request));
  });
}
