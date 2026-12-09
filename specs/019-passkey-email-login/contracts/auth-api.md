# Contract: パスキーでのログインの変更

**Feature**: [../spec.md](../spec.md) | **Date**: 2026-12-08

基底のパスは `/api/v1`。要求と応答は JSON。エラーは既存の problem 形式(`{ type, title, status, errors? }`)。状態を変える要求は、既存のとおり Origin の確認を受ける。004 と 015 の contracts からの差分だけを書く。

## POST `/auth/login/verify`(変更)

### 要求

```json
{ "identifier": "taro_01 または Taro@Example.com", "challengeId": "uuid", "credential": { "…": "navigator.credentials.get() の応答" } }
```

| 項目 | 型 | 説明 |
|---|---|---|
| `identifier` | string(1024文字まで) | **`handle` から名前を変更**。ID またはメールアドレス。規則は `login/password` と同じ(015 research §1)。形式の誤りは 422 ではなく 401 |
| `challengeId` | uuid | 変更なし |
| `credential` | object | 変更なし |

- 本文が JSON として読めない → 400 `invalid-json`(既存の `parseJson`)。
- `identifier` が文字列でない・1024文字を超える、`challengeId`・`credential` の形が誤り → 422 `validation`(既存の `parseJson` の検証。015 の `login/password` と同じ)。識別子の登録の有無と関係しない不正な要求で、画面からは起こらない。
- spec FR-005 の「入力の形式の誤りに 422 を返さない」は、1024文字以内の識別子が ID・メールアドレスの形式に合わない場合(401 にする)のことで、上の上限を超える要求や本文の形の誤りには当てはまらない。

### 処理の順序(research §3)

1. 回数制限 → 2. 本文の検証 → 3. チャレンジの消費 → 4. 識別子の解決(最大1人) → 5. パスキーの検索 → 6. 署名の検証(識別子の結果に関係なく) → 7. 持ち主と相手の一致 → 8. 利用の記録とセッションの作成

### 応答

| 場合 | 応答 |
|---|---|
| 相手がちょうど1人で、パスキーの署名が正しく、持ち主が相手と同じ | 204、`__Host-session`(full)。OTP なし、メールなし(004 と同じ)。パスキーの署名カウンターと最終利用日時を更新 |
| 次のいずれか: ID が未登録 / メールアドレスが未登録 / 確認前の変更先のアドレス / 退会したアカウントのアドレス / メールアドレスを2つ以上のアカウントが使っている / 識別子の形式の誤り / パスキーが未登録 / 署名の誤り / パスキーの持ち主が相手と違う / チャレンジが無効 | **401 `authentication-failed`**。状態、本文、ヘッダーはすべて同じ。パスキーが登録済みなら署名の検証をちょうど1回行い、DB に書かない |
| 回数制限を超えた | 429(既存の `too-many-requests`) |

### 回数制限(照合の前に消費する)

| バケット | キー | 上限 |
|---|---|---|
| `login-verify-ip` | IP | 10回/分(既存。パスワードのログインと共用) |
| `login-passkey-ip` | IP | **5回/分(新規)**。004 の `login-ip-handle` を置き換える |

識別子(ID、メールアドレス、その表記)も照合の結果のアカウントもキーに含めない(research §5)。

## POST `/auth/login/password`(内部の変更のみ)

要求と応答は 015 のまま。識別子の解決を `resolveLoginUser` に移すだけ。

## 変更しないもの

| エンドポイント | 備考 |
|---|---|
| POST `/auth/login/options` | 識別子を受け取らない。`allowCredentials` は空(FR-007) |
| POST `/auth/step-up/*`、`/auth/recovery/*` | `verifyAuthentication` の振る舞いは同じ。復旧は ID のまま(spec のスコープ外) |
| POST `/auth/login/device/*` | 変更なし |

## 画面(`/login`)

| 要素 | 内容 |
|---|---|
| 識別子の入力欄、案内 | 015 のまま(「ID またはメールアドレス」、案内を常に表示) |
| 「パスキーでログイン」で識別子が空 | `login/options` を呼ばず、端末での認証も始めない。`role="alert"`「ID またはメールアドレスを入力してください」 |
| パスキーのログインの送信の本文 | `{ identifier, challengeId, credential }` |
| パスキーのログインの失敗(401) | 「ID・メールアドレス、またはパスキーが正しくありません」。ログイン画面にとどまり、入力欄の値を残す |
| 端末の操作のキャンセル・時間切れ | 変更なし(「パスキーの操作がキャンセルされたか、時間切れになりました。もう一度お試しください」) |
| 429 など、そのほかのエラー | 変更なし(problem の `title`) |
