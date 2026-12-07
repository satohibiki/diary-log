// 015: メールアドレスでのログインの照合(research.md §1〜§3、ADR-0016)。
// 平文や復元できる形は持たず、DB の外の鍵を使う HMAC の値だけを users.email_lookup に保存する
import { and, eq, isNull } from 'drizzle-orm';
import type { AppDeps } from '../app.ts';
import { users } from '../platform/db/schema.ts';
import type { Secrets } from '../platform/secrets.ts';
import { decryptEmail, type UserRow } from './account.ts';

/** 照合に使う形。大文字と小文字、前後の空白を区別しない(015 FR-003) */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailLookupOf(secrets: Pick<Secrets, 'hmac'>, email: string): Buffer {
  return secrets.hmac('user.email-lookup', normalizeEmail(email));
}

/**
 * このメールアドレスのアカウントがちょうど1つのときだけ、その行を返す(015 FR-011)。
 * 2つ以上のときはどれも照合の相手にしない(research.md §3)
 */
export async function findUserByEmailLookup(deps: Pick<AppDeps, 'db' | 'secrets'>, email: string): Promise<UserRow | undefined> {
  const rows = await deps.db
    .select()
    .from(users)
    .where(eq(users.emailLookup, emailLookupOf(deps.secrets, email)))
    .limit(2);
  return rows.length === 1 ? rows[0] : undefined;
}

/**
 * 照合の値がない既存の行を補完し、書いた件数を返す(research.md §7)。何度実行しても同じ結果になる。
 * 復号できない行があれば例外を投げ、握りつぶさない
 */
export async function backfillEmailLookup(deps: Pick<AppDeps, 'db' | 'cipher' | 'secrets'>): Promise<number> {
  const rows = await deps.db.select().from(users).where(isNull(users.emailLookup));
  let count = 0;
  for (const row of rows) {
    const written = await deps.db
      .update(users)
      .set({ emailLookup: emailLookupOf(deps.secrets, decryptEmail(deps, row)) })
      .where(and(eq(users.id, row.id), isNull(users.emailLookup)))
      .returning({ id: users.id });
    count += written.length;
  }
  return count;
}
