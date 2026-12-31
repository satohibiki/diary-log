import { describe, expect, it } from 'vitest';
import {
  BODY_MAX,
  LINE_BODY_MAX,
  draftContentSchema,
  draftFormSchema,
  isEmptyDraftInput,
} from '../src/index.ts';

const parse = (value: unknown) => draftContentSchema.safeParse(value);

describe('draftContentSchema(057 下書きの内容)', () => {
  it('絵日記・テキスト日記で、空の文章・天気なしを受け付ける', () => {
    expect(parse({ style: 'picture', body: '' }).success).toBe(true);
    expect(parse({ style: 'text', body: '' }).success).toBe(true);
    expect(parse({ style: 'picture', body: 'はれ', weather: 'sunny' }).success).toBe(true);
    expect(parse({ style: 'line', body: '' }).success).toBe(true);
  });

  it('文章の上限(400 / 50 書記素)と 1 行日記の改行は公開済みと同じく拒む', () => {
    expect(parse({ style: 'text', body: 'あ'.repeat(BODY_MAX) }).success).toBe(true);
    expect(parse({ style: 'text', body: 'あ'.repeat(BODY_MAX + 1) }).success).toBe(false);
    expect(parse({ style: 'line', body: 'あ'.repeat(LINE_BODY_MAX) }).success).toBe(true);
    expect(parse({ style: 'line', body: 'あ'.repeat(LINE_BODY_MAX + 1) }).success).toBe(false);
    expect(parse({ style: 'line', body: 'a\nb' }).success).toBe(false);
  });

  it('上限超過・改行のエラーは公開済みと同じコード(too_long / line_break)', () => {
    const tooLong = parse({ style: 'text', body: 'あ'.repeat(BODY_MAX + 1) });
    expect(tooLong.success ? [] : tooLong.error.issues.map((i) => i.message)).toContain('too_long');
    const lineBreak = parse({ style: 'line', body: 'a\nb' });
    expect(lineBreak.success ? [] : lineBreak.error.issues.map((i) => i.message)).toContain(
      'line_break',
    );
  });

  it('不正なスタイル・天気は拒む', () => {
    expect(parse({ style: 'x', body: '' }).success).toBe(false);
    expect(parse({ style: 'text', body: '', weather: 'foggy' }).success).toBe(false);
  });
});

describe('isEmptyDraftInput(何も入力がないか)', () => {
  const base = { hasImage: false, body: '', weather: undefined, tags: [] as string[] };

  it('画像なし・空白だけの文章・天気なし・タグ 0 個のときだけ真', () => {
    expect(isEmptyDraftInput(base)).toBe(true);
    expect(isEmptyDraftInput({ ...base, body: ' \n\u3000 ' })).toBe(true);
  });

  it('どれか 1 つでもあれば偽', () => {
    expect(isEmptyDraftInput({ ...base, hasImage: true })).toBe(false);
    expect(isEmptyDraftInput({ ...base, body: 'あ' })).toBe(false);
    expect(isEmptyDraftInput({ ...base, weather: 'sunny' })).toBe(false);
    expect(isEmptyDraftInput({ ...base, tags: ['t'] })).toBe(false);
  });
});

describe('draftFormSchema(フォームの draft 欄)', () => {
  it("'true' / 'false' / 省略を受け付ける", () => {
    expect(draftFormSchema.safeParse('true').success).toBe(true);
    expect(draftFormSchema.safeParse('false').success).toBe(true);
    expect(draftFormSchema.safeParse(undefined).success).toBe(true);
  });

  it('ほかの文字列・ファイルは拒む', () => {
    expect(draftFormSchema.safeParse('yes').success).toBe(false);
    expect(draftFormSchema.safeParse('1').success).toBe(false);
    expect(draftFormSchema.safeParse('').success).toBe(false);
    expect(draftFormSchema.safeParse({ name: 'file' }).success).toBe(false);
  });
});
