# Research: 2人の端末だけに公開する自宅ホスティング

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-11-29

外部のサービスの仕様は 2026-11-29 時点の公式の文書と検索の結果に基づく。確認しきれなかった点は「要確認」とし、[quickstart.md](./quickstart.md) の検証の項目で実際の動作を確かめる。

## §1 非公開のネットワークと HTTPS: Tailscale Serve

- **Decision**: ホストの Mac に Tailscale の macOS 版を入れ、`tailscale serve --bg --https=443 http://127.0.0.1:3080` で、アプリを `https://<マシン名>.<ネットワーク名>.ts.net` に公開する。MagicDNS と HTTPS の証明書を管理画面で有効にする。Funnel(インターネットへの公開)は使わず、ポリシーからも Funnel の権限を外す(§3)。
- **Rationale**:
  - TLS は Mac の上の Tailscale で終わり、証明書は Tailscale が Let's Encrypt から自動で取得して更新する。主要なブラウザが標準で信頼するため、利用者は証明書をインストールしなくてよい(FR-003)。
  - 通信は端末の間の WireGuard で暗号化され、中継(DERP)を通る場合も Tailscale の事業者は内容を読めない(憲章 III)。
  - ルーターのポートの開放が不要で、外出先の回線やテザリングからも同じアドレスで使える(FR-001、User Story 1)。
  - ホスト名が固定のため、パスキーの RP ID(`<マシン名>.<ネットワーク名>.ts.net`)として使える。
- **Alternatives considered**:
  - mkcert の証明書と `.local` の名前: 各端末に認証局のインストールが必要で、自宅の外からは使えない。
  - Cloudflare Tunnel: インターネットから到達でき、TLS が Cloudflare で終わるため、通信の内容を事業者が読める。
  - ポートの開放と Let's Encrypt: 自宅の IP アドレスを公開し、日本の回線(MAP-E など)では開放できないことが多い。
- **注意**: 証明書の発行により、ホスト名が Certificate Transparency のログで公開される。マシン名とネットワーク名(tailnet 名)は、個人を特定できない名前に変えてから証明書を発行する(FR-016)。tailnet 名は管理画面で選び直せる。

## §2 端末の許可: tailnet への招待と Tailnet Lock

- **Decision**: もう1人の利用者を運営者の tailnet にメンバーとして招待する。**Tailnet Lock** を有効にし、運営者の Mac と運営者のもう1台の端末を署名する端末にする(Tailnet Lock は署名する端末を2台以上求める。もう1人の利用者の端末は選ばない)。有効にするのは、もう1人の利用者を招待する前とする。解除のための disablement secret は、パスワードマネージャーに保管する。新しい端末は、運営者が `tailscale lock sign` で署名するまで、tailnet のどの端末とも通信できない。許可の取り消しは管理画面での端末の削除(または `tailscale lock revoke-keys`)で行う。
- **Rationale**:
  - 無料の Personal プランは、端末の承認(Device approval)を含まない(Standard 以上)。Tailnet Lock は、無料のプランでも、端末を1台ずつ運営者が許可する仕組みとして使える(FR-002)。
  - 招待されたメンバーは、自分のアカウントでログインすれば端末を追加できてしまう。Tailnet Lock により、運営者の署名のない端末は通信できない。
  - Personal プランは最大6人まで使えるため、2人で足りる。
- **Alternatives considered**:
  - ノードの共有(Share node): もう1人の利用者の tailnet の端末は、運営者が1台ずつ管理できない。
  - Device approval: 有料のプランが必要。
- **端末の鍵の有効期限**: 既定では、180日ごとに再ログインが必要になる。ホストの Mac だけは管理画面で鍵の期限を無効にし、利用者の端末は既定のまま(期限切れの後に再ログイン)にする。
- **要確認(V-2)**: 鍵の期限切れの後の再ログインで、Tailnet Lock の署名が改めて必要になるかを確かめ、端末の追加の手順書に反映する。

## §3 ネットワークのポリシー

- **Decision**: tailnet のポリシーを、[contracts/tailnet-policy.md](./contracts/tailnet-policy.md) のとおりにする。
  - すべてのメンバーは、ホストの Mac の 443 番ポートだけに接続できる。
  - 各メンバーは、自分の端末どうしには接続できる(`autogroup:self`)。
  - 既定のポリシーにある Funnel の権限(`nodeAttrs` の `funnel`)を削除する。
- **Rationale**: もう1人の利用者の端末から、ホストの Mac のほかのポート(SSH、画面共有、開発サーバー)に到達できないようにする(憲章 I)。Funnel の権限を外すことで、誤った操作でインターネットに公開されることを防ぐ(FR-001)。

## §4 アプリの実行: Docker Desktop と本番用の Compose

- **Decision**: 既存の `Dockerfile` のイメージを、本番用の Compose ファイル `deploy/private/compose.yaml` で動かす。Compose のプロジェクト名は `diary-prod` に固定する。
  - `db`: `postgres:18`。ホストにはポートを公開せず、Compose の内部のネットワークだけで使う。データはボリューム `diary-prod_db-data` に置く。`pg_isready` の healthcheck を持つ。
  - `app`: `127.0.0.1:3080:3000` だけで待ち受ける。`depends_on` で `db` の healthy を待つ。
  - `migrate`: `tools` のプロファイルに置き、更新のときだけ実行する。
  - `db` と `app` は `restart: unless-stopped` にする。Docker Desktop は「ログイン時に起動」に設定する。
- **Rationale**:
  - 本番のイメージは既存のもので、開発用の Vite の開発サーバーは使わない(FR-004)。
  - Docker Desktop はログインの後に起動し、`unless-stopped` のコンテナを自動で起動する。異常終了の後も再び起動する(FR-005、User Story 2)。
  - スリープからの復帰の後は、Docker Desktop の VM とコンテナがそのまま再開し、Tailscale も再接続する(SC-004 の1分以内)。
  - プロジェクト名、ポート(3080、DB は公開しない)、ボリュームが開発用(3000、5173、5432、`diary-log_db-data`)と重ならないため、開発環境と同時に動かしても混ざらない(FR-017)。
  - `db` の healthy を待つことで、起動の直後の削除の処理(`cleanup.ts`)が DB に接続できずに `cleanup-failed` を出すことを防ぐ。
- **Alternatives considered**:
  - Homebrew の PostgreSQL と launchd で Node を直接動かす: 開発用の DB と同じ Mac で分けにくく、Node と PostgreSQL の版を手で合わせる必要がある。
  - OrbStack などの別の実行環境: Docker Desktop は既に開発で使っており、追加が要らない。

## §5 秘密の値と本番の設定

- **Decision**: 本番の設定は `~/.config/diary-log/production.env`(権限 600)に置き、リポジトリの外で管理する。`app` には `env_file` で渡し、`DATABASE_URL` だけは Compose で `postgres://diary:${DB_PASSWORD}@db:5432/diary` として組み立てる。`db` には `POSTGRES_PASSWORD: ${DB_PASSWORD}` だけを渡す。
- **Rationale**:
  - リポジトリは `~/Desktop` にあり、iCloud の「デスクトップと書類」の同期の対象になりうる。本番の鍵をここに置かない(憲章 I)。
  - DB のパスワードの定義を1か所にする(憲章 VII)。
  - DB のパスワードは URL に含めるため、16進数の文字列で生成する(エスケープが不要)。
- 値の一覧は [data-model.md](./data-model.md) の「本番の設定」を参照。

## §6 利用者の IP アドレス

- **Decision**: `TRUST_PROXY=true` にする。`app` は `127.0.0.1` だけで待ち受けるため、`X-Forwarded-For` を付けられるのは同じ Mac の上の Tailscale Serve(と運営者のプロセス)だけである(FR-014)。
- **要確認(V-3)**: Tailscale Serve が `X-Forwarded-For` に接続元の tailnet の IP アドレス(100.x.y.z)を入れるかは、公式の文書で確認できなかった。検証で、ログインの試行の制限が端末ごとに分かれることを確かめる。入らない場合は `TRUST_PROXY=false` にし、すべての要求を同じ接続元として扱う(2人が試行の制限の枠を共有する)。その場合は、この判断を ADR-0009 に追記する。
- **Alternatives considered**: `Tailscale-User-Login` ヘッダーで利用者を識別する: アプリのコードの変更が必要で、試行の制限の仕組み(001 FR-008)を変えることになる。

## §7 メールの送信: Resend の無料プラン

- **Decision**: Resend の SMTP(`smtps://resend:<API キー>@smtp.resend.com:465`)を `SMTP_URL` に設定する。API キーは「送信のみ」の権限で、送信用のドメインに限る。`MAIL_FROM` は `diary-log <no-reply@<送信用のドメイン>>`。
- **Rationale**: 既存の nodemailer で、コードを変えずに使える。無料のプランの送信量(1日100通、1か月3,000通)は2人分で十分である。
- **送信用のドメイン**: Cloudflare Registrar で取得する。WHOIS の情報は既定で非公開になり、原価で更新でき、自動の更新を設定できる(FR-016、Edge Cases)。DNS には、Resend が示す SPF、DKIM のレコードと、DMARC(`p=quarantine` から始める)を登録する。
- **Alternatives considered**: 国内の登録サービス: WHOIS の公開の代行が初期設定で無効のことがあり、設定を忘れると個人の情報が公開される。
- **注意**: Resend は送信したメールの記録を一定の期間保持する。メールにはワンタイムパスワードと定型の通知だけを含め、日記の内容を含めない(既存の `mail.ts` のとおり)。`/privacy` に Resend を記載する。

## §8 バックアップの保管先: Cloudflare R2

- **Decision**: 暗号化したバックアップを、Cloudflare R2 のバケット(例: `diary-log-backups`)に置く。バケットにライフサイクルのルールを設定し、作成から **28日** でオブジェクトを自動で削除する。バージョニングとバケットのロックは使わない。
- **Rationale**:
  - iCloud Drive と Google Drive は、削除したファイルを30日間ごみ箱(「最近削除した項目」)に残す。28日目に削除しても最長58日残り、`/privacy` の「最長30日」を守れない。iCloud Drive は、ごみ箱からの完全な削除を iCloud.com の手作業でしか行えない。
  - R2 のライフサイクルは**サーバー側で**削除するため、Mac がスリープや電源断で長く止まっていても、30日を超えて残らない(SC-005)。Mac の側で古いバックアップを消す処理が不要になる(憲章 VI)。
  - 28日にするのは、ライフサイクルによる削除が期限の時刻ちょうどではなく、遅れて行われる場合に備えるためである。
  - 送信用のドメインと同じ Cloudflare のアカウントで管理できる。容量は1年分でも1GB 未満で、無料の範囲(10GB)に収まる。
- **アクセスの権限**: API トークンは「Object Read & Write」で、このバケットだけに限る。
- **Alternatives considered**:
  - Google Drive と rclone の完全な削除(`--drive-use-trash=false`): 削除は Mac の側で行うため、Mac が止まっている間は30日を超えて残る。2026年に rclone の共有の client ID が使えなくなるため、Google Cloud で OAuth のクライアントを作る必要もある。
  - 外付けのディスク: 利用者の回答(クラウドのストレージ)と異なり、火災や盗難のときに Mac と一緒に失われる。
- **要確認(V-5)**: ライフサイクルによる削除が、期限からどの程度で実行されるかを確かめる。2日を超えて遅れる場合は日数を短くする。

## §9 バックアップの暗号化: age

- **Decision**: `pg_dump -Fc` の出力を、**age** の公開鍵(recipient)で暗号化する。Mac に置くのは公開鍵だけで、秘密鍵(identity)はパスワードマネージャーにだけ保管する。パイプラインは `pg_dump | age -r <公開鍵> | rclone rcat` とし、暗号化の前のダンプをディスクに書かない。
- **Rationale**:
  - 公開鍵だけで暗号化できるため、Mac が乗っ取られても、R2 の過去のバックアップは読めない(FR-007a、SC-005a)。
  - ダンプの全体(ID、日付、フォローの関係、パスワードのハッシュ、パスキーの公開鍵を含む)を暗号化する。日記の内容とメールアドレスは、アプリの暗号化と合わせて二重に暗号化される。
  - age は認証付きの暗号化(ChaCha20-Poly1305)を使い、改ざんを検出できる。
- **Alternatives considered**:
  - macOS の `openssl enc`(LibreSSL): 認証付きの暗号化のモードを使えない。
  - GnuPG: 鍵の管理が重く、2人の運用には過剰である。
- **アップロード**: rclone(Homebrew)の S3 互換の機能(provider `Cloudflare`)を使う。R2 の公式の文書に設定例がある。

## §10 バックアップの実行と失敗の通知

- **Decision**: launchd の LaunchAgent(`~/Library/LaunchAgents/` に置く。雛形は `deploy/private/com.diary-log.backup.plist`)で、`npm run private:backup` を **1時間ごと**とログインの時に実行する。処理は、その日(Asia/Tokyo の日付)のバックアップが R2 に既にあれば何もしない。
- **Rationale**:
  - スリープ中に予定の時刻を過ぎても、電源を切っていても、Mac が動いている時間がある日には必ず1回作られる(User Story 3、SC-005)。その日に作られていなければ、次の実行で作る。
  - 処理の失敗(Docker が動いていない、ダンプ、暗号化、アップロードの失敗)は、終了コードを0以外にし、`~/Library/Logs/diary-log/backup.log` に記録して、macOS の通知を出す(FR-008、憲章 VIII)。パイプラインの途中のどのプロセスが失敗しても失敗として扱う。
  - 処理の中身(その日のバックアップの有無の判定、オブジェクトの名前、失敗の判定)は TypeScript で書き、Vitest でテストする(憲章 V)。
- **オブジェクトの名前**: `diary-<YYYY-MM-DD>T<HHmmss>+0900.dump.age`。更新の前のバックアップ(§12)も同じ形式で作る。

## §11 暗号鍵の保管

- **Decision**: 次の値の写しを、**パスワードマネージャー**(Mac とも R2 とも別の場所)に保管する(FR-009)。
  - `DATA_ENCRYPTION_KEYS` と `ACTIVE_KEY_VERSION`(なくすと、すべての絵日記とメールアドレスを復号できない)
  - age の秘密鍵(なくすと、バックアップを復号できない)
  - `HMAC_SECRET`(なくしても、送信中のワンタイムパスワードと試行の制限の記録が無効になるだけだが、復元の手順を単純にするため保管する)
- 作り直せる値(DB のパスワード、Resend の API キー、R2 のトークン)は保管しない。復元のときに作り直す。
- **Time Machine**: Docker Desktop のディスクイメージ(DB を含む)が Time Machine に保存されると、30日を超えて残る。`tmutil isexcluded` で除外を確かめ、除外されていなければ `tmutil addexclusion` で除外する。`~/.config/diary-log/` も Time Machine に保存しない(鍵がパスワードマネージャー以外に残らないようにする)。

## §12 更新の手順

- **Decision**: `npm run private:deploy` で、次の順に実行し、どこかで失敗したら止める(FR-011)。
  1. 作業ツリーに未コミットの変更がないことを確かめる。
  2. `diary-log:prod` のイメージを作る。
  3. 更新の前のバックアップを作る(その日のバックアップの有無にかかわらず作る)。
  4. 新しいイメージでマイグレーションを実行する(`migrate` サービス)。
  5. `app` を新しいイメージで起動し直す。
- マイグレーションに失敗した場合は、`app` を古いイメージのまま動かし続ける。戻す場合は、手順 3 のバックアップから復元する(手順書は [quickstart.md](./quickstart.md) の V-7)。

## §13 運営者によるアクセスの記録

- **Decision**: ADR-0005 の「ホスティング先の監査ログで記録する」を、ADR-0009 で置き換える。運営者が本番の DB(`docker compose exec db psql` など)や鍵に直接触れた場合は、日時、対象、理由を `docs/operations/production-access.md` に手で記録する(FR-012)。
- **Rationale**: 自宅の Mac には、触れたことを自動で記録する監査ログがない。運営者は利用者の1人であり、もう1人の利用者が記録を読めるよう、リポジトリに置く。
- `docs/operations/production-access.md` には、記録の書式だけを置き、記録に日記の内容やメールアドレスを書かない。

## §14 `/privacy` の更新

- **Decision**: `/privacy`(`apps/web/src/features/legal/PrivacyPage.tsx`)を次のように直す。
  - **既存の誤りの修正**: 「パスワードは使わず、保存もしません」は 004 の後は誤りである。「パスワードは復元できない形でのみ保存します」に直す。
  - **提供の場所**: 運営者の手元のマシンで動かし、招待された端末からだけ接続できること。
  - **外部の事業者**: Tailscale(通信の中継。内容は暗号化されていて読めない)、Resend(メールアドレスとメールの本文)、Cloudflare(暗号化したバックアップの保管。30日以内に削除)。
- `apps/web/tests/privacy.test.tsx` の期待を先に書き換えてから直す(憲章 V)。

## §15 脅威と対策(憲章 I)

| 脅威 | 対策 |
|---|---|
| インターネット上の第三者がアプリに到達する | ポートの開放をしない。`app` は `127.0.0.1` だけで待ち受ける。ポリシーから Funnel の権限を外す(§1、§3) |
| tailnet に勝手に端末を追加される | Tailnet Lock で、運営者の署名のない端末を通信させない(§2) |
| もう1人の利用者の端末から Mac のほかのサービスに到達する | ポリシーで、ホストの Mac の 443 番ポートだけを許可する(§3) |
| Mac の盗難や紛失 | FileVault、ログインのパスワード。端末を tailnet から削除し、R2 のバックアップから別のマシンに復元する |
| R2 のバックアップの漏えい | age で全体を暗号化し、秘密鍵は Mac にも R2 にも置かない(§9) |
| Mac の乗っ取り | 過去のバックアップは読めない(公開鍵だけ)。R2 のトークンはバケットに限る。DB と鍵は読まれうるため、FileVault とログインの保護に頼る |
| 本番の鍵が iCloud の同期や Time Machine に残る | 鍵はリポジトリの外の `~/.config/diary-log/` に置き、Time Machine から除外する(§5、§11) |
| ホスト名から個人が特定される | マシン名、tailnet 名、送信用のドメインに個人の情報を含めない。WHOIS を非公開にする(§1、§7) |
| 試行の制限の回避(接続元の偽装) | `app` は Serve からの接続だけを受け、`X-Forwarded-For` は Serve の付けた値だけになる(§6) |
| バックアップの失敗に気付かない | 終了コード、ログ、macOS の通知(§10) |
