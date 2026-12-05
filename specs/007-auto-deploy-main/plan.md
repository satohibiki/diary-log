# Implementation Plan: main へのマージ後の自動デプロイ

**Branch**: `007-auto-deploy-main` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/007-auto-deploy-main/spec.md`

## Summary

本番の Mac の launchd(LaunchAgent)で、5分ごとと、ログインの時に `npm run private:auto-deploy` を実行する。このコマンドは、開発用の作業ディレクトリとは別の**デプロイ専用のチェックアウト**(認証なしの HTTPS で clone した別の写し)の中で動き、次の順に判定する。

1. 一時停止中なら何もしない。別の実行が動いていれば何もしない(ロック)。
2. `git fetch` で main の先頭を取り、本番の版(デプロイ専用のチェックアウトの `HEAD`)と同じなら何もしない。
3. main の先頭が最後に失敗したコミットと同じなら、更新も通知も自動では繰り返さない。
4. 本番の版が main の先頭の祖先でなければ、更新せずに通知する(早送りできる場合だけ更新する)。
5. GitHub の公開の REST API を認証なしで呼び、main の先頭のコミットについて、`ci.yml` の `push` の実行がすべて成功しているかを確かめる。実行中、失敗、見つからない場合は更新しない。
6. Docker が使えるのを待ち、チェックアウトに未コミットの変更がないことを確かめてから、チェックアウトを main の先頭へ早送りし、**新しい版の** `scripts/private/deploy.ts`(既存の `private:deploy`)を子のプロセスで実行する。成功したら、反映したコミットと更新の前のバックアップの名前をログに書く。失敗したら、チェックアウトを本番の版に戻し、失敗したコミットと段階を状態のファイルに記録して、macOS の通知とログで知らせる。

一時停止、再開、やり直し、状態の確認は、同じコマンドのサブコマンド(`pause`、`resume`、`retry`、`status`)で行う。状態(一時停止、最後の失敗)は `~/.config/diary-log/auto-deploy.json` に置き、リポジトリには含めない。GitHub から Mac に入ってくる経路(self-hosted runner、Webhook の受け口)は作らない。

アプリ(`apps/`、`packages/`)のコードは変えない。運用のスクリプト(`scripts/private/`)、launchd の雛形、手順書、ADR を加える。

詳しくは [research.md](./research.md) を参照。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26。既存の `scripts/private/*.ts` と同じく、`node` で直接実行する。launchd の plist。

**Primary Dependencies**:
- 実行時と開発時の npm の依存: **追加なし**。GitHub の API の呼び出しは Node の標準の `fetch`、外部のコマンドの実行は既存の `scripts/private/process.ts` を使う。
- ホストの Mac のツール: git(Xcode Command Line Tools、既存)、Docker Desktop(既存)、`osascript`(macOS の標準)。新しいツールは加えない。
- 外部のサービス: GitHub(公開のリポジトリの clone と fetch、REST API の読み取り。どちらも認証なし)。

**Storage**: 自動デプロイの状態のファイル `~/.config/diary-log/auto-deploy.json`(権限 600)と、ロックのファイル `~/.config/diary-log/auto-deploy.lock`。ログは `~/Library/Logs/diary-log/auto-deploy.log`。DB のスキーマの変更なし([data-model.md](./data-model.md))。

**Testing**: Vitest(既存のプロジェクト `scripts`)。判定の流れ(更新する、待つ、飛ばす、通知する)、CI の結果の判定、リポジトリの URL の検証、状態のファイルの読み書きと検証、ロック、`private:deploy` の出力の解釈を、外部のコマンドと `fetch` を差し替えて単体テストする。launchd、GitHub、Docker を含む全体は、[quickstart.md](./quickstart.md) の V-1〜V-9 で手で検証する。

**Target Platform**: 本番の Mac(macOS、Apple Silicon、Docker Desktop)。運営者がログインしている間だけ動く(LaunchAgent)。

**Project Type**: 既存の Web アプリ(npm workspaces)の運用のスクリプトと手順書の追加。

**Performance Goals**: CI の成功から10分以内に本番が新しい版になる(SC-001)。確認の間隔は5分(FR-001)。確認1回あたりの GitHub の API の呼び出しは、更新の候補があるときだけ1回(認証なしの上限は1時間に60回)。

**Constraints**:
- 外から本番の Mac に入ってくる経路を作らない。この仕組みのためには、書き込みの権限を持つ GitHub の認証情報を置かず、Mac にすでにある開発用の認証情報(キーチェーン、SSH の鍵、グローバルの git の設定)も使わない(FR-011)。
- 開発用の作業ディレクトリを変えない(FR-004、SC-005)。
- 既存の更新の手順(`private:deploy`)の中身を変えない(FR-005)。手での更新はこれまでどおり使える(FR-015)。
- 通知とログに、本番の設定の値、鍵、利用者のデータを含めない。外部のサービスに通知やエラーを送らない(FR-006、憲章 III)。
- 更新を同時に2つ以上実行しない(FR-010)。

**Scale/Scope**: 運用のコマンドが1つ(サブコマンド5つ)、運用のモジュールが3つ(`auto-deploy.ts`、`auto-deploy-state.ts`、`github-ci.ts`)、launchd の雛形が1つ、手順書の更新、ADR が1つ。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 置き場所 | 機微さ |
|---|---|---|
| main の先頭のコミットの SHA、コミットの件名 | デプロイ専用のチェックアウト、ログ | 公開のリポジトリの情報。機微でない |
| CI の結果(実行の状態と結論) | 取得して判定に使うだけ。保存しない | 公開の情報 |
| 自動デプロイの状態(一時停止、最後に失敗したコミット、段階、日時) | `~/.config/diary-log/auto-deploy.json`(600) | 機微でない。改ざんされると更新が止まる、または失敗したコミットをもう一度試す |
| ロック(実行中のプロセスの PID) | `~/.config/diary-log/auto-deploy.lock` | 機微でない |
| ログ(判定の結果、反映したコミット、バックアップの名前、失敗の段階、`private:deploy` の出力) | `~/Library/Logs/diary-log/auto-deploy.log` | 本番の設定の値、鍵、利用者のデータを書かない |
| 本番の設定(`production.env`)、日記のデータ | 既存のまま | 自動デプロイのスクリプトは読まない。`private:deploy` が従来どおり使う |

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|---|---|
| T1 | 外部から本番の Mac でコードを動かす経路が増える(self-hosted runner、Webhook の受け口、Funnel) | 本番の Mac から GitHub に取りに行く方式だけにする。待ち受けのポート、外部から起動できるジョブの仕組みを作らない(FR-011、研究 §1) |
| T2 | 自動デプロイの仕組みが、Mac にある書き込みの権限を持つ認証情報を使う、または新しく置かれる | 認証なしの HTTPS で clone と fetch を行い、API も認証なしで呼ぶ。トークンを置かない。自動デプロイが実行する git には `GIT_CONFIG_GLOBAL=/dev/null`、`GIT_CONFIG_NOSYSTEM=1`、`-c credential.helper= -c core.askPass=`、`GIT_ASKPASS=`、`SSH_ASKPASS=`、`GIT_TERMINAL_PROMPT=0` を渡し、親から継承した askpass(VS Code の GitHub 認証など)と運営者のグローバルの設定(`url.*.insteadOf` による SSH への書き換え、認証情報の補助)を読ませない。リポジトリの URL は `https://github.com/<owner>/<repo>(.git)` の形だけを受け付ける(研究 §3、§4) |
| T3 | main に悪意のある、または壊れたコードが入り、人の確認なしで本番で動く。新しい版の `deploy.ts` は運営者の権限で動くため、`production.env` と鍵にも届く | **前提**: main へのマージは運営者だけが内容を確かめてから行い、エージェントはマージしない(spec の Assumptions、運用のルール)。このルールを手順書に書く(FR-014)。**技術的な対策**: main の先頭だけを対象にし、CI の全実行の成功と早送りを条件にする。main のブランチの保護(PR の必須、CI の必須、強制 push と削除の禁止)を手順書に書く。調査や復元の間は一時停止する。**残るリスク**: エージェントは運営者の GitHub の認証情報を使うため、技術的には PR をマージでき、ブランチの保護でも止められない。エージェントがルールに反してマージすると、人の確認なしにコードが本番で動く。この残るリスクは、運営者の回答(spec の Clarifications、Q1: a)により運用のルールで受け入れ、ADR-0011 の「影響」に記録する(研究 §11) |
| T4 | GitHub の API の応答の偽装や不正な形の応答で、意図しない版が反映される | 反映するコミットは `git fetch` の結果(TLS で守られた Git の通信)から取り、API は CI の成否の判定だけに使う。SHA は 40桁の16進数だけを受け付け、API の応答の形を検証し、形が違えば更新しない(研究 §4) |
| T5 | 履歴の書き換え(強制 push)で、古い版や別の系統の版に戻される | 本番の版が main の先頭の祖先である場合だけ更新する。そうでなければ更新せず通知する(FR-003) |
| T6 | 通知やログに秘密の値や利用者のデータが出る | 通知の文言は固定の文字列と段階の名前と短い SHA だけにする。自動デプロイのスクリプトは `production.env` を読まない。外部のサービスに送らない(FR-006) |
| T7 | 更新が同時に2つ動き、バックアップ、マイグレーション、コンテナの起動し直しが競合する | ロックのファイルを排他的に作り、取れなければ何もしない。launchd も同じジョブを重ねて起動しない(FR-010、研究 §8) |
| T8 | 復元の作業の途中に自動の更新が割り込み、本番のデータを壊す。または、更新の途中にした一時停止が、更新の結果の書き込みで消える | 一時停止の機能を設ける。状態を書くときは、ファイルを読み直して、変える項目(`paused` か `lastFailure` のどちらか)だけを変える(研究 §15)。手順書の順番は「`pause` → `status` で `running: no` になるまで待つ → 復元や手での更新 → `resume`」とする。一時停止は再起動の後も保たれる(FR-009) |
| T9 | 開発用の作業ディレクトリのブランチや未コミットの変更が変わる、または開発中の(レビュー前の)コードが本番で動く | 別の clone(デプロイ専用のチェックアウト)だけを使い、launchd のジョブもそこで実行する(FR-004、研究 §5) |
| T10 | コマンドの引数への注入 | 外部のコマンドは `spawn` に配列で渡し、シェルを通さない。SHA と段階の名前を検証してから使う。`osascript` に渡す文言は固定の文字列から組み立てる |
| T11 | 状態のファイルが壊れる、または改ざんされる | 読み込むときに形を検証し、壊れていれば更新せずに失敗として通知する(既定値で隠さない。憲章 VIII)。ファイルの権限は 600 |
| T12 | 依存の脆弱性 | npm の依存を加えない |
| T13 | 失敗の後にチェックアウトを本番の版に戻せず、`HEAD` が失敗したコミットのまま残る。次の確認が `up-to-date` で黙って終わり、`status` が実際と違う版を示す | 戻すのに失敗したら段階 `rollback` として、戻せなかったことと元の版を記録し、通知する。`rollback` の記録がある間は、確認は fetch も更新もせずに終わり、`status` は本番の版が不確かであることと元の版を示す。運営者がチェックアウトを直して `retry` する(研究 §6) |
| T14 | ロックの PID が再起動の後に別のプロセスに使い回され、`busy` が続いて更新が黙って止まる | ロックに作成の時刻を書き、Mac の起動より前に作られたロックは古いものとして消す(研究 §8) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の「扱うデータ・想定される脅威・対策」のとおり。外から入る経路と書き込みの認証情報を増やさない。外部から入る値(SHA、API の応答、状態のファイル、リポジトリの URL)は検証してから使う。秘密の値をリポジトリに置かない。依存を加えない |
| II. サーバー保存とデータの最小化 | PASS | 日記のデータと個人情報を扱わない。正本の DB は変えない。更新の前のバックアップは既存の手順のまま |
| III. プライバシー保護 | PASS | 通知は macOS の通知だけで、外部のサービスに送らない。ログと通知に利用者のデータと秘密の値を書かない。GitHub へ送るのは、公開のリポジトリの読み取りの要求だけ |
| IV. データの保全と可搬性 | PASS | 更新ごとに、既存の手順の更新の前のバックアップを作る。保存形式の変更の失敗では古い版を動かし続ける(既存の動作)。復元の前に一時停止する手順を加える |
| V. TDD | PASS | 判定の処理、CI の結果の判定、状態のファイル、ロック、`private:deploy` の出力の解釈、子のプロセスの実行(`runCapture` の終了コード、時間切れ、出力の転送)、実際の依存の組み立ての中の判定(fetch の結果の分類、プロセスの生死、git の環境変数、ログの出し分け)は、テストを先に書く。判定は `import.meta.main` の外の関数に切り出してテストする。launchd の plist と手順書は、動作を変えない設定と文書として TDD の対象外とし、quickstart.md の検証で確かめる |
| VI. KISS・YAGNI | PASS | launchd の定期実行と、既存の `private:deploy` の子プロセスでの実行だけで作る。新しい依存、常駐のプロセス、待ち受けのサーバー、設定項目(間隔、対象のブランチ)を加えない。本番の版は新しく記録せず、チェックアウトの `HEAD` で表す |
| VII. DRY | PASS | 更新の手順は `deploy.ts` だけに置き、自動デプロイはそれを呼ぶ。`private:deploy` の出力の行の形は `deploy.ts` で定義し、解釈もそこから export する。macOS の通知は `process.ts` に移して、バックアップと自動デプロイで共有する |
| VIII. 明示的なエラー処理 | PASS | 失敗はすべて、終了コード、ログ、通知のいずれかで示す。一時的な失敗(ネットワーク、GitHub に到達できない)を通知しない動作は仕様(FR-013)に定義されており、ログには必ず残す。状態のファイルの破損を既定値で隠さない |
| Web プラットフォーム要件 | 対象外 | 画面を変えない |
| 開発ワークフロー(ADR) | PASS | 本番への反映の方式(取りに行く方式、認証なし、デプロイ専用のチェックアウト)はセキュリティに関わる設計判断のため、ADR-0011 に記録する。ADR-0009 の決定は書き換えない(更新の手順そのものは変えないため) |

**Post-design re-check(Phase 1 の後)**: 判定は変わらない。設計で加わったのは、Docker の起動の待ち(研究 §10、VIII に適合: 待っても使えなければ失敗として通知する)、失敗の後にチェックアウトを本番の版に戻す動作(研究 §6、VI に適合: 本番の版を別に記録しない)、本番の操作とバックアップのジョブをデプロイ専用のチェックアウトで動かすこと(研究 §12、spec の FR-014、I に適合)である。

**監査の差し戻しの反映(2026-12-05)**: 監査の H1(T3 の前提と残るリスク)、H2(一時停止の上書きと手順の順番。T8、研究 §15)、H3(`runCapture` と実際の依存の中の判定のテスト。原則 V)、M3(戻すのに失敗した場合。T13、研究 §6)、M4(git のグローバルの設定を読ませない。T2、研究 §3)、L1(ロックの使い回し。T14、研究 §8)、L4(`config` の通知の頻度の明記)を反映した。判定は変わらない。


## Project Structure

### Documentation (this feature)

```text
specs/007-auto-deploy-main/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1(セットアップと検証 V-1〜V-9)
├── contracts/
│   ├── operator-commands.md   # private:auto-deploy のサブコマンド、出力、終了コード、ログ、通知
│   └── github-ci-status.md    # GitHub の API の使い方と、CI の結果の判定の規則
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
scripts/private/
├── auto-deploy.ts         # 新規: private:auto-deploy(判定の流れ、サブコマンド、実際の依存の組み立て)
├── auto-deploy-state.ts   # 新規: 状態のファイルの読み書きと検証、ロック
├── github-ci.ts           # 新規: リポジトリの URL の検証、CI の結果の取得と判定
├── deploy.ts              # 変更: 出力の行の形と解釈を export する(動作は変えない)
├── process.ts             # 変更: macOS の通知(notify)をここへ移す。出力を受け取りながらログにも流す実行を加える
└── backup.ts              # 変更: notify を process.ts から使う(動作は変えない)

scripts/tests/
├── auto-deploy.test.ts        # 新規
├── auto-deploy-state.test.ts  # 新規
├── process.test.ts            # 新規: runCapture(実際の子のプロセスで確かめる)
├── github-ci.test.ts          # 新規
└── deploy.test.ts             # 変更: 出力の行の解釈のテストを加える

deploy/private/com.diary-log.auto-deploy.plist   # 新規: launchd のジョブの雛形(5分ごと、ログイン時)

docs/adr/0011-auto-deploy-by-polling.md          # 新規
docs/operations/private-hosting.md               # 変更: 自動デプロイの節、更新と復元の節の更新
docs/operations/release-checklist.md             # 変更: 007 の V-1〜V-9 の記録の欄
README.md                                        # 変更: 運用のコマンドの表に自動デプロイを加える
package.json                                     # 変更: "private:auto-deploy" のスクリプト
```

**Structure Decision**: 005 と同じく、アプリ(`apps/`、`packages/`)には手を入れず、運用のスクリプトを `scripts/private/` に、launchd の雛形を `deploy/private/` に置く。判定の流れは `deploy.ts` と同じく、外部の操作を `Deps` の型で受け取る関数にして単体テストする。更新の中身は新しい版の `deploy.ts` を子のプロセスで実行して使い、知識を重複させない(憲章 VII)。

## Complexity Tracking

憲章への違反はないため、記載なし。
