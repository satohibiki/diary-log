# 自宅のホスティングの手順書(2人の端末だけに公開する)

運営者の Mac で本番の構成を動かし、Tailscale の非公開のネットワーク(tailnet)に参加した端末からだけ使えるようにする。
判断の理由は [ADR-0009](../adr/0009-private-hosting-with-tailscale.md)、設計は `specs/005-tailscale-private-hosting/` を参照。

- 本番の設定: `~/.config/diary-log/production.env`(権限 600。リポジトリ、iCloud の同期、Time Machine に置かない)
- 本番の Compose: `deploy/private/compose.yaml`(プロジェクト名 `diary-prod`)。直接ではなく `npm run private:*` から使う
- 実際の tailnet 名、IP アドレス、ドメイン名、鍵を、リポジトリのファイルに書かない
- 本番の DB や鍵に直接触れたら、[production-access.md](./production-access.md) に記録する
- 自動デプロイ(007)を使い始めたら、本番の操作(`npm run private:*`)とバックアップのジョブは、開発用の作業ディレクトリ
  ではなくデプロイ専用のチェックアウトで行う([7.2](#72-準備))

## 1. 初回のセットアップ

### 1.1 Mac の準備

1. FileVault を有効にする: `fdesetup status` が `FileVault is On.` を表示することを確かめる。
2. Docker Desktop の Settings → General で「Start Docker Desktop when you sign in to your computer」を有効にする。
3. Homebrew で運用のツールを入れる: `brew install age rclone`

### 1.2 Tailscale

**順番が大切**: 証明書を発行すると、ホスト名が誰でも見られる公開の記録(Certificate Transparency)に残る。
名前を決めてから、HTTPS を有効にする。

1. Mac に Tailscale の macOS 版を入れ、運営者のアカウントでログインする。設定で「ログイン時に起動」を有効にする。
2. 管理画面(login.tailscale.com/admin)の DNS で、**tailnet 名**を、個人を特定できない名前(本名、メールアドレス、
   住所を含まない名前)に選び直す。
3. Machines で Mac の**マシン名**を、個人を特定できない名前(例: `diary`)に変える。
   **このホスト名はパスキーに結び付くため、以後は変えない。**
4. DNS で MagicDNS を有効にし、HTTPS Certificates を有効にする。
5. Machines で Mac の「Disable key expiry」を選び、鍵の期限を無効にする。
6. Access controls を、`deploy/private/tailnet-policy.hujson` の内容で置き換える(ファイルの冒頭の手順のとおり、
   `<ホストの tailnet の IP>` を `tailscale ip -4` の値に置き換えてから貼り付ける)。
7. **署名する2台目の端末を参加させる**。Tailnet Lock は、署名する端末(trusted signing nodes)を2台以上選ぶ必要がある。
   運営者が持つ別の端末(スマートフォンか PC)に Tailscale を入れ、**運営者のアカウント**でログインする。
   - もう1人の利用者の端末は選ばない(選ぶと、その利用者も端末を許可できるようになる)。
   - 管理画面でスマートフォンを選べない場合は、運営者の別の PC を使う。
8. **Tailnet Lock を有効にする**(もう1人の利用者を招待する**前**に行う。後から加わる端末を、署名するまで通信させないため)。
   1. 管理画面の Settings → Device management で Tailnet Lock の有効化を開く。
   2. 署名する端末として、ホストの Mac と 7 の端末を選ぶ。
   3. disablement secret を Tailscale のサポートに預けるかを選ぶ(預けると、全部をなくしたときにサポートが解除できる。
      ただし、サポートが解除した後は再び有効にできない)。
   4. 表示される `tailscale lock init ...` のコマンドをコピーし、ホストの Mac のターミナルで実行する。
   5. 一度だけ表示される **10個の disablement secret をすべてパスワードマネージャーに保管する**(Mac のファイルやメモには
      保存しない)。Tailnet Lock を解除する唯一の手段であり、二度と表示されない。解除に必要なのは1つだけ。
   6. `tailscale lock status` で、Tailnet Lock が有効であり、ホストの Mac と 7 の端末が trusted keys に入っていることを
      確かめる。
   - 「初期化する端末が信頼されていない」という 500 のエラーで失敗する既知の不具合がある(公式の文書)。出た場合は、
     公式の文書の対処を確かめる。
   - 解除は `tailscale lock disable <disablement secret>`。使った secret は全端末に配られるため、使用済みとして扱う。
9. Users で、もう1人の利用者を招待する。端末の追加は [4. 端末の追加と取り消し](#4-端末の追加と取り消し) の手順で行う。

### 1.3 送信用のドメインと Resend

1. Cloudflare のアカウントを作り、Registrar で送信用のドメインを取得する。名前に個人を特定できる情報を含めない。
   - 自動の更新(Auto-renew)を有効にする。期限が切れると、登録、初めて使う端末でのログイン、復旧ができなくなる。
   - WHOIS に登録者の情報が出ないこと(Cloudflare Registrar は既定で非公開)を確かめる。
   - 更新の費用を、取得の前に確かめる。
2. Resend のアカウントを作り、Domains で送信用のドメインを追加する。示された SPF と DKIM のレコードを、Cloudflare の
   DNS に登録し、Resend で Verified になるのを待つ。
3. Cloudflare の DNS に DMARC のレコードを加える: 名前 `_dmarc`、TXT、値 `v=DMARC1; p=quarantine`
   (`rua=` は付けない。集計の報告を外部へ送らないため)。
4. Resend の API Keys で、権限を「Sending access」、対象を送信用のドメインだけにしたキーを作る。

### 1.4 Cloudflare R2(バックアップの保管先)

1. Cloudflare の R2 を有効にする(支払い方法の登録が必要。容量は無料の範囲に収まる)。
2. バケット `diary-log-backups` を作る。
3. バケットの Settings → Object lifecycle rules で、すべてのオブジェクトを**作成から28日で削除**するルールを加える
   (既定の「未完了のマルチパートのアップロードを7日で削除」のルールは残す)。バケットのロックは設定しない。
4. R2 の API Tokens で、権限を「Object Read & Write」、対象をこのバケットだけにしたトークンを作る。
5. `rclone config` で、リモートを作る: 名前 `r2`、種類 `s3`、provider `Cloudflare`、アクセスキーとシークレットに
   トークンの値、endpoint に `https://<アカウント ID>.r2.cloudflarestorage.com`。
6. `chmod 600 ~/.config/rclone/rclone.conf`
7. `rclone lsf r2:diary-log-backups` がエラーなく終わることを確かめる。

### 1.5 鍵と本番の設定

1. バックアップの鍵を作る。秘密鍵を Mac に残さない:
   ```bash
   age-keygen -o /tmp/diary-backup.key   # 表示される「Public key: age1...」を控える
   ```
   `/tmp/diary-backup.key` の中の `AGE-SECRET-KEY-1...` をパスワードマネージャーに保管してから、
   `rm /tmp/diary-backup.key` で削除する。
2. 本番の設定のファイルを作る:
   ```bash
   mkdir -p ~/.config/diary-log && touch ~/.config/diary-log/production.env && chmod 600 ~/.config/diary-log/production.env
   ```
3. 値を書く(`specs/005-tailscale-private-hosting/data-model.md` の「本番の設定」の表を参照)。鍵は開発用の値を使わず、
   新しく生成する:
   ```bash
   node -e "console.log(crypto.randomBytes(32).toString('base64'))"   # DATA_ENCRYPTION_KEYS の 1: の後、HMAC_SECRET
   node -e "console.log(crypto.randomBytes(32).toString('hex'))"      # DB_PASSWORD
   ```
   ```text
   APP_ORIGIN=https://<マシン名>.<tailnet 名>.ts.net
   RP_ID=<マシン名>.<tailnet 名>.ts.net
   RP_NAME=diary-log
   DATA_ENCRYPTION_KEYS=1:<base64>
   ACTIVE_KEY_VERSION=1
   HMAC_SECRET=<base64>
   SMTP_URL=smtps://resend:<Resend の API キー>@smtp.resend.com:465
   MAIL_FROM=diary-log <no-reply@<送信用のドメイン>>
   PORT=3000
   TRUST_PROXY=true
   DB_PASSWORD=<hex>
   BACKUP_AGE_RECIPIENT=age1...
   BACKUP_REMOTE=r2:diary-log-backups
   ```
4. `DATA_ENCRYPTION_KEYS`、`ACTIVE_KEY_VERSION`、`HMAC_SECRET` を、パスワードマネージャーに保管する。
   **`DATA_ENCRYPTION_KEYS` をなくすと、すべての絵日記とメールアドレスが読めなくなる。**
   R2 と同じ Cloudflare のアカウントや、Mac のファイルには保管しない。

### 1.6 Time Machine からの除外

Docker Desktop のディスクイメージ(本番の DB を含む)と本番の設定が Time Machine に残ると、30日を超えて残る。

```bash
tmutil isexcluded ~/Library/Containers/com.docker.docker/Data/vms/0/data/Docker.raw
tmutil isexcluded ~/.config/diary-log
```

`[Excluded]` と表示されないものは、`tmutil addexclusion <パス>` で除外し、もう一度確かめる。`sudo` と `-p` は付けない
(`-p` はシステム全体の設定を変えるため、ターミナルにフルディスクアクセスを求められる。付けなければ、自分のファイルに
除外の印を付ける方式になり、特別な権限は要らない)。それでも除外できない場合は、システム設定 → 一般 → Time Machine →
オプションの「バックアップから除外」に加える。ターミナルにフルディスクアクセスを与えない。
Time Machine を設定していない場合も除外しておき、後で Time Machine を使い始めたときにもう一度確かめる。
Docker Desktop の版によってディスクイメージの場所が違う場合は、Docker Desktop の Settings → Resources →
Advanced の「Disk image location」の場所を除外する。

### 1.7 起動

```bash
npm run private:deploy        # イメージの作成、バックアップ、マイグレーション、起動(初回もこれを使う)
tailscale serve --bg --https=443 http://127.0.0.1:3080
tailscale serve status        # https://<マシン名>.<tailnet 名>.ts.net が 127.0.0.1:3080 を指すこと
tailscale funnel status       # 公開していないこと
```

`private:deploy` は作業ツリーに未コミットの変更があると止まる。初回は main を checkout した状態で実行する。

### 1.8 バックアップのジョブ

[3. バックアップ](#3-バックアップ) を参照。

## 2. 自動の起動と復帰

- **再起動の後**: FileVault が有効なため、運営者が Mac にログインするまで、アプリは起動しない。ログインすると、
  Docker Desktop と Tailscale が起動し、`restart: unless-stopped` のコンテナ(`db`、`app`)が自動で起動する。
  5分以内に、もう1人の利用者の端末から使えるようになる。
- **スリープからの復帰**: コンテナはそのまま再開し、Tailscale が再接続する。1分以内に使えるようになる。
- **異常終了**: `app` や `db` が異常終了すると、Docker が自動で起動し直す。
- **手で止めた場合**: `docker compose stop` などで手で止めたコンテナは、自動では起動しない。`npm run private:up` で再開する。
- **使えない時間**: Mac がスリープしている間、停止している間、ネットワークにつながっていない間は、もう1人の利用者は
  アプリを使えない。書いている途中の内容は、利用者の端末に残る。電源につないでいる間はスリープしない設定
  (System Settings → Battery → Options →「Prevent automatic sleeping on power adapter when the display is off」)に
  するかは、運営者が決める。

## 3. バックアップ

`npm run private:backup` は、その日(Asia/Tokyo)のバックアップが R2 になければ、`pg_dump` の出力を age の公開鍵で
暗号化して R2 に置く。暗号化の前のダンプはディスクに書かない。古いバックアップは R2 のライフサイクルが28日で削除する。

### 3.1 launchd のジョブの登録

`deploy/private/com.diary-log.backup.plist` の冒頭の手順のとおりに登録する。1時間ごとと、ログインの時に実行される。

```bash
cp deploy/private/com.diary-log.backup.plist ~/Library/LaunchAgents/
# コピーしたファイルの <リポジトリの絶対パス> と <ホーム> を置き換える
mkdir -p ~/Library/Logs/diary-log
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.diary-log.backup.plist
launchctl kickstart gui/$(id -u)/com.diary-log.backup   # すぐに1回実行する
rclone lsl r2:diary-log-backups                          # その日のバックアップがあること
```

リポジトリを移動したら、plist のパスも直して登録し直す(`launchctl bootout gui/$(id -u)/com.diary-log.backup` の後に
`bootstrap`)。

### 3.2 失敗に気付く

- 失敗すると、macOS の通知「バックアップに失敗しました(<段階>)」が出る。
- `~/Library/Logs/diary-log/backup.log` に `backup failed: <段階>` が残る。各コマンドのエラーの出力も同じログに残る。

| 段階 | よくある原因 |
|---|---|
| `config` | `production.env` がない、権限が 600 でない、`BACKUP_REMOTE` か `BACKUP_AGE_RECIPIENT` がない |
| `list` | ネットワークにつながっていない、R2 のトークンの失効 |
| `dump` | Docker Desktop が動いていない、`db` が止まっている |
| `encrypt` | `age` が入っていない、公開鍵の誤り |
| `upload` | ネットワークの切断、R2 のトークンの権限の不足 |

失敗した場合、1時間後に自動で再び試す。原因を直したら `launchctl kickstart gui/$(id -u)/com.diary-log.backup` で
すぐに試せる。

### 3.3 ライフサイクルの確認

運用を始めてから29日目と30日目に `rclone lsl r2:diary-log-backups` を実行し、作成から28日を過ぎたものが消えていること、
30日を過ぎたものが残っていないことを確かめ、[release-checklist.md](./release-checklist.md) の V-5 に記録する。

## 4. 端末の追加と取り消し

### 4.1 端末を追加する(機種の変更など)

1. 新しい端末に Tailscale のアプリを入れ、その端末の利用者のアカウントでログインする。
   この時点では、Tailnet Lock により、どの端末とも通信できない(アプリも開けない)。
2. Mac で `tailscale lock status` を実行し、署名されていない端末の一覧から、新しい端末のノードの鍵(`nodekey:...`)を
   確かめる。管理画面の Machines の名前と、利用者の申告が一致することを確かめる。
3. `tailscale lock sign nodekey:...` で署名する。
4. 新しい端末で `https://<マシン名>.<tailnet 名>.ts.net` を開き、ログインできることを確かめる。

**鍵の期限切れの後の再ログイン**: 利用者の端末は、既定で180日ごとに再ログインが必要になる。再ログインの後に
署名が必要かは、運用の検証(V-2)で確かめて、ここに書く: `(未確認)`

### 4.2 なくした端末を締め出す

1. 管理画面の Machines で、その端末を Remove する。その端末からは、すぐにアプリに接続できなくなる。
2. 利用者は、別の端末からアプリにログインし、ほかの端末のログインの状態を終了させる(セキュリティ設定)。
3. パスワードを変更する(ほかの端末のログインの状態と、確認済みの端末がすべて失効する)。

### 4.3 ホストの Mac をなくした、または壊れた場合

1. 管理画面の Machines で、なくした Mac を Remove する(R2 のトークンも、Cloudflare で失効させて作り直す)。
2. 新しいマシンで [1. 初回のセットアップ](#1-初回のセットアップ) の 1.1、1.3 の API キーの作り直し、1.4 の 4〜7、
   1.5、1.6 を行う。鍵はパスワードマネージャーの写しを使う(**新しく生成しない**)。
3. [5.3 本番を置き換える](#53-本番を置き換える) の手順で復元する。
4. 新しいマシンの**マシン名を、元の Mac と同じ名前**にする(元の Mac を Remove した後なら付けられる)。
   名前が変わると、パスキーが使えなくなる。
5. 新しいマシンは、署名の前は tailnet で通信できない。1.2 の 7 の、署名するもう1台の端末から、新しいマシンに署名する
   (`tailscale lock sign nodekey:...`)。その後、なくした Mac の鍵を署名する端末から外し(`tailscale lock remove`)、
   新しいマシンを加える(`tailscale lock add`)。署名する端末がすべて使えない場合は、1.2 の 8 で保管した
   disablement secret で解除し、1.2 の 8 から有効にし直す。

## 5. 復元

自動デプロイ([7](#7-自動デプロイ))を使っている場合、5.1 と 5.3 の前に一時停止し、終わった後に再開する
(復元の作業の途中に自動の更新が割り込まないようにするため。[7.5](#75-一時停止と再開))。コマンドはデプロイ専用の
チェックアウトで実行する。

```bash
npm run private:auto-deploy -- pause
npm run private:auto-deploy -- status      # running: no になるまで待つ
# ここで 5.1 または 5.3 の作業を行う
npm run private:auto-deploy -- resume
```

### 5.1 復元の確認(定期的に行う)

本番には触れずに、別の Compose のプロジェクト `diary-restore` に復元し、すべての絵日記、画像、メールアドレスを復号
できるかを確かめる。

```bash
rclone lsf r2:diary-log-backups                       # 最新のバックアップの名前を確かめる
# パスワードマネージャーから age の秘密鍵(AGE-SECRET-KEY-1...)をコピーしてから:
pbpaste | npm run private:restore -- diary-<YYYY-MM-DD>T<HHmmss>+0900.dump.age
# → restored: <件数> diaries, <人数> users, <件数> likes, <件数> comments, decrypted: all
docker compose -p diary-prod --env-file ~/.config/diary-log/production.env -f deploy/private/compose.yaml \
  exec db psql -U diary -c 'select count(*) from diaries'   # 本番の件数と比べる
npm run private:restore -- --clean
```

- 秘密鍵は一時のファイル(権限 600)に置き、終わると削除される。クリップボードに残った秘密鍵は、別の文字列をコピーして消す。
- 本番の件数を数えたことと、復元の確認をしたことを [production-access.md](./production-access.md) に記録する。

### 5.2 更新の失敗から戻す

マイグレーションに失敗した場合、`app` は古い版のまま動いている。データを戻す必要がある場合だけ、5.3 の手順で、
`private:deploy` が表示した「更新の前のバックアップ」から戻す。

### 5.3 本番を置き換える

**本番のデータを消す操作を含む。** 実行の前に、最新のバックアップから 5.1 の確認が成功することを確かめる。
自動デプロイを使っている場合は、先に `pause` して `status` で `running: no` を確かめ、最後の `private:up` の後に
`resume` する(5 の冒頭)。

```bash
C="docker compose -p diary-prod --env-file $HOME/.config/diary-log/production.env -f deploy/private/compose.yaml"
export DIARY_ENV_FILE=$HOME/.config/diary-log/production.env
eval "$C stop app"
eval "$C down -v"                 # 本番の DB のボリュームを削除する
eval "$C up -d --wait db"
pbpaste > /tmp/diary-backup.key && chmod 600 /tmp/diary-backup.key
rclone cat r2:diary-log-backups/<バックアップの名前> | age -d -i /tmp/diary-backup.key \
  | eval "$C exec -T db pg_restore -U diary -d diary --no-owner --exit-on-error"
rm /tmp/diary-backup.key
eval "$C run --rm --no-deps app node apps/server/src/platform/db/verify-restore.ts"
npm run private:up
```

[production-access.md](./production-access.md) に記録する。

## 6. 更新

通常は、main にマージされ CI に成功した変更が自動で反映される([7. 自動デプロイ](#7-自動デプロイ))。手で更新する場合は、
デプロイ専用のチェックアウトで次の順に行う(自動デプロイの更新と重ならないようにするため。pause と resume の詳細は
[7.5](#75-一時停止と再開))。

```bash
cd ~/diary-log-deploy
npm run private:auto-deploy -- pause
npm run private:auto-deploy -- status      # running: no になるまで待つ
git pull --ff-only
npm run private:deploy
npm run private:auto-deploy -- resume
```

自動デプロイを使っていない場合は、`git switch main && git pull --ff-only && npm run private:deploy` だけでよい。

音声入力(051、ADR-0028)のために、イメージには whisper.cpp(`whisper-cli`)と認識のモデルが入る。
whisper.cpp とモデルは `npm audit` の対象外のため、更新のたびに次を手で確かめる。

- <https://github.com/ggml-org/whisper.cpp/security/advisories> に公開済みの勧告がないか(2026-12-28 の時点では 0 件)。
  勧告があれば、`Dockerfile` の whisper.cpp のタグとコミットを、修正された版に上げる(ADR に理由を残す)。
- <https://github.com/ggml-org/whisper.cpp/releases> に新しいリリースがないか。
- イメージの作成(`private:deploy`)は、モデル(約 574MB)の取得と whisper.cpp のビルドを含むため、初回は時間がかかる。
  Docker Desktop のメモリーは 4GB 以上にする(モデルの読み込みに約 1GB 使い、ほかのコンテナと同時に動くため)。

`private:deploy` は、作業ツリーの確認、イメージの作成、DB の起動、更新の前のバックアップ、マイグレーション、`app` の
起動し直しの順に行い、どこかで失敗したら止まる。

| 失敗の段階 | 状態と対処 |
|---|---|
| `clean` | 未コミットの変更がある。コミットするか戻してから再び実行する |
| `build` | イメージを作れない。`app` は古い版のまま。エラーの出力を確かめる |
| `db` | DB が起動しない。Docker Desktop が動いているかを確かめる |
| `backup` | バックアップを作れない。[3.2](#32-失敗に気付く) の表で原因を確かめる。マイグレーションは実行されていない |
| `migrate` | マイグレーションに失敗した。`app` は古い版のまま動いている。必要なら [5.2](#52-更新の失敗から戻す) |
| `restart` | 新しい版の起動に失敗した。`docker logs diary-prod-app-1` を確かめる |

成功すると、更新の前のバックアップの名前が表示される。

## 7. 自動デプロイ

main にマージされ、CI(`ci.yml` の main への push の実行)がすべて成功した変更を、運営者の操作なしで本番に反映する。
GitHub の Deploy のワークフロー(`.github/workflows/deploy.yml`)のジョブを、**本番の Mac の runner**(GitHub への
アウトバウンドの接続だけを持つ)が受け取り、`private:deploy` と同じ手順で更新する。外から本番の Mac に入る経路は作らない。
判断の理由は [ADR-0012](../adr/0012-auto-deploy-by-self-hosted-runner.md)、設計は `specs/007-auto-deploy-main/` を参照。

### 7.1 仕組み

```text
GitHub の画面で main にマージ → CI(ci.yml)の成功 → Deploy のワークフロー(workflow_run)
  → 本番の Mac の runner がジョブを受け取る → ガード(job-started のフック)がジョブを確かめる
  → node scripts/private/auto-deploy.ts job → 既存の更新の手順(private:deploy)
```

- 更新は、本番の版が main の先頭の祖先である場合(早送り)だけ行う。ジョブの対象のコミットが main の先頭でなければ
  何もしない(`skipped (superseded)`)。
- マージがない間は何も動かない(定期的な確認はない)。Mac がスリープ、停止、ログアウトしている間は、GitHub 側でジョブが
  待ち(Queued)になり、復帰の後に実行される。
- GitHub には認証なしでアクセスする(公開のリポジトリの読み取りだけ)。書き込みの権限を持つ認証情報は使わない。
- **ガード**: runner はジョブの手順の前に、本番の Mac に置いたガード(`runner-guard.ts`)を実行し、main へのマージで起きた
  main の `deploy.yml` のジョブ以外を、手順を1つも実行せずに拒否する(リポジトリのワークフローのファイルでは変えられない)。
- **公開されるログ**: Deploy のジョブのログは公開される。出るのは、runner の名前、フックのパス、`runner-guard: accepted` または
  `runner-guard: job rejected`、`auto-deploy: <結果> <SHA>` の1行だけ。詳しいログは Mac の
  `~/Library/Logs/diary-log/auto-deploy.log`(各行に `run=<番号> attempt=<n>`)と `runner-guard.log` にだけ書く。

### 7.2 準備

**ガード(7.3)を導入する前に、runner を登録、起動しない。** 本番で有効にするのは、7.2 と 7.3 をすべて終え、
`docs/operations/release-checklist.md` の確認(特に V-5 の g)を終えた後。

**マージの運用のルール(必ず守る)**

- main へのマージは、**運営者だけが、変更の内容を確かめてから行う。エージェントは main にマージしない。**
- 自動デプロイを有効にすると、main にマージされたコードは人の操作なしで本番の Mac で動く。新しい版の `deploy.ts` は
  運営者の権限で動くため、`production.env` と鍵にも届く。
- **`.github/workflows/deploy.yml` の変更は、本番の Mac で動くコードの変更として特に注意して確かめる。**
- エージェントは運営者の GitHub の認証情報を使うため、技術的にはマージでき、下のブランチの保護でも止められない。
  そのため、このルールで守る(残るリスクは ADR-0012 の「影響」)。

**GitHub の設定**(リポジトリの Settings)

- Branches(または Rules → Rulesets): `main` に、PR を必須、ステータスチェック `verify`(CI)の成功を必須、強制 push の
  禁止、ブランチの削除の禁止(管理者にも適用)。
- Actions → General → Fork pull request workflows from outside collaborators: **Require approval for all external contributors**。
- Actions → General → Workflow permissions: **Read repository contents and packages permissions**。
  **Allow GitHub Actions to create and approve pull requests** を外す。

**デプロイ専用のチェックアウトの作成**

開発用の作業ディレクトリとは別の場所に、認証なしの HTTPS で clone する。開発用の作業ディレクトリの中や下に置かない。
このチェックアウトに認証情報を設定しない。

```bash
git clone https://github.com/<owner>/<repo>.git ~/diary-log-deploy
cd ~/diary-log-deploy
git remote get-url origin       # https://github.com/<owner>/<repo>.git であること(SSH の URL は受け付けない)
npm run private:deploy          # 本番をこのチェックアウトの版にそろえる(バックアップも作られる)
npm run private:auto-deploy -- status   # enabled、production が main と同じ、last failure: none
```

このチェックアウトのファイルを手で編集しない(未コミットの変更があると、自動デプロイは段階 `clean` で止まる)。

**本番の操作の場所を移す**

開発用の作業ディレクトリはフィーチャーブランチ(レビュー前のコード)を開いていることが多い。そこから本番の操作を行うと、
main にない運用のスクリプトが本番の鍵と DB に触れる。そのため、次をデプロイ専用のチェックアウトで行う。

- [1.7](#17-起動)、[3](#3-バックアップ)、[5](#5-復元)、[6](#6-更新) の `npm run private:*`
- [3.1](#31-launchd-のジョブの登録) のバックアップのジョブ。登録し直して、そこから動くことを確かめる。

```bash
launchctl bootout gui/$(id -u)/com.diary-log.backup
# ~/Library/LaunchAgents/com.diary-log.backup.plist の cd の先を、デプロイ専用のチェックアウトの絶対パスに直す
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.diary-log.backup.plist
launchctl print gui/$(id -u)/com.diary-log.backup | grep -A3 arguments   # デプロイ専用のチェックアウトを指すこと
launchctl kickstart gui/$(id -u)/com.diary-log.backup
tail -n 3 ~/Library/Logs/diary-log/backup.log   # 実行した時刻の backup created(その日のものがあれば backup exists)
```

**古い方式(launchd の5分ごとの確認、ADR-0011)の解除**: 登録していた場合だけ行う。

```bash
launchctl bootout gui/$(id -u)/com.diary-log.auto-deploy 2>/dev/null; rm -f ~/Library/LaunchAgents/com.diary-log.auto-deploy.plist
launchctl list | grep -c com.diary-log.auto-deploy   # 0
```

開発用の作業ディレクトリからの `npm run private:*` も、これまでどおり動く。

### 7.3 本番の Mac の runner とガード

次の順に行う。各手順の詳細と期待は `specs/007-auto-deploy-main/quickstart.md` の S-4〜S-6 と V-5〜V-7 にある。

**1. ガードの導入(root の所有)**

- `scripts/private/runner-guard.ts` と `deploy/private/runner/job-started.sh` の**差分を確かめてから**、
  `/usr/local/libexec/diary-log-runner/`(`root:wheel`、ファイルは 644、`job-started.sh` は 755)に**コピーして置く**。
  リポジトリのファイルを直接参照しない(main にマージされた変更や自動デプロイが、ガードを書き換えないため)。
- `job-started.sh` の `<Node の絶対パス>` は、**ホームのディレクトリの外**の Node(例 `/opt/homebrew/bin/node`)に置き換える。
  nvm などホームの下の Node は使わない(パスにユーザー名が入り、ジョブの権限で書き換えられるため)。
- 条件の設定 `/usr/local/etc/diary-log-runner/guard.json`(`root:wheel`、644)は `deploy/private/runner/guard.example.json`
  から作る。`repository` と、runner の `_work/_temp/_github_workflow` を `realpath` した `eventPathRoot` を書く。
- **`ciWorkflow` と `eventPathRoot` を変えるのは、実際のイベントの値を確かめ、人間が承認した後に、完全一致の値でだけ行う。**
  正規表現や前方一致で条件を緩めない。

**2. 手元での模擬**(quickstart S-4): 受け付けるジョブと、拒否するジョブ(`pull_request`、別のブランチ、場所の外のイベントの
ファイル、`NODE_OPTIONS` を付けたもの)を `job-started.sh` に与え、終了コードと `runner-guard.log` を確かめる。

**3. Mac の名前の確認**(quickstart S-5): Deploy のジョブのログには runner を動かす Mac の名前が出る(公開される)。
ユーザーの名前など個人の情報を含む場合は、Tailscale の管理画面でマシンの名前を先に固定してから、Mac の名前を一般的な名前に
変える(本番の URL が変わらないことを確かめる)。

**4. runner の取得と登録**(quickstart S-6)

- GitHub の Settings → Actions → Runners → New self-hosted runner(macOS、ARM64)の手順で、`~/actions-runner-diary-log` に取得し、
  SHA-256 を確かめる。`https://github.com/actions/runner/security/advisories` で、未修正の既知の脆弱性がないことを確かめる。
- 登録は**このリポジトリだけ**に、次のオプションで行う。

  ```bash
  ./config.sh --url https://github.com/<owner>/<repo> --token <画面のトークン> \
    --name diary-log-deploy --labels diary-log-deploy --no-default-labels --work _work --disableupdate --unattended
  ```

  `--no-default-labels` により、`runs-on: self-hosted` だけのジョブはこの runner に渡らない。`--disableupdate` の理由は下の
  「runner の自動の更新を止める」。
- runner のディレクトリの `.env`(600)に、`deploy/private/runner/runner.env.example` の
  `ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/libexec/diary-log-runner/job-started.sh` と
  `DIARY_LOG_DEPLOY_DIR=<デプロイ専用のチェックアウトの絶対パス>` を書く。`.path` に node、git、docker のディレクトリを含める。
  `.runner`、`.credentials`、`.credentials_rsaparams` も 600 にする。リポジトリに含めない。
- `./svc.sh install`、`./svc.sh start`。`./config.sh --version` の版を控える。`actions/runner` のリポジトリを
  Watch(Releases と Security alerts)する。

**5. 直後に V-5 の g**(ほかのジョブより前に)

ジョブ側の環境変数(`env:` の `NODE_OPTIONS`、`BASH_ENV`、偽の `GITHUB_*`、`HOME`)が、フックに届かないことを、テスト用の
ブランチのワークフローで確かめる(quickstart V-5 g)。**届いた証拠(拒否の理由が `environment`、または
`/tmp/diary-log-guard-breach*` ができた)があれば、すぐに `./svc.sh stop` で止め、登録を外して人間に相談する。**
g が終わるまで、PR のワークフローを承認しない。その後、V-5 の残りのきっかけ(a〜f)、V-6、V-7 を行う。

**ガードを更新する手順**

リポジトリの `runner-guard.ts` の差分を運営者が確かめてから、手順 1 のコピーをやり直す。自動では更新されない。
runner を入れ直した後、更新した後は V-5(特に g)をやり直す。

**拒否されたジョブを見つけたときの対処**

`~/Library/Logs/diary-log/runner-guard.log`(`npm run private:auto-deploy -- status` の `guard log`)で、合わなかった条件と
値を確かめる。通知は「本番の Mac で、条件に合わないジョブを拒否しました」。

| 条件 | 意味 |
|---|---|
| `config` | `guard.json` がない、読めない、形が違う。すべてのジョブを拒否する |
| `input` | 環境変数がない、イベントのファイルが読めない、場所が `eventPathRoot` の直下の `event.json` でない |
| `environment` | フックの環境に、運用では設定しない環境変数(`NODE_*`、`BASH_ENV` など)があった。**ジョブ側の値が届いている疑い。runner を止めて相談する** |
| `repository`、`event`、`branch`、`workflow`、`trigger` | リポジトリ、きっかけ、ブランチ、ワークフローのファイル、CI の結果が条件と一致しない |

外部の人のジョブなら、PR を閉じ、フォークの承認の設定を確かめる。**正しいはずのデプロイのジョブが拒否された場合は、
条件を緩めずに**、`runner-guard.log` の値を添えて原因(`GITHUB_WORKFLOW_REF`、`workflow_run.path` の形など)を確かめ、
人間に相談する。

**止める、登録を外す**

runner の安全が疑わしいときは、まず止める。

```bash
cd ~/actions-runner-diary-log
./svc.sh stop
./svc.sh uninstall
./config.sh remove --token <GitHub の画面のトークン>
sudo rm -r /usr/local/libexec/diary-log-runner /usr/local/etc/diary-log-runner    # フックとガードの削除
```

止めている間にマージした変更は、Deploy のジョブが GitHub 側で待ち(Queued)になり、`./svc.sh start` の後に実行される。

**runner の自動の更新を止める**

登録のオプション `--disableupdate` で、runner の自動の更新を止める。V-5 g で確かめたのは**その版の**フックの環境の挙動で、
自動の更新は運営者の知らないうちに版を変えるため。修正を知るために `actions/runner` を Watch し、次の手順で手で更新する。

**runner の手での更新**

1. `cd ~/actions-runner-diary-log && ./svc.sh stop`
2. 新しい版を GitHub のリリースから取得し、SHA-256 と `https://github.com/actions/runner/security/advisories` を確かめる。
3. 配布物を展開して置き換える(`.runner`、`.credentials*`、`.env`、`.path`、`_work` は残す)。`./config.sh --version` で
   新しい版になったことを確かめる。
4. **`./svc.sh start` の前に**、GitHub の Actions の画面で、待ち(Queued)のジョブがないことを確かめる。あれば取り消す
   (`start` の直後に runner がそのジョブを受け取り、V-5 g より前に動いてしまうため)。
5. `./svc.sh start` の後、**ほかのジョブより前に V-5 g** を行い、新しい版と結果を記録する(`release-checklist.md`)。
   届いた証拠があれば、止めたまま人間に相談する。

古い版を GitHub が受け付けなくなった場合は、ジョブが待ちのままになる(本番の Mac では何も動かない安全な側)。
その場合も、同じ手順で更新する。

### 7.4 失敗に気付く、やり直す

- 失敗すると、macOS の通知「自動デプロイに失敗しました(<段階>、<SHA の先頭7文字>)」が出る。Mac のログに
  `auto-deploy failed: <段階> <SHA> run=… attempt=…` が残り、GitHub の Deploy のジョブの結果が失敗になる
  (公開されるのは `auto-deploy: failed (<段階>) <SHA>` だけ)。GitHub からのメールの通知が別に届く場合がある。
  `private:deploy` の出力は Mac のログにだけ残る。
- 同じコミットについての通知は1回だけ。失敗したコミットは自動では繰り返さない(ジョブの試行1回目は
  `skipped (known-failure)`)。main に新しいコミットが入る、GitHub の画面での再実行、または `retry` で試す。
- 段階 `backup` の失敗では、既存のバックアップの通知「バックアップに失敗しました(<段階>)」も別に出る(通知が2つ)。
- CI が失敗したコミットは更新しない(通知もしない)。Deploy のジョブは Skipped になる。CI を再実行して成功すれば、
  Deploy のワークフローが再び動き、反映される。

**やり直し**: 原因を直してから、次のどちらかで行う。

- GitHub の画面で、失敗した Deploy のジョブを**再実行**する(試行2回目以上で、失敗したコミットと同じなら、失敗の記録を
  消して試す。`rollback` の記録は、本番の版が戻すはずだった版に直っている場合だけ消す)。
- 本番の Mac のデプロイ専用のチェックアウトで `retry` する。最後の失敗の記録を消して、すぐに1回確認する。

```bash
cd ~/diary-log-deploy
npm run private:auto-deploy -- status   # last failure の段階を確かめる
npm run private:auto-deploy -- retry
```

| 段階 | 状態 | 対処 |
|---|---|---|
| `checkout` | git の操作(`rev-parse`、早送り)に失敗した。本番は前の版のまま | デプロイ専用のチェックアウトで `git status` と `git log -1` を確かめ、直してから再実行 |
| `not-fast-forward` | 本番の版が main の先頭の祖先でない(main の履歴が書き換えられた)。更新していない | GitHub で main の履歴を確かめる。正しい場合だけ、手で `git reset --keep origin/main` などで合わせ、[6](#6-更新) の手順で更新する |
| `network` | GitHub に到達できない(`git fetch` の失敗や60秒の時間切れ、API の上限や障害)。更新していない | 接続が戻ってから、GitHub の画面で再実行する(または `retry`) |
| `ci` | CI の結果の応答の形が正しくない、または API が 404 を返した。更新していない | リポジトリが公開のままか、`ci.yml` の名前が変わっていないかを確かめてから再実行 |
| `lock` | 別の更新(`retry` など)が60分以上続き、ロックを取れなかった。更新していない | `status` の `running` を確かめる。固まっている場合は下の「更新が固まった場合」。終わってから再実行 |
| `docker` | 3分待っても Docker Desktop が使えなかった。更新していない | Docker Desktop を起動してから再実行 |
| `clean` | デプロイ専用のチェックアウトに未コミットの変更がある。更新していない | `git status` で確かめ、変更を戻してから再実行(このチェックアウトは手で編集しない) |
| `build` | イメージを作れなかった。`app` は古い版のまま。チェックアウトは前の版に戻した | Mac のログのエラーの出力を確かめる。直す変更を main にマージすると、新しいコミットで自動で試す |
| `db` | DB が起動しなかった。チェックアウトは前の版に戻した | Docker Desktop と `docker ps` を確かめてから再実行 |
| `backup` | 更新の前のバックアップを作れなかった。マイグレーションは実行されていない | [3.2](#32-失敗に気付く) の表で原因を確かめ、直してから再実行 |
| `migrate` | マイグレーションに失敗した。`app` は古い版のまま動いている | ログを確かめる。必要なら [5.2](#52-更新の失敗から戻す)。直す変更を main にマージするか、原因を直して再実行 |
| `restart` | マイグレーションは済んでいる(DB は新しい版の形)が、新しい版の `app` を起動できなかった。チェックアウトは前の版に戻した | `docker logs diary-prod-app-1` を確かめ、原因を直して再実行(適用済みのマイグレーションは飛ばされる) |
| `deploy` | `private:deploy` が段階を示さずに失敗した、または起動できなかった。チェックアウトは前の版に戻した | Mac のログの `private:deploy` の出力を確かめてから再実行 |
| `rollback` | 上のいずれかで失敗した後、チェックアウトを前の版に戻せなかった。本番の版は不確か。記録がある間、ジョブは何もせずに終わる | 通知は「自動デプロイの後に版を戻せませんでした(<元の段階>、<SHA>)」。デプロイ専用のチェックアウトで `git status` を確かめ、`status` が示す `expected` の版に `git reset --keep <expected の版>` で戻してから再実行。戻さずに `retry` すると、`production is still <SHA>; reset to <版> first` と表示されて記録は消えない |
| `config` | 状態のファイルが壊れている、`origin` の URL が `https://github.com/<owner>/<repo>(.git)` の形でない、またはジョブの入力が読めない。何もしていない | **直すまでジョブのたびに通知される。** `status` が `state file is invalid: <パス>` を示す場合は、そのファイルを直すか消す(消すと一時停止と最後の失敗の記録も消える)。URL の場合は `git remote set-url origin https://github.com/<owner>/<repo>.git` |

**ジョブが GitHub 側で取り消された場合**: Mac が長く止まっていたなどで、ジョブが GitHub 側で取り消されると、自動では
反映されない。GitHub の画面で再実行するか、Mac で `retry` する。runner が止まっている間は、ジョブは待ち(Queued)のまま
になる。

**Deploy のジョブを GitHub の画面で取り消さない**(更新の途中で止まるおそれがあるため)。

**更新が固まった場合**

`status` の `running: yes (since <時刻>, pid <PID>)` が長く(30分以上など)続く場合は、`docker build` やマイグレーションが
固まっているおそれがある。自動デプロイは `private:deploy` に時間切れを設けていない(マイグレーションの途中で止めると
データを壊すおそれがあるため)。

1. ログ(`tail -n 50 ~/Library/Logs/diary-log/auto-deploy.log`)で、どの段階で止まっているかを確かめる。
   マイグレーション(`migrate`)の途中なら、止めずに待つ方を優先する。
2. `ps -o pid,ppid,command -p <PID>` と `pgrep -P <PID> -fl` で、`status` の PID と、その子の
   `node scripts/private/deploy.ts` のプロセスを確かめる。
3. 止める場合は、子の `deploy.ts` のプロセスに `kill <子の PID>` を送る。自動デプロイは段階 `deploy` などの失敗として
   記録し、通知する。その後、上の表の対処を行う。

**Mac のログの行**

| ログの行 | 意味 |
|---|---|
| `deployed <SHA>. backup before the update: <名前>` | 更新した。`<名前>` は更新の前のバックアップ |
| `up-to-date: <SHA>` | 対象のコミットが main の先頭で、本番の版と同じ |
| `skipped (superseded): <SHA>` | 対象のコミットが main の先頭ではない(新しいコミットが入った) |
| `skipped (known failure): <SHA>` | 最後に失敗したコミットと同じ(試行1回目)、または `rollback` の記録がある |
| `waiting for CI: <SHA>`、`CI failed: <SHA>` | CI が実行中または結果がない、CI が失敗した |
| `skipped (paused): <SHA>` | 一時停止中 |
| `skipped: another run in progress` | `retry` や `resume` の確認が、別の更新と重なった |
| `warning: removed stale lock` | 異常終了や再起動で残ったロックを消した |
| `auto-deploy failed: <段階> <SHA>` | 失敗した(上の表) |

### 7.5 一時停止と再開

復元、手での更新、障害の調査の間は、自動デプロイを一時停止する。コマンドはデプロイ専用のチェックアウトで実行する。

```bash
npm run private:auto-deploy -- pause      # 一時停止する
npm run private:auto-deploy -- status     # auto-deploy: paused、running: no になるまで待つ
# 復元([5](#5-復元))や手での更新([6](#6-更新))を行う
npm run private:auto-deploy -- resume     # 再開する(その場で1回確認し、必要なら main の先頭に1回で更新する)
```

- **順番を守る**: `pause` → `status` で `running: no` になるまで待つ → 作業 → `resume`。一時停止は、すでに実行中の
  更新を止めない。ただし、その更新の結果の書き込みで一時停止が消えることはない。
- 一時停止の間に届いた Deploy のジョブは、何もせずに成功の扱いで終わり、`skipped (paused)` と記録する。
  **定期的な確認がないため、再開するまで反映されない。** `resume` が、CI に成功した main の先頭を、その場で1回確認して更新する
  (ロックが取れなければ `skipped: another run in progress`)。一時停止の間に main に複数のコミットが入っても、
  main の先頭だけを判定し、1回で更新する。
- 一時停止の間も、手での更新(`git pull --ff-only && npm run private:deploy`)は使える。自動デプロイは、再開の後に
  そのチェックアウトの `HEAD` を本番の版として扱う。
- 一時停止は状態のファイルに残るため、Mac の再起動やログアウトの後も保たれる。再開を忘れないよう、作業の後に
  `status` で `auto-deploy: enabled` を確かめる。
- 一時停止中の `retry` は、最後の失敗の記録を消すだけで、確認はしない。
