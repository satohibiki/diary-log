# Contract: 測定用のワークフロー `.github/workflows/e2e-repeat-054.yml`

**Feature**: `054-fix-draft-guide-e2e` | **根拠**: research.md §3・§4、plan.md の脅威 T2〜T6 | **前例**: `specs/052-fix-flaky-share-e2e/contracts/repeat-workflow.md`(main の履歴の `05d4bef` に実物がある)

一時的なファイル。フィーチャーブランチにだけ置き、PR の前に削除する(RW7)。実装の段階で、次の規則を満たすことを目で確かめる(quickstart.md Q2)。一時的なため、`scripts/tests/workflows.test.ts` に規則のテストは足さない。既存の W7(`self-hosted`・`diary-log-deploy` を書かない)は、このファイルにも当てはまり、`npm run verify` で通ること。

## RW1. トリガー

- `on:` は `push` だけ。`branches: [054-fix-draft-guide-e2e]`、`paths: [.github/workflows/e2e-repeat-054.yml, e2e/**, apps/**, packages/**, playwright.config.ts]`。
- `pull_request`・`pull_request_target`・`workflow_dispatch`・`schedule`・`workflow_run` を書かない。
- `name:` は `E2E repeat (054)`(`CI` 以外。`deploy.yml` の `workflows: [CI]` に当たらない。T6)。

## RW2. 実行環境と手順(FR-002・FR-009)

- `runs-on: ubuntu-latest`。service container(PostgreSQL 18・Mailpit v1.27)、トップレベルの `env`、手順(鍵の生成、`npm ci`、証明書の準備、`.env` の書き出し、`npm run db:migrate`、`npx playwright install --with-deps`)は、`ci.yml` の `e2e` ジョブと同じにする。違いは次だけ。
  - matrix: `run: [1, 2, 3, 4, 5, 6]`、`fail-fast: false`。
  - E2E の手順(段階で 1 行だけ変える):
    - 段階 1: `npm run test:e2e -- e2e/diary.spec.ts e2e/draft-close-054.spec.ts --project=firefox --repeat-each=10 --reporter=list,json`
    - 段階 2: `npm run test:e2e -- e2e/diary.spec.ts --repeat-each=10 --reporter=list,json`(`--project` なし = 4 プロジェクト)
  - 件数の手順: `if: always()` で `node scripts/e2e-report.ts "$PLAYWRIGHT_JSON_OUTPUT_NAME"`(`ci.yml` と同じ)。
- `playwright.config.ts` を変えず、`--workers`・`--retries`・`--timeout`・`--trace` をコマンドで上書きしない。

## RW3. 権限と秘密情報(FR-012)

- トップレベルに `permissions: contents: read` だけ。
- `secrets.*` を使わない。`DATA_ENCRYPTION_KEYS`・`HMAC_SECRET` は `ci.yml` と同じく `openssl rand -base64 32` で実行のたびに生成する。
- `actions/checkout@v5` に `persist-credentials: false` を付ける。

## RW4. アーティファクト(FR-004・FR-011・FR-013)

- E2E の手順の後に、次の 1 つの手順だけを置く。
  - `if: failure()`
  - `uses: actions/upload-artifact@v7`
  - `name: trace-run-${{ matrix.run }}`
  - `path: test-results/**/trace.zip`(これ以外のパスを含めない。`.env`・`test-results/e2e-report.json`・`playwright-report/` を含めない)
  - `retention-days: 3`
- ジョブの要約(`$GITHUB_STEP_SUMMARY`)に書くのは、`scripts/e2e-report.ts` の件数だけ。

## RW5. 結果の扱い(FR-006・FR-008)

- `continue-on-error` を使わない。失敗した台は失敗として表示する。
- 失敗した台だけを再実行しない。測り直すときは新しい push で全 6 台を実行する。

## RW6. 変えないもの

- `.github/workflows/ci.yml`・`.github/workflows/deploy.yml`・`playwright.config.ts`・`scripts/tests/workflows.test.ts`。

## RW7. 後始末

- 段階 2 が終わったら、ファイルを削除するコミットを足す。
- PR の前に `git diff origin/main --name-only -- .github/` が空であることを確かめる。
- 保存したアーティファクトは、記録を書いた後に削除する(`gh api -X DELETE repos/{owner}/{repo}/actions/artifacts/{id}`)。削除できなかった場合は、3 日の保存期間で消えることを記録に書く。

## RW8. 段階 3・段階 4(2026-12-31 追加。webkit の失敗。research.md §9)

- 段階 3(webkit の診断): E2E の行を `npm run test:e2e -- e2e/diary.spec.ts e2e/draft-webkit-054.spec.ts --project=webkit --repeat-each=30 --reporter=list,json` にする(対象テスト・W1・W2 が各 180 回)。他の規則(RW1〜RW7)は同じ。
- 段階 4(webkit の原因を直した後の確認): E2E の行を段階 2 と同じ `npm run test:e2e -- e2e/diary.spec.ts --repeat-each=10 --reporter=list,json` に戻す(4 プロジェクト × 60 回)。診断用のテスト D4 は、このコミットより前に削除する。
- `[054-webkit]` の行は、`gh run view <id> --log | grep -F '[054-webkit]'` で集める。

## RW9. 段階 3'(2026-12-31 追加。research.md §12)

- E2E の行は段階 3 と同じ(`e2e/diary.spec.ts e2e/draft-webkit-054.spec.ts --project=webkit --repeat-each=30`)。D7 のコミットの push で動く。
- 回数の上限は 2 回(research.md §12)。測り直すときは新しい push で全 6 台を実行する(RW5)。
- 失敗したテストのトレースの扱いは RW4 のまま(3 日、記録の後に削除)。
