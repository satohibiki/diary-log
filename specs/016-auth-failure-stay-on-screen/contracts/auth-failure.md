# Contract: 認証の失敗とログイン切れの区別

サーバーの API は**変更しない**。この文書は、既存の応答のうち Web が依存する部分と、Web 側の振る舞いを契約として固定する。

## 1. サーバーの応答(既存、テストで固定する)

problem+json(RFC 9457)。`type` の値で区別する。

| `type` | status | title | 返す条件 |
|---|---|---|---|
| `unauthorized` | 401 | ログインが必要です | セッションがない・無効・スコープ違い、またはセッションの利用者の行がない |
| `authentication-failed` | 401 | 認証できませんでした | セッションの検査を通った後、入力・提示された認証情報(パスワード、OTP、パスキー、WebAuthn のチャレンジ)を確認できない |
| `too-many-requests` | 429 | 試行回数が上限に達しました。しばらく待ってから再度お試しください | 試行回数の上限(004) |

**不変条件**:
- 対象のエンドポイントは、認証情報を照合する**前に** `requireAuth('full')` でセッションを検査する。セッションが無効なら、入力の正誤にかかわらず `unauthorized` を返す(FR-006)。
- ログイン中のエンドポイントでは、`authentication-failed` を「セッションが無効」の意味で使ってはならない。

対象のエンドポイント(FR-005):

| 操作 | エンドポイント | 誤入力の応答 |
|---|---|---|
| パスワードでの本人確認 | `POST /api/v1/auth/step-up/password` | 401 `authentication-failed` |
| パスキーでの本人確認 | `POST /api/v1/auth/step-up/verify` | 401 `authentication-failed` |
| メールアドレスの変更の OTP | `POST /api/v1/me/email-change/verify` | 401 `authentication-failed`(誤り・期限切れ・試行の上限で無効を区別しない) |
| パスワードの変更 | `PUT /api/v1/me/password` | 401 `authentication-failed`(現在のパスワードの誤り) |
| パスキーの追加の確認 | `POST /api/v1/me/passkeys/finish` | 401 `authentication-failed`(チャレンジの不一致・期限切れ、登録の検証の失敗) |

## 2. 共有の定数

`@diary/shared` が `AUTHENTICATION_FAILED_TYPE = 'authentication-failed'` を公開する。サーバーの `errors.authenticationFailed()` と Web はこれを使う。

## 3. Web の API クライアント(`apps/web/src/lib/api-client.ts`)

`api()` と `apiBlob()` は、応答が成功でないとき:

| 条件 | `onUnauthorized()` | 投げる例外 |
|---|---|---|
| status 401 かつ `problem.type === AUTHENTICATION_FAILED_TYPE` | 呼ばない | `ApiError(401, problem)` |
| status 401 でその他(`unauthorized`、problem+json でない本文を含む) | 呼ぶ(従来どおり) | `ApiError(401, problem)` |
| その他の status | 呼ばない(従来どおり) | `ApiError(status, problem)` |

`onUnauthorized()` の中身(`app.tsx` の `UnauthorizedRedirect`: 公開ページ以外なら `/login` へ `replace`)は変えない。

## 4. 画面の文言(`explainCredentialError`)

`apps/web/src/lib/credential-error.ts`:

```text
explainCredentialError(error: unknown, message: string): unknown
  error が ApiError かつ problem.type === AUTHENTICATION_FAILED_TYPE → new UserFacingError(message)
  それ以外 → error をそのまま返す
```

| 画面・操作 | message |
|---|---|
| 本人確認のダイアログ(パスワード) | パスワードが正しくありません |
| パスキーでの本人確認(`lib/passkey.ts` の `stepUp`) | パスキーで本人確認できませんでした。もう一度お試しください |
| メールアドレスの変更の OTP | ワンタイムパスワードが正しくないか、有効期限が切れています |
| パスワードの変更 | 現在のパスワードが正しくありません |
| パスキーの追加の確認 | パスキーを追加できませんでした。もう一度お試しください |

- 文言に入力値、メールアドレス、内部の理由を含めない(FR-009)。
- 429 やその他のエラーは変換せず、`ErrorMessage` がサーバーの title などを表示する(従来どおり)。
- ログイン画面(`LoginPage.tsx`)の既存の変換(401 → 「ID・メールアドレス、またはパスワードが正しくありません」)は変えない(FR-007)。

## 5. 画面の振る舞い

| 状況 | 期待 |
|---|---|
| 誤入力(1〜§1 の表の各操作) | URL は変わらない。同じ画面(ダイアログを含む)に `role="alert"` で §4 の文言。入力と途中の状態が残る |
| 誤入力の後に正しい入力 | エラーが消え、操作が完了する |
| 本人確認のダイアログで取り消し | ダイアログが閉じ、元の画面に戻る(ログイン中のまま) |
| 429 | URL は変わらない。サーバーの title を表示 |
| セッションが無効(`unauthorized`) | ログイン画面へ移る |
