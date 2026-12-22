// 006: 共有用の画像を Canvas で作る(contracts/share-ui.md §5、research.md §3)。
// 作った画像はメモリ上の File だけで、DOM にもストレージにも置かない(FR-014)
import { formatDiaryDay, formatJapaneseDate } from '../../lib/dates.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { WEATHER_ICONS, WEATHER_LABELS } from '../../lib/weather.ts';
import { TAG_NOTE_LIGHT_COLORS } from '../../lib/tag-color.ts';
import {
  assertShareableTags,
  layoutPage,
  layoutTags,
  PAGE,
  shareFileName,
  stripJpegMetadata,
  TAG_NOTE,
  TEXT_WIDTH,
  wrapText,
  type PageShareFields,
} from './share-content.ts';

const RENDER_FAILED_MESSAGE = '共有用の画像を作れませんでした';

// 共有画像の配色。閲覧画面の .diary-page の CSS 変数と今は同じ値だが、画面のテーマと共有画像の見た目は
// 別の理由で変わりうるため、偶然の一致として共通化しない(research.md §3、憲章 VII)。
// 実行時に CSS 変数を読むと、描画が画面のスタイルの読み込み状態に依存してしまう
export const COLORS = {
  background: '#ffffff',
  paper: '#e6e6e6',
  line: '#222',
  rule: '#666',
  ink: '#222',
} as const;

const FONT_FAMILY = `"Klee One", "Hiragino Maru Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", sans-serif`;
const font = (size: number) => `${String(size)}px ${FONT_FAMILY}`;

/** 008: 画像のない日記(テキスト日記・1行日記)は image を渡さず、絵の枠のないページにする */
type PageInput = PageShareFields & { image?: Blob };

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D を使えません');
  return ctx;
}

/** Canvas を JPEG にする。ブラウザが書き込む埋め込み情報(WebKit の Exif など)は取り除く(FR-009) */
async function canvasToJpeg(canvas: HTMLCanvasElement, quality: number, name: string): Promise<File> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('JPEG を書き出せません'));
      },
      'image/jpeg',
      quality,
    );
  });
  const bytes = stripJpegMetadata(new Uint8Array(await blob.arrayBuffer()));
  return new File([bytes], name, { type: 'image/jpeg' });
}

/** 描画の失敗は、内容を含まない一定の文言で利用者に知らせる(FR-016、research.md §9) */
async function failsAsUserFacing<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch {
    throw new UserFacingError(RENDER_FAILED_MESSAGE);
  }
}

/**
 * 日記のページを1枚の JPEG にする(US1)。描くのは日付・天気・文章・タグと絵(絵日記のみ)だけで、
 * ニックネーム、ID、プロフィール画像、URL、サービス名は描かない(FR-008)。
 * 040: タグは付箋として文字で描く(リンクにしない)。描画の前に検証し、満たさなければ何も描かずに失敗する(FR-006)。
 * タグの文字は fillText・measureText・書体の読み込みにだけ渡し、DOM・属性・ログ・エラーのメッセージに出さない
 */
export function renderPageImage({ date, weather, body, tags, image }: PageInput): Promise<File> {
  return failsAsUserFacing(async () => {
    // 書体の読み込みと Canvas の作成より前に検証する(040 FR-006)
    assertShareableTags(tags);
    const heading = formatJapaneseDate(date);
    const day = formatDiaryDay(date);
    // 天気のない1行日記は天気欄の値を描かない(「天気」の見出しは描く)
    const weatherText = weather === null ? '' : `${WEATHER_ICONS[weather]} ${WEATHER_LABELS[weather]}`;
    // 書体を読み込めないまま代わりの書体で黙って描かない(憲章 VIII)。失敗は利用者に知らせる
    const tagText = tags.map((tag) => `#${tag}`).join('');
    await document.fonts.load(font(PAGE.font), `${heading}${day}天気${weatherText}${body}${tagText}`);
    if (tagText !== '') await document.fonts.load(font(TAG_NOTE.font), tagText);

    const bitmap = image ? await createImageBitmap(image) : null;
    try {
      const canvas = document.createElement('canvas');
      let ctx = context2d(canvas);
      ctx.font = font(PAGE.font);
      const lines = wrapText(body, TEXT_WIDTH, (text) => ctx.measureText(text).width);
      const pictureHeight = bitmap ? PAGE.pictureHeight : 0;
      ctx.font = font(TAG_NOTE.font);
      const tagsLayout = layoutTags(tags, (text) => ctx.measureText(text).width);
      ctx.font = font(PAGE.font);
      const layout = layoutPage(lines.length, { picture: bitmap !== null, tagsHeight: tagsLayout.height });
      canvas.width = layout.pixelWidth;
      canvas.height = layout.pixelHeight;
      // 寸法を変えると状態が初期化されるため、取り直してから縮小率を設定する
      ctx = context2d(canvas);
      ctx.scale(layout.scale, layout.scale);

      ctx.fillStyle = COLORS.background;
      ctx.fillRect(0, 0, layout.width, layout.height);

      // 見出し(年を含む日付)
      ctx.fillStyle = COLORS.ink;
      ctx.textBaseline = 'middle';
      ctx.font = font(PAGE.headingFont);
      ctx.fillText(heading, PAGE.outer, PAGE.outer + PAGE.heading / 2);

      // ページの枠
      const x = PAGE.outer;
      const top = PAGE.outer + PAGE.heading;
      const width = PAGE.pictureWidth;
      const pictureTop = top + PAGE.border;
      const metaTop = pictureTop + pictureHeight;
      const bodyTop = metaTop + PAGE.meta;
      const sheetHeight = PAGE.border * 2 + pictureHeight + PAGE.meta + layout.ruledLines * PAGE.lineHeight + tagsLayout.height + PAGE.bottom;
      ctx.fillStyle = COLORS.paper;
      ctx.fillRect(x, top, width, sheetHeight);

      // 絵(4:3 の枠に、縦横比を保って切り取らずに収める)。画像のない日記は絵の枠を描かない
      if (bitmap) {
        const fit = Math.min(width / bitmap.width, PAGE.pictureHeight / bitmap.height);
        const drawWidth = bitmap.width * fit;
        const drawHeight = bitmap.height * fit;
        ctx.drawImage(bitmap, x + (width - drawWidth) / 2, pictureTop + (PAGE.pictureHeight - drawHeight) / 2, drawWidth, drawHeight);
      }

      // 区切りの線(絵の枠の下の線は、絵があるときだけ)
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (bitmap) {
        ctx.moveTo(x, metaTop + 0.5);
        ctx.lineTo(x + width, metaTop + 0.5);
      }
      ctx.moveTo(x, bodyTop - 0.5);
      ctx.lineTo(x + width, bodyTop - 0.5);
      ctx.stroke();

      // 日付欄と天気欄
      ctx.fillStyle = COLORS.ink;
      ctx.font = font(PAGE.font);
      const metaMiddle = metaTop + PAGE.meta / 2;
      ctx.fillText(day, x + PAGE.textPadding, metaMiddle);
      const divider = x + PAGE.textPadding * 2 + ctx.measureText(day).width;
      ctx.beginPath();
      ctx.moveTo(divider + 0.5, metaTop);
      ctx.lineTo(divider + 0.5, bodyTop);
      ctx.stroke();
      ctx.fillText('天気', divider + PAGE.textPadding, metaMiddle);
      if (weatherText !== '') ctx.fillText(weatherText, divider + PAGE.textPadding * 2 + ctx.measureText('天気').width, metaMiddle);

      // 点線の罫線と文章。文字の下端を罫線に合わせる
      const left = x + PAGE.textPadding;
      ctx.strokeStyle = COLORS.rule;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      for (let i = 1; i <= layout.ruledLines; i += 1) {
        const y = bodyTop + i * PAGE.lineHeight - 0.5;
        ctx.moveTo(left, y);
        ctx.lineTo(left + TEXT_WIDTH, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textBaseline = 'alphabetic';
      lines.forEach((line, i) => {
        if (line !== '') ctx.fillText(line, left, bodyTop + (i + 1) * PAGE.lineHeight - 12);
      });

      // 040: タグの付箋(罫線の文章欄の下)。付箋の中心を軸に傾け、地・糊の帯・文字の順に描く
      const tagsTop = bodyTop + layout.ruledLines * PAGE.lineHeight;
      for (const note of tagsLayout.notes) {
        ctx.save();
        ctx.translate(left + note.box.x + note.box.width / 2, tagsTop + note.box.y + note.box.height / 2);
        ctx.rotate((note.rotation * Math.PI) / 180);
        ctx.shadowColor = 'rgb(0 0 0 / 0.3)';
        ctx.shadowOffsetY = 4;
        ctx.shadowBlur = 6;
        ctx.fillStyle = TAG_NOTE_LIGHT_COLORS[note.color] ?? TAG_NOTE_LIGHT_COLORS[0];
        ctx.fillRect(-note.width / 2, -note.height / 2, note.width, note.height);
        ctx.shadowColor = 'transparent';
        ctx.shadowOffsetY = 0;
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgb(0 0 0 / 0.06)';
        ctx.fillRect(-note.width / 2, -note.height / 2, note.width, TAG_NOTE.glue);
        ctx.fillStyle = COLORS.ink;
        ctx.font = font(TAG_NOTE.font);
        note.lines.forEach((line, i) => {
          ctx.fillText(line, -note.width / 2 + TAG_NOTE.padX, -note.height / 2 + TAG_NOTE.padTop + (i + 1) * TAG_NOTE.lineHeight - 10);
        });
        ctx.restore();
      }

      // ページの枠線(絵の上に重ねて描く)
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = PAGE.border;
      ctx.strokeRect(x + PAGE.border / 2, top + PAGE.border / 2, width - PAGE.border, sheetHeight - PAGE.border);

      return await canvasToJpeg(canvas, 0.9, shareFileName(date));
    } finally {
      bitmap?.close();
    }
  });
}

/**
 * 保存済みの画像を同じ寸法の JPEG にする(US2、research.md §4)。WebP を開けない受け手があるため。
 * Canvas から書き出すので、埋め込み情報は含まれない(FR-009)
 */
export function toJpeg(image: Blob, name: string): Promise<File> {
  return failsAsUserFacing(async () => {
    const bitmap = await createImageBitmap(image);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      context2d(canvas).drawImage(bitmap, 0, 0);
      return await canvasToJpeg(canvas, 0.92, name);
    } finally {
      bitmap.close();
    }
  });
}
