// 015: メールアドレスの照合用の値(research.md §2、ADR-0016)
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSecrets } from '../../src/platform/secrets.ts';
import { emailLookupOf, normalizeEmail } from '../../src/profile/email-lookup.ts';

const key = randomBytes(32);
const secrets = createSecrets(key);

describe('normalizeEmail', () => {
  it('removes surrounding spaces and lowercases', () => {
    expect(normalizeEmail('  Taro@Example.COM ')).toBe('taro@example.com');
  });
});

describe('emailLookupOf', () => {
  const value = emailLookupOf(secrets, 'taro@example.com');

  it('is 32 bytes', () => {
    expect(value).toHaveLength(32);
  });

  it('ignores letter case and surrounding spaces', () => {
    expect(emailLookupOf(secrets, 'Taro@Example.com')).toEqual(value);
    expect(emailLookupOf(secrets, ' taro@example.com ')).toEqual(value);
  });

  it('differs for another address', () => {
    expect(emailLookupOf(secrets, 'jiro@example.com')).not.toEqual(value);
  });

  it('is separated from other uses of the same key', () => {
    expect(value).not.toEqual(secrets.hmac('rate-limit', 'taro@example.com'));
  });

  it('depends on the key', () => {
    expect(emailLookupOf(createSecrets(randomBytes(32)), 'taro@example.com')).not.toEqual(value);
  });

  it('does not contain the address', () => {
    expect(value.toString('utf8')).not.toContain('taro');
    expect(value.includes(Buffer.from('taro@example.com'))).toBe(false);
  });
});
