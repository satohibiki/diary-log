# Research: 本人確認の誤入力で /login に移されないようにする

## §1 原因の確認

**調べたこと**: 誤入力の応答と、Web での 401 の扱い。

- サーバー(`apps/server/src/platform/errors.ts`)は、2種類の 401 を返す。
  - `unauthorized`(「ログインが必要です」): `requireAuth`(`auth/middleware.ts`)でセッションがない・スコープが違うとき、`findUserById` で利用者の行がないとき(退会の直後など)、反応の書き込みで書き手の行がないとき。いずれも「セッションが無効」。
  - `authentication-failed`(「認証できませんでした」): パスワード・OTP・パスキーの照合の失敗、WebAuthn のチャレンジの不一致や期限切れ。対象の操作(FR-005)はすべて `requireAuth('full')` を通った後に照合するため、セッションが有効なときにだけ返る。
- Web(`apps/web/src/lib/api-client.ts`)は、401 なら `type` を見ずに `onUnauthorized()` を呼ぶ。`app.tsx` の `UnauthorizedRedirect` が公開ページ以外で `/login` に `replace` で移す。画面が外れるため、`useAction` が保持したエラーは表示されない。
- 既存の画面のテスト(`security-settings.test.tsx` の「keeps the dialog open...」)は、`UnauthorizedRedirect` なしで画面だけを描画するため、この不具合を見逃していた。

**結論**: サーバーは既に FR-001 の区別をしている。直すのは Web のクライアントの判定。

## §2 区別の方法

**Decision**: `api-client.ts` の `api()` と `apiBlob()` で、`status === 401 && problem.type !== 'authentication-failed'` のときだけ `onUnauthorized()` を呼ぶ。`ApiError` は従来どおり投げる。

**Rationale**:
- サーバーの契約を変えずに直せる最小の変更(憲章 VI)。
- 「`unauthorized` のときだけ移す」(許可リスト)ではなく「`authentication-failed` だけ移さない」(除外リスト)にする。problem+json でない 401(プロキシの応答など。`readProblem` は `type: 'server-error'` にする)や、将来の未知の 401 は、ログイン切れとして扱われる。FR-006(セッションの無効を優先)と憲章 I(安全側)に合う。
- 判定を API クライアントの1か所に置くので、すべての画面に同時に効く(spec Clarifications の「共通の処理」、憲章 VII)。

**Alternatives considered**:
- **誤入力のステータスを 401 から 400/403/422 に変える**: 意味としては 401 が正しく(RFC 9110)、ログイン画面・復旧画面・E2E が 401 に依存している。変更範囲が大きく FR-007 を壊すおそれがある。
- **呼び出しごとに「401 でも移さない」オプションを渡す**: 対象の呼び出しを列挙して漏れなく付ける必要があり、付け忘れで同じ不具合が残る(憲章 VII に反する)。ログイン切れのときまで画面にとどまってしまう(FR-006 に反する)。
- **`UnauthorizedRedirect` で `/me` を問い合わせてから移す**: 余分な通信が増え、遅延の間に画面が不定になる。`type` で判定できるので不要。

## §3 `type` の文字列の共有

**Decision**: `packages/shared/src/problem.ts` を新設して `export const AUTHENTICATION_FAILED_TYPE = 'authentication-failed';` を置き、`index.ts` で `export * from './problem.ts';` する(`api.ts` は `export type *` で型だけを再エクスポートしているため、値は別のファイルにする)。サーバーの `errors.authenticationFailed` と Web の `api-client.ts`・`credential-error.ts` で使う。

**Rationale**: サーバーとクライアントが同じ知識(誤入力を表す type)に依存するため、1か所で定義する(憲章 VII)。`unauthorized` など、ほかの type はこの変更で Web が参照しないので定数にしない(YAGNI)。

**Alternatives considered**: 文字列をそれぞれに書く(片方だけ変えると不具合が再発する)。problem の type をすべて列挙する(必要以上)。

## §4 画面の文言

**Decision**: `apps/web/src/lib/credential-error.ts` に `explainCredentialError(error: unknown, message: string): unknown` を作る。`error` が `ApiError` で `problem.type === AUTHENTICATION_FAILED_TYPE` なら `new UserFacingError(message)` を返し、それ以外はそのまま返す(`password-errors.ts` の `explainPasswordError` と同じ形)。文言は呼び出し側の操作ごとに決める。

| 操作 | API | 文言 |
|---|---|---|
| パスワードでの本人確認(メール変更・パスキーの追加/削除・退会) | `POST /auth/step-up/password` | パスワードが正しくありません(既存と同じ) |
| パスキーでの本人確認(パスワードを持たない利用者) | `POST /auth/step-up/verify` | パスキーで本人確認できませんでした。もう一度お試しください |
| メールアドレスの変更の OTP | `POST /me/email-change/verify` | ワンタイムパスワードが正しくないか、有効期限が切れています |
| パスワードの変更の現在のパスワード | `PUT /me/password` | 現在のパスワードが正しくありません |
| パスキーの追加の登録の確認 | `POST /me/passkeys/finish` | パスキーを追加できませんでした。もう一度お試しください |

**Rationale**:
- spec Clarifications の文言の趣旨に合わせる。サーバーの title「認証できませんでした」はどの入力が違ったか分からない。
- 既存の `StepUpDialog` は「401 なら」文言にしていた。ログイン切れ(`unauthorized`)を誤入力の文言にしないよう、`authentication-failed` だけに絞る(US5-2。ログイン切れなら `onUnauthorized` でログイン画面へ移る)。
- OTP の誤りと期限切れ、試行の上限による OTP の無効化は、サーバーがすべて同じ `authentication-failed` を返すので、同じ文言になる(FR-009、Edge Cases)。

**Alternatives considered**: サーバーの title を操作ごとに変える(サーバーの変更が増え、ログイン画面の文言の方針と分かれる)。`ErrorMessage` で type を見て一律に変換する(操作ごとの「どの入力が違ったか」を表せない)。

## §5 入力と途中の状態を残す

**調べたこと**: 各画面の失敗時の状態の扱い。

- `useAction` は失敗時にエラーを保持するだけで、入力の状態に触れない。
- `PasswordStepUp`: 失敗時は `onDone` を呼ばないので、ダイアログは開いたまま、パスワードの入力は残る。元の画面の入力(新しいメールアドレス、パスキーの名前)も残る。
- `EmailChange`: OTP の失敗で `sent` は `true` のまま、`code` も残る(FR-004)。
- `PasswordSettings`: 失敗時は3つの入力を消さない(成功時だけ消す)。
- `SecuritySettings` のパスキーの追加: 成功時だけ `setName('')`。
- `ProfilePage` の退会: `useStepUp` のダイアログを使う。失敗時は `DELETE /me` を呼ばない(FR-010)。

**結論**: 画面が移らなくなれば、入力と途中の状態は既存の作りで残る。コードの変更は不要で、テストで固定する(SC-003)。

## §6 試行回数の上限(429)

**調べたこと**: 429 は 401 ではないので `onUnauthorized` は呼ばれず、`ErrorMessage` がサーバーの title「試行回数が上限に達しました。しばらく待ってから再度お試しください」を表示する。

**Decision**: 変更しない。各操作で 429 のときに同じ画面にとどまり、この文言が出ることをテストで固定する(FR-008)。

## §7 テストの方針(憲章 V)

- **不具合の再現(先に失敗させる)**:
  - `api-client.test.ts`: `authentication-failed` の 401 で `onUnauthorized` が呼ばれないこと(現在は呼ばれて失敗する)。`unauthorized`・problem+json でない 401 では呼ばれること(現在も通る。回帰防止)。
  - 画面のテスト: `setUnauthorizedHandler` に spy を登録したうえで各操作を誤入力し、spy が呼ばれないこと、操作ごとの文言、入力が残ること。現在は spy が呼ばれ、文言も違うので失敗する。
  - `app-shell.test.tsx`: `appRoutes` を `/settings/security` で描画し、本人確認の誤入力の後もログイン画面に移らないこと(アプリ全体の結線の確認。現在は `/login` に移って失敗する)。
  - E2E(`e2e/auth.spec.ts`): 実際のサーバーで、本人確認のパスワード、パスワードの変更の現在のパスワード、メール変更の OTP を誤入力し、URL が変わらずエラーが出て、正しい入力で完了できること(SC-001、SC-002)。
- **契約の固定(現在も通る)**: サーバーの統合テストで、各エンドポイントの誤入力が `authentication-failed`、セッションが無効なら(正しい入力でも)`unauthorized` を返すこと(FR-001、FR-006)。
- **既存のテストの変更**: `security-settings.test.tsx` の「keeps the dialog open...」は期待値を変えない。

## §8 依存

追加なし。脆弱性の状況の確認は不要(既存の依存のまま)。
