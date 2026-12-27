import { afterEach, describe, expect, it, vi } from 'vitest';

// 045 FR-006: 同時実行でも利用者の ID が衝突しないように、uniqueHandle の乱数を node:crypto の 4 文字にする
// (contracts/e2e-runner.md R3)。多数の ID を作って重複がないことを確かめるテストは、正しい実装でも
// 一定の確率で失敗するため書かない(research.md §3.3)。偶然に左右されない 2 点だけを確かめる

const randomInt = vi.hoisted(() => vi.fn<(max: number) => number>());
vi.mock('node:crypto', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:crypto')>()),
  randomInt,
}));

const { uniqueHandle } = await import('../../e2e/helpers/auth.ts');

const FIXED_NOW = 1_800_000_000_000;

afterEach(() => {
  vi.restoreAllMocks();
  randomInt.mockReset();
});

describe('uniqueHandle', () => {
  it('(a) keeps the longest e2e prefix within the handle rules and ends with 4 random characters', () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED_NOW);
    randomInt.mockReturnValue(0);
    const handle = uniqueHandle('abcdef');
    expect(handle).toMatch(/^[a-z0-9_]{3,20}$/);
    const time = FIXED_NOW.toString(36);
    expect(handle).toBe(`abcdef_${time}0000`);
    expect(handle.slice(`abcdef_${time}`.length)).toHaveLength(4);
  });

  it('(b) derives the random part from node:crypto: same value gives the same id, a different value a different id', () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED_NOW);
    randomInt.mockReturnValue(12_345);
    const first = uniqueHandle('sc3');
    const second = uniqueHandle('sc3');
    randomInt.mockReturnValue(54_321);
    const other = uniqueHandle('sc3');
    expect(first).toBe(second);
    expect(other).not.toBe(first);
    expect(randomInt).toHaveBeenCalledWith(36 ** 4);
    expect(first.endsWith((12_345).toString(36).padStart(4, '0'))).toBe(true);
  });
});
