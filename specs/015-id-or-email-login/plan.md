# Implementation Plan: ID またはメールアドレスとパスワードでのログイン

**Branch**: `015-id-or-email-login` | **Date**: 2026-12-07 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/015-id-or-email-login/spec.md`

## Summary

パスワードでのログインの識別子の入力欄で、ID に加えて登録済みのメールアドレスを受け付ける。入力に `@` を含むかでどちらかを決め、前後の空白を除いて小文字で照合する。

- **暗号化したままの照合**: `users.email_lookup` に、正規化したメールアドレスの HMAC-SHA256(鍵は DB の外の `HMAC_SECRET`)を保存し、索引で探す。`email_enc` は変えない。既存の行はサーバーの起動時に補完する。
- **重複**: 同じ `email_lookup` の行がちょうど1つのときだけ照合の相手にする。2つ以上ならパスワードと比べずに失敗にする。
- **区別できない失敗**: どの失敗でも scrypt をちょうど1回行い、同じ 401 を返す(004 の方式をメールアドレスに広げる)。
- **試行の制限**: パスワードでのログインは IP ごと 5回/分にし、識別子の使い分けで上限が増えないようにする。
- **画面**: 入力欄の名前を「ID またはメールアドレス」にし、重複時に ID を使う案内を常に表示する。

詳しくは [research.md](./research.md)、[ADR-0016](../../docs/adr/0016-email-login-lookup.md)、API は [contracts/auth-api.md](./contracts/auth-api.md) を参照。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26

**Primary Dependencies**: 既存の Hono、drizzle-orm、pg、zod、React 19、react-router。**追加なし**(HMAC は `node:crypto` と既存の `Secrets`)。

**Storage**: PostgreSQL。`users` に `email_lookup`(bytea、NULL 可)と一意でない索引を追加するマイグレーション `0004_email_login`([data-model.md](./data-model.md))。

**Testing**: Vitest(サーバーの単体と実 DB の統合、画面は jsdom)、Playwright(E2E、Mailpit で OTP を受け取る)。

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。本番は自宅のホスティング(ADR-0009)。

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: ログインの照合は索引を使う問い合わせ1回と scrypt 1回(約100ms)。SC-001 の30秒以内に十分収まる。起動時の補完は利用者の数に比例し、今の規模(2人)では無視できる。

**Constraints**:
- メールアドレスを平文や復元できる形で保存しない(FR-010、SC-005)。
- どの失敗でも応答の内容と scrypt の回数を同じにする(FR-005、FR-011、SC-003、SC-005a)。
- 入力された識別子とパスワードをログ、エラーに出さない(FR-009)。
- ID とパスキーでのログイン、復旧の手順を変えない(SC-002)。

**Scale/Scope**:
- サーバー: 変更する API 1本(`POST /auth/login/password`)。内部の変更 2か所(アカウントの作成、メールアドレスの変更の完了)。起動時の補完1つ。マイグレーション1本。
- 画面: ログイン画面1つ。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 識別子は `parseLoginIdentifier` で正規化と検証をしてから使う。列挙の防止(scrypt 1回、同じ 401)、識別子の使い分けで増えない回数制限、照合の結果を回数制限のキーに使わない設計にした。扱うデータ・脅威・対策は下の節 |
| II. サーバー保存とデータの最小化 | PASS | 新しい個人情報を持たない。`email_lookup` は DB の外の鍵による一方向の値で、保存したデータからメールアドレスを復元できない。暗号化の対象外とする判断を ADR-0016 に記録した。退会で行ごと消える |
| III. プライバシー保護 | PASS | メールアドレスの用途は認証(ログインの識別子)で、憲章の範囲内。照合に外部のサービスを使わない。補完のログは件数だけ。識別子とパスワードをログに出さないことをテストする |
| IV. データの保全と可搬性 | PASS | 列の追加だけのマイグレーションで、既存の `email_enc` を変えない。既存のアカウントで ID とメールアドレスの両方でログインできることを、マイグレーションのテストで確かめる。エクスポートの形式は変えない |
| V. TDD | PASS | 単体、統合、画面、E2E のテストを実装より先に書く。既存のテストの変更(要求の項目名、回数制限の単位)は仕様の変更(FR-001、FR-006)によるもので、理由をテストに記録する(research §10) |
| VI. KISS・YAGNI | PASS | 依存を追加しない。照合は索引付きの1列だけ。互換のための旧項目名の受け付け、補完の専用スクリプト、2段階のマイグレーションは入れない |
| VII. DRY | PASS | 識別子の判別と正規化は `auth/login-identifier.ts`、HMAC の計算と照合と補完は `profile/email-lookup.ts` の1か所。ID とメールアドレスの形式は shared の `handleSchema`、`emailSchema` を使う |
| VIII. 明示的なエラー処理 | PASS | 認証の失敗を同じ 401 にするのは仕様(FR-005)である。補完に失敗したら起動を止める。`email_lookup` が NULL の行はメールアドレスで一致しない(仕様に反するフォールバックではなく、ID でのログインは常にできる) |
| Web プラットフォーム要件 | PASS | 入力欄にラベル、`autocomplete`、`aria-describedby` の案内を付け、キーボードで操作できる |
| 開発ワークフロー(ADR) | PASS | セキュリティに関わる判断(照合、失敗の応答、回数制限の単位)と保存形式の変更を ADR-0016 に記録した。ADR-0003 は書き換えず、Status に一部置き換えを記した |

**Phase 1 の後の再確認**: data-model、contracts、quickstart を作った後も、上の判定は変わらない。違反はなく、Complexity Tracking は不要。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 保存 | 扱い |
|---|---|---|
| 入力された識別子(ID またはメールアドレス) | しない | 照合にだけ使う。ログ、エラー、回数制限の平文のキーに残さない(回数制限は IP だけをキーにする) |
| 入力されたパスワード | しない | 004 のとおり(scrypt で比較) |
| 登録済みのメールアドレス | `users.email_enc`(AES-256-GCM、変更なし) | 表示とメールの送信に使う |
| `users.email_lookup` | 新規(HMAC-SHA256、32バイト) | 照合にだけ使う。返さない、エクスポートしない、ログに出さない |
| IP アドレス | `rate_limits` に HMAC で(既存) | 回数制限だけ |

### 脅威と対策

| 脅威 | 対策 |
|---|---|
| ログインの応答からのメールアドレスの登録の有無の列挙 | どの失敗でも同じ 401、同じ本文、scrypt 1回(research §4)。重複は失敗と同じ応答にし、案内は画面に常に表示する(FR-011、FR-012) |
| 回数制限の 429 の出方からの ID とメールアドレスの結び付きの推測 | 回数制限のキーに照合の結果(アカウント)を使わない。IP だけをキーにする(research §5) |
| ID とメールアドレス、表記の使い分けによる回数制限の回避 | パスワードでのログインは IP ごと 5回/分で、識別子をキーに含めない。1つの IP から1つのアカウントへの上限は 004 と同じ |
| 多数の IP からの総当たり、リスト型攻撃 | 004 と同じ: よく使われるパスワードの拒否、初めての端末での OTP(識別子の種類によらない)、新しい端末の通知。アカウント単位の締め出しはしない(本人の締め出しを防ぐ) |
| DB、ダンプ、バックアップの漏えいによるメールアドレスの露出 | `email_lookup` は DB の外の鍵による HMAC で、DB だけでは辞書による照合もできない。`email_enc` は従来どおり暗号化。DB からは同じアドレスを使うアカウント同士が分かるだけ(ADR-0016 の影響) |
| `HMAC_SECRET` と DB の同時の漏えい | 推測したアドレスの照合ができるが、同じ設定のファイルの暗号鍵で復号できる状況と同等で、増えるリスクは小さい。設定のファイルの保護は ADR-0009 のとおり |
| 確認前のメールアドレスでの他人のアカウントの特定 | `email_lookup` は `users`(確認済みのアドレス)にだけ持たせる。登録の途中、変更の途中のアドレスは照合しない(FR-004) |
| 入力の表記を利用した OTP の送り先のすり替え | OTP と通知は、入力された文字列ではなく、復号した登録済みのアドレスへ送る(research §6) |
| 不正な入力(巨大な文字列、制御文字) | 1024文字を超える要求は 400。正規化の後に shared の `emailSchema`、`handleSchema` で検証し、合わなければ照合しない |
| 識別子、パスワードのログへの出力 | 既存の許可リストのログのみ。補完は件数だけを出す。`log-safety.test.ts` に、メールアドレスでのログインの要求でアドレス、ID、パスワードが出ないことを加える |
| `HMAC_SECRET` の変更による照合の不一致 | 安全側(メールアドレスでのログインだけが失敗し、ID ではできる)。手順を ADR-0016 に記録 |

## Project Structure

### Documentation (this feature)

```text
specs/015-id-or-email-login/
├── plan.md              # この文書
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── auth-api.md      # Phase 1
├── checklists/
│   └── requirements.md  # specify で作成済み
└── tasks.md             # Phase 2(/speckit-tasks で作成)
docs/adr/
└── 0016-email-login-lookup.md   # 新規
```

### Source Code (repository root)

```text
apps/server/
├── drizzle/
│   ├── 0004_email_login.sql              # 新規(drizzle-kit generate)
│   └── meta/                             # 0004 のスナップショットと journal
├── src/
│   ├── auth/
│   │   ├── login-identifier.ts           # 新規: parseLoginIdentifier(判別と正規化)
│   │   ├── routes.ts                     # 変更: login/password の照合と回数制限、registration/finish で email_lookup
│   │   └── account-security.ts           # 変更: email-change/verify で email_lookup
│   ├── profile/
│   │   └── email-lookup.ts               # 新規: emailLookupOf、findUsersByEmailLookup、backfillEmailLookup
│   ├── platform/db/schema.ts             # 変更: users.email_lookup と索引
│   └── server.ts                         # 変更: 起動時に backfillEmailLookup
└── tests/
    ├── unit/login-identifier.test.ts     # 新規
    ├── unit/email-lookup.test.ts         # 新規
    ├── integration/email-login.test.ts   # 新規: メールアドレスでのログイン、重複、失敗の同一性、回数制限
    ├── integration/email-lookup-migration.test.ts # 新規: 0004 と補完
    ├── integration/login.test.ts         # 変更: 項目名、回数制限の単位
    ├── integration/email-change.test.ts  # 変更: 変更後の照合
    ├── integration/registration.test.ts  # 変更: 作成時の email_lookup
    ├── integration/schema.test.ts        # 変更: 列と索引
    ├── integration/log-safety.test.ts    # 変更: メールアドレスでのログイン
    └── helpers/users.ts                  # 変更: createUser が email_lookup も書く
apps/web/
├── src/features/auth/LoginPage.tsx       # 変更: 表示名、案内、項目名、失敗のメッセージ
└── tests/auth.test.tsx                   # 変更
e2e/
└── auth.spec.ts                          # 変更: メールアドレスでのログイン
```

**Structure Decision**: 既存の npm workspaces の構成のまま。照合の値の計算と補完は、メールアドレスの復号(`decryptEmail`)と同じ領域の `apps/server/src/profile/` に置き、ログインの識別子の判別は認証の `apps/server/src/auth/` に置く。`packages/shared` は変えない(判別はサーバーだけが行う)。

## Complexity Tracking

憲章の違反はないため、記載なし。
