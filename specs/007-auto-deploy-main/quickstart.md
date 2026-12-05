# Quickstart: main へのマージ後の自動デプロイ

本番の Mac での設定と、仕様の受け入れ条件を確かめる手での検証(V-1〜V-9)。単体テストは `npm run test`(Vitest の `scripts` のプロジェクト)で実行する。結果は `docs/operations/release-checklist.md` の 007 の欄に記録する。記録に、実際の tailnet 名、IP アドレス、鍵を書かない。

## 前提

- 005 の本番の構成が動いている(`docs/operations/private-hosting.md` の 1)。
- この機能が main にマージされている。
- GitHub の main のブランチの保護が有効(手順書の自動デプロイの節)。
- main へのマージは運営者だけが内容を確かめてから行う(エージェントはマージしない)。この検証でのマージもすべて運営者が行う。

## セットアップ

```bash
git clone https://github.com/<owner>/<repo>.git ~/diary-log-deploy
cd ~/diary-log-deploy
git remote get-url origin                       # https://github.com/... であること
npm run private:deploy                          # 本番をこのチェックアウトの版にそろえる(バックアップも作られる)
cp deploy/private/com.diary-log.auto-deploy.plist ~/Library/LaunchAgents/
# コピーしたファイルの <デプロイ専用のチェックアウトの絶対パス> と <ホーム> を置き換える
mkdir -p ~/Library/Logs/diary-log
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.diary-log.auto-deploy.plist
npm run private:auto-deploy -- status           # enabled、production が main と同じ、last failure: none
```

バックアップのジョブを、手順書のとおりデプロイ専用のチェックアウトの場所で登録し直し、そこから動くことを確かめる(spec の FR-014):

```bash
launchctl bootout gui/$(id -u)/com.diary-log.backup
# ~/Library/LaunchAgents/com.diary-log.backup.plist の cd の先を ~/diary-log-deploy の絶対パスに直す
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.diary-log.backup.plist
launchctl print gui/$(id -u)/com.diary-log.backup | grep -A3 arguments   # デプロイ専用のチェックアウトを指すこと
launchctl kickstart gui/$(id -u)/com.diary-log.backup
tail -n 3 ~/Library/Logs/diary-log/backup.log   # 実行した時刻の backup created(その日のものがあれば backup exists)
```

その日のバックアップが既にある場合に `backup created` を確かめるには、翌日の最初の実行の後に `backup.log` を見る。

開発用の作業ディレクトリの状態を控える(V-1、V-2 で比べる):

```bash
cd <開発用の作業ディレクトリ>
git branch --show-current > /tmp/dev-before.txt; git rev-parse HEAD >> /tmp/dev-before.txt; git status --porcelain >> /tmp/dev-before.txt
```

## V-1 マージした変更が10分以内に反映される(US1-1、US1-6、SC-001、SC-003)

1. 開発用の作業ディレクトリで、フィーチャーブランチを開き、未コミットの変更を置いたままにする。
2. 小さな変更(文書の1行など)の PR を main にマージする。CI の成功の時刻を控える。
3. **期待**: CI の成功から10分以内に、`status` の `production` がマージのコミットになる。ログに `deployed <SHA>. backup before the update: diary-...dump.age` がある。`rclone lsf r2:diary-log-backups` にその名前がある。運営者の操作はない。

## V-2 開発用の作業ディレクトリが変わらない(US1-5、SC-005)

V-1 の後に、セットアップと同じコマンドで状態を取り、`/tmp/dev-before.txt` と比べる。
**期待**: ブランチ、`HEAD`、`git status --porcelain` の出力が同じ。

## V-3 CI を待つ、新しいコミットがなければ何もしない(US1-2、US1-4、SC-002)

1. PR をマージした直後(CI の実行中)に `launchctl kickstart gui/$(id -u)/com.diary-log.auto-deploy` を実行する。
2. **期待**: ログに `waiting for CI: <SHA>`。本番は更新されない。CI の成功の後の確認で更新される。
3. 更新の後にもう一度 kickstart する。**期待**: ログに新しい行がなく、R2 に新しいバックアップが作られない。

CI の失敗(US1-3)と再実行の成功は、`scripts/tests/github-ci.test.ts` と `auto-deploy.test.ts` で確かめる。実際に main の CI が失敗した場合は、ログに `CI failed: <SHA>` が出て更新されないことを記録する。

## V-4 失敗の通知と、繰り返さないこと、やり直し(US2-1、US2-2、US2-4、SC-004)

1. Docker Desktop を終了する。
2. 小さな変更を main にマージし、CI の成功を待つ。
3. **期待**: 3分ほど後に、通知「自動デプロイに失敗しました(docker、<SHA>)」が1回(spec の SC-004)。ログに `auto-deploy failed: docker <SHA>`。`status` の `last failure` にそのコミットと `docker`。`production` は前の版のまま。
4. 次の確認(5分後)を待つ。**期待**: 通知が出ず、ログに新しい失敗の行がない。
5. Docker Desktop を起動し、`npm run private:auto-deploy -- retry` を実行する。
6. **期待**: 同じコミットで更新され、`last failure: none` になる。

## V-5 失敗の後に新しいコミットが来たら試す(US2-3)

V-4 の 3 の状態(失敗を記録した状態)で、Docker Desktop を起動し、別の小さな変更をマージする。
**期待**: CI の成功の後、`retry` なしで新しいコミットに更新される。

## V-6 早送りできない場合(FR-003、Edge Cases)

本番の main の履歴は書き換えず、デプロイ専用のチェックアウトの中で模擬する。

```bash
npm run private:auto-deploy -- pause
cd ~/diary-log-deploy && git commit --allow-empty -m "local only"   # HEAD が origin/main の祖先でなくなる
npm run private:auto-deploy -- resume
# main に小さな変更をマージし、CI の成功を待つ
```

**期待**: 通知「自動デプロイに失敗しました(not-fast-forward、<SHA>)」が1回だけ。本番は更新されない。
後片付け: `pause`、`git reset --keep HEAD~1`、`retry`(更新される)、`resume`。

## V-7 一時停止と再開(US3-1〜US3-4、SC-006)

1. `npm run private:auto-deploy -- pause`。`status` が `paused` を示し、`running: no` になるまで待つ。
   - 一時停止が更新の途中で消えないこと(監査 H2): 新しい変更をマージし、ログに `private:deploy` の出力が流れ始めたら `pause` する。更新の終わりの後に `status` が `paused` のままであること(単体テスト T015 でも確かめる)。
2. 小さな変更を2つ、続けてマージし、両方の CI の成功を待つ。10分待つ。**期待**: 本番は更新されない。ログに `paused`。
3. Mac を再起動してログインし、`status` が `paused` のままであることを確かめる。
4. 一時停止のまま(`running: no` を確かめてから)、手で更新できること: `git pull --ff-only && npm run private:deploy`(V-7 の後で元に戻す必要はない)。
   **期待**: 手での更新が成功し、`status` の `production` が main と同じになる。
5. もう1つ変更をマージし、CI の成功の後に `resume`。**期待**: 次の確認で、最新のコミットに1回で更新される(バックアップは1つ)。

## V-8 同時に実行しない、一時的な失敗(FR-010、FR-013)

1. 新しい変更をマージし、更新が始まった(ログに `private:deploy` の出力が流れている)間に `npm run private:auto-deploy -- retry` を実行する。
   **期待**: `skipped: another run in progress` で終わる。更新は1回だけ。
2. Wi-Fi を切って `launchctl kickstart gui/$(id -u)/com.diary-log.auto-deploy`。
   **期待**: ログに `transient: ...`、通知なし、`last failure` は変わらない。Wi-Fi をつなぐと次の確認で通常どおり動く。

## V-9 スリープ、ログイン、秘密の値(FR-001、FR-006、FR-011、Edge Cases)

1. Mac をスリープさせ、その間に変更をマージする。復帰する。**期待**: 復帰の後の最初の確認(5分以内)で更新される。
2. Mac を再起動してログインする(新しいコミットがある状態で)。**期待**: Docker Desktop の起動を待ってから更新される(`docker` の失敗にならない)。
3. `grep -E 'DB_PASSWORD|DATA_ENCRYPTION_KEYS|HMAC_SECRET|SMTP_URL|AGE-SECRET' ~/Library/Logs/diary-log/auto-deploy.log` が何も出さない。
4. `lsof -nP -iTCP -sTCP:LISTEN` に、自動デプロイによる待ち受けがない。
5. `git -C ~/diary-log-deploy config --get-regexp 'credential|url\..*insteadof'` で、デプロイ専用のチェックアウトに認証情報の設定がない。
6. グローバルの設定を読まないこと(監査 M4): `git config --global url."git@github.com:".insteadOf https://github.com/` を一時的に加えて `launchctl kickstart gui/$(id -u)/com.diary-log.auto-deploy` を実行し、ログに `transient` が出ず(fetch が HTTPS のまま成功し)、SSH の鍵の確認を求められないことを確かめる。終わったら `git config --global --unset url."git@github.com:".insteadOf` で戻す(もともと同じ設定がある場合は、戻さずにそのまま確かめる)。
7. 親から継承した askpass を使わないこと(レビューの必須の指摘): 認証を求められる存在しないリポジトリで fetch させ、askpass が呼ばれないことを確かめる。fetch は更新の前に失敗するため、本番は変わらない。
   ```bash
   cd ~/diary-log-deploy
   printf '#!/bin/sh\ntouch /tmp/askpass-called\n' > /tmp/askpass.sh && chmod 700 /tmp/askpass.sh
   git remote set-url origin https://github.com/<owner>/<repo>-does-not-exist.git
   GIT_ASKPASS=/tmp/askpass.sh SSH_ASKPASS=/tmp/askpass.sh npm run private:auto-deploy
   git remote set-url origin https://github.com/<owner>/<repo>.git   # 必ず戻す
   ls /tmp/askpass-called; rm -f /tmp/askpass.sh /tmp/askpass-called
   ```
   **期待**: ログに `transient: fetch`。`ls` が「No such file or directory」(askpass が呼ばれていない)。
