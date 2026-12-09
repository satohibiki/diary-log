// 「いいね」・コメントの保存と読み込み。書き手・本文・未読の印は1つの暗号文に封印する(data-model.md §2)
import { randomUUID } from 'node:crypto';
import { and, asc, eq, getTableColumns, gt, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { commentBodySchema } from '@diary/shared';
import type { AppDeps } from '../app.ts';
import { errors } from '../platform/errors.ts';
import { aad } from '../platform/crypto.ts';
import type { Db } from '../platform/db/client.ts';
import { diaries, diaryComments, diaryLikes, users } from '../platform/db/schema.ts';
import type { UserRow } from '../profile/account.ts';

type Deps = Pick<AppDeps, 'db' | 'cipher' | 'secrets'>;
/** トランザクション内の DB(Db と同じ select・insert・delete を持つ) */
type Executor = Pick<Db, 'select' | 'selectDistinct' | 'insert' | 'update' | 'delete'>;
export type LikeRow = typeof diaryLikes.$inferSelect;
export type CommentRow = typeof diaryComments.$inferSelect;

/** 復号して検証した内容。unread の真偽と保存値 0 / 1 の変換はこのファイルだけで行う */
export type StoredLike = { userId: string; unread: boolean };
export type StoredComment = { authorId: string; body: string; unread: boolean };

/** 保存する未読の印は必ず 0 / 1(固定長)で、キーを省かない。値によって暗号文の長さが変わらない(FR-014c) */
const unreadSchema = z.union([z.literal(0), z.literal(1)]);
const storedLikeSchema = z.strictObject({ userId: z.uuid(), unread: unreadSchema });
const storedCommentSchema = z.strictObject({ authorId: z.uuid(), body: commentBodySchema, unread: unreadSchema });

/** 保存できない内容。メッセージには反応の内容を含めない(憲章 III・VIII) */
const invalidStored = () => new Error('保存されている反応の内容が不正です');

/**
 * 日記ごとの書き手の仮名。日記が違えば値が変わるため、日記をまたいで同じ人の反応を結び付けられない(research.md §5)。
 * 「いいね」の重複の防止、自分の反応の判定、退会時の削除に使う
 */
export function authorTag(deps: Pick<AppDeps, 'secrets'>, diaryId: string, userId: string): Buffer {
  return deps.secrets.hmac('reaction-author', `${diaryId}:${userId}`);
}

function seal(deps: Pick<AppDeps, 'cipher'>, kind: 'diary.like' | 'diary.comment', diaryId: string, id: string, content: object) {
  const sealed = deps.cipher.encrypt(Buffer.from(JSON.stringify(content)), aad(kind, `${diaryId}:${id}`));
  return { contentEnc: sealed.ciphertext, keyVersion: sealed.keyVersion };
}

function open(deps: Pick<AppDeps, 'cipher'>, kind: 'diary.like' | 'diary.comment', row: Pick<LikeRow, 'id' | 'diaryId' | 'contentEnc' | 'keyVersion'>): unknown {
  const plaintext = deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad(kind, `${row.diaryId}:${row.id}`)).toString('utf8');
  try {
    return JSON.parse(plaintext);
  } catch {
    throw invalidStored();
  }
}

/** 行の改ざんの検出: 平文の author_tag が、復号した書き手から求めた値と一致すること */
function checkTag(deps: Pick<AppDeps, 'secrets'>, row: Pick<LikeRow, 'diaryId' | 'authorTag'>, userId: string): void {
  if (Buffer.compare(row.authorTag, authorTag(deps, row.diaryId, userId)) !== 0) throw invalidStored();
}

export function readLike(deps: Pick<AppDeps, 'cipher' | 'secrets'>, row: LikeRow): StoredLike {
  const parsed = storedLikeSchema.safeParse(open(deps, 'diary.like', row));
  if (!parsed.success) throw invalidStored();
  checkTag(deps, row, parsed.data.userId);
  return { userId: parsed.data.userId, unread: parsed.data.unread === 1 };
}

export function readComment(deps: Pick<AppDeps, 'cipher' | 'secrets'>, row: CommentRow): StoredComment {
  const parsed = storedCommentSchema.safeParse(open(deps, 'diary.comment', row));
  if (!parsed.success) throw invalidStored();
  checkTag(deps, row, parsed.data.authorId);
  return { authorId: parsed.data.authorId, body: parsed.data.body, unread: parsed.data.unread === 1 };
}

/**
 * 書き手の利用者の行を共有ロックする。退会(deleteReactionsBy の前に同じ行を排他ロックする)と同時に書き込まれた反応が、
 * 削除されずに残らないようにする: 退会が先なら、ここは待たされ、行がなくなったことで拒否される(401)。書き込みが先なら、
 * 退会は書き込みの確定を待ってから反応を削除する(憲章 II、FR-012)
 */
async function lockWriter(db: Executor, userId: string): Promise<void> {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('share');
  if (rows.length === 0) throw errors.unauthorized();
}

/** 「いいね」を付ける。他人の反応なので未読(unread: 1)で作る。すでにあれば何もせず undefined を返す(冪等) */
export async function insertLike(deps: Deps, diaryId: string, userId: string, db?: Executor): Promise<LikeRow | undefined> {
  if (db === undefined) return deps.db.transaction((tx) => insertLike(deps, diaryId, userId, tx));
  await lockWriter(db, userId);
  const id = randomUUID();
  const content = { userId, unread: 1 };
  const [row] = await db
    .insert(diaryLikes)
    .values({ id, diaryId, authorTag: authorTag(deps, diaryId, userId), ...seal(deps, 'diary.like', diaryId, id, content) })
    .onConflictDoNothing({ target: [diaryLikes.diaryId, diaryLikes.authorTag] })
    .returning();
  return row;
}

/** コメントを投稿する。他人のコメントは未読、本人の返信は既読で作る(FR-014) */
export async function insertComment(deps: Deps, diaryId: string, userId: string, body: string, unread: boolean, db?: Executor): Promise<CommentRow> {
  if (db === undefined) return deps.db.transaction((tx) => insertComment(deps, diaryId, userId, body, unread, tx));
  await lockWriter(db, userId);
  const id = randomUUID();
  const content = { authorId: userId, body, unread: unread ? 1 : 0 };
  const [row] = await db
    .insert(diaryComments)
    .values({ id, diaryId, authorTag: authorTag(deps, diaryId, userId), ...seal(deps, 'diary.comment', diaryId, id, content) })
    .returning();
  if (!row) throw new Error('コメントを保存できませんでした');
  return row;
}

/** 日記の「いいね」を付けた順(seq の昇順)に、復号して返す */
export async function listLikes(deps: Deps, diaryId: string, db: Executor = deps.db): Promise<{ row: LikeRow; stored: StoredLike }[]> {
  const rows = await db.select().from(diaryLikes).where(eq(diaryLikes.diaryId, diaryId)).orderBy(asc(diaryLikes.seq));
  return rows.map((row) => ({ row, stored: readLike(deps, row) }));
}

/**
 * 閲覧者自身が「いいね」済みの日記の ID(一覧の表示用)。閲覧者の仮名だけで探すため、他人の行は読まない(012 research.md §2)。
 * 読んだ行は復号し、書き手が閲覧者であることを確かめる(不一致は改ざんとして失敗する)
 */
export async function likedDiaryIds(deps: Deps, diaryIds: readonly string[], viewerId: string, db: Executor = deps.db): Promise<Set<string>> {
  if (diaryIds.length === 0) return new Set();
  const tags = diaryIds.map((id) => authorTag(deps, id, viewerId));
  const rows = await db
    .select()
    .from(diaryLikes)
    .where(and(inArray(diaryLikes.diaryId, [...diaryIds]), inArray(diaryLikes.authorTag, tags)));
  const result = new Set<string>();
  for (const row of rows) {
    if (readLike(deps, row).userId !== viewerId) throw invalidStored();
    result.add(row.diaryId);
  }
  return result;
}

/** 「いいね」を外す。仮名で探すため、書き手の ID を復号して比べる必要がない。なければ何もしない(冪等) */
export async function deleteLike(deps: Deps, diaryId: string, userId: string, db: Executor = deps.db): Promise<void> {
  await db.delete(diaryLikes).where(and(eq(diaryLikes.diaryId, diaryId), eq(diaryLikes.authorTag, authorTag(deps, diaryId, userId))));
}

/** 反応の書き手の利用者(ニックネーム・アバターの有無を読む)。存在しない利用者は含まれない */
export async function usersByIds(deps: Pick<AppDeps, 'db'>, ids: readonly string[], db: Executor = deps.db): Promise<Map<string, UserRow>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select().from(users).where(inArray(users.id, [...new Set(ids)]));
  return new Map(rows.map((row) => [row.id, row]));
}

/** その日記の「いいね」またはコメントを ID で探す(アバターの配信用。両方のテーブルから探す) */
export async function findReactionWriter(deps: Deps, diaryId: string, reactionId: string): Promise<string | undefined> {
  const [like] = await deps.db.select().from(diaryLikes).where(and(eq(diaryLikes.diaryId, diaryId), eq(diaryLikes.id, reactionId)));
  if (like) return readLike(deps, like).userId;
  const [comment] = await deps.db.select().from(diaryComments).where(and(eq(diaryComments.diaryId, diaryId), eq(diaryComments.id, reactionId)));
  return comment ? readComment(deps, comment).authorId : undefined;
}

/**
 * 日記のコメントを投稿順(seq の昇順)に、afterSeq より後から limit 件まで読んで復号する。
 * afterSeq は前のページの最後のコメントの seq(カーソルの中身)。その行が削除されていても続きを返す
 */
export async function listComments(
  deps: Deps,
  diaryId: string,
  afterSeq: number | undefined,
  limit: number,
  db: Executor = deps.db,
): Promise<{ row: CommentRow; stored: StoredComment }[]> {
  const rows = await db
    .select()
    .from(diaryComments)
    .where(and(eq(diaryComments.diaryId, diaryId), afterSeq === undefined ? undefined : gt(diaryComments.seq, afterSeq)))
    .orderBy(asc(diaryComments.seq))
    .limit(limit);
  return rows.map((row) => ({ row, stored: readComment(deps, row) }));
}

/** その日記のコメントを ID で探して復号する。その日記のコメントでなければ undefined */
export async function findComment(
  deps: Deps,
  diaryId: string,
  commentId: string,
  db: Executor = deps.db,
): Promise<{ row: CommentRow; stored: StoredComment } | undefined> {
  const [row] = await db.select().from(diaryComments).where(and(eq(diaryComments.diaryId, diaryId), eq(diaryComments.id, commentId)));
  return row ? { row, stored: readComment(deps, row) } : undefined;
}

/** コメントを削除する。行ごと消えるため、未読の印も消える(FR-014b) */
export async function deleteComment(deps: Pick<AppDeps, 'db'>, commentId: string, db: Executor = deps.db): Promise<void> {
  await db.delete(diaryComments).where(eq(diaryComments.id, commentId));
}

/** 本人の日記のうち、未読の「いいね」・コメントを1件以上持つ日記の ID(本人専用。件数は求めない) */
export async function diariesWithUnread(deps: Deps, diaryIds: readonly string[], db: Executor = deps.db): Promise<Set<string>> {
  if (diaryIds.length === 0) return new Set();
  const result = new Set<string>();
  for (const row of await db.select().from(diaryLikes).where(inArray(diaryLikes.diaryId, [...diaryIds]))) {
    if (!result.has(row.diaryId) && readLike(deps, row).unread) result.add(row.diaryId);
  }
  for (const row of await db.select().from(diaryComments).where(inArray(diaryComments.diaryId, [...diaryIds]))) {
    if (!result.has(row.diaryId) && readComment(deps, row).unread) result.add(row.diaryId);
  }
  return result;
}

/**
 * 本人の日記に付いた未読の「いいね」・コメントの件数の合計(014、ADR-0015)。保存せず、呼ぶたびに全件を復号して数える。
 * 復号・検証できない行は失敗にする(少ない件数で隠さない。憲章 VIII)。2つの読み込みは同じ時点の状態にそろえる
 */
export async function countUnreadReactions(deps: Deps, ownerId: string): Promise<number> {
  return deps.db.transaction(
    async (tx) => {
      const likes = await tx
        .select(getTableColumns(diaryLikes))
        .from(diaryLikes)
        .innerJoin(diaries, eq(diaries.id, diaryLikes.diaryId))
        .where(eq(diaries.userId, ownerId));
      const comments = await tx
        .select(getTableColumns(diaryComments))
        .from(diaryComments)
        .innerJoin(diaries, eq(diaries.id, diaryComments.diaryId))
        .where(eq(diaries.userId, ownerId));
      return likes.filter((row) => readLike(deps, row).unread).length + comments.filter((row) => readComment(deps, row).unread).length;
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

/**
 * 指定した反応(ID)を既読にする。未読の行だけを、未読の印を 0 にして封印し直す。日時・回数は記録しない(FR-014c)。
 * 指定されなかった反応(読み込み後に付いたもの、まだ表示していないもの)は未読のまま残る(SC-010)。
 * その日記のものでない ID は無視する
 */
export async function markRead(deps: Deps, diaryId: string, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await deps.db.transaction(async (tx) => {
    const likeRows = await tx.select().from(diaryLikes).where(and(eq(diaryLikes.diaryId, diaryId), inArray(diaryLikes.id, [...ids])));
    for (const row of likeRows) {
      const stored = readLike(deps, row);
      if (!stored.unread) continue;
      await tx.update(diaryLikes).set(seal(deps, 'diary.like', diaryId, row.id, { userId: stored.userId, unread: 0 })).where(eq(diaryLikes.id, row.id));
    }
    const commentRows = await tx.select().from(diaryComments).where(and(eq(diaryComments.diaryId, diaryId), inArray(diaryComments.id, [...ids])));
    for (const row of commentRows) {
      const stored = readComment(deps, row);
      if (!stored.unread) continue;
      const content = { authorId: stored.authorId, body: stored.body, unread: 0 };
      await tx.update(diaryComments).set(seal(deps, 'diary.comment', diaryId, row.id, content)).where(eq(diaryComments.id, row.id));
    }
  });
}

/**
 * 退会する利用者が、他の日記に付けた「いいね」・コメントをすべて削除する(FR-012)。書き手は暗号化されているため、
 * 反応が付いている日記ごとに、その利用者の仮名(日記ごとに異なる)を計算して一致する行を削除する(research.md §5)。
 * 利用者の行を削除する前に、同じトランザクションの中で呼ぶ。自分の日記への反応は、日記の削除のカスケードで消える
 */
export async function deleteReactionsBy(deps: Pick<AppDeps, 'secrets'>, userId: string, db: Executor): Promise<void> {
  // 先に利用者の行を排他ロックする。これ以降に始まる書き込みは待たされ、確定したものはこの後の検索で見える(lockWriter)
  await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
  const diaryIds = new Set([
    ...(await db.selectDistinct({ diaryId: diaryLikes.diaryId }).from(diaryLikes)).map((r) => r.diaryId),
    ...(await db.selectDistinct({ diaryId: diaryComments.diaryId }).from(diaryComments)).map((r) => r.diaryId),
  ]);
  for (const diaryId of diaryIds) {
    const tag = authorTag(deps, diaryId, userId);
    await db.delete(diaryLikes).where(and(eq(diaryLikes.diaryId, diaryId), eq(diaryLikes.authorTag, tag)));
    await db.delete(diaryComments).where(and(eq(diaryComments.diaryId, diaryId), eq(diaryComments.authorTag, tag)));
  }
}
