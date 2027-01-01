// エクスポートした ZIP をブラウザで展開し、通常の作成 API で1件ずつ取り込む(research.md §12)。
// 既存の日付は上書きせずスキップする。
import { unzip, strFromU8, type Unzipped } from 'fflate';
import { z } from 'zod';
import {
  STYLE_RULES,
  TAG_MAX_COUNT,
  COVER_API_PATHS,
  COVER_DECORATION_MAX,
  TAG_MAX_LENGTH,
  bodySchema,
  coverDecorationSchema,
  diaryContentSchema,
  diaryDateSchema,
  diaryStyleSchema,
  draftContentSchema,
  hasLineBreak,
  isEmptyDraftInput,
  tagKey,
  tagSchema,
  weatherSchema,
  type CoverDecoration,
  type CoverDecorations,
  type CoverSide,
  type DiaryContent,
  type DraftContent,
} from '@diary/shared';
import { api, ApiError } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';

const MAX_ARCHIVE_BYTES = 1024 * 1024 * 1024;
const MAX_DIARIES = 20_000;
const imagePathSchema = z.string().regex(/^images\/[\w.-]+\.webp$/);

/** schemaVersion 1: すべて絵日記。項目の規則は 001 のまま(docs/export-format.md) */
const manifestV1Schema = z.object({
  schemaVersion: z.literal(1),
  diaries: z
    .array(z.object({ date: diaryDateSchema, body: bodySchema, weather: weatherSchema, image: imagePathSchema }))
    .max(MAX_DIARIES),
});

/** 008: ファイル全体の構造だけをここで確かめ、スタイルと項目の組み合わせは日記ごとに checkEntry で確かめる */
const rawEntrySchema = z.object({
  date: diaryDateSchema,
  style: z.unknown(),
  body: z.unknown(),
  weather: z.unknown().optional(),
  image: imagePathSchema.optional(),
});

/** schemaVersion 2(008): お気に入りの印はない。すべてお気に入りでない日記として取り込む(010 FR-010) */
const manifestV2Schema = z.object({ schemaVersion: z.literal(2), diaries: z.array(rawEntrySchema).max(MAX_DIARIES) });

/**
 * 010 schemaVersion 3: favorite を加えた。値は日記ごとに確かめ(checkFavorite)、不正な日記だけを取り込まない。
 * 古いインポーターが favorite を黙って捨てないように、2 とは別のバージョンにしている(research.md §9)
 */
const manifestV3Schema = z.object({
  schemaVersion: z.literal(3),
  diaries: z.array(rawEntrySchema.extend({ favorite: z.unknown().optional() })).max(MAX_DIARIES),
});

/**
 * 022 schemaVersion 4: tags を加えた。値は日記ごとに確かめ(checkTags)、不正な日記だけを取り込まない。
 * 古いインポーターが tags を黙って捨てないように、3 とは別のバージョンにしている
 */
const manifestV4Schema = z.object({
  schemaVersion: z.literal(4),
  diaries: z.array(rawEntrySchema.extend({ favorite: z.unknown().optional(), tags: z.unknown().optional() })).max(MAX_DIARIES),
});

/**
 * 035 schemaVersion 5: 最上位に coverDecorations を加えた。値は飾りごとに確かめ(checkCoverDecorations)、不正な飾りだけを取り込まない。
 * 古いインポーターが飾りを黙って捨てないように、4 とは別のバージョンにしている
 */
const manifestV5Schema = z.object({
  schemaVersion: z.literal(5),
  coverDecorations: z.unknown().optional(),
  diaries: z.array(rawEntrySchema.extend({ favorite: z.unknown().optional(), tags: z.unknown().optional() })).max(MAX_DIARIES),
});

/**
 * 038 schemaVersion 6: 最上位に backCoverDecorations を加えた。値は表紙の飾りと同じ規則で飾りごとに確かめる。
 * 古いインポーターが裏表紙の飾りを黙って捨てないように、5 とは別のバージョンにしている
 */
const manifestV6Schema = z.object({
  schemaVersion: z.literal(6),
  coverDecorations: z.unknown().optional(),
  backCoverDecorations: z.unknown().optional(),
  diaries: z.array(rawEntrySchema.extend({ favorite: z.unknown().optional(), tags: z.unknown().optional() })).max(MAX_DIARIES),
});

/**
 * 057 schemaVersion 7: 各日記に draft を加えた。値は日記ごとに確かめ(checkDraft)、不正な日記だけを取り込まない。
 * 古いインポーターが下書きを公開済みとして取り込まないように、6 とは別のバージョンにしている(research.md §11)
 */
const manifestV7Schema = z.object({
  schemaVersion: z.literal(7),
  coverDecorations: z.unknown().optional(),
  backCoverDecorations: z.unknown().optional(),
  diaries: z.array(rawEntrySchema.extend({ favorite: z.unknown().optional(), tags: z.unknown().optional(), draft: z.unknown().optional() })).max(MAX_DIARIES),
});

const manifestSchema = z.discriminatedUnion('schemaVersion', [manifestV1Schema, manifestV2Schema, manifestV3Schema, manifestV4Schema, manifestV5Schema, manifestV6Schema, manifestV7Schema]);

type RawEntry = { date: string; style: unknown; body: unknown; weather?: unknown; image?: string | undefined; favorite?: unknown; tags?: unknown; draft?: unknown };
type CheckedEntry = { content: DiaryContent | DraftContent; image: Uint8Array | null } | { reason: string };

/** 日記1件を、スタイルごとの規則(STYLE_RULES・diaryContentSchema)で確かめる */
function checkEntry(entry: RawEntry, files: Unzipped): CheckedEntry {
  const style = diaryStyleSchema.safeParse(entry.style);
  if (!style.success) return { reason: '日記のスタイルが不明です' };
  const rules = STYLE_RULES[style.data];
  if (rules.image === 'forbidden' && entry.image !== undefined) return { reason: 'このスタイルの日記に画像は含められません' };
  const image = rules.image === 'required' && entry.image !== undefined ? files[entry.image] : undefined;
  if (rules.image === 'required' && !image) return { reason: '画像がありません' };
  if (entry.weather === undefined) {
    if (rules.weather === 'required') return { reason: '天気がありません' };
  } else if (!weatherSchema.safeParse(entry.weather).success) {
    // null も「天気なし」とはみなさない。天気のない1行日記はキー自体を持たない(L1)
    return { reason: '天気の値が正しくありません' };
  }
  const content = diaryContentSchema.safeParse({
    style: style.data,
    body: entry.body,
    ...(entry.weather === undefined ? {} : { weather: entry.weather }),
  });
  if (!content.success) {
    if (!rules.lineBreaks && typeof entry.body === 'string' && hasLineBreak(entry.body)) {
      return { reason: '1行日記の文章に改行があります' };
    }
    return { reason: '文章が空か、長すぎます' };
  }
  return { content: content.data, image: image ?? null };
}

/** schemaVersion 7 の draft は必ず true / false。ない・文字列・数値・null は取り込まない(自動で直さない。US4-4) */
function checkDraft(entry: RawEntry): { draft: boolean } | { reason: string } {
  return typeof entry.draft === 'boolean' ? { draft: entry.draft } : { reason: '下書きの状態が不正です' };
}

/**
 * 下書き1件を、下書きの規則(draftContentSchema・isEmptyDraftInput)で確かめる。画像は絵日記だけが持てて、なくてもよい。
 * 天気は省略できる。画像・文章・天気・タグのどれもなければ不正
 */
function checkDraftEntry(entry: RawEntry, files: Unzipped, tags: string[]): CheckedEntry {
  const invalid = { reason: '下書きの内容が不正です' };
  const style = diaryStyleSchema.safeParse(entry.style);
  if (!style.success) return invalid;
  if (STYLE_RULES[style.data].image === 'forbidden' && entry.image !== undefined) return invalid;
  const image = entry.image !== undefined ? files[entry.image] : undefined;
  if (entry.image !== undefined && !image) return { reason: '画像がありません' };
  const content = draftContentSchema.safeParse({
    style: style.data,
    body: entry.body,
    ...(entry.weather === undefined ? {} : { weather: entry.weather }),
  });
  if (!content.success) return invalid;
  if (isEmptyDraftInput({ hasImage: image !== undefined, body: content.data.body, weather: content.data.weather, tags })) return invalid;
  return { content: content.data, image: image ?? null };
}

/** schemaVersion 3 の favorite は必ず true / false。ない・文字列・数値・null は取り込まない(US5-3、plan.md T11) */
function checkFavorite(entry: RawEntry): { favorite: boolean } | { reason: string } {
  return typeof entry.favorite === 'boolean' ? { favorite: entry.favorite } : { reason: 'お気に入りの値が正しくありません' };
}

/** schemaVersion 4 の tags は必ず文字列の配列。1つでも条件を満たさなければ、その日記は取り込まない(自動で直さない。FR-022) */
function checkTags(entry: RawEntry): { tags: string[] } | { reason: string } {
  const raw = entry.tags;
  if (!Array.isArray(raw) || !raw.every((tag): tag is string => typeof tag === 'string')) return { reason: 'タグが正しくありません' };
  if (raw.length > TAG_MAX_COUNT) return { reason: `タグが多すぎます(${TAG_MAX_COUNT} 個まで)` };
  const tags: string[] = [];
  for (const tag of raw) {
    const parsed = tagSchema.safeParse(tag);
    if (!parsed.success) {
      const code = parsed.error.issues[0]?.message;
      if (code === 'empty') return { reason: '空のタグがあります' };
      if (code === 'too_long') return { reason: `長すぎるタグがあります(${TAG_MAX_LENGTH} 文字まで)` };
      return { reason: 'タグに使えない文字があります' };
    }
    tags.push(parsed.data);
  }
  if (new Set(tags.map(tagKey)).size !== tags.length) return { reason: '同じタグが重なっています' };
  return { tags };
}

/** 035・038: 表紙・裏表紙の飾りの取り込みの結果(表紙は schemaVersion 5・6、裏表紙は 6 のときだけ)。index は「N 番目」の N(1 から)で、0 は飾り全体 */
export type CoverImportResult = { imported: number; skippedExisting: boolean; failed: { index: number; reason: string }[] };

export type ImportResult = {
  created: number;
  skipped: number;
  failed: { date: string; reason: string }[];
  cover?: CoverImportResult;
  /** 038: schemaVersion 6 だけ */
  backCover?: CoverImportResult;
};

/** 面ごとの文言(理由の「表紙の飾り」/「裏表紙の飾り」。画面の結果の見出しも同じ表を使う) */
export const COVER_IMPORT_LABELS = { front: '表紙の飾り', back: '裏表紙の飾り' } as const satisfies Record<CoverSide, string>;

const COVER_TEXT = `文字が空か、長すぎます(50 文字まで)`;

/** 飾り1つを、画面・サーバーと同じ規則(coverDecorationSchema)で確かめ、取り込まない理由を返す。満たしていれば null */
function coverReason(value: unknown): string | null {
  const parsed = coverDecorationSchema.safeParse(value);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  const key = issue?.path[0];
  if (key === 'text') {
    if (issue?.message === 'invalid_char') return '改行など使えない文字があります';
    if (issue?.message === 'not_single_emoji') return '絵文字が1つではありません';
    return COVER_TEXT;
  }
  if (key === 'x' || key === 'y') return '位置の値が正しくありません';
  if (key === 'size') return '大きさの値が正しくありません';
  return '種類が正しくありません';
}

/** 取り込める飾りと、取り込まない飾りの理由。配列でない・21 個以上は、飾りをすべて取り込まない */
function checkCoverDecorations(raw: unknown, side: CoverSide): { decorations: CoverDecoration[]; failed: CoverImportResult['failed'] } {
  const label = COVER_IMPORT_LABELS[side];
  if (!Array.isArray(raw)) return { decorations: [], failed: [{ index: 0, reason: `${label}の形式が正しくありません` }] };
  if (raw.length > COVER_DECORATION_MAX) return { decorations: [], failed: [{ index: 0, reason: `${label}が多すぎます(${String(COVER_DECORATION_MAX)} 個まで)` }] };
  const decorations: CoverDecoration[] = [];
  const failed: CoverImportResult['failed'] = [];
  for (const [i, item] of (raw as unknown[]).entries()) {
    const reason = coverReason(item);
    if (reason) failed.push({ index: i + 1, reason });
    else decorations.push(item as CoverDecoration);
  }
  return { decorations, failed };
}

/**
 * 表紙・裏表紙の飾りを取り込む(日記より前)。面ごとに、すでに飾りがあれば上書きしない。
 * 接続の切断・ログインの失効は中断して伝え、ほかの失敗は結果に記録して日記の取り込みを続ける
 */
async function importCover(raw: unknown, side: CoverSide): Promise<CoverImportResult> {
  const { decorations, failed } = checkCoverDecorations(raw, side);
  const result: CoverImportResult = { imported: 0, skippedExisting: false, failed };
  if (decorations.length === 0) return result;
  try {
    const existing = await api<CoverDecorations>(COVER_API_PATHS[side]);
    if (existing.decorations.length > 0) return { ...result, skippedExisting: true };
    await api<CoverDecorations>(COVER_API_PATHS[side], { method: 'PUT', json: { decorations } });
    return { ...result, imported: decorations.length };
  } catch (error) {
    if (error instanceof ApiError && error.status !== 0 && error.status !== 401) {
      return { ...result, failed: [...failed, { index: 0, reason: error.problem.title }] };
    }
    throw error;
  }
}

function readZip(data: Uint8Array): Promise<Unzipped> {
  return new Promise((resolve, reject) => {
    unzip(data, (error, files) => {
      if (error) reject(new UserFacingError('ZIP ファイルを読み込めませんでした'));
      else resolve(files);
    });
  });
}

export async function importDiaries(file: Blob, onProgress?: (done: number, total: number) => void): Promise<ImportResult> {
  if (file.size > MAX_ARCHIVE_BYTES) throw new UserFacingError('ファイルが大きすぎます(1GB まで)');
  const files = await readZip(new Uint8Array(await file.arrayBuffer()));
  const raw = files['manifest.json'];
  if (!raw) throw new UserFacingError('エクスポートした形式のファイルではありません(manifest.json がありません)');
  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(raw));
  } catch {
    throw new UserFacingError('エクスポートした形式のファイルではありません(manifest.json を読み込めません)');
  }
  const manifest = manifestSchema.safeParse(parsed);
  if (!manifest.success) throw new UserFacingError('エクスポートした形式のファイルではないか、対応していない形式のバージョンです');
  // schemaVersion 1 の日記は、すべて絵日記として取り込む(FR-014、US4-4)
  const entries: RawEntry[] =
    manifest.data.schemaVersion === 1
      ? manifest.data.diaries.map((d) => ({ ...d, style: 'picture' }))
      : manifest.data.diaries;

  const result: ImportResult = { created: 0, skipped: 0, failed: [] };
  // 035・038: 表紙 → 裏表紙の飾りを、日記より前に取り込む(表紙は schemaVersion 5〜7、裏表紙は 6・7 だけ)。飾りの失敗があっても日記の取り込みは続ける
  if (manifest.data.schemaVersion === 5 || manifest.data.schemaVersion === 6 || manifest.data.schemaVersion === 7) result.cover = await importCover(manifest.data.coverDecorations, 'front');
  if (manifest.data.schemaVersion === 6 || manifest.data.schemaVersion === 7) result.backCover = await importCover(manifest.data.backCoverDecorations, 'back');
  const hasFavorite = manifest.data.schemaVersion >= 3;
  const hasTags = manifest.data.schemaVersion >= 4;
  const hasDraft = manifest.data.schemaVersion >= 7;
  for (const [index, entry] of entries.entries()) {
    const favorite = hasFavorite ? checkFavorite(entry) : null;
    const tags = hasTags ? checkTags(entry) : null;
    const draft = hasDraft ? checkDraft(entry) : null;
    const checked =
      favorite && 'reason' in favorite
        ? favorite
        : tags && 'reason' in tags
          ? tags
          : draft && 'reason' in draft
            ? draft
            : draft && draft.draft
              ? checkDraftEntry(entry, files, tags && 'tags' in tags ? tags.tags : [])
              : checkEntry(entry, files);
    if ('reason' in checked) {
      result.failed.push({ date: entry.date, reason: checked.reason });
      onProgress?.(index + 1, entries.length);
      continue;
    }
    const { content, image } = checked;
    // 選んだスタイルで使う項目だけを送る(FR-005)
    const form = new FormData();
    form.set('style', content.style);
    form.set('date', entry.date);
    form.set('body', content.body);
    if (content.weather !== undefined) form.set('weather', content.weather);
    if (image) form.set('image', new Blob([new Uint8Array(image)], { type: 'image/webp' }), 'image.webp');
    // 印は作成と同じ要求で送る(別の要求に分けない。途中の失敗で食い違うため)。schemaVersion 1・2 は送らない
    if (favorite && 'favorite' in favorite) form.set('favorite', String(favorite.favorite));
    // タグも同じ要求で送る。schemaVersion 1〜3 は送らない(タグなしの日記になる)
    if (tags && 'tags' in tags) form.set('tags', JSON.stringify(tags.tags));
    // 下書きの状態も同じ要求で送る。schemaVersion 1〜6 は送らない(公開済みになる)
    if (draft && 'draft' in draft) form.set('draft', String(draft.draft));
    try {
      await api('/me/diaries', { method: 'POST', form });
      result.created += 1;
    } catch (error) {
      if (error instanceof ApiError && error.problem.type === 'diary-exists') result.skipped += 1;
      else if (error instanceof ApiError && error.status !== 0 && error.status !== 401) {
        result.failed.push({ date: entry.date, reason: error.problem.title });
      } else {
        // 接続の切断やログインの失効は、続けても失敗するため中断して伝える
        throw error;
      }
    }
    onProgress?.(index + 1, entries.length);
  }
  return result;
}
