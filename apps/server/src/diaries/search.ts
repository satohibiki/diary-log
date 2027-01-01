// 日記の検索(POST /search)。検索した利用者の日記と、閲覧できる承認済みフォロー先の日記を、暗号化したまま走査して照合する。
// 日記の内容は暗号化されていて SQL では絞れないため、閲覧条件を満たす行だけを新しい順に読み、復号して照合する(research.md §4)
import { and, desc, eq, lt, or } from 'drizzle-orm';
import { matchKey, searchRequestSchema, tagKey, type ListedDiaryPage, type SearchRequest } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { diaries } from '../platform/db/schema.ts';
import { errors, type FieldError } from '../platform/errors.ts';
import { attachOwners, scanViewableDiaries, viewableOwnerCondition } from '../social/view-policy.ts';
import { toListedItems } from '../social/feed.ts';
import { decodeCursor, encodeCursor } from './cursor.ts';
import { searchFieldsOf, type SearchFields } from './repository.ts';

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
    const code = issue.code === 'custom' ? issue.message : 'invalid';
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
  const afterRow = (row: { date: string; id: string }) => or(lt(diaries.diaryDate, row.date), and(eq(diaries.diaryDate, row.date), lt(diaries.id, row.id)));
  return deps.db.transaction(
    async (tx) => {
      // 閲覧できない日記は、SQL の条件(第1段)で先に除く(復号も照合もしない。plan.md T3)。
      // 057: 第2段(下書きを本人以外に出さない)と照合は、ほかの経路と同じ走査(scanViewableDiaries)の中で、1回の復号で行う。
      // 照合の後で limit を数えるため、accept に照合を渡す(監査 M3)
      const found = await scanViewableDiaries(deps, tx, {
        viewerId,
        where: viewableOwnerCondition(viewerId),
        order: [desc(diaries.diaryDate), desc(diaries.id)],
        limit: request.limit + 1,
        size: SCAN_SIZE,
        accept: (parsed) => matches(searchFieldsOf(parsed)),
        // 読む位置は、前回の最後の行の次から読む(offset にすると、件数が多いほど後ろの読み込みが遅くなる)
        keyset: { start: cursor ? afterRow(cursor) : undefined, after: (row) => afterRow({ date: row.diaryDate, id: row.id }) },
      });
      const picked = found.slice(0, request.limit);
      const rows = await attachOwners(tx, picked);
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
