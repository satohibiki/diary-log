// 本番と開発のエントリーポイント
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import nodemailer from 'nodemailer';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { createApp } from './app.ts';
import { startCleanup } from './platform/cleanup.ts';
import { loadConfig } from './platform/config.ts';
import { createCipherBox } from './platform/crypto.ts';
import { createDb } from './platform/db/client.ts';
import { createLogger } from './platform/logger.ts';
import { createMailer } from './platform/mail.ts';
import { createRateLimiter } from './platform/rate-limit.ts';
import { createSecrets } from './platform/secrets.ts';
import { backfillEmailLookup } from './profile/email-lookup.ts';
import { createWhisperTranscriber } from './voice/transcriber.ts';

const config = loadConfig(process.env);
const logger = createLogger();
const pool = new pg.Pool({ connectionString: config.databaseUrl });
const db = createDb(pool);
const cipher = createCipherBox(config.encryptionKeys, config.activeKeyVersion);
const secrets = createSecrets(config.hmacSecret);
const now = () => new Date();
// リバースプロキシの背後で動かす場合のみ、X-Forwarded-For の先頭を利用者の IP とみなす
const trustProxy = process.env.TRUST_PROXY === 'true';

const app = createApp({
  config,
  db,
  cipher,
  secrets,
  mailer: createMailer(nodemailer.createTransport(config.smtpUrl), config.mailFrom),
  logger,
  rateLimiter: createRateLimiter({ db, secrets, now }),
  now,
  clientIp: (c) => {
    const forwarded = trustProxy ? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() : undefined;
    return forwarded ?? getConnInfo(c).remote.address ?? 'unknown';
  },
  staticRoot: fileURLToPath(new URL('../../web/dist', import.meta.url)),
  // 音声入力(051): 環境変数の設定がなければ null(音声入力を使えない)
  transcriber: config.whisper
    ? createWhisperTranscriber({
        ...config.whisper,
        threads: Math.min(availableParallelism(), 8),
        timeoutMs: 60_000,
        maxOutputBytes: 64 * 1024,
      })
    : null,
});

// 015: 受け付けを始める前に、照合の値がないアカウントを補完する。失敗したら起動しない。
// 例外の本文には問い合わせの値が含まれうるため、そのまま出力せず、名前とコードだけを記録して終了する
try {
  logger.info('email-lookup-backfilled', { count: await backfillEmailLookup({ db, cipher, secrets }) });
} catch (error) {
  logger.errorFrom('email-lookup-backfill-failed', error);
  process.exit(1);
}

startCleanup({ db, logger, now });
serve({ fetch: app.fetch, port: config.port }, (info) => {
  logger.info('listening', { count: info.port });
});
