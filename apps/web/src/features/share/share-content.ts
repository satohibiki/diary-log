// 006: 共有用の内容の組み立て(折り返し、「1枚の画像」のレイアウト、共有テキスト)。DOM と Canvas に依存しない純粋な関数
import { tagsSchema, type Weather } from '@diary/shared';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { MIN_RULED_LINES } from '../../lib/ruled-lines.ts';
import { tagColor } from '../../lib/tag-color.ts';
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

/** 040: タグの付箋の寸法(論理 px。research.md §3) */
export const TAG_NOTE = {
  /** 付箋の文字の大きさ */
  font: 36,
  lineHeight: 48,
  padX: 16,
  /** 上の余白(糊の帯を含む) */
  padTop: 12,
  padBottom: 8,
  gapX: 16,
  gapY: 20,
  /** タグの欄の上下の余白 */
  areaTop: 24,
  areaBottom: 8,
  /** 付箋の上端の糊の帯 */
  glue: 8,
  /** 並びの位置 i % 4 ごとの傾き(度) */
  rotations: [-1.5, 1, -0.75, 1.5],
} as const;

export type TagNote = {
  /** 付箋に描く文字の行。つなぐと必ず `'#' + tag` */
  lines: string[];
  /** 色の番号(0〜5) */
  color: number;
  /** 傾き(度) */
  rotation: number;
  /** 傾ける前の大きさ */
  width: number;
  height: number;
  /** 傾けた後の外接の箱。タグの欄の左上を原点とする(上の余白を含む) */
  box: { x: number; y: number; width: number; height: number };
};

export type TagsLayout = { notes: TagNote[]; height: number };

function rotatedBox(width: number, height: number, degrees: number): { width: number; height: number } {
  const rad = (Math.abs(degrees) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { width: width * cos + height * sin, height: width * sin + height * cos };
}

const TAG_TOO_WIDE_MESSAGE = '共有するタグを欄に収められません';

/**
 * タグの付箋を左から右へ並べ、収まらなければ次の行へ送る(040 FR-002、FR-003)。
 * 傾けた後の外接の箱どうしを間隔を空けて並べるため、構成上重ならない。タグが0個なら高さ 0(欄を描かない。FR-004)。
 * 外接の箱が欄の幅を超える場合は、付箋の中で折り返して縦に伸ばす。文字は省略も切り詰めもしない。
 * 1書記素だけで欄の幅を超えるタグは収められないため、決まった文言の Error を投げる
 */
export function layoutTags(tags: readonly string[], measure: (text: string) => number): TagsLayout {
  if (tags.length === 0) return { notes: [], height: 0 };
  const chrome = TAG_NOTE.padX * 2;
  const notes: TagNote[] = [];
  let x = 0;
  let y = TAG_NOTE.areaTop;
  let rowHeight = 0;
  tags.forEach((tag, i) => {
    const text = `#${tag}`;
    const rotation = TAG_NOTE.rotations[i % TAG_NOTE.rotations.length] ?? 0;
    let available = TEXT_WIDTH;
    let lines = [text];
    let width = measure(text) + chrome;
    let height = TAG_NOTE.padTop + TAG_NOTE.lineHeight + TAG_NOTE.padBottom;
    let box = rotatedBox(width, height, rotation);
    // 1書記素の幅が欄を超える場合は終わらないため、回数に上限を置く
    for (let attempt = 0; attempt < 200 && box.width > TEXT_WIDTH; attempt += 1) {
      available -= box.width - TEXT_WIDTH + 1;
      lines = wrapText(text, Math.max(1, available - chrome), measure);
      width = Math.max(...lines.map(measure)) + chrome;
      height = TAG_NOTE.padTop + TAG_NOTE.lineHeight * lines.length + TAG_NOTE.padBottom;
      box = rotatedBox(width, height, rotation);
    }
    // 1書記素だけで欄の幅を超えるタグ(ZWJ でつないだ長い絵文字の列など)は折り返せない。はみ出したまま描かず、
    // タグの文字を含めない決まった文言で失敗させる(FR-003、憲章 I・VIII)
    if (box.width > TEXT_WIDTH) throw new Error(TAG_TOO_WIDE_MESSAGE);
    if (x > 0 && x + box.width > TEXT_WIDTH) {
      x = 0;
      y += rowHeight + TAG_NOTE.gapY;
      rowHeight = 0;
    }
    notes.push({ lines, color: tagColor(tag), rotation, width, height, box: { x, y, width: box.width, height: box.height } });
    x += box.width + TAG_NOTE.gapX;
    rowHeight = Math.max(rowHeight, box.height);
  });
  return { notes, height: y + rowHeight + TAG_NOTE.areaBottom };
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

/**
 * 文章の行数から「1枚の画像」の寸法を決める。面積が上限を超える場合は全体を同じ比率で縮小する。
 * 008: 画像のない日記(picture: false)は絵の枠の高さを含めない。
 * 040: tagsHeight(タグの欄の高さ。既定 0)を高さに加える。縮小率はタグの欄を含む全体から求める
 */
export function layoutPage(lineCount: number, { picture, tagsHeight = 0 }: { picture: boolean; tagsHeight?: number } = { picture: true }): PageLayout {
  const ruledLines = Math.max(MIN_RULED_LINES, lineCount);
  const width = PAGE.width;
  const height =
    PAGE.outer * 2 +
    PAGE.heading +
    PAGE.border * 2 +
    (picture ? PAGE.pictureHeight : 0) +
    PAGE.meta +
    ruledLines * PAGE.lineHeight +
    tagsHeight +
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
 * 共有に使う絵日記の項目は日付・天気・文章だけ。author・imageUrl・favorite を持つ値(Diary そのもの)は型で受け付けず、
 * ID、ニックネーム、URL、お気に入りの印が入る余地をなくす(FR-008、010 plan.md T14)
 */
export type ShareFields = { date: string; weather: Weather | null; body: string; author?: never; imageUrl?: never; favorite?: never; tags?: never };

/**
 * 「1枚の画像」だけがタグを受け取る(040 FR-001、ADR-0026)。tags は必須で、渡し忘れは型検査で落ちる。
 * 「画像とテキスト」「テキスト」は ShareFields のまま、タグを型で締め出す(FR-008)
 */
export type PageShareFields = Omit<ShareFields, 'tags'> & { tags: readonly string[] };

const INVALID_TAGS_MESSAGE = '共有するタグが正しくありません';

/**
 * 描画の前に、タグが 022 の条件を満たし、検証で値が変わらないことを確かめる(040 FR-006、FR-008)。
 * 満たさないタグは省かずに失敗させる。メッセージにタグの文字を含めない。
 * 値が変わらないことまで厳密に求める理由: 保存済みのタグは、サーバーが同じ `normalizeTag`(`@diary/shared`)で正規化した結果で、
 * 再び正規化しても変わらない。変わるなら、閲覧画面と違う文字を画像に描くことになるため、黙って描かずに失敗させる(憲章 VIII)
 */
export function assertShareableTags(tags: readonly string[]): void {
  const parsed = tagsSchema.safeParse(tags);
  if (!parsed.success || parsed.data.length !== tags.length || parsed.data.some((tag, i) => tag !== tags[i])) {
    throw new Error(INVALID_TAGS_MESSAGE);
  }
}

/** 共有するファイルの名前。日付以外の情報を含めない(data-model.md) */
export const shareFileName = (date: string) => `diary-${date}.jpg`;

/**
 * 「画像とテキスト」「テキスト」のテキスト。文章は加工もエスケープもせず、平文として渡す(FR-007、US2-5)。
 * 008: 天気のない1行日記は天気の行を含めない
 */
export function buildShareText({ date, weather, body }: ShareFields): string {
  const weatherLine = weather === null ? '' : `\n天気: ${WEATHER_LABELS[weather]}`;
  return `${formatJapaneseDate(date)}${weatherLine}\n\n${body}`;
}

// JPEG のマーカー。APP0(JFIF)と、APP2 のうち ICC の色情報(ICC_PROFILE)は画像の表示に使うため残す
const SOI = 0xd8;
const SOS = 0xda;
const APP0 = 0xe0;
const APP2 = 0xe2;
const APP15 = 0xef;
const COM = 0xfe;
// APP2 の識別子 "ICC_PROFILE\0"。APP2 は MPF(複数画像の情報)などにも使われるため、識別子で見分ける
const ICC_PROFILE = [0x49, 0x43, 0x43, 0x5f, 0x50, 0x52, 0x4f, 0x46, 0x49, 0x4c, 0x45, 0x00];

function isIccProfile(bytes: Uint8Array, offset: number, end: number): boolean {
  const start = offset + 4;
  return end - start >= ICC_PROFILE.length && ICC_PROFILE.every((byte, i) => bytes[start + i] === byte);
}

/**
 * JPEG から埋め込み情報のセグメント(APP1 の Exif、APP13 の IPTC など、APP0 と ICC_PROFILE の APP2 以外の APPn と COM)を取り除く。
 * WebKit の canvas.toBlob は Exif と IPTC を書き込むため、Canvas から書き出すだけでは足りない(FR-009)
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes[0] !== 0xff || bytes[1] !== SOI) throw new Error('JPEG ではありません');
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  for (;;) {
    if (offset + 4 > bytes.length || bytes[offset] !== 0xff) throw new Error('JPEG のセグメントを読めません');
    const marker = bytes[offset + 1] ?? 0;
    // 画像のデータ(SOS 以降)はそのまま残す
    if (marker === SOS) {
      kept.push(bytes.subarray(offset));
      break;
    }
    const end = offset + 2 + (((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0));
    if (end > bytes.length) throw new Error('JPEG のセグメントを読めません');
    const metadata =
      (marker > APP0 && marker <= APP15 && !(marker === APP2 && isIccProfile(bytes, offset, end))) || marker === COM;
    if (!metadata) kept.push(bytes.subarray(offset, end));
    offset = end;
  }
  const result = new Uint8Array(kept.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of kept) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}
