// 絵日記の閲覧条件。SQL の述語として1箇所で定義し、単体の判定と一覧の取得の両方で使う(憲章の原則 VII)
import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { diaryDateSchema, handleSchema } from '@diary/shared';
import type { AppDeps } from '../app.ts';
import {
  diaryListColumns,
  findDiary,
  parseStoredJson,
  type DiaryListRow,
  type ParsedStored,
  type Tx,
} from '../diaries/repository.ts';
import type { Db } from '../platform/db/client.ts';
import { blocks, diaries, follows, users } from '../platform/db/schema.ts';
import { errors } from '../platform/errors.ts';
import { findUserByHandle, type UserRow } from '../profile/account.ts';

/**
 * a と b の間に、どちらかの向きのブロックがある(SQL の述語)。
 * 「どちらかの向きのブロック」の定義はここと blockedUserIds だけ(憲章 VII。research.md §8)
 */
function blockedBetween(a: SQL, b: SQL | string): SQL {
  return sql`exists (
    select 1 from ${blocks}
    where (${blocks.blockerId} = ${a} and ${blocks.blockedId} = ${b})
       or (${blocks.blockerId} = ${b} and ${blocks.blockedId} = ${a})
  )`;
}

/**
 * `users` の行(絵日記の所有者)を viewerId が閲覧できる条件。
 * 本人、または「公開」かつ「承認済みのフォロー」かつ「どちらの方向にもブロックがない」場合のみ。
 */
export function viewableOwnerCondition(viewerId: string): SQL {
  return sql`(
    ${users.id} = ${viewerId}
    or (
      ${users.visibility} = 'public'
      and exists (
        select 1 from ${follows}
        where ${follows.followerId} = ${viewerId}
          and ${follows.followeeId} = ${users.id}
          and ${follows.status} = 'approved'
      )
      and not ${blockedBetween(sql`${users.id}`, viewerId)}
    )
  )`;
}

export async function canViewDiaries(db: Db, viewerId: string | null, ownerId: string): Promise<boolean> {
  if (viewerId === null) return false;
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, ownerId), viewableOwnerCondition(viewerId)));
  return rows.length === 1;
}

/**
 * viewerId とどちらかの向きにブロックがある利用者の ID(自分がブロックした相手と、自分をブロックした相手)。
 * 第三者の日記の上で、ブロックの関係にある利用者どうしの反応を隠すために使う(011 FR-008c)
 */
export async function blockedUserIds(db: Pick<Db, 'select'>, viewerId: string): Promise<Set<string>> {
  const rows = await db
    .select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
    .from(blocks)
    .where(or(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, viewerId)));
  return new Set(rows.map((r) => (r.blockerId === viewerId ? r.blockedId : r.blockerId)));
}

/**
 * プロフィール(ニックネームとプロフィール画像)を閲覧できるか。
 * ログイン中で、どちらの方向にもブロックがなければ閲覧できる(FR-030)。
 */
export async function canSeeProfile(db: Db, viewerId: string, ownerId: string): Promise<boolean> {
  if (viewerId === ownerId) return true;
  return !(await blockedUserIds(db, viewerId)).has(ownerId);
}

/**
 * 057: 閲覧条件の第2段(復号後)。本人には下書きも公開済みも見え、本人以外には公開済みだけが見える。
 * 下書きの規則の唯一の定義(ADR-0030、research.md §3)。ほかのファイルでは状態による可否を判定しない
 */
export function isDiaryVisibleTo(viewerId: string, ownerId: string, draft: boolean): boolean {
  return ownerId === viewerId || !draft;
}

/** 日記の行の下書きの状態だけを読む。書記素は数えない(走査の速度のため。research.md §4) */
export function readDraft(deps: Pick<AppDeps, 'cipher'>, row: Pick<DiaryListRow, 'id' | 'contentEnc' | 'keyVersion'>): boolean {
  return parseStoredJson(deps, row).draft;
}

/** 走査が1回に読む行の数(own-list.ts と同じ) */
const SCAN_SIZE = 100;

/**
 * 057: 第1段(SQL の where。viewableOwnerCondition を含む)で絞った日記の行を order の順に size 件ずつ読み、
 * 第2段(isDiaryVisibleTo)と任意の accept を満たす行だけを、limit 件たまるか行がなくなるまで集める。
 * 一覧・ノート・カレンダーの印・検索が共有する、本人以外の経路の走査(SC-001)。
 * order は同じ行が2回現れない全順序にする(読み進めは offset)。呼び出し側が読み取り専用の1つのトランザクションを渡し、
 * 同じ時点を見る。accept は、解釈済みの JSON を見て照合する(1回の復号で済ませるため。検索で使う)
 */
export async function scanViewableDiaries(
  deps: Pick<AppDeps, 'cipher'>,
  tx: Tx,
  options: {
    viewerId: string;
    where: SQL;
    order: SQL[];
    limit: number;
    size?: number;
    accept?: (parsed: ParsedStored) => boolean;
    /**
     * 続きの読み方。渡すと、offset ではなく「直前に読んだ最後の行の次」から読む(キーセット。件数が多いときの検索が、
     * 読む位置が進むほど遅くならないようにする)。start は最初の 1 回の開始位置(カーソル)の条件
     */
    keyset?: { start?: SQL | undefined; after: (last: DiaryListRow) => SQL | undefined };
  },
): Promise<DiaryListRow[]> {
  const size = options.size ?? SCAN_SIZE;
  const found: DiaryListRow[] = [];
  let last: DiaryListRow | undefined;
  for (let offset = 0; found.length < options.limit; offset += size) {
    const { keyset } = options;
    const where = keyset ? and(options.where, last ? keyset.after(last) : keyset.start) : options.where;
    const query = tx
      .select(diaryListColumns)
      .from(diaries)
      .innerJoin(users, eq(users.id, diaries.userId))
      .where(where)
      .orderBy(...options.order)
      .limit(size);
    const rows = await (keyset ? query : query.offset(offset));
    last = rows.at(-1);
    for (const row of rows) {
      const parsed = parseStoredJson(deps, row);
      if (!isDiaryVisibleTo(options.viewerId, row.userId, parsed.draft)) continue;
      if (options.accept && !options.accept(parsed)) continue;
      found.push(row);
      if (found.length >= options.limit) break;
    }
    if (rows.length < size) break;
  }
  return found;
}

/** 日記の行に、その所有者の行を付ける(一覧の項目を作る前の共通の処理) */
export async function attachOwners(tx: Tx, rows: DiaryListRow[]): Promise<{ diary: DiaryListRow; owner: UserRow }[]> {
  if (rows.length === 0) return [];
  const owners = await tx.select().from(users).where(inArray(users.id, [...new Set(rows.map((r) => r.userId))]));
  const ownerOf = new Map(owners.map((o) => [o.id, o]));
  return rows.map((diary) => {
    const owner = ownerOf.get(diary.userId);
    if (!owner) throw new Error('日記の所有者を読み込めませんでした');
    return { diary, owner };
  });
}

/**
 * 閲覧できる所有者と日記を解決する。権限がない場合も存在しない場合も、不正なハンドル・日付も、同じ 404。
 * 日記の閲覧と、「いいね」・コメントのすべてのエンドポイントが最初に通す(011 research.md §1)
 */
export async function resolveViewableDiary(
  deps: Pick<AppDeps, 'db' | 'cipher'>,
  viewerId: string,
  handleParam: string,
  dateParam: string,
) {
  const handle = handleSchema.safeParse(handleParam);
  const date = diaryDateSchema.safeParse(dateParam);
  if (!handle.success || !date.success) throw errors.notFound();
  const owner = await findUserByHandle(deps, handle.data);
  if (!owner || !(await canViewDiaries(deps.db, viewerId, owner.id))) throw errors.notFound();
  const row = await findDiary(deps, owner.id, date.data);
  if (!row) throw errors.notFound();
  // 057: 第2段。本人以外には、下書きは存在しない日付と同じ 404
  if (!isDiaryVisibleTo(viewerId, owner.id, readDraft(deps, row))) throw errors.notFound();
  return { owner, row };
}

/**
 * 057: 反応(いいね・コメント)を付けられる日記を解決する。閲覧できる公開済みの日記だけ。
 * 下書きには、本人を含めただれも反応を付けられない(FR-005)。存在しない場合と同じ 404
 */
export async function resolveReactableDiary(
  deps: Pick<AppDeps, 'db' | 'cipher'>,
  viewerId: string,
  handleParam: string,
  dateParam: string,
) {
  const resolved = await resolveViewableDiary(deps, viewerId, handleParam, dateParam);
  if (readDraft(deps, resolved.row)) throw errors.notFound();
  return resolved;
}
