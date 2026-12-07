// 015 research.md §1: ログインの識別子が ID とメールアドレスのどちらかを判別する
import { describe, expect, it } from 'vitest';
import { parseLoginIdentifier } from '../../src/auth/login-identifier.ts';

describe('parseLoginIdentifier', () => {
  it.each(['taro_01', ' Taro_01 ', 'TARO_01'])('reads %j as an ID', (raw) => {
    expect(parseLoginIdentifier(raw)).toEqual({ kind: 'handle', value: 'taro_01' });
  });

  it('reads a value with @ as an email address, trimmed and lowercased', () => {
    expect(parseLoginIdentifier(' Taro@Example.com ')).toEqual({ kind: 'email', value: 'taro@example.com' });
  });

  it.each([
    'a@',
    '@',
    'taro@@example.com',
    'taro@01',
    `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}.com`,
    'ab',
    'admin',
    'taro 01',
    '',
    '   ',
  ])('rejects %j', (raw) => {
    expect(parseLoginIdentifier(raw)).toEqual({ kind: 'invalid' });
  });
});
