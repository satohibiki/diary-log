# Data Model: ID またはメールアドレスとパスワードでのログイン

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-07

新しい個人情報は持たない。`users` に、照合のための一方向の値を1列追加するだけである(research §2、ADR-0016)。

## users(変更)

| 列 | 型 | 制約 | 説明 |
|---|---|---|---|
| email_lookup | bytea | NULL 可 | `HMAC-SHA256(HMAC_SECRET, "user.email-lookup" ‖ 0x00 ‖ normalize(登録済みのメールアドレス))`(32バイト)。メールアドレスでのログインの照合だけに使う |

- `normalize(x)` = 前後の空白を取り除き、英字を小文字にしたもの(research §1)。
- 索引: `users_email_lookup_idx`(btree、**一意でない**)。同じメールアドレスを複数のアカウントで使えるため(001 Assumptions)。
- `email_enc` は変えない(入力されたままの表記を AES-256-GCM で暗号化。表示とメールの送信に使う)。
- `email_lookup` は暗号化しない。HMAC の鍵は DB の外にあり、保存したデータからメールアドレスを復元できないため(FR-010)。ADR-0016 に記録する。
- エクスポート、`GET /me`、ログ、エラーのどこにも出さない。
- NULL の意味: 起動時の補完の前の行(research §7)。メールアドレスでは一致しない(ID ではログインできる)。

### 不変条件

- `email_lookup IS NOT NULL` のとき、`email_lookup = HMAC(normalize(decrypt(email_enc)))` である。
- `email_enc` を新しいアドレスに書き換えるときは、同じ文で `email_lookup` も書き換える(アカウントの作成、メールアドレスの変更の完了)。同じアドレスのまま暗号文だけを作り直すとき(アバターの変更、鍵の入れ替え)は変えない。
- 確認前のアドレス(`pending_registrations.email_enc`、`email_otps.new_email_enc`)には `email_lookup` を持たせない(FR-004)。
- 退会では行ごと消える(既存の `DELETE FROM users`)。

### 書き込む場所

| 契機 | 処理 | 場所 |
|---|---|---|
| アカウントの作成 | INSERT に `email_lookup` を含める | `apps/server/src/auth/routes.ts`(`registration/finish`) |
| メールアドレスの変更の完了 | UPDATE に `email_lookup` を含める | `apps/server/src/auth/account-security.ts`(`me/email-change/verify`) |
| サーバーの起動 | `email_lookup IS NULL` の行だけ計算して書く | `apps/server/src/profile/email-lookup.ts`(`backfillEmailLookup`)、`apps/server/src/server.ts` |

## ログインの識別子(保存しない)

`parseLoginIdentifier(raw: string)` の結果(research §1)。

| 種類 | 条件(正規化の後) | 照合 |
|---|---|---|
| `handle` | `@` を含まず、`handleSchema` に合う | `users.handle = value` |
| `email` | `@` を含み、`emailSchema` に合う | `users.email_lookup = HMAC(value)`、`LIMIT 2`。ちょうど1行のときだけ相手にする(FR-011) |
| `invalid` | 上のどちらでもない(空、長すぎる、形式の誤り) | 照合しない(相手なし) |

### ログインの照合の結果(すべて同じ 401 に集約する)

```text
識別子 ──parse──▶ handle ──▶ 0 or 1 行
                 email  ──▶ 0 / 1 / 2 行 ──(1 行のときだけ)──▶ 相手
                 invalid ─▶ 相手なし
相手あり かつ password_hash あり ─▶ scrypt(入力, password_hash)
それ以外                         ─▶ scrypt(入力, ダミー)
一致 ─▶ 004 の端末の確認へ   不一致 ─▶ 401 authentication-failed
```

## マイグレーション

- `apps/server/drizzle/0004_email_login.sql`(`npm run db:generate` で生成):
  - `ALTER TABLE "users" ADD COLUMN "email_lookup" bytea;`
  - `CREATE INDEX "users_email_lookup_idx" ON "users" USING btree ("email_lookup");`
- 既存の行は変えない(追加のみ)。値の補完はサーバーの起動時に行う(research §7)。
- 確認: 0003 まで適用した DB に既存のユーザーを作り、0004 の適用と補完の後に、同じユーザーが ID とメールアドレスでログインでき、`email_enc` が変わっていないこと(憲章 IV、開発ワークフロー「既存データを使った動作確認」)。

## 回数制限のバケット(`rate_limits`、変更)

| 名前 | キー | 上限 | 対象 |
|---|---|---|---|
| `login-verify-ip` | IP | 10回/分 | パスワードとパスキーのログイン(変更なし) |
| `login-password-ip`(新規) | IP | 5回/分 | パスワードでのログイン。004 の `login-ip-handle` をこのエンドポイントでは置き換える(research §5) |
| `login-ip-handle` | IP と ID | 5回/分 | パスキーのログインだけ(変更なし) |

キーは既存のとおり HMAC にして保存する(`platform/rate-limit.ts`)。
