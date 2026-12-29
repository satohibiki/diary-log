# Contract: 測定用のワークフロー `.github/workflows/e2e-repeat-052.yml`

**Feature**: `052-fix-flaky-share-e2e` | **根拠**: research.md §1・§4・§5、plan.md の脅威 T2〜T6

一時的なファイル。フィーチャーブランチにだけ置き、PR の前に削除する(RW7)。実装の段階で、次の規則を満たすことを目で確かめる(quickstart.md Q1)。一時的なため、`scripts/tests/workflows.test.ts` に規則のテストは足さない。ただし既存の W7(`self-hosted`・`diary-log-deploy` を書かない)は、このファイルにも当てはまり、`npm run verify` で通ること。

## RW1. トリガー

- `on:` は `push` だけ。`branches: [052-fix-flaky-share-e2e]`、`paths: [.github/workflows/e2e-repeat-052.yml, e2e/**, apps/**, packages/**, playwright.config.ts]`。
- `pull_request`・`pull_request_target`・`workflow_dispatch`・`schedule`・`workflow_run` を書かない。
- `name:` は `CI` 以外(例: `E2E repeat (052)`)。`deploy.yml` の `workflows: [CI]` に当たらないようにする(T6)。

## RW2. 実行環境と手順(FR-002)

- `runs-on: ubuntu-latest`。service container(PostgreSQL 18・Mailpit v1.27)、トップレベルの `env`、手順(鍵の生成、`npm ci`、証明書の準備、`.env` の書き出し、`npm run db:migrate`、`npx playwright install --with-deps`)は、`ci.yml` の `e2e` ジョブと同じにする。違いは次だけ。
  - matrix: `run: [1, 2, 3, 4, 5, 6]`、`fail-fast: false`。
  - E2E の手順: `npm run test:e2e -- e2e/diary-share.spec.ts --project=chromium --repeat-each=10 --reporter=list,json`。
  - 件数の手順: `if: always()` で `node scripts/e2e-report.ts "$PLAYWRIGHT_JSON_OUTPUT_NAME"`(`ci.yml` と同じ)。
- `playwright.config.ts` を変えず、`--workers`・`--retries`・`--timeout`・`--trace` をコマンドで上書きしない。

## RW3. 権限と秘密情報(FR-011)

- トップレベルに `permissions: contents: read` だけ。
- `secrets.*` を使わない。`DATA_ENCRYPTION_KEYS`・`HMAC_SECRET` は `ci.yml` と同じく `openssl rand -base64 32` で実行のたびに生成する。
- `actions/checkout@v5` に `persist-credentials: false` を付ける。

## RW4. アーティファクト(FR-004・FR-010・FR-012)

- E2E の手順の後に、次の 1 つの手順だけを置く。
  - `if: failure()`
  - `uses: actions/upload-artifact@v7`
  - `name: trace-run-${{ matrix.run }}`
  - `path: test-results/**/trace.zip`(これ以外のパスを含めない。`.env`・`test-results/e2e-report.json`・`playwright-report/` を含めない)
  - `retention-days: 3`
- ジョブの要約(`$GITHUB_STEP_SUMMARY`)に書くのは、`scripts/e2e-report.ts` の件数だけ。

## RW5. 結果の扱い(FR-007・FR-009)

- `continue-on-error` を使わない。対象テストが失敗した台は失敗として表示する。
- 失敗した台だけを再実行(`Re-run failed jobs`)しない。再実行すると回数の数え方が崩れるため、測り直すときは新しい push で全 6 台を実行する。

## RW6. 変えないもの

- `.github/workflows/ci.yml`・`.github/workflows/deploy.yml`・`playwright.config.ts`・`scripts/tests/workflows.test.ts`。

## RW7. 後始末

- 測定(と、直した場合の確認)が終わったら、ファイルを削除するコミットを足す。
- PR の前に `git diff origin/main --name-only -- .github/` が空であることを確かめる。
- 保存したアーティファクトは、記録を書いた後に削除する(`gh api -X DELETE repos/{owner}/{repo}/actions/artifacts/{id}`)。削除できなかった場合は、3 日の保存期間で消えることを記録に書く。
