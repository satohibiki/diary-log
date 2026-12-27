# Contract: ワークフロー `CI`（`.github/workflows/ci.yml`）

自動デプロイ（`deploy.yml`）と main の保護規則が依存する、`CI` の外から見た約束。

## C1. 名前と起動の条件（変えない）

- ワークフローの名前は `CI`。`deploy.yml` の `workflow_run.workflows: [CI]` が、この名前に依存する。
- 起動の条件は、今と同じ `push`（`main`）と `pull_request`。
- `permissions: contents: read` を保つ。ジョブに追加の権限を与えない。

## C2. ジョブ

| job id | 役割 | 実行環境 | 前提 |
|---|---|---|---|
| `checks` | `npm run verify`（型検査・lint・単体テスト・脆弱性検査・秘密情報の検査）と、その準備 | `ubuntu-latest` | なし |
| `e2e` | `strategy.matrix.shard: [1, 2, 3, 4, 5, 6]`、`fail-fast: false`。各ジョブで `npm run test:e2e -- --shard=${shard}/6` と件数の集計 | `ubuntu-latest` × 6 | なし |
| `verify` | 集約（必須チェック） | `ubuntu-latest` | `needs: [checks, e2e]`、`if: always()` |

- `e2e` の各ジョブは、自分の PostgreSQL と Mailpit（service container）、自分で生成した鍵、自分の `.env` を持つ。ジョブの間でデータや鍵を受け渡さない。
- shard の数は 6（4 で始め、実測で 6 にした。plan.md の「実測と台数の判断」）。数を変えるときは、`matrix.shard` と `--shard` の分母の 2 か所を同時に変える。分母は matrix から計算できないため、`e2e` の `env` に 1 回だけ書き、両方から参照する。

## C3. 成否の規則（FR-005）

- `verify` は、`needs.checks.result` と `needs.e2e.result` が両方 `success` のときだけ成功する。それ以外（`failure`・`cancelled`・`skipped`）は失敗（終了コード 1）にし、どのジョブが成功でなかったかをログに出す。
- `e2e` のどれか 1 つの shard でテストが 1 件でも失敗したら、その shard が失敗し、`needs.e2e.result` は `failure` になる。
- この結果、E2E が 1 件でも失敗すると、`verify` も失敗し、ワークフロー `CI` の結論は `failure` になる。`deploy.yml` の条件（`conclusion == 'success'`）を満たさないため、自動デプロイは動かない。
- 失敗したテストの名前とプロジェクトは、その shard のログ（`list` レポーター）で分かる（今と同じ）。

## C4. 公開しないもの（FR-011）

- アーティファクトをアップロードしない（`actions/upload-artifact` を使わない）。トレース・HTML レポート・JSON レポートは実行環境の中に置いたまま、ジョブとともに消える。
- ジョブの要約（`$GITHUB_STEP_SUMMARY`）に書くのは、プロジェクトごとの件数だけ（contracts/e2e-runner.md R4）。
