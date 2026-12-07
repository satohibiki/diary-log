# Contract: パスワードでのログインの変更

**Feature**: [../spec.md](../spec.md) | **Date**: 2026-12-07

基底のパスは `/api/v1`。要求と応答は JSON。エラーは既存の problem 形式(`{ type, title, status, errors? }`)。状態を変える要求は、既存のとおり Origin の確認を受ける。004 の [contracts/auth-api.md](../../004-id-password-login/contracts/auth-api.md) からの差分だけを書く。

## POST `/auth/login/password`(変更)

### 要求

```json
{ "identifier": "taro_01 または Taro@Example.com", "password": "…" }
```

| 項目 | 型 | 説明 |
|---|---|---|
| `identifier` | string(1024文字まで) | **`handle` から名前を変更**。ID またはメールアドレス。サーバーが前後の空白を除き、小文字にしてから、`@` の有無で判別する(research §1) |
| `password` | string(1024文字まで) | 変更なし |

- `identifier` または `password` が文字列でない、または1024文字を超える → 400(既存の `parseJson` の検証。登録の有無と関係しない不正な要求)。

### 応答

| 場合 | 応答 |
|---|---|
| 照合の相手がちょうど1人で、パスワードが一致し、確認済みの端末 | 204、`__Host-session`(full)、`__Host-device` の期限を延長(004 と同じ) |
| 同上で、未確認の端末 | 202 `{ "next": "verify-device" }`、`__Host-session`(device_check)。OTP は**登録済みの**アドレス(`email_enc` を復号したもの)へ送る(004 と同じ) |
| 次のいずれか: ID が未登録 / メールアドレスが未登録 / 確認前の変更先のアドレス / 退会したアカウントのアドレス / メールアドレスを2つ以上のアカウントが使っている / パスワードが誤り / パスワードを持たない / 識別子またはパスワードの形式の誤り | **401 `authentication-failed`**。状態、本文、ヘッダーはすべて同じ。どの場合も scrypt をちょうど1回行う(research §4) |
| 回数制限を超えた | 429(既存の `too-many-requests`) |
| OTP のメールの送信の失敗(未確認の端末) | 502 `mail-failed`(004 と同じ) |

### 回数制限(照合の前に消費する)

| バケット | キー | 上限 |
|---|---|---|
| `login-verify-ip` | IP | 10回/分(既存。パスキーのログインと共用) |
| `login-password-ip` | IP | **5回/分(新規)**。004 の `login-ip-handle` を置き換える |

識別子(ID、メールアドレス、その表記)をキーに含めないため、使い分けても1つの IP からの試行は 5回/分を超えない。照合の結果(アカウント)もキーに使わない(research §5)。

## 変更しないもの

| エンドポイント | 備考 |
|---|---|
| POST `/auth/login/options`、`/auth/login/verify` | パスキーのログイン。`{ handle, … }` のまま(spec の User Story 2 の受け入れ例4) |
| POST `/auth/login/device/verify`、`/auth/login/device/resend` | 変更なし |
| POST `/auth/recovery/*` | 復旧は ID のまま(004 FR-009、spec のスコープ外) |
| POST `/auth/registration/finish` | 要求と応答は変更なし。内部で `users.email_lookup` を書く |
| POST `/me/email-change/verify` | 要求と応答は変更なし。内部で `users.email_lookup` を新しいアドレスの値に書き換える |
| GET `/me` | 変更なし(`email_lookup` は返さない) |

## 画面(`/login`)

| 要素 | 内容 |
|---|---|
| 識別子の入力欄 | `<label>`「ID またはメールアドレス」(読み上げの名前も同じ)。`type="text"`、`autocomplete="username webauthn"`、`autocapitalize="none"`、`spellcheck="false"`、`required`。`aria-describedby` で下の案内に関連付ける |
| 案内(常に表示) | 「複数のアカウントで同じメールアドレスを使っている場合は、ID でログインしてください。」(FR-012。入力や失敗の有無で表示を変えない) |
| 失敗のメッセージ(401) | 「ID・メールアドレス、またはパスワードが正しくありません」 |
| 空の入力 | ブラウザの `required` の検証で送信しない(User Story 3 の受け入れ例3) |
| 「パスキーでログイン」、復旧への導線、アカウントの作成への導線 | 変更なし |
