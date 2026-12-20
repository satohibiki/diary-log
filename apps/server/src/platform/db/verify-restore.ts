// 復元した DB の、すべての絵日記(本文と画像)、メールアドレス、プロフィール画像、「いいね」・コメント、表紙の飾りを復号できるかを確かめる
// (005 FR-010、SC-006)。本番のイメージの中で実行する: npm run private:restore から呼ばれる。
// 復号した内容は捨て、件数だけを出力する(憲章 III)
import pg from 'pg';
import { loadConfig } from '../config.ts';
import { aad, createCipherBox, type CipherBox } from '../crypto.ts';
import { createDb, type Db } from './client.ts';
import { COVER_AAD_KINDS } from '../../cover/repository.ts';
import { coverDecorations, diaries, diaryComments, diaryLikes, users } from './schema.ts';

export type VerifyResult = { diaries: number; users: number; likes: number; comments: number; covers: number; failed: number };

export async function verifyRestore(db: Db, cipher: CipherBox): Promise<VerifyResult> {
  let failed = 0;
  const check = (ciphertext: Buffer, keyVersion: number, context: string) => {
    try {
      cipher.decrypt(ciphertext, keyVersion, context);
    } catch {
      // 1件の失敗で止めず、復号できない件数を数える(結果は件数として呼び出し元に返す)
      failed += 1;
    }
  };

  const diaryRows = await db
    .select({ id: diaries.id, contentEnc: diaries.contentEnc, imageEnc: diaries.imageEnc, keyVersion: diaries.keyVersion })
    .from(diaries);
  for (const row of diaryRows) {
    check(row.contentEnc, row.keyVersion, aad('diary.content', row.id));
    // 008: テキスト日記・1行日記は画像を持たない
    if (row.imageEnc) check(row.imageEnc, row.keyVersion, aad('diary.image', row.id));
  }

  const userRows = await db
    .select({ id: users.id, emailEnc: users.emailEnc, avatarEnc: users.avatarEnc, keyVersion: users.keyVersion })
    .from(users);
  for (const row of userRows) {
    check(row.emailEnc, row.keyVersion, aad('user.email', row.id));
    if (row.avatarEnc) check(row.avatarEnc, row.keyVersion, aad('user.avatar', row.id));
  }

  // 011: 「いいね」・コメント。AAD は日記の ID と反応の ID(別の日記へ移された暗号文は復号に失敗する)
  const likeRows = await db
    .select({ id: diaryLikes.id, diaryId: diaryLikes.diaryId, contentEnc: diaryLikes.contentEnc, keyVersion: diaryLikes.keyVersion })
    .from(diaryLikes);
  for (const row of likeRows) check(row.contentEnc, row.keyVersion, aad('diary.like', `${row.diaryId}:${row.id}`));
  const commentRows = await db
    .select({ id: diaryComments.id, diaryId: diaryComments.diaryId, contentEnc: diaryComments.contentEnc, keyVersion: diaryComments.keyVersion })
    .from(diaryComments);
  for (const row of commentRows) check(row.contentEnc, row.keyVersion, aad('diary.comment', `${row.diaryId}:${row.id}`));

  // 035・038: 表紙・裏表紙の飾り。AAD は面の種別名と持ち主の ID(別の利用者・別の面の行へ移された暗号文は復号に失敗する)
  const coverRows = await db
    .select({ userId: coverDecorations.userId, side: coverDecorations.side, contentEnc: coverDecorations.contentEnc, keyVersion: coverDecorations.keyVersion })
    .from(coverDecorations);
  for (const row of coverRows) check(row.contentEnc, row.keyVersion, aad(COVER_AAD_KINDS[row.side], row.userId));

  return { diaries: diaryRows.length, users: userRows.length, likes: likeRows.length, comments: commentRows.length, covers: coverRows.length, failed };
}

export function formatResult(result: VerifyResult): string {
  const decrypted = result.failed === 0 ? 'all' : `failed ${String(result.failed)}`;
  // 飾りが1つもない復元は、035 より前と同じ出力にする(運用の手順書の例を変えない)
  const covers = result.covers > 0 ? `, ${String(result.covers)} covers` : '';
  return `restored: ${String(result.diaries)} diaries, ${String(result.users)} users, ${String(result.likes)} likes, ${String(result.comments)} comments${covers}, decrypted: ${decrypted}`;
}

if (import.meta.main) {
  const config = loadConfig(process.env);
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  try {
    const result = await verifyRestore(createDb(pool), createCipherBox(config.encryptionKeys, config.activeKeyVersion));
    process.stdout.write(`${formatResult(result)}\n`);
    if (result.failed > 0) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
