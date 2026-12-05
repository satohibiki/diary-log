// 日記の保存と読み込み。スタイル・本文・天気は1つの暗号文に、画像(絵日記のみ)は別の暗号文にする
import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  bodySchema,
  diaryContentSchema,
  weatherSchema,
  type Diary,
  type DiaryContent,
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
export type { DiaryContent };

/** 保存する内容と画像の組。絵日記だけが画像を持つことを型で表す(research.md §2) */
export type DiaryEntry =
  | { content: Extract<DiaryContent, { style: 'picture' }>; image: Buffer }
  | { content: Exclude<DiaryContent, { style: 'picture' }>; image: null };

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

/** 復号した内容とお気に入りの印。保存する JSON を解釈した結果(010) */
export type StoredDiary = { content: DiaryContent; favorite: boolean };

/**
 * 内容と印を封印する。favorite は必ず 0 / 1 で書き込み、値によって暗号文の長さが変わらないようにする
 * (plan.md T2、research.md §2)。封印の方法はこの1箇所だけ
 */
function seal(deps: Deps, id: string, entry: DiaryEntry, favorite: boolean) {
  const json = JSON.stringify({ ...entry.content, favorite: favorite ? 1 : 0 });
  const contentSealed = deps.cipher.encrypt(Buffer.from(json), aad('diary.content', id));
  const imageEnc = entry.image === null ? null : deps.cipher.encrypt(entry.image, aad('diary.image', id)).ciphertext;
  return { contentEnc: contentSealed.ciphertext, imageEnc, keyVersion: contentSealed.keyVersion };
}

/** 保存できない内容。メッセージには日記の内容を含めない(憲章 III・VIII) */
const invalidStoredContent = () => new Error('保存されている日記の内容が不正です');

/** 保存された favorite は 0 / 1 だけを受け付ける。補わずに失敗にする(憲章 VIII) */
const storedFavoriteSchema = z.union([z.literal(0), z.literal(1)]);

/**
 * 内容と印を復号して検証する。style のない旧形式は絵日記とし、favorite のない形式は「お気に入りでない」と読む
 * (FR-011、research.md §3)。スタイルと画像の有無が一致しなければ例外にする。
 * 保存する JSON の解釈(旧形式・favorite の既定)はこの1箇所だけで行う
 */
export function readStored(deps: Pick<AppDeps, 'cipher'>, row: ContentRow): StoredDiary {
  const plaintext = deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.content', row.id)).toString('utf8');
  let json: unknown;
  try {
    json = JSON.parse(plaintext);
  } catch {
    throw invalidStoredContent();
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) throw invalidStoredContent();
  const { favorite: storedFavorite, ...rest } = json as Record<string, unknown>;
  let favorite = false;
  if ('favorite' in json) {
    // 現在の形式は必ず style を持つ。style のない内容に favorite があるのは不正
    if (!('style' in json)) throw invalidStoredContent();
    const parsedFavorite = storedFavoriteSchema.safeParse(storedFavorite);
    if (!parsedFavorite.success) throw invalidStoredContent();
    favorite = parsedFavorite.data === 1;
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
  const hasImage = 'hasImage' in row ? row.hasImage : row.imageEnc !== null;
  if ((content.style === 'picture') !== hasImage) throw invalidStoredContent();
  return { content, favorite };
}

export function readImage(deps: Pick<AppDeps, 'cipher'>, row: Pick<DiaryRow, 'id' | 'imageEnc' | 'keyVersion'>): Buffer {
  if (row.imageEnc === null) throw new Error('画像のない日記の画像を読み込もうとしました');
  return deps.cipher.decrypt(row.imageEnc, row.keyVersion, aad('diary.image', row.id));
}

export async function insertDiary(deps: Deps, userId: string, date: string, entry: DiaryEntry, favorite: boolean): Promise<DiaryRow> {
  const id = randomUUID();
  const [row] = await deps.db
    .insert(diaries)
    .values({ id, userId, diaryDate: date, ...seal(deps, id, entry, favorite) })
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
  options: { touchUpdatedAt: boolean; tx?: Tx },
): Promise<DiaryRow> {
  const sealed = seal(deps, row.id, entry, favorite);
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

/** 印を応答に出す唯一の場所(research.md §5) */
export function toDiary(row: Pick<DiaryRow, 'diaryDate' | 'updatedAt'>, stored: StoredDiary, author: UserSummary): Diary {
  const { content, favorite } = stored;
  const base = { date: row.diaryDate, body: content.body, author, favorite };
  switch (content.style) {
    case 'picture':
      return {
        ...base,
        style: 'picture',
        weather: content.weather,
        imageUrl: `/api/v1/users/${author.handle}/diaries/${row.diaryDate}/image?v=${row.updatedAt.getTime().toString()}`,
      };
    case 'text':
      return { ...base, style: 'text', weather: content.weather, imageUrl: null };
    case 'line':
      return { ...base, style: 'line', weather: content.weather ?? null, imageUrl: null };
  }
}
