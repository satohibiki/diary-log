// 日記の作成、編集、削除の規則。スタイルごとの規則は @diary/shared の STYLE_RULES と diaryContentSchema(008)
import {
  STYLE_RULES,
  diaryContentSchema,
  diaryDateSchema,
  diaryStyleSchema,
  type DiaryContent,
  type DiaryStyle,
} from '@diary/shared';
import type { AppDeps } from '../app.ts';
import { isUniqueViolation } from '../platform/db/errors.ts';
import { errors, type FieldError } from '../platform/errors.ts';
import { processImage } from '../platform/images.ts';
import { toFieldErrors } from '../platform/validation.ts';
import { deleteDiary, findDiary, insertDiary, readImage, readStored, updateDiary, type DiaryEntry, type DiaryRow } from './repository.ts';

/** 世界で最も早い時刻帯(UTC+14)の今日。これより後の日付は未来とみなす(FR-012) */
export function latestAllowedDate(now: Date): string {
  return new Date(now.getTime() + 14 * 3600 * 1000).toISOString().slice(0, 10);
}

type Form = Record<string, string | File | (string | File)[]>;

const textField = (form: Form, name: string) => {
  const value = form[name];
  return typeof value === 'string' ? value : undefined;
};

/** 送られた画像。空のファイルは送られていないものとして扱う */
const imageFile = (form: Form) => {
  const value = form.image;
  return value instanceof File && value.size > 0 ? value : null;
};

/**
 * スタイル・文章・天気を検証する。エラーは項目名とコードだけで、文章を含めない。
 * 画像を持たないスタイルで画像が送られた場合は、画像を処理する前に not_allowed にする(FR-005、SC-005)
 */
function validateStyledContent(form: Form, fieldErrors: FieldError[]): DiaryContent | undefined {
  const style = diaryStyleSchema.safeParse(textField(form, 'style'));
  if (!style.success) {
    fieldErrors.push(...toFieldErrors(style.error).map((e) => ({ ...e, field: 'style' })));
    return undefined;
  }
  if (STYLE_RULES[style.data].image === 'forbidden' && form.image !== undefined) {
    fieldErrors.push({ field: 'image', code: 'not_allowed' });
  }
  // 空文字の天気は未選択として扱う(1行日記の「なし」)
  const weather = textField(form, 'weather');
  const result = diaryContentSchema.safeParse({
    style: style.data,
    body: textField(form, 'body'),
    ...(weather === undefined || weather === '' ? {} : { weather }),
  });
  if (!result.success) {
    fieldErrors.push(...toFieldErrors(result.error));
    return undefined;
  }
  return result.data;
}

/** 内容と画像の組を作る。絵日記は画像が必須、それ以外は画像を持たない */
function toEntry(content: DiaryContent, image: Buffer | null): DiaryEntry | undefined {
  if (content.style === 'picture') return image ? { content, image } : undefined;
  return { content, image: null };
}

const isPicture = (style: DiaryStyle | undefined) => style === 'picture';

export async function createDiaryFromForm(deps: AppDeps, userId: string, form: Form): Promise<DiaryRow> {
  const fieldErrors: FieldError[] = [];
  const date = diaryDateSchema.safeParse(textField(form, 'date'));
  if (!date.success) fieldErrors.push({ field: 'date', code: 'invalid' });
  else if (date.data > latestAllowedDate(deps.now())) fieldErrors.push({ field: 'date', code: 'future' });
  const content = validateStyledContent(form, fieldErrors);
  const file = imageFile(form);
  if (isPicture(content?.style) && !file) fieldErrors.push({ field: 'image', code: 'required' });
  if (fieldErrors.length > 0 || !content || !date.success) throw errors.validation(fieldErrors);

  const entry = toEntry(content, content.style === 'picture' && file ? await processImage(Buffer.from(await file.arrayBuffer()), 'diary') : null);
  if (!entry) throw errors.validation([{ field: 'image', code: 'required' }]);
  try {
    return await insertDiary(deps, userId, date.data, entry, false);
  } catch (error) {
    if (isUniqueViolation(error)) throw errors.conflict('diary-exists', 'その日付の絵日記は既にあります');
    throw error;
  }
}

/**
 * 日記を更新する。変更後のスタイルの規則で検証する(FR-015)。
 * 保存済みの画像が消える変更(絵日記 → テキスト日記・1行日記)は discardImage=true を必須にし、同じ UPDATE で
 * image_enc を NULL にする(FR-015a、research.md §7)。422 のときは何も書き込まない
 */
export async function updateDiaryFromForm(deps: AppDeps, userId: string, date: string, form: Form): Promise<DiaryRow> {
  const row = await findDiary(deps, userId, date);
  if (!row) throw errors.notFound();
  const fieldErrors: FieldError[] = [];
  const content = validateStyledContent(form, fieldErrors);
  const file = imageFile(form);
  const hasSavedImage = row.imageEnc !== null;
  if (content?.style === 'picture' && !file && !hasSavedImage) fieldErrors.push({ field: 'image', code: 'required' });
  if (content && content.style !== 'picture' && hasSavedImage && textField(form, 'discardImage') !== 'true') {
    fieldErrors.push({ field: 'image', code: 'discard_required' });
  }
  if (fieldErrors.length > 0 || !content) throw errors.validation(fieldErrors);

  // 編集は保存済みの印を引き継ぐ(FR-008)
  const { favorite } = readStored(deps, row);
  if (content.style !== 'picture') return updateDiary(deps, row, { content, image: null }, favorite);
  // 画像を変えない場合も、既存の画像を復号して同じ鍵のバージョンで暗号化し直す(key_version を共有するため。監査 M1)
  const image = file ? await processImage(Buffer.from(await file.arrayBuffer()), 'diary') : readImage(deps, row);
  return updateDiary(deps, row, { content, image }, favorite);
}

export async function removeDiary(deps: AppDeps, userId: string, date: string): Promise<void> {
  const row = await findDiary(deps, userId, date);
  if (!row) throw errors.notFound();
  await deleteDiary(deps, row);
}
