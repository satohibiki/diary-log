// 日記の作成、編集、削除の規則。スタイルごとの規則は @diary/shared の STYLE_RULES と diaryContentSchema(008)
import {
  STYLE_RULES,
  diaryContentSchema,
  diaryDateSchema,
  diaryStyleSchema,
  draftContentSchema,
  draftFormSchema,
  favoriteFormSchema,
  isEmptyDraftInput,
  tagsFormSchema,
  type DiaryContent,
  type DiaryStyle,
  type DraftContent,
} from '@diary/shared';
import type { AppDeps } from '../app.ts';
import { isUniqueViolation } from '../platform/db/errors.ts';
import { errors, type FieldError } from '../platform/errors.ts';
import { processImage } from '../platform/images.ts';
import { toFieldErrors } from '../platform/validation.ts';
import { deleteDiary, findDiary, insertDiary, readImage, readStored, updateDiary, withLockedDiary, type DiaryEntry, type DiaryRow } from './repository.ts';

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

/** 検証した内容。draft は、公開済みの規則(diaryContentSchema)と下書きの規則(draftContentSchema)のどちらで検証したか */
type Validated = { draft: false; content: DiaryContent } | { draft: true; content: DraftContent };

/**
 * スタイル・文章・天気を検証する。エラーは項目名とコードだけで、文章を含めない。
 * 画像を持たないスタイルで画像が送られた場合は、画像を処理する前に not_allowed にする(FR-005、SC-005)。
 * draft のときは下書きの規則で検証する(文章は空を許し、天気は省略できる。057)
 */
function validateStyledContent(form: Form, fieldErrors: FieldError[], draft: boolean): Validated | undefined {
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
  const input = {
    style: style.data,
    body: draft ? (textField(form, 'body') ?? '') : textField(form, 'body'),
    ...(weather === undefined || weather === '' ? {} : { weather }),
  };
  if (draft) {
    const result = draftContentSchema.safeParse(input);
    if (!result.success) {
      fieldErrors.push(...toFieldErrors(result.error));
      return undefined;
    }
    return { draft: true, content: result.data };
  }
  const result = diaryContentSchema.safeParse(input);
  if (!result.success) {
    fieldErrors.push(...toFieldErrors(result.error));
    return undefined;
  }
  return { draft: false, content: result.data };
}

/** 内容と画像の組を作る。公開済みの絵日記は画像が必須、それ以外は画像を持たない。下書きの絵日記は画像がなくてもよい */
function toEntry(validated: Validated, image: Buffer | null): DiaryEntry | undefined {
  if (validated.draft) return { content: validated.content, image: validated.content.style === 'picture' ? image : null };
  const { content } = validated;
  if (content.style === 'picture') return image ? { content, image } : undefined;
  return { content, image: null };
}

/** 任意の項目 draft。省略は false(公開済み)。'true' / 'false' 以外とファイルは不正で undefined(057) */
function parseDraft(form: Form): boolean | undefined {
  const parsed = draftFormSchema.safeParse(form.draft);
  return parsed.success ? parsed.data === 'true' : undefined;
}

/** 作成の任意の項目 favorite(インポート用)。省略は false。'true' / 'false' 以外とファイルは不正(FR-010) */
function parseFavorite(form: Form): boolean | undefined {
  const parsed = favoriteFormSchema.safeParse(form.favorite);
  return parsed.success ? parsed.data === 'true' : undefined;
}

/**
 * 任意の項目 tags(JSON の配列の文字列)を検証する。省略は undefined(作成は [] 、編集は保存済みのタグを残す)。
 * エラーは項目名とコードだけで、値を含めない(FR-019)。ファイルなど文字列でないものは invalid
 */
function parseTags(form: Form, fieldErrors: FieldError[]): string[] | undefined {
  if (form.tags === undefined) return undefined;
  const parsed = tagsFormSchema.safeParse(form.tags);
  if (parsed.success) return parsed.data;
  const codes = new Set(parsed.error.issues.map((i) => (i.code === 'custom' ? i.message : 'invalid')));
  for (const code of codes) fieldErrors.push({ field: 'tags', code });
  return undefined;
}

const isPicture = (style: DiaryStyle | undefined) => style === 'picture';

export async function createDiaryFromForm(deps: AppDeps, userId: string, form: Form): Promise<DiaryRow> {
  const fieldErrors: FieldError[] = [];
  const date = diaryDateSchema.safeParse(textField(form, 'date'));
  if (!date.success) fieldErrors.push({ field: 'date', code: 'invalid' });
  else if (date.data > latestAllowedDate(deps.now())) fieldErrors.push({ field: 'date', code: 'future' });
  const draftField = parseDraft(form);
  if (draftField === undefined) fieldErrors.push({ field: 'draft', code: 'invalid' });
  const draft = draftField === true;
  // draft の値が不正なときは、ほかの項目のエラーを重ねないよう、ゆるい下書きの規則で検証する(どのみち 422)
  const validated = validateStyledContent(form, fieldErrors, draftField !== false);
  const favorite = parseFavorite(form);
  if (favorite === undefined && form.favorite !== undefined) fieldErrors.push({ field: 'favorite', code: 'invalid' });
  const tags = parseTags(form, fieldErrors);
  const file = imageFile(form);
  if (draftField === false && isPicture(validated?.content.style) && !file) fieldErrors.push({ field: 'image', code: 'required' });
  // 下書きでも、画像・文章・天気・タグのどれもなければ保存しない(FR-006)
  if (fieldErrors.length === 0 && validated?.draft && isEmptyDraftInput({ hasImage: file !== null, body: validated.content.body, weather: validated.content.weather, tags: tags ?? [] })) {
    fieldErrors.push({ field: 'content', code: 'empty' });
  }
  if (fieldErrors.length > 0 || !validated || !date.success) throw errors.validation(fieldErrors);

  const entry = toEntry(validated, validated.content.style === 'picture' && file ? await processImage(Buffer.from(await file.arrayBuffer()), 'diary') : null);
  if (!entry) throw errors.validation([{ field: 'image', code: 'required' }]);
  try {
    return await insertDiary(deps, userId, date.data, entry, favorite ?? false, tags ?? [], draft);
  } catch (error) {
    if (isUniqueViolation(error)) throw errors.conflict('diary-exists', 'その日付の絵日記は既にあります');
    throw error;
  }
}

/** 画像の処理の結果。ロックの前に処理しても、エラーの順序(404 → 検証 → 画像)を変えないように、失敗は値として持ち回る */
type ProcessedImage = { image: Buffer } | { error: unknown };

async function prepareImage(form: Form): Promise<ProcessedImage | null> {
  const file = imageFile(form);
  if (!file || textField(form, 'style') !== 'picture') return null;
  try {
    return { image: await processImage(Buffer.from(await file.arrayBuffer()), 'diary') };
  } catch (error) {
    return { error };
  }
}

/**
 * 日記を更新する。変更後のスタイルの規則で検証する(FR-015)。
 * 保存済みの画像が消える変更(絵日記 → テキスト日記・1行日記)は discardImage=true を必須にし、同じ UPDATE で
 * image_enc を NULL にする(FR-015a、research.md §7)。422 のときは何も書き込まない。
 * 読み込み・検証・書き込みは行ロックの中で行い、登録・解除との競合で保存済みの印を失わない(research.md §4)。
 * 重い画像の処理(processImage)はロックの前に済ませる
 */
export async function updateDiaryFromForm(deps: AppDeps, userId: string, date: string, form: Form): Promise<DiaryRow> {
  const prepared = await prepareImage(form);
  return withLockedDiary(deps, userId, date, async (tx, row) => {
    // 057: 判定の順序は 404(本人の行なし。withLockedDiary)→ draft の不正 422 → 公開済みへの draft=true の 409 → 内容の検証 422
    const draftField = parseDraft(form);
    if (draftField === undefined) throw errors.validation([{ field: 'draft', code: 'invalid' }]);
    const stored = readStored(deps, row);
    if (draftField && !stored.draft) throw errors.conflict('diary-published', '公開済みの絵日記は下書きに戻せません');

    const fieldErrors: FieldError[] = [];
    const validated = validateStyledContent(form, fieldErrors, draftField);
    const newTags = parseTags(form, fieldErrors);
    const file = imageFile(form);
    const hasSavedImage = row.imageEnc !== null;
    const content = validated?.content;
    if (!draftField && content?.style === 'picture' && !file && !hasSavedImage) fieldErrors.push({ field: 'image', code: 'required' });
    if (content && content.style !== 'picture' && hasSavedImage && textField(form, 'discardImage') !== 'true') {
      fieldErrors.push({ field: 'image', code: 'discard_required' });
    }
    // 編集は保存済みの印を引き継ぐ(FR-008)。タグは、送られたときだけ置き換え、省略なら保存済みを残す(022 research.md §10)
    const tags = newTags ?? stored.tags;
    if (
      fieldErrors.length === 0 &&
      validated?.draft &&
      isEmptyDraftInput({ hasImage: validated.content.style === 'picture' && (file !== null || hasSavedImage), body: validated.content.body, weather: validated.content.weather, tags })
    ) {
      fieldErrors.push({ field: 'content', code: 'empty' });
    }
    if (fieldErrors.length > 0 || !validated) throw errors.validation(fieldErrors);

    // updated_at は編集・公開で更新する
    const options = { touchUpdatedAt: true, draft: draftField, tx };
    if (validated.content.style !== 'picture') {
      const entry = toEntry(validated, null);
      if (!entry) throw new Error('内容を組み立てられませんでした');
      return updateDiary(deps, row, entry, stored.favorite, tags, options);
    }
    // 画像を変えない場合も、既存の画像を復号して同じ鍵のバージョンで暗号化し直す(key_version を共有するため。監査 M1)
    if (file && !prepared) throw new Error('画像を処理していません');
    if (prepared && 'error' in prepared) throw prepared.error;
    const image = prepared ? prepared.image : hasSavedImage ? readImage(deps, row) : null;
    const entry = toEntry(validated, image);
    if (!entry) throw new Error('画像がありません');
    return updateDiary(deps, row, entry, stored.favorite, tags, options);
  });
}

/**
 * お気に入りを登録・解除する。状態が同じなら書き込まず、その状態を返す(冪等)。
 * 変わるときは内容と画像を現在の鍵で封印し直すが、updated_at は更新しない(FR-007、plan.md T3)
 */
export async function setFavorite(deps: AppDeps, userId: string, date: string, favorite: boolean): Promise<boolean> {
  return withLockedDiary(deps, userId, date, async (tx, row) => {
    const stored = readStored(deps, row);
    if (stored.favorite === favorite) return favorite;
    const { content } = stored;
    // 057: 保存済みの下書きの状態を引き継ぐ。下書きの絵日記は画像がないことがある
    const entry: DiaryEntry =
      content.style === 'picture' ? { content, image: row.imageEnc === null ? null : readImage(deps, row) } : { content, image: null };
    await updateDiary(deps, row, entry, favorite, stored.tags, { touchUpdatedAt: false, draft: stored.draft, tx });
    return favorite;
  });
}

export async function removeDiary(deps: AppDeps, userId: string, date: string): Promise<void> {
  const row = await findDiary(deps, userId, date);
  if (!row) throw errors.notFound();
  await deleteDiary(deps, row);
}
