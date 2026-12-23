// 042: 日記のページの URL を組み立てる(data-model.md §3)
import { describe, expect, it } from 'vitest';
import { diaryPath } from '../src/features/diary/diary-path.ts';

describe('diaryPath', () => {
  it('builds the view screen path without a kind', () => {
    expect(diaryPath('alice', '2026-12-05')).toBe('/users/alice/diaries/2026-12-05');
  });

  it.each(['likes', 'comments', 'friends'] as const)('appends %s for the subpage', (kind) => {
    expect(diaryPath('alice', '2026-12-05', kind)).toBe(`/users/alice/diaries/2026-12-05/${kind}`);
  });

  it('encodes the handle and the date as path segments', () => {
    expect(diaryPath('a/b?c', '2026-12-05#x', 'likes')).toBe('/users/a%2Fb%3Fc/diaries/2026-12-05%23x/likes');
  });
});
