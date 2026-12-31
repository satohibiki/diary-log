// ブラウザとサーバーで共有する検証スキーマ(憲章の原則 VII: 検証ルールを1箇所に定義する)
import { z } from 'zod';

const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });

/** 利用者が1文字と認識する単位(書記素)で文字数を数える */
export function graphemeLength(value: string): number {
  return [...segmenter.segment(value)].length;
}

const RESERVED_HANDLES = new Set([
  'admin', 'administrator', 'api', 'app', 'auth', 'diary', 'feed', 'help', 'login', 'logout',
  'me', 'null', 'official', 'recovery', 'register', 'root', 'settings', 'signup', 'support',
  'system', 'undefined', 'users',
]);

/** 004 FR-003: NFKC で正規化し、コードポイント数で 12〜128 文字。正規化した値を出力する */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
export const passwordSchema = z
  .string()
  .transform((value) => value.normalize('NFKC'))
  .superRefine((value, ctx) => {
    const length = Array.from(value).length;
    if (length < PASSWORD_MIN) {
      ctx.addIssue({ code: 'too_small', origin: 'string', minimum: PASSWORD_MIN, inclusive: true });
    } else if (length > PASSWORD_MAX) {
      ctx.addIssue({ code: 'too_big', origin: 'string', maximum: PASSWORD_MAX, inclusive: true });
    }
  });

export const handleSchema = z
  .string()
  .regex(/^[a-z0-9_]{3,20}$/)
  .refine((value) => !RESERVED_HANDLES.has(value), { message: 'reserved' });

// 制御文字(改行を含む)を許可しない
// eslint-disable-next-line no-control-regex -- 制御文字の検出が目的
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export const NICKNAME_MAX = 20;
export const nicknameSchema = z
  .string()
  .refine((v) => v.trim().length > 0, { message: 'empty' })
  .refine((v) => graphemeLength(v) <= NICKNAME_MAX, { message: 'too_long' })
  .refine((v) => !CONTROL.test(v), { message: 'control_character' });

export const BODY_MAX = 400;
export const bodySchema = z
  .string()
  .refine((v) => v.trim().length > 0, { message: 'empty' })
  .refine((v) => graphemeLength(v) <= BODY_MAX, { message: 'too_long' });

export const WEATHERS = ['sunny', 'cloudy', 'rainy', 'snowy'] as const;
export const weatherSchema = z.enum(WEATHERS);
export type Weather = z.infer<typeof weatherSchema>;

// 008: 日記のスタイル(絵日記・テキスト日記・1行日記)。規則はこの1箇所に定義する(憲章 VII)
export const DIARY_STYLES = ['picture', 'text', 'line'] as const;
export const diaryStyleSchema = z.enum(DIARY_STYLES);
export type DiaryStyle = z.infer<typeof diaryStyleSchema>;

const LINE_BREAK = /[\r\n]/;

export const LINE_BODY_MAX = 50;
/** 1行日記の文章: 改行なし、1〜50書記素 */
export const lineBodySchema = z
  .string()
  .refine((v) => v.trim().length > 0, { message: 'empty' })
  .refine((v) => !LINE_BREAK.test(v), { message: 'line_break' })
  .refine((v) => graphemeLength(v) <= LINE_BODY_MAX, { message: 'too_long' });

/** 文章に改行があるか(1行日記の判定と表示で使う) */
export function hasLineBreak(value: string): boolean {
  return LINE_BREAK.test(value);
}

type StyleRule = {
  image: 'required' | 'forbidden';
  weather: 'required' | 'optional';
  bodyMax: number;
  lineBreaks: boolean;
};

export const STYLE_RULES = {
  picture: { image: 'required', weather: 'required', bodyMax: BODY_MAX, lineBreaks: true },
  text: { image: 'forbidden', weather: 'required', bodyMax: BODY_MAX, lineBreaks: true },
  line: { image: 'forbidden', weather: 'optional', bodyMax: LINE_BODY_MAX, lineBreaks: false },
} as const satisfies Record<DiaryStyle, StyleRule>;

/** 日記の内容(スタイル・文章・天気)。天気のない1行日記は weather のキーを持たない */
export const diaryContentSchema = z.discriminatedUnion('style', [
  z.object({ style: z.literal('picture'), body: bodySchema, weather: weatherSchema }),
  z.object({ style: z.literal('text'), body: bodySchema, weather: weatherSchema }),
  z.object({ style: z.literal('line'), body: lineBodySchema, weather: weatherSchema.optional() }),
]);
export type DiaryContent = z.infer<typeof diaryContentSchema>;

// 057: 下書きの内容。文章は空を許し、天気は全スタイルで省略できる。上限と 1 行日記の改行は公開済みと同じ
const draftBodySchema = z
  .string()
  .refine((v) => graphemeLength(v) <= BODY_MAX, { message: 'too_long' });
const draftLineBodySchema = z
  .string()
  .refine((v) => !LINE_BREAK.test(v), { message: 'line_break' })
  .refine((v) => graphemeLength(v) <= LINE_BODY_MAX, { message: 'too_long' });

/** 下書きの内容(スタイル・文章・天気)。天気がなければ weather のキーを持たない */
export const draftContentSchema = z.discriminatedUnion('style', [
  z.object({ style: z.literal('picture'), body: draftBodySchema, weather: weatherSchema.optional() }),
  z.object({ style: z.literal('text'), body: draftBodySchema, weather: weatherSchema.optional() }),
  z.object({
    style: z.literal('line'),
    body: draftLineBodySchema,
    weather: weatherSchema.optional(),
  }),
]);
export type DraftContent = z.infer<typeof draftContentSchema>;

/** 下書きに何も入力がないか(画像・空白以外の文章・天気・タグのどれもない) */
export function isEmptyDraftInput(input: {
  hasImage: boolean;
  body: string;
  weather: Weather | undefined | null;
  tags: readonly string[];
}): boolean {
  return !input.hasImage && input.body.trim().length === 0 && !input.weather && input.tags.length === 0;
}

export const otpSchema = z.string().regex(/^\d{8}$/);

export const emailSchema = z.email().max(254);

export const visibilitySchema = z.enum(['private', 'public']);
export type Visibility = z.infer<typeof visibilitySchema>;

function isCalendarDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const diaryDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isCalendarDate, { message: 'invalid_date' });

export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** PUT /me/diaries/:date/favorite の本文。boolean 以外(文字列 'true' を含む)は拒否する(010) */
export const favoriteBodySchema = z.strictObject({ favorite: z.boolean() });

/** POST /me/diaries(multipart)の任意の項目。省略は false、'true' / 'false' 以外は拒否する(010) */
export const favoriteFormSchema = z.enum(['true', 'false']).optional();

/** 057: POST・PUT /me/diaries の任意の項目 draft。省略は false(公開済み)、'true' / 'false' 以外は拒否する */
export const draftFormSchema = z.enum(['true', 'false']).optional();

// 011: コメント・「いいね」。規則はこの1箇所に定義する(憲章 VII)
export const COMMENT_MAX = 200;
// 改行(\n)以外の制御文字を許可しない
// eslint-disable-next-line no-control-regex -- 制御文字の検出が目的
const COMMENT_CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/;
/** コメントの本文: 空白だけは不可、200書記素まで、改行以外の制御文字なし。保存は入力のまま */
export const commentBodySchema = z
  .string()
  .refine((v) => v.trim().length > 0, { message: 'empty' })
  .refine((v) => graphemeLength(v) <= COMMENT_MAX, { message: 'too_long' })
  .refine((v) => !COMMENT_CONTROL.test(v), { message: 'control_character' });

/** POST …/comments の本文 */
export const commentCreateSchema = z.strictObject({ body: commentBodySchema });

/** PUT …/like の本文。boolean 以外(文字列 'true' を含む)は拒否する */
export const likeBodySchema = z.strictObject({ liked: z.boolean() });
