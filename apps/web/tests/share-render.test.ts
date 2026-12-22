// 040 T011a: renderPageImage は、書体の読み込みと Canvas の作成より前にタグを検証する(FR-006、憲章 I・V)。
// render.ts はモックせずに使う。jsdom には document.fonts がないため、このファイルの中だけで定義して元に戻す
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { UserFacingError } from '../src/lib/errors.ts';
import { renderPageImage } from '../src/features/share/render.ts';

const FIXED_MESSAGE = '共有用の画像を作れませんでした';

let fontsDescriptor: PropertyDescriptor | undefined;
let load: ReturnType<typeof vi.fn>;
let createElement: MockInstance<Document['createElement']>;

beforeEach(() => {
  fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
  load = vi.fn().mockResolvedValue([]);
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load } });
  createElement = vi.spyOn(document, 'createElement');
});

afterEach(() => {
  createElement.mockRestore();
  if (fontsDescriptor) Object.defineProperty(document, 'fonts', fontsDescriptor);
  else Reflect.deleteProperty(document, 'fonts');
});

const invalidTags: [string, string[]][] = [
  ['leading #', ['#旅行']],
  ['11 tags', Array.from({ length: 11 }, (_, i) => `タグ${String(i)}`)],
  ['control character', ['a\u0007']],
  ['full-width letters', ['ｔｒａｖｅｌ']],
  ['duplicate tagKey', ['Travel', 'travel']],
  ['21 graphemes', ['あ'.repeat(21)]],
];

describe('renderPageImage validates tags before drawing (040 FR-006)', () => {
  it.each(invalidTags)('rejects %s with a fixed message, before loading fonts or creating a canvas', async (_name, tags) => {
    let error: unknown;
    try {
      await renderPageImage({ date: '2026-11-07', weather: 'sunny', body: 'ほんぶん', tags });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(UserFacingError);
    expect((error as UserFacingError).message).toBe(FIXED_MESSAGE);
    expect(load).not.toHaveBeenCalled();
    expect(createElement.mock.calls.filter(([name]) => name === 'canvas')).toHaveLength(0);
    const messages = [(error as Error).message, ((error as Error).cause as Error | undefined)?.message ?? ''];
    for (const tag of tags) for (const message of messages) expect(message).not.toContain(tag);
  });
});
