// 「いいね」・コメントの保存と読み込み。書き手・本文・未読の印は1つの暗号文に封印する(data-model.md §2)
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { commentBodySchema } from '@diary/shared';
import type { AppDeps } from '../app.ts';
import { aad } from '../platform/crypto.ts';
import type { Db } from '../platform/db/client.ts';
import { diaryComments, diaryLikes } from '../platform/db/schema.ts';

type Deps = Pick<AppDeps, 'db' | 'cipher' | 'secrets'>;
/** トランザクション内の DB(Db と同じ select・insert・delete を持つ) */
type Executor = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;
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

/** 「いいね」を付ける。他人の反応なので未読(unread: 1)で作る。すでにあれば何もせず undefined を返す(冪等) */
export async function insertLike(deps: Deps, diaryId: string, userId: string, db: Executor = deps.db): Promise<LikeRow | undefined> {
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
export async function insertComment(deps: Deps, diaryId: string, userId: string, body: string, unread: boolean, db: Executor = deps.db): Promise<CommentRow> {
  const id = randomUUID();
  const content = { authorId: userId, body, unread: unread ? 1 : 0 };
  const [row] = await db
    .insert(diaryComments)
    .values({ id, diaryId, authorTag: authorTag(deps, diaryId, userId), ...seal(deps, 'diary.comment', diaryId, id, content) })
    .returning();
  if (!row) throw new Error('コメントを保存できませんでした');
  return row;
}
