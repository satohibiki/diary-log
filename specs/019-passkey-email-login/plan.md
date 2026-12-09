# Implementation Plan: パスキーでのログインでもメールアドレスを使えるようにする

**Branch**: `019-passkey-email-login` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/019-passkey-email-login/spec.md`

## Summary

パスキーでのログイン(`POST /auth/login/verify`)の識別子で、ID に加えて登録済みのメールアドレスを受け付ける。識別子からアカウントを決める処理は、015 のパスワードでのログインと同じ関数を使う。

- **識別子の解決の共通化**: `routes.ts` の中にある `findLoginUser` を `auth/login-identifier.ts` の `resolveLoginUser(deps, raw)` に移し、パスワードとパスキーの両方から呼ぶ(FR-002、憲章 VII)。メールアドレスの照合は 015 の `users.email_lookup`(ADR-0016)をそのまま使う。スキーマの変更なし。
- **区別できない失敗**: 識別子の照合(最大1回の索引の問い合わせ)と、パスキーの署名の検証を、識別子の結果に関係なく**同じ順序で必ず行い**、最後にアカウントの一致を比べる。署名の検証の有無と回数は、送られたパスキー(攻撃者が自分で用意したもの)だけで決まり、識別子の登録の有無で変わらない(research §3)。どの失敗も同じ 401。422 は返さない(FR-005)。
- **パスキーの利用の記録は成功時だけ**: 署名の検証と、署名カウンター・最終利用日時の更新を分け、更新はログインの成功時だけ行う(research §4)。
- **試行の制限**: `login-ip-handle`(IP と入力されたままの ID の組 5回/分)を、IP だけをキーにする `login-passkey-ip`(5回/分)に置き換える。015 research §5 と同じ考え方(research §5)。
- **画面**: 識別子が空なら端末での認証を始めずに入力を求める。401 は「ID・メールアドレス、またはパスキーが正しくありません」にする。要求の項目名を `handle` から `identifier` に変える。

詳しくは [research.md](./research.md)、[ADR-0018](../../docs/adr/0018-passkey-email-login.md)、API は [contracts/auth-api.md](./contracts/auth-api.md) を参照。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26

**Primary Dependencies**: 既存の Hono、drizzle-orm、pg、zod、@simplewebauthn/server・browser、React 19、react-router。**追加なし**。

**Storage**: PostgreSQL。**変更なし**(015 の `users.email_lookup` と索引を使う。マイグレーションなし)。

**Testing**: Vitest(サーバーの単体と実 DB の統合。パスキーは既存の `SoftwareAuthenticator`、画面は jsdom)、Playwright(Chromium の仮想認証器)。

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。本番は自宅のホスティング(ADR-0009)。

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 照合は索引を使う問い合わせ1回と、署名の検証1回(ECDSA/EdDSA、1ms 未満)。SC-001 の「ID の場合と変わらない」を満たす。

**Constraints**:
- どの失敗でも応答の内容と、サーバーが行う処理(問い合わせ、署名の検証)を同じにする(FR-005、FR-007、SC-003)。
- 端末に渡す `allowCredentials` は空のまま(識別子で絞り込まない。FR-007)。
- 識別子とパスキーの情報をログ、エラーに出さない(FR-013)。
- ID でのパスキーのログイン、パスワードでのログイン、復旧、step-up を変えない(SC-002)。

**Scale/Scope**:
- サーバー: 変更する API 1本(`POST /auth/login/verify`)。共通化 1か所(`resolveLoginUser`)。`webauthn.ts` の検証と記録の分離。
- 画面: ログイン画面1つ。プライバシーポリシーの文1か所。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 識別子は `parseLoginIdentifier` で正規化と検証をしてから使う。列挙の防止(処理の順序と回数をそろえ、同じ 401)、識別子をキーに含めない回数制限、照合の結果を回数制限のキーに使わない。他人の識別子と自分のパスキーの組み合わせは必ず失敗(FR-006)。扱うデータ・脅威・対策は下の節 |
| II. サーバー保存とデータの最小化 | PASS | 新しい個人情報も新しい列も持たない。メールアドレスの照合は 015 の `email_lookup`(DB の外の鍵による HMAC)を使い、平文や復元できる形を新たに持たない(FR-014) |
| III. プライバシー保護 | PASS | メールアドレスの用途は認証(ログインの識別子)で、憲章の範囲内。プライバシーポリシーの「メールアドレスの使い道」は「パスワードでログインするとき」に限っているため、パスキーでのログインも含む文に直し、利用目的の説明を実際の動作と合わせる(tasks T012・T013)。パスキーでのログインではメールを送らない。識別子をログ、回数制限の平文のキーに出さないことを `log-safety.test.ts` で確かめる |
| IV. データの保全と可搬性 | PASS | 保存形式を変えない。既存のパスキーとアカウントのデータを変えない |
| V. TDD | PASS | 単体、統合、画面、E2E のテストを実装より先に書く。既存のテストの変更(要求の項目名、回数制限の単位、422 → 401)は仕様の変更(FR-001、FR-005、FR-008)によるもので、理由をテストに記録する(research §8) |
| VI. KISS・YAGNI | PASS | 依存とスキーマの変更なし。識別子なしのログイン、互換のための旧項目名の受け付け、一定の時間まで待たせる仕組みは入れない |
| VII. DRY | PASS | 識別子の判別・正規化・アカウントの解決は `auth/login-identifier.ts` の1か所に集め、パスワードとパスキーで共有する。パスキーの検証は `webauthn.ts` の1か所(step-up と復旧も同じ関数を使い続ける) |
| VIII. 明示的なエラー処理 | PASS | 認証の失敗を同じ 401 にするのは仕様(FR-005)。空の入力はエラーとして画面に出す(握りつぶさない)。キャンセル・時間切れの表示は既存のまま |
| Web プラットフォーム要件 | PASS | 入力を求めるメッセージは既存の `role="alert"` の表示を使い、キーボードで操作できる |
| 開発ワークフロー(ADR) | PASS | セキュリティに関わる判断(失敗の処理の順序、利用の記録の時点、回数制限の単位)を ADR-0018 に記録した。ADR-0016 は書き換えず、Status に一部置き換えを記した |

**Phase 1 の後の再確認**: data-model、contracts、quickstart を作った後も、上の判定は変わらない。違反はなく、Complexity Tracking は不要。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 保存 | 扱い |
|---|---|---|
| 入力された識別子(ID またはメールアドレス) | しない | 照合にだけ使う。ログ、エラー、回数制限のキーに残さない(回数制限は IP だけ) |
| パスキーの応答(credential) | しない | 004 のとおり、登録済みの公開鍵で検証する。ログに出さない |
| 登録済みのメールアドレス | `users.email_enc`(変更なし) | この機能では復号しない(メールを送らない) |
| `users.email_lookup` | 015 で導入済み(変更なし) | 照合にだけ使う |
| パスキー(`passkeys`) | 変更なし | 署名カウンターと最終利用日時は、ログインの成功時だけ更新する |
| IP アドレス | `rate_limits` に HMAC で(既存) | 回数制限だけ |

### 脅威と対策

| 脅威 | 対策 |
|---|---|
| 自分のパスキーと他人のメールアドレス・ID の組み合わせによる登録の有無の列挙(応答の内容) | 未登録、形式の誤り、重複、確認前、退会、別のアカウントのパスキー、署名の誤りのどれも同じ 401、同じ本文(research §3)。422 を返さない |
| 同上(応答の時間) | 識別子の照合(形式が正しければ索引の問い合わせ1回)の後、識別子の結果に関係なくパスキーの署名を検証し、最後に一致を比べる。識別子の状態で変わるのは同じ索引の問い合わせの結果だけで、DB の書き込みは成功時だけ(research §3、§4) |
| 端末に表示されるパスキーの候補からの列挙 | `login/options` は識別子を受け取らず、`allowCredentials` は空のまま(FR-007、004 のまま) |
| 自分のパスキーで他人のアカウントにログインする | 解決したアカウントとパスキーの持ち主が一致しなければ、どちらにもログインさせない(FR-006)。重複したメールアドレスは「相手なし」になる(FR-004) |
| 回数制限の 429 の出方からの ID とメールアドレスの結び付きの推測 | キーに照合の結果を使わない。IP だけをキーにする(research §5) |
| ID とメールアドレス、表記の使い分けによる回数制限の回避 | `login-passkey-ip` は IP ごと 5回/分で、識別子を含めない |
| 第三者による本人の締め出し | アカウント単位の制限をしない。IP 単位のため、別の IP の本人は影響を受けない(FR-008) |
| 確認前のメールアドレスでの他人のアカウントの特定 | `email_lookup` は `users`(確認済み)にだけある(015 のまま。FR-003) |
| チャレンジの再利用 | 既存のまま 1回限り・5分(`consumeChallenge`)。識別子の照合より前に消費する |
| 不正な入力(巨大な文字列、制御文字) | `identifier` は 1024文字まで(超えたら `parseJson` の検証で 422。登録の有無と関係しない不正な要求で、015 と同じ)。正規化の後に shared の `emailSchema`・`handleSchema` で検証し、合わなければ照合しない |
| 識別子、パスキーの情報のログへの出力 | 既存の許可リストのログのみ。`log-safety.test.ts` にメールアドレスでのパスキーのログインを加える(FR-013) |

## Project Structure

### Documentation (this feature)

```text
specs/019-passkey-email-login/
├── plan.md              # この文書
├── research.md          # Phase 0
├── data-model.md        # Phase 1(変更なしの確認)
├── quickstart.md        # Phase 1
├── contracts/
│   └── auth-api.md      # Phase 1
├── checklists/
│   └── requirements.md  # specify で作成済み
└── tasks.md             # Phase 2(/speckit-tasks)
docs/adr/
├── 0016-email-login-lookup.md   # Status に一部置き換えの注記を追加(本文は変えない)
└── 0018-passkey-email-login.md  # 新規
```

### Source Code (repository root)

```text
apps/server/
├── src/auth/
│   ├── login-identifier.ts      # 変更: resolveLoginUser(deps, raw) を追加
│   ├── webauthn.ts              # 変更: verifyAssertion / recordPasskeyUse に分け、verifyAuthentication はその合成のまま
│   └── routes.ts                # 変更: login/verify の項目名、処理の順序、回数制限。login/password も resolveLoginUser を使う
└── tests/
    ├── unit/login-identifier.test.ts         # 変更なし(parseLoginIdentifier の規則は同じ)
    ├── integration/passkey-email-login.test.ts # 新規: メールアドレスでのパスキーのログイン、失敗の同一性、回数制限
    ├── integration/login.test.ts             # 変更: 項目名、回数制限の単位、形式の誤りの 401
    └── integration/log-safety.test.ts        # 変更: メールアドレスでのパスキーのログイン
apps/web/
├── src/features/auth/LoginPage.tsx           # 変更: 空の入力の確認、項目名、失敗のメッセージ、コメント
├── src/features/legal/PrivacyPage.tsx        # 変更: メールアドレスの使い道にパスキーでのログインを含める
├── tests/auth.test.tsx                       # 変更
└── tests/privacy.test.tsx                    # 変更: 使い道の文の期待
e2e/
└── auth.spec.ts                              # 変更: メールアドレスでのパスキーのログイン
```

**Structure Decision**: 既存の構成のまま。識別子の解決は 015 で判別を置いた `apps/server/src/auth/login-identifier.ts` に集める。`packages/shared` は変えない。

## Complexity Tracking

憲章の違反はないため、記載なし。
