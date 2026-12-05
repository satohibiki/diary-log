---

description: "Task list for 007-auto-deploy-main"
---

# Tasks: main へのマージ後の自動デプロイ

**Input**: Design documents from `/specs/007-auto-deploy-main/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/operator-commands.md, contracts/github-ci-status.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により、動作を持つコード(`scripts/private/*.ts`)はテストを先に書き、失敗を確かめてから実装する。テストのタスクは、対応する実装のタスクの前に置く。launchd の plist、手順書、ADR は TDD の対象外とし、quickstart.md の検証(V-1〜V-9)で確かめる。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story. 1つのタスクは1回のコミットで終わる大きさにする。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## 共通の前提(すべてのタスク)

- 005 と同じく、運用のスクリプトは `scripts/private/` に TypeScript で書き、`node scripts/private/<name>.ts` で直接実行する。外部の操作(`git`、`docker`、`osascript`、`fetch`、ファイル、時刻、待ち)は関数の引数(`deps`)として受け取り、テストでは偽物に差し替える。実際の依存は各ファイルの末尾の `if (import.meta.main)` の中(または `process.ts`)だけで組み立てる。
- 単体テストは `scripts/tests/*.test.ts`(Vitest の既存のプロジェクト `scripts`)。
- npm の依存を加えない(plan.md、research.md §14)。
- ログ、通知、エラーの文言に、本番の設定の値、鍵、利用者のデータ、GitHub の API の応答の本文を含めない(憲章 III、FR-006)。外部のコマンドは `spawn` に配列で渡し、シェルを通さない。
- 用語、値の形、段階の名前、ログの行の形は [data-model.md](./data-model.md) と [contracts/](./contracts/) のとおりにし、タスクの説明と食い違う場合は data-model.md と contracts を優先する。
- コミットメッセージは英語の Conventional Commits で、末尾に `(007)` を付ける。
- 「(運営者)」と付いたタスクは、本番の Mac や GitHub の設定の操作を含むため、運営者が手で行う。LLM は手順書と記録の欄を用意する。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 判断の記録

- [X] T001 ADR を `docs/adr/0011-auto-deploy-by-polling.md` に、`docs/adr/0009-private-hosting-with-tailscale.md` と同じ形式(Status、Date、背景、決定、検討した代替案、影響)で書く。内容は research.md §1〜§16。ADR-0009 は書き換えない。
  - 背景: main へのマージが増え、手での更新を忘れて本番が古い版のまま残る(spec.md の概要)。
  - 決定: launchd の5分ごとの確認(取りに行く方式)、認証なしの HTTPS の clone と fetch(`credential.helper=` を空にし、`GIT_CONFIG_GLOBAL=/dev/null`、`GIT_CONFIG_NOSYSTEM=1` でグローバルとシステムの git の設定を読ませない)、認証なしの GitHub の API で `ci.yml` の `push` の実行を確かめる、デプロイ専用のチェックアウト、早送りだけ、新しい版の `deploy.ts` を子のプロセスで実行、失敗したコミットの記録と1回だけの通知、戻すのに失敗した場合の `rollback` の記録、一時停止(状態は読み直してから1項目だけ書く)、ロック(PID と作成の時刻)、Docker の起動の待ち(3分)、`private:deploy` に時間切れを設けないこと、main のブランチの保護、main へのマージは運営者だけが内容を確かめてから行う運用のルール、本番の操作と毎時のバックアップのジョブをデプロイ専用のチェックアウトで行うこと。
  - 代替案: self-hosted runner、Webhook と Funnel、常駐のプロセス、`git worktree`、開発用の作業ディレクトリでの `git pull`、Check Runs の API、Combined Status の API、`gh` の CLI、Octokit、本番の版の別の記録。
  - 影響: main に入ったコードは人の操作なしで本番で動き、新しい版の `deploy.ts` は運営者の権限で `production.env` と鍵に届く。これを防ぐのは、main へのマージは運営者だけが内容を確かめてから行い、エージェントはマージしないという運用のルールと、main のブランチの保護である。**残るリスク**: エージェントは運営者の GitHub の認証情報を使うため技術的にはマージでき、ブランチの保護でも止められない。運営者の判断(spec の Clarifications、Q1: a)で、このリスクを運用のルールで受け入れる。技術的に止める仕組み(エージェント用のマージの権限のない認証情報)は別の仕様とする(research.md §11)。Mac がスリープ、停止、ログアウトしている間は反映されない。段階 `backup` の失敗では、spec の SC-004 のとおり通知が2つ出る。`config` の失敗は直すまで5分ごとに通知される。`transient` や `ci-pending` が長く続いても通知されない(research.md §16)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのユーザーストーリーが使う部品(`private:deploy` の出力の解釈、通知の共有、CI の結果、状態とロック)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T002 [P] `scripts/tests/deploy.test.ts` に、出力の行の定義と解釈のテストを加える(失敗を確かめる)。既存のテストは変えない。
  - `deployedLine(backup)` が `deployed. backup before the update: <backup>` を、`failedLine(stage)` が `deploy failed: <stage>` を返す。
  - `parseDeployOutput(stdout)` が、複数の行を含む出力から、`deployedLine` の行があれば `{ kind: 'deployed', backup }`、`failedLine` の行があれば `{ kind: 'failed', stage }`(`stage` は `clean`、`build`、`db`、`backup`、`migrate`、`restart` のいずれか。ほかの値は `unknown`)、どちらもなければ `{ kind: 'unknown' }` を返す。行の前後の空白と、ほかの行(docker の出力)を無視する。
  - `deploy()` のログが `deployedLine` と `failedLine` の結果と一致する(形を1か所で定義していることの確認)。
- [X] T003 `scripts/private/deploy.ts` に `DeployStage` の型、`deployedLine`、`failedLine`、`parseDeployOutput` を加えて export し、`deploy()` の中のログもそれを使う。`deploy()` の動作、出力、終了コードは変えない(FR-005)。T002 を通す。
- [X] T004 [P] `scripts/tests/process.test.ts` を書く(失敗を確かめる)。`scripts/private/process.ts` の `runCapture` を、実際の子のプロセス(`process.execPath` と `-e` のスクリプト)で検証する(監査 H3)。
  - 子の標準出力を `stdout` として返し、同じ内容が親の標準出力にも流れる(テストでは `process.stdout.write` を spy する)。子の標準エラーは親の標準エラーに流れ、`stdout` に含まれない。
  - 終了コード 0 と 3 をそのまま `code` に返す。
  - `timeoutMs` を過ぎた子は止められ、`{ code: 1, timedOut: true }` を返す。それ以外は `timedOut: false`。
  - シグナルで終わった子(`process.kill(process.pid, 'SIGTERM')`)は `code: 1`。
  - 存在しないコマンドは例外にせず `code: 1`(標準エラーに起動できなかったことを書く。既存の `run` と同じ)。
  - `cwd` と `env` が子に渡る(`process.cwd()` と環境変数を出力させて確かめる)。
- [X] T005 `scripts/private/process.ts` に `notify(message: string): Promise<void>`(`osascript -e 'display notification "<message>" with title "diary-log"'`。失敗したら標準エラーに `macOS の通知を出せませんでした`)を移し、`scripts/private/backup.ts` の `backupDeps().notify` と `import.meta.main` の中の `osascript` の直接の呼び出しをそれに置き換える(憲章 VII。動作を変えない整理のため、既存の `scripts/tests/backup.test.ts` が通り続けることで確かめる)。同じファイルに、子のプロセスの標準出力を文字列で受け取りながら、標準出力と標準エラーをそのまま親の標準出力と標準エラーにも流す `runCapture(command, args, options: { cwd?: string; env?: Record<string, string>; timeoutMs?: number }): Promise<{ code: number; stdout: string }>` を加える(戻り値は `{ code: number; stdout: string; timedOut: boolean }`。時間切れとシグナルでの終了は `code: 1`)。T004 を通す。
- [ ] T006 [P] `scripts/tests/github-ci.test.ts` を書く(失敗を確かめる)。[contracts/github-ci-status.md](./contracts/github-ci-status.md) の「単体テストで確かめる例」の表をすべて検証する。
  - `parseRepoUrl(url)`: `https://github.com/o/r`、`https://github.com/o/r.git` → `{ owner: 'o', repo: 'r' }`。`git@github.com:o/r.git`、`https://token@github.com/o/r.git`、`https://example.com/o/r`、`http://github.com/o/r` → `undefined`。
  - `ciResult(runs, sha)`: 判定の規則 1〜5。
  - `fetchCiResult({ owner, repo }, sha, fetchFn)`: 要求の URL が `https://api.github.com/repos/o/r/actions/workflows/ci.yml/runs?head_sha=<sha>&event=push&branch=main&per_page=100` で、`Authorization` のヘッダーを送らず、`Accept`、`X-GitHub-Api-Version`、`User-Agent` を送り、`signal` を渡すこと。応答の扱いの表(reject、403、429、503 → `transient`、404 → `invalid`、JSON でない・形が違う → `invalid`)。`sha` が `^[0-9a-f]{40}$` に合わなければ要求せずに例外を投げること。
- [ ] T007 `scripts/private/github-ci.ts` を実装し、T006 を通す。`CiResult = 'success' | 'pending' | 'failure' | 'invalid' | 'transient'`。時間切れは `AbortSignal.timeout(30_000)`。SHA の形の正規表現は `SHA_PATTERN` として export し、ほかのモジュールもこれを使う(憲章 VII)。
- [ ] T008 [P] `scripts/tests/auto-deploy-state.test.ts` を書く(失敗を確かめる)。一時のディレクトリ(`mkdtemp`)の実際のファイルで検証する。
  - `readState(path)`: ファイルがなければ `{ version: 1, paused: false, lastFailure: null }`。data-model.md の「自動デプロイの状態」の制約(`version` は `1` だけ、`paused` は boolean、`lastFailure.commit` は `^[0-9a-f]{40}$`、`lastFailure.stage` は失敗の段階のいずれかで `config` 以外、`lastFailure.at` は有効な ISO 8601)に合わない場合と、JSON として読めない場合は `StateError` を投げる(既定値を返さない)。
  - `lastFailure.stage` が `rollback` のときは `failedStage` と `previous` が必須で、それ以外の段階でこの2つがあれば `StateError`。
  - `updateState(path, change)`(監査 H2): `change` は `{ paused: boolean }` か `{ lastFailure: LastFailure | null }` のどちらか一方だけ。書く直前にファイルを読み直し、その項目だけを変えて書く。**読み直しの確認**: ファイルを `paused: false` で作り、別の書き込みで `paused: true` にした後、`updateState(path, { lastFailure: ... })` を呼ぶと `paused: true` が残る。ディレクトリがなければ権限 700 で作り、一時のファイルから `rename` で書く。書いたファイルの権限が 600 で、`readState` で読み戻せる。読み直した内容が壊れていれば `StateError` で書かない。ほかに状態を書く関数を export しない。
  - `acquireLock(path, { pid, now, bootTime, isAlive })`: ファイルがなければ `{ pid, startedAt: now.toISOString() }` を排他的に作って `{ acquired: true, stale: false }`。`startedAt` が `bootTime` より後で、`isAlive(pid)` が真のロックがあれば `{ acquired: false }` で、ファイルを変えない。`startedAt` が `bootTime` より前(監査 L1: 再起動の後の PID の使い回し)、`isAlive` が偽、または中身が JSON でない・形が違うなら、消して作り直し `{ acquired: true, stale: true }`。`readLock(path)` は中身(または `undefined`)を返す(`status` の `running` に使う)。`releaseLock(path)` で消える。
  - `isAlive(pid, killFn)`(監査 H3。実際の依存の中の判定を切り出したもの): `killFn(pid, 0)` が成功すれば真、`ESRCH` を投げれば偽、`EPERM` を投げれば真、ほかのエラーはそのまま投げる。
- [ ] T009 `scripts/private/auto-deploy-state.ts` を実装し、T008 を通す。`FailureStage` の型(data-model.md の「失敗の段階」。`rollback` を含む)をここで定義して export する。`DeployStage`(T003)はその一部として使う。

**Checkpoint**: `npm run test -- --project scripts` が通る。`private:deploy` と `private:backup` の動作は変わらない

---

## Phase 3: User Story 1 - main にマージした変更が自動で本番に反映される (Priority: P1) 🎯 MVP

**Goal**: CI に成功した main の先頭が、運営者の操作なしで、開発用の作業ディレクトリを変えずに本番に反映される

**Independent Test**: quickstart.md の V-1、V-2、V-3

### Tests for User Story 1 ⚠️

- [ ] T010 [US1] `scripts/tests/auto-deploy.test.ts` を書く(失敗を確かめる)。`scripts/private/auto-deploy.ts` の `check(deps): Promise<CheckOutcome>` を、偽物の `deps` で検証する。`deps` は次を持つ: `readState`、`updateState`(`{ paused }` か `{ lastFailure }` の一方だけを渡す)、`acquireLock`、`releaseLock`、`originUrl`、`fetchMain`(`'ok' | 'transient'`)、`head`、`mainHead`、`isAncestor(ancestor, descendant)`、`ciResult(repo, sha)`、`dockerReady`、`sleep(ms)`、`isClean`、`fastForward(sha)`、`resetTo(sha)`、`runDeploy`(`{ code, stdout }`)、`log`、`notify`、`now`。
  - **up-to-date**(US1-4): `mainHead == head` なら、`ciResult`、`runDeploy`、`notify` を呼ばず、ログを書かず、`up-to-date`。
  - **ci-pending**(US1-2): `ciResult` が `pending` なら更新せず、ログ `waiting for CI: <SHA>`、`ci-pending`。
  - **ci-failed**(US1-3): `failure` なら更新も通知もせず、ログ `CI failed: <SHA>`、`ci-failed`。
  - **deployed**(US1-1、US1-6): `success` なら、`dockerReady` → `isClean` → `fastForward(sha)` → `runDeploy` の順に呼び、`runDeploy` の出力が `deployedLine(name)` を含み終了コード 0 なら、ログ `deployed <SHA>. backup before the update: <name>`、`updateState({ lastFailure: null })` を呼び(`paused` を渡さない)、`deployed`。`resetTo` を呼ばない。
  - **transient**(FR-013): `fetchMain` が `transient`、または `ciResult` が `transient` なら、更新も通知も状態の書き込みもせず、ログ `transient: <理由>`、`transient`。
  - **busy**(FR-010): `acquireLock` が取れなければ、`fetchMain` を呼ばず、ログ `skipped: another run in progress`、`busy`。取れた場合は、結果にかかわらず(`runDeploy` が例外を投げた場合も)`releaseLock` を呼ぶ。
  - **実際の依存の中の判定(監査 H3)**: `import.meta.main` の外に切り出した次の関数も、このファイルで検証する。
    - `gitInvocation(args)`: `{ command: 'git', args: ['-c', 'credential.helper=', ...args], env: { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } }` を返す(監査 M4、FR-011)。
    - `fetchOutcome({ code, timedOut })`: `code === 0 && !timedOut` なら `'ok'`、それ以外は `'transient'`。
    - `createLogger({ append, write, isTTY, now })`: `log(message)` が `append` に `<ISO 8601> <message>\n` を渡し、`isTTY` が真のときだけ `write` に `<message>\n` を渡す。
    - `parseSha(text)`: 前後の空白を除いて `SHA_PATTERN` に合えば SHA、合わなければ `undefined`。
  - 開発用の作業ディレクトリに触れないこと(US1-5)は、`deps` にその場所を渡す手段がないことで構造的に保証する(テストのコメントに書く)。

### Implementation for User Story 1

- [ ] T011 [US1] `scripts/private/auto-deploy.ts` に `CheckDeps` の型、`CheckOutcome` の型、`check(deps)` と、T010 の切り出した関数(`gitInvocation`、`fetchOutcome`、`createLogger`、`parseSha`)を実装し、T010 を通す。流れは data-model.md の「関係」の図のうち、US1 の経路(失敗の経路は T016、一時停止は T021 で加える。ここでは状態の `paused` と `lastFailure` を読むだけで判定に使わなくてよい)。`origin` の URL は `parseRepoUrl`(T007)で解釈する。
- [ ] T012 [US1] `scripts/private/auto-deploy.ts` の末尾の `if (import.meta.main)` で、引数なしの確認を実際の依存で組み立てる。`package.json` の `scripts` に `"private:auto-deploy": "node scripts/private/auto-deploy.ts"` を加える。
  - git: すべて `gitInvocation`(T011)の形で、カレントディレクトリ(デプロイ専用のチェックアウト)で `runCapture`(T005)で実行する(環境変数 `GIT_CONFIG_GLOBAL=/dev/null`、`GIT_CONFIG_NOSYSTEM=1` を必ず渡す。監査 M4)。`fetchMain` は `git fetch --quiet origin main`(`timeoutMs: 60_000`、結果は `fetchOutcome` で分類)、`head` は `git rev-parse HEAD`、`mainHead` は `git rev-parse refs/remotes/origin/main`(どちらも `parseSha` で検証)、`isAncestor` は `git merge-base --is-ancestor`、`isClean` は `git status --porcelain` が空、`fastForward` は `git merge --ff-only <sha>`、`resetTo` は `git reset --keep <sha>`、`originUrl` は `git remote get-url origin`。
  - `ciResult` は `fetchCiResult`(T007)と `globalThis.fetch`。
  - `dockerReady` は `docker info` が 0 で終わるか(出力は捨てる)。
  - `runDeploy` は `runCapture(process.execPath, ['scripts/private/deploy.ts'])`(新しい版のファイルを新しいプロセスで実行する。research.md §7)。git の環境変数を渡さず、時間切れを設けない(research.md §8、監査 L3)。
  - 状態とロックのパスは `~/.config/diary-log/auto-deploy.json` と `~/.config/diary-log/auto-deploy.lock`、ロックは `acquireLock(path, { pid: process.pid, now: new Date(), bootTime: new Date(Date.now() - os.uptime() * 1000), isAlive: (pid) => isAlive(pid, process.kill) })`(T009)。
  - `log` は `createLogger`(T011)に、`~/Library/Logs/diary-log/auto-deploy.log` への追記、`process.stdout.write`、`process.stdout.isTTY` を渡して作る。`notify` は `process.ts` の `notify`。
  - 終了コードは contracts/operator-commands.md の「確認の終了コード」。
- [ ] T013 [P] [US1] `deploy/private/com.diary-log.auto-deploy.plist` を、`deploy/private/com.diary-log.backup.plist` と同じ形で書く(contracts/operator-commands.md の「launchd のジョブ」の表: `Label` `com.diary-log.auto-deploy`、`/bin/zsh -lc "cd '<デプロイ専用のチェックアウトの絶対パス>' && npm run --silent private:auto-deploy"`、`StartInterval` 300、`RunAtLoad` true、ログは `<ホーム>/Library/Logs/diary-log/auto-deploy.log`)。冒頭のコメントに、使い方(コピー、置き換え、`bootstrap`、`bootout`、`kickstart`)と、開発用の作業ディレクトリを指定しないことを書く。`plutil -lint` で検査する。
- [ ] T014 [US1] `docs/operations/private-hosting.md` に「7. 自動デプロイ」の節を加え、6 と README を更新する(FR-014、FR-015)。
  - 7.1 準備: **マージの運用のルール**(main へのマージは運営者だけが内容を確かめてから行い、エージェントはマージしない。マージされたコードは人の操作なしで本番で動き、鍵に届くこと。エージェントは技術的にはマージできるため、ルールで守ること。spec の FR-014、research.md §11)。GitHub の main のブランチの保護(PR を必須、CI の `verify` を必須、強制 push と削除の禁止)。デプロイ専用のチェックアウトの作成(`git clone https://github.com/<owner>/<repo>.git ~/diary-log-deploy`、開発用の作業ディレクトリと別の場所、認証情報を設定しない)、そこでの `npm run private:deploy`。
  - 7.2 定期的な確認の登録と解除(T013 の plist。`bootstrap`、`bootout`、`kickstart`)。ログの場所。
  - 本番の操作の場所の変更(spec の FR-014、research.md §12): 3.1 のバックアップのジョブの `<リポジトリの絶対パス>` をデプロイ専用のチェックアウトにして登録し直す手順と、そこから動くことを確かめる手順(quickstart.md のセットアップの `launchctl print` と `backup.log`)、1.7、3、5 の `private:*` をデプロイ専用のチェックアウトで実行すること。
  - 6 の手での更新の手順を、デプロイ専用のチェックアウトで「`npm run private:auto-deploy -- pause` → `status` で `running: no` になるまで待つ → `git pull --ff-only && npm run private:deploy` → `resume`」の順に改める(pause と resume は T021 の後に使えることを注記してよい)。
  - `README.md` の運用のコマンドの表に「自動デプロイの状態を見る」`npm run private:auto-deploy -- status` を加え、「新しい版に更新する」の行に、通常は自動で行われることを書く。

**Checkpoint**: 単体テストが通り、quickstart.md の V-1〜V-3 を実施できる(MVP)

---

## Phase 4: User Story 2 - 失敗に気付き、同じ失敗を繰り返さない (Priority: P1)

**Goal**: 失敗は段階とともに1回だけ通知され、同じコミットでは繰り返されない。原因を直したらやり直せる

**Independent Test**: quickstart.md の V-4、V-5、V-6、V-8

### Tests for User Story 2 ⚠️

- [ ] T015 [US2] `scripts/tests/auto-deploy.test.ts` に、失敗の経路のテストを加える(失敗を確かめる)。
  - **deploy の段階の失敗**(US2-1、US2-5): `runDeploy` が終了コード 1 と `failedLine(stage)` を返したら(`build`、`db`、`backup`、`migrate`、`restart` の each)、`resetTo(前の HEAD)` を呼び、`lastFailure = { commit: sha, stage, at: now().toISOString() }` を書き、`notify('自動デプロイに失敗しました(<stage>、<SHA の先頭7文字>)')` を1回、ログ `auto-deploy failed: <stage> <SHA>`、`failed`。
  - 段階の行がない終了コード 1 → 段階 `deploy`。`runDeploy` が例外 → 段階 `deploy` で同じ処理(例外は握りつぶさずログに名前だけ書く)。
  - **known-failure**(US2-2): `mainHead == lastFailure.commit` なら、`isAncestor`、`ciResult`、`runDeploy`、`notify` を呼ばず、ログを書かず、`known-failure`。
  - **新しいコミット**(US2-3): `lastFailure.commit` と異なる `mainHead` なら、通常どおり判定して更新する。
  - **not-fast-forward**(FR-003): `isAncestor(head, mainHead)` が偽なら、`ciResult` と `fastForward` を呼ばず、段階 `not-fast-forward` の失敗(記録と通知)。
  - **docker**: `dockerReady` が偽を返し続けたら、`sleep(15_000)` を挟んで合計3分(13回の確認)まで試し、段階 `docker` の失敗。途中で真になれば続ける。`fastForward` の前に判定する。
  - **clean**: `isClean` が偽なら、`fastForward` を呼ばず、段階 `clean` の失敗。
  - **checkout**: `fastForward` の失敗、`head`/`mainHead` が SHA の形でない → 段階 `checkout`。`fastForward` が失敗した場合は `resetTo` を呼ばない。
  - **ci**: `ciResult` が `invalid` → 段階 `ci`。
  - **戻すのに失敗(rollback、監査 M3)**: `runDeploy` の失敗の後に `resetTo` が失敗したら、`updateState({ lastFailure: { commit: sha, stage: 'rollback', failedStage: <元の段階>, previous: <前の HEAD>, at } })`、`notify('自動デプロイの後に版を戻せませんでした(<元の段階>、<SHA の先頭7文字>)')` を1回、ログ `auto-deploy failed: rollback after <元の段階> <SHA>`、`failed`。次の確認では、`lastFailure.stage == 'rollback'` なら `fetchMain`、`ciResult`、`runDeploy`、`notify` を呼ばずに `known-failure`(`head == mainHead` でも `up-to-date` で黙って終わらない)。
  - **一時停止が消えない(監査 H2)**: `runDeploy` の実行中に(偽物の `runDeploy` の中で)状態を `paused: true` に変えると、確認の終わりの書き込み(成功と失敗の両方)の後も `paused: true` が残る。偽物の `readState`/`updateState` は、T009 の実装と同じく、書く直前に最新の値を読み直すものを使う。
  - **config**: `readState` が `StateError` を投げた、または `parseRepoUrl` が `undefined` を返した場合、状態を書かず、`notify('自動デプロイの設定を確かめてください(config)')`、ログ `auto-deploy failed: config`、`failed`。次の確認でも同じく通知する(直すまで5分ごと。監査 L4)。
  - 失敗の結果の通知とログに、`runDeploy` の出力の本文が含まれないこと。

### Implementation for User Story 2

- [ ] T016 [US2] `scripts/private/auto-deploy.ts` の `check()` に失敗の経路を加え、T015 を通す。
- [ ] T017 [US2] `scripts/tests/auto-deploy.test.ts` に、サブコマンドの解釈と `retry` のテストを加える(失敗を確かめる)。
  - `parseCommand(argv)`: `[]` → `check`、`['status']`、`['pause']`、`['resume']`、`['retry']` → それぞれ。ほかの引数、2つ以上の引数 → `undefined`(呼び出し元が使い方を出して終了コード 2)。
  - `retry(deps)`(US2-4、FR-008): `updateState({ lastFailure: null })` を呼んでから(`rollback` の記録も消える) `check(deps)` を1回実行し、その結果を返す。`readState` が `StateError` なら書かずに `config` の失敗。
- [ ] T018 [US2] `scripts/private/auto-deploy.ts` に `parseCommand` と `retry` を実装し、`import.meta.main` でサブコマンド `retry` と不正な引数(使い方を標準エラーに出して終了コード 2)を扱う。T017 を通す。
- [ ] T019 [US2] `docs/operations/private-hosting.md` の 7 に「7.3 失敗に気付く、やり直す」を加える。通知の文言、ログの行、`retry`、失敗の段階ごとの状態と対処の表(data-model.md の「失敗の段階」のすべて。`backup` では通知が2つ出ること、`migrate` では古い版が動き続けること、`restart` ではマイグレーションが済んでいること、`not-fast-forward` では main の履歴を確かめること、`rollback` ではデプロイ専用のチェックアウトで `git status` を確かめ、`git reset --keep <status が示す expected の版>` で直してから `retry` すること、`config` では状態のファイルを直すか消す、または `origin` の URL を直すこと。`config` は直すまで5分ごとに通知されること(監査 L4))、一時的な失敗は通知されずログにだけ残ること。更新が固まった場合(`status` の `running: yes (since ...)` が長く続く)の確かめ方と止め方(PID を確かめ、`private:deploy` の子のプロセスを止める。マイグレーションの途中で止めると危ないため、ログで段階を確かめてから判断する。research.md §8)。

**Checkpoint**: 単体テストが通り、quickstart.md の V-4〜V-6、V-8 を実施できる

---

## Phase 5: User Story 3 - 自動デプロイを一時停止し、再開する (Priority: P2)

**Goal**: 運営者が自動デプロイを一時停止、再開でき、状態を確かめられる。一時停止は再起動の後も保たれる

**Independent Test**: quickstart.md の V-7

### Tests for User Story 3 ⚠️

- [ ] T020 [US3] `scripts/tests/auto-deploy.test.ts` に、一時停止と状態の表示のテストを加える(失敗を確かめる)。
  - `check()`(US3-1): `paused` が真なら、`acquireLock` と `fetchMain` を呼ばず、ログ `paused`、`paused`。
  - `pause(deps)`、`resume(deps)`(FR-009): `updateState({ paused })` だけを呼び、`lastFailure` を渡さない。`StateError` なら書かずに失敗(終了コード 1)。
  - `retry(deps)` が一時停止中は、`lastFailure` を消すだけで `check` の確認をせず `paused` を返す。
  - `status(deps)`(US3-3): contracts/operator-commands.md の「status の出力」の形の行を返す。`enabled`/`paused`、`running`(古くないロックがあれば `yes (since <startedAt>, pid <PID>)`)、`production`(`head` の先頭12文字とコミットの件名。`rollback` の記録があれば `uncertain (rollback failed; expected <previous の先頭12文字>)`)、`main (last fetched)`(`mainHead` の先頭12文字。`fetchMain` を呼ばない)、`last failure`(`none` または先頭12文字、段階、日時)、状態のファイルとログの場所。状態のファイルが壊れていれば `state file is invalid: <パス>` で失敗。
  - 一時停止の間に複数のコミットが入った後に再開した場合(US3-2): `mainHead` が最新の1つだけで判定され、`runDeploy` は1回だけ呼ばれる。
- [ ] T021 [US3] `scripts/private/auto-deploy.ts` に一時停止の判定、`pause`、`resume`、`status` を実装し、`import.meta.main` でサブコマンドを扱う(`status` のコミットの件名は `git log -1 --format=%s HEAD`)。T020 を通す。
- [ ] T022 [US3] `docs/operations/private-hosting.md` に「7.4 一時停止と再開」を加え、5 の復元の手順(5.1 の前、5.3 の前)と 6 の手での更新の前に `npm run private:auto-deploy -- pause` を、終わった後に `resume` を書く。順番は「`pause` → `status` で `running: no` になるまで待つ → 復元や手での更新 → `resume`」とする(監査 H2。一時停止は実行中の更新を止めないが、その更新の結果で一時停止が消えることはない)。一時停止は再起動の後も保たれること(US3-4、仕様の Edge Cases の「復元の手順の実行中」)。

**Checkpoint**: すべての単体テストが通り、quickstart.md の V-7 を実施できる

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T023 [P] `docs/operations/release-checklist.md` に「007 自動デプロイ」の節を加え、quickstart.md の V-1〜V-9 の確かめることを表(確かめること、日付、結果、備考)にする。
- [ ] T024 `npm run verify`(型検査、lint、テスト、脆弱性検査、秘密情報の検査)を実行し、すべて成功することを確かめる。`scripts/private/*.ts` と `scripts/tests/*.ts` が型検査の対象に含まれることを確かめる。問題があれば修正してコミットする。
- [ ] T025 (運営者) GitHub の main のブランチの保護を設定し、本番の Mac で quickstart.md のセットアップと V-1〜V-9 を行い、結果を `docs/operations/release-checklist.md` に記録する。

---

## 受け入れ条件とタスクの対応

| 受け入れ条件 / 要件 | テスト | 実装・文書 | 手での検証 |
|---|---|---|---|
| US1-1 CI 成功の後に10分以内に既存の手順で更新 | T010 | T011、T012、T013 | V-1 |
| US1-2 CI の実行中は待つ | T010 | T011 | V-3 |
| US1-3 CI の失敗では更新しない | T006、T010 | T007、T011 | (V-3 の注記) |
| US1-4 新しいコミットがなければ何もしない | T010 | T011 | V-3 |
| US1-5 開発用の作業ディレクトリを変えない | T010(構造) | T012、T013、T014 | V-2 |
| US1-6 反映したコミットとバックアップの名前をログに | T002、T010 | T003、T011 | V-1 |
| US2-1 失敗の段階を通知とログで | T015 | T016 | V-4 |
| US2-2 同じコミットで繰り返さない | T015 | T016 | V-4 |
| US2-3 新しいコミットでは試す | T015 | T016 | V-5 |
| US2-4 やり直し | T017 | T018、T019 | V-4 |
| US2-5 マイグレーションの失敗で古い版が動く | 既存の deploy.test.ts、T015 | T003(動作を変えない) | — |
| US3-1 一時停止中は更新しない | T020 | T021 | V-7 |
| US3-2 再開の後に最新に1回で更新 | T020 | T021 | V-7 |
| US3-3 一時停止中であることがわかる | T020 | T021 | V-7 |
| US3-4 一時停止中も手で更新できる | — | T014、T022 | V-7 |
| FR-001 5分ごと、ログイン時 | — | T013 | V-9 |
| FR-003 早送りだけ | T015 | T016 | V-6 |
| FR-006 通知とログに秘密を含めない、外部に送らない | T015 | T005、T016 | V-9 |
| FR-009 一時停止が消えない | T008、T015、T020 | T009、T016、T021、T022 | V-7 |
| FR-010 同時に実行しない | T008、T010 | T009、T011 | V-8 |
| FR-011 外から入る経路、書き込みの認証情報を置かない・使わない | T006、T010(`gitInvocation`) | T007、T011、T012 | V-9 |
| FR-013 一時的な失敗 | T006、T010 | T007、T011 | V-8 |
| FR-014 運営者向けの文書(マージの運用のルール、ブランチの保護、本番の操作とバックアップのジョブの移行を含む) | — | T001、T014、T019、T022 | セットアップ(バックアップのジョブの確認) |
| 戻すのに失敗(監査 M3) | T015 | T016、T019 | — |
| 子のプロセスの実行(監査 H3) | T004 | T005 | — |
| FR-015 手での更新 | — | T003(動作を変えない)、T014 | V-7 |
| Edge: スリープ、停止中のマージ | — | T013 | V-9 |
| Edge: 最新の CI が失敗、1つ前は成功 | T010(main の先頭だけで判定) | T011 | — |
| Edge: CI の再実行 | T006 | T007 | — |
| Edge: 履歴の書き換え | T015 | T016 | V-6 |
| Edge: 前の更新が終わっていない | T008、T010 | T009、T011 | V-8 |
| Edge: ネットワークにつながらない | T010 | T011、T012 | V-8 |
| Edge: デプロイ専用のチェックアウトの未コミットの変更 | T015 | T016 | — |
| Edge: 毎時のバックアップと同時 | — | (research.md §8。変更なし) | — |
| Edge: 復元の手順の実行中 | — | T022 | — |

FR-002 は US1-2、US1-3、FR-004 は US1-5、FR-005 は US2-5、FR-007 は US2-2、US2-3、FR-008 は US2-4、FR-009 は US3-1〜US3-3、FR-012 は US1-6 の行で扱う。SC-001〜SC-006 は quickstart.md の V-1(SC-001、SC-003)、V-3(SC-002)、V-4(SC-004)、V-2(SC-005)、V-7(SC-006)で確かめる。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: なし。
- **Foundational (Phase 2)**: T002→T003、T004→T005、T006→T007、T008→T009。すべての US がこの Phase に依存する。
- **US1 (Phase 3)**: Phase 2 の後。T010→T011→T012。T013 は並行できる。T014 は T012、T013 の後。
- **US2 (Phase 4)**: US1 の後(`check()` を拡張する)。T015→T016→T017→T018→T019。
- **US3 (Phase 5)**: US2 の後(同じファイル `auto-deploy.ts` と `auto-deploy.test.ts` を変更し、`retry` の一時停止中の動作を加えるため)。T020→T021→T022。
- **Polish (Phase 6)**: すべての後。T025 はこの機能が main にマージされた後。

### Parallel Opportunities

- Phase 2: T002、T004、T006、T008 は別のファイルのため並行できる(その後に T003、T005、T007、T009)。
- Phase 3: T013 は T010〜T012 と並行できる。
- Phase 6: T023 は T024 と並行できる。

```text
# Phase 2 を並行で始める例
T002 scripts/tests/deploy.test.ts
T004 scripts/tests/process.test.ts
T006 scripts/tests/github-ci.test.ts
T008 scripts/tests/auto-deploy-state.test.ts
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1、Phase 2 を終える。
2. Phase 3(US1)を終え、単体テストと quickstart.md の V-1〜V-3 で確かめる。
3. US1 だけでは、失敗が通知されず繰り返されるおそれがあるため、**本番で launchd のジョブを登録するのは US2 の後**にする(US1 と US2 はどちらも P1)。

### Incremental Delivery

1. US1 + US2 → 本番で有効にできる最小の単位。
2. US3 → 一時停止と再開。復元の手順と組み合わせる。
3. Polish → 全体の検証と記録。
