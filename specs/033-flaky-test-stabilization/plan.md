# Implementation Plan: 不安定なテスト（単体・E2E）の原因を切り分けて直す

**Branch**: `033-flaky-test-stabilization` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/033-flaky-test-stabilization/spec.md`

## Summary

PALH-30（PR #40）の CI で、PR と関係のない 4 つのテスト（T1〜T4）が実行ごとに違う形で失敗した。この Feature では、4 件それぞれについて **再現 → 原因の特定 → 原因に対応した修正 → 手元で 30 回の確認** を行い、最後に CI を同じコミットで 3 回続けて成功させる。アプリ（`apps/`・`packages/` の実行時のコード）は変えない。

進める順序と要点（詳しくは [research.md](./research.md)）:

1. **T1（単体。最初に行う）**: 単独では通るため、まず再現の条件を探す（`web` プロジェクト全体 → `npm run test` 全体 → 負荷 → CI と同じ Linux）。最有力の仮説は「`Layout` の `useEffect`（passive effect）で `focusin` の受け手が登録される前に、テストが `focusIn` を送っている」（research §1 H1-a）。再現しない場合も、スケジューラーを遅らせる一時的な変更で、この順序が起きうることを示してから直す。直し方は、React の保留中の処理を `act` で流し切ってから `focusIn` を送る形を第一候補とする。T1 を最初にする理由: CI では単体テストが E2E より先に実行され、ここで落ちると E2E の確認に進めない。
2. **T2（chromium）**: 「保存する」の後に保存の完了を待たずに「自分の日記」を押している点を最有力の仮説とし（research §2 H2-a）、トレースで確かめてから、保存の完了を表す利用者に見える状態を待つ形に直す。
3. **T3・T4（firefox）**: Playwright 公式の Docker イメージ（`mcr.microsoft.com/playwright:v1.65.0-noble`、026 と同じ方法）で再現する。T3 は画面が「1行日記」タブを出せない理由（認証・IndexedDB・Vite の再読み込み・前のテストの状態）を切り分ける。既存の `waitForTimeout(800)` は、下書きが IndexedDB に書かれたことを待つ形に置き換える。T4 はブラウザーのメモリ（前のテストの閉じ忘れ）・Firefox と axe の不具合・共有メモリの不足を切り分ける。テストの書き方で避けられない場合は「直せない」として記録し、人間に報告する。
4. **記録**: 各テストの原因（確定か推定か）・再現の条件・修正・確認の結果を `specs/033-flaky-test-stabilization/verification.md` に残す（FR-002。026 と同じ形）。
5. **CI（SC-002）**: 4 件がすべて手元で 30 回合格してから PR を作り、同じコミットで CI を 3 回続けて実行する（push の 1 回 + 再実行 2 回）。CI は調査には使わない。見積もりは下の「CI の実行計画」。

**禁止事項（FR-003。全タスクに適用）**: `skip`・`fixme`・`fail`、`retries`、制限時間の延長、固定時間の待機の追加・延長、プロジェクトの除外、期待値の緩和・確かめる対象を減らすこと。`playwright.config.ts`・`vitest.config.ts`・`.github/` は変えない（research §0.3）。

## Technical Context

**Language/Version**: TypeScript 6.0（strict）、Node.js 26（`.nvmrc`）

**Primary Dependencies**: 既存の React 19・React Router・Testing Library・vitest・@playwright/test 1.65.0・@axe-core/playwright。**追加なし**

**Storage**: 変更なし。手元の E2E は、開発用 DB（5432）とは別ポートの一時 postgres（55432）を使う（quickstart §0）

**Testing**:
- 単体: vitest（`web` プロジェクト、jsdom）。T1 の再現は単独・`web` 全体・`npm run test` 全体・負荷・Linux の順に試す。
- E2E: Playwright（`retries: 0`、`workers: 1`、`trace: 'retain-on-failure'`）。T2 は chromium、T3・T4 は firefox。firefox は Docker（Playwright 公式イメージ）で、CI と同じ Linux の条件で実行する。

**Target Platform**: 開発者の端末（macOS）、Linux（Docker）、CI（GitHub Actions `ubuntu-latest`）

**Project Type**: Web アプリ（npm workspaces: `apps/web`、`apps/server`、`packages/shared`）。この Feature の変更はテストのコードと記録だけ

**Performance Goals**: 該当なし

**Constraints**:
- アプリの実行時のコードを変えない（FR-005・SC-005）。原因がアプリの不具合なら、記録して Requirements Analyst に差し戻す。
- FR-003 の禁止事項（上の Summary）。
- 確かめる画面・操作・期待する結果を変えない（FR-004）。
- 失敗時のメッセージ・記録に、日記の内容・メールアドレス・認証情報を含めない（FR-007）。テスト用の架空のデータも同じ扱い。
- CI にトレースを保存する仕組みを加えない（FR-008）。

**Scale/Scope**: テストのファイル 4 つ（`apps/web/tests/keep-field-visible.test.tsx`、`e2e/my-notebook-today.spec.ts`、`e2e/diary-styles.spec.ts`、`e2e/toolbar.spec.ts`）と、記録 1 つ（`verification.md`）。後始末の不足が他のテストにも見つかった場合は、同じ原因の範囲でそのテストも変える（spec Edge Cases、research §7）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | アプリ・CI の設定を変えない。CI にトレースを保存しない（公開リポジトリで Cookie が漏れるため。FR-008）。PRE-001（vite の脆弱性の修正が main に入っている）は満たされている（`748db98`、CI 成功）。品質ゲートを回避して push しない。扱うデータ・脅威・対策は下の節 |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・端末に残すデータを変えない。手元の再現は、テスト用の一時 DB だけを使う |
| III. プライバシー保護 | PASS | 外部送信・ログの出力を増やさない。失敗時のメッセージに加える値は、URL のパス・要素の役割・時間・件数だけにする（FR-007） |
| IV. データの保全と可搬性 | PASS | 保存・下書きの扱いを変えない。T3 の待ち方の置き換えは、下書きが保存されたことを確かめる側の変更で、アプリの下書きの仕組みは変えない |
| V. TDD | PASS | 各テストで、修正の **前** に失敗を再現（または、再現できない理由と推定の根拠を記録）するタスクを置く（FR-001）。テストの削除・無効化・期待値の緩和はしない（FR-003・FR-004）。修正したテストが、意図的に壊したアプリで失敗することを確かめる（FR-006、US1-4） |
| VI. KISS・YAGNI | PASS | 依存・設定・抽象化を足さない。直し方は原因に対応した最小の変更にする |
| VII. DRY | PASS | T3 で IndexedDB の下書きを読むコードは、同じファイルの既存の読み方とまとめる。複数のテストで同じ原因を直す場合だけ、補助関数（`e2e/helpers/` など）に置く |
| VIII. 明示的なエラー処理 | PASS | 待つ処理は、条件を満たさなければ既定の制限時間で失敗する。失敗を握りつぶす形（`catch` して進むなど）にしない |
| Web プラットフォーム要件 | PASS | firefox・chromium のどちらのプロジェクトも除外しない。axe の対象を減らさない |
| 開発ワークフロー（品質ゲート・ADR） | PASS | push の前に `pre-push` フック（`npm run verify`）を通す。依存・技術の選定の変更はないので ADR は不要 |

**Phase 1 の後の再確認**: research、data-model、quickstart を作った後も判定は変わらない。違反はなく、Complexity Tracking は不要。

## 扱うデータ・想定される脅威・対策（憲章 I）

### 扱うデータ

| データ | 保存 | 扱い |
|---|---|---|
| テスト用の利用者・日記（ランダムな handle、架空の本文） | テスト用の DB（既存の補助関数で作る。変更なし） | 実在の利用者のデータは使わない |
| テスト用のセッションの Cookie | ブラウザーのコンテキストの中だけ | テストの終わりにコンテキストを閉じる（T4 で閉じ忘れが見つかれば直す） |
| 失敗時のトレース・スクリーンショット・`error-context.md` | `test-results/`（Git の管理外） | コミットしない。CI に保存しない。原因の要点（URL のパス、要素、時刻、件数）だけを `verification.md` に写す |
| 調査の一時的な記録用コード（受け手の登録の記録、コンテキストの数の記録、スケジューラーの遅延など） | コミットしない | 実行後に戻し、`git diff` に残らないことを確かめる |
| Docker の展開先（`git archive` の展開、`.env`・`.certs/` の写し、Linux 用の `node_modules`） | 作業ツリーの外の一時ディレクトリー | 作業後に消す。`.env` の値・証明書を、コミット・ログ・記録に出さない |
| 一時 postgres（55432） | ボリュームのない一時コンテナ | 作業後に止める。開発用 DB（5432）に触れない |
| CI の実行の番号・結果 | `verification.md`・Issue のコメント | 公開してよい情報（run の番号・成否・時刻）だけを書く |

### 脅威と対策

| 脅威 | 対策 |
|---|---|
| 不安定を「直す」ために、本当の不具合を見逃すテストになる | 期待値・確かめる対象を変えない（FR-004）。T1 は、意図的に壊したアプリで失敗することを確かめる（FR-006、US1-4）。E2E の待ちは、満たさなければ失敗する `expect` にする |
| アプリの不具合を、テストの修正で覆い隠す | 修正の前に再現し、トレース・記録で原因を確かめる（FR-001）。アプリが原因なら直さずに差し戻す（FR-005、research §0.4） |
| 原因の調査のためにトレースを CI に保存し、公開リポジトリから Cookie・通信の内容が漏れる | 保存しない（FR-008）。調査は手元（macOS・Docker の Linux）で行う |
| 失敗時のメッセージを詳しくしたことで、ログに日記の内容・メールアドレス・認証情報が出る | メッセージに加える値は、URL のパス・要素の役割と名前・時間・件数だけにする（FR-007）。本文（テスト用の文言を含む）は入れない |
| 手元の再現で開発用 DB のデータを汚す・消す | 一時 postgres（55432）を使い、作業後に `.env` を戻す（quickstart §0） |
| 調査用のコード・`.env` の変更・トレースがコミットされる | コミットの前に `git status`・`git diff --stat` で、変更が research §7 の範囲と `specs/033-flaky-test-stabilization/` だけであることを確かめる（SC-004・SC-005） |
| 品質ゲートを回避して push する | `--no-verify` を使わない。`pre-push` フックが失敗したら原因を直す |

## CI の実行計画（SC-002）

詳しくは [research.md §6](./research.md)。

- 前提: CI は `pull_request` と main への push でだけ動く。PR を作る前のフィーチャーブランチへの push では動かない。1 回 40〜50 分。
- 順序:
  1. T1〜T4 の再現・修正・手元の 30 回の確認と記録を、すべて手元で終える（PR を作らない）。
  2. PR を作る（push による実行 = 1 回目）。成功を確かめる。
  3. 同じ実行を再実行（2 回目）→ 成功を確かめる → 再実行（3 回目）→ 成功を確かめる。1 回ずつ順に行う。
  4. 失敗したら US3-2 に従う（T1〜T4 なら修正に戻り、新しいコミットで 1 回目から数え直す。それ以外なら記録して人間に報告し、数えない）。
  5. 3 回の成功の後、結果を `verification.md` に書いてコミットする（`specs/` だけの変更）。この push による CI の実行は 3 回に数えない。
- 見積もり: 最短で 3 回（約 2〜2.5 時間）+ 記録のコミットの 1 回。1 回の失敗を見込むと 5〜6 回（約 4〜5 時間）。8 回目までに 3 回続けて成功しない場合は、作業を止めて人間に相談する。
- 担当: 手元の作業と PR の作成までが実装、CI の 3 回の確認は QA の段階。

## Project Structure

### Documentation (this feature)

```text
specs/033-flaky-test-stabilization/
├── plan.md              # この文書
├── research.md          # Phase 0: 各テストの仮説・確かめ方・直し方の方針、CI の実行計画
├── data-model.md        # Phase 1: 調査記録（verification.md）の項目
├── quickstart.md        # Phase 1: 再現と確認の手順（単体・Docker の firefox・一時 DB）
├── checklists/requirements.md
├── verification.md      # 実装で作成: 調査記録（FR-002）
└── tasks.md             # Phase 2（/speckit-tasks）
```

`contracts/` は作らない（外部に公開するインターフェースを変えないため）。

### Source Code (repository root)

```text
apps/web/tests/
└── keep-field-visible.test.tsx   # T1: focusIn の前に React の保留中の処理を流し切る（第一候補）

e2e/
├── my-notebook-today.spec.ts     # T2: 保存の完了を待ってから「自分の日記」へ移る（第一候補）
├── diary-styles.spec.ts          # T3: 原因に応じた待ち。waitForTimeout(800) を下書きの保存を待つ形に置き換える
└── toolbar.spec.ts               # T4: 原因に応じた修正（後始末など）。直せない場合は変えない
```

`apps/`・`packages/` の実行時のコード、`playwright.config.ts`、`vitest.config.ts`、`.github/`、`package.json`・`package-lock.json` は変更しない。

**Structure Decision**: 既存の構成のまま。変更はテストのファイルと、記録の `verification.md` だけ。

## Complexity Tracking

違反なし。
