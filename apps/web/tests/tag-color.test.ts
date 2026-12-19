// 037-tag-sticky-note-style: タグの付箋の色の番号(contracts/ui.md §1、research.md §2)
import { describe, expect, it } from 'vitest';
import { TAG_COLOR_COUNT, tagColor } from '../src/lib/tag-color.ts';

describe('tagColor (037)', () => {
  it('色は6つ', () => {
    expect(TAG_COLOR_COUNT).toBe(6);
  });

  it.each([
    ['誕生日', 0],
    ['travel', 1],
    ['読書', 2],
    ['ごはん', 3],
    ['旅行', 4],
    ['散歩', 5],
  ])('「%s」は %i 番(6色すべてが出る。SC-002)', (tag, expected) => {
    expect(tagColor(tag)).toBe(expected);
  });

  it.each(['Travel', 'ｔｒａｖｅｌ', '#travel', '##travel'])('tagKey が等しい「%s」は travel と同じ番号(FR-005)', (tag) => {
    expect(tagColor(tag)).toBe(tagColor('travel'));
  });

  it('同じ入力には同じ値を返す', () => {
    const first = tagColor('旅行');
    for (let i = 0; i < 100; i += 1) expect(tagColor('旅行')).toBe(first);
  });

  it.each(['😀😀😀', '一二三四五六七八九十一二三四五六七八九十', '<script>alert(1)</script>', ''])('どんな文字でも 0 以上 6 未満の整数(%s)', (tag) => {
    const n = tagColor(tag);
    expect(Number.isInteger(n)).toBe(true);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(n).toBeLessThan(TAG_COLOR_COUNT);
  });
});
