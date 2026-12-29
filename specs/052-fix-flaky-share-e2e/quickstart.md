# Quickstart: 測定と確認の手順

**Feature**: `052-fix-flaky-share-e2e` | 規則は [contracts/repeat-workflow.md](./contracts/repeat-workflow.md)、記録の形は [data-model.md](./data-model.md)

## 前提

- フィーチャーブランチ `052-fix-flaky-share-e2e` を最新にしている(`git fetch` の後)。
- `gh` で `satohibiki/diary-log` の Actions を読める。
- 手元の実行は確認の補助だけで、再現率の代わりにしない(FR-002)。

## Q1. 測定用のワークフローを確かめる(push の前)

1. `.github/workflows/e2e-repeat-052.yml` が RW1〜RW6 を満たすことを、`ci.yml` の `e2e` ジョブと並べて確かめる(違いが RW2 の 3 点と RW3 の `persist-credentials: false`、RW4 のアップロードだけであること)。
2. `npm run verify` が通る(既存の `scripts/tests/workflows.test.ts` の W7・C1〜C4 が通る)。
3. `git diff origin/main --name-only -- .github/ playwright.config.ts` が `e2e-repeat-052.yml` だけ。

**期待**: すべて満たす。満たさなければ push しない。

## Q2. 再現率を測る(US1、FR-001〜003)

1. push すると、ワークフロー `E2E repeat (052)` が 6 台で動く。結果は `gh run list --workflow e2e-repeat-052.yml --branch 052-fix-flaky-share-e2e` で確かめる(待つ間に他の作業がなければ、`gh run watch <id>` を 1 回だけ使ってよい)。
2. 各台のログの最後の要約と `scripts/e2e-report.ts` の件数から、data-model.md §1 の項目を埋める。
3. 対象テストの実行回数が 60(= chromium の件数の確認を含む。research.md §3)であることを確かめる。

**期待**: 実行回数 60、対象テストの失敗件数が分かる。

## Q3. トレースを確かめる(失敗がある場合だけ。FR-003・FR-010・FR-011)

1. `gh run download <id> --pattern 'trace-run-*' --dir <作業用の空のディレクトリ>` で取得する(リポジトリの外の作業用のディレクトリに置き、コミットしない)。
2. `npx playwright show-trace <trace.zip>` で開き、次を確かめる。
   - プレビュー画像を待っていた間の通信(遅れた・失敗した要求と、その長さ)
   - ダイアログの状態(`共有用の内容を作っています` のままか、生成の失敗の表示か)
   - 044 §11 の「1 つの要求がちょうど 5.0 秒遅れる」形と同じか
3. 画面と通信に、`@example.com` の利用者と固定の文章以外がないこと、`unzip -p <trace.zip> | grep -a -c -E 'ghs_|github_pat_|DATA_ENCRYPTION_KEYS|HMAC_SECRET'` が 0であることを確かめる。
4. data-model.md §2・§3 を埋めた後、取得したファイルを削除し、アーティファクトも削除する(RW7)。

**期待**: 原因の要約が書ける。秘密情報・本物の個人情報が 0 件(SC-004)。

## Q4. 判定する(FR-005・FR-009)

- 失敗 0 件 → data-model.md §2 の判定「044 の変更で解消した」と根拠を書く。コードは変えない。Q6 へ。
- 失敗あり・原因が分かった → 原因に合わせて直す(plan.md「再現した場合の直し方の方針」)。アプリの不具合なら、先に再現するテストを足して失敗を確かめる(FR-008)。Q5 へ。
- 失敗あり・原因が分からない → 記録して人間に確かめる。ここで止まる。

## Q5. 直した後の確認(再現した場合だけ。US2、SC-002・SC-005)

1. 直したコミットを push すると、RW1 の `paths` によりワークフローが再び動く。Q2 と同じく数え、対象テストの失敗が 0 / 60 であることを確かめる。
2. `git diff origin/main -- e2e/diary-share.spec.ts` で、対象テストの手順と期待値が変わっていないこと、`skip`・`retries`・`timeout`・`waitForTimeout` の追加がないことを確かめる(US2-2・US2-3)。
3. `git diff origin/main -- playwright.config.ts` が空。

## Q6. 後始末と全件の確認(SC-003)

1. `.github/workflows/e2e-repeat-052.yml` を削除するコミットを足す。
2. `git diff origin/main --name-only -- .github/` が空。
3. PR を作ると通常の `CI` が全件(4 プロジェクト)を実行する。本 Feature の変更による新しい失敗がないことを確かめる(対象外の既知の不安定なテストは、名前と件数だけを記録する。FR-013)。
