# diary-log

紙の絵日記帳のようなページに絵日記を書き、承認したフォロワーだけに公開できる Web サービスです。ID とパスワードで
ログインし、初めて使う端末では、登録したメールアドレスに届くワンタイムパスワードでも確認します。パスキーを追加すると、
対応している端末ではパスワードなしでログインできます([ADR-0008](docs/adr/0008-password-login-and-trusted-devices.md))。
仕様と設計は [specs/](specs/) の各機能のフォルダー(001〜005)を、開発の原則は [憲章](.specify/memory/constitution.md)
を参照してください。

手書き風の書体(Klee One、SIL Open Font License 1.1)は、外部のサービスから読み込まず、このサービスから配信します
([ADR-0006](docs/adr/0006-handwriting-font.md))。

## 構成

| ディレクトリ | 内容 |
|---|---|
| `apps/server` | API(Hono)。SPA の配信も行う |
| `apps/web` | 画面(React、Vite) |
| `packages/shared` | ブラウザとサーバーで共有する検証スキーマと型 |
| `e2e` | Playwright の E2E テスト |
| `docs/adr` | 設計判断の記録 |

## 開発環境の起動

必要なもの: Node.js 26、Docker、mkcert

### 初回

```bash
npm ci
mkcert -install          # ローカルの認証局を信頼させる
sh scripts/dev-certs.sh  # 開発用の HTTPS 証明書を .certs/ に作成する
cp .env.example .env     # REPLACE_ME をファイル内の説明に従って置き換える
docker compose up -d     # PostgreSQL と開発用メールサーバー(Mailpit)
npm run db:migrate
npm run dev
```

### 2回目以降

```bash
docker compose up -d     # DB と Mailpit を起動する(起動済みなら何もしない)
npm run db:migrate       # pull して新しいマイグレーションがあったときだけ必要
npm run dev              # API サーバーと Vite を起動する。Ctrl+C で両方とも止まる
```

- 音声入力(任意): whisper.cpp とモデルを入れて `.env` の `WHISPER_CLI_PATH`・`WHISPER_MODEL_PATH` を設定したときだけ使える。
  入れ方は [specs/051-diary-voice-input/quickstart.md](specs/051-diary-voice-input/quickstart.md) の §1。設定しないと、ボタンは押せない状態になる
- アプリ: <https://localhost:5173>
- 開発用メール(ワンタイムパスワードの確認): <http://localhost:8025>
- 止めるとき: `npm run dev` を Ctrl+C で止め、`docker compose stop` で DB と Mailpit を止める
  (`docker compose down -v` は開発用の DB のデータも消す)

開発環境は、本番環境とポート、DB のボリューム、設定を共有しない。同じ Mac で両方を同時に動かせる。

### 同じネットワークの別の端末から試す

IP アドレスではパスキーを使えないため、Mac のホスト名(`<LocalHostName>.local`)で開く。

```bash
sh scripts/dev-certs.sh "$(scutil --get LocalHostName | tr A-Z a-z).local"  # ホスト名を含む証明書を作り直す
```

`.env` の `APP_ORIGIN` を `https://<ホスト名>.local:5173`、`RP_ID` を `<ホスト名>.local` に変える(小文字で書く)。
`APP_ORIGIN` が localhost 以外のときだけ、開発サーバーは同じネットワークの端末からの接続を受け付ける。

- 端末には mkcert の認証局(`mkcert -CAROOT` のフォルダーの `rootCA.pem`)を入れて信頼させる。
- `RP_ID` ごとにパスキーは別になる。localhost で作ったパスキーではログインできない。
- E2E は `https://localhost:5173` で動くため、実行する前に `.env` を localhost に戻す。
- 試し終えたら `.env` を localhost に戻し、同じネットワークからの接続を受け付けない状態にする。

## テストと品質ゲート

```bash
npm run verify      # 型検査、lint、テスト、脆弱性検査、秘密情報の検査
npm run test:e2e    # E2E(開発サーバーと、性能の測定用に本番用にビルドした画面 https://localhost:4173 を自動で起動する)
npm run verify:encryption  # DB に平文の本文やメールアドレスがないことを確認する
```

`npm ci` で `.githooks/pre-push` が有効になり、push の前に `npm run verify` が実行されます。失敗した状態では
push できません(憲章の品質ゲート)。

### E2E の実行(045)

E2E は、複数のテストを同時に実行します(`npm run test:e2e` の 1 つのコマンドのままです)。

- 同時に動く数(worker)は、Playwright の既定(論理コア数の半分)です。`npm run test:e2e -- --workers=N` で変えられます。`--workers=1` にすると、1 本ずつ実行します。
- 性能の測定(`e2e/performance.spec.ts`)は、他のテストを止めて、1 本だけで測ります(測る値が他のテストの負荷で変わらないようにするためです)。
- 登録・ログイン・復旧の認証のテスト(`e2e/auth.spec.ts` など)は、IP ごとの回数制限を使うため、1 本ずつ実行します。
- この排他は `e2e/helpers/test.ts` が行います。テストの `test`・`expect` は、`@playwright/test` ではなく、このファイルから import してください(lint が確かめます)。
- CI では、E2E を 6 台の実行環境に分けて実行し、`verify` のチェックが全体の結果をまとめます。
- 手元(環境変数 `CI` がないとき)では、trace を記録しません(`playwright.config.ts` の `use.trace` が `off`)。trace の記録が、手元の Mac の WindowServer を止めることがあったためです(`specs/045-e2e-test-speedup/research.md` §10)。CI では、失敗したテストの trace を残します。
- 手元で失敗の trace を調べたいときは、対象のテストとプロジェクトを絞って `--trace=retain-on-failure` を付けます(例: `npm run test:e2e -- e2e/xxx.spec.ts --project=chromium --trace=retain-on-failure`)。全体を trace 付きで実行すると、Mac の WindowServer が止まるおそれがあります。

パスキーの E2E は Chromium の仮想認証器で実行します。Firefox と Safari のパスキーは手動で確認します。

## 本番環境の起動

現在の公開形態は、運営者の Mac で動かし、Tailscale で2人の端末だけに公開する自宅のホスティングである。
詳しい手順は [docs/operations/private-hosting.md](docs/operations/private-hosting.md)、判断の理由は
[ADR-0009](docs/adr/0009-private-hosting-with-tailscale.md) を参照。

本番の設定は `~/.config/diary-log/production.env`(権限 600)に置く。リポジトリには置かない。

### 初回

手順書の [1. 初回のセットアップ](docs/operations/private-hosting.md#1-初回のセットアップ) を順に行う
(Tailscale と Tailnet Lock、送信用のドメイン、R2、鍵と本番の設定、Time Machine からの除外)。その後、main を
checkout した状態で次を実行する。

```bash
npm run private:deploy                                        # イメージの作成、バックアップ、マイグレーション、起動
tailscale serve --bg --https=443 http://127.0.0.1:3080        # tailnet の中だけに HTTPS で公開する
tailscale serve status                                        # https://<マシン名>.<tailnet 名>.ts.net が 127.0.0.1:3080 を指すこと
tailscale funnel status                                       # インターネットに公開していないこと
```

バックアップのジョブ(launchd)の登録は、手順書の [3.1](docs/operations/private-hosting.md#31-launchd-のジョブの登録) を参照。
自動デプロイ(runner とガード、デプロイ専用のチェックアウト、main のブランチの保護、マージの運用のルール)は、手順書の
[7. 自動デプロイ](docs/operations/private-hosting.md#7-自動デプロイ) を参照。

### 2回目以降

普段は操作は要らない。Mac にログインすると Docker Desktop と Tailscale が起動し、`db` と `app` も自動で起動する
(`restart: unless-stopped`)。`tailscale serve --bg` の設定も残る。

| したいこと | コマンド |
|---|---|
| 手で止めた本番を起動し直す | `npm run private:up` |
| 新しい版に更新する | 通常は自動(GitHub の画面で main にマージし、CI に成功すると、本番の Mac の runner で自動で更新される)。手で行う場合は手順書の [6. 更新](docs/operations/private-hosting.md#6-更新) |
| 自動デプロイの状態を見る | `npm run private:auto-deploy -- status` |
| 動いているかを確かめる | `docker ps --filter name=diary-prod`、`tailscale serve status` |

- `npm run private:deploy` は未コミットの変更があると止まる。失敗の段階ごとの対処は手順書の
  [6. 更新](docs/operations/private-hosting.md#6-更新) を参照。
- 本番の Compose(`deploy/private/compose.yaml`)は、`-p diary-prod` と本番の設定を必ず付けるため、
  `docker compose` で直接ではなく `npm run private:*` から使う。
- 端末の追加と取り消しは、手順書の [4. 端末の追加と取り消し](docs/operations/private-hosting.md#4-端末の追加と取り消し) を参照。

## 参考: インターネットに一般公開する場合

この節は、将来インターネットに一般公開する場合の参考として残している。現在の本番では使わない。

### 起動

```bash
docker build -t diary-log .
docker run --env-file production.env -p 3000:3000 diary-log
```

マイグレーションはデプロイのたびに、アプリの起動前に実行します。

```bash
docker run --env-file production.env diary-log node apps/server/src/platform/db/migrate.ts
```

TLS はリバースプロキシで終端します。プロキシの背後で動かす場合は `TRUST_PROXY=true` を設定し、
`X-Forwarded-For` から利用者の IP を取得します。

### 環境変数

| 名前 | 内容 |
|---|---|
| `DATABASE_URL` | PostgreSQL の接続文字列 |
| `APP_ORIGIN` | 公開する URL の origin(https) |
| `RP_ID` | パスキーの RP ID(通常はドメイン名) |
| `RP_NAME` | パスキーに表示するサービス名 |
| `DATA_ENCRYPTION_KEYS` | 暗号鍵。`<バージョン>:<base64 の32バイト>` をカンマ区切り |
| `ACTIVE_KEY_VERSION` | 新しく暗号化するときに使う鍵のバージョン |
| `HMAC_SECRET` | ワンタイムパスワードなどの HMAC の鍵(base64、32バイト以上) |
| `SMTP_URL`、`MAIL_FROM` | メールの送信設定 |
| `PORT` | 待ち受けるポート |
| `TRUST_PROXY` | `true` の場合のみ `X-Forwarded-For` を信頼する |

### 暗号鍵のバックアップ(必須)

**暗号鍵を失うと、すべての絵日記とメールアドレスが復号できなくなります。** DB のバックアップとは別の場所に、
アクセスを制限して保管してください(ADR-0002、ADR-0005)。

- 鍵は DB と同じ場所に保管しない
- 鍵を参照できる人を最小限にし、参照を記録する
- 鍵を交換するときは、新しい鍵を `DATA_ENCRYPTION_KEYS` に追加して `ACTIVE_KEY_VERSION` を切り替える。
  古い鍵は、その鍵で暗号化されたデータがなくなるまで削除しない

### バックアップ

DB のバックアップは最長30日で削除されるよう設定します(research.md §14)。利用者には、削除したデータが
バックアップに最長30日残ることを説明しています(`/privacy`)。

一般公開の前に、`specs/001-picture-diary-service/tasks.md` の Phase 9(Deployment Readiness)をすべて完了してください。
