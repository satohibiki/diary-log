// 035: 表紙の飾りの値と規則。画面・サーバー・インポートが共有する(憲章 VII: 規則は1箇所)
import { z } from 'zod';
import { graphemeLength } from './schemas.ts';

export const COVER_DECORATION_MAX = 20;
/** テキストの書記素の上限 */
export const COVER_TEXT_MAX = 50;
/** 1つの飾りの UTF-16 の長さ(`string.length`)の上限。結合文字による無制限の長さを防ぐ */
export const COVER_TEXT_MAX_UNITS = 200;
export const COVER_SIZE_MIN = 0.05;
export const COVER_SIZE_MAX = 1;
/** 追加したときの大きさ */
export const COVER_SIZE_DEFAULT = 0.12;
/** 矢印キー・ボタンの移動量 / Shift と一緒のとき */
export const COVER_MOVE_STEP = 0.02;
export const COVER_MOVE_STEP_LARGE = 0.1;
/** 「大きく」で掛け、「小さく」で割る */
export const COVER_SIZE_FACTOR = 1.2;

/** 038: 飾りを置く面。'front' = 表紙、'back' = 裏表紙。規則は面によらず1つの定義(憲章 VII) */
export const COVER_SIDES = ['front', 'back'] as const;
export type CoverSide = (typeof COVER_SIDES)[number];

export const COVER_KINDS = ['text', 'emoji'] as const;

export type CoverDecoration = {
  kind: 'text' | 'emoji';
  text: string;
  /** 中心の横の位置。板(表紙・裏表紙)の幅に対する割合 0〜1 */
  x: number;
  /** 中心の縦の位置。板の高さに対する割合 0〜1 */
  y: number;
  /** 文字の大きさ(フォントサイズ)。板の幅に対する割合 0.05〜1 */
  size: number;
};

/** 絵文字として受け付けるのは、書記素が1つで RGI の絵文字のものだけ */
const RGI_EMOJI = /^\p{RGI_Emoji}$/v;
const INVALID_TEXT_CHAR = /[\p{Cc}\u{2028}\u{2029}]/u;

/** 肌の色の修飾子だけ(U+1F3FB〜U+1F3FF)は RGI に含まれるが、飾りとしては受け付けない */
const SKIN_TONE_ONLY = /^\p{Emoji_Modifier}$/u;

export function isSingleEmoji(value: string): boolean {
  return graphemeLength(value) === 1 && RGI_EMOJI.test(value) && !SKIN_TONE_ONLY.test(value);
}

const position = z.number({ error: 'out_of_range' }).min(0, 'out_of_range').max(1, 'out_of_range');
const size = z
  .number({ error: 'out_of_range' })
  .min(COVER_SIZE_MIN, 'out_of_range')
  .max(COVER_SIZE_MAX, 'out_of_range');

/** text の規則の違反のコード。満たしていれば null */
function textProblem(value: { kind: 'text' | 'emoji'; text: string }): 'empty' | 'too_long' | 'invalid_char' | 'not_single_emoji' | null {
  if (value.text.length > COVER_TEXT_MAX_UNITS) return 'too_long';
  if (value.kind === 'emoji') return isSingleEmoji(value.text) ? null : 'not_single_emoji';
  if (value.text.trim().length === 0) return 'empty';
  if (graphemeLength(value.text) > COVER_TEXT_MAX) return 'too_long';
  return INVALID_TEXT_CHAR.test(value.text) ? 'invalid_char' : null;
}

export const coverDecorationSchema = z
  .strictObject(
    {
      kind: z.enum(COVER_KINDS, { error: 'invalid' }),
      text: z.string({ error: 'invalid' }),
      x: position,
      y: position,
      size,
    },
    { error: 'invalid' },
  )
  .superRefine((value, ctx) => {
    const problem = textProblem(value);
    if (problem) ctx.addIssue({ code: 'custom', path: ['text'], message: problem });
  });

export const coverDecorationsSchema = z
  .array(coverDecorationSchema, { error: 'invalid' })
  .max(COVER_DECORATION_MAX, 'too_many');

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** 中心の位置を 0〜1 に収める(編集画面の操作用) */
export const clampCenter = (v: number): number => clamp(v, 0, 1);
/** 大きさを 0.05〜1 に収める(編集画面の操作用) */
export const clampSize = (v: number): number => clamp(v, COVER_SIZE_MIN, COVER_SIZE_MAX);
