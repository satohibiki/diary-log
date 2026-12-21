# ADR-0011: main へのマージ後の自動デプロイ(本番の Mac から取りに行く方式)

- **Status**: 置き換え済み(2026-12-19、ADR-0012 で置き換えた)
- **Date**: 2026-12-05
- **Superseded by**: ADR-0012

## 背景

ADR-0009 で、本番は運営者の Mac の Docker Desktop で動かし、`npm run private:deploy` を運営者が手で実行して
新しい版に更新することにした。main へのマージが増えると、手での更新を忘れて、本番が古い版のまま残る。

007-auto-deploy-main で、main にマージされ CI に成功した変更を、運営者の操作なしで本番に反映することにした。
仕様の Clarifications により、外から本番の Mac に入る経路は作らない。ADR-0009 は書き換えず、この ADR で更新の
方法を追加する。

## 決定

- **取りに行く方式**: launchd の LaunchAgent `com.diary-log.auto-deploy` が、5分ごと(`StartInterval` 300)と
  ログインの時(`RunAtLoad`)に `npm run private:auto-deploy` を実行し、本番の Mac から GitHub に確認しに行く。
- **認証なしの取得**: デプロイ専用のチェックアウトは `git clone https://github.com/<owner>/<repo>.git` で作り、
  fetch も認証なしで行う。自動デプロイが実行するすべての git に `-c credential.helper= -c core.askPass=` を付け、環境変数
  `GIT_ASKPASS=`、`SSH_ASKPASS=`(空)、`GIT_TERMINAL_PROMPT=0` で、親のシェル(VS Code のターミナルなど)から継承した
  askpass と入力の要求を止め、
  `GIT_CONFIG_GLOBAL=/dev/null` と `GIT_CONFIG_NOSYSTEM=1` を渡して、運営者のグローバルとシステムの git の設定
  (キーチェーンの認証情報、`url.*.insteadOf` による SSH への書き換え)を読ませない。`origin` の URL は
  `https://github.com/<owner>/<repo>(.git)` の形だけを受け付ける。
- **CI の確認**: 認証なしの GitHub の REST API(ワークフローの実行の一覧)で、main の先頭のコミットについての
  `ci.yml` の `push` の実行がすべて成功している場合だけ更新する。反映するコミットは fetch の結果から決め、
  API の応答は CI の成否の判定にだけ使う。
- **デプロイ専用のチェックアウト**: 開発用の作業ディレクトリとは別の clone(既定 `~/diary-log-deploy`)を使う。
  本番の版はそのチェックアウトの `HEAD` で表し、別のファイルに記録しない。更新は早送り(`git merge --ff-only`)
  だけで、本番の版が main の先頭の祖先でなければ更新しない。
- **更新の中身**: 早送りした後、新しい版の `scripts/private/deploy.ts` を子のプロセスで実行する(既存の更新の
  手順をそのまま使う)。出力の行 `deployed. ...` と `deploy failed: <段階>` の形は `deploy.ts` で定義し、
  自動デプロイはそれを解釈する。`private:deploy` には時間切れを設けない(マイグレーションの途中で止めないため)。
- **失敗の扱い**: 失敗したら `git reset --keep` で前の版に戻し、失敗したコミットと段階を状態のファイル
  (`~/.config/diary-log/auto-deploy.json`、権限 600)に記録して、macOS の通知を1回だけ出す。同じコミットでは
  繰り返さず、`retry` で記録を消してやり直す。戻すのにも失敗した場合は段階 `rollback` として記録し、運営者が
  直すまで fetch も更新もしない。一時的な失敗(ネットワーク、API の上限や障害)は記録も通知もせず、ログにだけ残す。
- **一時停止**: `pause` と `resume` で止める。状態の書き込みは1つの関数だけで行い、書く直前にファイルを読み直して
  `paused` か `lastFailure` のどちらか1項目だけを変える(更新の途中にした一時停止を消さないため)。
- **同時に実行しない**: ロックのファイル(`~/.config/diary-log/auto-deploy.lock`)に PID と作成の時刻を書く。
  Mac の起動より前に作られたロックや、PID のプロセスが生きていないロックは古いとみなす。
- **Docker の起動を待つ**: 更新の前に `docker info` が成功するまで最大3分待つ。
- **main を守る設定と運用のルール**: GitHub で main のブランチの保護(PR の必須、CI の必須、強制 push と削除の
  禁止)を設定する。main へのマージは運営者だけが内容を確かめてから行い、エージェントはマージしない。
- **本番の操作の場所**: 本番の操作(`private:*`)と毎時のバックアップのジョブも、デプロイ専用のチェックアウトで行う。
- npm の依存は加えない(GitHub の API は Node の標準の `fetch` で呼ぶ)。

## 検討した代替案

- **GitHub Actions の self-hosted runner**: 公開のリポジトリでは、フォークからの PR のジョブが本番の Mac で動く
  おそれがある。
- **Webhook と Tailscale Funnel**: 待ち受けのポートをインターネットに公開することになる。
- **常駐のプロセス**: launchd の再起動やスリープからの復帰の扱いを自分で作ることになる。
- **`git worktree`**: `.git`、参照、stash を開発用の作業ディレクトリと共有する。
- **開発用の作業ディレクトリでの `git pull`**: 開発中の作業を壊し、レビュー前のコードが本番で動く。
- **Check Runs の API**: CI 以外のチェックも含まれる。
- **Combined Status の API**: GitHub Actions の結果は Status として記録されない。
- **`gh` の CLI、Octokit**: 前者は書き込みの権限を持つトークンを使うことが多い。後者は1つの GET のための依存になる。
- **本番の版を別のファイルに記録する**: 手での更新との食い違いが起きる。

## 影響

- main に入ったコードは、人の操作なしで本番で動く。新しい版の `deploy.ts` は運営者の権限で動くため、
  `production.env` と鍵に届く。これを防ぐのは、main へのマージは運営者だけが内容を確かめてから行い、エージェントは
  マージしないという運用のルールと、main のブランチの保護である。
- **残るリスク**: エージェントは運営者の GitHub の認証情報を使うため、技術的にはマージでき、ブランチの保護でも
  止められない。運営者の判断(spec の Clarifications、Q1: a)で、このリスクを運用のルールで受け入れる。技術的に
  止める仕組み(エージェント用の、マージの権限のない認証情報)は別の仕様とする。
- Mac がスリープ、停止、ログアウトしている間は反映されない(復帰やログインの後の最初の確認で反映される)。
- 段階 `backup` の失敗では、既存のバックアップの通知と自動デプロイの通知の2つが出る(spec の SC-004)。
- 段階 `config`(状態のファイルが壊れている、`origin` の URL が受け付けられない形)の失敗は、直すまで5分ごとに通知される。
- 一時的な失敗(`transient`)や CI の待ち(`ci-pending`)が長く続いても通知されない。`status` とログで確かめる。
- 認証なしの GitHub の API の上限(IP アドレスごとに1時間に60回)を使う。API を呼ぶのは新しいコミットがある場合だけで、
  多くても1時間に12回である。
