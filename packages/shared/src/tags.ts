// 022: 日記のタグと検索の規則。ブラウザとサーバーで共有する(憲章 VII: 検証ルールを1箇所に定義する)
import { z } from 'zod';
import { graphemeLength } from './schemas.ts';

export const TAG_MAX_COUNT = 10;
export const TAG_MAX_LENGTH = 20;
export const KEYWORD_MAX_COUNT = 10;
export const KEYWORD_MAX_LENGTH = 50;

const WHITE_SPACE = /\p{White_Space}/u;
const WHITE_SPACE_RUN = /\p{White_Space}+/u;
const CONTROL_CHARACTER = /\p{Cc}/u;

/**
 * タグの正規化: NFKC(全角英数字・半角カナ・全角の「＃」を統一)→ 先頭に続く「#」をすべて除く。
 * 大文字・小文字は変えない(表示は入力どおり。FR-006)
 */
export function normalizeTag(raw: string): string {
  return raw.normalize('NFKC').replace(/^#+/, '');
}

/** 同じタグかどうかの判定・検索の照合に使うキー。正規化後の値を小文字にしたもの */
export function tagKey(tag: string): string {
  return normalizeTag(tag).toLowerCase();
}

/** 本文・キーワードの照合と、入力候補の絞り込みに使うキー: NFKC → 小文字 */
export function matchKey(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}

/** 入力欄の文字列を空白(全角を含む)で区切って、タグの候補に分ける */
export function splitTagInput(text: string): string[] {
  return text.split(WHITE_SPACE_RUN).filter((part) => part !== '');
}

/** 検索のキーワード欄を、NFKC の後に空白で区切って分ける。空白だけなら空の配列 */
export function splitKeywords(text: string): string[] {
  return splitTagInput(text.normalize('NFKC'));
}

/** 1つのタグ。入力を正規化した値を出力する。エラーのコードは empty / too_long / invalid_character */
export const tagSchema = z.string().transform(normalizeTag).superRefine((tag, ctx) => {
  if (tag === '') {
    ctx.addIssue({ code: 'custom', message: 'empty' });
  } else if (WHITE_SPACE.test(tag) || CONTROL_CHARACTER.test(tag)) {
    ctx.addIssue({ code: 'custom', message: 'invalid_character' });
  } else if (graphemeLength(tag) > TAG_MAX_LENGTH) {
    ctx.addIssue({ code: 'custom', message: 'too_long' });
  }
});

/** 1件の日記のタグ。最大 10 個(too_many)、tagKey が重複しない(duplicate)。出力は正規化後の値 */
export const tagsSchema = z.array(tagSchema).superRefine((tags, ctx) => {
  if (tags.length > TAG_MAX_COUNT) ctx.addIssue({ code: 'custom', message: 'too_many' });
  if (new Set(tags.map(tagKey)).size !== tags.length) ctx.addIssue({ code: 'custom', message: 'duplicate' });
});

const stringArraySchema = z.array(z.string());

/** multipart の `tags` 欄: JSON の配列の文字列。読めない・配列でない・文字列以外を含むなら invalid */
export const tagsFormSchema = z
  .string()
  .transform((value, ctx) => {
    try {
      const parsed = stringArraySchema.safeParse(JSON.parse(value));
      if (parsed.success) return parsed.data;
    } catch {
      // JSON として読めない
    }
    ctx.addIssue({ code: 'custom', message: 'invalid' });
    return z.NEVER;
  })
  .pipe(tagsSchema);

/** 検索のキーワード1つ: NFKC の後、空白を含まない 1〜50 書記素 */
const keywordSchema = z
  .string()
  .transform((value) => value.normalize('NFKC'))
  .superRefine((keyword, ctx) => {
    if (keyword === '') {
      ctx.addIssue({ code: 'custom', message: 'empty' });
    } else if (WHITE_SPACE.test(keyword)) {
      ctx.addIssue({ code: 'custom', message: 'invalid_character' });
    } else if (graphemeLength(keyword) > KEYWORD_MAX_LENGTH) {
      ctx.addIssue({ code: 'custom', message: 'too_long' });
    }
  });

/** POST /search の本文。タグとキーワードがどちらも空なら query/empty */
export const searchRequestSchema = z
  .strictObject({
    tags: tagsSchema.default([]),
    keywords: z
      .array(keywordSchema)
      .superRefine((keywords, ctx) => {
        if (keywords.length > KEYWORD_MAX_COUNT) ctx.addIssue({ code: 'custom', message: 'too_many' });
      })
      .default([]),
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(50).default(20),
  })
  .superRefine((request, ctx) => {
    if (request.tags.length === 0 && request.keywords.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'empty', path: ['query'] });
    }
  });
export type SearchRequest = z.infer<typeof searchRequestSchema>;
