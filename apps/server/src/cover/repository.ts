// 035・038: 表紙・裏表紙の飾りの保存。1人につき面ごとに1行で、飾りの集まり全体を AES-256-GCM で暗号化する(ADR-0024)。
// 封印と解釈はこのファイルだけで行う(憲章 VII)。不正な暗号文の内容は、例外・ログに含めない
import { and, eq, inArray, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { coverDecorationsSchema, type CoverDecoration, type CoverSide } from '@diary/shared';
import type { AppDeps } from '../app.ts';
import type { Tx } from '../diaries/repository.ts';
import { aad } from '../platform/crypto.ts';
import { coverDecorations, users } from '../platform/db/schema.ts';

type Deps = Pick<AppDeps, 'db' | 'cipher'>;

/** 面と AAD の種別名の対応。ここだけで決める(verify-restore・verify-encryption もこの表を使う。憲章 VII) */
export const COVER_AAD_KINDS = { front: 'cover.decorations', back: 'cover.back.decorations' } as const satisfies Record<CoverSide, string>;
const SIDE_LABELS = { front: '表紙', back: '裏表紙' } as const satisfies Record<CoverSide, string>;
const storedSchema = z.strictObject({ decorations: coverDecorationsSchema });

export function sealCover(deps: Pick<AppDeps, 'cipher'>, userId: string, side: CoverSide, decorations: CoverDecoration[]) {
  const sealed = deps.cipher.encrypt(Buffer.from(JSON.stringify({ decorations })), aad(COVER_AAD_KINDS[side], userId));
  return { contentEnc: sealed.ciphertext, keyVersion: sealed.keyVersion };
}

/** 暗号文を飾りの集まりにする。復号できない・規則を満たさないときは、内容を含まない例外にする */
export function readCover(
  deps: Pick<AppDeps, 'cipher'>,
  row: { userId: string; side: CoverSide; contentEnc: Buffer; keyVersion: number },
): CoverDecoration[] {
  const invalid = () => new Error(`保存されている${SIDE_LABELS[row.side]}の飾りが不正です`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(deps.cipher.decrypt(row.contentEnc, row.keyVersion, aad(COVER_AAD_KINDS[row.side], row.userId)).toString('utf8'));
  } catch {
    throw invalid();
  }
  const result = storedSchema.safeParse(parsed);
  if (!result.success) throw invalid();
  return result.data.decorations;
}

export async function loadCover(deps: Deps, userId: string, side: CoverSide, tx: Pick<Tx, 'select'> = deps.db): Promise<CoverDecoration[]> {
  const [row] = await tx.select().from(coverDecorations).where(and(eq(coverDecorations.userId, userId), eq(coverDecorations.side, side)));
  return row ? readCover(deps, row) : [];
}

/** その面の集まり全体を置き換える(もう一方の面は変えない)。0 個はその面の行を削除する(飾りがない状態は「行がない」だけ)。同時の保存は後が残る */
export async function saveCover(deps: Deps, userId: string, side: CoverSide, decorations: CoverDecoration[]): Promise<void> {
  if (decorations.length === 0) {
    await deps.db.delete(coverDecorations).where(and(eq(coverDecorations.userId, userId), eq(coverDecorations.side, side)));
    return;
  }
  const sealed = sealCover(deps, userId, side, decorations);
  await deps.db
    .insert(coverDecorations)
    .values({ userId, side, ...sealed })
    .onConflictDoUpdate({ target: [coverDecorations.userId, coverDecorations.side], set: sealed });
}

/**
 * 閲覧条件(users の行に対する述語)を通った所有者の飾りだけを、1回の読み取りで返す。
 * 指定した面の行だけを読む。飾りのない所有者・条件を通らない所有者は Map に含めない
 */
export async function coversFor(
  deps: Pick<AppDeps, 'cipher'>,
  tx: Pick<Tx, 'select'>,
  viewerCondition: SQL,
  ownerIds: string[],
  side: CoverSide,
): Promise<Map<string, CoverDecoration[]>> {
  if (ownerIds.length === 0) return new Map();
  const rows = await tx
    .select({ userId: coverDecorations.userId, side: coverDecorations.side, contentEnc: coverDecorations.contentEnc, keyVersion: coverDecorations.keyVersion })
    .from(coverDecorations)
    .innerJoin(users, eq(users.id, coverDecorations.userId))
    .where(and(viewerCondition, inArray(users.id, ownerIds), eq(coverDecorations.side, side)));
  return new Map(rows.map((row) => [row.userId, readCover(deps, row)]));
}

