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
import { diaries } from '../platform/db/schema.ts';

type Deps = Pick<AppDeps, 'db' | 'cipher' | 'now'>;
export type DiaryRow = typeof diaries.$inferSelect;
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

function seal(deps: Deps, id: string, entry: DiaryEntry) {
  const contentSealed = deps.cipher.encrypt(Buffer.from(JSON.stringify(entry.content)), aad('diary.content', id));
  const imageEnc = entry.image === null ? null : deps.cipher.encrypt(entry.image, aad('diary.image', id)).ciphertext;
  return { contentEnc: contentSealed.ciphertext, imageEnc, keyVersion: contentSealed.keyVersion };
}

/** 保存できない内容。メッセージには日記の内容を含めない(憲章 III・VIII) */
const invalidStoredContent = () => new Error('保存されている日記の内容が不正です');

/**
 * 内容を復号して検証する。style のない旧形式は絵日記とし、スタイルと画像の有無が一致しなければ例外にする
 * (research.md §4。旧形式の解釈はこの1箇所だけで行う)
 */
export function readContent(deps: Pick<AppDeps, 'cipher'>, row: ContentRow): DiaryContent {
  const plaintext = deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad('diary.content', row.id)).toString('utf8');
  let json: unknown;
  try {
    json = JSON.parse(plaintext);
  } catch {
    throw invalidStoredContent();
  }
  let content: DiaryContent;
  if (typeof json === 'object' && json !== null && 'style' in json) {
    const parsed = diaryContentSchema.safeParse(json);
    if (!parsed.success) throw invalidStoredContent();
    content = parsed.data;
  } else {
    const parsed = legacyContentSchema.safeParse(json);
    if (!parsed.success) throw invalidStoredContent();
    content = { style: 'picture', ...parsed.data };
  }
  const hasImage = 'hasImage' in row ? row.hasImage : row.imageEnc !== null;
  if ((content.style === 'picture') !== hasImage) throw invalidStoredContent();
  return content;
}

export function readImage(deps: Pick<AppDeps, 'cipher'>, row: Pick<DiaryRow, 'id' | 'imageEnc' | 'keyVersion'>): Buffer {
  if (row.imageEnc === null) throw new Error('画像のない日記の画像を読み込もうとしました');
  return deps.cipher.decrypt(row.imageEnc, row.keyVersion, aad('diary.image', row.id));
}

export async function insertDiary(deps: Deps, userId: string, date: string, entry: DiaryEntry): Promise<DiaryRow> {
  const id = randomUUID();
  const [row] = await deps.db
    .insert(diaries)
    .values({ id, userId, diaryDate: date, ...seal(deps, id, entry) })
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
 * 内容と画像を同じ鍵のバージョンで暗号化し直して更新する。key_version は内容と画像で共有するため、
 * 絵日記のまま画像を変えない場合も、呼び出し側が既存の画像(readImage)を渡す。
 * 画像のないスタイルでは同じ UPDATE で image_enc を NULL にする(画像の削除)
 */
export async function updateDiary(deps: Deps, row: DiaryRow, entry: DiaryEntry): Promise<DiaryRow> {
  const sealed = seal(deps, row.id, entry);
  const [updated] = await deps.db
    .update(diaries)
    .set({ ...sealed, updatedAt: deps.now() })
    .where(eq(diaries.id, row.id))
    .returning();
  if (!updated) throw new Error('絵日記を更新できませんでした');
  return updated;
}

export async function deleteDiary(deps: Pick<AppDeps, 'db'>, row: DiaryRow): Promise<void> {
  await deps.db.delete(diaries).where(eq(diaries.id, row.id));
}

export function toDiary(row: Pick<DiaryRow, 'diaryDate' | 'updatedAt'>, content: DiaryContent, author: UserSummary): Diary {
  const base = { date: row.diaryDate, body: content.body, author };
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
