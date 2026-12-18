# 調査記録: 不安定なテスト（単体・E2E）の原因の切り分け

**Feature**: `033-flaky-test-stabilization`

## 環境

| 項目 | 内容 |
|---|---|
| 実行日 | 2026-12-18 |
| 基点のコミット | `66de9a0`（main `748db98` の上） |
| 手元の環境 | macOS 27.2.1（Darwin 27.2.0）、Node v26.14.0、npm 11.21.3、Playwright 1.65.0 |
| Linux の環境 | `mcr.microsoft.com/playwright:v1.65.0-noble`（T3・T4 の再現で使う。`--ipc`・`--cpus` の指定は各節に書く） |
| DB | 一時 postgres（`postgres:18`、ポート 55432、ボリュームなし）。開発用 DB（5432）には触れていない。`.env` の `DATABASE_URL` は書き換えず、`DATABASE_URL=postgres://diary:diary@127.0.0.1:55432/diary` を環境変数で上書きして実行している |

## 修正前の動作確認（T001）

修正前の状態で、4 件のテストが手元で 1 回ずつ動く（合格する）ことを確かめた。

| テスト | コマンド | 結果 |
|---|---|---|
| T1 | `npx vitest run --project web apps/web/tests/keep-field-visible.test.tsx` | 15/15 合格 |
| T2（chromium） | `npx playwright test e2e/my-notebook-today.spec.ts:284 --project=chromium` | 1/1 合格 |
| T3（firefox） | `npx playwright test e2e/diary-styles.spec.ts:142 --project=firefox` | 1/1 合格 |
| T4（firefox） | `npx playwright test e2e/toolbar.spec.ts:592 --project=firefox` | 1/1 合格 |
| （参考）T4（chromium） | `npx playwright test e2e/toolbar.spec.ts:592 --project=chromium` | 1/1 合格 |

## T1: `keep-field-visible.test.tsx` の `Layout focusin`（単体）

## T2: `e2e/my-notebook-today.spec.ts:284`（chromium）

## T3: `e2e/diary-styles.spec.ts:142`（firefox）

## T4: `e2e/toolbar.spec.ts:592`（firefox）

## 全体の確認
