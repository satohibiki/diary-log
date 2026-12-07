// 015: パスワードでのログインの識別子を、ID かメールアドレスかに判別する(research.md §1)。
// ID は @ を含められないため、@ の有無で一意に決まる
import { emailSchema, handleSchema } from '@diary/shared';
import { normalizeEmail } from '../profile/email-lookup.ts';

export type LoginIdentifier = { kind: 'handle' | 'email'; value: string } | { kind: 'invalid' };

export function parseLoginIdentifier(raw: string): LoginIdentifier {
  // ID も前後の空白を除いて小文字にする。規則はメールアドレスと同じ
  const normalized = normalizeEmail(raw);
  const kind = normalized.includes('@') ? 'email' : 'handle';
  const parsed = (kind === 'email' ? emailSchema : handleSchema).safeParse(normalized);
  return parsed.success ? { kind, value: parsed.data } : { kind: 'invalid' };
}
