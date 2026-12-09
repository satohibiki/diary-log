// 015: ログインの識別子を、ID かメールアドレスかに判別し(research.md §1)、照合の相手を決める。
// ID は @ を含められないため、@ の有無で一意に決まる
import { emailSchema, handleSchema } from '@diary/shared';
import type { AppDeps } from '../app.ts';
import { findUserByHandle, type UserRow } from '../profile/account.ts';
import { findUserByEmailLookup, normalizeEmail } from '../profile/email-lookup.ts';

export type LoginIdentifier = { kind: 'handle' | 'email'; value: string } | { kind: 'invalid' };

export function parseLoginIdentifier(raw: string): LoginIdentifier {
  // ID も前後の空白を除いて小文字にする。規則はメールアドレスと同じ
  const normalized = normalizeEmail(raw);
  const kind = normalized.includes('@') ? 'email' : 'handle';
  const parsed = (kind === 'email' ? emailSchema : handleSchema).safeParse(normalized);
  return parsed.success ? { kind, value: parsed.data } : { kind: 'invalid' };
}

/** ログインの照合の相手。いない場合と一意に決まらない場合は undefined(015 FR-002、FR-011) */
export async function resolveLoginUser(deps: Pick<AppDeps, 'db' | 'secrets'>, raw: string): Promise<UserRow | undefined> {
  const identifier = parseLoginIdentifier(raw);
  if (identifier.kind === 'handle') return findUserByHandle(deps, identifier.value);
  if (identifier.kind === 'email') return findUserByEmailLookup(deps, identifier.value);
  return undefined;
}
