# Quickstart: 2人の端末だけに公開する自宅ホスティング

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md) | **Commands**: [contracts/operator-commands.md](./contracts/operator-commands.md)

セットアップの流れと、機能が仕様どおりに動くことを確かめる検証(V-1〜V-9)。検証の結果は `docs/operations/release-checklist.md` に記録する。

## 前提

- ホストの Mac: FileVault が有効(`fdesetup status` が `FileVault is On.`)。Docker Desktop が「ログイン時に起動」の設定。
- Homebrew で `age` と `rclone` を入れてある。
- Tailscale のアカウント(運営者)と、もう1人の利用者のアカウント。
- Cloudflare のアカウント(送信用のドメイン、R2)。Resend のアカウント。
- パスワードマネージャー。

## セットアップ(初回のみ)

1. **Tailscale**(research.md §1〜§3)
   - 管理画面で tailnet 名を個人を特定できないものに選び直し、MagicDNS と HTTPS の証明書を有効にする。Mac のマシン名も同様に変える。
   - ポリシーを [contracts/tailnet-policy.md](./contracts/tailnet-policy.md) のとおりにする。
   - Mac の鍵の期限を無効にする。
   - 運営者の2台目の端末を参加させ、Tailnet Lock を有効にする(署名する端末は Mac と2台目の2台以上。10個の disablement secret をパスワードマネージャーに保管する)。
   - その後で、もう1人の利用者を招待し、その端末に Mac から署名する。
2. **送信用のドメインと Resend**(research.md §7): Cloudflare Registrar でドメインを取り、自動の更新を有効にする。Resend にドメインを追加し、示された DNS のレコードと DMARC を登録する。「送信のみ」の API キーを作る。
3. **R2**(research.md §8): バケットを作り、28日で削除するライフサイクルのルールを設定する。このバケットだけの「Object Read & Write」のトークンを作り、`rclone config` でリモート `r2` を作る。
4. **鍵**(research.md §9、§11): `age-keygen` で鍵の組を作り、秘密鍵をパスワードマネージャーに保管してから、Mac の上の秘密鍵のファイルを削除する。`DATA_ENCRYPTION_KEYS` と `HMAC_SECRET` を新しく生成し、パスワードマネージャーに保管する。
5. **本番の設定**: `~/.config/diary-log/production.env` を [data-model.md](./data-model.md) のとおりに作り、`chmod 600` にする。
6. **Time Machine**: Docker Desktop のディスクイメージと `~/.config/diary-log/` が除外されていることを `tmutil isexcluded` で確かめ、除外されていなければ除外する。
7. **起動**: `npm run private:deploy` を実行し、`tailscale serve --bg --https=443 http://127.0.0.1:3080` を実行する。
8. **バックアップのジョブ**: `deploy/private/com.diary-log.backup.plist` を `~/Library/LaunchAgents/` に置き、`launchctl bootstrap gui/$(id -u) <plist>` で登録する。

## 検証

| ID | 確かめること | 対応する要件 |
|---|---|---|
| V-1 | 到達できる範囲 | FR-001、FR-002、SC-001、tailnet-policy.md |
| V-2 | 端末の追加と取り消し | FR-002、FR-015、SC-007、User Story 4 |
| V-3 | HTTPS、ログイン、利用者の IP アドレス | FR-003、FR-014、SC-002、SC-003 |
| V-4 | メール | FR-006、User Story 1 の 5 |
| V-5 | バックアップ | FR-007〜FR-008、SC-005、SC-005a |
| V-6 | 自動の復帰 | FR-005、SC-004、User Story 2 |
| V-7 | 復元 | FR-010、SC-006 |
| V-8 | 更新 | FR-011、SC-008 |
| V-9 | 開発環境との共存 | FR-017 |

### V-1 到達できる範囲

1. Tailscale を切ったスマートフォン(モバイル回線)で `https://<ホスト名>` を開く → 名前が解決できないか、接続できない。
2. 同じ Wi-Fi の、tailnet にない端末から、Mac の LAN の IP アドレスの `3080`、`443` に接続する → 接続できない(`app` は `127.0.0.1` だけで待ち受けるため)。
3. もう1人の利用者の端末から、`<ホストの tailnet の IP>` の `22`、`3080`、`5173` に接続する → 接続できない。
4. `tailscale funnel status` → 公開していない。

### V-2 端末の追加と取り消し

1. 新しい端末で、もう1人の利用者のアカウントで Tailscale にログインする → 署名の前はアプリに接続できない。
2. Mac で `tailscale lock status` を見て、`tailscale lock sign <ノードの鍵>` で署名する → 10分以内にアプリを使える。
3. 管理画面でその端末を削除する → ログインの状態が残っていても、すぐにアプリに接続できなくなる。
4. 要確認(research.md §2): 鍵の期限切れの後の再ログインで署名が必要かを確かめ、手順書に書く。

### V-3 HTTPS、ログイン、利用者の IP アドレス

1. 許可された iPhone と Android の端末で `https://<ホスト名>` を開く → 証明書の警告が出ない(証明書をインストールしていない)。
2. 新しいアカウントを ID とパスワードで作り、パスキーを追加し、パスキーでもログインできる。
3. モバイル回線から開いて、絵日記の一覧が5秒以内に表示される。
4. 要確認(research.md §6): 2台の端末から、それぞれ誤ったパスワードでログインを試み、試行の制限が端末ごとに数えられることを確かめる(DB の `rate_limits` の行が、接続元ごとに分かれる)。分かれない場合は、research.md §6 の代わりの方法に切り替え、ADR-0009 に記録する。

### V-4 メール

1. 登録のワンタイムパスワードが、Gmail と iCloud メールの両方の受信トレイ(迷惑メールでない)に届く。
2. 受信したメールのヘッダーで、SPF、DKIM、DMARC が `pass` である。
3. `SMTP_URL` の API キーを無効にして登録を試みる → 送信の失敗が画面に表示される(送れたように見せない)。

### V-5 バックアップ

1. `npm run private:backup` → `backup created: ...`。もう一度実行すると `backup exists: ...`。
2. `rclone lsl r2:diary-log-backups` で、オブジェクトがあることを確かめる。
3. ダウンロードしたオブジェクトに対して、`pg_restore -l` が失敗し、`strings` の出力に ID、メールアドレス、日付が現れない(SC-005a)。
4. Docker Desktop を止めて `npm run private:backup` → 終了コード 1、`backup failed: dump`、ログに追記、macOS の通知が出る。
5. 要確認(research.md §8): 古い日付のオブジェクトがライフサイクルにより削除されるまでの遅れを、運用を始めてから29日目と30日目に確かめる。

### V-6 自動の復帰

1. Mac を再起動してログインし、何も起動せずに待つ → 5分以内に、もう1人の利用者の端末から使える。
2. Mac をスリープさせ、利用者の端末で絵日記を書いて保存する → 接続できないことが表示され、入力中の内容が残る。Mac の復帰の後1分以内に保存できる。
3. `docker kill diary-prod-app-1` → 自動で起動し直し、保存済みの絵日記が読める。

### V-7 復元

1. パスワードマネージャーから age の秘密鍵をコピーし、`pbpaste | npm run private:restore -- <最新のバックアップの名前>` を実行する。
2. 出力の `restored: <絵日記の件数> diaries, <ユーザーの数> users, decrypted: all` を確かめ、件数が本番と一致することを確かめる(本番の件数は `docker compose -p diary-prod exec db psql -U diary -c 'select count(*) from diaries'` で数え、アクセスの記録に残す)。
3. 手順書に従い、開始から60分以内に終えられることを確かめる(SC-006)。
4. `npm run private:restore -- --clean` で後片付けをし、`docs/operations/production-access.md` に記録する。
5. 本番を置き換える場合(Mac の故障など)の手順: 新しいマシンでセットアップの 1〜6 を行い、`diary-prod` に復元してから `tailscale serve` を設定する。マシン名は、元のマシンを tailnet から削除した後に、同じ名前にする(パスキーの RP ID を変えないため)。

### V-8 更新

1. 絵日記がある状態で、新しいコミットを取り込み、`npm run private:deploy` を実行する → 更新の前のバックアップが作られ、既存の絵日記がすべて読める。
2. 失敗するマイグレーションを持つ版で試す(検証用のブランチ) → `app` は古い版のまま応答し続け、終了コード 1。

### V-9 開発環境との共存

1. 本番の構成が動いている状態で、`docker compose up -d` と `npm run dev` を実行する → どちらも起動し、`https://localhost:5173` の開発環境に本番の絵日記が現れない。
2. `npm run test:e2e` が成功する。
