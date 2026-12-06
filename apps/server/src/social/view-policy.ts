// 絵日記の閲覧条件。SQL の述語として1箇所で定義し、単体の判定と一覧の取得の両方で使う(憲章の原則 VII)
import { and, eq, or, sql, type SQL } from 'drizzle-orm';
import { diaryDateSchema, handleSchema } from '@diary/shared';
import type { AppDeps } from '../app.ts';
import { findDiary } from '../diaries/repository.ts';
import type { Db } from '../platform/db/client.ts';
import { blocks, follows, users } from '../platform/db/schema.ts';
import { errors } from '../platform/errors.ts';
import { findUserByHandle } from '../profile/account.ts';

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
 * 閲覧できる所有者と日記を解決する。権限がない場合も存在しない場合も、不正なハンドル・日付も、同じ 404。
 * 日記の閲覧と、「いいね」・コメントのすべてのエンドポイントが最初に通す(011 research.md §1)
 */
export async function resolveViewableDiary(
  deps: Pick<AppDeps, 'db'>,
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
  return { owner, row };
}
