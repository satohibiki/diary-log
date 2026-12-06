// 「いいね」・コメントのエンドポイント。すべて最初に閲覧判定(resolveViewableDiary)を通す(FR-004)。
// 判定の順序: 認証 → 回数制限 → 入力の検証 → 閲覧判定 → 反応の存在と権限 → 本人の「いいね」(409)→ 処理。
// 入力の検証と回数制限は日記の有無・関係に依存しないため、閲覧判定より前に置いても存在は分からない(research.md §2)
import {
  commentCreateSchema,
  likeBodySchema,
  type LikeList,
  type LikeState,
  type ReactionAuthor,
} from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { querySchema } from '../diaries/cursor.ts';
import { requireAuth } from '../auth/middleware.ts';
import { aad } from '../platform/crypto.ts';
import { isForeignKeyViolation } from '../platform/db/errors.ts';
import type { UserRow } from '../profile/account.ts';
import { deleteLike, findReactionWriter, insertLike, listLikes, usersByIds } from './repository.ts';
import { AppError, errors } from '../platform/errors.ts';
import { parse, uuidSchema } from '../platform/validation.ts';
import { resolveViewableDiary } from '../social/view-policy.ts';

/** 回数制限の値(research.md §10)。拒否された要求も数える */
const LIKE_LIMIT = { name: 'like-toggle', limit: 30, windowSeconds: 60 } as const;
const COMMENT_LIMIT = { name: 'comment-post', limit: 10, windowSeconds: 60 } as const;
const COMMENT_DAILY_LIMIT = { name: 'comment-post-daily', limit: 100, windowSeconds: 86_400 } as const;

/** 投稿の本文の検証。理由の code だけを返し、入力の値を含めない */
const COMMENT_CODES = new Set(['empty', 'too_long', 'control_character']);

export function reactionRoutes(api: ApiApp, deps: AppDeps): void {
  const full = requireAuth('full');
  const base = '/users/:handle/diaries/:date';

  /** 閲覧できる日記を解決する。ここを通らない反応の処理はない */
  const viewable = (c: { get: (key: 'session') => { userId: string }; req: { param: (name: string) => string } }) =>
    resolveViewableDiary(deps, c.get('session').userId, c.req.param('handle'), c.req.param('date'));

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

  // 以降のストーリーで実装する(閲覧判定を通った後の処理)
  const notImplemented = () => new AppError(501, 'not-implemented', '未実装です');

  api.get(`${base}/likes`, full, async (c) => {
    const { userId } = c.get('session');
    const { owner, row } = await viewable(c);
    // 一覧と書き手の読み込みは、同じ時点の状態にそろえる
    const items = await deps.db.transaction(
      async (tx) => {
        const found = await listLikes(deps, row.id, tx);
        const writers = await usersByIds(deps, found.map((f) => f.stored.userId), tx);
        return { found, writers };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    const list: LikeList = {
      items: items.found.flatMap(({ row: like, stored }) => {
        const writer = items.writers.get(stored.userId);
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
    const { owner, row } = await viewable(c);
    // 本人は自分の日記に「いいね」を付けられない(憲章 VI)。付ける操作も外す操作も同じ 409
    if (owner.id === userId) throw errors.conflict('cannot-like-own-diary', '自分の日記に「いいね」を付けることはできません');
    if (body.data.liked) await guardDeleted(() => insertLike(deps, row.id, userId));
    else await deleteLike(deps, row.id, userId);
    return c.json({ liked: body.data.liked } satisfies LikeState);
  });

  api.get(`${base}/comments`, full, async (c) => {
    parse(querySchema, c.req.query());
    await viewable(c);
    throw notImplemented();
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
    await viewable(c);
    throw notImplemented();
  });

  api.delete(`${base}/comments/:commentId`, full, async (c) => {
    await viewable(c);
    throw notImplemented();
  });

  /** 反応の書き手のプロフィール画像。書き手にアバターがない場合も、反応が見つからない場合も同じ 404 */
  api.get(`${base}/reactions/:reactionId/avatar`, full, async (c) => {
    const { row } = await viewable(c);
    const reactionId = uuidSchema.safeParse(c.req.param('reactionId'));
    if (!reactionId.success) throw errors.notFound();
    const writerId = await findReactionWriter(deps, row.id, reactionId.data);
    const writer = writerId === undefined ? undefined : (await usersByIds(deps, [writerId])).get(writerId);
    if (!writer?.avatarEnc) throw errors.notFound();
    const image = deps.cipher.decrypt(writer.avatarEnc, writer.keyVersion, aad('user.avatar', writer.id));
    return c.body(new Uint8Array(image), 200, { 'content-type': 'image/webp' });
  });
}
