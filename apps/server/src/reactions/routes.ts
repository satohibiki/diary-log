// 「いいね」・コメントのエンドポイント。すべて最初に閲覧判定(resolveViewableDiary)を通す(FR-004)。
// 判定の順序: 認証 → 回数制限 → 入力の検証 → 閲覧判定 → 反応の存在と権限 → 本人の「いいね」(409)→ 処理。
// 入力の検証と回数制限は日記の有無・関係に依存しないため、閲覧判定より前に置いても存在は分からない(research.md §2)
import { z } from 'zod';
import {
  commentCreateSchema,
  likeBodySchema,
  type Comment,
  type CommentPage,
  type LikeList,
  type LikeState,
  type ReactionAuthor,
  type UnreadCount,
} from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { querySchema } from '../diaries/cursor.ts';
import { pageOwnDiaries } from '../diaries/own-list.ts';
import { findDiary } from '../diaries/repository.ts';
import { requireAuth } from '../auth/middleware.ts';
import { aad } from '../platform/crypto.ts';
import { isForeignKeyViolation } from '../platform/db/errors.ts';
import type { UserRow } from '../profile/account.ts';
import {
  countUnreadReactions,
  deleteComment,
  deleteLike,
  diariesWithUnread,
  markRead,
  findComment,
  findReactionWriter,
  insertComment,
  insertLike,
  listComments,
  listLikes,
  usersByIds,
  type CommentRow,
  type StoredComment,
} from './repository.ts';
import { errors } from '../platform/errors.ts';
import { parse, uuidSchema } from '../platform/validation.ts';
import { diaryDateSchema } from '@diary/shared';
import { findUserById } from '../profile/account.ts';
import { resolveReactableDiary, resolveViewableDiary } from '../social/view-policy.ts';
import { countsFor, countVisibleReactions, hiddenWriters, visibleWriter } from './visibility.ts';

/** 回数制限の値(research.md §10)。拒否された要求も数える */
const LIKE_LIMIT = { name: 'like-toggle', limit: 30, windowSeconds: 60 } as const;
const COMMENT_LIMIT = { name: 'comment-post', limit: 10, windowSeconds: 60 } as const;
const COMMENT_DAILY_LIMIT = { name: 'comment-post-daily', limit: 100, windowSeconds: 86_400 } as const;

/** 投稿の本文の検証。理由の code だけを返し、入力の値を含めない */
const COMMENT_CODES = new Set(['empty', 'too_long', 'control_character']);

/** コメントの一覧のクエリ。不正な値は項目名だけを返し、値を含めない */
const commentQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
});

/** 既読にする反応の ID。1回に送れる数に上限を置く */
const READ_IDS_MAX = 1000;
const readBodySchema = z.strictObject({ ids: z.array(z.uuid()).max(READ_IDS_MAX) });

/**
 * カーソルは、前のページの最後に表示したコメントの seq を暗号化した不透明な値(seq・ID を外に出さない)。
 * コメントが削除されても続きから読める。他の日記のカーソルや改ざんは復号できず、形式の不正と同じ扱いにする
 */
function encodeCursor(deps: Pick<AppDeps, 'cipher'>, diaryId: string, seq: number): string {
  const sealed = deps.cipher.encrypt(Buffer.from(String(seq)), aad('comment.cursor', diaryId));
  const version = Buffer.alloc(4);
  version.writeUInt32BE(sealed.keyVersion);
  return Buffer.concat([version, sealed.ciphertext]).toString('base64url');
}
function decodeCursor(deps: Pick<AppDeps, 'cipher'>, diaryId: string, raw: string): number | undefined {
  try {
    const bytes = Buffer.from(raw, 'base64url');
    if (bytes.length <= 4 || bytes.toString('base64url') !== raw) return undefined;
    const seq = deps.cipher.decrypt(bytes.subarray(4), bytes.readUInt32BE(0), aad('comment.cursor', diaryId)).toString('utf8');
    return /^\d{1,15}$/.test(seq) ? Number(seq) : undefined;
  } catch {
    return undefined;
  }
}

export function reactionRoutes(api: ApiApp, deps: AppDeps): void {
  const full = requireAuth('full');
  const base = '/users/:handle/diaries/:date';

  /** 閲覧できる日記を解決する。ここを通らない反応の処理はない */
  const viewable = (c: { get: (key: 'session') => { userId: string }; req: { param: (name: string) => string } }) =>
    resolveViewableDiary(deps, c.get('session').userId, c.req.param('handle'), c.req.param('date'));

  /** 057: 反応を付ける(追加・解除・コメントの投稿)日記を解決する。下書きには、本人を含めてだれも付けられない(FR-005) */
  const reactable = (c: { get: (key: 'session') => { userId: string }; req: { param: (name: string) => string } }) =>
    resolveReactableDiary(deps, c.get('session').userId, c.req.param('handle'), c.req.param('date'));

  /** 判定の後に日記が削除されていた場合(外部キー違反)は、存在しない日記と同じ 404 にする(research.md §3) */
  const guardDeleted = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      if (isForeignKeyViolation(error)) throw errors.notFound();
      throw error;
    }
  };

  /**
   * 反応の書き手の表示。ハンドル(ID)・メールアドレスを含めない(FR-020)。
   * アバターは反応ごとの URL で配信し、書き手の ID を URL にも出さない(research.md §9)
   */
  const authorOf = (
    owner: UserRow,
    date: string,
    reactionId: string,
    writer: UserRow,
    viewerId: string,
  ): ReactionAuthor => ({
    nickname: writer.nickname,
    avatarUrl: writer.avatarEnc === null ? null : `/api/v1/users/${owner.handle}/diaries/${date}/reactions/${reactionId}/avatar`,
    isMe: writer.id === viewerId,
  });

  api.get(`${base}/likes`, full, async (c) => {
    const { userId } = c.get('session');
    const { owner, row } = await viewable(c);
    // 一覧と書き手の読み込みは、同じ時点の状態にそろえる
    const items = await deps.db.transaction(
      async (tx) => {
        const found = await listLikes(deps, row.id, tx);
        const hidden = await hiddenWriters(tx, userId, owner.id);
        const visible = found.filter((f) => !hidden.has(f.stored.userId));
        const writers = await usersByIds(deps, visible.map((f) => f.stored.userId), tx);
        return { found: visible, hidden, writers };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    const list: LikeList = {
      items: items.found.flatMap(({ row: like, stored }) => {
        const writer = visibleWriter(stored.userId, items.hidden, items.writers);
        return writer ? [{ id: like.id, author: authorOf(owner, row.diaryDate, like.id, writer, userId) }] : [];
      }),
      liked: items.found.some((f) => f.stored.userId === userId),
      canLike: owner.id !== userId,
    };
    return c.json(list);
  });

  api.put(`${base}/like`, full, async (c) => {
    const { userId } = c.get('session');
    const { name, limit, windowSeconds } = LIKE_LIMIT;
    await deps.rateLimiter.consume(name, userId, limit, windowSeconds);
    const body = likeBodySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) throw errors.validation([{ field: 'liked', code: 'invalid' }]);
    const { owner, row } = await reactable(c);
    // 本人は自分の日記に「いいね」を付けられない(憲章 VI)。付ける操作も外す操作も同じ 409
    if (owner.id === userId) throw errors.conflict('cannot-like-own-diary', '自分の日記に「いいね」を付けることはできません');
    if (body.data.liked) await guardDeleted(() => insertLike(deps, row.id, userId));
    else await deleteLike(deps, row.id, userId);
    // 書き込みの後に、閲覧画面と同じ規則で数える。画面はこの値で表示を変え、自分で増減しない(020 FR-009)
    const counts = await deps.db.transaction(
      (tx) => countVisibleReactions(deps, [{ id: row.id, ownerId: owner.id }], userId, tx),
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    return c.json({ liked: body.data.liked, likeCount: countsFor(counts, row.id).likeCount } satisfies LikeState);
  });

  const commentOf = (
    owner: UserRow,
    date: string,
    viewerId: string,
    row: CommentRow,
    stored: StoredComment,
    writer: UserRow,
  ): Comment => ({
    id: row.id,
    body: stored.body,
    author: authorOf(owner, date, row.id, writer, viewerId),
    canDelete: stored.authorId === viewerId || owner.id === viewerId,
  });

  api.get(`${base}/comments`, full, async (c) => {
    const { userId } = c.get('session');
    const query = commentQuerySchema.safeParse(c.req.query());
    if (!query.success) {
      throw errors.validation(query.error.issues.map((issue) => ({ field: issue.path.join('.') || 'limit', code: 'invalid' })));
    }
    const { owner, row } = await viewable(c);
    const afterSeq = query.data.cursor === undefined ? undefined : decodeCursor(deps, row.id, query.data.cursor);
    if (query.data.cursor !== undefined && afterSeq === undefined) throw errors.validation([{ field: 'cursor', code: 'invalid' }]);
    const { limit } = query.data;
    const found = await deps.db.transaction(
      async (tx) => {
        // 見えない書き手(ブロックの関係・退会済み)の項目を除いてから limit 件にする。除いたことは件数にもカーソルにも現れない
        const hidden = await hiddenWriters(tx, userId, owner.id);
        const visible: { row: CommentRow; stored: StoredComment; writer: UserRow }[] = [];
        let after = afterSeq;
        for (;;) {
          const rows = await listComments(deps, row.id, after, limit + 1, tx);
          const writers = await usersByIds(deps, rows.filter((r) => !hidden.has(r.stored.authorId)).map((r) => r.stored.authorId), tx);
          for (const r of rows) {
            const writer = visibleWriter(r.stored.authorId, hidden, writers);
            if (writer) visible.push({ ...r, writer });
          }
          if (visible.length > limit || rows.length < limit + 1) return visible;
          after = rows[rows.length - 1]?.row.seq;
        }
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    const page = found.slice(0, limit);
    const last = page.at(-1);
    const result: CommentPage = {
      items: page.map(({ row: comment, stored, writer }) => commentOf(owner, row.diaryDate, userId, comment, stored, writer)),
      nextCursor: found.length > limit && last ? encodeCursor(deps, row.id, last.row.seq) : null,
    };
    return c.json(result);
  });

  api.post(`${base}/comments`, full, async (c) => {
    const { userId } = c.get('session');
    await deps.rateLimiter.consume(COMMENT_LIMIT.name, userId, COMMENT_LIMIT.limit, COMMENT_LIMIT.windowSeconds);
    await deps.rateLimiter.consume(COMMENT_DAILY_LIMIT.name, userId, COMMENT_DAILY_LIMIT.limit, COMMENT_DAILY_LIMIT.windowSeconds);
    const body = commentCreateSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) {
      throw errors.validation(
        body.error.issues.map((issue) => ({
          field: issue.path.join('.') || 'body',
          code: issue.code === 'custom' && COMMENT_CODES.has(issue.message) ? issue.message : 'invalid',
        })),
      );
    }
    const { owner, row } = await reactable(c);
    // 本人の返信は既読、他人のコメントは本人にとって未読(FR-014)
    const created = await guardDeleted(() => insertComment(deps, row.id, userId, body.data.body, owner.id !== userId));
    const writer = (await usersByIds(deps, [userId])).get(userId);
    if (!writer) throw errors.unauthorized();
    return c.json(commentOf(owner, row.diaryDate, userId, created, { authorId: userId, body: body.data.body, unread: owner.id !== userId }, writer), 201);
  });

  /**
   * コメントの削除。書き手か日記の本人だけができる。コメントの形式の不正・その日記のコメントでない・権限がない場合は
   * すべて同じ 404(他人のコメントの存在を知らせない)
   */
  api.delete(`${base}/comments/:commentId`, full, async (c) => {
    const { userId } = c.get('session');
    const { owner, row } = await viewable(c);
    const commentId = uuidSchema.safeParse(c.req.param('commentId'));
    if (!commentId.success) throw errors.notFound();
    const comment = await findComment(deps, row.id, commentId.data);
    if (!comment || (comment.stored.authorId !== userId && owner.id !== userId)) throw errors.notFound();
    await deleteComment(deps, comment.row.id);
    return c.body(null, 204);
  });

  /** 反応の書き手のプロフィール画像。書き手にアバターがない場合も、反応が見つからない場合も同じ 404 */
  api.get(`${base}/reactions/:reactionId/avatar`, full, async (c) => {
    const { userId } = c.get('session');
    const { owner, row } = await viewable(c);
    const reactionId = uuidSchema.safeParse(c.req.param('reactionId'));
    if (!reactionId.success) throw errors.notFound();
    const writerId = await findReactionWriter(deps, row.id, reactionId.data);
    // ブロックの関係にある書き手のアバターも、存在しない反応と同じ 404(FR-008c)
    if (writerId !== undefined && (await hiddenWriters(deps.db, userId, owner.id)).has(writerId)) throw errors.notFound();
    const writer = writerId === undefined ? undefined : (await usersByIds(deps, [writerId])).get(writerId);
    if (!writer?.avatarEnc) throw errors.notFound();
    const image = deps.cipher.decrypt(writer.avatarEnc, writer.keyVersion, aad('user.avatar', writer.id));
    return c.body(new Uint8Array(image), 200, { 'content-type': 'image/webp' });
  });

  // ---- 本人専用(:handle を受け取らない。セッションの本人の日記だけを対象にする。FR-014、FR-014d) ----

  /** 未読の「いいね」・コメントがある、本人の日記の一覧。各項目に反応の件数を持つ(未読の件数は返さない。020)。新しい反応の一覧の画面が使う */
  api.get('/me/reactions/unread', full, async (c) => {
    const query = parse(querySchema, c.req.query());
    const owner = await findUserById(deps, c.get('session').userId);
    return c.json(await pageOwnDiaries(deps, owner, query, (rows, tx) => diariesWithUnread(deps, rows.map((row) => row.id), tx)));
  });

  /** 未読の「いいね」・コメントの件数の合計(ツールバーの件数。014、ADR-0015)。対象を受け取らず、クエリは読まない */
  api.get('/me/reactions/unread-count', full, async (c) => {
    const count = await countUnreadReactions(deps, c.get('session').userId);
    return c.json({ count } satisfies UnreadCount);
  });

  /**
   * 画面に表示した反応(ID)を既読にする。表示していない反応は既読にしない(読み込み後に付いた反応が
   * 表示されないまま既読になるのを防ぐ。監査 M1)。判定の順序: 本文の検証(422)→ 日付の検証(404)→ 本人の日記(404)
   */
  api.post('/me/diaries/:date/reactions/read', full, async (c) => {
    const body = readBodySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) throw errors.validation([{ field: 'ids', code: 'invalid' }]);
    const date = diaryDateSchema.safeParse(c.req.param('date'));
    if (!date.success) throw errors.notFound();
    const row = await findDiary(deps, c.get('session').userId, date.data);
    if (!row) throw errors.notFound();
    await markRead(deps, row.id, body.data.ids);
    return c.body(null, 204);
  });
}
