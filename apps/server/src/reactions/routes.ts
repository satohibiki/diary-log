// 「いいね」・コメントのエンドポイント。すべて最初に閲覧判定(resolveViewableDiary)を通す(FR-004)。
// 判定の順序: 認証 → 回数制限 → 入力の検証 → 閲覧判定 → 反応の存在と権限 → 本人の「いいね」(409)→ 処理。
// 入力の検証と回数制限は日記の有無・関係に依存しないため、閲覧判定より前に置いても存在は分からない(research.md §2)
import { commentCreateSchema, likeBodySchema } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { querySchema } from '../diaries/cursor.ts';
import { requireAuth } from '../auth/middleware.ts';
import { AppError, errors } from '../platform/errors.ts';
import { parse } from '../platform/validation.ts';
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

  // 以降のストーリーで実装する(閲覧判定を通った後の処理)
  const notImplemented = () => new AppError(501, 'not-implemented', '未実装です');

  api.get(`${base}/likes`, full, async (c) => {
    await viewable(c);
    throw notImplemented();
  });

  api.put(`${base}/like`, full, async (c) => {
    const { userId } = c.get('session');
    const { name, limit, windowSeconds } = LIKE_LIMIT;
    await deps.rateLimiter.consume(name, userId, limit, windowSeconds);
    const body = likeBodySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) throw errors.validation([{ field: 'liked', code: 'invalid' }]);
    await viewable(c);
    throw notImplemented();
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

  api.get(`${base}/reactions/:reactionId/avatar`, full, async (c) => {
    await viewable(c);
    throw notImplemented();
  });
}
