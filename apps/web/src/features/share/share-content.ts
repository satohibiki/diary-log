// 006: 共有用の内容の組み立て(折り返し、「1枚の画像」のレイアウト、共有テキスト)。DOM と Canvas に依存しない純粋な関数
import type { Weather } from '@diary/shared';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { MIN_RULED_LINES } from '../../lib/ruled-lines.ts';
import { WEATHER_LABELS } from '../../lib/weather.ts';

/** 「1枚の画像」の寸法(論理 px。research.md §3 の表) */
export const PAGE = {
  width: 1080,
  outer: 40,
  heading: 80,
  headingFont: 44,
  border: 2,
  pictureWidth: 1000,
  pictureHeight: 750,
  meta: 112,
  lineHeight: 64,
  font: 40,
  textPadding: 24,
  bottom: 16,
} as const;

/** 文章欄の文字を置ける幅(絵の枠の幅から左右の余白を引いたもの) */
export const TEXT_WIDTH = PAGE.pictureWidth - PAGE.textPadding * 2;

/** Safari の Canvas の面積の上限(計画の T9) */
export const MAX_CANVAS_AREA = 16_777_216;

const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });

/**
 * 文章を、幅 maxWidth に収まる行に分ける。改行(\n)は必ず行を分け、連続する改行は空の行として保つ。
 * 書記素(絵文字や結合文字を含む1文字)の途中では分けない。文字を省略しない(FR-006)
 */
export function wrapText(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const { segment } of segmenter.segment(paragraph)) {
      const candidate = line + segment;
      if (line !== '' && measure(candidate) > maxWidth) {
        lines.push(line);
        line = segment;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines;
}

export type PageLayout = {
  /** 論理的な寸法 */
  width: number;
  height: number;
  /** 罫線の行数(最小 MIN_RULED_LINES) */
  ruledLines: number;
  /** 面積の上限に収めるための縮小率(1 以下) */
  scale: number;
  /** Canvas の実際の寸法 */
  pixelWidth: number;
  pixelHeight: number;
};

/** 文章の行数から「1枚の画像」の寸法を決める。面積が上限を超える場合は全体を同じ比率で縮小する */
export function layoutPage(lineCount: number): PageLayout {
  const ruledLines = Math.max(MIN_RULED_LINES, lineCount);
  const width = PAGE.width;
  const height =
    PAGE.outer * 2 +
    PAGE.heading +
    PAGE.border * 2 +
    PAGE.pictureHeight +
    PAGE.meta +
    ruledLines * PAGE.lineHeight +
    PAGE.bottom;
  const area = width * height;
  // 小数の誤差で上限をわずかに超えないよう、縮小率は切り捨てる
  const scale = area <= MAX_CANVAS_AREA ? 1 : Math.floor(Math.sqrt(MAX_CANVAS_AREA / area) * 10_000) / 10_000;
  return {
    width,
    height,
    ruledLines,
    scale,
    pixelWidth: Math.floor(width * scale),
    pixelHeight: Math.floor(height * scale),
  };
}

/**
 * 共有に使う絵日記の項目は日付・天気・文章だけ。author や imageUrl を持つ値(Diary そのもの)は型で受け付けず、
 * ID、ニックネーム、URL が入る余地をなくす(FR-008)
 */
export type ShareFields = { date: string; weather: Weather; body: string; author?: never; imageUrl?: never };

/** 共有するファイルの名前。日付以外の情報を含めない(data-model.md) */
export const shareFileName = (date: string) => `diary-${date}.jpg`;

/** 「画像とテキスト」のテキスト。文章は加工もエスケープもせず、平文として渡す(FR-007、US2-5) */
export function buildShareText({ date, weather, body }: ShareFields): string {
  return `${formatJapaneseDate(date)}\n天気: ${WEATHER_LABELS[weather]}\n\n${body}`;
}
