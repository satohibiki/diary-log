# Implementation Plan: 2人の端末だけに公開する自宅ホスティング

**Branch**: `005-tailscale-private-hosting` | **Date**: 2026-11-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-tailscale-private-hosting/spec.md`

## Summary

運営者が普段使う Mac で、既存の本番用のイメージを Docker Desktop の Compose(プロジェクト名 `diary-prod`)で動かす。Tailscale Serve で `https://<マシン名>.<tailnet 名>.ts.net` として、tailnet の中だけに公開する。

- **到達の範囲**: アプリは `127.0.0.1:3080` だけで待ち受ける。tailnet のポリシーで、メンバーはホストの 443 番ポートだけに接続できる。Funnel の権限は外す。端末は Tailnet Lock で1台ずつ運営者が署名する(無料のプランに Device approval がないため)。
- **メール**: Resend の無料プランの SMTP。送信用のドメインは Cloudflare Registrar で取る(WHOIS は非公開)。
- **バックアップ**: `pg_dump | age(公開鍵) | rclone rcat` で Cloudflare R2 に置き、バケットのライフサイクルで28日で自動で削除する。launchd で1時間ごとに実行し、その日の分がなければ作る。iCloud Drive と Google Drive は、ごみ箱に30日残るため不採用とした。
- **アプリのコード**: アプリの動作は変えない。画面で変えるのは `/privacy` の文章だけ(004 の後に誤りになった「パスワードを保存しない」の修正と、外部の事業者の記載)。サーバーには、`migrate.ts` と同じ運用の道具として、復元した DB の全件の復号を確かめる `verify-restore.ts` を加える。

詳しくは [research.md](./research.md) を参照。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26。運用のスクリプトも TypeScript で書き、`node` で直接実行する(既存の `scripts/*.ts` と同じ)。Compose と launchd の設定ファイル。

**Primary Dependencies**:
- アプリの実行時の依存: **追加なし**。
- ホストの Mac の運用のツール(アプリには含めない): Docker Desktop(既存)、Tailscale の macOS 版、age、rclone(Homebrew)。ADR-0009 に記録する。
- 外部のサービス: Tailscale(Personal プラン)、Resend(無料プラン)、Cloudflare(Registrar、R2 の無料の範囲)。

**Storage**: PostgreSQL 18(本番は `diary-prod` の Compose のボリューム)。スキーマの変更なし。バックアップは R2 のオブジェクト([data-model.md](./data-model.md))。

**Testing**: Vitest。運用のスクリプトの判定と組み立ての処理(その日のバックアップの有無、オブジェクトの名前、パイプラインの失敗の判定、復元の確認の集計)は、外部のコマンドを差し替えて単体テストする。`/privacy` は既存の `apps/web/tests/privacy.test.tsx` を先に書き換える。ネットワーク、Tailscale、R2 を含む全体は、[quickstart.md](./quickstart.md) の V-1〜V-9 で手で検証する。

**Target Platform**: ホストは macOS(Apple Silicon)と Docker Desktop。利用者は Tailscale のアプリを入れた iOS、Android、macOS、Windows の端末と、主要なブラウザの最新版。

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)の運用の構成の追加。

**Performance Goals**: モバイル回線から一覧の表示まで5秒以内(SC-003)。スリープからの復帰の後1分以内、ログインの後5分以内に使える(SC-004)。

**Constraints**:
- インターネットから到達できない(SC-001)。
- バックアップは作成から30日以内に、どこからも消える(SC-005)。暗号化の前のダンプをディスクに書かない。
- 本番の鍵をリポジトリ、iCloud の同期、Time Machine に置かない。
- 開発環境と同時に動かしても、設定、ポート、データが混ざらない(FR-017)。
- 費用は月500円以内(SC-009)。

**Scale/Scope**: 利用者2人、端末は数台。運用のコマンドが4つ(`private:up`、`private:deploy`、`private:backup`、`private:restore`)、設定のファイルが3つ(Compose、launchd、tailnet のポリシー)、文書が4つ(ADR-0009、運用の手順書、アクセスの記録、リリースの確認表)、画面の変更が1つ(`/privacy`)。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | インターネットから到達できない構成で、攻撃を受ける範囲を一般公開より小さくする。tailnet の中も 443 番ポートだけを許可し、端末は運営者が署名する。脅威と対策は research.md §15。秘密の値はリポジトリの外に置く |
| II. サーバー保存とデータの最小化 | PASS | 正本はホストの DB のまま。個人情報は増えない。運営者のアクセスは手で記録する(ADR-0005 の記録の方法だけを ADR-0009 で置き換え、「すべて記録する」原則は守る) |
| III. プライバシー保護 | PASS | Tailscale は暗号化された通信だけを中継し、内容を読めない。R2 は暗号化したバックアップの保管で、「保存先のインフラ」に当たる。Resend に渡すのはメールアドレスと定型のメールだけで、001 の時点から認めている。3つの事業者を `/privacy` に記載する |
| IV. データの保全と可搬性 | PASS | 毎日のバックアップ、鍵の別保管、復元の手順と確認、更新の前のバックアップを設ける。保存形式は変えない |
| V. TDD | PASS | 運用のスクリプトの判定の処理と `/privacy` の変更は、テストを先に書く。Compose、launchd、ポリシーの設定と手順書は、動作を変えない設定と文書として TDD の対象外とし、quickstart.md の検証で確かめる |
| VI. KISS・YAGNI | PASS | アプリの依存とコードは変えない。古いバックアップの削除は R2 のライフサイクルに任せ、Mac の側で消す処理を持たない。監視のサービス、高可用性、独自の ACL の仕組みは入れない。運用のツール(age、rclone)を加える理由と、標準の機能では足りない理由を ADR-0009 に記録する |
| VII. DRY | PASS | アプリの設定の定義は `config.ts` だけ。`DATABASE_URL` は `DB_PASSWORD` から Compose で組み立て、パスワードを2か所に書かない。オブジェクトの名前の規則は1つのモジュールにまとめる |
| VIII. 明示的なエラー処理 | PASS | バックアップと更新は、どの段階の失敗も終了コード 1 とログと通知で示し、成功として扱わない。パイプラインのすべてのプロセスの終了コードを確かめる。メールの送信の失敗は既存の動作のとおり画面に示す |
| Web プラットフォーム要件 | PASS | 画面は変えない(`/privacy` の文章のみ) |
| 開発ワークフロー(ADR) | PASS | ADR-0009(自宅のホスティング、Tailscale、R2、age、rclone、Resend、Cloudflare Registrar)を記録する。ADR-0005 は書き換えず、Status を「ADR-0009 で一部置き換え」にする。001 の Phase 9(T134〜T138)はこの公開形態では実施しないことを ADR-0009 に書く |

**Post-design re-check(Phase 1 の後)**: 判定は変わらない。設計で加わったのは、R2 のライフサイクル(VI に適合)、公開鍵だけをホストに置く暗号化(I に適合)、`diary-restore` での復元の確認(IV に適合)である。

## Project Structure

### Documentation (this feature)

```text
specs/005-tailscale-private-hosting/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1(セットアップと検証 V-1〜V-9)
├── contracts/
│   ├── operator-commands.md   # 運営者のコマンド
│   └── tailnet-policy.md      # tailnet のポリシー
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
deploy/private/
├── compose.yaml                   # diary-prod(db、app、migrate)と diary-restore の DB
├── com.diary-log.backup.plist     # launchd のジョブの雛形
└── tailnet-policy.hujson          # contracts/tailnet-policy.md のポリシー

scripts/private/
├── env.ts               # production.env の場所と権限の確認
├── backup.ts            # private:backup(その日の判定、パイプライン、失敗の通知)
├── backup-name.ts       # オブジェクトの名前の規則(生成と日付の取り出し)
├── deploy.ts            # private:deploy
└── restore.ts           # private:restore(diary-restore への復元と後片付け)

scripts/tests/           # 運用のスクリプトの単体テスト(vitest の新しいプロジェクト "scripts")
├── backup-name.test.ts
├── backup.test.ts
└── deploy.test.ts

apps/server/src/platform/db/verify-restore.ts      # 復元した DB の全件の復号の確認(本番のイメージの中で実行)
apps/server/tests/integration/verify-restore.test.ts

apps/web/src/features/legal/PrivacyPage.tsx   # 文章の更新
apps/web/tests/privacy.test.tsx               # 先に期待を更新

docs/adr/0009-private-hosting-with-tailscale.md
docs/adr/0005-operator-access.md              # Status の更新のみ
docs/operations/
├── private-hosting.md       # 運用の手順書(セットアップ、端末の追加と取り消し、更新、復元)
├── production-access.md     # 運営者のアクセスの記録
└── release-checklist.md     # quickstart.md の V-1〜V-9 の結果

package.json                 # private:* のスクリプト
vitest.config.ts             # "scripts" のプロジェクトを追加
README.md                    # 「本番の運用」に自宅のホスティングの手順書へのリンク
```

**Structure Decision**: アプリ(`apps/`、`packages/`)には手を入れず、運用の構成を `deploy/private/` に、運用のスクリプトを `scripts/private/` にまとめる。`verify-restore.ts` は、アプリの復号の処理(`apps/server/src/platform/crypto.ts`)を使い、復号の知識を重複させない(憲章 VII)。本番のイメージには `apps/server/src` だけが入るため、`migrate.ts` と同じ `apps/server/src/platform/db/` に置き、本番のイメージの中で実行する。

## Complexity Tracking

憲章への違反はないため、記載なし。
