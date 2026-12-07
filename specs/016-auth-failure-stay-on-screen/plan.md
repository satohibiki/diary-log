# Implementation Plan: 本人確認の誤入力で /login に移されないようにする

**Branch**: `016-auth-failure-stay-on-screen` | **Date**: 2026-12-07 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/016-auth-failure-stay-on-screen/spec.md`

## Summary

ログイン中の画面で認証情報を誤ると `/login` に移される不具合を直す。

- **原因**: サーバーは既に、誤入力を 401 `authentication-failed`、ログイン切れを 401 `unauthorized` と、problem の `type` で区別して返している。ところが Web の `api-client.ts` は 401 ならすべて `onUnauthorized()` を呼び、`app.tsx` が公開ページ以外では `/login` に移している。画面が移るため、画面側でエラーを表示する処理(`useAction`)が見えない。
- **区別の方法**: `api-client.ts` で、401 のうち `type` が `authentication-failed` のものだけ `onUnauthorized()` を呼ばない。それ以外の 401(`unauthorized`、problem+json でない 401 を含む)はこれまでどおりログイン画面へ移す(安全側。FR-006)。サーバーの API は変えない。`type` の文字列はサーバーと Web で共有する定数にする(憲章 VII)。
- **画面の文言**: `authentication-failed` を、操作ごとに「どの入力が正しくないか」だけを伝える文言に置き換える小さな関数を1つ作り、本人確認(パスワード・パスキー)、ワンタイムパスワード、現在のパスワード、パスキーの登録の確認で使う。
- **入力と途中の状態**: 各画面は既に失敗時に入力の状態を消さない作り(`useAction` がエラーだけを保持し、成功時だけ入力を消す)なので、画面が移らなくなれば入力と途中の状態は残る。これをテストで固定する。
- **429**: 既にログイン画面へ移されず、サーバーの title(しばらく待ってから再度お試しください)が表示される。テストで固定するだけで、変更しない。

詳しくは [research.md](./research.md)、[contracts/auth-failure.md](./contracts/auth-failure.md)、[ADR-0017](../../docs/adr/0017-auth-failure-vs-session-expiry.md) を参照。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26

**Primary Dependencies**: 既存の React 19、react-router、Hono、zod、@simplewebauthn/browser。**追加なし**。

**Storage**: 変更なし(マイグレーションなし)

**Testing**: Vitest(Web は jsdom と Testing Library、サーバーは実 DB の統合テスト)、Playwright(E2E、Mailpit で OTP を受け取る)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 該当なし(分岐を1つ増やすだけ)

**Constraints**:
- ログイン切れ(セッションが無効)の扱いを弱めない。判定できない 401 はログイン切れとして扱う(FR-006、SC-004)。
- サーバーの応答(ステータス、`type`、title)、試行回数の制限、OTP・再認証の有効時間を変えない(FR-011)。
- ログイン前の画面(ログイン、登録、復旧)の振る舞いを変えない(FR-007、SC-005)。
- エラーメッセージに入力値や内部の理由を含めない(FR-009、憲章 III)。

**Scale/Scope**:
- Web: `lib/api-client.ts`、新規 `lib/credential-error.ts`、`lib/passkey.ts`、`features/auth/StepUpDialog.tsx`、`features/auth/SecuritySettings.tsx`。`ProfilePage.tsx`(退会)は `useStepUp` を使うだけなので変更不要の見込み(テストで確認)。
- shared: problem の `type` の定数1つ。
- サーバー: `platform/errors.ts` で定数を使う(振る舞いの変更なし)。応答の `type` を固定する統合テストを追加。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | ログイン切れの判定を「既知の誤入力の type だけを除外する」形にし、判定できない 401 は従来どおりログイン画面へ移す(安全側)。試行回数の制限は変えない。扱うデータ・脅威・対策は下の節 |
| II. サーバー保存とデータの最小化 | PASS | 新しいデータを保存しない。誤入力した値は端末の入力欄(伏せ字)に残るだけで、保存も送信も増えない |
| III. プライバシー保護 | PASS | メッセージは「どの入力が違ったか」だけ。入力値、メールアドレスを表示・ログに出さない。外部への送信なし |
| IV. データの保全と可搬性 | PASS | 失敗時に入力を保つ(この変更の目的)。保存形式は変えない |
| V. TDD | PASS | 不具合を再現する失敗するテスト(誤入力で `onUnauthorized` が呼ばれる/`/login` に移る)を各操作について先に書く。既存のテストの期待値は緩めない |
| VI. KISS・YAGNI | PASS | API・ステータスを変えず、クライアントの分岐1つと文言の変換関数1つで直す。呼び出しごとのオプトアウトの仕組みや、エラーの種類の汎用の分類は作らない |
| VII. DRY | PASS | `authentication-failed` の文字列は shared の定数1か所。「誤入力を利用者向けの文言にする」規則は `credential-error.ts` の1か所(既存の `StepUpDialog` の同じ処理もこれに置き換える) |
| VIII. 明示的なエラー処理 | PASS | エラーを握りつぶさない。誤入力は文言に置き換えて画面に出し、それ以外のエラーはそのまま `ErrorMessage` に渡す |
| Web プラットフォーム要件 | PASS | エラーは既存の `role="alert"` で通知。キーボード操作、入力欄は変えない |
| 開発ワークフロー(ADR) | PASS | 認証の失敗とセッションの無効の区別というセキュリティに関わる判断を ADR-0017 に記録する |

**Phase 1 の後の再確認**: research、contracts、quickstart を作った後も判定は変わらない。違反はなく、Complexity Tracking は不要。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 保存 | 扱い |
|---|---|---|
| 入力したパスワード(本人確認・現在のパスワード) | しない | 送信は既存のとおり。失敗時は端末の入力欄(伏せ字)に残す。ログ・メッセージに出さない |
| 入力したワンタイムパスワード | しない | 同上 |
| 新しいメールアドレス(変更の途中) | 既存のとおり OTP の行に暗号化して保存 | 失敗時は入力欄と画面の状態(送信済み)に残す |
| パスキーの名前(追加の途中) | 成功時だけ保存(既存) | 失敗時は入力欄に残す |
| problem の `type` | しない | 画面の遷移の判定にだけ使う |

### 脅威と対策

| 脅威 | 対策 |
|---|---|
| ログイン切れなのに画面にとどまり、無効なセッションのまま操作を続けているように見える | `authentication-failed` 以外の 401 はすべてログイン画面へ移す(許可リストではなく、既知の1種類だけを除外する)。サーバーはセッションの検査(`requireAuth`)を処理の前に行うため、セッションが無効なら正しい入力でも `unauthorized` が返る(US5-2) |
| 誤入力を画面にとどめてやり直しやすくしたことによる総当たりの容易化 | 試行回数の制限(本人確認 5回/15分、パスワードの変更 5回/15分、OTP の試行の上限)はサーバー側で変えない。429 は同じ画面に表示するだけ |
| エラーメッセージからの情報の漏えい | 文言は操作ごとに固定し、入力値、OTP の誤りと期限切れの区別、内部の理由を含めない(FR-009) |
| 誤入力した値が画面外へ出る | 入力欄は既存の `PasswordInput`(伏せ字)のまま。値をストレージ、URL、ログに書かない |
| 共有端末での入力の残留 | 誤入力の値は画面を閉じる・移ると消える(React の状態だけ)。成功時は従来どおり消す |
| サーバーが将来ほかの理由で `authentication-failed` を返し、セッション切れを隠す | 契約([contracts/auth-failure.md](./contracts/auth-failure.md))で「`authentication-failed` はセッションが有効なときの認証情報の誤りにだけ使う」と定め、サーバーの統合テストで各エンドポイントの `type` を固定する |

## Project Structure

### Documentation (this feature)

```text
specs/016-auth-failure-stay-on-screen/
├── plan.md              # この文書
├── research.md          # Phase 0
├── data-model.md        # Phase 1(保存するデータの変更なし、失敗の種類の整理)
├── quickstart.md        # Phase 1
├── contracts/
│   └── auth-failure.md  # Phase 1: 401 の type と画面の振る舞い
├── checklists/
│   └── requirements.md  # specify で作成済み
└── tasks.md             # Phase 2(/speckit-tasks)
docs/adr/
└── 0017-auth-failure-vs-session-expiry.md   # 新規
```

### Source Code (repository root)

```text
packages/shared/src/
├── problem.ts                     # 新規: AUTHENTICATION_FAILED_TYPE
└── index.ts                       # 変更: problem.ts を再エクスポート

apps/server/
├── src/platform/errors.ts         # 変更: 定数を使う(振る舞いは同じ)
└── tests/integration/
    └── auth-failure-type.test.ts  # 新規: 誤入力は authentication-failed、セッション無効は unauthorized

apps/web/
├── src/
│   ├── lib/
│   │   ├── api-client.ts          # 変更: authentication-failed の 401 では onUnauthorized を呼ばない
│   │   ├── credential-error.ts    # 新規: explainCredentialError(error, message)
│   │   └── passkey.ts             # 変更: stepUp の確認失敗を文言にする
│   └── features/auth/
│       ├── StepUpDialog.tsx       # 変更: 401 全般ではなく authentication-failed だけを文言にする
│       └── SecuritySettings.tsx   # 変更: OTP・現在のパスワード・パスキーの登録の文言
└── tests/
    ├── api-client.test.ts         # 追加: 401 の type ごとの onUnauthorized の呼び出し
    ├── credential-error.test.ts   # 新規
    ├── security-settings.test.tsx # 追加: 各操作で画面にとどまる、入力が残る、ログイン切れは移る
    ├── profile.test.tsx           # 追加: 退会の本人確認
    └── app-shell.test.tsx         # 追加: アプリのルーターで /settings/security にとどまる
e2e/
└── auth.spec.ts                   # 追加: 本人確認・パスワードの変更・OTP の誤入力で画面にとどまる
```

**Structure Decision**: 既存の npm workspaces の構成のまま。修正の中心は Web の API クライアントの1か所で、サーバーは定数の共有とテストの追加だけ。

## Complexity Tracking

違反なし。
