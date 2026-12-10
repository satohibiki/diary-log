# リリースの確認表(自宅のホスティング)

`specs/005-tailscale-private-hosting/quickstart.md` の検証 V-1〜V-9 の結果を記録する。手順の詳細は quickstart.md と
[private-hosting.md](./private-hosting.md) を参照。記録に、実際の tailnet 名、IP アドレス、ドメイン名、鍵を書かない。

## 開発の環境で確かめたこと(2026-11-29)

本番の構成を、テスト用の設定と、age と rclone の代わりのスクリプト(そのまま流すもの、ローカルのディレクトリに
置くもの)で動かして確かめた。実際の Tailscale、R2、Resend、age、rclone での確認は、下の V-1〜V-9 で行う。

| 確かめたこと | 結果 |
|---|---|
| `app` が `127.0.0.1:3080` で応答し、Mac の LAN の IP アドレスの 3080 からは接続できない | OK |
| `db` がホストにポートを公開しない(`docker compose config`) | OK |
| マイグレーションの後、`private:backup` がバックアップを作り、2回目は「既にある」として何もしない | OK |
| `db` を止めると `private:backup` が終了コード 1、`backup failed: dump` をログに残し、不完全なオブジェクトを消す | OK |
| `private:restore` が `diary-restore` に復元し、`restored: 2 diaries, 1 users, 0 likes, 0 comments, decrypted: all` を示す | OK |
| `private:restore` が規則に合わない名前(`../etc/passwd`)を受け付けない | OK |
| 確認の後、`diary-prod` と `diary-restore` のボリュームを削除した | OK |

## V-1 到達できる範囲

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| Tailscale を切った端末(モバイル回線)から接続できない | | | |
| 同じ Wi-Fi の tailnet にない端末から、Mac の 3080、443 に接続できない | | | |
| もう1人の利用者の端末から、ホストの 22、3080、5173 に接続できない | | | |
| `tailscale funnel status` が公開していないことを示す | | | |

## V-2 端末の追加と取り消し

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| 署名の前の新しい端末からアプリに接続できない | | | |
| 署名の後、10分以内にアプリを使える | | | |
| 管理画面で削除した端末から、すぐに接続できなくなる | | | |
| 鍵の期限切れの後の再ログインで、署名が必要か(結果を private-hosting.md の 4.1 に書く) | | | |

## V-3 HTTPS、ログイン、利用者の IP アドレス

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| iPhone と Android で、証明書の警告が出ない | | | |
| ID とパスワードで登録し、パスキーを追加し、パスキーでもログインできる | | | |
| モバイル回線から、絵日記の一覧が5秒以内に表示される | | | |
| 試行の制限が端末ごとに数えられる(`X-Forwarded-For` が渡る)。渡らない場合は `TRUST_PROXY=false` にし ADR-0009 に追記 | | | |

## V-4 メール

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| Gmail と iCloud メールの受信トレイに届く(迷惑メールでない) | | | |
| SPF、DKIM、DMARC が `pass` | | | |
| API キーを無効にすると、送信の失敗が画面に表示される | | | |

## V-5 バックアップ

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| `private:backup` が作り、2回目は `backup exists` | | | |
| `rclone lsl` でオブジェクトがある | | | |
| ダウンロードしたオブジェクトに `pg_restore -l` が失敗し、`strings` に ID、メールアドレス、日付が現れない | | | |
| Docker Desktop を止めると、終了コード 1、`backup failed: dump`、通知が出る | | | |
| 29日目と30日目: 28日を過ぎたものが消え、30日を過ぎたものが残っていない | | | |

## V-6 自動の復帰

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| 再起動してログインした後、5分以内に、もう1人の利用者の端末から使える | | | |
| スリープ中に保存すると接続できないことが表示され、入力が残る。復帰の後1分以内に保存できる | | | |
| `docker kill diary-prod-app-1` の後、自動で起動し直す | | | |

## V-7 復元

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| `private:restore` が `decrypted: all` を示し、件数が本番と一致する | | | |
| 60分以内に終えられる | | | |
| `--clean` で後片付けをし、production-access.md に記録した | | | |

## V-8 更新

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| `private:deploy` の後、更新の前のバックアップが作られ、既存の絵日記がすべて読める | | | |
| 失敗するマイグレーションでは、`app` が古い版のまま応答し、終了コード 1 | | | |

## V-9 開発環境との共存

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| 本番の構成が動いている状態で、`docker compose up -d` と `npm run dev` が起動し、開発環境に本番の絵日記が現れない | | | |
| `npm run test:e2e` が成功する | | | |

## 007 自動デプロイ

`specs/007-auto-deploy-main/quickstart.md` のセットアップと検証 V-1〜V-9 の結果を記録する。手順の詳細は quickstart.md と
[private-hosting.md の 7](./private-hosting.md#7-自動デプロイ) を参照。記録に、実際の tailnet 名、IP アドレス、鍵を書かない。
この検証での main へのマージは、すべて運営者が内容を確かめてから行う。

### 開発の環境で確かめたこと(2026-12-05)

本番の Mac ではなく、一時のディレクトリの clone と一時の `HOME` で確かめた。`private:deploy` は実行していない。

| 確かめたこと | 結果 |
|---|---|
| 単体テスト(`scripts/tests/` の auto-deploy、auto-deploy-state、github-ci、process、deploy)が成功する | OK |
| `HEAD` が main と同じ clone で、確認が何もせず終了コード 0 で終わり、ロックが残らない | OK |
| `status`、`pause`、`resume`、`retry` が状態のファイル(権限 600)を読み書きし、ログに時刻付きの行が残る | OK |
| 状態のファイルが壊れていると、`status` が `state file is invalid: <パス>` を示して終了コード 1 | OK |
| 不正な引数で使い方を示し、終了コード 2 | OK |
| グローバルの設定の `url."git@github.com:".insteadOf` があっても、自動デプロイの git(`GIT_CONFIG_GLOBAL=/dev/null`)では `origin` が HTTPS のまま | OK |
| 親から `GIT_ASKPASS` と `SSH_ASKPASS` を継承しても、認証を求める(401)サーバーへの git で askpass が呼ばれず、認証のヘッダーも送られない(単体テストで実際の git を使って確認) | OK |
| `plutil -lint deploy/private/com.diary-log.auto-deploy.plist` | OK |

### セットアップ

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| main のブランチの保護(PR の必須、`verify` の必須、強制 push と削除の禁止)を設定した | | | |
| デプロイ専用のチェックアウトの `origin` が `https://github.com/...` で、`private:deploy` が成功した | | | |
| 自動デプロイのジョブを登録し、`status` が `enabled`、`last failure: none` を示す | | | |
| バックアップのジョブがデプロイ専用のチェックアウトを指し(`launchctl print`)、`backup.log` に `backup created` か `backup exists` が出る | | | |

### V-1〜V-9

| 確かめること | 日付 | 結果 | 備考 |
|---|---|---|---|
| V-1 マージから CI の成功の後10分以内に更新され、ログに `deployed <SHA>. backup before the update: ...` があり、R2 にそのバックアップがある(SC-001、SC-003) | | | |
| V-2 開発用の作業ディレクトリのブランチ、`HEAD`、未コミットの変更が変わらない(SC-005) | | | |
| V-3 CI の実行中は `waiting for CI` で待ち、新しいコミットがなければ何もしない(SC-002) | | | |
| V-4 Docker を止めると通知が1回だけ出て、同じコミットでは繰り返さず、`retry` で更新される(SC-004) | | | |
| V-5 失敗の後に新しいコミットが来ると、`retry` なしで試す | | | |
| V-6 早送りできない場合は更新せず、`not-fast-forward` の通知が1回だけ出る | | | |
| V-7 一時停止の間は更新せず、更新の途中の `pause` も消えず、再起動の後も保たれ、手での更新ができ、再開の後に1回で最新に更新される(SC-006) | | | |
| V-8 更新の間の `retry` は `skipped: another run in progress`。ネットワークがないと `transient` で通知しない | | | |
| V-9 スリープからの復帰とログインの後に反映される。ログに秘密の値がない。待ち受けがない。デプロイ専用のチェックアウトに認証情報の設定がない。グローバルの `insteadOf` があっても HTTPS で fetch する。`GIT_ASKPASS` を設定したシェルからでも askpass が呼ばれない | | | |
