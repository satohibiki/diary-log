import { describe, expect, it } from 'vitest';
import {
  COVER_API_PATHS,
  COVER_DECORATION_MAX,
  COVER_SIDES,
  COVER_SIZE_MAX,
  COVER_SIZE_MIN,
  COVER_TEXT_MAX,
  COVER_TEXT_MAX_UNITS,
  clampCenter,
  clampSize,
  coverDecorationSchema,
  coverDecorationsSchema,
  isSingleEmoji,
} from '../src/index.ts';

const text = (t: string, over: Record<string, unknown> = {}) => ({
  kind: 'text',
  text: t,
  x: 0.5,
  y: 0.5,
  size: 0.12,
  ...over,
});
const emoji = (t: string, over: Record<string, unknown> = {}) => ({ ...text(t), kind: 'emoji', ...over });

/** 違反のコード(最初の issue のメッセージ)。通れば null */
function code(schema: typeof coverDecorationSchema, value: unknown): string | null {
  const r = schema.safeParse(value);
  return r.success ? null : (r.error.issues[0]?.message ?? 'unknown');
}

describe('coverDecorationSchema: 形', () => {
  it('5つのキーだけを受け付け、未知のキーは不可', () => {
    expect(code(coverDecorationSchema, text('あ'))).toBeNull();
    expect(code(coverDecorationSchema, text('あ', { extra: 1 }))).toBe('invalid');
    expect(code(coverDecorationSchema, { kind: 'text', text: 'あ', x: 0.5, y: 0.5 })).not.toBeNull();
  });

  it('kind は text / emoji だけ', () => {
    expect(code(coverDecorationSchema, text('あ', { kind: 'image' }))).not.toBeNull();
    expect(code(coverDecorationSchema, emoji('🌸'))).toBeNull();
  });
});

describe('coverDecorationSchema: テキスト', () => {
  it('書記素 1・50 は受け付け、51 は too_long', () => {
    expect(code(coverDecorationSchema, text('あ'))).toBeNull();
    expect(code(coverDecorationSchema, text('あ'.repeat(COVER_TEXT_MAX)))).toBeNull();
    expect(code(coverDecorationSchema, text('あ'.repeat(COVER_TEXT_MAX + 1)))).toBe('too_long');
  });

  it('結合の絵文字・結合文字は1書記素として数える', () => {
    const family = '👨‍👩‍👧';
    expect(code(coverDecorationSchema, text(family.repeat(50)))).toBe('too_long'); // 長さ 400
    expect(code(coverDecorationSchema, text('é'.repeat(50)))).toBeNull(); // 書記素 50、長さ 100
    expect(code(coverDecorationSchema, text('é'.repeat(51)))).toBe('too_long');
  });

  it('UTF-16 の長さの境界: 200 は受け付け、201 は too_long', () => {
    expect(COVER_TEXT_MAX_UNITS).toBe(200);
    const a200 = `a${'́'.repeat(199)}`;
    const a201 = `a${'́'.repeat(200)}`;
    expect(a200.length).toBe(200);
    expect(a201.length).toBe(201);
    expect(code(coverDecorationSchema, text(a200))).toBeNull();
    expect(code(coverDecorationSchema, text(a201))).toBe('too_long');

    const zwj = '👩🏻‍❤️‍💋‍👩🏼';
    expect(zwj.length).toBe(15);
    const t200 = zwj.repeat(13) + 'abcde';
    const t210 = zwj.repeat(14);
    expect(t200.length).toBe(200);
    expect(code(coverDecorationSchema, text(t200))).toBeNull();
    expect(code(coverDecorationSchema, text(t210))).toBe('too_long');
  });

  it('空白だけ・空は empty', () => {
    expect(code(coverDecorationSchema, text(''))).toBe('empty');
    expect(code(coverDecorationSchema, text('   '))).toBe('empty');
    expect(code(coverDecorationSchema, text('　'))).toBe('empty');
  });

  it('改行・タブ・U+2028・U+2029 は invalid_char', () => {
    for (const c of ['\n', '\r', '\t', '\u2028', '\u2029']) {
      expect(code(coverDecorationSchema, text(`a${c}b`))).toBe('invalid_char');
    }
  });
});

describe('coverDecorationSchema: 絵文字', () => {
  it('1つの RGI の絵文字は受け付ける', () => {
    for (const e of ['🌸', '👍🏽', '👨‍👩‍👧', '🇯🇵', '1️⃣', '☺️', '🫩']) {
      expect(code(coverDecorationSchema, emoji(e)), e).toBeNull();
      expect(isSingleEmoji(e), e).toBe(true);
    }
  });

  it('絵文字でないもの・複数・空は not_single_emoji', () => {
    for (const e of ['a', '🌸🌸', '🌸a', '©', '\u{1F3FD}', '']) {
      expect(code(coverDecorationSchema, emoji(e)), e).toBe('not_single_emoji');
      expect(isSingleEmoji(e), e).toBe(false);
    }
  });
});

describe('coverDecorationSchema: 位置・大きさ', () => {
  it('x・y は 0〜1', () => {
    for (const k of ['x', 'y']) {
      expect(code(coverDecorationSchema, text('あ', { [k]: 0 }))).toBeNull();
      expect(code(coverDecorationSchema, text('あ', { [k]: 1 }))).toBeNull();
      for (const bad of [-0.01, 1.01, NaN, Infinity, -Infinity, '0.5', null]) {
        expect(code(coverDecorationSchema, text('あ', { [k]: bad })), `${k}=${String(bad)}`).toBe('out_of_range');
      }
    }
  });

  it('size は 0.05〜1', () => {
    expect(code(coverDecorationSchema, text('あ', { size: COVER_SIZE_MIN }))).toBeNull();
    expect(code(coverDecorationSchema, text('あ', { size: COVER_SIZE_MAX }))).toBeNull();
    expect(code(coverDecorationSchema, text('あ', { size: 0 }))).toBe('out_of_range');
    expect(code(coverDecorationSchema, text('あ', { size: 0.049 }))).toBe('out_of_range');
    expect(code(coverDecorationSchema, text('あ', { size: 1.01 }))).toBe('out_of_range');
  });
});

describe('coverDecorationsSchema', () => {
  it('0・20 個は受け付け、21 個は too_many', () => {
    expect(coverDecorationsSchema.safeParse([]).success).toBe(true);
    expect(coverDecorationsSchema.safeParse(Array.from({ length: COVER_DECORATION_MAX }, () => text('あ'))).success).toBe(true);
    const r = coverDecorationsSchema.safeParse(Array.from({ length: COVER_DECORATION_MAX + 1 }, () => text('あ')));
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('too_many');
  });

  it('各要素の違反はその位置の経路で示される', () => {
    const r = coverDecorationsSchema.safeParse([text('あ'), text('あ', { x: 2 })]);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual([1, 'x']);
    expect(r.error?.issues[0]?.message).toBe('out_of_range');
  });
});

describe('clampCenter / clampSize', () => {
  it('範囲に収める', () => {
    expect(clampCenter(-1)).toBe(0);
    expect(clampCenter(2)).toBe(1);
    expect(clampCenter(0.3)).toBe(0.3);
    expect(clampSize(0)).toBe(COVER_SIZE_MIN);
    expect(clampSize(5)).toBe(COVER_SIZE_MAX);
    expect(clampSize(0.2)).toBe(0.2);
  });
});

describe('COVER_SIDES / COVER_API_PATHS (038)', () => {
  it('面は表紙と裏表紙の2つ', () => {
    expect([...COVER_SIDES]).toEqual(['front', 'back']);
  });

  it('すべての面に本人の飾りの経路がある', () => {
    expect(COVER_API_PATHS).toEqual({ front: '/me/cover', back: '/me/back-cover' });
    for (const side of COVER_SIDES) expect(COVER_API_PATHS[side]).toMatch(/^\/me\//);
  });

  it('飾りの規則は面によらず1つの定義(裏表紙用の規則を作らない)', () => {
    expect(coverDecorationsSchema.safeParse([text('おしまい'), emoji('🌙')]).success).toBe(true);
    expect(Object.keys(COVER_API_PATHS)).toEqual([...COVER_SIDES]);
  });
});
