// エクスポートした ZIP をブラウザで展開し、通常の作成 API で1件ずつ取り込む(research.md §12)。
// 既存の日付は上書きせずスキップする。
import { unzip, strFromU8, type Unzipped } from 'fflate';
import { z } from 'zod';
import {
  STYLE_RULES,
  TAG_MAX_COUNT,
  TAG_MAX_LENGTH,
  bodySchema,
  diaryContentSchema,
  diaryDateSchema,
  diaryStyleSchema,
  hasLineBreak,
  tagKey,
  tagSchema,
  weatherSchema,
  type DiaryContent,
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

const manifestSchema = z.discriminatedUnion('schemaVersion', [manifestV1Schema, manifestV2Schema, manifestV3Schema, manifestV4Schema]);

type RawEntry = { date: string; style: unknown; body: unknown; weather?: unknown; image?: string | undefined; favorite?: unknown; tags?: unknown };
type CheckedEntry = { content: DiaryContent; image: Uint8Array | null } | { reason: string };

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

export type ImportResult = { created: number; skipped: number; failed: { date: string; reason: string }[] };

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
  const hasFavorite = manifest.data.schemaVersion >= 3;
  const hasTags = manifest.data.schemaVersion === 4;
  for (const [index, entry] of entries.entries()) {
    const favorite = hasFavorite ? checkFavorite(entry) : null;
    const tags = hasTags ? checkTags(entry) : null;
    const checked =
      favorite && 'reason' in favorite ? favorite : tags && 'reason' in tags ? tags : checkEntry(entry, files);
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
