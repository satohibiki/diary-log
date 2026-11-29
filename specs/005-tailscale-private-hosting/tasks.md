---

description: "Task list for 005-tailscale-private-hosting"
---

# Tasks: 2人の端末だけに公開する自宅ホスティング

**Input**: Design documents from `/specs/005-tailscale-private-hosting/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/operator-commands.md, contracts/tailnet-policy.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により、動作を持つコード(`scripts/private/*.ts`、`verify-restore.ts`、`/privacy`)はテストを先に書き、失敗を確かめてから実装する。Compose、launchd、ポリシーの設定と手順書は TDD の対象外とし、quickstart.md の検証(V-1〜V-9)で確かめる。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## 共通の前提(すべてのタスク)

- 運用のスクリプトは `scripts/private/` に TypeScript で書き、`node scripts/private/<name>.ts` で直接実行する(既存の `scripts/dev.ts` と同じ。Node 26 の型の除去で動く)。外部のコマンド(`docker`、`age`、`rclone`、`git`、`osascript`)の呼び出しは、関数の引数(`deps`)として受け取り、テストでは偽物に差し替える。実際の呼び出しは各ファイルの末尾の `if (import.meta.main)` の中だけで組み立てる。
- 単体テストは `scripts/tests/*.test.ts`(Vitest のプロジェクト `scripts`、T003)。サーバーの統合テストは既存のとおり実 DB を使い、`apps/server/tests/helpers/db.ts` の `testDb`、`resetDb`、`helpers/app.ts` の `buildTestContext`、`helpers/flows.ts` の `registerUser`、`helpers/diaries.ts` の `createDiary` を使う。
- 出力、ログ、エラーの文言に、鍵、`SMTP_URL`、ダンプの中身、メールアドレス、日記の内容を含めない(憲章 III)。
- 本番の Compose のプロジェクト名は `diary-prod`、復元の確認用は `diary-restore`。本番の設定のファイルは `~/.config/diary-log/production.env`(環境変数 `DIARY_ENV_FILE` で上書きできる)。
- 「(運営者)」と付いたタスクは、Tailscale、Cloudflare、Resend の管理画面や実機での操作を含むため、運営者が手で行う。LLM は手順書の作成と結果の記録の欄を用意する。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 判断の記録と、テストの準備

- [X] T001 ADR を `docs/adr/0009-private-hosting-with-tailscale.md` に、`docs/adr/0008-password-login-and-trusted-devices.md` と同じ形式(Status、Date、背景、決定、検討した代替案、影響)で書く。内容は research.md §1〜§13。
  - 背景: 利用者は2人。001 の Phase 9 の一般公開は、攻撃を受ける範囲、手間、費用が見合わない(spec.md の概要)。
  - 決定: 普段使いの Mac と Docker Desktop の Compose(`diary-prod`)、Tailscale Serve(Funnel は使わない)、Tailnet Lock による端末の署名、ポリシー(443 番ポートだけ)、Resend の無料プランと Cloudflare Registrar の送信用のドメイン、Cloudflare R2 とライフサイクル28日、age の公開鍵による暗号化、rclone、launchd の1時間ごとの実行、鍵のパスワードマネージャーへの保管、Time Machine からの除外、運営者のアクセスの手での記録(ADR-0005 の監査ログの決定を置き換え)、`TRUST_PROXY` の判断(research.md §6)、001 の Phase 9(T134〜T138)はこの公開形態では実施しないこと。
  - 運用のツール(age、rclone)を加える理由: 標準の `openssl enc`(LibreSSL)は認証付きの暗号化を使えない。R2 への署名付きのアップロードを標準のコマンドで行う方法は、公式の文書で確認できなかった。どちらもアプリの実行時の依存ではない。
  - 代替案: Google Cloud(Cloud Run と Cloud SQL)、Cloudflare Tunnel、ポートの開放、mkcert と `.local`、iCloud Drive と Google Drive(ごみ箱に30日残る)、外付けのディスク、Device approval(有料)、ノードの共有、OpenSSL、GnuPG。
  - 影響: Mac がスリープや停止している間は使えない。ホスト名を変えるとパスキーが使えなくなる。
- [X] T002 [P] `docs/adr/0005-operator-access.md` の Status を `提案中(記録の方法は ADR-0009 で一部置き換え)` に変える。本文は書き換えない(憲章の ADR の規則)。
- [X] T003 [P] `vitest.config.ts` の `projects` に `{ test: { name: 'scripts', include: ['scripts/tests/**/*.test.ts'], environment: 'node' } }` を加える。`tsconfig.json` の対象に `scripts/private` と `scripts/tests` が含まれることを確かめ、含まれなければ加える(`npm run typecheck` で検査されるようにする)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 本番の構成を起動できるようにする。すべてのユーザーストーリーがこれに依存する

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T004 [P] `scripts/tests/env.test.ts` を書く(失敗を確かめる)。`scripts/private/env.ts` の次の動作を検証する。
  - `envFilePath(env, home)`: `env.DIARY_ENV_FILE` があればそれを、なければ `<home>/.config/diary-log/production.env` を返す。
  - `checkEnvFile(path, statFn)`: ファイルがなければ `本番の設定のファイルがありません: <path>` で、権限が `0o600` 以外なら `本番の設定のファイルの権限を 600 にしてください: <path>` で、`EnvFileError` を投げる(値の中身は読まず、メッセージにも出さない)。
  - `composeArgs(project, envFile)`: `['compose', '-p', project, '--env-file', envFile, '-f', 'deploy/private/compose.yaml']` を返す。`project` は `'diary-prod' | 'diary-restore'` だけを受け付ける(型で制限する)。
- [X] T005 `scripts/private/env.ts` を実装し、T004 を通す。
- [X] T006 `deploy/private/compose.yaml` を書く(research.md §4、§5)。
  - `db`: `image: postgres:18`、`environment: { POSTGRES_USER: diary, POSTGRES_DB: diary, POSTGRES_PASSWORD: ${DB_PASSWORD:?} }`、`volumes: [db-data:/var/lib/postgresql]`、**`ports` を書かない**、`healthcheck: { test: ['CMD', 'pg_isready', '-U', 'diary', '-d', 'diary'], interval: 5s, retries: 12 }`、`restart: unless-stopped`。
  - `app`: `image: diary-log:prod`、`build: { context: ../.., dockerfile: Dockerfile }`、`env_file: ${DIARY_ENV_FILE:?}`、`environment: { DATABASE_URL: postgres://diary:${DB_PASSWORD:?}@db:5432/diary }`、`ports: ['127.0.0.1:3080:3000']`、`depends_on: { db: { condition: service_healthy } }`、`restart: unless-stopped`。
  - `migrate`: `app` と同じ `image`、`env_file`、`environment`、`depends_on`。`command: ['node', 'apps/server/src/platform/db/migrate.ts']`、`profiles: [tools]`、`restart: 'no'`。
  - `volumes: { db-data: {} }`(プロジェクト名により `diary-prod_db-data` と `diary-restore_db-data` に分かれる)。
  - 冒頭のコメントに、開発用の `compose.yaml`(5432、3000)と重ならないことと、DB をホストに公開しない理由を書く。
- [X] T007 [P] `scripts/tests/up.test.ts` を書く(失敗を確かめる)。`scripts/private/up.ts` の `up(deps)` が、`checkEnvFile` の失敗のときは `docker` を呼ばずに終了コード 1 を返し、成功のときは `docker <composeArgs('diary-prod')> up -d db app` を1回だけ呼んで、その終了コードを返すことを検証する。環境変数 `DIARY_ENV_FILE` を `docker` の子プロセスに渡すことも検証する(Compose の `env_file` の補間に使うため)。
- [X] T008 `scripts/private/up.ts` を実装し、T007 を通す。`package.json` の `scripts` に `"private:up": "node scripts/private/up.ts"` を加える。

**Checkpoint**: `docker compose -p diary-prod ... config` が設定の誤りなく展開でき、テスト用の設定のファイルで `npm run private:up` を実行すると `http://127.0.0.1:3080` が応答する

---

## Phase 3: User Story 1 - 許可された端末からだけ絵日記を使う (Priority: P1) 🎯 MVP

**Goal**: 2人の端末から、自宅の中でも外でも、証明書の警告なしに使える。ほかの誰も到達できない

**Independent Test**: quickstart.md の V-1(到達できる範囲)、V-3(HTTPS とログイン)、V-4(メール)

### Tests for User Story 1 ⚠️

- [X] T009 [P] [US1] `apps/web/tests/privacy.test.tsx` の期待を先に変える(失敗を確かめる)。変更の理由(004 でパスワードを導入し、005 で外部の事業者が決まった)をテストのコメントに1行で残す。
  - 本文に `パスワードは使わず` が**含まれない**こと、`パスワード` と `復元できない形` が含まれること。
  - `Tailscale`、`Resend`、`Cloudflare` の3つの名前が含まれること。
  - 「招待された端末からだけ」接続できることの説明(`/招待された端末/`)が含まれること。
  - 既存の期待(運営者、30日、メールアドレスの用途、書体)は残す。

### Implementation for User Story 1

- [X] T010 [US1] `apps/web/src/features/legal/PrivacyPage.tsx` を直し、T009 を通す(research.md §14)。
  - 「保存するもの」の「パスワードは使わず、保存もしません。」を「パスワードは、元に戻せない形(復元できない形)でのみ保存します。」に変え、一覧にパスワードとパスキーの公開鍵を並べる。
  - 新しい節「提供の場所と外部の事業者」を「暗号化と運営者によるアクセス」の後に加える: 運営者の手元のマシンで動かし、招待された端末からだけ接続できること。Tailscale(端末とマシンの間の通信を中継する。通信は暗号化されており、内容を読めない)、Resend(メールアドレスと、ワンタイムパスワードと通知のメールの本文)、Cloudflare(暗号化したバックアップの保管。作成から30日以内に削除)。
  - 「メールアドレスの使い道」の「メール配信事業者」を「メール配信事業者(Resend)」にする。
- [X] T011 [P] [US1] `deploy/private/tailnet-policy.hujson` を、contracts/tailnet-policy.md の「ポリシー」のとおりに書く。`<ホストの tailnet の IP>` は置き換えずに残し、冒頭のコメントに置き換えの方法(`tailscale ip -4`)と、Funnel の `nodeAttrs` を書かない理由を書く。
- [X] T012 [US1] 運用の手順書 `docs/operations/private-hosting.md` を作り、「初回のセットアップ」の節を書く(quickstart.md の「セットアップ」の 1、2、5、7 を、画面の名前と実行するコマンドの単位で詳しくする)。
  - Tailscale: tailnet 名とマシン名の選び直し(個人を特定できない名前。証明書の発行の前に行う理由: Certificate Transparency)、MagicDNS と HTTPS の有効化、ポリシーの貼り付け、Tailnet Lock の有効化(`tailscale lock init`、Mac を署名する端末にする)、Mac の鍵の期限の無効化、もう1人の利用者の招待。
  - 送信用のドメイン: Cloudflare Registrar での取得、自動の更新、WHOIS が非公開であることの確認。Resend へのドメインの追加、SPF と DKIM のレコード、DMARC(`v=DMARC1; p=quarantine; rua=` は付けない)、「送信のみ」でドメインに限った API キー。
  - 本番の設定: data-model.md の「本番の設定」の表のとおりに `~/.config/diary-log/production.env` を作る手順。鍵の生成は `node -e "console.log(crypto.randomBytes(32).toString('base64'))"`、`DB_PASSWORD` は `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`。作った直後に `chmod 600`。`DATA_ENCRYPTION_KEYS`、`ACTIVE_KEY_VERSION`、`HMAC_SECRET` をパスワードマネージャーに保管する。
  - 起動: `docker build` は `npm run private:deploy`(Phase 7 の後)または `docker compose ... build` で行い、`npm run private:up`、`tailscale serve --bg --https=443 http://127.0.0.1:3080`、`tailscale serve status` で確かめる。
- [ ] T013 [US1] (運営者)T012 の手順でセットアップを行い、quickstart.md の V-1、V-3、V-4 を実施する。結果を `docs/operations/release-checklist.md`(T034 で作る書式。先に作る場合は V-1〜V-9 の見出しと「日付、結果、備考」の表だけを置く)に記録する。V-3 の 4 で `X-Forwarded-For` が渡らなかった場合は、`TRUST_PROXY=false` にし、ADR-0009 に追記する。

**Checkpoint**: 2人の端末から、警告なしにログインして絵日記を保存できる。tailnet の外からは到達できない

---

## Phase 4: User Story 2 - Mac が使える状態になれば、アプリも自動で使える (Priority: P1)

**Goal**: ログイン、スリープからの復帰、異常終了の後に、操作なしで使える状態に戻る

**Independent Test**: quickstart.md の V-6

### Implementation for User Story 2

- [X] T014 [US2] `docs/operations/private-hosting.md` に「自動の起動と復帰」の節を書く。Docker Desktop の「Start Docker Desktop when you sign in to your computer」の有効化、`restart: unless-stopped` の意味(手で `docker compose stop` したコンテナは自動で起動しない)、Tailscale の「ログイン時に起動」、Mac がスリープしている間はもう1人の利用者が使えないこと、電源につないでいる間のスリープの設定は任意であること(spec.md の Assumptions)。FileVault が有効なため、再起動の後は運営者のログインが必要なことも書く。
- [ ] T015 [US2] (運営者)quickstart.md の V-6 を実施し、結果を `docs/operations/release-checklist.md` に記録する。

**Checkpoint**: 再起動の後のログインから5分以内、スリープからの復帰の後1分以内に、もう1人の利用者が使える

---

## Phase 5: User Story 3 - 絵日記を失わないように備える (Priority: P1)

**Goal**: 毎日の暗号化したバックアップが R2 に置かれ、28日で消え、鍵から復元できる

**Independent Test**: quickstart.md の V-5、V-7

### Tests for User Story 3 ⚠️

- [X] T016 [P] [US3] `scripts/tests/backup-name.test.ts` を書く(失敗を確かめる)。`scripts/private/backup-name.ts` の次の動作を検証する(data-model.md の「バックアップ」)。
  - `backupName(now)`: Asia/Tokyo の日時で `diary-<YYYY-MM-DD>T<HHmmss>+0900.dump.age` を返す。例: `new Date('2026-11-29T00:30:05Z')` → `diary-2026-11-29T093005+0900.dump.age`。UTC で日付が変わる前後(`2026-11-29T14:59:59Z` → `2026-11-29`、`2026-11-29T15:00:00Z` → `2026-11-30`)。
  - `backupDate(name)`: 規則に合う名前から `YYYY-MM-DD` を返し、合わない名前(`notes.txt`、`diary-2026-13-01T000000+0900.dump.age`、拡張子の違うもの)には `undefined` を返す。
  - `tokyoDate(now)`: Asia/Tokyo の `YYYY-MM-DD`。
- [X] T017 [P] [US3] `scripts/tests/backup.test.ts` を書く(失敗を確かめる)。`scripts/private/backup.ts` の `runBackup(deps, { force, now })` を、`deps = { listObjects, pipeline, removeObject, log, notify }` の偽物で検証する(contracts/operator-commands.md の `private:backup`)。
  - その日の名前のオブジェクトがあり、`force` でないとき: `pipeline` を呼ばず、`{ status: 'exists', name }` を返す。前日の名前だけのときは作る。
  - `force` のとき: その日の分があっても `pipeline(backupName(now))` を呼び、`{ status: 'created', name }` を返す。
  - 規則に合わない名前は判定に使わず、`log` に `warning: unexpected object <名前>` を書く。
  - `listObjects` の失敗: `BackupError` の `stage` が `list`。
  - `pipeline` が `stage` が `dump`、`encrypt`、`upload` の失敗を投げたとき: `removeObject(name)` を1回試み(その失敗も `log` に書き、元の失敗を隠さない)、`log` に `backup failed: <stage>` を書き、`notify` を1回呼び、`BackupError` を投げる。
  - `log` と `notify` に渡す文字列に、`deps` の偽物に仕込んだ秘密の値(例: `SECRET-VALUE`)が含まれない。
  - `pipelineStage(results)`: `[{ name: 'pg_dump', code }, { name: 'age', code }, { name: 'rclone', code }]` から、最初に0以外で終わったものの段階(`dump`、`encrypt`、`upload`)を返し、すべて0なら `undefined` を返す。途中のプロセスだけが失敗し、最後の `rclone` が0で終わった場合も失敗として扱う。
- [X] T018 [P] [US3] `apps/server/tests/integration/verify-restore.test.ts` を書く(失敗を確かめる)。`apps/server/src/platform/db/verify-restore.ts` の `verifyRestore(db, cipher)` を、実 DB で検証する。
  - `registerUser` で2人、`createDiary` で絵日記を3件作り、プロフィール画像を1人に設定した状態で、`{ diaries: 3, users: 2, failed: 0 }` を返す。
  - 1件の絵日記の `image_enc` の1バイトを書き換えると `failed: 1` を返す。例外で止まらず、残りを数え続ける。
  - `formatResult(result)` が `restored: 3 diaries, 2 users, decrypted: all` を、失敗があれば `restored: 3 diaries, 2 users, decrypted: failed 1` を返し、どちらにも本文、メールアドレス、ID が含まれない。
- [X] T019 [P] [US3] `scripts/tests/restore.test.ts` を書く(失敗を確かめる)。`scripts/private/restore.ts` の `restore(deps, { name, identityPath })` と `clean(deps)` を偽物で検証する(contracts/operator-commands.md の `private:restore`)。
  - 順序: `composeArgs('diary-restore')` で `up -d db` → db の healthy を待つ → `rclone cat <BACKUP_REMOTE>/<name> | age -d -i <identity> | docker ... exec -T db pg_restore -U diary -d diary --no-owner --exit-on-error` → `docker ... run --rm --no-deps app node apps/server/src/platform/db/verify-restore.ts`。
  - 標準入力から受け取った age の秘密鍵は、`mkdtemp` の一時のディレクトリの、権限 `600` のファイルに書き、成功でも失敗でも `finally` で削除する。
  - どの段階でも失敗したら、以降を実行せず、終了コード 1 と段階の名前を返す。
  - `diary-prod` のプロジェクトに対して `docker` を呼ばない(呼び出しの引数に `diary-prod` が現れない)。
  - `clean(deps)`: `docker <composeArgs('diary-restore')> down -v` を呼ぶ。

### Implementation for User Story 3

- [X] T020 [US3] `scripts/private/backup-name.ts` を実装し、T016 を通す。日時の変換は `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', ... })` で行い、依存を加えない。
- [X] T021 [US3] `scripts/private/backup.ts` を実装し、T017 を通す。`import.meta.main` の中で、`listObjects` は `rclone lsf <BACKUP_REMOTE>`、`pipeline` は `docker <composeArgs('diary-prod')> exec -T db pg_dump -Fc -U diary diary` → `age -r <BACKUP_AGE_RECIPIENT>` → `rclone rcat <BACKUP_REMOTE>/<name>` を `spawn` の `stdio` でつないで3つの終了コードを `pipelineStage` で判定、`removeObject` は `rclone deletefile`、`log` は `~/Library/Logs/diary-log/backup.log` への追記(行の先頭に ISO 8601 の時刻)、`notify` は `osascript -e 'display notification "<文言>" with title "diary-log"'`。`BACKUP_AGE_RECIPIENT` と `BACKUP_REMOTE` は `production.env` から読む(T005 の `checkEnvFile` を先に通す)。引数 `--force` を受け付ける。`package.json` に `"private:backup": "node scripts/private/backup.ts"` を加える。
- [X] T022 [US3] `apps/server/src/platform/db/verify-restore.ts` を実装し、T018 を通す。`loadConfig(process.env)`、`createCipherBox`、`aad` を使い、`diaries` の `content_enc`(`aad('diary.content', id)`)と `image_enc`(`aad('diary.image', id)`)、`users` の `email_enc`(`aad('user.email', id)`)と、null でない `avatar_enc`(`aad('user.avatar', id)`)を復号する。復号の結果は捨て、件数だけを数える。`import.meta.main` の中で `formatResult` を出力し、`failed > 0` なら終了コード 1。
- [X] T023 [US3] `scripts/private/restore.ts` を実装し、T019 を通す。`npm run private:restore -- <name>` は age の秘密鍵を標準入力から読む(端末からの貼り付けを想定し、入力を画面に表示しない)。`--clean` で `clean` を実行する。`package.json` に `"private:restore": "node scripts/private/restore.ts"` を加える。
- [X] T024 [P] [US3] `deploy/private/com.diary-log.backup.plist` を書く(research.md §10)。`Label` は `com.diary-log.backup`、`ProgramArguments` は `/bin/zsh -lc 'cd <リポジトリの絶対パス> && npm run private:backup'`(`<リポジトリの絶対パス>` は置き換えずに残す)、`StartInterval` は `3600`、`RunAtLoad` は `true`、`StandardOutPath` と `StandardErrorPath` は `~/Library/Logs/diary-log/backup.log` の絶対パスの置き換え用の値。冒頭のコメントに置き換えの方法と `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.diary-log.backup.plist` を書く。
- [X] T025 [US3] `docs/operations/private-hosting.md` に「バックアップ」と「復元」の節を書く(quickstart.md の「セットアップ」の 3、4、6、8 と V-7 の 5)。
  - R2: バケットの作成、ライフサイクルのルール(すべてのオブジェクトを作成から28日で削除)、バージョニングを有効にしないこと、このバケットだけの「Object Read & Write」のトークン、`rclone config` でリモート `r2`(provider `Cloudflare`)を作る手順と、設定のファイル(`~/.config/rclone/rclone.conf`)の権限を `600` にすること。
  - age: `age-keygen -o <一時のファイル>`、公開鍵を `BACKUP_AGE_RECIPIENT` に書き、秘密鍵をパスワードマネージャーに保管してから一時のファイルを削除する。
  - Time Machine: `tmutil isexcluded` で Docker Desktop のディスクイメージ(`~/Library/Containers/com.docker.docker/Data/vms/0/data/Docker.raw`)と `~/.config/diary-log` を確かめ、除外されていなければ `tmutil addexclusion` で除外する。
  - launchd のジョブの登録と、失敗の通知とログの見方。
  - 復元の確認の手順(`npm run private:restore`、件数の照合、`--clean`、アクセスの記録)。Mac が使えなくなったときに別のマシンで本番を置き換える手順(元のマシンを tailnet から削除してから同じマシン名にする理由: パスキーの RP ID)。
- [ ] T026 [US3] (運営者)T025 の手順で R2、age、Time Machine、launchd を設定し、quickstart.md の V-5 と V-7 を実施する。結果を `docs/operations/release-checklist.md` に記録する。V-5 の 5(ライフサイクルの遅れ)は、運用を始めてから29日目と30日目に確かめる項目として残す。

**Checkpoint**: その日のバックアップが R2 にあり、鍵なしでは読めず、別の DB に復元してすべて復号できる

---

## Phase 6: User Story 4 - 端末を追加し、なくした端末を締め出す (Priority: P2)

**Goal**: 機種の変更とき、10分以内に新しい端末を使え、なくした端末はすぐに接続できなくなる

**Independent Test**: quickstart.md の V-2

### Implementation for User Story 4

- [X] T027 [US4] `docs/operations/private-hosting.md` に「端末の追加と取り消し」の節を書く。新しい端末への Tailscale のインストールとログイン、Mac での `tailscale lock status` と `tailscale lock sign <ノードの鍵>`、管理画面での端末の削除、なくした端末のログインの状態をアプリで終了させる手順(ほかの端末のログインの状態の終了)、ホストの Mac をなくした場合の手順(T025 の「本番を置き換える手順」への参照)。鍵の期限切れの後の再ログインの扱いは、T028 の結果を書く欄として残す。
- [ ] T028 [US4] (運営者)quickstart.md の V-2 を実施し、結果を `docs/operations/release-checklist.md` に記録する。鍵の期限切れの後に署名が必要かの結果を、T027 の欄に書く。

**Checkpoint**: 新しい端末を10分以内に追加でき、削除した端末からは接続できない

---

## Phase 7: User Story 5 - 新しい版に更新する (Priority: P3)

**Goal**: データを失わずに、更新の前のバックアップを取ってから新しい版に切り替える

**Independent Test**: quickstart.md の V-8

### Tests for User Story 5 ⚠️

- [X] T029 [P] [US5] `scripts/tests/deploy.test.ts` を書く(失敗を確かめる)。`scripts/private/deploy.ts` の `deploy(deps)` を、`deps = { isClean, build, backup, migrate, restartApp, log }` の偽物で検証する(contracts/operator-commands.md の `private:deploy`)。
  - 順序が `isClean` → `build` → `backup({ force: true })` → `migrate` → `restartApp` である。
  - どの段階で失敗しても、以降を呼ばず、終了コード 1 と段階の名前(`clean`、`build`、`backup`、`migrate`、`restart`)を返す。`migrate` の失敗のときに `restartApp` を呼ばない(古い版のまま動かし続ける)。
  - 成功のとき、終了コード 0 と、`backup` が返した名前を出力する。

### Implementation for User Story 5

- [X] T030 [US5] `scripts/private/deploy.ts` を実装し、T029 を通す。`import.meta.main` の中で、`isClean` は `git status --porcelain` が空か、`build` は `docker <composeArgs('diary-prod')> build app`、`backup` は T021 の `runBackup` を `force: true` で呼ぶ、`migrate` は `docker ... run --rm migrate`(`--profile tools`)、`restartApp` は `docker ... up -d db app`。`package.json` に `"private:deploy": "node scripts/private/deploy.ts"` を加える。
- [X] T031 [US5] `docs/operations/private-hosting.md` に「更新」の節を書く。`git pull` と `npm run private:deploy`、失敗の段階ごとの対処、マイグレーションの失敗の後に更新の前のバックアップから戻す手順(T025 の復元の手順への参照)。
- [ ] T032 [US5] (運営者)quickstart.md の V-8 を実施し、結果を `docs/operations/release-checklist.md` に記録する。

**Checkpoint**: 更新の後も既存の絵日記がすべて読め、マイグレーションの失敗では古い版が動き続ける

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 記録、文書の整理、品質ゲート

- [X] T033 [P] `docs/operations/production-access.md` を作る。目的(憲章 II、ADR-0009)、記録の書式(data-model.md の「運営者によるアクセスの記録」の表: 日時、対象、理由、操作)、書いてはいけないこと(日記の内容、メールアドレス、鍵)を書き、記録の表は空にしておく。
- [X] T034 [P] `docs/operations/release-checklist.md` の書式を整える。quickstart.md の V-1〜V-9 の見出しごとに、確かめる項目、日付、結果、備考の表を置く(T013 で先に作った場合は、記録を残したまま整える)。
- [X] T035 [P] `README.md` の「本番の運用」の先頭に、「現在の公開形態は、2人の端末だけに公開する自宅のホスティング(`docs/operations/private-hosting.md`、ADR-0009)」と書き、既存の一般公開向けの記述は将来の一般公開のための参考として残す旨を1行で添える。
- [X] T036 [P] `specs/001-picture-diary-service/tasks.md` の Phase 9 の **Purpose** の下に、「005 の公開形態(2人の端末だけ)では実施しない。一般公開する場合は別の仕様で扱う(ADR-0009)」と1行で加える。チェックボックスは変えない。
- [ ] T037 (運営者)quickstart.md の V-9 を実施し、結果を `docs/operations/release-checklist.md` に記録する。
- [ ] T038 `npm run verify`(型検査、lint、テスト、脆弱性の検査、秘密情報の検査)と `npm run test:e2e` を実行し、すべて成功することを確かめる。`deploy/private/` のファイルと `docs/operations/` に、実際の IP アドレス、tailnet 名、ドメイン名、鍵が含まれていないことを `git diff main --stat` と `npm run secrets` で確かめる。
- [ ] T039 `specs/005-tailscale-private-hosting/spec.md` の **Status** を `Implemented` にし、`docs/adr/0009-private-hosting-with-tailscale.md` に「実装結果」の節を加えて、V-2、V-3、V-5 の要確認の結果(Tailnet Lock の再署名、`X-Forwarded-For`、ライフサイクルの遅れ)を書く。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 依存なし
- **Foundational (Phase 2)**: Setup の T003 に依存し、すべてのユーザーストーリーをブロックする
- **US1 (Phase 3)**: Foundational に依存する
- **US2 (Phase 4)**: US1 に依存する(公開された状態で復帰を確かめるため)
- **US3 (Phase 5)**: Foundational に依存する。T026 の V-5、V-7 は US1 の T013(本番のセットアップ)の後
- **US4 (Phase 6)**: US1 に依存する(tailnet と Tailnet Lock の設定が必要)
- **US5 (Phase 7)**: US3 の T021(`runBackup`)に依存する
- **Polish (Phase 8)**: すべてのストーリーの完了に依存する

```text
Setup → Foundational ┬→ US1 ┬→ US2
                     │      └→ US4
                     └→ US3 ──→ US5 → Polish
```

### Within Each User Story

- テストを書き、失敗を確かめてから実装する(憲章 V)
- 純粋な関数(名前の規則、判定)→ 組み立て(`deps` を受け取る関数)→ `import.meta.main` での実際のコマンドの接続 → 手順書 → 運営者による検証の順に進める

### Parallel Opportunities

- T002 と T003 は T001 と同時に進められる
- Phase 2 の T004 と T007 は同時に書ける(実装は T005 の後に T008)
- US3 のテスト T016、T017、T018、T019 は同時に書ける。T024(plist)はテストと同時に書ける
- US1 と US3 の実装(運営者の検証を除く)は、Foundational の後に並行して進められる
- Phase 8 の T033〜T036 は同時に進められる

---

## Parallel Example: User Story 3

```bash
# User Story 3 のテストをまとめて書く:
Task: "scripts/tests/backup-name.test.ts を書く"
Task: "scripts/tests/backup.test.ts を書く"
Task: "apps/server/tests/integration/verify-restore.test.ts を書く"
Task: "scripts/tests/restore.test.ts を書く"

# テストと同時に、設定のファイルを書く:
Task: "deploy/private/com.diary-log.backup.plist を書く"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1(Setup)と Phase 2(Foundational)を終える
2. Phase 3(US1)を終え、2人の端末から使えることを V-1、V-3、V-4 で確かめる
3. **STOP and VALIDATE**: ただし、バックアップ(US3)がない状態で絵日記を書き始めない。MVP の検証の後、すぐに US3 を終える

### Incremental Delivery

1. Setup + Foundational → 本番の構成が手元で起動する
2. US1 → 2人の端末から使える(検証のみ。本格的な利用は US3 の後)
3. US3 → バックアップと復元がそろい、**ここから本格的に使い始める**
4. US2 → 自動の復帰を確かめる
5. US4 → 機種の変更に備える
6. US5 → 更新の手順を確立する
7. Polish → 文書と品質ゲート

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- 「(運営者)」のタスクは、外部のサービスの管理画面と実機の操作を含むため、LLM は実行しない。手順書と記録の欄を用意し、運営者の結果を受けて文書に反映する
- 実際の tailnet 名、IP アドレス、ドメイン名、鍵をリポジトリに書かない(置き換え用の値のまま残す)
- Commit after each task or logical group
