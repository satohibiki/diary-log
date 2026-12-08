# Data Model: パスキーでのログインでもメールアドレスを使えるようにする

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-08

## 変更なし

この機能は保存形式を変えない。マイグレーションはない(spec の Key Entities、Assumptions)。

| エンティティ | 使う項目 | 備考 |
|---|---|---|
| `users` | `id`、`handle`、`email_lookup` | 照合だけに使う。`email_lookup` は 015(ADR-0016)で導入済み。確認済みのアドレスだけが入り、退会で行ごと消える |
| `passkeys` | `user_id`、`credential_id`、`public_key`、`sign_count`、`transports`、`last_used_at` | `sign_count` と `last_used_at` は**ログインの成功時だけ**更新する(research §4)。失敗時は書かない |
| `webauthn_challenges` | 既存のまま | 1回限り・5分。`purpose = 'login'`、`subject_id = NULL` |
| `rate_limits` | 既存のまま | バケット `login-passkey-ip`(キーは IP の HMAC)が新しく使われる。`login-ip-handle` は使われなくなる(既存の行は期限で消える。消すための処理は不要) |

## ログインの識別子(保存しない)

| 項目 | 規則 |
|---|---|
| 受け取り | 文字列、1024文字まで(超えたら `parseJson` の検証で 422。登録の有無と関係しない不正な要求) |
| 正規化 | 前後の空白を除き、小文字にする(`normalizeEmail`。015 FR-003) |
| 判別 | `@` を含めばメールアドレス(`emailSchema`)、含まなければ ID(`handleSchema`)。合わなければ「形式の誤り」(015 FR-002) |
| 解決 | ID: `handle` が一致する行。メールアドレス: `email_lookup` が一致する行がちょうど1つのとき、その行。それ以外は「相手なし」(`resolveLoginUser`) |

## ログインの判定(状態の遷移はない)

成功の条件は「相手がちょうど1人いる」かつ「パスキーが登録済みで署名が正しい」かつ「パスキーの持ち主 = 相手」のすべて。どれかが欠ければ同じ 401。
