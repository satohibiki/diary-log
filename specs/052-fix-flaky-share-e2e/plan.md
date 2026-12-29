# Implementation Plan: 共有ダイアログの E2E(FR-020 のキーボード操作)が CI で不安定に失敗する原因を確かめ、安定させる

**Branch**: `052-fix-flaky-share-e2e` | **Date**: 2026-12-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/052-fix-flaky-share-e2e/spec.md`

## Summary

対象テスト(`e2e/diary-share.spec.ts` の「can be operated with the keyboard only, and Esc returns focus to the share button (FR-020)」)が、今の main(044 の `expect.timeout` 15 秒を含む)でも CI で失敗するかを**まず測り**、結果で分岐する。

1. **測る(US1、全員が通る)**: フィーチャーブランチに、**一時的な測定用のワークフロー** `.github/workflows/e2e-repeat-052.yml` を加えて push する。通常の CI の `e2e` ジョブと同じ実行環境・手順・`playwright.config.ts` のまま、`e2e/diary-share.spec.ts` を chromium で `--repeat-each=10` して 6 台で実行する(対象テストは **60 回**)。失敗したテストのトレース(`trace.zip`)だけを、保存期間 **3 日**のアーティファクトとして残す(FR-004・FR-010〜012)。通常の `ci.yml` は変えない。
2. **分岐**:
   - **失敗 0 件** → 「044 の変更で解消した」と判定し、根拠を `measurements.md` に記録する。テスト・アプリのコードは変えない(FR-005)。測定用のワークフローを削除して終わる。**tasks は「測る・記録する・後始末する」だけで足りる**(research.md §6)。
   - **失敗 1 件以上** → トレースで原因を特定し(FR-003)、原因に合わせてテストまたはアプリを直す(FR-006〜008)。同じワークフローで 60 回を再実行して 0 件を確かめ(SC-002)、ワークフローを削除する。原因が特定できなければ、記録して人間に方針を確かめる(FR-009)。
3. **後始末**: 測定用のワークフローは削除してから PR にする。main との差分に `.github/` の変更が残らないことを確かめる。

新しい実行時依存・開発時依存はない。使う GitHub Action のうち `actions/upload-artifact` だけが新しく、**測定用のワークフロー(main にマージしない)でだけ**使う(research.md §4)。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js 26(`.nvmrc`)。変更は YAML(一時的なワークフロー)と Markdown の記録が中心

**Primary Dependencies**: `@playwright/test` ^1.65(既存)。GitHub Actions: `actions/checkout@v5`・`actions/setup-node@v5`(既存)、`actions/upload-artifact@v7`(測定用のワークフローでだけ使う。research.md §4)

**Storage**: PostgreSQL 18(CI のジョブごとの service container、テスト用)。スキーマの変更なし

**Testing**: Playwright(E2E。測定は chromium プロジェクトだけ)、Vitest(`scripts/tests/workflows.test.ts` は既存のまま通ること)

**Target Platform**: GitHub Actions `ubuntu-latest`(4 vCPU / 16 GB。通常の CI の `e2e` ジョブと同じ)

**Project Type**: Web アプリ(`apps/web`・`apps/server`・`packages/shared` のモノレポ)。この Feature で main に残る変更は、原則として `specs/052-*/` の文書だけ

**Performance Goals**: 測定の 1 回の実行(6 台)が 20 分程度で終わること(research.md §2 の見積もり)

**Constraints**: `playwright.config.ts`(`workers`・`retries: 0`・`expect.timeout` 15 秒・`trace`)と `ci.yml` を変えない(FR-002・FR-009、045 C4)。テストの削除・skip・再試行・期待値の緩和・待ちの上限の変更をしない(FR-007・SC-005)。手元の実行を CI の再現率の代わりにしない(FR-002)

**Scale/Scope**: 対象テスト 1 件。`e2e/diary-share.spec.ts` は 29 件 × 10 回 = 290 件/台、6 台で 1740 件(うち対象テストが 60 件)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 確認 | 結果 |
|---|---|---|
| I. セキュリティ最優先 | 下の「扱うデータ・想定される脅威・対策」を設けた。測定用のワークフローは `secrets.*` を使わず、鍵は通常の CI と同じく実行のたびに `openssl rand` で生成する。`permissions: contents: read` だけ。`actions/checkout` は `persist-credentials: false`。アーティファクトはトレースだけに絞り、`.env`・JSON レポート・ログを含めない(contracts/repeat-workflow.md RW4) | ✅ |
| II. データの最小化 | 保存するのは失敗したテストのトレースだけ、保存期間 3 日(FR-012)。記録(`measurements.md`)には、run の ID・コミット・件数・テストの名前・原因の要約だけを書く。新しい個人情報なし | ✅ |
| III. プライバシー | トレースに入るのは、テストが作る架空の利用者(`@example.com`、自動生成のハンドル)と固定の文章の絵日記だけ(FR-010、research.md §5)。外部サービスへ日記の内容を送らない(アーティファクトの保存先は GitHub で、公開されるものとして扱う) | ✅ |
| IV. データの保全 | 保存形式の変更なし | ✅(対象外) |
| V. TDD | 測るだけの場合はコードを変えない。直す場合は、アプリの不具合なら再現して失敗するテストを先に足す(FR-008)。テストの削除・skip・期待値の緩和・`retries` の追加をしない | ✅ |
| VI. シンプルさ | 再現しなければ記録だけで閉じる(FR-005)。測定の仕組みは使い捨てのワークフロー 1 ファイルで、main に残さない。`ci.yml` に切り替えのための設定項目を足さない | ✅ |
| VII. DRY | 測定用のワークフローは `ci.yml` の `e2e` ジョブの手順を写す(一時的なため、共通化のための再利用可能なワークフローは作らない。research.md §1)。削除するまでの重複であり、理由を本 plan に記録する | ✅(重複の理由を記録) |
| VIII. 明示的なエラー処理 | 原因不明のまま待ちの上限を広げない・待ちや再試行を足さない(FR-009)。失敗はテストの失敗としてそのまま表に出す(`retries: 0` のまま)。プレビューの生成の失敗を隠す変更をしない | ✅ |
| Web プラットフォーム要件 | FR-020(キーボードだけでの操作)の確かめる内容を変えない | ✅ |
| 開発ワークフロー(ADR) | 技術スタック・実行時依存・保存形式・セキュリティの判断に当たる変更は main に残らない。測定用のワークフローとアーティファクトの扱いは本 plan と research.md に記録し、ADR は不要と判断する(research.md §7) | ✅ |

違反なし。Complexity Tracking は空。

**Phase 1 の後の再確認**: contracts/repeat-workflow.md・data-model.md・quickstart.md を作った後も、上の判定は変わらない。✅

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

- **E2E のテスト用のデータ**: `e2e/helpers/seed-session.ts` が作る利用者(自動生成のハンドル、`@example.com` のメールアドレス)、セッション、固定の文章の絵日記(2026-11-07)。CI のジョブの DB の中だけにあり、ジョブとともに消える。
- **トレース(`trace.zip`)**: 失敗したテストの、画面の記録(DOM のスナップショット・スクリーンキャスト)と、ブラウザーの通信の記録(`https://localhost:5173` への要求・応答。テスト用のセッションの Cookie を含む)。プロセスの環境変数・`.env`・サーバーのログは含まない(research.md §5)。
- **測定の記録**: run の ID、試行の番号、コミット、実行回数・失敗件数、失敗したテストの名前、原因の要約。`specs/052-fix-flaky-share-e2e/measurements.md` に書く(data-model.md)。

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|---|---|
| T1 | 公開リポジトリのアーティファクトから、本物の個人情報・日記の内容が漏れる | E2E は架空のデータだけを使う(FR-010)。トレースを開いて、`@example.com` の利用者と固定の文章だけであることを確かめ、記録する(quickstart.md Q3、US1-4) |
| T2 | CI の秘密情報(鍵・トークン)がトレース・ログ・アーティファクトに入る | `secrets.*` を使わない。`DATA_ENCRYPTION_KEYS`・`HMAC_SECRET` は実行のたびに生成し、ジョブとともに捨てる(サーバー側の値で、ブラウザーのトレースには入らない)。アップロードする対象を `test-results/**/trace.zip` だけに絞り、`.env`(リポジトリの直下)・JSON レポートを含めない。`persist-credentials: false` で `GITHUB_TOKEN` を `.git/config` に残さない(contracts/repeat-workflow.md RW3・RW4) |
| T3 | トレースの中のテスト用セッションの Cookie が悪用される | セッションはジョブの DB にだけ存在し、ジョブの終了とともに DB ごと消える。接続先も `localhost` で外から届かない。保存期間を 3 日にし、記録の後に削除する(FR-012) |
| T4 | 測定用のワークフローが main に入り、push のたびに重い実行が続く、またはアーティファクトの公開が常態化する | トリガーをフィーチャーブランチへの push だけにする(RW1)。PR の前に削除し、`git diff origin/main --name-only -- .github/` が空であることを確かめる(quickstart.md Q6) |
| T5 | 新しい Action(`actions/upload-artifact`)によるサプライチェーンの危険 | GitHub 公式の Action で、既知の脆弱性の公表はない(2026-12-29 に確認。research.md §4)。測定用のワークフローでだけ使い、main に残さない |
| T6 | 測定用のワークフローの変更で、本番への自動デプロイが動く | `deploy.yml` は `CI` ワークフローの main への push の成功でだけ動く。測定用のワークフローは名前が `CI` でなく、main で動かないため、デプロイに影響しない。`deploy.yml` と `ci.yml` は変えない |
| T7 | 原因不明のまま待ちの上限を広げ、本当の遅れや不具合を隠す(憲章 VIII) | FR-009。`playwright.config.ts` の `expect.timeout`・`retries` を変えない。原因が特定できなければ人間に確かめる |

## Project Structure

### Documentation (this feature)

```text
specs/052-fix-flaky-share-e2e/
├── spec.md
├── plan.md              # 本ファイル
├── research.md          # Phase 0
├── data-model.md        # Phase 1(測定の記録の形)
├── quickstart.md        # Phase 1(測定・確認の手順)
├── contracts/
│   └── repeat-workflow.md   # 測定用のワークフローの規則
├── measurements.md      # 実装の段階で作る(測定の記録)
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
.github/workflows/
└── e2e-repeat-052.yml   # 一時的(測定の間だけ。PR の前に削除する)

# 再現した場合だけ、原因に応じて次のどちらか(または両方)を変える
e2e/diary-share.spec.ts          # テストの待ち方に原因があった場合
apps/web/src/...                 # 共有ダイアログのプレビューの生成に不具合があった場合(不具合を再現するテストを先に足す)
```

**Structure Decision**: 測定は、フィーチャーブランチにだけ置く使い捨てのワークフローで行う。再現しなければ、main に残る変更は `specs/052-fix-flaky-share-e2e/` の文書だけになる。

## 再現した場合の直し方の方針(FR-006〜009)

原因はトレースで特定してから決める。現時点で決めておくのは、次の判断の枠だけ。

| トレースで分かった原因 | 対応 |
|---|---|
| プレビューの生成に使う要求が開発サーバーで 5.0 秒遅れた(044 §11 と同じ)が、15 秒の上限の中で複数回重なった | 開発サーバーの遅れそのものは対象外。テストの側で取れる対応がなければ、記録して人間に方針を確かめる(spec の Edge Cases) |
| テストの操作の順序・フォーカスの移り方に依存した競合(例: Tab で「1枚の画像」に移る前にダイアログの描画が終わっていない) | テストの待ち方を、生成の完了・操作できる状態を示す画面の状態を待つ形に直す。固定の待ち時間は使わない(FR-007)。同じ待ち方の箇所(FR-021 のテストなど)にも同じ直し方を当てはめる(憲章 VII) |
| アプリのプレビューの生成の不具合(例: 状態が「作っています」のまま止まる、生成の失敗が表示されない) | 不具合を再現する、修正の前に失敗するテストを先に足してから直す(FR-008)。見た目・操作・状態の移り方は必要な範囲を超えて変えない |
| 特定できない | 推測で直さない。分かったこと・分からなかったことと再現率を記録し、人間に確かめる(FR-009) |

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

(違反なし)
