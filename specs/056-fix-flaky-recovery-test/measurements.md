# 計測の記録: 056 復旧のテストの待ち方

**この記録には、回数・件数・テストの名前・コミット・環境だけを書く**（メールアドレス・ワンタイムパスワードなどの値は書かない。FR-012）。

## 3.1 再現（修正の前）

| 項目 | 内容 |
|---|---|
| コミット | `527608c`（遅れの条件を足し、`flush`（20ms）のままのテスト。push しない） |
| 環境 | macOS（Darwin 27.2.0）、Node.js v26.14.0、PostgreSQL 18.6（Docker） |
| 手順 | quickstart.md Q2 のコマンド（`recovery.test.ts` のみ。`--reporter=verbose` で結果を数えた） |
| 回数 | 10 回 |
| 結果（遅れあり、`mailDelayMs: 100`） | 対象の `rejects wrong, expired, and reused codes` は **10 / 10 回失敗**。エラーは `ワンタイムパスワードのメールがありません`、箇所は 1 回目の要求の直後の `lastOtp(ctx.outbox)`（`recovery.test.ts` の 104 行目。2 条件にしたため、元の 100 行目から 4 行ずれた）。遅れありの条件では毎回 9 件中 8 件が失敗（対象を含む。`answers the same way ...` は 55 行目の件数の期待（`ctx.outbox` が 1 件）で、ほかの 7 件は `lastOtp` で同じ文言で失敗）。`limits sending per IP and ID` だけ成功（outbox を読まないため） |
| 結果（遅れなし、`mailDelayMs: 0`） | 失敗 **0 / 10**（9 件すべて成功） |
| E2E（`npm run test:e2e`、4 プロジェクト） | 失敗 1 件、成功 2,009 件、スキップ 226 件。失敗は webkit の `e2e/diary-page.spec.ts:104`（editor (d)。本変更と無関係）で、同じプロジェクトで単独に 3 回実行して 3 回とも成功（負荷のときの不安定）。名前と件数のみ記録（FR-013） |
| 対象外の失敗 | 上の E2E の 1 件（FR-013。直さない） |
| 判定 | 推定（送信の処理が 20ms より遅れると、outbox を読む時点で空になる）を**確かめた**。CI の失敗した試行が「遅れ」だったのか「送信の失敗」だったのかは、CI の出力からは分からないままである。直した後は、送信の失敗の場合も補助のエラーで区別できる |

## 3.2 直した後

| 項目 | 内容 |
|---|---|
| コミット | `3bdbed2`（補助 `requestRecoveryCode` に置き換え、`log-safety.test.ts` も補助を使う） |
| 環境 | 3.1 と同じ（macOS、Node.js v26.14.0、PostgreSQL 18.6） |
| 遅れありの条件 | 成功（`recovery.test.ts` 18 件、`recovery-mail-wait.test.ts` 4 件、`log-safety.test.ts` を含む 3 ファイルで 44 件すべて成功） |
| 繰り返し（手元） | 3 ファイル × 50 回: 失敗 **0 件**。全体 `npm run test` × 3 回: 失敗 **0 件**（3,040 件、167 ファイル）。`npm run verify` も成功 |
| CI | PR 64 の `CI` の run: https://github.com/satohibiki/diary-log/actions/runs/52963049558 （記録の時点では実行中。待たない） |
| E2E（`npm run test:e2e`、4 プロジェクト） | 失敗 1 件、成功 2,009 件、スキップ 226 件。失敗は webkit の `e2e/diary-page.spec.ts:104`（editor (d)。本変更と無関係）で、同じプロジェクトで単独に 3 回実行して 3 回とも成功（負荷のときの不安定）。名前と件数のみ記録（FR-013） |
| 対象外の失敗 | 上の E2E の 1 件（FR-013。直さない） |
