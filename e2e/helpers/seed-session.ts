// E2E 用: テスト用 DB に利用者とセッションを直接作成し、ログイン済みの状態を用意する。
// パスキーの仮想認証器がない Firefox と WebKit で使う。アプリのコードにはテスト用の認証経路を追加しない。
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { BrowserContext } from '@playwright/test';
import pg from 'pg';
import sharp from 'sharp';
import { loadConfig } from '../../apps/server/src/platform/config.ts';
import { hashPassword } from '../../apps/server/src/auth/password.ts';
import { aad, createCipherBox } from '../../apps/server/src/platform/crypto.ts';
import { createSecrets } from '../../apps/server/src/platform/secrets.ts';
import { emailLookupOf } from '../../apps/server/src/profile/email-lookup.ts';

process.loadEnvFile('.env');
const config = loadConfig(process.env);
const cipher = createCipherBox(config.encryptionKeys, config.activeKeyVersion);
const secrets = createSecrets(config.hmacSecret);

export type SeededUser = { id: string; handle: string; email: string };

async function withClient<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: config.databaseUrl });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export async function seedUser(
  handle: string,
  visibility: 'private' | 'public' = 'private',
  password?: string,
): Promise<SeededUser> {
  const id = randomUUID();
  const email = `${handle}@example.com`;
  const sealed = cipher.encrypt(Buffer.from(email), `user.email:${id}`);
  // 004: パスワードを渡すと、パスワードを持つ利用者として作る
  const passwordHash = password === undefined ? null : await hashPassword(password);
  await withClient((client) =>
    client.query(
      `insert into users (id, handle, nickname, email_enc, key_version, visibility, password_hash, password_changed_at, email_lookup)
       values ($1, $2, $3, $4, $5, $6, $7, case when $7::text is null then null else now() end, $8)`,
      [id, handle, handle, sealed.ciphertext, sealed.keyVersion, visibility, passwordHash, emailLookupOf(secrets, email)],
    ),
  );
  return { id, handle, email };
}

/** フォロー関係を作る。既定は承認済み。'pending' は承認待ちの申請 */
export async function seedFollow(follower: SeededUser, followee: SeededUser, status: 'approved' | 'pending' = 'approved'): Promise<void> {
  await withClient((client) =>
    client.query(
      'insert into follows (follower_id, followee_id, status, approved_at) values ($1, $2, $3, $4)',
      [follower.id, followee.id, status, status === 'approved' ? new Date() : null],
    ),
  );
}

/** ブロックを作る(blocker が blocked をブロックする) */
export async function seedBlock(blocker: SeededUser, blocked: SeededUser): Promise<void> {
  await withClient((client) =>
    client.query('insert into blocks (blocker_id, blocked_id) values ($1, $2)', [blocker.id, blocked.id]),
  );
}

/** 利用者のアカウントの公開設定を変える(users.visibility。043 の E2E で、公開中の相手を非公開にする) */
export async function seedVisibility(user: SeededUser, visibility: 'private' | 'public'): Promise<void> {
  await withClient((client) => client.query('update users set visibility = $1 where id = $2', [visibility, user.id]));
}

/** セッションを作成し、ブラウザのコンテキストに Cookie を設定する */
export async function signInAs(context: BrowserContext, user: SeededUser): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest();
  await withClient((client) =>
    client.query(
      "insert into sessions (token_hash, user_id, scope, expires_at) values ($1, $2, 'full', now() + interval '1 day')",
      [tokenHash, user.id],
    ),
  );
  await context.addCookies([
    { name: '__Host-session', value: token, url: config.appOrigin, httpOnly: true, secure: true, sameSite: 'Strict' },
  ]);
}

// 回数制限は DB に保存されるため、E2E を繰り返し実行するとメール送信の上限(IP ごとに1時間10回)に達する。
// 認証の E2E の前に開発用 DB の記録を消去する
export async function resetRateLimits(): Promise<void> {
  await withClient((client) => client.query('delete from rate_limits'));
}

/** 絵日記を DB に直接作る。001 の縦書きの画面で作った既存の絵日記の代わりに使う(保存形式は同じ) */
export async function seedDiary(
  user: SeededUser,
  date: string,
  content: { body: string; weather: 'sunny' | 'cloudy' | 'rainy' | 'snowy' },
  imageSize: { width: number; height: number } = { width: 400, height: 300 },
  /** 040: タグ(正規化後の表記)。渡すと style を持つ現在の形式で封印する。省略は今までの保存形式 */
  tags?: string[],
): Promise<void> {
  const id = randomUUID();
  const image = await sharp({ create: { ...imageSize, channels: 3, background: '#c9a27e' } }).webp().toBuffer();
  const sealedContent = cipher.encrypt(Buffer.from(JSON.stringify(tags === undefined ? content : { style: 'picture', ...content, favorite: 0, tags })), aad('diary.content', id));
  const sealedImage = cipher.encrypt(image, aad('diary.image', id));
  await withClient((client) =>
    client.query(
      'insert into diaries (id, user_id, diary_date, content_enc, image_enc, key_version) values ($1, $2, $3, $4, $5, $6)',
      [id, user.id, date, sealedContent.ciphertext, sealedImage.ciphertext, sealedContent.keyVersion],
    ),
  );
}

/** 008: 画像のないテキスト日記・1行日記を DB に直接作る(保存形式は data-model.md の「content_enc の中身」) */
export async function seedStyledDiary(
  user: SeededUser,
  date: string,
  content: { style: 'text'; body: string; weather: 'sunny' | 'cloudy' | 'rainy' | 'snowy' } | { style: 'line'; body: string; weather?: 'sunny' | 'cloudy' | 'rainy' | 'snowy' },
  /** 022: タグ(正規化後の表記)。省略は、タグの項目を持たない 022 より前の保存形式 */
  tags?: string[],
): Promise<void> {
  const id = randomUUID();
  const stored = tags === undefined ? content : { ...content, favorite: 0, tags };
  const sealedContent = cipher.encrypt(Buffer.from(JSON.stringify(stored)), aad('diary.content', id));
  await withClient((client) =>
    client.query(
      'insert into diaries (id, user_id, diary_date, content_enc, image_enc, key_version) values ($1, $2, $3, $4, null, $5)',
      [id, user.id, date, sealedContent.ciphertext, sealedContent.keyVersion],
    ),
  );
}

/** 023: 文章の日記を1つの接続でまとめて作る(件数の多いノートの準備用。保存形式は seedStyledDiary と同じ) */
export async function seedTextDiaries(user: SeededUser, dates: string[], bodyOf: (date: string) => string = (date) => `にっき ${date}`): Promise<void> {
  await withClient(async (client) => {
    for (const date of dates) {
      const id = randomUUID();
      const sealed = cipher.encrypt(Buffer.from(JSON.stringify({ style: 'text', body: bodyOf(date), weather: 'sunny' })), aad('diary.content', id));
      await client.query(
        'insert into diaries (id, user_id, diary_date, content_enc, image_enc, key_version) values ($1, $2, $3, $4, null, $5)',
        [id, user.id, date, sealed.ciphertext, sealed.keyVersion],
      );
    }
  });
}

/** 057: 下書きの文章の日記を DB に直接作る(content_enc の中に draft: 1 を持つ。画像なし) */
export async function seedDraft(user: SeededUser, date: string, body: string): Promise<void> {
  const id = randomUUID();
  const sealed = cipher.encrypt(Buffer.from(JSON.stringify({ style: 'text', body, weather: 'sunny', favorite: 0, tags: [], draft: 1 })), aad('diary.content', id));
  await withClient((client) =>
    client.query(
      'insert into diaries (id, user_id, diary_date, content_enc, image_enc, key_version) values ($1, $2, $3, $4, null, $5)',
      [id, user.id, date, sealed.ciphertext, sealed.keyVersion],
    ),
  );
}
