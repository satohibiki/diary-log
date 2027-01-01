// 023: みんなの日記のノート。人ごとの表紙の一覧(GET /feed/notebooks)と、1人のノートのページ(GET /users/:handle/notebook)。
// 閲覧範囲は feedOwnerCondition・viewableOwnerCondition をそのまま使い、ここで再定義しない(憲章 VII)
import { and, asc, desc, eq, lt, gt, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { diaryDateSchema, handleSchema, type NotebookCover, type NotebookCoverPage } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { coversFor } from '../cover/repository.ts';
import { summaryOf } from '../diaries/routes.ts';
import type { Tx } from '../diaries/repository.ts';
import { diaries, users } from '../platform/db/schema.ts';
import { errors } from '../platform/errors.ts';
import { parse } from '../platform/validation.ts';
import { feedOwnerCondition, toListedItems } from './feed.ts';
import { resolveVisibleUser } from './users.ts';
import { attachOwners, canViewDiaries, scanViewableDiaries, viewableOwnerCondition } from './view-policy.ts';

const coverQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
});

/** ページの取得の件数。指定なしは 10、1〜50 */
const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  before: diaryDateSchema.optional(),
  after: diaryDateSchema.optional(),
  /** 027: 最も古い日記から読む(表紙へめくるとき)。oldest だけ */
  start: z.literal('oldest').optional(),
});

/** 読み始めの位置の指定は同時に1つまで、各キーは1回まで。満たさなければ 422 */
const POINTER_KEYS = ['date', 'before', 'after', 'start'] as const;
function assertSinglePointer(queries: (key: string) => string[] | undefined): void {
  const repeated = [...POINTER_KEYS, 'limit'].some((k) => (queries(k)?.length ?? 0) > 1);
  const given = POINTER_KEYS.filter((k) => queries(k) !== undefined).length;
  if (repeated || given > 1) throw errors.validation([{ field: 'query', code: 'invalid' }]);
}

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
  // 035: 一覧の行と表紙の飾りを、同じ時点で(読み取り専用の1つのトランザクションで)読む
  const { rows, covers: decorations } = await deps.db.transaction(
    async (tx) => {
      // 日記を持つ所有者(日記が0件の利用者は結合の時点で現れない)。下書きしかない所有者はこの後で除く
      const owners = await tx
        .select({ owner: users })
        .from(diaries)
        .innerJoin(users, eq(users.id, diaries.userId))
        .where(feedOwnerCondition(viewerId))
        .groupBy(users.id);
      // 057: 所有者ごとの、閲覧できる(公開済みの)最新の日付。下書きの日付を表紙・並べ替え・カーソルに使わない
      const withLatest: { owner: (typeof owners)[number]['owner']; latestDate: string }[] = [];
      for (const { owner } of owners) {
        const [latest] = await scanViewableDiaries(deps, tx, {
          viewerId,
          where: and(feedOwnerCondition(viewerId), eq(users.id, owner.id)) ?? feedOwnerCondition(viewerId),
          order: [desc(diaries.diaryDate), desc(diaries.id)],
          limit: 1,
        });
        if (latest) withLatest.push({ owner, latestDate: latest.diaryDate });
      }
      withLatest.sort((x, y) => (x.latestDate === y.latestDate ? compareText(x.owner.handle, y.owner.handle) : x.latestDate < y.latestDate ? 1 : -1));
      const found = withLatest
        .filter((r) => !cursor || r.latestDate < cursor.date || (r.latestDate === cursor.date && r.owner.handle > cursor.handle))
        .slice(0, query.limit + 1);
      // 返す所有者の飾りだけを、一覧と同じ閲覧条件で1回で読む(閲覧できない所有者の飾りは読まない)
      const shown = await coversFor(deps, tx, feedOwnerCondition(viewerId), found.slice(0, query.limit).map((r) => r.owner.id), 'front');
      return { rows: found, covers: shown };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
  const covers: NotebookCover[] = rows.slice(0, query.limit).map((r) => ({
    author: summaryOf(r.owner),
    latestDate: r.latestDate,
    coverDecorations: decorations.get(r.owner.id) ?? [],
  }));
  const last = covers.at(-1);
  return { items: covers, nextCursor: rows.length > query.limit && last ? encodeCoverCursor({ date: last.latestDate, handle: last.author.handle }) : null };
}

/** ハンドル(a-z0-9_)の並べ替え。SQL の `asc(users.handle)` と同じ順になる文字コード順 */
const compareText = (x: string, y: string) => (x === y ? 0 : x < y ? -1 : 1);

/** 読み取りの文脈。走査(第2段)に閲覧者と復号の道具が要る(057) */
type Reader = { deps: AppDeps; tx: Tx; viewerId: string };

/** 日記の行(日付の列)から前後の端を求めるための、閲覧できる行の読み取り。本人以外には下書きを含めない(057) */
async function rowsWhere({ deps, tx, viewerId }: Reader, where: SQL, condition: SQL | undefined, order: SQL, count: number) {
  const rows = await scanViewableDiaries(deps, tx, { viewerId, where: and(where, condition) ?? where, order: [order], limit: count });
  return attachOwners(tx, rows);
}

async function existsWhere(reader: Reader, where: SQL, condition: SQL): Promise<boolean> {
  return (await rowsWhere(reader, where, condition, asc(diaries.diaryDate), 1)).length > 0;
}

/**
 * ノートの1まとまり(日付の古い順)を読む。境界は diary_date の比較だけ(1人1日1件の一意制約)。
 * 反対側の端は、返す最初/最後の日付より外に行があるかを1行だけ読んで決める。items が空なら両方 false
 */
async function readSlice(reader: Reader, where: SQL, query: z.infer<typeof pageQuerySchema>, date?: string) {
  const { limit, before, after, start } = query;
  if (date) {
    // その日付の日記と、前後それぞれ limit 件。その日付の日記がなければ 404(存在しない・閲覧できないと区別しない)
    const [center] = await rowsWhere(reader, where, eq(diaries.diaryDate, date), asc(diaries.diaryDate), 1);
    if (!center) throw errors.notFound();
    const older = await rowsWhere(reader, where, lt(diaries.diaryDate, date), desc(diaries.diaryDate), limit + 1);
    const newer = await rowsWhere(reader, where, gt(diaries.diaryDate, date), asc(diaries.diaryDate), limit + 1);
    return {
      items: [...older.slice(0, limit).reverse(), center, ...newer.slice(0, limit)],
      hasOlder: older.length > limit,
      hasNewer: newer.length > limit,
    };
  }
  if (start) {
    // 027: 最も古い日記から limit 件。古い側にはもう何もない
    const rows = await rowsWhere(reader, where, undefined, asc(diaries.diaryDate), limit + 1);
    return { items: rows.slice(0, limit), hasOlder: false, hasNewer: rows.length > limit };
  }
  if (after) {
    const rows = await rowsWhere(reader, where, gt(diaries.diaryDate, after), asc(diaries.diaryDate), limit + 1);
    const items = rows.slice(0, limit);
    const first = items[0];
    return { items, hasNewer: rows.length > limit, hasOlder: first ? await existsWhere(reader, where, lt(diaries.diaryDate, first.diary.diaryDate)) : false };
  }
  const rows = await rowsWhere(reader, where, before ? lt(diaries.diaryDate, before) : undefined, desc(diaries.diaryDate), limit + 1);
  const items = rows.slice(0, limit).reverse();
  const last = items.at(-1);
  return {
    items,
    hasOlder: rows.length > limit,
    hasNewer: before && last ? await existsWhere(reader, where, gt(diaries.diaryDate, last.diary.diaryDate)) : false,
  };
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
    assertSinglePointer((k) => c.req.queries(k));
    const query = parse(pageQuerySchema, c.req.query());
    const owner = await resolveVisibleUser(deps, userId, c.req.param('handle'));
    if (!(await canViewDiaries(deps.db, userId, owner.id))) throw errors.notFound();
    const where = and(eq(users.id, owner.id), viewableOwnerCondition(userId));
    if (!where) throw new Error('閲覧条件を組み立てられませんでした');
    // date が実在する日付でなければ、日記がない場合と同じ 404(422 にしない。FR-017)
    const dateParam = c.req.query('date');
    const date = dateParam === undefined ? undefined : diaryDateSchema.safeParse(dateParam).data;
    if (dateParam !== undefined && date === undefined) throw errors.notFound();
    const slice = await deps.db.transaction(
      async (tx) => {
        const reader = { deps, tx, viewerId: userId };
        const read = await readSlice(reader, where, query, date);
        // 027: 表紙のラベル用。items と同じトランザクション・同じ閲覧条件で、閲覧できる最新の日付を読む(0件なら null)。
        // 057: 本人以外には、下書きでない最新の日付
        const [latest] = await rowsWhere(reader, where, undefined, desc(diaries.diaryDate), 1);
        // 035: 表紙の飾り。items・latestDate と同じトランザクション・同じ閲覧条件で、持ち主の1人分だけ読む
        const covers = await coversFor(deps, tx, where, [owner.id], 'front');
        // 038: 裏表紙の飾り。表紙と同じトランザクション・同じ閲覧条件で読む(一覧には含めない)
        const backCovers = await coversFor(deps, tx, where, [owner.id], 'back');
        return {
          ...read,
          items: await toListedItems(deps, tx, userId, read.items),
          latestDate: latest?.diary.diaryDate ?? null,
          coverDecorations: covers.get(owner.id) ?? [],
          backCoverDecorations: backCovers.get(owner.id) ?? [],
        };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    return c.json(slice);
  });
}
