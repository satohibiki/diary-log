// 016: 認証情報の誤りを、操作ごとの文言に置き換える(contracts/auth-failure.md §4)
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/api-client.ts';
import { explainCredentialError } from '../src/lib/credential-error.ts';
import { UserFacingError } from '../src/lib/errors.ts';

const apiError = (status: number, type: string) => new ApiError(status, { type, title: 'x', status });

describe('explainCredentialError', () => {
  it('replaces wrong credentials with the message of the operation', () => {
    const explained = explainCredentialError(apiError(401, 'authentication-failed'), 'パスワードが正しくありません');
    expect(explained).toBeInstanceOf(UserFacingError);
    expect((explained as UserFacingError).message).toBe('パスワードが正しくありません');
  });

  it.each([
    ['an expired session', apiError(401, 'unauthorized')],
    ['too many attempts', apiError(429, 'too-many-requests')],
    ['a network failure', apiError(0, 'network')],
    ['a validation error', apiError(422, 'validation')],
    ['an unexpected error', new Error('boom')],
  ])('returns %s as it is', (_, error) => {
    expect(explainCredentialError(error, 'パスワードが正しくありません')).toBe(error);
  });
});
