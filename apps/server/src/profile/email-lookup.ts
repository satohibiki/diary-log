// 015: メールアドレスでのログインの照合(research.md §1〜§3、ADR-0016)。
// 平文や復元できる形は持たず、DB の外の鍵を使う HMAC の値だけを users.email_lookup に保存する
import type { Secrets } from '../platform/secrets.ts';

/** 照合に使う形。大文字と小文字、前後の空白を区別しない(015 FR-003) */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailLookupOf(secrets: Pick<Secrets, 'hmac'>, email: string): Buffer {
  return secrets.hmac('user.email-lookup', normalizeEmail(email));
}
