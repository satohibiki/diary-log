# Quickstart: E2E の短縮を確かめる

各シナリオの結果は `measurements.md` に記録する（形は data-model.md）。

## 前提

- 手元: `docker compose up -d`（PostgreSQL と Mailpit）、`.env`、`npm ci`、`npx playwright install`（README の手順）。
- CI の記録を読むには `gh`（読み取りだけ）。

## Q1. 手元の短縮前の計測（SC-004、実装の前に行う）

1. 短縮前のコミット（`936e01b`）の作業ツリーで、`npm run test:e2e` を 3 回実行する。
2. 各回の所要時間（最後の要約の時間）と件数を記録する。端末の論理コア数（macOS は `sysctl -n hw.ncpu`）とメモリーの量だけを添える。

期待: 3 回とも全件合格。件数は data-model.md §3 の短縮前の値と一致する。

## Q2. 干渉の対策が 1 本ずつの実行を変えないこと（段階 1）

1. 段階 1 の変更（`workers: 1` のまま）で `npm run test:e2e` を実行する。

期待: 全件合格。件数は短縮前と一致する。所要時間は短縮前とほぼ同じ（ロックの取得の分だけ）。

## Q3. 同時実行の安定性（段階 2、FR-006・FR-008）

1. `npm run test:e2e` を 3 回、続けて実行する。
2. 実行の順序を変えて確かめるため、`npm run test:e2e -- --workers=4` と、`--shard=1/2`・`--shard=2/2` も各 1 回実行する（配分が変わり、同時に動くテストの組み合わせが変わる）。

期待: すべての回で全件合格。新しく失敗したテストがあれば、原因と直し方を `measurements.md` の「新しく起きた失敗」に記録する（FR-008）。

## Q4. 性能の測定が他のテストと重ならないこと（FR-007）

1. `npm run test:e2e -- --reporter=list,json` で全体を実行する（`PLAYWRIGHT_JSON_OUTPUT_NAME=<作業ディレクトリの中のファイル>`）。
2. `node scripts/e2e-report.ts <レポートのファイル>` を実行する（区間の重なりを確かめる。contracts/e2e-runner.md R4）。

期待: 重なりが 0。性能の測定の上限（10 秒・2 秒・5 秒・1 秒）は変えずに合格する。

## Q5. E2E の失敗で CI が失敗し、デプロイが動かないこと（FR-005、US1-3）

失敗するコミットを push すると品質ゲート（憲章の開発ワークフロー）に反するため、わざと失敗させた CI は動かさない。次の 3 つで確かめる。

1. `npm run test -- scripts/tests/workflows.test.ts`: `ci.yml` の構成（contracts/ci-workflow.md C1〜C4）と、`deploy.yml` の条件（既存の W5）が守られていること。
2. `verify` の判定の手順を、手元で `needs` の結果を差し替えて実行する（`success`/`success` だけが終了コード 0、`failure`・`cancelled`・`skipped` を 1 つでも含めば 1）。
3. 手元で、どれか 1 件の E2E の期待をわざと外し（コミットしない）、`npm run test:e2e -- --shard=1/4` などその件を含む shard を実行して、終了コードが 0 以外になることを確かめる。確認後に元に戻す。

期待: 3 つとも上のとおり。ワークフロー `CI` の結論は、どれかのジョブが失敗すれば `failure` になり（GitHub Actions の仕様）、`deploy.yml` の条件（`conclusion == 'success'`）を満たさない。計測（Q7）の途中で E2E が実際に失敗した回があれば、その回の `conclusion` が `failure` で、`verify` が失敗していることも記録する。

## Q6. アプリを壊すと E2E が失敗すること（US2-4）

1. 手元で、一時的に保存の処理を失敗させる（例: `apps/server` の日記の保存の経路で常にエラーを返す）。コミットしない。
2. `npm run test:e2e -- e2e/diary.spec.ts` を実行する。
3. 変更を元に戻す（`git checkout -- apps/server`）。

期待: 短縮前と同じテストが失敗する（同時実行で失敗が隠れない）。

## Q7. CI の所要時間（SC-001・SC-003）

1. 短縮後のコード（`specs/` 以外に差分がないコミット）の PR で、CI を最大 3 回実行する（`gh run rerun <id>` を使ってよい。成功が出た時点で止めてよい）。判定に使うのは、続けて実行した最初の 3 回まで。
2. 各回の所要時間を、`gh run view <id> --attempt <n> --json jobs` の最初の `startedAt` と最後の `completedAt` から求める。
3. 各 shard の要約の件数を合計する。

期待: 1 回以上が成功し、その成功した実行の所要時間が 15 分以下（SC-001・SC-003）。成功した実行の件数の合計が、プロジェクトごとに短縮前と一致する。失敗した回は、失敗したテストと原因の分類を記録する（判定には使わない）。

shard は 6（plan.md の「実測と台数の判断」）。最大 3 回のうち 15 分以下で成功した実行がなければ、目標を下げずに、記録を添えて人間に報告する。

## Q8. 手元の短縮後の計測（SC-004）

1. Q1 と同じ端末で、短縮後のコミットの `npm run test:e2e` を 3 回実行する。

期待: 短縮後の中央値が、Q1 の中央値より短い（合格したかどうかにかかわらず 3 回とも時間を測る）。合格の条件（3 回とも全件合格か、3 回のうち 1 回以上で全件合格か）は **未確定（人間に確認中）**。

## Q9. 差分の確認（SC-005、US2-2）

1. `git diff 936e01b...HEAD --stat` で、`apps/`・`packages/` に変更がないことを確かめる。
2. `git diff 936e01b...HEAD -- e2e playwright.config.ts` に、`test.skip`・`.skip(`・`fixme`・`retries` の変更・`toBeLessThan` などの上限の数値の変更・プロジェクトの削除・テストの削除がないことを確かめる。
