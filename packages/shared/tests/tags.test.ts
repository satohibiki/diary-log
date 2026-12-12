import { describe, expect, it } from 'vitest';
import {
  KEYWORD_MAX_COUNT,
  KEYWORD_MAX_LENGTH,
  TAG_MAX_COUNT,
  TAG_MAX_LENGTH,
  matchKey,
  normalizeTag,
  searchRequestSchema,
  splitKeywords,
  splitTagInput,
  tagKey,
  tagSchema,
  tagsFormSchema,
  tagsSchema,
} from '../src/index.ts';

/** 失敗した検証の (path, code) の一覧。code は toFieldErrors と同じ規則(custom は message) */
const failures = (schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; code: string; message: string }[] } } }, value: unknown) => {
  const result = schema.safeParse(value);
  if (result.success) return null;
  return (result.error?.issues ?? []).map((i) => ({
    path: i.path.join('.'),
    code: i.code === 'custom' ? i.message : i.code,
  }));
};

describe('定数', () => {
  it('上限は仕様のとおり', () => {
    expect([TAG_MAX_COUNT, TAG_MAX_LENGTH, KEYWORD_MAX_COUNT, KEYWORD_MAX_LENGTH]).toEqual([10, 20, 10, 50]);
  });
});

describe('normalizeTag', () => {
  it.each([
    ['ｔｒａｖｅｌ', 'travel'],
    ['ﾘｮｺｳ', 'リョコウ'],
    ['#旅行', '旅行'],
    ['##旅行', '旅行'],
    ['＃旅行', '旅行'],
    ['Travel', 'Travel'],
    ['#', ''],
  ])('%s → %s', (raw, expected) => {
    expect(normalizeTag(raw)).toBe(expected);
  });
});

describe('tagKey / matchKey', () => {
  it('大文字・小文字と全角・半角が違っても同じキー', () => {
    expect(tagKey('Travel')).toBe(tagKey('ｔｒａｖｅｌ'));
    expect(tagKey('#Travel')).toBe('travel');
  });
  it('matchKey は NFKC 後に小文字にする', () => {
    expect(matchKey('Ｔｏｋｙｏ')).toBe('tokyo');
  });
});

describe('splitTagInput / splitKeywords', () => {
  it('空白(全角を含む)で区切る', () => {
    expect(splitTagInput('旅行 家族　Travel')).toEqual(['旅行', '家族', 'Travel']);
  });
  it('キーワードは空を除く', () => {
    expect(splitKeywords('  花火　浴衣 ')).toEqual(['花火', '浴衣']);
    expect(splitKeywords('   ')).toEqual([]);
  });
});

describe('tagSchema', () => {
  it('1〜20書記素は通り、正規化後の値を返す', () => {
    expect(tagSchema.parse('旅行')).toBe('旅行');
    expect(tagSchema.parse('#ｔｒａｖｅｌ')).toBe('travel');
    expect(tagSchema.parse('あ'.repeat(20))).toBe('あ'.repeat(20));
  });
  it('絵文字の結合文字列は1文字と数える', () => {
    expect(ok(tagSchema, '👨‍👩‍👧‍👦'.repeat(20))).toBe(true);
    expect(ok(tagSchema, '👨‍👩‍👧‍👦'.repeat(21))).toBe(false);
  });
  it('<script> は文字として通る', () => {
    expect(tagSchema.parse('<script>')).toBe('<script>');
  });
  it.each([
    ['', 'empty'],
    ['#', 'empty'],
    ['あ'.repeat(21), 'too_long'],
    ['a b', 'invalid_character'],
    ['a　b', 'invalid_character'],
    ['a\nb', 'invalid_character'],
    ['a\u0007b', 'invalid_character'],
  ])('%j は %s', (value, code) => {
    expect(failures(tagSchema, value)?.map((f) => f.code)).toEqual([code]);
  });
});

function ok(schema: { safeParse: (v: unknown) => { success: boolean } }, value: unknown) {
  return schema.safeParse(value).success;
}

describe('tagsSchema', () => {
  it('10個は通り、出力は正規化後の値', () => {
    const tags = Array.from({ length: 10 }, (_, i) => `t${i}`);
    expect(tagsSchema.parse(tags)).toEqual(tags);
    expect(tagsSchema.parse(['#ｔｒａｖｅｌ'])).toEqual(['travel']);
  });
  it('11個は too_many', () => {
    const tags = Array.from({ length: 11 }, (_, i) => `t${i}`);
    expect(failures(tagsSchema, tags)?.map((f) => f.code)).toContain('too_many');
  });
  it('大文字・小文字だけが違うものは duplicate', () => {
    expect(failures(tagsSchema, ['Travel', 'travel'])?.map((f) => f.code)).toContain('duplicate');
    expect(failures(tagsSchema, ['Travel', 'ｔｒａｖｅｌ'])?.map((f) => f.code)).toContain('duplicate');
  });
  it('空配列は通る', () => {
    expect(tagsSchema.parse([])).toEqual([]);
  });
});

describe('tagsFormSchema', () => {
  it('JSON の配列の文字列を読む', () => {
    expect(tagsFormSchema.parse('["旅行"]')).toEqual(['旅行']);
    expect(tagsFormSchema.parse('[]')).toEqual([]);
  });
  it.each(['旅行', '{"a":1}', '[1]', 'null', '"旅行"'])('%s は invalid', (value) => {
    expect(failures(tagsFormSchema, value)?.map((f) => f.code)).toEqual(['invalid']);
  });
  it('配列の中身の検証エラーはそのコードを返す', () => {
    expect(failures(tagsFormSchema, '["#"]')?.map((f) => f.code)).toEqual(['empty']);
  });
});

describe('searchRequestSchema', () => {
  it('タグだけ・キーワードだけは通る。省略は []、limit の既定は 20', () => {
    expect(searchRequestSchema.parse({ tags: ['旅行'] })).toEqual({ tags: ['旅行'], keywords: [], limit: 20 });
    expect(searchRequestSchema.parse({ keywords: ['花火'] })).toEqual({ tags: [], keywords: ['花火'], limit: 20 });
  });
  it('両方が空は query/empty', () => {
    expect(failures(searchRequestSchema, {})).toEqual([{ path: 'query', code: 'empty' }]);
    expect(failures(searchRequestSchema, { tags: [], keywords: [] })).toEqual([{ path: 'query', code: 'empty' }]);
  });
  it('キーワードは10個まで、50書記素まで、空白を含まない', () => {
    const ten = Array.from({ length: 10 }, (_, i) => `k${i}`);
    expect(ok(searchRequestSchema, { keywords: ten })).toBe(true);
    expect(ok(searchRequestSchema, { keywords: [...ten, 'x'] })).toBe(false);
    expect(ok(searchRequestSchema, { keywords: ['あ'.repeat(50)] })).toBe(true);
    expect(ok(searchRequestSchema, { keywords: ['あ'.repeat(51)] })).toBe(false);
    expect(ok(searchRequestSchema, { keywords: ['花火 浴衣'] })).toBe(false);
    expect(ok(searchRequestSchema, { keywords: [''] })).toBe(false);
  });
  it('未知のキー、limit 51、201文字のカーソルは失敗する', () => {
    expect(ok(searchRequestSchema, { tags: ['旅行'], extra: 1 })).toBe(false);
    expect(ok(searchRequestSchema, { tags: ['旅行'], limit: 51 })).toBe(false);
    expect(ok(searchRequestSchema, { tags: ['旅行'], limit: 50 })).toBe(true);
    expect(ok(searchRequestSchema, { tags: ['旅行'], cursor: 'a'.repeat(201) })).toBe(false);
    expect(ok(searchRequestSchema, { tags: ['旅行'], cursor: 'a'.repeat(200) })).toBe(true);
  });
  it('タグの不正は tags のエラー', () => {
    expect(failures(searchRequestSchema, { tags: ['Travel', 'travel'] })?.some((f) => f.path.startsWith('tags') && f.code === 'duplicate')).toBe(true);
  });
});
