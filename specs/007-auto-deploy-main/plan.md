# Implementation Plan: main へのマージ後の自動デプロイ

**Branch**: `007-auto-deploy-main` | **Date**: 2026-12-19(2026-12-05 の版を方式 B で作り直した) | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/007-auto-deploy-main/spec.md`(`0ea49b8`、方式 B)、[ADR-0012](../../docs/adr/0012-auto-deploy-by-self-hosted-runner.md)

## Summary

運営者が GitHub の画面で PR を main にマージし、CI(`ci.yml`)が成功すると、新しく加えるデプロイのワークフロー(`.github/workflows/deploy.yml`、きっかけは `workflow_run` だけ)が、本番の Mac の **self-hosted runner** にジョブを渡す。runner は、ジョブの手順の前に **job started のフック**で、Mac に置いた**ガード**(`runner-guard.ts` のコピー、root の所有)を実行する。ガードは、リポジトリ、きっかけ、ブランチ、ワークフローのファイル、CI の実行の内容を確かめ、1つでも合わなければ手順を1つも実行させずにジョブを失敗させ、Mac に通知する(FR-017)。

ガードを通ったジョブの手順は1つだけで、デプロイ専用のチェックアウトで `node scripts/private/auto-deploy.ts job` を実行する。このサブコマンドは、ADR-0011 の方式で実装済みの判定の流れ(早送りだけ、CI の結果の確認、Docker の待ち、新しい版の `deploy.ts` の子のプロセスでの実行、失敗したら戻す、失敗の記録と1回だけの通知、一時停止、ロック)を、**ジョブの対象のコミット**について行う。対象のコミットが main の先頭でなければ何もしない。GitHub に出すのは1行の要約(コミット、成否、段階)だけで、詳細は Mac のログにだけ残す(FR-021)。

launchd による5分ごとの確認はやめる。`resume` は再開の後に1回確認して反映する。GitHub の画面での再実行は、失敗したコミットのやり直しとして扱う。

アプリ(`apps/`、`packages/`)のコードは変えない。運用のスクリプト(`scripts/private/`)、ワークフロー、runner のための雛形、手順書、ADR を変える。

詳しくは [research.md](./research.md) を参照。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26。既存の `scripts/private/*.ts` と同じく `node` で直接実行する。GitHub Actions のワークフロー(YAML)。シェルスクリプト1つ(フックの入口)。

**Primary Dependencies**:
- 実行時と開発時の npm の依存: **追加なし**。
- 本番の Mac に新しく入れるツール: GitHub Actions の runner(`actions/runner`)。必要な理由と脆弱性の状況は research.md §17。
- 既存のツール: git、Docker Desktop、`osascript`、Node 26。
- 外部のサービス: GitHub(runner のジョブの受け取り、公開のリポジトリの fetch、REST API の読み取り。fetch と API は認証なし)。

**Storage**: 状態のファイル `~/.config/diary-log/auto-deploy.json`(既存)、ロック `~/.config/diary-log/auto-deploy.lock`(既存)、ガードの設定 `/usr/local/etc/diary-log-runner/guard.json`(新規、root の所有)。ログは `~/Library/Logs/diary-log/auto-deploy.log` と `~/Library/Logs/diary-log/runner-guard.log`。DB のスキーマの変更なし([data-model.md](./data-model.md))。

**Testing**: Vitest(既存のプロジェクト `scripts`)。ガードの判定(拒否と受け付けのすべての場合)、ジョブの判定の流れ、公開される要約の形、環境変数の削除、ワークフローのファイルの内容(`deploy.yml` の契約と、ほかのワークフローが runner を指定しないこと)を単体テストする。runner、GitHub、Docker を含む全体は [quickstart.md](./quickstart.md) の V-1〜V-14 で手で検証する。

**Target Platform**: 本番の Mac(macOS、Apple Silicon、Docker Desktop)。runner は運営者がログインしている間だけ動く(LaunchAgent)。

**Project Type**: 既存の Web アプリ(npm workspaces)の運用のスクリプト、ワークフロー、手順書の変更。

**Performance Goals**: CI の成功から10分以内に本番が新しい版になる(SC-001)。runner は数秒でジョブを受け取り、残りは既存の `private:deploy` の時間である。

**Constraints**:
- 待ち受けのポートを作らない。GitHub から本番の Mac でジョブを動かす経路は、ガードを通る runner 1つだけ(FR-011)。
- この仕組みのために、書き込みの権限を持つ認証情報を置かず、開発用の認証情報も使わない。ジョブの `GITHUB_TOKEN` には権限を与えない(FR-011)。
- ガードと条件は Mac に置き、リポジトリの変更で変わらない(FR-017)。
- 公開されるログには、コミット、成否、段階の名前だけを出す(FR-021、憲章 III)。
- 開発用の作業ディレクトリを変えない(FR-004)。既存の `private:deploy` の中身を変えない(FR-005)。

**Scale/Scope**: ワークフロー1つ、ガード1つ(新規のモジュール)、`auto-deploy.ts` の変更(サブコマンド `job` の追加、`resume` の変更、引数なしの廃止)、runner の雛形3つ、launchd の雛形1つの削除、手順書の更新、ADR の Status の更新。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 置き場所 | 機微さ |
|---|---|---|
| ジョブの環境変数とイベントの内容(リポジトリ、きっかけ、ブランチ、ワークフローの参照、CI の実行の内容、対象のコミット) | runner がジョブに渡す。ガードと `auto-deploy.ts job` が読むだけ。保存しない | 公開のリポジトリの情報。ただし外部の人が値を決められる(ブランチの名前など)ため、信用しない |
| ガードの設定(許すリポジトリ、ワークフローのファイルのパス) | `/usr/local/etc/diary-log-runner/guard.json`(root、644) | 機微でない。改ざんされると条件が緩むため、root の所有にする |
| runner の認証情報(`.runner`、`.credentials`、`.credentials_rsaparams`) | runner のディレクトリ(600) | 機微。この runner としてジョブを受け取れる。リポジトリに含めない |
| runner の `.env`(フックのパス、デプロイ専用のチェックアウトの場所) | runner のディレクトリ | 機微でないが、改ざんされるとフックが外れる |
| main の先頭の SHA、CI の結果、自動デプロイの状態、ロック | 既存のとおり(ADR-0011) | 機微でない |
| Mac のログ(判定、反映したコミット、バックアップの名前、`private:deploy` の出力、拒否の理由と受け取った値) | `~/Library/Logs/diary-log/` | 本番の設定の値、鍵、利用者のデータを書かない |
| 公開されるログ(GitHub のジョブのログ) | GitHub(誰でも読める) | 1行の要約とガードの成否だけ。バックアップの名前、パス、ユーザー名、設定の値を出さない |
| 本番の設定(`production.env`)、日記のデータ | 既存のまま | ガードと自動デプロイは読まない。`private:deploy` が従来どおり使う |

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|---|---|
| T1 | フォークからの PR のワークフローが runner を指定し、外部の人のコードが本番の Mac で動く | (1) フォークからの PR のワークフローに運営者の承認を必須にする(FR-019)。(2) runner に既定のラベルを付けず、専用のラベルだけにする(FR-016)。(3) **ガード**が、手順の前に `GITHUB_EVENT_NAME == workflow_run` などを確かめ、PR(`pull_request`、`pull_request_target`)のジョブを拒否する(FR-017、研究 §3) |
| T2 | main 以外のブランチ、タグ、手での起動、`schedule` など、マージ以外のきっかけのジョブが runner で動く | ガードが、きっかけ(`event`)、ブランチ(`branch`)、ワークフローのファイル(`workflow`)を確かめて拒否する。`deploy.yml` のきっかけは `workflow_run` だけ(FR-018、研究 §2) |
| T3 | main にある `deploy.yml` 以外のワークフロー(CI や、後から加えられたもの)が runner を指定する | ガードが `GITHUB_WORKFLOW_REF` を、設定の `deployWorkflow` と完全に一致するか確かめる。単体テストで、`deploy.yml` 以外のワークフローが runner のラベルと `self-hosted` を含まないことを確かめる(FR-016) |
| T4 | フォークの `main` という名前のブランチからの PR の CI の完了で、`workflow_run` のジョブが起きる(`branches: [main]` は名前だけで絞る) | ワークフローの `if` で `workflow_run.event == 'push'` を条件にし、ガードが `workflow_run.event`、`head_branch`、`head_repository.full_name`、`path`、`conclusion` を確かめる。さらに `auto-deploy.ts job` は、対象のコミットが `git fetch` で得た main の先頭と一致しなければ何もしない(研究 §2、§10) |
| T5 | GitHub 側の設定(承認、ラベル、ブランチの保護)が誤りや変更で外れる | ガードは Mac にあり、リポジトリの設定やファイルに依存しない。条件の設定が読めない、形が違う場合はすべて拒否する(FR-017、仕様の Edge Cases) |
| T6 | main にマージされた変更や自動デプロイで、ガードや条件が書き換えられ、緩む | ガードはリポジトリのファイルを参照せず、運営者が差分を確かめてからコピーしたものを `/usr/local/libexec/diary-log-runner/` に置く。ガードと設定は root の所有で、ジョブ(運営者のユーザー)からパスワードなしに書き換えられない(研究 §4) |
| T6a | ジョブやワークフローの `env:` に書いた値(`NODE_OPTIONS`、偽の `GITHUB_*`、`HOME` など)がフックに届き、ガードの判定の前にコードが動く、または判定をだます(監査 C1) | `job-started.sh` が `env -i` で空の環境からガードの Node を起動し、使う7つの `GITHUB_*` だけを渡す。危険な環境変数がフックの環境にあれば `environment` で拒否する。ガードは `HOME` を使わない。きっかけの条件はイベントの内容だけで判定し、`GITHUB_EVENT_PATH` は `eventPathRoot` の直下の `event.json` に限る。シェルが先に評価する `BASH_ENV` などは防げないため、runner の登録の直後に V-5 g で届かないことを確かめ、届けば止めて相談する(研究 §3、§18) |
| T7 | フックが設定されていない状態で runner が動く(手順の誤り、runner の入れ直し) | 手順書で、ガードの導入と `.env` の設定を runner の起動の前に行う順番にする。導入の後に、拒否されるべきジョブで実際に拒否されることを確かめる(quickstart.md V-5)。runner を入れ直した後も同じ確認をする |
| T8 | 公開されるログに、バックアップの名前、Mac のパス、ユーザー名、設定の値が出る | ジョブの手順は `exec 2>/dev/null` で始め(シェル全体の標準エラーを捨てる)、標準出力は1行の要約だけ。`job-started.sh` も標準エラーを捨て、ホームの外の Node を使う。`private:deploy` の出力は Mac のログにだけ流す。ガードの公開される出力は受け付けか拒否かだけ。フックは `/usr/local/` に置く。runner の名前を一般的にし、Mac の名前を確かめる(FR-021、研究 §9)。要約の形を単体テストで確かめ、V-13 で公開されるログを検索する |
| T9 | ジョブに渡るトークンや runner の内部の値が、`deploy.ts` やその子のプロセスに渡る、または悪用される | `deploy.yml` に `permissions: {}`、リポジトリの既定のトークンの権限を読み取りにする(研究 §8)。`job` のサブコマンドは `GITHUB_`、`ACTIONS_`、`RUNNER_` で始まる環境変数を消してから子を起動する(研究 §13) |
| T10 | 第三者の action の乗っ取り(サプライチェーン)で本番の Mac でコードが動く | `deploy.yml` は `uses:` を使わない。単体テストで確かめる(FR-020) |
| T11 | 自動デプロイの仕組みが、Mac にある書き込みの権限を持つ認証情報を使う、または新しく置かれる | ADR-0011 から引き継ぐ: 認証なしの HTTPS の clone と fetch、git に認証情報、askpass、グローバルの設定を使わせない(`gitInvocation`)、`origin` の URL の形の検証、API は認証なし。runner の登録のトークンは登録の時に GitHub の画面から一度だけ使い、Mac に残さない。使い捨ての runner を使わない(管理者の権限のトークンが要るため。研究 §7) |
| T12 | main に悪意のある、または壊れたコードが入り、人の確認なしで本番で動く | ADR-0011 から引き継ぐ前提と対策: main へのマージは運営者だけが内容を確かめてから行う運用のルール、main のブランチの保護、CI の全実行の成功と早送りの条件、一時停止。`deploy.yml` の変更は特に注意して確かめる(FR-014)。**残るリスク**: エージェントは運営者の認証情報で技術的にはマージでき、設定も変えられる(spec の Clarifications、Q1: a。ADR-0012 の「影響」) |
| T13 | ガードを通ったジョブ(main の `deploy.yml`)が runner の `.env` を書き換え、フックを外す | main にマージされたコードは運営者の権限で動くという、ADR-0011 からの前提と同じリスクとして受け入れ、T12 の運用のルールで守る。ADR-0012 の「影響」に記録する(研究 §18) |
| T14 | ログの注入(ブランチの名前などに改行や制御文字を入れて、Mac のログを偽る) | ガードは受け取った値をログに書く前に、制御文字を除き、長さを切る。通知の文言は固定の文字列だけにする |
| T15 | 更新が同時に2つ動く(ジョブと運営者の `retry`、`resume`) | 既存のロック。ジョブはロックを待ってから判定し(最大60分)、ワークフローの `concurrency` でもジョブを重ねない(FR-010、研究 §2、§10) |
| T16 | 失敗が自動で繰り返され、バックアップと通知が増える | ジョブは1回のマージで1回だけ起きる。試行1回目で、対象のコミットが最後に失敗したコミットと同じなら何もしない。やり直しは再実行(試行2回目以上)か `retry` だけ(FR-007、研究 §11) |
| T17 | runner のソフトウェアの脆弱性。また、runner の版が変わり、V-5 g で確かめたフックの環境の挙動が黙って変わる(監査 H1) | runner の自動の更新を止め(`--disableupdate`)、運営者が `actions/runner` を Watch して修正を知り、手で更新する。更新のたびに SHA-256 と勧告を確かめ、ほかのジョブより前に V-5 g をやり直す。古い版が GitHub に受け付けられなくなった場合はジョブが待つだけ(安全な側)。導入の時にセキュリティ勧告を確かめる。コンテナの action、ジョブのコンテナを使わない。疑わしいときは止めて登録を外す(FR-022、研究 §17) |
| T18 | 状態のファイル、ロック、通知、復元の途中の割り込み、開発用の作業ディレクトリ | ADR-0011 の方式の対策をそのまま使う(状態の検証と `updateState`、PID と時刻のロック、固定の文言の通知、一時停止、デプロイ専用のチェックアウト。旧 T7〜T14) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の「扱うデータ・想定される脅威・対策」のとおり。GitHub から本番の Mac にコードが届く経路が1つ増えるが、手順の前に Mac 側のガードで、運営者が確かめて main にマージした `deploy.yml` のジョブだけに絞る。GitHub 側の設定(承認、ラベル、権限、ブランチの保護)を重ね、ガードは設定が外れた場合の最後の防御になる。待ち受けのポートと書き込みの認証情報を増やさない。外部から入る値(環境変数、イベントの内容、ガードの設定、状態のファイル、SHA、API の応答)は検証してから使い、不足は拒否の側に倒す。npm の依存を加えない。新しいツール(runner)の必要性と脆弱性の状況を research.md §17 に書いた。**条件**: V-5 g で確かめた版の runner でだけジョブを動かす(runner の自動の更新を止め、手で更新するたびに V-5 g をやり直す。T6a、T17、監査 C1、H1)|
| II. サーバー保存とデータの最小化 | PASS | 日記のデータと個人情報を扱わない。正本の DB は変えない |
| III. プライバシー保護 | PASS | 公開されるログはコミット、成否、段階の名前だけ。通知は macOS の通知だけ。Mac のログにも本番の設定の値、鍵、利用者のデータを書かない。GitHub 以外の外部のサービスに送らない |
| IV. データの保全と可搬性 | PASS | 更新ごとに既存の手順の更新の前のバックアップを作る。保存形式の変更の失敗では古い版を動かし続ける(既存の動作)。復元の前に一時停止する |
| V. TDD | PASS | ガードの判定と入出力、ジョブの判定の流れ、公開される要約、環境変数の削除、`resume` の変更、`runCapture` の出力の行き先、ワークフローのファイルの契約は、テストを先に書く。判定は `import.meta.main` の外の関数に切り出す。runner の登録、フックの入口のシェルスクリプト、手順書は quickstart.md の検証で確かめる |
| VI. KISS・YAGNI | PASS | GitHub Actions の標準の仕組み(`workflow_run`、job started のフック、`concurrency`)と、実装済みの判定の流れを使う。常駐のプロセス、待ち受けのサーバー、使い捨ての runner、別のユーザー、新しい依存を加えない。launchd の定期の確認を消し、仕組みは減る |
| VII. DRY | PASS | 判定の流れは `check()` を対象のコミットを受け取る形にして、ジョブ、`retry`、`resume` で共有する。ガードは1つのファイルにまとめる必要があるため、SHA の正規表現などを持つが、コピーして単独で動くことが要件(FR-017)であり、重複は意図したものとしてガードの冒頭に書く |
| VIII. 明示的なエラー処理 | PASS | 拒否と失敗は、終了コード(GitHub の結果)、Mac のログ、通知で示す。一時的な失敗も通知する(FR-013)。ガードは、読めない設定や値を既定値で補わずに拒否する |
| Web プラットフォーム要件 | 対象外 | 画面を変えない |
| 開発ワークフロー(ADR) | PASS | self-hosted runner の採用と対策は ADR-0012 に記録し、この plan で Status を「採用」に、ADR-0011 を「置き換え済み」にする |

**監査の差し戻しの反映(2026-12-19)**: C1(フックの環境。T6a、研究 §3、§18)、M1(手順全体の標準エラー。T8、contracts/deploy-workflow.md の W9)、L1(`ciWorkflow` と `eventPathRoot` は完全一致で、人間の承認の後だけ実際の値に合わせる)、L2(ホームの外の Node)、L3(試せなかったきっかけの記録)を反映した。判定は変わらない。I は、シェルの段階の前提を V-5 g で確かめることを条件に PASS とする。再監査の H1(2026-12-19)により、この条件を「**V-5 g で確かめた版の runner でだけジョブを動かす**(自動の更新を止め、手で更新するたびに V-5 g をやり直す)」に改めた(T17、研究 §5、§17)。

**Post-design re-check(Phase 1 の後)**: 判定は変わらない。設計で加わったのは、ガードを root の所有の場所にコピーして置くこと(I に適合)、ジョブがロックを待つこと(FR-010、仕様の Edge Cases)、一時的な失敗を `network` の失敗として通知すること(VIII、FR-013)、子のプロセスから runner の環境変数を消すこと(I)である。ガードと `github-ci.ts` に SHA の形の定義が2つになる点は VII の例外として上に記録した。

## Project Structure

### Documentation (this feature)

```text
specs/007-auto-deploy-main/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1(セットアップと検証 V-1〜V-14)
├── contracts/
│   ├── deploy-workflow.md     # 新規: deploy.yml の契約と、公開されるログの要約の形
│   ├── runner-guard.md        # 新規: ガードの条件、設定、入出力、導入の場所
│   ├── operator-commands.md   # 変更: job の追加、resume の変更、引数なしと launchd の廃止
│   └── github-ci-status.md    # 変更: transient の扱い(network の失敗)
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
.github/workflows/deploy.yml               # 新規: workflow_run だけ、permissions: {}、uses なし、手順1つ

scripts/private/
├── runner-guard.ts        # 新規: ガード(Node の標準のモジュールだけ。Mac にコピーして使う)
├── auto-deploy.ts         # 変更: job、resume の確認、check(target)、network と lock の失敗、公開される要約、環境変数の削除。引数なしを廃止
├── auto-deploy-state.ts   # 変更: 失敗の段階に network、lock を加える
├── process.ts             # 変更: runCapture の出力の行き先(output)を選べるようにする
├── github-ci.ts           # 変更なし
└── deploy.ts              # 変更なし

scripts/tests/
├── runner-guard.test.ts       # 新規
├── workflows.test.ts          # 新規: deploy.yml の契約、ほかのワークフローが runner を指定しない
├── auto-deploy.test.ts        # 変更
├── auto-deploy-state.test.ts  # 変更
└── process.test.ts            # 変更

deploy/private/runner/job-started.sh       # 新規: フックの入口(Node の絶対パスでガードを exec する雛形)
deploy/private/runner/guard.example.json   # 新規: ガードの設定の例
deploy/private/runner/runner.env.example   # 新規: runner の .env の例
deploy/private/com.diary-log.auto-deploy.plist   # 削除

docs/adr/0011-auto-deploy-by-polling.md          # Status を「置き換え済み」に(この plan で済ませた)
docs/adr/0012-auto-deploy-by-self-hosted-runner.md  # Status を「採用」に(この plan で済ませた)
docs/operations/private-hosting.md               # 変更: 7 の自動デプロイの節を runner の方式に書き直す
docs/operations/release-checklist.md             # 変更: 007 の V-1〜V-14 の記録の欄
README.md                                        # 変更: 自動デプロイの説明
```

**Structure Decision**: 005 と ADR-0011 の構成を引き継ぎ、アプリには手を入れない。ガードは、Mac にコピーして単独で動かすため、ほかのモジュールを import しない1つのファイルにする(単体テストはリポジトリのファイルに対して行う)。判定の流れは、既存の `check(deps)` を対象のコミットを受け取る形に広げ、ジョブ、`retry`、`resume` で共有する。

## Complexity Tracking

憲章への違反はないため、記載なし(VII の意図した重複は Constitution Check に記録した)。
