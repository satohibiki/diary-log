# Implementation Plan: サーバーの結合テスト（recovery.test.ts）が CI で不安定に失敗する原因を確かめ、待ち方をそろえて直す

**Branch**: `056-fix-flaky-recovery-test` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/056-fix-flaky-recovery-test/spec.md`

## Summary

復旧のコードの要求（`POST /api/v1/auth/recovery/start`）は、ID の有無を応答時間から悟らせないために、送信の処理（コードの発行と保存・メールアドレスの復号・送信）を待たずに 202 を返す。テストは 20ms の固定の待ち時間の後に outbox を読んでいるため、送信の処理が 20ms より遅れると `ワンタイムパスワードのメールがありません` で失敗する、というのが推定である。

1. **再現する（US1）**: テスト用のアプリの組み立て（`apps/server/tests/helpers/app.ts`）に、テスト用の送信先がメールを outbox に入れる前に待つ時間 `mailDelayMs` を足す（本番のコードは変えない）。`recovery.test.ts` を「遅れなし」「遅れあり（100ms）」の 2 つの条件で実行する形にし、**修正の前の 20ms 待ちのまま**、遅れありの条件で対象のテストが CI と同じ `recovery.test.ts` の 1 回目の要求の直後で、同じエラーにより**毎回**失敗することを確かめる（FR-001）。遅れありの条件はテストとして残し、後から同じ手順で確かめ直せるようにする（FR-002）。
2. **待ち方をそろえる（US2）**: 共通の補助 `requestRecoveryCode`（新規 `apps/server/tests/helpers/recovery.ts`）を作る。要求を送り、送信が始まる要求（202 で、ID が存在する）なら、**その要求の送信の処理が終わったこと**（outbox に 1 通増えた、または `recovery-mail-failed` のログが 1 行増えた）を、上限 5 秒で待つ。失敗のログなら「送信に失敗した」、上限を超えたら「上限の時間内に終わらなかった」と、はっきりしたエラーで失敗させる（FR-004・FR-007）。`recovery.test.ts` の全テストと `log-safety.test.ts` の復旧のコードの要求をこの補助に置き換え、復旧の送信のための 20ms 待ちをなくす（FR-005・SC-004）。
3. **繰り返して確かめる（FR-009）**: 手元で、対象の 2 ファイルを 50 回、サーバーの結合テスト全体を 3 回実行し、PR の通常の CI の結果とあわせて `measurements.md` に記録する（research.md §5）。

アプリの動作（送信を待たずに 202 を返すこと、ID の有無で応答が同じこと）は変えない（FR-008）。新しい依存はない（Vitest 既存の `vi.waitFor` を使う。research.md §2）。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js 26（`.nvmrc`）。変更はテストの補助とテストだけ

**Primary Dependencies**: Vitest ^5.1（既存。`vi.waitFor` を使う）、Hono ^4（既存。`app.request` でのテストの要求）。新しい依存なし

**Storage**: PostgreSQL 18（テスト用の `_test` DB。`global-setup.ts` が実行のたびに作り直す）。スキーマの変更なし

**Testing**: Vitest のプロジェクト `server-integration`（`fileParallelism: false`、`testTimeout: 20_000`）

**Target Platform**: 手元の開発機（macOS、`docker compose` の PostgreSQL）と GitHub Actions `ubuntu-latest` の `checks` ジョブ

**Project Type**: Web アプリ（`apps/web`・`apps/server`・`packages/shared` のモノレポ）。この Feature の変更は `apps/server/tests/` と `specs/056-*/` だけ

**Performance Goals**: `recovery.test.ts` の実行時間の増加を 3 秒程度までにする（遅れありの条件は 100ms × 送信 約 18 回。research.md §4）

**Constraints**: `apps/server/src/` を変えない（FR-008）。対象のテストの手順と期待値を変えない。skip・`retry`・期待値の緩和・固定の待ち時間の延長をしない（FR-006）。`vitest.config.ts`（`testTimeout` など）・`.github/workflows/` を変えない。ログの出力を待つ 20ms（`log-safety.test.ts` のほかの箇所）・`account-delete.test.ts` などは変えない（FR-013）

**Scale/Scope**: `recovery.test.ts` 9 件（2 条件で 18 件）、`log-safety.test.ts` の 1 箇所、新しい補助 1 ファイルとそのテスト 1 ファイル

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 確認 | 結果 |
|---|---|---|
| I. セキュリティ最優先 | 下の「扱うデータ・想定される脅威・対策」を設けた。復旧のコードの要求が送信を待たずに応答する動作（ID の有無を応答時間から漏らさない）を変えない。テストのために送信を同期にする案は採らない（research.md §1） | ✅ |
| II. データの最小化 | 本番のアプリに、送信の状態を保存・公開する仕組みや設定項目を足さない。待つための情報は、テスト用に組み立てた送信先（outbox）とログの受け口（`logs`）から読むだけ。扱うのはテスト用の架空のデータだけ | ✅ |
| III. プライバシー | 補助のエラーの文言・記録（`measurements.md`）に、メールアドレス・ワンタイムパスワードを含めない（contracts の C5）。`log-safety.test.ts` の「秘密をログに出さない」確認の内容は変えない | ✅ |
| IV. データの保全 | 保存形式の変更なし | ✅（対象外） |
| V. TDD | 先に、遅れありの条件で修正の前のテストが毎回失敗することを確かめ（T003）、補助の振る舞い（成功・失敗・上限・送信なし）のテストを先に書いてから（T004）補助を作る（T005）。テストだけのコミットは、通す実装のコミットができるまで push しない（品質ゲート）。テストの削除・skip・期待値の緩和・`retry` の追加をしない | ✅ |
| VI. シンプルさ | 新しい依存なし。テストの補助に、遅れの条件 `mailDelayMs` と待つ関数 1 つを足すだけ。本番のコードに仕組みを足さない。上限の時間は補助の引数で変えられるが、既定値を 1 か所に置き、変えるのは上限の振る舞いを確かめるテストだけ | ✅ |
| VII. DRY | 「復旧のコードの要求の送信の処理が終わったことの判断」を `tests/helpers/recovery.ts` の一か所で定義し、`recovery.test.ts` と `log-safety.test.ts` の両方から使う（FR-005）。ログの出力を待つ 20ms は、待つ対象が違う知識なので共通化しない（FR-013） | ✅ |
| VIII. 明示的なエラー処理 | 送信の失敗（`recovery-mail-failed`）と、上限の時間内に終わらないことを、それぞれ原因の分かるエラーとしてテストの失敗にする。失敗を成功として扱わない、`testTimeout`（20 秒）による原因の分からない時間切れにしない（上限 5 秒 < 20 秒。research.md §3） | ✅ |
| Web プラットフォーム要件 | 画面の変更なし | ✅（対象外） |
| 開発ワークフロー（ADR） | 技術スタック・実行時依存・保存形式・セキュリティの設計判断の変更なし（テストの補助の変更だけ）。ADR は不要 | ✅ |

違反なし。Complexity Tracking は空。

**Phase 1 の後の再確認**: data-model.md・contracts/recovery-mail-wait.md・quickstart.md を作った後も、上の判定は変わらない。✅

## 扱うデータ・想定される脅威・対策（憲章 I）

### 扱うデータ

- **テスト用のデータ**: テストが作る利用者（`alice`・`bobby` などのハンドル）、`@example.com` のメールアドレス、テストの中で発行されるワンタイムパスワード。テスト用の DB（`_test`）とテストのプロセスの中にだけあり、実行のたびに作り直される。
- **テスト用の outbox とログ**: テスト用に組み立てたアプリが送ったメールの一覧（宛先・件名・本文。本文にワンタイムパスワードを含む）と、ロガーの出力行（JSON。メールアドレスやコードを含めない既存の規則のまま）。
- **記録**: `measurements.md` に書く、再現と繰り返しの実行の回数・環境・結果・テストの名前・コミット。

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|---|---|
| T1 | テストを直すために、アプリが送信を待ってから応答するように変え、応答時間から ID の有無が分かるようになる | `apps/server/src/` を変えない（FR-008）。US3 の既存のテスト（`answers the same way whether or not the ID exists`）を両方の条件で実行し続ける。tasks の確認で `git diff origin/main --name-only -- apps/server/src` が空であることを確かめる（quickstart.md Q4） |
| T2 | 待つために、本番のアプリに送信の状態を外から調べる仕組み（エンドポイント・設定項目・イベント）を足し、攻撃者が送信の有無（＝ID の有無）を観測できるようになる | 待つための情報は、テスト用の送信先とログの受け口（どちらも `buildTestContext` がテストの中で組み立てるもの）からだけ読む。`mailDelayMs` もテスト用の組み立ての引数で、本番の `AppDeps` や設定には入れない |
| T3 | 補助のエラーの文言や CI のログ・記録に、ワンタイムパスワードやメールアドレスが出る | 補助のエラーは、件数・経過時間・ログのイベント名（`recovery-mail-failed`）だけを含め、outbox の中身やログの行をそのまま出さない（contracts の C5）。`measurements.md` には件数・回数・テストの名前だけを書く（FR-012） |
| T4 | 送信の失敗を「待ち終わった」として成功扱いにし、送信の処理の不具合を隠す（憲章 VIII） | 失敗のログが増えたら、補助は「送信に失敗した」エラーを投げる（contracts の C3）。成功は outbox が増えたときだけ |
| T5 | 待ちの上限を大きくしすぎて、本当の遅れ・停止が `testTimeout` の原因の分からない時間切れになる、または短すぎて新しい不安定さを生む | 上限 5 秒（`testTimeout` 20 秒より十分短く、通常の送信の処理（数 ms〜数十 ms）より十分長い。research.md §3）。上限を超えたら経過時間を含むエラーを投げる（contracts の C4） |

## Project Structure

### Documentation (this feature)

```text
specs/056-fix-flaky-recovery-test/
├── spec.md
├── plan.md              # 本ファイル
├── research.md          # Phase 0
├── data-model.md        # Phase 1（待ちの結果と記録の形）
├── quickstart.md        # Phase 1（再現・確認の手順）
├── contracts/
│   └── recovery-mail-wait.md   # 共通の補助の約束ごと
├── measurements.md      # 実装の段階で作る（再現と繰り返しの記録）
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/server/tests/
├── helpers/
│   ├── app.ts                         # 変更: buildTestContext に mailDelayMs を足す（テスト用の送信先だけ）
│   └── recovery.ts                    # 新規: requestRecoveryCode（送信の処理の完了を待つ共通の補助）
└── integration/
    ├── recovery.test.ts               # 変更: 遅れなし・遅れありの 2 条件で実行。flush をなくし補助を使う
    ├── recovery-mail-wait.test.ts     # 新規: 補助の振る舞い（成功・失敗・上限・送信なし）のテスト
    └── log-safety.test.ts             # 変更: 復旧のコードの要求の 1 箇所だけ補助を使う

apps/server/src/                       # 変更しない（FR-008）
```

**Structure Decision**: 変更はテストの側だけ。待つ知識は `tests/helpers/recovery.ts` に一つだけ置き、遅れの条件はテスト用の組み立て（`tests/helpers/app.ts`）の引数にする。補助のテストは、既存の `server-integration` の構成（DB を使う）に合わせて `tests/integration/` に置く。

## 再現できなかった場合の方針（FR-003）

T003 で、遅れありの条件で修正の前のテストが失敗しない、または失敗の形（箇所・エラー）が CI と違う場合は、補助を作らずに止まる。`measurements.md` に結果を書き、ほかの原因（送信の処理の失敗、テストの間で outbox や時刻の前提が共有されていること）を調べた結果を記録して、Issue で人間に方針を確かめる。推測で待ちを足さない。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

（違反なし）
