# Contract: 本番の Mac のガード `runner-guard.ts`

runner の job started のフックで、ジョブの手順の前に実行し、ジョブを受け付けるかを決める(FR-017、research.md §3、§4)。

## ファイルと置き場所

| リポジトリ | 本番の Mac | 所有者と権限 |
|---|---|---|
| `scripts/private/runner-guard.ts` | `/usr/local/libexec/diary-log-runner/runner-guard.ts`(運営者がコピーする) | `root:wheel`、644 |
| `deploy/private/runner/job-started.sh`(雛形) | `/usr/local/libexec/diary-log-runner/job-started.sh`(Node の絶対パスを書き入れる) | `root:wheel`、755 |
| `deploy/private/runner/guard.example.json`(例) | `/usr/local/etc/diary-log-runner/guard.json` | `root:wheel`、644 |
| `deploy/private/runner/runner.env.example`(例) | `<runner のディレクトリ>/.env` | 運営者、600 |

- `runner-guard.ts` は `node:` で始まるモジュールだけを import する(1つのファイルで動く)。テストで import の行を確かめる。
- `job-started.sh` の中身は次の形だけにする。

  ```sh
  #!/bin/sh
  # runner の job started のフック(007)。ガードを実行するだけ。ガードの終了コードがそのまま runner に返る
  exec '<Node の絶対パス>' /usr/local/libexec/diary-log-runner/runner-guard.ts
  ```

- 本番の Mac のガードを更新するのは、運営者がリポジトリの差分を確かめてから、手でコピーし直したときだけ。自動デプロイはガードに触れない。

## 入力

- 環境変数: `GITHUB_REPOSITORY`、`GITHUB_EVENT_NAME`、`GITHUB_REF`、`GITHUB_WORKFLOW_REF`、`GITHUB_EVENT_PATH`、`GITHUB_RUN_ID`、`GITHUB_RUN_ATTEMPT`、`HOME`(ログの場所)。
- イベントの内容と設定のファイル: [data-model.md](../data-model.md) の「ジョブの入力」と「ガードの設定」。
- 設定のファイルの場所は、ガードの中の定数 `/usr/local/etc/diary-log-runner/guard.json`(環境変数で変えられないようにする。ジョブの環境変数は外部から影響を受けうるため)。

## 判定

`evaluateJob(env, event, config): GuardDecision`(data-model.md の「ガードの判定」)。条件は research.md §3 の表。値の比較はすべて完全な一致で行い、前後の空白の除去、大文字と小文字の同一視をしない。

### 単体テストで確かめる例

| ジョブ | 結果 |
|---|---|
| main への push の CI が成功した後の `deploy.yml` の `workflow_run`(すべて正しい) | 受け付け(`sha` はイベントの `head_sha`) |
| 上と同じで `GITHUB_RUN_ATTEMPT=2`(再実行) | 受け付け |
| `GITHUB_EVENT_NAME=pull_request`(同じリポジトリの PR、フォークの PR) | 拒否(`event`、ほか) |
| `pull_request_target` | 拒否(`event`) |
| `workflow_dispatch`(`GITHUB_REF=refs/heads/main` を含む) | 拒否(`event`、`trigger`) |
| `push` で `GITHUB_REF=refs/heads/feature` | 拒否(`event`、`branch`、`workflow`、`trigger`) |
| `push` で `GITHUB_REF=refs/heads/main`(main への push を直接きっかけにするワークフロー) | 拒否(`event`、`trigger`) |
| `push` で `GITHUB_REF=refs/tags/v1` | 拒否(`event`、`branch`) |
| `schedule`、`repository_dispatch` | 拒否(`event`) |
| `workflow_run` だが `GITHUB_WORKFLOW_REF` が `<repo>/.github/workflows/other.yml@refs/heads/main` | 拒否(`workflow`) |
| `workflow_run` だが `GITHUB_WORKFLOW_REF` が `<repo>/.github/workflows/deploy.yml@refs/heads/feature` | 拒否(`workflow`) |
| `workflow_run` で `workflow_run.event=pull_request`(PR の CI の完了) | 拒否(`trigger`) |
| `workflow_run` で `head_repository.full_name` がフォーク(`head_branch=main`) | 拒否(`trigger`) |
| `workflow_run` で `workflow_run.path` が `ci.yml` 以外 | 拒否(`trigger`) |
| `workflow_run` で `conclusion=failure` | 拒否(`trigger`) |
| `workflow_run` で `head_sha` が40桁の16進数でない | 拒否(`trigger`) |
| `GITHUB_REPOSITORY` が別のリポジトリ、または `repository.full_name` が別 | 拒否(`repository`) |
| `Owner/Repo` のように大文字と小文字だけが違う | 拒否(`repository`) |
| 環境変数のどれかがない、空 | 拒否(`input`) |
| `GITHUB_EVENT_PATH` のファイルがない、JSON でない、オブジェクトでない、1 MiB を超える | 拒否(`input`) |
| 設定のファイルがない、JSON でない、`version` が 1 でない、項目の形が違う | 拒否(`config`) |

## 出力と終了コード(`runGuard(deps): Promise<number>`)

| 結果 | 標準出力(公開される) | Mac のログ | 通知 | 終了コード |
|---|---|---|---|---|
| 受け付け | `runner-guard: accepted` | `accepted run=… attempt=… sha=…` | なし | 0 |
| 拒否 | `runner-guard: job rejected` | `rejected: <条件,…> run=… event=… ref=… workflow_ref=… repository=…`(値は制御文字を `?` にし、200文字で切る) | `本番の Mac で、条件に合わないジョブを拒否しました`(固定の文言)を1回 | 1 |
| ガード自身の想定外の例外 | `runner-guard: job rejected` | `rejected: error <例外の名前>` | 同上 | 1 |

- 標準エラーには何も出さない(公開されるため)。
- ログのディレクトリ `~/Library/Logs/diary-log` がなければ作る(権限 700)。ログに書けなくても、拒否の判定と終了コードは変えない(拒否の側に倒す)。
- 通知は `osascript` を配列の引数で呼び、文言は固定の文字列だけにする。通知に失敗しても終了コードは変えない。
- `deps` は `env`、`readFile`(大きさの上限つき)、`appendLog`、`notify`、`stdout`、`now` を持ち、テストで差し替える。実際の依存は `import.meta.main` の中だけで組み立てる。
