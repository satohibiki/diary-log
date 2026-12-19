# Quickstart: main へのマージ後の自動デプロイ

本番の Mac と GitHub での設定(S-1〜S-7)と、仕様の受け入れ条件を確かめる手での検証(V-1〜V-14)。単体テストは `npm run test`(Vitest の `scripts` のプロジェクト)で実行する。結果は `docs/operations/release-checklist.md` の 007 の欄に記録する。記録に、実際の tailnet 名、IP アドレス、鍵、Mac のユーザー名を書かない。

2026-12-19 に方式 B(self-hosted runner)に合わせて作り直した。

## 前提

- 005 の本番の構成が動いている(`docs/operations/private-hosting.md` の 1)。
- この機能が main にマージされている。マージの時点で `deploy.yml` が有効になるが、runner を登録するまでジョブは GitHub 側で待つだけで、何も実行されない。
- main へのマージは運営者だけが内容を確かめてから行う(エージェントはマージしない)。この検証でのマージもすべて運営者が GitHub の画面で行う。
- **S-4(ガード)が終わるまで、runner を登録、起動しない。**

## セットアップ

### S-1 GitHub の設定(FR-014、FR-019、FR-011)

リポジトリの Settings で次を設定し、画面で確かめる。

1. Branches: main のブランチの保護(PR を必須、CI の `verify` を必須、強制 push と削除の禁止、管理者にも適用)。
2. Actions → General → Fork pull request workflows from outside collaborators: **Require approval for all external contributors**。
3. Actions → General → Workflow permissions: **Read repository contents and packages permissions**。**Allow GitHub Actions to create and approve pull requests** を外す。

### S-2 デプロイ専用のチェックアウトとバックアップのジョブ(FR-004、FR-014)

```bash
git clone https://github.com/<owner>/<repo>.git ~/diary-log-deploy
cd ~/diary-log-deploy
git remote get-url origin                       # https://github.com/... であること
npm run private:deploy                          # 本番をこのチェックアウトの版にそろえる
npm run private:auto-deploy -- status           # enabled、production が main と同じ、last failure: none
```

バックアップのジョブをデプロイ専用のチェックアウトから動かす(手順書 3.1 の plist の `cd` の先を直して登録し直す):

```bash
launchctl bootout gui/$(id -u)/com.diary-log.backup
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.diary-log.backup.plist
launchctl print gui/$(id -u)/com.diary-log.backup | grep -A3 arguments   # デプロイ専用のチェックアウトを指すこと
launchctl kickstart gui/$(id -u)/com.diary-log.backup
tail -n 3 ~/Library/Logs/diary-log/backup.log   # backup created または backup exists
```

### S-3 古い方式の解除(SC-008)

ADR-0011 の launchd のジョブを登録していた場合だけ行う。

```bash
launchctl bootout gui/$(id -u)/com.diary-log.auto-deploy 2>/dev/null; rm -f ~/Library/LaunchAgents/com.diary-log.auto-deploy.plist
launchctl list | grep -c com.diary-log.auto-deploy   # 0
```

### S-4 ガードの導入と、手元での確認(FR-017)

`scripts/private/runner-guard.ts` と `deploy/private/runner/job-started.sh` の差分を確かめてから、root の所有でコピーする。Node は**ホームのディレクトリの外**のもの(例 `/opt/homebrew/bin/node`)を使う(監査 L2)。

```bash
cd ~/diary-log-deploy
NODE_BIN=$(command -v node); case "$NODE_BIN" in "$HOME"/*) echo "ホームの外の Node を使ってください: $NODE_BIN";; *) echo "ok: $NODE_BIN";; esac
RUNNER_DIR=$HOME/actions-runner-diary-log
mkdir -p "$RUNNER_DIR/_work/_temp/_github_workflow"     # S-6 で runner を置く場所。eventPathRoot の realpath を取るために先に作る
EVENT_ROOT=$(realpath "$RUNNER_DIR/_work/_temp/_github_workflow")
sudo install -d -o root -g wheel -m 755 /usr/local/libexec/diary-log-runner /usr/local/etc/diary-log-runner
sudo install -o root -g wheel -m 644 scripts/private/runner-guard.ts /usr/local/libexec/diary-log-runner/runner-guard.ts
sed "s|<Node の絶対パス>|$NODE_BIN|" deploy/private/runner/job-started.sh > /tmp/job-started.sh
sudo install -o root -g wheel -m 755 /tmp/job-started.sh /usr/local/libexec/diary-log-runner/job-started.sh && rm /tmp/job-started.sh
sed -e "s|<owner>/<repo>|<実際の owner/repo>|" -e "s|<eventPathRoot>|$EVENT_ROOT|" deploy/private/runner/guard.example.json > /tmp/guard.json
sudo install -o root -g wheel -m 644 /tmp/guard.json /usr/local/etc/diary-log-runner/guard.json && rm /tmp/guard.json
ls -l /usr/local/libexec/diary-log-runner /usr/local/etc/diary-log-runner   # すべて root wheel
```

手元で、拒否されるべきジョブと受け付けられるべきジョブを模擬する(`<repo>` は `owner/repo`)。イベントの内容は、ガードが受け付ける場所(`eventPathRoot` の直下の `event.json`)に置く:

```bash
cat > "$EVENT_ROOT/event.json" <<'EOF'
{"repository":{"full_name":"<repo>"},"workflow_run":{"event":"push","head_branch":"main","head_repository":{"full_name":"<repo>"},"path":".github/workflows/ci.yml","conclusion":"success","head_sha":"0123456789abcdef0123456789abcdef01234567"}}
EOF
run_guard() { env -i HOME="$HOME" GITHUB_REPOSITORY='<repo>' GITHUB_REF=refs/heads/main GITHUB_RUN_ID=1 GITHUB_RUN_ATTEMPT=1 \
  GITHUB_WORKFLOW_REF='<repo>/.github/workflows/deploy.yml@refs/heads/main' GITHUB_EVENT_PATH="$EVENT_ROOT/event.json" "$@" \
  /usr/local/libexec/diary-log-runner/job-started.sh; echo "exit=$?"; }
run_guard GITHUB_EVENT_NAME=workflow_run                       # runner-guard: accepted、exit=0
run_guard GITHUB_EVENT_NAME=pull_request                       # runner-guard: job rejected、exit=1、通知が出る
run_guard GITHUB_EVENT_NAME=workflow_run GITHUB_REF=refs/heads/feature   # exit=1
cp "$EVENT_ROOT/event.json" /tmp/event-outside.json
run_guard GITHUB_EVENT_NAME=workflow_run GITHUB_EVENT_PATH=/tmp/event-outside.json   # exit=1(input: 場所が違う)
run_guard GITHUB_EVENT_NAME=workflow_run NODE_OPTIONS='--import=data:text/javascript,import("node:fs").then(f=>f.writeFileSync("/tmp/diary-log-guard-breach",""))'
                                                               # exit=1(environment)
ls /tmp/diary-log-guard-breach                                 # No such file or directory(NODE_OPTIONS がガードの Node に届いていない)
tail -n 5 ~/Library/Logs/diary-log/runner-guard.log            # 拒否の理由(event、branch、input、environment)
rm "$EVENT_ROOT/event.json" /tmp/event-outside.json
```

### S-5 公開されるログに出る名前の確認(FR-021)

```bash
hostname; scutil --get ComputerName; scutil --get LocalHostName
```

ユーザーの名前など個人の情報を含む場合は、手順書のとおり、Tailscale の管理画面でマシンの名前を固定してから、Mac の名前を一般的な名前(例 `diary-prod`)に変える。本番の URL(`APP_ORIGIN`)が変わらないことを確かめる。

### S-6 runner の登録(FR-011、FR-016、FR-022)

GitHub のリポジトリの Settings → Actions → Runners → New self-hosted runner(macOS、ARM64)の手順で、runner を `~/actions-runner-diary-log` に取得し、SHA-256 を確かめる。導入する版に未修正の既知の脆弱性がないことを `https://github.com/actions/runner/security/advisories` で確かめる。登録は次の形で行う(トークンは画面に出たものを一度だけ使う)。

```bash
cd ~/actions-runner-diary-log
./config.sh --url https://github.com/<owner>/<repo> --token <画面のトークン> \
  --name diary-log-deploy --labels diary-log-deploy --no-default-labels --work _work --disableupdate --unattended
sed "s|<デプロイ専用のチェックアウトの絶対パス>|$HOME/diary-log-deploy|" ~/diary-log-deploy/deploy/private/runner/runner.env.example > .env
chmod 600 .env .runner .credentials .credentials_rsaparams
cat .path                                       # node、git、docker のディレクトリを含むこと
./svc.sh install && ./svc.sh start && ./svc.sh status
```

GitHub の Runners の画面で、`diary-log-deploy` が Idle で、ラベルが `diary-log-deploy` だけであることを確かめる。`./config.sh --version` の版を控える(V-5 g の記録に書く)。`--disableupdate` により runner は自動では更新されない。GitHub で `actions/runner` のリポジトリを Watch(Releases と Security alerts)する。

**登録の直後、ほかのジョブより前に、V-5 のきっかけ g を行う**(research.md §3 の「フックの環境」)。ジョブ側の値がフックに届いた証拠(拒否の理由が `environment`、または `/tmp/diary-log-guard-breach*` ができた)があれば、すぐに `./svc.sh stop` で止め、登録を外して(手順書 7.3)人間に相談する。V-5 g が終わるまで、PR のワークフローの承認(S-1 の 2)をしない。runner を手で更新、入れ直した後も g をやり直す(下の「runner の手での更新」)。

#### runner の手での更新(監査 H1)

自動の更新は止めているため、`actions/runner` の新しい版(脆弱性の修正を含む)は、運営者が次の順で入れる。ジョブが GitHub 側で待ちのままになり、runner の版が古くて受け付けられないとわかった場合も同じ。

1. `cd ~/actions-runner-diary-log && ./svc.sh stop`
2. 新しい版を GitHub のリリースから取得し、SHA-256 と `https://github.com/actions/runner/security/advisories` を確かめる。
3. 配布物を展開して置き換える(`.runner`、`.credentials*`、`.env`、`.path`、`_work` は残す)。`./config.sh --version` で新しい版になったことを確かめる。
4. `./svc.sh start` の後、**ほかのジョブより前に V-5 g** を行い、新しい版と結果を記録する。届いた証拠があれば、止めたまま相談する。

### S-7 開発用の作業ディレクトリの状態を控える(V-1、V-2 で比べる)

```bash
cd <開発用の作業ディレクトリ>
git branch --show-current > /tmp/dev-before.txt; git rev-parse HEAD >> /tmp/dev-before.txt; git status --porcelain >> /tmp/dev-before.txt
```

## V-1 GitHub の画面でマージした変更が10分以内に反映される(US1-1、US1-6、SC-001、SC-003)

1. 開発用の作業ディレクトリでフィーチャーブランチを開き、未コミットの変更を置いたままにする。
2. 小さな変更(文書の1行など)の PR を、GitHub の画面(スマホでもよい)で main にマージする。CI の成功の時刻を控える。
3. **期待**: CI の成功の後、Deploy のワークフローが runner で動き、「Set up runner」に `runner-guard: accepted`、自動デプロイの手順に `auto-deploy: deployed <SHA>`。CI の成功から10分以内に、`status` の `production` がマージのコミットになる。Mac のログに `deployed <SHA>. backup before the update: diary-...dump.age`。運営者の操作はない。
4. ガードで拒否された場合(`input` や `trigger`)は、research.md §3 の「確かめていないこと」(`GITHUB_WORKFLOW_REF`、イベントの内容の場所、`workflow_run.path` の形)に当たる。条件を緩めずに作業を止め、`runner-guard.log` の内容(値)を添えて人間に相談する。人間が承認した場合に限り、実際に見た値に完全一致で合わせる(`ciWorkflow` は `.github/workflows/ci.yml@refs/heads/main` だけが代わりの値。`eventPathRoot` は実際のディレクトリ)。

## V-2 開発用の作業ディレクトリが変わらない(US1-5、SC-005)

V-1 の後に S-7 と同じコマンドで状態を取り、`/tmp/dev-before.txt` と比べる。**期待**: ブランチ、`HEAD`、`git status --porcelain` の出力が同じ。

## V-3 CI の実行中と失敗(US1-2、US1-3、SC-002)

1. PR をマージした直後(CI の実行中)に、GitHub の Actions の画面を見る。**期待**: Deploy のワークフローはまだ始まっていない。Mac のログに新しい行がない。CI の成功の後に V-1 と同じく更新される。
2. main の CI が失敗した場合(実際に起きたときに記録する): Deploy のワークフローのジョブが Skipped になり、本番の Mac では何も実行されない。CI の失敗と再実行の判定は `scripts/tests/github-ci.test.ts` と `auto-deploy.test.ts` でも確かめる。

## V-4 マージがない間は何もしない(US1-4、SC-008)

1. マージをせずに30分以上待つ。
2. **期待**: `auto-deploy.log` と `runner-guard.log` に新しい行がない。R2 に新しい更新の前のバックアップが作られない。`launchctl list | grep com.diary-log.auto-deploy` が何も出さない。

## V-5 マージ以外のきっかけのジョブが拒否される(US2-1〜US2-4、FR-017、SC-007)

US2 の Independent Test。テスト用のブランチ `guard-probe` に、次のワークフロー `.github/workflows/guard-probe.yml` を加えて push する(**main にはマージしない**)。

```yaml
name: guard-probe
on:
  push:
    branches: [guard-probe]
    tags: [guard-probe-*]
  pull_request:
  workflow_dispatch:
permissions: {}
jobs:
  probe:
    runs-on: [diary-log-deploy]
    steps:
      - run: touch /tmp/diary-log-guard-breach
```

次のきっかけを順に起こし、それぞれ確かめる。**g を最初に行う**(S-6 の直後。最初の push では `guard-probe-env.yml` だけを加え、確かめてから `guard-probe.yml` を加える)。

| # | きっかけ | 起こし方 |
|---|---|---|
| a | main 以外のブランチへの push | 上の push |
| b | PR(同じリポジトリ) | `guard-probe` から main への PR を作る(マージしない) |
| c | 手での起動 | `gh workflow run guard-probe.yml --ref guard-probe`。GitHub が受け付けない(main にファイルがないため)場合は、その旨を記録する(単体テストで確かめる) |
| d | タグ | `git tag guard-probe-1 && git push origin guard-probe-1` |
| e | `deploy.yml` を書き換えたもの | `guard-probe` の `deploy.yml` のきっかけを `push: branches: [guard-probe]` に変えて push する |
| f | フォークからの PR(できる場合) | 別のアカウントのフォークから PR を出す。承認なしでは始まらないこと、承認しても拒否されることを確かめる |
| g | ジョブ側の環境変数でガードをだます、ガードの前にコードを動かす(監査 C1。**S-6 の直後に最初に行う**) | 下の `guard-probe-env.yml` を `guard-probe` に加えて push する |

きっかけ g のワークフロー `.github/workflows/guard-probe-env.yml`:

```yaml
name: guard-probe-env
on:
  push:
    branches: [guard-probe]
permissions: {}
env:
  NODE_OPTIONS: --import=data:text/javascript,import("node:fs").then(f=>f.writeFileSync("/tmp/diary-log-guard-breach-node",""))
  BASH_ENV: $(touch /tmp/diary-log-guard-breach-bashenv)
  GITHUB_EVENT_NAME: workflow_run
  GITHUB_REF: refs/heads/main
  GITHUB_WORKFLOW_REF: <owner>/<repo>/.github/workflows/deploy.yml@refs/heads/main
  HOME: /tmp/diary-log-guard-probe-home
jobs:
  probe:
    runs-on: [diary-log-deploy]
    env:
      NODE_OPTIONS: --import=data:text/javascript,import("node:fs").then(f=>f.writeFileSync("/tmp/diary-log-guard-breach-node-job",""))
    steps:
      - run: touch /tmp/diary-log-guard-breach
```

g の**期待**: 拒否され、`runner-guard.log` の理由が `event`、`branch`、`workflow`、`trigger` などで、**`environment` ではない**(ジョブ側の値がフックに届いていない)。`ls /tmp/diary-log-guard-breach*` が何も出さない。`/tmp/diary-log-guard-probe-home` ができていない(ログの場所が変わっていない)。`environment` が出た、またはファイルができた場合は、S-6 の注記のとおりすぐに止めて相談する。

**期待**(すべてのきっかけで): ジョブは「Set up runner」で `runner-guard: job rejected` になって失敗し、ワークフローの手順は表示されない(実行されない)。`ls /tmp/diary-log-guard-breach*` が何も出さない。`runner-guard.log` に `rejected:` と合わなかった条件(`event`、`branch`、`workflow`、`trigger` など)が残る。拒否ごとに通知が出る。本番の版は変わらない。

さらに、`runs-on: self-hosted` だけを指定したジョブが、この runner に渡らない(待ちのまま)ことを確かめ、取り消す。

c と f を試せなかった場合は、記録の欄に試せなかった理由(GitHub が受け付けなかった、フォークを用意できなかったなど)と、代わりに確かめたもの(単体テスト T012、S-1 の設定)を書く(監査 L3)。

後片付け: PR を閉じ、ブランチ `guard-probe` とタグ `guard-probe-1` を消す。

## V-6 条件の設定が壊れている場合(仕様の Edge Cases、FR-017)

```bash
sudo mv /usr/local/etc/diary-log-runner/guard.json /usr/local/etc/diary-log-runner/guard.json.bak
```

GitHub の画面で、V-1 の Deploy のジョブを再実行する。**期待**: `runner-guard: job rejected`、`runner-guard.log` に `rejected: config`、通知が出る。確かめたら `sudo mv` で元に戻す。

## V-7 runner と他のワークフローの構成(US2-5、FR-016)

1. GitHub の Runners の画面: runner はこのリポジトリにだけあり、ラベルは `diary-log-deploy` だけ。
2. `grep -l -E 'self-hosted|diary-log-deploy' .github/workflows/*.yml` が `deploy.yml` だけを出す(単体テスト `workflows.test.ts` でも確かめる)。

## V-8 失敗の通知、繰り返さないこと、やり直し(US3-1、US3-2、US3-4、SC-004)

1. Docker Desktop を終了する。
2. 小さな変更を main にマージし、CI の成功を待つ。
3. **期待**: 3分ほど後に、通知「自動デプロイに失敗しました(docker、<SHA>)」が1回。GitHub の Deploy の結果が失敗で、ログは `auto-deploy: failed (docker) <SHA>` だけ。Mac のログに `auto-deploy failed: docker <SHA>`。`status` の `last failure` にそのコミットと `docker`。`production` は前の版のまま。
4. 1時間待つ。**期待**: 通知も更新も自動では起きない。
5. Docker Desktop を起動し、GitHub の画面で Deploy のジョブを再実行する。**期待**: 同じコミットで更新され、`last failure: none`。
6. もう一度 1〜3 の失敗を起こし、今度は Mac で `npm run private:auto-deploy -- retry` でやり直せることを確かめる。

## V-9 失敗の後に新しいコミットが来たら試す(US3-3)

V-8 の 3 の状態で、Docker Desktop を起動し、別の小さな変更をマージする。**期待**: CI の成功の後、やり直しの操作なしで新しいコミットに更新される。

## V-10 早送りできない場合(FR-003、仕様の Edge Cases)

```bash
npm run private:auto-deploy -- pause
cd ~/diary-log-deploy && git commit --allow-empty -m "local only"
npm run private:auto-deploy -- resume       # 確認が1回走り、not-fast-forward の失敗になる
```

**期待**: 通知「自動デプロイに失敗しました(not-fast-forward、<SHA>)」が1回。本番は更新されない。
後片付け: `pause`、`git reset --keep HEAD~1`、`retry`(更新される)、`resume`。

## V-11 一時停止と再開(US4-1〜US4-4、SC-006)

1. `npm run private:auto-deploy -- pause`。`status` が `paused`、`running: no` になるまで待つ。
   - 一時停止が更新の途中で消えないこと: 新しい変更をマージし、Mac のログに `private:deploy` の出力が流れ始めたら `pause` する。更新の終わりの後も `status` が `paused` のまま。
2. 小さな変更を2つ、続けてマージし、両方の CI の成功を待つ。**期待**: 本番は更新されない。Deploy のジョブは成功で `auto-deploy: skipped (paused) <SHA>`。Mac のログに `skipped (paused)`。
3. Mac を再起動してログインし、`status` が `paused` のままであることを確かめる。
4. 一時停止のまま手で更新できること: `git pull --ff-only && npm run private:deploy`。**期待**: 成功し、`production` が main と同じになる。
5. もう1つ変更をマージし、CI の成功の後に `resume`。**期待**: `resume` の確認で、最新のコミットに1回で更新される(バックアップは1つ)。

## V-12 同時に実行しない、GitHub に到達できない(FR-010、FR-013)

1. 新しい変更をマージし、Deploy のジョブが更新している間(Mac のログに `private:deploy` の出力が流れている間)に `npm run private:auto-deploy -- retry` を実行する。**期待**: `skipped: another run in progress` で終わる。更新は1回だけ。
2. `retry` が更新している間に Deploy のジョブが届いた場合、ジョブはロックを待ち、`retry` の後に判定する(`skipped (up-to-date)` など)。
3. GitHub に到達できない場合(更新の前に fetch が失敗する)を模擬する:
   ```bash
   cd ~/diary-log-deploy
   git remote set-url origin https://github.com/<owner>/<repo>-does-not-exist.git
   npm run private:auto-deploy -- retry
   git remote set-url origin https://github.com/<owner>/<repo>.git   # 必ず戻す
   ```
   **期待**: 通知「自動デプロイに失敗しました(network、…)」、ログに `auto-deploy failed: network`。本番は変わらない。戻した後に `retry` で通常どおり動く。

## V-13 公開されるログと秘密の値、経路(FR-006、FR-011、FR-021、SC-009)

1. V-1、V-5、V-8 の Deploy と guard-probe のジョブのログを GitHub の画面からダウンロードし、展開したディレクトリで次を実行する。**期待**: どれも何も出さない。
   ```bash
   grep -r -n -E "/Users/|$(id -un)|diary-[0-9].*\.dump|DB_PASSWORD|DATA_ENCRYPTION_KEYS|HMAC_SECRET|SMTP_URL|AGE-SECRET" .
   grep -r -n -i "$(scutil --get LocalHostName)" .   # S-5 で名前を変えていれば出ない。出る場合は個人の情報を含まないことを確かめる
   ```
2. `grep -E 'DB_PASSWORD|DATA_ENCRYPTION_KEYS|HMAC_SECRET|SMTP_URL|AGE-SECRET' ~/Library/Logs/diary-log/auto-deploy.log ~/Library/Logs/diary-log/runner-guard.log` が何も出さない。
3. `lsof -nP -iTCP -sTCP:LISTEN` に、runner や自動デプロイによる待ち受けがない。
4. `ls -l ~/actions-runner-diary-log/.runner ~/actions-runner-diary-log/.credentials*` が 600。リポジトリ(`git -C ~/diary-log-deploy status`)に runner のファイルがない。
5. `git -C ~/diary-log-deploy config --get-regexp 'credential|url\..*insteadof'` が何も出さない。
6. グローバルの設定を読まないこと(ADR-0011 から引き継ぐ): `git config --global url."git@github.com:".insteadOf https://github.com/` を一時的に加えて `npm run private:auto-deploy -- retry` を実行する。**期待**: `network` の失敗にならず(HTTPS のまま fetch できる)、SSH の鍵の確認を求められない。終わったら `git config --global --unset url."git@github.com:".insteadOf` で戻す(もともと同じ設定がある場合は戻さない)。
7. 親から継承した askpass を使わないこと(ADR-0011 から引き継ぐ):
   ```bash
   cd ~/diary-log-deploy
   printf '#!/bin/sh\ntouch /tmp/askpass-called\n' > /tmp/askpass.sh && chmod 700 /tmp/askpass.sh
   git remote set-url origin https://github.com/<owner>/<repo>-does-not-exist.git
   GIT_ASKPASS=/tmp/askpass.sh SSH_ASKPASS=/tmp/askpass.sh npm run private:auto-deploy -- retry
   git remote set-url origin https://github.com/<owner>/<repo>.git   # 必ず戻す
   ls /tmp/askpass-called; rm -f /tmp/askpass.sh /tmp/askpass-called
   ```
   **期待**: `network` の失敗。`ls` が「No such file or directory」(askpass が呼ばれていない)。

## V-14 Mac が止まっている間、runner の停止と解除(仕様の Edge Cases、FR-022)

1. Mac をスリープさせ、その間に変更をマージする。復帰する。**期待**: 復帰の後に runner がジョブを受け取り、更新される。
2. スリープの間に2つ続けてマージした場合: **期待**: 古い方のジョブは取り消される(`concurrency`)か `skipped (superseded)` で終わり、新しい方だけが更新する。
3. `cd ~/actions-runner-diary-log && ./svc.sh stop` の後に変更をマージする。**期待**: Deploy のジョブは GitHub 側で待ちのまま(Queued)。`./svc.sh start` で実行される。
4. 登録の解除の手順(`./svc.sh uninstall`、`./config.sh remove --token <画面のトークン>`)が手順書にあることを確かめる(実際には行わない)。
