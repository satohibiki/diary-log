# Data Model: main へのマージ後の自動デプロイ

DB のスキーマは変えない。この機能が扱うのは、本番の Mac のファイルと、GitHub から受け取る値だけである。

2026-12-19 に方式 B(self-hosted runner)に合わせて改めた。デプロイ専用のチェックアウト、本番の版、main の先頭、CI の結果、状態のファイル、ロックの定義は ADR-0011 の方式から引き継ぎ、失敗の段階と結果を変えた。

## ジョブの入力(runner がジョブに渡す値。保存しない)

外部の人が値を決められるものを含むため、すべて検証してから使う。

| 値 | 出どころ | 使う場所 | 検証 |
|---|---|---|---|
| `GITHUB_REPOSITORY` | 環境変数 | ガード | 設定の `repository` と完全に一致 |
| `GITHUB_EVENT_NAME` | 環境変数 | ガード | `workflow_run` と完全に一致 |
| `GITHUB_REF` | 環境変数 | ガード | `refs/heads/main` と完全に一致 |
| `GITHUB_WORKFLOW_REF` | 環境変数 | ガード | `<repository>/<deployWorkflow>@refs/heads/main` と完全に一致 |
| `GITHUB_EVENT_PATH` | 環境変数(ファイルのパス) | ガード、`auto-deploy.ts job` | ファイルが読め、JSON のオブジェクトである。大きさは 1 MiB まで。ガードは、`realpath` が設定の `eventPathRoot` の直下の `event.json`(通常のファイル)であることも確かめる |
| `DIARY_LOG_GUARD_TAINTED` | `job-started.sh` が渡す(`0` か `1`) | ガード | `1` なら条件 `environment` で拒否。`0`、`1` 以外やないときは `input` |
| `GITHUB_RUN_ATTEMPT` | 環境変数 | `auto-deploy.ts job` | `^[1-9][0-9]{0,3}$` |
| `GITHUB_RUN_ID` | 環境変数 | Mac のログの対応付けだけ | `^[0-9]{1,20}$`。合わなければ `unknown` と書く |

ガードの Node には、`job-started.sh` が `env -i` で空にした環境に、上の `GITHUB_*` の7つと `DIARY_LOG_GUARD_TAINTED` だけが渡る(監査 C1。contracts/runner-guard.md)。`auto-deploy.ts job` はジョブの手順として、runner の環境で動く。

イベントの内容(`GITHUB_EVENT_PATH` の JSON)から使う項目。きっかけの条件(`trigger`)はこの内容だけで判定する(環境変数より信用できる正本):

| 項目 | ガードの条件 |
|---|---|
| `repository.full_name` | 設定の `repository` と一致 |
| `workflow_run.event` | `push` |
| `workflow_run.head_branch` | `main` |
| `workflow_run.head_repository.full_name` | 設定の `repository` と一致 |
| `workflow_run.path` | 設定の `ciWorkflow` と一致 |
| `workflow_run.conclusion` | `success` |
| `workflow_run.head_sha` | `^[0-9a-f]{40}$`(`auto-deploy.ts job` の対象のコミット) |

## ガードの設定(`/usr/local/etc/diary-log-runner/guard.json`)

所有者 `root:wheel`、権限 `644`。リポジトリには例(`deploy/private/runner/guard.example.json`)だけを置く。

```json
{
  "version": 1,
  "repository": "<owner>/<repo>",
  "deployWorkflow": ".github/workflows/deploy.yml",
  "ciWorkflow": ".github/workflows/ci.yml",
  "eventPathRoot": "/Users/<運営者>/actions-runner-diary-log/_work/_temp/_github_workflow"
}
```

| 項目 | 型 | 制約 |
|---|---|---|
| `version` | number | `1` だけ |
| `repository` | string | `^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$` |
| `deployWorkflow` | string | `^\.github/workflows/[A-Za-z0-9._-]+\.ya?ml$` |
| `ciWorkflow` | string | `.github/workflows/ci.yml` か `.github/workflows/ci.yml@refs/heads/main` のどちらかと完全に一致。既定は前者。後者に変えるのは、実際のイベントの `workflow_run.path` がその値だと確かめ、人間が承認した後だけ(研究 §3、監査 L1) |
| `eventPathRoot` | string | `/` で始まる絶対パス。`..` を含まない。runner の `_work/_temp/_github_workflow` を `realpath` したもの。ガードは読み込みの時にもう一度 `realpath` して比べる |

- ほかの項目があってもよいが読まない。ファイルがない、JSON でない、制約に合わない場合は、条件 `config` としてすべてのジョブを拒否する(仕様の Edge Cases)。

## ガードの判定(`evaluateJob(env, event, config)` の結果)

```ts
type GuardDecision =
  | { accepted: true; sha: string }
  | { accepted: false; failed: GuardCondition[] };   // 1つ以上。重複なし
type GuardCondition = 'config' | 'input' | 'environment' | 'repository' | 'event' | 'branch' | 'workflow' | 'trigger';
```

- `config`、`input`、`environment` の順に確かめ、合わないものがあれば、ほかの条件を確かめずに、その1つだけを返す。
- それ以外は、すべての条件を確かめて、合わなかったものをすべて返す(Mac のログで原因がわかるようにするため)。

## ガードのログ(`~/Library/Logs/diary-log/runner-guard.log`)

- 各行: `<ISO 8601> accepted run=<GITHUB_RUN_ID> attempt=<n> sha=<SHA>` または `<ISO 8601> rejected: <条件,条件> run=<…> event=<…> ref=<…> workflow_ref=<…> repository=<…>`。
- 受け取った値は、制御文字(`\u0000-\u001f`、`\u007f`)を `?` に置き換え、200文字で切ってから書く。
- 本番の設定の値、鍵、利用者のデータは扱わないため書かれない。

## runner(本番の Mac)

| 項目 | 内容 |
|---|---|
| 場所 | 運営者が選ぶ。既定 `~/actions-runner-diary-log`。開発用の作業ディレクトリ、デプロイ専用のチェックアウトの中や下に置かない |
| 登録 | このリポジトリだけ。名前 `diary-log-deploy`、ラベル `diary-log-deploy`、`--no-default-labels`、作業の場所 `_work` |
| `.env` | `ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/libexec/diary-log-runner/job-started.sh`、`DIARY_LOG_DEPLOY_DIR=<デプロイ専用のチェックアウトの絶対パス>`(例 `deploy/private/runner/runner.env.example`) |
| 認証情報 | `.runner`、`.credentials`、`.credentials_rsaparams`。権限 600。リポジトリに含めない |
| 常駐 | `./svc.sh install` による LaunchAgent(運営者がログインしている間) |
| ガード | `/usr/local/libexec/diary-log-runner/runner-guard.ts`(root、644)と `job-started.sh`(root、755) |

## デプロイ専用のチェックアウト(引き継ぎ)

| 項目 | 内容 |
|---|---|
| 場所 | 運営者が選ぶ。既定 `~/diary-log-deploy`。runner の `DIARY_LOG_DEPLOY_DIR` に書く |
| 作り方 | `git clone https://github.com/<owner>/<repo>.git`(認証なし) |
| `origin` の URL | `^https://github\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+?(\.git)?$`。合わなければ段階 `config` |
| 不変条件 | ジョブとジョブの間、`HEAD` は本番の版を指し、作業ツリーに未コミットの変更がない |

本番の版(`HEAD`)、main の先頭(`git fetch` の後の `refs/remotes/origin/main`)、CI の結果([contracts/github-ci-status.md](./contracts/github-ci-status.md))の定義は変えない。

## 自動デプロイの状態(`~/.config/diary-log/auto-deploy.json`、引き継ぎ)

形、検証、`updateState` による書き込みの規則は変えない。`lastFailure.stage` に記録できる段階に `network` と `lock` を加える(下の「失敗の段階」)。

| 操作 | `paused` | `lastFailure` |
|---|---|---|
| `pause` | `true` | 変えない |
| `resume` | `false` にしてから確認を1回行う(確認の結果に従う) | 確認の結果に従う |
| 更新が成功 | 変えない | `null` |
| 更新が失敗(`config`、`rollback` 以外) | 変えない | `{ commit, stage, at }` で置き換える |
| 失敗の後に戻すのに失敗 | 変えない | `{ commit, stage: 'rollback', failedStage, previous, at }` |
| `retry`、またはジョブの再実行(試行2回目以上で、対象のコミットが `lastFailure.commit` と同じ) | 変えない | `null` にしてから確認を1回行う。`rollback` は、`HEAD` が `previous` と同じ場合だけ消す |
| 一時停止中のジョブ | 変えない | 変えない(ログに飛ばしたことだけを書く) |

## ロック(`~/.config/diary-log/auto-deploy.lock`、引き継ぎ)

形と古いロックの判定は変えない。取り方だけをサブコマンドで変える。

| サブコマンド | 取れない場合 |
|---|---|
| `job` | 15秒ごとに、最大60分(240回)待つ。取れなければ段階 `lock` の失敗 |
| `retry`、`resume` | 待たずに `busy`(ログに `skipped: another run in progress`、終了コード 0) |

## 失敗の段階

| 段階 | 意味 | 記録と通知 |
|---|---|---|
| `checkout` | `git rev-parse` の失敗や不正な値、`git merge --ff-only` の失敗 | する |
| `not-fast-forward` | 本番の版が main の先頭の祖先でない | する |
| `network` | **新規**。`git fetch` の失敗や時間切れ(60秒)、GitHub の API に到達できない、時間切れ(30秒)、403、429、5xx(ADR-0011 の「一時的な失敗」) | する(FR-013)。`retry`、`resume` で main の先頭がわからないうちに失敗した場合は、コミットに結び付けられないため記録せず、通知とログだけ |
| `ci` | CI の結果の応答が `invalid` | する |
| `lock` | **新規**。ジョブがロックを60分待っても取れない | する |
| `docker` | 3分待っても `docker info` が成功しない | する |
| `clean` | デプロイ専用のチェックアウトに未コミットの変更がある | する |
| `build`、`db`、`backup`、`migrate`、`restart` | `private:deploy` が示した段階 | する |
| `deploy` | `private:deploy` が 0 以外で終わったが段階の行がない、子のプロセスを起動できない、想定外の例外 | する |
| `rollback` | 上の段階の失敗の後、`git reset --keep <previous>` に失敗した | する。記録がある間、ジョブは何もせずに終わる |
| `config` | 状態のファイルが壊れている、`origin` の URL が受け付けられない形、ジョブの入力(`GITHUB_EVENT_PATH`、`GITHUB_RUN_ATTEMPT`)が読めない | 通知とログだけ(記録しない)。ジョブのたびに通知する |

## 確認の結果(1回の確認が返す値)

| 結果 | 意味 | Mac のログ | 公開される要約(`job` だけ) | 終了コード |
|---|---|---|---|---|
| `paused` | 一時停止中 | `skipped (paused): <SHA>` | `auto-deploy: skipped (paused) <SHA>` | 0 |
| `busy` | 別の実行が動いている(`retry`、`resume` だけ) | `skipped: another run in progress` | — | 0 |
| `superseded` | **新規**。対象のコミットが main の先頭でない | `skipped (superseded): <SHA>` | `auto-deploy: skipped (superseded) <SHA>` | 0 |
| `up-to-date` | main の先頭が本番の版と同じ | `up-to-date: <SHA>` | `auto-deploy: skipped (up-to-date) <SHA>` | 0 |
| `known-failure` | 対象のコミットが最後に失敗したコミットと同じ(試行1回目)、または `rollback` の記録がある | `skipped (known failure): <SHA>` | `auto-deploy: skipped (known-failure) <SHA>` | 0 |
| `ci-pending` | CI が実行中、または結果が見つからない | `waiting for CI: <SHA>` | `auto-deploy: skipped (ci-pending) <SHA>` | 0 |
| `ci-failed` | CI が失敗した | `CI failed: <SHA>` | `auto-deploy: skipped (ci-failed) <SHA>` | 0 |
| `deployed` | 更新に成功した | `deployed <SHA>. backup before the update: <名前>` | `auto-deploy: deployed <SHA>` | 0 |
| `failed` | 上の表の段階で失敗した | `auto-deploy failed: <段階> <SHA>` | `auto-deploy: failed (<段階>) <SHA>`(SHA がない `config` は `auto-deploy: failed (config)`) | 1 |

- 結果 `transient` はなくなった(`network` の失敗になる)。
- 再実行で `rollback` の記録を消せなかった場合(`HEAD` が `previous` でない)は、通知を繰り返さずに `failed`(要約は `failed (rollback)`)。
- Mac のログの各行の先頭に ISO 8601 の時刻を付ける。`job` は各行に `run=<GITHUB_RUN_ID> attempt=<n>` を加える。

## 関係

```mermaid
flowchart TD
  M[GitHub の画面で main にマージ] --> CI[ci.yml の push の実行]
  CI -- 成功 --> W[deploy.yml: workflow_run]
  CI -- 失敗 --> N0[if により runner にジョブを渡さない]
  W --> R[本番の Mac の runner がジョブを受け取る]
  F[フォークの PR、ほかのブランチ、手での起動、ほかのワークフロー] -.runner を指定.-> R
  R --> G{ガード: config, input, repository, event, branch, workflow, trigger}
  G -- 1つでも合わない --> GX[手順を実行せずに失敗、Mac に通知とログ、公開は job rejected だけ]
  G -- すべて合う --> J[node scripts/private/auto-deploy.ts job]
  J --> J1{入力を読める?}
  J1 -- no --> X0[failed: config]
  J1 -- yes --> J2{paused?}
  J2 -- yes --> Z0[skipped: paused]
  J2 -- no --> L{ロック 最大60分待つ}
  L -- 取れない --> X1[failed: lock]
  L -- 取れた --> RB{rollback の記録?}
  RB -- yes かつ 再実行で直っていない --> Z4[known-failure / failed rollback]
  RB -- no --> D[git fetch origin main]
  D -- 失敗 --> X2[failed: network]
  D --> S{対象 == main の先頭?}
  S -- no --> Z1[skipped: superseded]
  S -- yes --> U{main の先頭 == HEAD?}
  U -- yes --> Z2[skipped: up-to-date]
  U -- no --> K{対象 == lastFailure.commit?}
  K -- yes, 試行1回目 --> Z4
  K -- yes, 再実行 --> C[記録を消す]
  K -- no --> A{HEAD は祖先?}
  C --> A
  A -- no --> X3[failed: not-fast-forward]
  A -- yes --> H{CI の結果 API}
  H -- pending / failure --> Z5[skipped: ci-pending / ci-failed]
  H -- 到達できない --> X2
  H -- invalid --> X4[failed: ci]
  H -- success --> P[Docker の待ち → clean → 早送り → deploy.ts]
  P -- 0 --> Z7[deployed]
  P -- 失敗 --> X5[git reset --keep で戻す → failed: 段階 / rollback]
```

`retry` と `resume` は、ジョブの入力の代わりに「CI に成功した main の先頭」を対象にし、`superseded` を判定しない(上の図の `S` を飛ばす)。ロックは待たない。
