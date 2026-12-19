---

description: "Task list for 007-auto-deploy-main (方式 B: self-hosted runner)"
---

# Tasks: main へのマージ後の自動デプロイ

**Input**: Design documents from `/specs/007-auto-deploy-main/`

**Prerequisites**: plan.md, spec.md(`0ea49b8`、方式 B), research.md, data-model.md, contracts/(deploy-workflow.md、runner-guard.md、operator-commands.md、github-ci-status.md), quickstart.md

**作り直しについて**: 2026-12-19 に、方式 A(ADR-0011、launchd の5分ごとの確認)の tasks.md(T001〜T025、T025 以外は完了)を、方式 B(ADR-0012)で作り直した。旧タスクで実装した部品のうち再利用するものは、下の「再利用する既存の成果」に挙げ、タスクにしない。タスクの番号は新しく振り直した(旧番号はコミットの履歴にだけ残る)。

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により、動作を持つコード(`scripts/private/*.ts`)と、契約をテストで確かめるワークフローのファイルは、テストを先に書き、失敗を確かめてから実装する。テストのタスクは、対応する実装のタスクの前に置く。runner の登録、フックの入口のシェルスクリプト、手順書は TDD の対象外とし、quickstart.md の検証(S-1〜S-7、V-1〜V-14)で確かめる。

**Organization**: ユーザーストーリーごとにまとめる。1つのタスクは1回のコミットで終わる大きさにする。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)

## 共通の前提(すべてのタスク)

- 運用のスクリプトは `scripts/private/` に TypeScript で書き、`node scripts/private/<name>.ts` で直接実行する。外部の操作(`git`、`docker`、`osascript`、`fetch`、ファイル、時刻、待ち、環境変数)は `deps` として受け取り、テストでは偽物に差し替える。実際の依存は各ファイルの `if (import.meta.main)` の中(または `process.ts`)だけで組み立てる。
- 単体テストは `scripts/tests/*.test.ts`(Vitest の既存のプロジェクト `scripts`)。npm の依存を加えない。
- 公開されるログ(`job` の標準出力、ガードの標準出力)には、contracts/deploy-workflow.md と contracts/runner-guard.md の形の行だけを出す。Mac のログ、通知、エラーの文言に、本番の設定の値、鍵、利用者のデータ、GitHub の API の応答の本文、例外のメッセージを含めない(憲章 III、FR-006、FR-021)。外部のコマンドは `spawn` に配列で渡し、シェルを通さない。
- 用語、値の形、段階の名前、ログの行の形は data-model.md と contracts/ のとおりにし、タスクの説明と食い違う場合は data-model.md と contracts を優先する。
- コミットメッセージは英語の Conventional Commits で、末尾に `(007)` を付ける。
- 「(運営者)」と付いたタスクは、本番の Mac や GitHub の設定の操作を含むため、運営者が手で行う。LLM は手順書と記録の欄を用意する。

## 再利用する既存の成果(タスクにしない)

research.md §15 のとおり、次は実装済みで、テストも通っている。下のタスクで変える部分以外はそのまま使う。

- `scripts/private/deploy.ts` の出力の行の定義と `parseDeployOutput`(変更なし)。
- `scripts/private/github-ci.ts`: `parseRepoUrl`、`ciResult`、`fetchCiResult`、`SHA_PATTERN`(変更なし)。
- `scripts/private/auto-deploy-state.ts`: 状態の読み書き(`readState`、`updateState`)、ロック(`acquireLock`、`readLock`、`isLockActive`、`releaseLock`、`isAlive`)。T003〜T004 で段階を加える。
- `scripts/private/process.ts`: `runCapture`、`notify`。T001〜T002 で出力の行き先を加える。
- `scripts/private/auto-deploy.ts`: `check()` の判定の流れ(早送り、CI、Docker の待ち、`clean`、`deploy.ts` の実行、戻す、`rollback`)、`retry`、`pause`、`status`、`gitInvocation`、`fetchOutcome`、`createLogger`、`parseSha`。T005 以降で変える。
- 手順書の、デプロイ専用のチェックアウト、本番の操作とバックアップのジョブの移行、main のブランチの保護、マージの運用のルール、失敗の段階ごとの対処の記述(T011、T016、T021 で方式 B に合わせて直す)。

---

## Phase 1: Setup

**Purpose**: 判断の記録(済み)

- ADR-0012 の Status を「採用」に、ADR-0011 を「置き換え済み」にする作業は、この plan(Solution Architect)で済ませた。タスクにしない。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのユーザーストーリーが使う部品の変更

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [x] T001 [P] `scripts/tests/process.test.ts` に、`runCapture` の出力の行き先のテストを加える(失敗を確かめる)。実際の子のプロセス(`process.execPath` と `-e`)で検証する。
  - `output: (chunk: string) => void` を渡すと、子の標準出力と標準エラーの両方がそれに渡り、親の標準出力と標準エラー(`process.stdout.write`、`process.stderr.write` を spy)には何も書かれない。戻り値の `stdout` は従来どおり子の標準出力だけ。
  - 起動に失敗した場合の説明(`<command> を起動できませんでした`)も `output` に渡る。
  - `output` を渡さない場合は従来どおり(既存のテストが通り続ける)。
- [x] T002 `scripts/private/process.ts` の `CaptureOptions` に `output` を加えて T001 を通す。既存の呼び出しの動作は変えない。
- [x] T003 [P] `scripts/tests/auto-deploy-state.test.ts` に、段階 `network` と `lock` のテストを加える(失敗を確かめる)。`readState` が `lastFailure.stage` に `network`、`lock` を受け付け、`rollback` の `failedStage` には受け付けない(data-model.md の「失敗の段階」)。`config` は従来どおり記録できない。
- [x] T004 `scripts/private/auto-deploy-state.ts` の `FailureStage` と記録できる段階に `network`、`lock` を加え、T003 を通す。

**Checkpoint**: `npm run test -- --project scripts` が通る。既存の動作は変わらない

---

## Phase 3: User Story 1 - GitHub の画面でマージした変更が自動で本番に反映される (Priority: P1) 🎯 MVP(US2 と合わせて)

**Goal**: main へのマージの CI が成功すると、デプロイのワークフローのジョブで、そのコミットが運営者の操作なしで本番に反映される。マージがない間は何もしない。公開されるログは1行の要約だけ

**Independent Test**: quickstart.md の V-1、V-2、V-3、V-4、V-13。**本番で runner を登録するのは US2(ガード)の後**(T015 の手順書の順番)

### Tests for User Story 1 ⚠️

- [x] T005 [US1] `scripts/tests/auto-deploy.test.ts` に、サブコマンド `job` の判定と入出力のテストを加える(失敗を確かめる)。既存のテストのうち、引数なしの確認と `transient` を前提にしたものは、この方式に合わせて書き換える(何を書き換えたかをコミットメッセージの本文に書く)。
  - `parseCommand(argv)`: `['job']`、`['status']`、`['pause']`、`['resume']`、`['retry']` → それぞれ。`[]`(引数なし)、ほかの引数、2つ以上 → `undefined`(使い方を出して終了コード 2)。
  - `jobInput(env, readFile)`: `GITHUB_EVENT_PATH` の JSON の `workflow_run.head_sha` と `GITHUB_RUN_ATTEMPT`、`GITHUB_RUN_ID` を data-model.md の「ジョブの入力」の形で検証して `{ sha, attempt, runId }` を返す。ファイルがない、1 MiB を超える、JSON でない、`head_sha` が40桁の16進数でない、`GITHUB_RUN_ATTEMPT` が正の整数でない → `undefined`。`GITHUB_RUN_ID` が形に合わなければ `runId: 'unknown'`。
  - `jobEnvKeysToRemove(env)`: `GITHUB_`、`ACTIONS_`、`RUNNER_` で始まるキーだけを返す(`PATH`、`HOME` などを含まない)。
  - `check(deps, target)`(対象のコミットを受け取る形。`target` を渡さない場合は main の先頭が対象):
    - **superseded**(FR-002): `target` が `mainHead` と異なれば、`isAncestor`、`ciResult`、`runDeploy`、`notify` を呼ばず、ログ `skipped (superseded): <target>`、結果 `superseded`。
    - **up-to-date**: `target == mainHead == head` なら、ログ `up-to-date: <SHA>`、結果 `up-to-date`。`runDeploy` を呼ばない。
    - **ci-pending、ci-failed**(US1-2、US1-3): 既存と同じく更新しない。
    - **deployed**(US1-1、US1-6): 既存と同じ順で更新し、ログ `deployed <SHA>. backup before the update: <名前>`。
  - **ロックを待つ**(FR-010、仕様の Edge Cases): `job` の経路では、`acquireLock` が取れなければ `sleep(15_000)` を挟んで再び試し、取れた時点で判定を続ける。
  - `publicSummary(outcome, sha, stage?)`: data-model.md の「確認の結果」の公開される要約の列のとおりの1行を返す(`deployed`、`skipped (…)`、`failed (<段階>)`、SHA のない `failed (config)`)。
  - `runJob(deps)`(`job` の全体。`deps` は `CheckDeps` に `env`、`readFile`、`removeEnv`、`stdout` を加えたもの):
    - `jobInput` が `undefined` なら、`config` の失敗(通知 `自動デプロイの設定を確かめてください(config)`、ログ)、標準出力 `auto-deploy: failed (config)`、終了コード 1。
    - 入力を読んだ後、`removeEnv(jobEnvKeysToRemove(env))` を呼んでから `check` を呼ぶ(順番を確かめる)。
    - **標準出力(公開される)には、`publicSummary` の1行だけを書く**。`runDeploy` の出力、バックアップの名前、ログの行は標準出力に書かれない(偽物の `runDeploy` の出力に `diary-20261219-...dump.age` と `/Users/someone` を入れ、`stdout` に含まれないことを確かめる。FR-021、SC-009)。
    - `check` が例外を投げた場合は、ログに例外の名前だけを書き、要約 `auto-deploy: failed (deploy) <SHA>`、終了コード 1。
    - Mac のログの各行に `run=<runId> attempt=<n>` が付く。
  - 開発用の作業ディレクトリに触れないこと(US1-5)は、`deps` にその場所を渡す手段がないことで構造的に保証する(テストのコメントに書く)。

### Implementation for User Story 1

- [x] T006 [US1] `scripts/private/auto-deploy.ts` に `parseCommand` の変更、`jobInput`、`jobEnvKeysToRemove`、`check(deps, target)`(`superseded`、ロックの待ちの選択)、`publicSummary`、`runJob` を実装し、T005 を通す。`check` の既存の判定の流れは共有し、重複させない(憲章 VII)。T017 までの間、既存の結果 `transient` は、`job` では要約 `auto-deploy: failed (network) <SHA>`、終了コード 1 として扱う(記録と通知は T017 で加える)。
- [x] T007 [US1] `scripts/private/auto-deploy.ts` の `if (import.meta.main)` に `job` を加え、実際の依存で組み立てる。
  - `log` は Mac のログ(`~/Library/Logs/diary-log/auto-deploy.log`)にだけ書く(`job` では標準出力に書かない)。git と `runDeploy` の `runCapture` には `output` に Mac のログへの追記を渡す(T002)。
  - `removeEnv` は `delete process.env[key]`。`stdout` は `process.stdout.write`。
  - 想定外の例外も標準エラーに出さない(ワークフローでは `2>/dev/null` だが、ここでも受け止める)。
  - 終了コードは contracts/operator-commands.md の「確認の終了コード」。使い方の文言 `USAGE` を `job` を含む形に改める。
- [x] T008 [P] [US1] `scripts/tests/workflows.test.ts` を書く(失敗を確かめる)。contracts/deploy-workflow.md の規則 W1〜W9 を、`.github/workflows/*.yml` を文字列として読んで確かめる(YAML の依存を加えない)。W7 は、`deploy.yml` 以外のすべてのファイルについて確かめる。
- [x] T009 [US1] `.github/workflows/deploy.yml` を contracts/deploy-workflow.md の内容で加え、T008 を通す。`ci.yml` は変えない。
- [x] T010 [P] [US1] `deploy/private/com.diary-log.auto-deploy.plist` を削除する(SC-008、research.md §16)。ほかのファイルからの参照(`README.md`、`docs/operations/private-hosting.md`)は T011 で直す。
- [x] T011 [US1] `docs/operations/private-hosting.md` の「7. 自動デプロイ」を方式 B に書き直し、`README.md` を更新する(FR-014、FR-015)。
  - 7.1 仕組みの説明(GitHub の画面でのマージ → CI → Deploy のワークフロー → 本番の Mac の runner → ガード → `auto-deploy.ts job`)。マージがない間は何もしないこと。公開されるログに出るもの(contracts/deploy-workflow.md)。
  - 7.2 準備: マージの運用のルール(main へのマージは運営者だけが内容を確かめてから行い、エージェントはマージしない。`deploy.yml` の変更は本番の Mac で動くコードの変更として特に注意して確かめる)。GitHub の設定(quickstart.md の S-1: ブランチの保護、フォークの承認、ワークフローの権限)。デプロイ専用のチェックアウト(S-2)と、本番の操作とバックアップのジョブの移行(既存の記述を残す)。古い launchd のジョブの解除(S-3)。
  - runner の登録は 7.3(T015)で書き、**ガードの導入より前に runner を登録、起動しない**ことを 7.2 の冒頭に書く。
  - 6 の手での更新の手順は「`pause` → `status` で `running: no` → `git pull --ff-only && npm run private:deploy` → `resume`」のまま、`resume` で必要なら最新に更新されることを書き加える。
  - `README.md`: 自動デプロイの説明を「GitHub の画面で main にマージすると、CI の成功の後に本番の Mac の runner で自動で更新される」に改め、launchd の記述を消す。

**Checkpoint**: 単体テストが通る。US2 の後に quickstart.md の V-1〜V-4 を実施できる

---

## Phase 4: User Story 2 - 本番の Mac で、マージ以外のきっかけのジョブが動かない (Priority: P1)

**Goal**: 本番の Mac の runner は、手順の前にガードでジョブを確かめ、main へのマージで起きた main の `deploy.yml` のジョブ以外を、手順を1つも実行せずに拒否し、Mac のログと通知で知らせる(FR-017)

**Independent Test**: quickstart.md の S-4(手元での模擬)、V-5(テスト用のブランチから `pull_request`、`workflow_dispatch`、main 以外への push、タグ、書き換えた `deploy.yml`、できればフォークの PR を起こし、すべて拒否され、`/tmp/diary-log-guard-breach` が作られず、拒否の理由が `runner-guard.log` に残ることを確かめる)、V-6、V-7

### Tests for User Story 2 ⚠️

- [x] T012 [US2] `scripts/tests/runner-guard.test.ts` を書く(失敗を確かめる)。contracts/runner-guard.md のとおりに検証する。
  - `parseGuardConfig(text)`: data-model.md の「ガードの設定」の制約。合う場合は設定を、合わない場合(JSON でない、`version` が 1 でない、項目がない、形が違う)は `undefined` を返す。`ciWorkflow` は `.github/workflows/ci.yml` と `.github/workflows/ci.yml@refs/heads/main` だけを受け付け、ほかの ref(`@refs/heads/feature` など)や形は拒否する(監査 L1)。`eventPathRoot` は `/` で始まり `..` を含まないこと。
  - `evaluateJob(env, event, config)`: contracts/runner-guard.md の「単体テストで確かめる例」の表の**すべての行**を、1行につき1つのテストにする(受け付けは2行、拒否は残りのすべて)。拒否の場合は、合わなかった条件の名前の集合が表のとおりであること(`config` と `input` はその1つだけ)。比較は完全な一致で、大文字と小文字、前後の空白を同一視しないこと。
  - **フックの環境(監査 C1)**:
    - `DIARY_LOG_GUARD_TAINTED=1` なら、ほかがすべて正しくても `environment` だけで拒否する。ないとき、`0`、`1` 以外は `input`。
    - `GITHUB_EVENT_PATH` の `realpath`(`deps.realpath`)が `eventPathRoot` の `realpath` の直下の `event.json` で、`deps.isFile` が真の場合だけ読む。外(`/tmp/event.json`、`..` を含むパス、外を指すシンボリックリンクを模した `realpath` の結果)、ファイル名が違う、ディレクトリなら、`readFile` を呼ばずに `input` で拒否する。
    - 環境変数の `GITHUB_EVENT_NAME`、`GITHUB_REF`、`GITHUB_WORKFLOW_REF` を `workflow_run` のものに偽っても、イベントの内容が PR のもの(`workflow_run` のキーがない)なら `trigger` で拒否する。
    - ガードは `env.HOME` を読まない(`env` に `HOME=/tmp/x` を入れても、`appendLog` に渡るパスが `deps.homedir` から決まる)。
  - `sanitizeForLog(value)`: 制御文字(改行、`\u0000`、`\u007f` など)を `?` にし、200文字で切る。
  - `runGuard(deps)`(`deps`: `env`、`readFile(path, maxBytes)`、`appendLog`、`notify`、`stdout`、`now`):
    - 受け付け: `stdout` に `runner-guard: accepted` だけ、ログに `accepted run=… attempt=… sha=…`、通知なし、終了コード 0。
    - 拒否: `stdout` に `runner-guard: job rejected` だけ(条件の名前や受け取った値を含まない)、ログに `rejected: <条件,…>` と値(改行を含むブランチの名前が1行のまま `?` になること)、通知 `本番の Mac で、条件に合わないジョブを拒否しました` を1回、終了コード 1。
    - 設定のファイルが読めない → `config` で拒否。`GITHUB_EVENT_PATH` が読めない、上限を超える → `input` で拒否。
    - `appendLog` や `notify` が例外を投げても、拒否の終了コード 1 は変わらない。受け付けの判定の後に `appendLog` が失敗しても 0 のまま(ログの失敗で受け付けを拒否に変えない理由をテストのコメントに書く。ただし設定やイベントが読めない場合は必ず拒否)。
    - `evaluateJob` などが想定外の例外を投げた場合 → `rejected: error <名前>`、終了コード 1。
    - 設定のファイルのパスは定数 `/usr/local/etc/diary-log-runner/guard.json` で、環境変数で変えられない(`env` に何を入れても `readFile` に渡るパスが変わらない)。
  - **単独で動くこと**: `scripts/private/runner-guard.ts` の `import` の行がすべて `node:` で始まることを、ファイルの内容を読んで確かめる(Mac にコピーして使うため。contracts/runner-guard.md)。

### Implementation for User Story 2

- [x] T013 [US2] `scripts/private/runner-guard.ts` を実装し、T012 を通す。ログの場所は `os.userInfo().homedir` から決め、`process.env.HOME` を使わない。`GITHUB_EVENT_PATH` の場所の確認は `fs.realpathSync` と `fs.statSync` で行う。冒頭のコメントに、Mac にコピーして使うためほかのモジュールを import しないこと、SHA の形などを `github-ci.ts` と重複して持つのは意図したものであること(plan.md の Constitution Check の VII)を書く。`import.meta.main` で、実際の `process.env`、大きさの上限つきの読み込み、`~/Library/Logs/diary-log/runner-guard.log`(ディレクトリは 700 で作る)への追記、`osascript` による通知(配列の引数)、`process.stdout.write` を組み立て、`process.exitCode` に終了コードを入れる。標準エラーには何も出さない。
- [x] T014 [P] [US2] runner の雛形を `deploy/private/runner/` に加える: `job-started.sh`(contracts/runner-guard.md の形そのまま: `exec 2>/dev/null`、危険な環境変数の確認と `DIARY_LOG_GUARD_TAINTED`、`/usr/bin/env -i PATH=/usr/bin:/bin` と7つの `GITHUB_*` だけを渡す `exec`、コマンドはすべて絶対パス。`<Node の絶対パス>` はホームの外の Node に置き換える前提のコメント)、`guard.example.json`(data-model.md の例。`eventPathRoot` の値は `<eventPathRoot>` の置き換え用の文字列)、`runner.env.example`(`ACTIONS_RUNNER_HOOK_JOB_STARTED` と `DIARY_LOG_DEPLOY_DIR`)。`sh -n deploy/private/runner/job-started.sh` で構文を確かめる。
  - **`job-started.sh` の実際の動作の確認(監査 C1)**: `scripts/tests/runner-guard.test.ts` に、`job-started.sh` の `<Node の絶対パス>` を `process.execPath` に、ガードのパスを、受け取った環境変数を JSON で一時のファイルに書くだけの小さなスクリプトに置き換えた写しを一時のディレクトリに作り、`child_process` で実行するテストを加える。親の環境に `NODE_OPTIONS`(一時のファイルを作るもの)、`HOME=/tmp/x`、`FOO=bar`、`GITHUB_TOKEN=x` を入れて実行し、(1) 受け取った環境が `PATH`、7つの `GITHUB_*`、`DIARY_LOG_GUARD_TAINTED` だけであること、(2) `DIARY_LOG_GUARD_TAINTED` が `1` になること、(3) `NODE_OPTIONS` の一時のファイルが作られないこと、(4) 危険な環境変数がない場合は `0` になること、(5) 標準エラーに何も出ないこと、(6) 危険な変数と大きな変数(200 KB)を同時に渡しても `DIARY_LOG_GUARD_TAINTED` が `1` になること(レビュー R1)、を確かめる。スクリプトは runner と同じ `bash --noprofile --norc -e -o pipefail <スクリプト>` で実行する(`/bin/sh` ではない。レビュー R2)(テストを先に書き、雛形を加えて通す)。`guard.example.json` が `parseGuardConfig` で受け付けられる(`<owner>/<repo>` を置き換えた場合)ことを T012 のテストに1つ加えてよい。
- [x] T015 [US2] `docs/operations/private-hosting.md` に「7.3 本番の Mac の runner とガード」を加える(FR-014、FR-016、FR-017、FR-019、FR-022)。
  - 順番: ガードの導入(quickstart.md の S-4。root の所有、コピーして置くこと、リポジトリのファイルを参照しないこと、ホームの外の Node を使うこと、`eventPathRoot`)→ 手元での模擬(S-4。`NODE_OPTIONS` の例を含む)→ Mac の名前の確認(S-5。Tailscale のマシンの名前を先に固定する理由)→ runner の取得、SHA-256 とセキュリティ勧告の確認、登録(S-6 のオプション: このリポジトリだけ、名前、ラベル、`--no-default-labels`、`_work`、`--disableupdate`)→ `.env` と `.path` → `svc.sh install`、`start` → **直後に V-5 g**(ジョブ側の環境変数がフックに届かないこと。届けばすぐに止めて登録を外し、人間に相談する。g が終わるまで PR のワークフローを承認しない。research.md §3、§18)→ V-5 の残りのきっかけ。
  - **ガードを更新する手順**: リポジトリの `runner-guard.ts` の差分を運営者が確かめてから、S-4 の `install` をやり直す。自動では更新されないこと。runner を入れ直した後、更新された後は V-5(特に g)をやり直すこと。`ciWorkflow` と `eventPathRoot` を変えるのは、実際の値を確かめ人間が承認した後に、完全一致の値でだけ(監査 L1)。
  - **拒否されたジョブを見つけたときの対処**: `runner-guard.log` の条件と値を確かめる。外部の人のジョブなら PR を閉じる、フォークの承認の設定(S-1)を確かめる。正しいはずのデプロイのジョブが拒否された場合は、条件を緩めずに原因(`GITHUB_WORKFLOW_REF`、`workflow_run.path` の形など。research.md §3)を確かめる。
  - **止める、登録を外す**(FR-022): `./svc.sh stop`、`./svc.sh uninstall`、GitHub の画面のトークンで `./config.sh remove`、フックとガードの削除(`sudo rm -r /usr/local/libexec/diary-log-runner /usr/local/etc/diary-log-runner`)。runner の安全が疑わしいときはまず止めること。
  - **runner の自動の更新を止める**(登録のオプション `--disableupdate`。監査 H1)。理由(V-5 g で確かめたのは「その版の」フックの環境の挙動で、自動の更新は運営者の知らないうちに版を変えるため)を書く。
  - **runner の手での更新**(quickstart.md の「runner の手での更新」): `./svc.sh stop` → 新しい版の取得、SHA-256 と勧告の確認 → 配布物の置き換え(`.runner`、`.credentials*`、`.env`、`.path`、`_work` は残す)→ `./svc.sh start` → ほかのジョブより前に V-5 g → 版と結果の記録。`actions/runner` を Watch(Releases と Security alerts)して修正を知ること。古い版を GitHub が受け付けなくなった場合はジョブが待ちのままになる(安全な側)ので、その場合も同じ手順で更新すること。

**Checkpoint**: 単体テストが通り、quickstart.md の S-4、V-5〜V-7 を実施できる。**US1 と US2 が揃った時点で、本番で runner を有効にできる**

---

## Phase 5: User Story 3 - 失敗に気付き、やり直せる (Priority: P1)

**Goal**: 失敗は段階とともに Mac の通知、Mac のログ、GitHub の結果で示され、自動では繰り返されない。GitHub の画面での再実行か Mac の `retry` でやり直せる

**Independent Test**: quickstart.md の V-8、V-9、V-10、V-12

### Tests for User Story 3 ⚠️

- [x] T016 [US3] `scripts/tests/auto-deploy.test.ts` に、ジョブの失敗とやり直しのテストを加える(失敗を確かめる)。
  - **deploy の段階の失敗**(US3-1、US3-5): 既存の段階ごとのテストを `job` の経路でも確かめる。通知1回、記録、ログ、要約 `auto-deploy: failed (<段階>) <SHA>`、終了コード 1。
  - **network**(FR-013): `fetchMain` が失敗、または `ciResult` が `transient` なら、更新せず、`lastFailure = { commit: <target>, stage: 'network', at }` を記録し、通知 `自動デプロイに失敗しました(network、<SHA の先頭7文字>)` を1回、要約 `failed (network)`、終了コード 1。`retry`、`resume` で `target` がなく fetch に失敗した場合は、記録せずに通知とログだけ(data-model.md)。結果 `transient` を返す経路が残っていないこと。
  - **lock**: ロックを60分(240回)待っても取れなければ、`lock` の失敗として記録と通知(`sleep` の回数で確かめる)。`retry`、`resume` は待たずに `busy`。
  - **繰り返さない**(US3-2、FR-007): 試行1回目で `target == lastFailure.commit` なら、`isAncestor`、`ciResult`、`runDeploy`、`notify` を呼ばず、要約 `skipped (known-failure)`、終了コード 0。
  - **新しいコミット**(US3-3): `lastFailure.commit` と異なる `target`(main の先頭)なら通常どおり更新する。
  - **GitHub の画面での再実行**(US3-4、FR-008): 試行2回目以上で `target == lastFailure.commit` なら、`updateState({ lastFailure: null })` を呼んでから判定して更新する。`rollback` の記録は、`head == previous` の場合だけ消して続け、そうでなければ通知せずに要約 `failed (rollback)`、終了コード 1。試行2回目以上でも `target` が `lastFailure.commit` と異なれば、記録を消さない。
  - **config**: `job` で状態のファイルが壊れている、`origin` の URL が不正 → 通知、要約 `failed (config)`、終了コード 1。記録しない。
  - 失敗の結果の通知、ログ、要約に、`runDeploy` の出力の本文が含まれないこと。
- [x] T017 [US3] `scripts/private/auto-deploy.ts` に、T016 の失敗とやり直しの経路を実装し、T016 を通す。`transient` の結果と、それを扱う分岐を消す。
- [x] T018 [US3] `docs/operations/private-hosting.md` の「失敗に気付く、やり直す」の節を方式 B に合わせて直す。
  - 失敗に気付く場所: Mac の通知、Mac のログ、GitHub の Deploy の結果(公開されるのは段階の名前だけ)。GitHub からのメールの通知が別に届く場合があること。
  - やり直し: 原因を直してから、GitHub の画面で Deploy のジョブを再実行する、または Mac で `retry`。
  - 失敗の段階ごとの表に `network`(GitHub に到達できない。接続が戻ってから再実行)と `lock`(別の更新が60分以上続いている。`status` の `running` を確かめる)を加え、`config` の通知が「5分ごと」ではなく「ジョブのたび」になったことに直す。一時的な失敗が通知されないという記述を消す。
  - **ジョブが GitHub 側で取り消された場合**(Mac が長く止まっていた): 自動では反映されないため、再実行か `retry` で反映する(仕様の Edge Cases)。runner が止まっている場合、ジョブは Queued のまま待つこと。
  - Deploy のジョブを GitHub の画面で取り消さないこと(更新の途中で止まるおそれ)。固まった場合の確かめ方と止め方は既存の記述を残す。

**Checkpoint**: 単体テストが通り、quickstart.md の V-8〜V-10、V-12 を実施できる

---

## Phase 6: User Story 4 - 自動デプロイを一時停止し、再開する (Priority: P2)

**Goal**: 一時停止の間のジョブは何もせずに記録だけ残し、再開の操作で CI に成功した main の先頭に1回で更新される

**Independent Test**: quickstart.md の V-11

### Tests for User Story 4 ⚠️

- [x] T019 [US4] `scripts/tests/auto-deploy.test.ts` に、一時停止と再開のテストを加える(失敗を確かめる)。
  - **一時停止中のジョブ**(US4-1、FR-009): `paused` なら、`acquireLock`、`fetchMain` を呼ばず、状態を書かず、ログ `skipped (paused): <SHA>`、要約 `auto-deploy: skipped (paused) <SHA>`、終了コード 0。
  - **resume**(US4-2): `updateState({ paused: false })` を呼んでから、`target` なしで `check` を1回行う。一時停止の間に複数のコミットが入っていても、main の先頭の1つだけで判定し、`runDeploy` は1回だけ。状態のファイルが壊れていれば書かずに終了コード 1。ロックが取れなければ `busy`。
  - `pause` は従来どおり `paused` だけを書く。`status`(US4-3)は従来の出力に `guard log: ~/Library/Logs/diary-log/runner-guard.log` の行を加える(contracts/operator-commands.md)。
  - 一時停止が更新の途中で消えないこと(既存のテスト)が、`job` の経路でも成り立つ。
- [x] T020 [US4] `scripts/private/auto-deploy.ts` に、一時停止中のジョブの扱い、`resume` の確認、`status` の行を実装し、T019 を通す。
- [x] T021 [US4] `docs/operations/private-hosting.md` の「一時停止と再開」を直す。一時停止の間のジョブは成功の扱いで `skipped (paused)` になること、`resume` で必要なら最新に更新されること(定期的な確認がないため)、復元(5)と手での更新(6)の前後の手順(`pause` → `running: no` → 作業 → `resume`)、一時停止は再起動の後も保たれること(US4-3、US4-4)。

**Checkpoint**: すべての単体テストが通り、quickstart.md の V-11 を実施できる

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T022 [P] `docs/operations/release-checklist.md` の「007 自動デプロイ」の節を、quickstart.md の S-1〜S-7 と V-1〜V-14 の表(確かめること、日付、結果、備考)に作り直す。V-5 は a〜g のきっかけごとに行を分け、g を最初の行にして「S-6 の直後と、runner を手で更新するたびに行う。`environment` が出たら止めて相談」と書く。g の行には**確かめた runner の版**(`./config.sh --version`)の欄を設け、更新のたびに行を足して記録できるようにする(監査 H1)。c と f の行には「試せなかった場合は理由と代わりに確かめたもの(T012、S-1)を書く」欄を設ける(監査 L3)。
- [x] T023 リポジトリ全体から、方式 A の名残(`com.diary-log.auto-deploy`、「5分ごと」、`StartInterval`、引数なしの `private:auto-deploy`、`transient`)を `grep` で探し、`specs/007-auto-deploy-main/` の履歴の説明と ADR-0011 以外にあれば直す。
- [x] T024 `npm run verify`(型検査、lint、テスト、脆弱性検査、秘密情報の検査)を実行し、すべて成功することを確かめる。`scripts/private/runner-guard.ts` と新しいテストが型検査と lint の対象に含まれることを確かめる。問題があれば修正してコミットする。
- [ ] T025 (運営者) この機能が main にマージされた後、quickstart.md の S-1〜S-7 と V-1〜V-14 を行い、結果を `docs/operations/release-checklist.md` に記録する。S-6 の直後に V-5 g を行い、ジョブ側の環境変数がフックに届いた証拠があれば runner を止めて相談する。V-1 や V-5 でガードの条件が実際のイベントと合わない場合は、条件を緩めずに作業を止めて相談し、承認を得た場合だけ実際の値に完全一致で合わせる。

---

## 受け入れ条件とタスクの対応

| 受け入れ条件 / 要件 | テスト | 実装・文書 | 手での検証 |
|---|---|---|---|
| US1-1 マージと CI の成功の後、10分以内に既存の手順で更新 | T005、T008 | T006、T007、T009 | V-1 |
| US1-2 CI の実行中は何もしない | T005、T008(`workflow_run` の completed) | T006、T009 | V-3 |
| US1-3 CI の失敗では何もしない | T005、T008(W5)、既存の github-ci.test.ts | T006、T009 | V-3 |
| US1-4 マージがない間は確かめに行かない | T005(引数なしの廃止)、T008(W1) | T006、T009、T010、T011 | V-4 |
| US1-5 開発用の作業ディレクトリを変えない | T005(構造) | T007、T011 | V-2 |
| US1-6 反映したコミットとバックアップの名前を Mac のログに | T005 | T006、T007 | V-1 |
| US1-7 公開されるログはコミット、成否、段階だけ | T001、T005(`runJob` の標準出力)、T008(W9)、T012(ガードの出力) | T002、T007、T009、T013 | V-13 |
| US2-1 フォークの PR は承認なしに始まらず、承認されても拒否 | T012 | T013、T015(S-1 の設定) | V-5 f |
| US2-2 main 以外の push、PR、手での起動などを拒否 | T012 | T013、T014、T015 | V-5 a〜d |
| US2-3 `deploy.yml` 以外のワークフローのファイルを拒否 | T012 | T013 | V-5 e |
| US2-4 拒否の理由を Mac のログに、通知 | T012 | T013 | V-5、V-6 |
| US2-5 runner はこのリポジトリだけ、他のワークフローは指定しない | T008(W7、W8) | T009、T015 | V-7 |
| US3-1 失敗の段階を通知、ログ、GitHub の結果で | T016 | T017 | V-8 |
| US3-2 自動で繰り返さない | T016 | T017 | V-8 |
| US3-3 新しいコミットでは試す | T016 | T017 | V-9 |
| US3-4 再実行、`retry` でやり直せる | T016 | T017、T018 | V-8 |
| US3-5 保存形式の変更の失敗で古い版が動く | 既存の deploy.test.ts、T016 | (`deploy.ts` を変えない) | — |
| US4-1 一時停止中は更新せず記録 | T019 | T020 | V-11 |
| US4-2 再開で最新に1回で更新 | T019 | T020 | V-11 |
| US4-3 一時停止中であることがわかる | T019 | T020 | V-11 |
| US4-4 一時停止中も手で更新できる | — | T011、T021 | V-11 |
| FR-001 マージと CI の成功で1回、定期的に確かめない | T005、T008 | T006、T009、T010 | V-1、V-4 |
| FR-002 main の先頭で CI がすべて成功の場合だけ、先頭でなければ何もしない | T005(superseded)、T008(W5) | T006、T009 | V-3、V-14 |
| FR-003 早送りだけ | 既存のテスト、T016 | T017 | V-10 |
| FR-004 デプロイ専用のチェックアウト、runner の作業の場所に設定と鍵を置かない | T005(構造) | T011、T015 | V-2、V-13 |
| FR-005 既存の更新の手順をそのまま使う | 既存のテスト | (`deploy.ts` を変えない) | V-1 |
| FR-006 通知とログに秘密を含めない、GitHub 以外に送らない | T005、T012、T016 | T007、T013、T017 | V-13 |
| FR-007 自動で繰り返さない | T016 | T017 | V-8 |
| FR-008 再実行と `retry` | T016 | T017、T018 | V-8 |
| FR-009 一時停止、再開、状態、再起動の後も保つ | T019、既存のテスト | T020、T021 | V-11 |
| FR-010 同時に2つ実行しない | T005(ロックの待ち)、T008(W6)、T016(lock) | T006、T009、T017 | V-12、V-14 |
| FR-011 待ち受けを作らない、書き込みの認証情報を置かない・使わない、トークンは読み取り以下 | T008(W2)、既存の `gitInvocation` のテスト、T005(環境変数の削除) | T006、T009、T015 | V-13 |
| FR-012 成功をコミットとバックアップの名前とともに記録 | T005 | T006 | V-1 |
| FR-013 GitHub に到達できなければ失敗として通知 | T016 | T017 | V-12 |
| FR-014 運営者向けの文書 | — | T011、T015、T018、T021、T022 | S-1〜S-7 |
| FR-015 手での更新 | — | T011、T021 | V-11 |
| FR-016 runner をこのリポジトリのデプロイ専用に | T008(W4、W7) | T009、T015 | V-7 |
| FR-017 Mac 側で手順の前にジョブを確かめる、条件と処理は Mac に(ジョブ側の環境変数で緩められないことを含む) | T012、T014(`job-started.sh` の環境) | T013、T014、T015 | S-4、V-5(g を含む)、V-6 |
| FR-018 きっかけは main の更新と CI の成功だけ | T008(W1、W5) | T009 | V-5 |
| FR-019 フォークの PR の承認、Actions の PR の作成と承認を無効に | — | T011、T015 | S-1、V-5 f |
| FR-020 外部の action を使わない | T008(W3) | T009 | V-7 |
| FR-021 公開されるログの最小化 | T001、T005、T008(W9)、T012 | T002、T007、T009、T013、T015(S-5) | V-13 |
| FR-022 runner を止めて登録を外せる | — | T015 | V-14 |
| SC-001 / SC-003 10分以内、運営者の操作0回 | — | — | V-1 |
| SC-002 CI が成功していないコミットで更新0回 | T005、T008 | T006、T009 | V-3 |
| SC-004 1つのコミットについて通知1回 | T016 | T017 | V-8 |
| SC-005 開発用の作業ディレクトリの変更0件 | T005(構造) | T007 | V-2 |
| SC-006 一時停止の間の更新0回 | T019 | T020 | V-11 |
| SC-007 マージ以外のきっかけで手順の実行0回 | T012、T014 | T013、T014 | V-5 a〜g |
| SC-008 マージがない間に確かめに行った回数0回 | T005、T008 | T009、T010 | V-4 |
| SC-009 公開されるログに秘密やパスが出た件数0件 | T005、T012 | T007、T013 | V-13 |
| Edge: スリープ、停止中のマージ、複数のジョブ | T005(superseded) | T009(`concurrency`) | V-14 |
| Edge: ジョブが GitHub 側で取り消された | — | T018 | — |
| Edge: 最新の CI が失敗、1つ前は成功 | T005(main の先頭だけ、superseded) | T006 | — |
| Edge: CI の再実行で成功 | 既存の github-ci.test.ts | (`workflow_run` が再び起きる) | V-3 |
| Edge: ジョブが届いた時に main の先頭でない | T005 | T006 | V-14 |
| Edge: 履歴の書き換え | 既存のテスト | — | V-10 |
| Edge: 前の更新が終わっていない | T005、T016 | T006、T017 | V-12 |
| Edge: 実行中に GitHub に到達できない | T016 | T017 | V-12 |
| Edge: デプロイ専用のチェックアウトの未コミットの変更 | 既存のテスト | — | — |
| Edge: 毎時のバックアップと同時 | — | (research.md §15。変更なし) | — |
| Edge: 復元の手順の実行中 | — | T021 | — |
| Edge: runner が止まっている | — | T018 | V-14 |
| Edge: 確かめる条件の設定が読めない | T012 | T013 | V-6 |

---

## Dependencies & Execution Order

### Phase Dependencies

- **Foundational (Phase 2)**: T001→T002、T003→T004。すべての US がこの Phase に依存する。
- **US1 (Phase 3)**: Phase 2 の後。T005→T006→T007。T008→T009 と T010 は T005〜T007 と並行できる。T011 は T007、T009、T010 の後。
- **US2 (Phase 4)**: Phase 2 の後(US1 と独立。`runner-guard.ts` は別のファイル)。T012→T013。T014 は並行できる。T015 は T011、T013、T014 の後(同じ手順書の節の順番のため)。
- **US3 (Phase 5)**: US1 の後(`auto-deploy.ts` の `job` を拡張する)。T016→T017→T018。
- **US4 (Phase 6)**: US3 の後(同じファイル `auto-deploy.ts` と `auto-deploy.test.ts` を変更するため)。T019→T020→T021。
- **Polish (Phase 7)**: すべての後。T025 はこの機能が main にマージされた後。

### Parallel Opportunities

- Phase 2: T001 と T003 は別のファイルのため並行できる。
- US1 と US2 のテストと実装(T005〜T009 と T012〜T014)は、別のファイルのため並行できる。
- Phase 7: T022 は T023、T024 と並行できる。

## Implementation Strategy

### MVP First

1. Phase 2 を終える。
2. US1(Phase 3)と US2(Phase 4)を終える。**US1 だけでは、ガードのない runner を動かすことになるため、本番で runner を登録するのは US2 の後**(US1 と US2 はどちらも P1)。
3. 単体テストと quickstart.md の S-1〜S-7、V-1〜V-7、V-13 で確かめる。

### Incremental Delivery

1. US1 + US2 → 本番で有効にできる最小の単位。
2. US3 → 失敗の通知とやり直しの方式 B への対応(`network`、再実行)。US1 + US2 の時点でも、既存の失敗の記録と通知は動く。
3. US4 → 再開の確認。
4. Polish → 全体の検証と記録。
