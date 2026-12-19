# Contract: 本番の Mac のガード `runner-guard.ts`

runner の job started のフックで、ジョブの手順の前に実行し、ジョブを受け付けるかを決める(FR-017、research.md §3、§4)。

## ファイルと置き場所

| リポジトリ | 本番の Mac | 所有者と権限 |
|---|---|---|
| `scripts/private/runner-guard.ts` | `/usr/local/libexec/diary-log-runner/runner-guard.ts`(運営者がコピーする) | `root:wheel`、644 |
| `deploy/private/runner/job-started.sh`(雛形) | `/usr/local/libexec/diary-log-runner/job-started.sh`(ホームの外の Node の絶対パスを書き入れる) | `root:wheel`、755 |
| `deploy/private/runner/guard.example.json`(例) | `/usr/local/etc/diary-log-runner/guard.json` | `root:wheel`、644 |
| `deploy/private/runner/runner.env.example`(例) | `<runner のディレクトリ>/.env` | 運営者、600 |

- `runner-guard.ts` は `node:` で始まるモジュールだけを import する(1つのファイルで動く)。テストで import の行を確かめる。
- `job-started.sh` の中身は次の形だけにする(監査 C1、M1)。

  ```sh
  #!/bin/sh
  # runner の job started のフック(007)。ジョブ側の環境変数がガードに届かないよう、環境を空にしてから、
  # ガードが使う7つの GITHUB_* だけを渡して Node を起動する。標準エラーは公開されるため捨てる。
  # コマンドはすべて絶対パスで呼ぶ(PATH や関数の差し替えを受けないため)
  exec 2>/dev/null
  TAINTED=0
  if /usr/bin/env | /usr/bin/grep -E '^(NODE_[A-Za-z0-9_]*|BASH_ENV|ENV|SHELLOPTS|BASHOPTS|PS4|DYLD_[A-Za-z0-9_]*|LD_[A-Za-z0-9_]*|BASH_FUNC_[^=]*)=' >/dev/null; then
    TAINTED=1
  fi
  exec /usr/bin/env -i PATH=/usr/bin:/bin \
    GITHUB_REPOSITORY="$GITHUB_REPOSITORY" GITHUB_EVENT_NAME="$GITHUB_EVENT_NAME" GITHUB_REF="$GITHUB_REF" \
    GITHUB_WORKFLOW_REF="$GITHUB_WORKFLOW_REF" GITHUB_EVENT_PATH="$GITHUB_EVENT_PATH" \
    GITHUB_RUN_ID="$GITHUB_RUN_ID" GITHUB_RUN_ATTEMPT="$GITHUB_RUN_ATTEMPT" \
    DIARY_LOG_GUARD_TAINTED="$TAINTED" \
    '<Node の絶対パス>' /usr/local/libexec/diary-log-runner/runner-guard.ts
  ```

  - 汚染の検出は `grep -q` を使わず、`grep -E '...' >/dev/null` で入力を最後まで読ませる(レビュー R1)。runner はフックの `.sh` を shebang ではなく `bash --noprofile --norc -e -o pipefail` で起動する(actions/runner の `HostContext.GetDefaultShellForScript`、`ScriptHandlerHelpers`)。`grep -q` は最初の一致で終わるため、環境が大きいと `env` が SIGPIPE で失敗し、pipefail によりパイプライン全体が失敗して `TAINTED=0` になる(一致したのに見逃す)。`>/dev/null` なら `env` は最後まで書き終え、パイプラインの終了コードは `grep` の一致の有無だけで決まる。
  - このスクリプトのテストは、runner と同じ `bash --noprofile --norc -e -o pipefail <スクリプト>` で実行し、危険な変数と大きな変数(例 200 KB)を同時に渡したときに `TAINTED=1` になることを確かめる(レビュー R2。tasks.md の T014)。
  - `env -i` により、`NODE_OPTIONS` など Node の動作を変える環境変数、`HOME`、ジョブの `env:` に書かれたほかの値は、ガードの Node に届かない。
  - `TAINTED` は、フックの環境に、runner の運用では設定しない危険な環境変数(Node、シェル、動的リンカーの動作を変えるもの)があったことを示す。あれば、ジョブ側の環境変数がフックに届いているとみなし、ガードは条件 `environment` で拒否する(research.md §3 の「フックの環境」)。
  - `<Node の絶対パス>` は、ホームのディレクトリの外にある Node(例 `/opt/homebrew/bin/node`、`/usr/local/bin/node`)にする。nvm などホームの下の Node は使わない(パスにユーザー名が入り、ジョブの権限で書き換えられるため。監査 L2)。
- 本番の Mac のガードを更新するのは、運営者がリポジトリの差分を確かめてから、手でコピーし直したときだけ。自動デプロイはガードに触れない。

## 入力

- 環境変数(`job-started.sh` が渡すものだけ): `GITHUB_REPOSITORY`、`GITHUB_EVENT_NAME`、`GITHUB_REF`、`GITHUB_WORKFLOW_REF`、`GITHUB_EVENT_PATH`、`GITHUB_RUN_ID`、`GITHUB_RUN_ATTEMPT`、`DIARY_LOG_GUARD_TAINTED`。`HOME` は使わない。
- ログの場所は `os.userInfo().homedir` から決める(`~/Library/Logs/diary-log/runner-guard.log`)。環境変数で変えられない。
- イベントの内容と設定のファイル: [data-model.md](../data-model.md) の「ジョブの入力」と「ガードの設定」。
- 設定のファイルの場所は、ガードの中の定数 `/usr/local/etc/diary-log-runner/guard.json`(環境変数で変えられないようにする。ジョブの環境変数は外部から影響を受けうるため)。
- **`GITHUB_EVENT_PATH` の場所の確認**: `realpath` で解決したパスが、設定の `eventPathRoot`(runner の `_work/_temp/_github_workflow` の絶対パスを `realpath` したもの)の直下の `event.json` で、通常のファイルであること。合わなければ `input` で拒否する。ファイル名と場所は runner の実装に依存し、実際のジョブで確かめていないため、合わなければ拒否の側に倒れ、V-1 で気付く(research.md §3)。
- **イベントの内容を条件の正本にする**: きっかけ(`trigger`)の条件は、runner がジョブのために書いたイベントの内容だけで判定する。`workflow_run` のキーは `workflow_run` のイベントの内容にだけあり、PR などの内容(タイトルや本文を外部の人が書ける)からは作れない。環境変数の条件(`event`、`branch`、`workflow`)は、それに重ねる確認とする。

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
| `DIARY_LOG_GUARD_TAINTED=1`(ほかはすべて正しい) | 拒否(`environment`) |
| `DIARY_LOG_GUARD_TAINTED` がない、`0` と `1` 以外 | 拒否(`input`) |
| `GITHUB_EVENT_PATH` が `eventPathRoot` の外(`/tmp/event.json`、`<eventPathRoot>/../x/event.json`、`eventPathRoot` の外を指すシンボリックリンク) | 拒否(`input`) |
| `GITHUB_EVENT_PATH` が `eventPathRoot` の直下だがファイル名が `event.json` でない、ディレクトリ | 拒否(`input`) |
| 環境変数 `GITHUB_EVENT_NAME=workflow_run` などを偽っても、イベントの内容が PR のもの(`workflow_run` のキーがない) | 拒否(`trigger`) |

## 出力と終了コード(`runGuard(deps): Promise<number>`)

| 結果 | 標準出力(公開される) | Mac のログ | 通知 | 終了コード |
|---|---|---|---|---|
| 受け付け | `runner-guard: accepted` | `accepted run=… attempt=… sha=…` | なし | 0 |
| 拒否 | `runner-guard: job rejected` | `rejected: <条件,…> run=… event=… ref=… workflow_ref=… repository=…`(値は制御文字を `?` にし、200文字で切る) | `本番の Mac で、条件に合わないジョブを拒否しました`(固定の文言)を1回 | 1 |
| ガード自身の想定外の例外 | `runner-guard: job rejected` | `rejected: error <例外の名前>` | 同上 | 1 |

- 標準エラーには何も出さない(公開されるため。`job-started.sh` でも捨てる)。
- ログのディレクトリ `~/Library/Logs/diary-log` がなければ作る(権限 700)。ログに書けなくても、拒否の判定と終了コードは変えない(拒否の側に倒す)。
- 通知は `osascript` を配列の引数で呼び、文言は固定の文字列だけにする。通知に失敗しても終了コードは変えない。
- `deps` は `env`、`realpath`、`isFile`、`readFile`(大きさの上限つき)、`appendLog`、`notify`、`stdout`、`now` を持ち、テストで差し替える。実際の依存は `import.meta.main` の中だけで組み立てる。
