// 日記の保存と読み込み。スタイル・本文・天気は1つの暗号文に、画像(絵日記のみ)は別の暗号文にする
import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  DIARY_STYLES,
  bodySchema,
  diaryContentSchema,
  draftContentSchema,
  matchKey,
  tagKey,
  weatherSchema,
  type Diary,
  type DiaryContent,
  type DraftContent,
  type UserSummary,
} from '@diary/shared';
import type { AppDeps } from '../app.ts';
import { aad } from '../platform/crypto.ts';
import type { Db } from '../platform/db/client.ts';
import { diaries } from '../platform/db/schema.ts';
import { errors } from '../platform/errors.ts';

type Deps = Pick<AppDeps, 'db' | 'cipher' | 'now'>;
export type DiaryRow = typeof diaries.$inferSelect;
/** トランザクション内の DB(Db と同じ select・update を持つ) */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type { DiaryContent, DraftContent };

/** 保存する内容と画像の組。絵日記だけが画像を持つことを型で表す(research.md §2) */
export type DiaryEntry =
  | { content: Extract<DiaryContent, { style: 'picture' }>; image: Buffer }
  | { content: Exclude<DiaryContent, { style: 'picture' }>; image: null }
  /** 057: 下書き。絵日記スタイルでも画像がないことがあり、文章が空・天気なしがありうる */
  | { content: DraftContent; image: Buffer | null };

/** 一覧で使う列。画像の暗号文は読み込まない */
export const diaryListColumns = {
  id: diaries.id,
  userId: diaries.userId,
  diaryDate: diaries.diaryDate,
  contentEnc: diaries.contentEnc,
  keyVersion: diaries.keyVersion,
  updatedAt: diaries.updatedAt,
  /** 008: 画像の有無だけを読む(スタイルとの整合の検査に使う) */
  hasImage: sql<boolean>`${diaries.imageEnc} IS NOT NULL`.mapWith(Boolean),
};
export type DiaryListRow = Pick<DiaryRow, Exclude<keyof typeof diaryListColumns, 'hasImage'>> & {
  hasImage: boolean;
};

/** 内容を読める行。一覧の行(hasImage)と全列の行(imageEnc)の両方を受け付ける */
type ContentRow = Pick<DiaryRow, 'id' | 'contentEnc' | 'keyVersion'> & ({ hasImage: boolean } | { imageEnc: Buffer | null });

/** この機能の追加前に保存した内容の形({ body, weather })。絵日記として読む(FR-013) */
const legacyContentSchema = z.strictObject({ body: bodySchema, weather: weatherSchema });

/** 復号した内容・お気に入りの印・タグ・下書きの状態。保存する JSON を解釈した結果(010、022、057) */
export type StoredDiary =
  | { content: DiaryContent; favorite: boolean; tags: string[]; draft: false }
  | { content: DraftContent; favorite: boolean; tags: string[]; draft: true };

/** 復号した JSON を解釈した結果。書記素の数え上げなどの完全な検証はしない(走査の速度のため。research.md §4) */
export type ParsedStored = {
  /** style を含む現在の形式の内容、または style のない旧形式の内容(未検証) */
  rest: Record<string, unknown>;
  favorite: boolean;
  tags: string[];
  /** 057: true は下書き。draft のない形式(057 より前のすべて)は false(公開済み。FR-023) */
  draft: boolean;
};

/**
 * 内容・印・タグ・下書きの状態を封印する。favorite・draft は必ず 0 / 1 で書き込み、値によって暗号文の長さが変わらないようにする
 * (plan.md T2・T10、research.md §2、ADR-0030)。tags は 0 個でも必ず書き込む(022)。封印の方法はこの1箇所だけ
 */
function seal(deps: Deps, id: string, entry: DiaryEntry, favorite: boolean, tags: string[], draft: boolean) {
  const json = JSON.stringify({ ...entry.content, favorite: favorite ? 1 : 0, tags, draft: draft ? 1 : 0 });
  const contentSealed = deps.cipher.encrypt(Buffer.from(json), aad('diary.content', id));
  const imageEnc = entry.image === null ? null : deps.cipher.encrypt(entry.image, aad('diary.image', id)).ciphertext;
  return { contentEnc: contentSealed.ciphertext, imageEnc, keyVersion: contentSealed.keyVersion };
}

/** 保存できない内容。メッセージには日記の内容を含めない(憲章 III・VIII) */
const invalidStoredContent = () => new Error('保存されている日記の内容が不正です');

/** 保存された favorite は 0 / 1 だけを受け付ける。補わずに失敗にする(憲章 VIII) */
const storedFavoriteSchema = z.union([z.literal(0), z.literal(1)]);

/** 保存された draft は 0 / 1 だけを受け付ける。補わずに失敗にする(憲章 VIII) */
const storedDraftSchema = z.union([z.literal(0), z.literal(1)]);

/** 保存された tags は文字列の配列だけを受け付ける。補わずに失敗にする(憲章 VIII)。個数・長さは書き込み時に検証済み */
const storedTagsSchema = z.array(z.string());

/**
 * 暗号化された JSON を復号して解釈する。style のない旧形式の判別、favorite・tags の既定値(なければ false・[])、
 * 型の確認はこの1箇所だけで行う(FR-011、FR-023、research.md §3)。書記素は数えない。
 * 現在の形式は必ず style を持つ。style のない内容に favorite・tags があるのは不正
 */
export function parseStoredJson(deps: Pick<AppDeps, 'cipher'>, row: Pick<DiaryRow, 'id' | 'contentEnc' | 'keyVersion'>): ParsedStored {
  const plaintext = deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.content', row.id)).toString('utf8');
  let json: unknown;
  try {
    json = JSON.parse(plaintext);
  } catch {
    throw invalidStoredContent();
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) throw invalidStoredContent();
  const { favorite: storedFavorite, tags: storedTags, draft: storedDraft, ...rest } = json as Record<string, unknown>;
  const hasStyle = 'style' in rest;
  let favorite = false;
  if ('favorite' in json) {
    if (!hasStyle) throw invalidStoredContent();
    const parsedFavorite = storedFavoriteSchema.safeParse(storedFavorite);
    if (!parsedFavorite.success) throw invalidStoredContent();
    favorite = parsedFavorite.data === 1;
  }
  let tags: string[] = [];
  if ('tags' in json) {
    if (!hasStyle) throw invalidStoredContent();
    const parsedTags = storedTagsSchema.safeParse(storedTags);
    if (!parsedTags.success) throw invalidStoredContent();
    tags = parsedTags.data;
  }
  let draft = false;
  if ('draft' in json) {
    if (!hasStyle) throw invalidStoredContent();
    const parsedDraft = storedDraftSchema.safeParse(storedDraft);
    if (!parsedDraft.success) throw invalidStoredContent();
    draft = parsedDraft.data === 1;
  }
  return { rest, favorite, tags, draft };
}

/**
 * 内容・印・タグ・状態を復号して検証する。スタイルと画像の有無が一致しなければ例外にする。
 * 解釈は parseStoredJson に任せ、ここでは内容の完全な検証(diaryContentSchema)を行う
 */
export function readStored(deps: Pick<AppDeps, 'cipher'>, row: ContentRow): StoredDiary {
  const { rest, favorite, tags, draft } = parseStoredJson(deps, row);
  const hasImage = 'hasImage' in row ? row.hasImage : row.imageEnc !== null;
  if (draft) {
    // 下書き: 画像を持てるのは絵日記だけ(絵日記は画像がなくてもよい)
    const parsed = draftContentSchema.safeParse(rest);
    if (!parsed.success || (parsed.data.style !== 'picture' && hasImage)) throw invalidStoredContent();
    return { content: parsed.data, favorite, tags, draft: true };
  }
  let content: DiaryContent;
  if ('style' in rest) {
    const parsed = diaryContentSchema.safeParse(rest);
    if (!parsed.success) throw invalidStoredContent();
    content = parsed.data;
  } else {
    const parsed = legacyContentSchema.safeParse(rest);
    if (!parsed.success) throw invalidStoredContent();
    content = { style: 'picture', ...parsed.data };
  }
  if ((content.style === 'picture') !== hasImage) throw invalidStoredContent();
  return { content, favorite, tags, draft: false };
}

/** 検索の照合に使うキー(022 research.md §4・§8) */
export type SearchFields = { bodyKey: string; tagKeys: ReadonlySet<string> };

/**
 * 検索の走査用に、本文とタグの照合キーを求める。書記素の数え上げなどの完全な検証はしない
 * (走査する全行で数えると、それだけで性能の目標を使い切るため。research.md §4)。構造(型・スタイルの値・tags の形)は確かめ、
 * 応答に含める行だけを readStored で完全に検証する。保存された JSON の解釈は parseStoredJson の1箇所
 */
export function readSearchFields(deps: Pick<AppDeps, 'cipher'>, row: Pick<DiaryRow, 'id' | 'contentEnc' | 'keyVersion'>): SearchFields {
  return searchFieldsOf(parseStoredJson(deps, row));
}

/** 解釈済みの JSON から照合のキーを求める(走査が1回の復号で、閲覧条件と照合の両方に使う。057) */
export function searchFieldsOf(parsed: ParsedStored): SearchFields {
  const { rest, tags } = parsed;
  if (typeof rest.body !== 'string') throw invalidStoredContent();
  if ('style' in rest && !(DIARY_STYLES as readonly unknown[]).includes(rest.style)) throw invalidStoredContent();
  return { bodyKey: matchKey(rest.body), tagKeys: new Set(tags.map(tagKey)) };
}

export function readImage(deps: Pick<AppDeps, 'cipher'>, row: Pick<DiaryRow, 'id' | 'imageEnc' | 'keyVersion'>): Buffer {
  if (row.imageEnc === null) throw new Error('画像のない日記の画像を読み込もうとしました');
  return deps.cipher.decrypt(row.imageEnc, row.keyVersion, aad('diary.image', row.id));
}

export async function insertDiary(deps: Deps, userId: string, date: string, entry: DiaryEntry, favorite: boolean, tags: string[], draft = false): Promise<DiaryRow> {
  const id = randomUUID();
  const [row] = await deps.db
    .insert(diaries)
    .values({ id, userId, diaryDate: date, ...seal(deps, id, entry, favorite, tags, draft) })
    .returning();
  if (!row) throw new Error('絵日記を保存できませんでした');
  return row;
}

export async function findDiary(deps: Pick<AppDeps, 'db'>, userId: string, date: string): Promise<DiaryRow | undefined> {
  const [row] = await deps.db
    .select()
    .from(diaries)
    .where(and(eq(diaries.userId, userId), eq(diaries.diaryDate, date)));
  return row;
}

/**
 * 本人の日記の行をロック(SELECT … FOR UPDATE)して、トランザクションの中で fn を実行する。
 * 編集と登録・解除はどちらも「読む → 変える → 同じ行の暗号文を封印し直す」ため、ここで直列にして、
 * 編集で印が消えたり、登録で編集が消えたりしないようにする(research.md §4、plan.md T10)。
 * 行がなければ fn を呼ばずに notFound を投げる
 */
export async function withLockedDiary<T>(
  deps: Pick<AppDeps, 'db'>,
  userId: string,
  date: string,
  fn: (tx: Tx, row: DiaryRow) => Promise<T>,
): Promise<T> {
  return deps.db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(diaries)
      .where(and(eq(diaries.userId, userId), eq(diaries.diaryDate, date)))
      .for('update');
    if (!row) throw errors.notFound();
    return fn(tx, row);
  });
}

/**
 * 内容と画像を同じ鍵のバージョンで暗号化し直して更新する。key_version は内容と画像で共有するため、
 * 絵日記のまま画像を変えない場合も、呼び出し側が既存の画像(readImage)を渡す。
 * 画像のないスタイルでは同じ UPDATE で image_enc を NULL にする(画像の削除)。
 * updated_at は編集(touchUpdatedAt: true)だけで更新する。登録・解除(false)では更新しない。
 * updated_at は絵日記の imageUrl の ?v= としてフォロワーにも渡るため、更新すると操作の時刻が分かってしまう(FR-007、plan.md T3)
 */
export async function updateDiary(
  deps: Deps,
  row: DiaryRow,
  entry: DiaryEntry,
  favorite: boolean,
  tags: string[],
  options: { touchUpdatedAt: boolean; draft: boolean; tx?: Tx },
): Promise<DiaryRow> {
  const sealed = seal(deps, row.id, entry, favorite, tags, options.draft);
  const [updated] = await (options.tx ?? deps.db)
    .update(diaries)
    .set(options.touchUpdatedAt ? { ...sealed, updatedAt: deps.now() } : sealed)
    .where(eq(diaries.id, row.id))
    .returning();
  if (!updated) throw new Error('絵日記を更新できませんでした');
  return updated;
}

export async function deleteDiary(deps: Pick<AppDeps, 'db'>, row: DiaryRow): Promise<void> {
  await deps.db.delete(diaries).where(eq(diaries.id, row.id));
}

/** 印・タグ・下書きの状態を応答に出す唯一の場所(010 research.md §5、022 research.md §5、057) */
export function toDiary(
  row: Pick<DiaryRow, 'diaryDate' | 'updatedAt'> & ({ hasImage: boolean } | { imageEnc: Buffer | null }),
  stored: StoredDiary,
  author: UserSummary,
): Diary {
  const hasImage = 'hasImage' in row ? row.hasImage : row.imageEnc !== null;
  const { content, favorite, tags } = stored;
  const base = { date: row.diaryDate, body: content.body, author, favorite, tags };
  const imageUrl = `/api/v1/users/${author.handle}/diaries/${row.diaryDate}/image?v=${row.updatedAt.getTime().toString()}`;
  if (stored.draft) {
    const { content: draft } = stored;
    const weather = draft.weather ?? null;
    if (draft.style === 'picture') return { ...base, draft: true, style: 'picture', weather, imageUrl: hasImage ? imageUrl : null };
    return { ...base, draft: true, style: draft.style, weather, imageUrl: null };
  }
  switch (stored.content.style) {
    case 'picture':
      return { ...base, draft: false, style: 'picture', weather: stored.content.weather, imageUrl };
    case 'text':
      return { ...base, draft: false, style: 'text', weather: stored.content.weather, imageUrl: null };
    case 'line':
      return { ...base, draft: false, style: 'line', weather: stored.content.weather ?? null, imageUrl: null };
  }
}
