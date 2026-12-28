// RFC 9457 の problem+json によるエラー応答。内部エラーの詳細は応答にもログにも含めない
import { AUTHENTICATION_FAILED_TYPE } from '@diary/shared';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Logger } from './logger.ts';
import { loggedPath } from './route-path.ts';

export type FieldError = { field: string; code: string };

export class AppError extends Error {
  override name = 'AppError';
  readonly status: ContentfulStatusCode;
  readonly type: string;
  readonly errors: FieldError[] | undefined;

  constructor(status: ContentfulStatusCode, type: string, title: string, errors?: FieldError[]) {
    super(title);
    this.status = status;
    this.type = type;
    this.errors = errors;
  }
}

export const errors = {
  validation: (fieldErrors: FieldError[]) =>
    new AppError(422, 'validation', '入力内容を確認してください', fieldErrors),
  unauthorized: () => new AppError(401, 'unauthorized', 'ログインが必要です'),
  authenticationFailed: () => new AppError(401, AUTHENTICATION_FAILED_TYPE, '認証できませんでした'),
  forbidden: () => new AppError(403, 'forbidden', 'この操作は許可されていません'),
  stepUpRequired: () => new AppError(403, 'step-up-required', '本人確認が必要です'),
  notFound: () => new AppError(404, 'not-found', '見つかりません'),
  conflict: (type: string, title: string) => new AppError(409, type, title),
  payloadTooLarge: (title = 'ファイルが大きすぎます(10MB まで)') => new AppError(413, 'payload-too-large', title),
  unsupportedMedia: (title = '対応していない形式です') => new AppError(415, 'unsupported-media-type', title),
  invalidImage: (title: string) => new AppError(422, 'invalid-image', title),
  invalidAudio: () => new AppError(422, 'invalid-audio', '音声として読み込めませんでした'),
  voiceUnavailable: () => new AppError(503, 'voice-unavailable', 'このサービスでは音声入力を使えません'),
  transcriptionFailed: () => new AppError(500, 'transcription-failed', '文字にできませんでした'),
  tooManyRequests: () => new AppError(429, 'too-many-requests', '試行回数が上限に達しました。しばらく待ってから再度お試しください'),
};

export function problem(c: Context, error: AppError): Response {
  const body: Record<string, unknown> = { type: error.type, title: error.message, status: error.status };
  if (error.errors) body.errors = error.errors;
  return c.newResponse(JSON.stringify(body), error.status, {
    'content-type': 'application/problem+json',
  });
}

export function handleError(logger: Logger) {
  return (error: Error, c: Context): Response => {
    if (error instanceof AppError) return problem(c, error);
    logger.errorFrom('unhandled-error', error, { method: c.req.method, path: loggedPath(c) });
    return problem(c, new AppError(500, 'server-error', 'サーバーでエラーが発生しました'));
  };
}
