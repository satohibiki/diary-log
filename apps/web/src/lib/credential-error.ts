// 認証情報の誤り(401 authentication-failed)を、どの入力が違ったかが分かる言葉にする(016、ADR-0017)
import { AUTHENTICATION_FAILED_TYPE } from '@diary/shared';
import { ApiError } from './api-client.ts';
import { UserFacingError } from './errors.ts';

/** 認証情報の誤りなら message のエラーに置き換え、それ以外はそのまま返す */
export function explainCredentialError(error: unknown, message: string): unknown {
  return error instanceof ApiError && error.problem.type === AUTHENTICATION_FAILED_TYPE ? new UserFacingError(message) : error;
}
