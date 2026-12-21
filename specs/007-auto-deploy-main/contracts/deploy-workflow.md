# Contract: デプロイのワークフロー `.github/workflows/deploy.yml`

本番の Mac の runner を指定する、リポジトリで唯一のワークフロー(FR-016)。`scripts/tests/workflows.test.ts` が、この契約をファイルの内容で確かめる。

## 内容

```yaml
name: Deploy

# main へのマージ(push)の CI が成功したときだけ、本番の Mac の runner で自動デプロイを実行する(007、ADR-0012)。
# このファイルの変更は、本番の Mac で動くコードの変更として特に注意して確かめる(FR-014)。
on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]

permissions: {}

concurrency:
  group: deploy-production
  cancel-in-progress: false

jobs:
  deploy:
    if: github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push'
    runs-on: [diary-log-deploy]
    steps:
      - name: 自動デプロイ
        run: exec 2>/dev/null; cd "${DIARY_LOG_DEPLOY_DIR:?}" && exec node scripts/private/auto-deploy.ts job
```

`runs-on` は専用のラベル `diary-log-deploy` だけにする。runner には既定のラベル(`self-hosted`、`macOS`、`ARM64`)を付けない(`--no-default-labels`)ため、フォークのワークフローによくある `runs-on: self-hosted` ではこの runner にジョブが渡らない(ガードの手前の層。research.md §5)。実際にジョブが渡ることを quickstart.md の V-1 で確かめる。渡らない場合は、既定のラベルを付けて条件を緩めるのではなく、作業を止めて人間に相談する。

## テストで確かめる規則

| # | 規則 | 要件 |
|---|---|---|
| W1 | `on:` の下のきっかけは `workflow_run` だけで、`workflows: [CI]`、`types: [completed]`、`branches: [main]`。`push`、`pull_request`、`pull_request_target`、`workflow_dispatch`、`schedule`、`repository_dispatch`、`workflow_call` を含まない | FR-018 |
| W2 | `permissions: {}` がワークフローの最上位にある | FR-011 |
| W3 | `uses:` を含まない | FR-020 |
| W4 | `runs-on` が `[diary-log-deploy]` で、ジョブは1つ、`run:` の手順は1つで、上の内容と同じ | FR-016、FR-020 |
| W5 | ジョブの `if` が、`conclusion == 'success'` と `event == 'push'` の両方を条件にする | FR-002、FR-018 |
| W6 | `concurrency` があり、`cancel-in-progress: false` | FR-010 |
| W7 | `.github/workflows/` のほかのファイルは、`self-hosted` と `diary-log-deploy` を含まない | FR-016 |
| W8 | `ci.yml` の `runs-on` は GitHub が用意する実行環境(`ubuntu-latest`)のまま | spec の Assumptions |
| W9 | `run:` の手順は `exec 2>/dev/null;` で始まり(手順のシェル全体の標準エラーを捨てる。`cd` の失敗の説明も含む。監査 M1)、Mac のパスを含まない(`$DIARY_LOG_DEPLOY_DIR` を参照する) | FR-021 |

YAML の解釈のために依存を加えない。テストはファイルを文字列として読み、行の内容で確かめる(この契約のファイルは形が決まっているため)。

## 公開されるログに出るもの(FR-021、SC-009)

| 手順 | 出るもの |
|---|---|
| Set up job(GitHub が自動で出す) | runner の名前(`diary-log-deploy`)、runner の版、Mac の名前(研究 §9。登録の前に確かめる) |
| Set up runner(フック) | フックのパス `/usr/local/libexec/diary-log-runner/job-started.sh`、`runner-guard: accepted` または `runner-guard: job rejected` |
| 自動デプロイ | 手順の内容(上の `run:` の1行)と、`auto-deploy.ts job` の要約の1行 |

### 要約の1行の形

```text
auto-deploy: deployed <SHA>
auto-deploy: skipped (paused|superseded|up-to-date|known-failure|ci-pending|ci-failed) <SHA>
auto-deploy: failed (<段階>) <SHA>
auto-deploy: failed (config)
```

- `<SHA>` は検証した40桁の16進数。`<段階>` は data-model.md の「失敗の段階」の名前。
- 出さないもの: `private:deploy` と git の出力、バックアップの名前、Mac のパスとユーザー名、本番の設定の値、鍵、利用者のデータ、例外のメッセージ。
- 終了コード: 失敗は 1(ワークフローの結果が失敗になる)、それ以外は 0。
