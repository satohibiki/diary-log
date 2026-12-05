// 復元した DB の、すべての絵日記(本文と画像)、メールアドレス、プロフィール画像を復号できるかを確かめる
// (005 FR-010、SC-006)。本番のイメージの中で実行する: npm run private:restore から呼ばれる。
// 復号した内容は捨て、件数だけを出力する(憲章 III)
import pg from 'pg';
import { loadConfig } from '../config.ts';
import { aad, createCipherBox, type CipherBox } from '../crypto.ts';
import { createDb, type Db } from './client.ts';
import { diaries, users } from './schema.ts';

export type VerifyResult = { diaries: number; users: number; failed: number };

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

  return { diaries: diaryRows.length, users: userRows.length, failed };
}

export function formatResult(result: VerifyResult): string {
  const decrypted = result.failed === 0 ? 'all' : `failed ${String(result.failed)}`;
  return `restored: ${String(result.diaries)} diaries, ${String(result.users)} users, decrypted: ${decrypted}`;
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
