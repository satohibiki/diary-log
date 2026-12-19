# Research: main へのマージ後の自動デプロイ

各項目は「決定」「理由」「検討した代替案」の順に書く。仕様に [NEEDS CLARIFICATION] は残っていない。

2026-12-19 に、起動のきっかけを「本番の Mac から5分ごとに確かめに行く(ADR-0011)」から「GitHub の画面での main へのマージと CI の成功を、self-hosted runner で本番の Mac に渡す(ADR-0012、方式 B)」に変えたため、全体を作り直した。ADR-0011 の方式で実装済みの部品のうち、方式 B でもそのまま使うものは §15 にまとめる。

## §1 GitHub の出来事を本番の Mac に伝える方法

- **決定**: GitHub Actions の self-hosted runner を本番の Mac に1つ置き、デプロイのワークフロー(`.github/workflows/deploy.yml`)のジョブだけを受け取る。
- **理由**: 仕様の Clarifications(Session 2026-12-19)で決まっている。runner は Mac から GitHub に接続してジョブを受け取るため、待ち受けのポートを作らない(FR-011)。マージがない間、自動デプロイのために main の状態を確かめに行くことはない(SC-008)。runner と GitHub の間の常時の接続は、ジョブを受け取るための runner 自身の通信で、main を確かめる処理ではない。
- **検討した代替案**:
  - 本番の Mac から5分ごとに確かめに行く(ADR-0011): 運営者の要望に合わない。
  - Mac のコマンドでマージする: GitHub の画面やスマホからのマージで動かない。
  - Webhook の受け口(Tailscale Funnel): 待ち受けのポートを公開し、受け口の認証を自分で作ることになる。

## §2 デプロイのワークフローのきっかけ

- **決定**: `deploy.yml` のきっかけを次の1つだけにする(FR-018)。

  ```yaml
  on:
    workflow_run:
      workflows: [CI]
      types: [completed]
      branches: [main]
  ```

  ジョブには `if: github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push'` を付け、CI が成功していない場合と、PR の CI の完了では、runner にジョブを渡さない。ワークフロー全体に `concurrency: { group: deploy-production, cancel-in-progress: false }` を付ける。
- **理由**:
  - `workflow_run` は、CI の完了を待ってから動く。`push` をきっかけにすると、ジョブの中で CI の終わりを待つ(GitHub に確かめに行き続ける)ことになり、定期的な確認と同じになる。
  - `workflow_run` のワークフローは、**既定のブランチ(main)にあるファイル**で動く。フォークや main 以外のブランチで `deploy.yml` を書き換えても、そのファイルは使われない。
  - `branches: [main]` は、CI の実行の `head_branch` の名前で絞るだけである。フォークの `main` という名前のブランチからの PR の CI でも名前が一致するため、`event == 'push'` を条件に加え、さらに本番の Mac 側で `head_repository` を確かめる(§3)。
  - `concurrency` で、デプロイのジョブが同時に2つ動かないようにする。後から来たジョブが待っている間にさらに次のジョブが来ると、GitHub は待っている古い方を取り消す。取り消されたジョブは何も実行しないため、仕様の Edge Cases の「main の先頭でないコミットのジョブは何もせずに終わる」を満たす。実行中のジョブは取り消さない(マイグレーションの途中で止めないため)。
  - `timeout-minutes` は既定(360分)のままにする。短くすると、更新の途中で止めるおそれがある(ADR-0011 の「`private:deploy` に時間切れを設けない」を引き継ぐ)。
- **検討した代替案**:
  - `push`(main)をきっかけにし、ジョブの中で CI を待つ: CI の終わりまで GitHub に確かめに行き続けることになり、SC-008 に反する。
  - `workflow_dispatch` を残して手で起動できるようにする: FR-018 が禁止している。やり直しは GitHub の画面での再実行と、Mac の `retry` で行う(§11)。

## §3 本番の Mac でのジョブの確認(FR-017)

- **決定**: runner の **job started のフック**(`ACTIONS_RUNNER_HOOK_JOB_STARTED`)に、ジョブを確かめる処理(以下「ガード」)を登録する。ガードは、ジョブの手順の前に runner が実行し、0 以外で終わるとジョブの手順は1つも実行されずにジョブが失敗する。ガードは次のすべてを確かめ、1つでも合わなければ拒否する。

  | 条件の名前 | 確かめること |
  |---|---|
  | `repository` | `GITHUB_REPOSITORY` と、イベントの内容の `repository.full_name` が、設定の `repository` と一致する |
  | `event` | `GITHUB_EVENT_NAME` が `workflow_run` である |
  | `branch` | `GITHUB_REF` が `refs/heads/main` である |
  | `workflow` | `GITHUB_WORKFLOW_REF` が `<repository>/<設定の deployWorkflow>@refs/heads/main` と一致する |
  | `trigger` | イベントの内容の `workflow_run` が、`event == 'push'`、`head_branch == 'main'`、`head_repository.full_name == <repository>`、`path == <設定の ciWorkflow>`、`conclusion == 'success'`、`head_sha` が40桁の16進数 |
  | `input` | 上の環境変数がない、`GITHUB_EVENT_PATH` のファイルが読めない、JSON でない、`realpath` が設定の `eventPathRoot` の直下の `event.json` でない |
| `environment` | フックの環境に、runner の運用では設定しない危険な環境変数(`NODE_*`、`BASH_ENV`、`ENV`、`SHELLOPTS`、`BASHOPTS`、`PS4`、`DYLD_*`、`LD_*`、`BASH_FUNC_*`)があった(`job-started.sh` が調べて渡す) |
  | `config` | ガードの設定のファイルがない、読めない、形が違う |

  拒否した場合は、Mac のログ(`~/Library/Logs/diary-log/runner-guard.log`)に、合わなかった条件の名前と、受け取った値(制御文字を除き、長さを切る)を書き、macOS の通知「本番の Mac で、条件に合わないジョブを拒否しました」を出し、公開されるログには `runner-guard: job rejected` だけを出して、終了コード 1 で終わる。受け付けた場合は `runner-guard: accepted` を出して 0 で終わる。
- **理由**:
  - GitHub の文書によると、job started のフックは「ジョブが runner に割り当てられた後、ジョブの手順が始まる前」に同期的に実行され、0 以外の終了コードではジョブは実行されずに失敗になる。フックの中では既定の環境変数が使え、イベントの内容の全体は `GITHUB_EVENT_PATH` にある。フックの出力は、ジョブのログの「Set up runner」の手順に出る(公開される。§9)。
  - フックは runner の設定(runner のディレクトリの `.env`)で決まり、リポジトリのワークフローのファイルからは変えられない。フォークや main 以外のブランチのワークフローが runner を指定しても、手順の前に必ずガードが動く。
  - リポジトリは個人のアカウントのもので、runner のグループによるワークフローの制限が使えない(spec の Assumptions)。
  - 条件の不足や読めない値は、すべて拒否の側に倒す(仕様の Edge Cases)。
  - 再実行(`GITHUB_RUN_ATTEMPT` が 2 以上)は、同じ `workflow_run` のイベントで動くため、そのまま受け付ける(FR-017 の「運営者によるそのジョブの再実行」)。
- **フックの環境(監査 C1)**: フックのプロセスが、ジョブやワークフローの `env:` に書かれた値を受け取るかどうかは、文書に書かれておらず、確かめていない。受け取る場合、`NODE_OPTIONS` などで、ガードが判定する前に任意のコードが動くおそれがある。確かめていない前提に「受け付ける側に倒れる」形で頼らないよう、次のようにする。
  1. `job-started.sh` は、コマンドをすべて絶対パスで呼び、`exec /usr/bin/env -i PATH=/usr/bin:/bin <ガードが使う7つの GITHUB_*> DIARY_LOG_GUARD_TAINTED=<0|1> <Node> <ガード>` で、**空の環境から Node を起動する**。`NODE_OPTIONS` などの Node の動作を変える値、`HOME`、ほかのジョブの値はガードの Node に届かない。ガードはログの場所を `HOME` ではなく `os.userInfo()` から決める。
  2. `job-started.sh` は、起動の前に、フックの環境に危険な環境変数(上の `environment` の表)があるかを調べ、あれば `DIARY_LOG_GUARD_TAINTED=1` を渡す。ガードは条件 `environment` で拒否し、通知する。これらは runner の運用では設定しないため、あればジョブ側の値が届いている証拠になる。
  3. きっかけの条件(`trigger`)は、環境変数ではなく、runner がジョブのために書いたイベントの内容だけで判定する。`GITHUB_EVENT_PATH` は `realpath` が `eventPathRoot` の直下の `event.json` であることを確かめ、偽のファイルを読ませない。`workflow_run` のキーは `workflow_run` のイベントの内容にだけあり、PR の内容からは作れない。そのため、環境変数の `GITHUB_*` を偽られても、PR などのジョブは `trigger` で拒否される。
  4. **シェルの段階の残るリスク**: runner はフックの `.sh` を bash などのシェルで起動する。ジョブ側の環境変数がフックに届く場合、`BASH_ENV` などはシェルが `job-started.sh` を読む前に評価されるため、1〜3 では防げない(2 で検出して拒否するが、そのときには既に評価されている)。そこで、**runner を登録した直後、ほかのジョブより前に、quickstart.md の V-5 のきっかけ g**(`env:` に `NODE_OPTIONS`、`BASH_ENV`、偽の `GITHUB_*`、`HOME` を書いたワークフロー)で、ジョブ側の値がフックに届かないことを確かめる。届いた証拠(拒否の理由が `environment`、または `/tmp/diary-log-guard-breach*` ができる)があれば、すぐに runner を止めて登録を外し、方式を見直すために人間に相談する(この方式のままでは FR-017 を満たせないため)。V-5 g を終えるまで、ほかの PR のワークフローの承認(FR-019)をしない。
- **確かめていないこと(合わなければ拒否の側に倒れるもの)**:
  - フックの中で `GITHUB_WORKFLOW_REF` が使えること(文書の「既定の環境変数が使える」から判断した)。使えなければ `input` で拒否する。
  - イベントの内容のファイルが `_work/_temp/_github_workflow/event.json` にあること。違えば `input` で拒否する。
  - `workflow_run.path` の正確な形。設定の `ciWorkflow` の既定は `.github/workflows/ci.yml` で、ほかに受け付けるのは `.github/workflows/ci.yml@refs/heads/main` だけにする(data-model.md)。合わなければ `trigger` で拒否する。
  
  どれも quickstart.md の V-1 で必ず気付く。合わなかった場合は、条件を緩めずに作業を止め、`runner-guard.log` の値を添えて人間に相談する。人間が承認した場合に限り、実際に見た値に**完全一致で**合わせる(`ciWorkflow` は上の2つの値のどちらか、`eventPathRoot` は実際のディレクトリ)。正規表現や前方一致で緩めることはしない(監査 L1)。
- **検討した代替案**:
  - ワークフローの中の最初の手順で確かめる: その手順自体がワークフローのファイルにあり、フォークのワークフローでは書き換えられる。FR-017 の「リポジトリではなく本番の Mac に置く」に反する。
  - job completed のフックで後から確かめる: 手順が実行された後になる。
  - runner のラベルを秘密にする: ラベルは `deploy.yml` に書かれて公開される。

## §4 ガードと条件の置き場所

- **決定**:
  - ガードの本体は、リポジトリの `scripts/private/runner-guard.ts` で開発し、単体テストする。**Node の標準のモジュールだけを import し、ほかのファイルに依存しない**(1つのファイルをコピーすれば動く)。
  - 本番の Mac には、運営者がそのファイルを `/usr/local/libexec/diary-log-runner/runner-guard.ts` に**コピーして**置き、`/usr/local/libexec/diary-log-runner/job-started.sh`(環境を空にして、ホームの外の Node の絶対パスでガードを `exec` するシェルスクリプト。§3 の「フックの環境」)をフックに登録する。条件の設定は `/usr/local/etc/diary-log-runner/guard.json` に置く。3つとも所有者を `root:wheel`、権限を `755`(ディレクトリとシェルスクリプト)と `644`(ガードと設定)にする。
  - ガードを更新するのは、運営者がリポジトリの変更の差分を確かめてから、手でコピーし直したときだけにする(手順書)。デプロイ専用のチェックアウトのファイルを直接参照しない。
- **理由**:
  - コピーして置くことで、main にマージされた変更や自動デプロイがガードを書き換えても、本番の Mac の条件は変わらない(FR-017)。
  - `root` の所有にすることで、runner のジョブ(運営者のユーザーの権限で動く)の中から、パスワードなしにガードと設定を書き換えられない(多層の防御)。
  - フックのパスはジョブのログに出るため、ユーザー名を含むホームのディレクトリの下に置かない(FR-021。§9)。
  - TypeScript のまま Node 26 で直接実行する(既存の `scripts/private/*.ts` と同じ)。テストとコピーするファイルが同じになる。
- **検討した代替案**:
  - シェルスクリプトで確かめる: JSON の解釈に `jq` などのツールが要り、単体テストもしにくい。
  - デプロイ専用のチェックアウトのガードを参照する: main にマージされた変更で、条件を確かめる処理が自動で変わる。
  - ホームのディレクトリの下(`~/.config/diary-log/`)に置く: ジョブの権限で書き換えられ、パスがログに出る。

## §5 runner の登録と構成

- **決定**:
  - runner は、このリポジトリにだけ登録する(リポジトリの設定の Actions → Runners)。名前は `diary-log-deploy`、ラベルは `diary-log-deploy` だけにし、`--no-default-labels` で既定のラベル(`self-hosted`、`macOS`、`ARM64`)を付けない。
  - 置き場所は、開発用の作業ディレクトリともデプロイ専用のチェックアウトとも別のディレクトリ(既定 `~/actions-runner-diary-log`)。ジョブの作業の場所はその下の `_work`(FR-004: そこに本番の設定と鍵を置かない)。
  - runner のディレクトリの `.env` に、`ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/libexec/diary-log-runner/job-started.sh` と `DIARY_LOG_DEPLOY_DIR=<デプロイ専用のチェックアウトの絶対パス>` を書く。`.path` に、`node`、`git`、`docker` が見つかる `PATH` を入れる。
  - `./svc.sh install` で LaunchAgent として登録し、運営者がログインしている間だけ動かす。止めるのは `./svc.sh stop`、登録を外すのは `./svc.sh uninstall` の後に `./config.sh remove`(FR-022)。
  - **runner の自動の更新を止める**(登録のオプション `--disableupdate`)。更新は運営者が手で行い、そのたびに V-5 g で確かめる(§17、監査 H1)。
  - 登録で作られる runner の認証情報(`.runner`、`.credentials`、`.credentials_rsaparams`)は runner のディレクトリにだけあり、リポジトリに含めない。権限を `600` にする(FR-011)。
  - 登録の前に、ガードの導入と `.env` の設定を済ませる。**フックが設定されていない状態で runner を動かさない**(手順書の順番)。
- **理由**: FR-011、FR-016、FR-022。既定のラベルを付けないことで、フォークのワークフローがよくある `runs-on: self-hosted` を書いても、この runner にジョブが渡らない(ガードの手前の層)。デプロイのワークフローの手順は、`DIARY_LOG_DEPLOY_DIR` を参照するだけにし、Mac のパスをリポジトリに書かない(FR-021)。
- **検討した代替案**: runner をデプロイ専用のチェックアウトの中に置く: `private:deploy` の `clean` の確認に引っかかり、ジョブの作業の場所が本番の構成と近くなる。

## §6 runner を動かす macOS のユーザー

- **決定**: 本番を動かしている運営者のユーザーで runner を動かす。別の macOS のユーザーは作らない。
- **理由**: `private:deploy` は、運営者のユーザーの Docker Desktop、`~/.config/diary-log/production.env`、鍵、バックアップの設定(rclone、age)を使い、macOS の通知は運営者のログインのセッションに出す。別のユーザーで動かすには、本番の設定と鍵を別のユーザーにも読ませ、Docker のソケットを共有する必要があり、秘密の値の置き場所が増える(憲章 I に対して逆効果)。ガードを通ったジョブで動くのは、運営者が確かめて main にマージしたコードだけで、ADR-0011 の方式でも同じコードが運営者の権限で動いていた。ガードの手前で外部のコードが動かないことが守りの中心であり、ユーザーを分けても、ガードを通ったコードの権限は本番の更新に必要な分から減らせない。
- **検討した代替案**: 別の macOS のユーザーで runner を動かす: 上のとおり、秘密の値の共有が増える。

## §7 使い捨て(ephemeral)の runner

- **決定**: 使わない。通常の(繰り返し使う)runner にする。
- **理由**: 使い捨ての runner は、ジョブごとに登録し直す必要があり、そのためには登録のトークンを発行できる管理者の権限の認証情報を Mac に置くことになる(FR-011 に反する)。この runner はデプロイ専用で、ジョブの作業の場所に残るものはない(チェックアウトのための action を使わない。FR-020)ため、使い捨てにする効果も小さい。
- **検討した代替案**: JIT の設定(`generate-jitconfig` の API): 同じく管理者の権限のトークンが要る。

## §8 GitHub 側の設定

- **決定**: 手順書に、運営者が GitHub で行う次の設定と、確かめる方法を書く(FR-014、FR-019)。
  1. main のブランチの保護: PR を必須、CI の `verify` を必須、強制 push と削除の禁止、管理者にも適用(ADR-0011 から引き継ぐ)。
  2. Settings → Actions → General → 「Fork pull request workflows from outside collaborators」を **Require approval for all external contributors** にする(FR-019)。
  3. 同じ画面の「Workflow permissions」を **Read repository contents and packages permissions** にし、**Allow GitHub Actions to create and approve pull requests** を外す(FR-011、FR-019)。
  4. `deploy.yml` には `permissions: {}` を書き、ジョブの `GITHUB_TOKEN` に権限を与えない(読み取りより狭い。FR-011)。自動デプロイの処理はトークンを使わない(fetch と API は認証なし。§15)。
- **理由**: GitHub 側の設定は、ガードの手前の層として、外部の人のジョブが runner に届く機会を減らす。設定は誤りや変更で外れうるため、ガード(§3)が最後の防御になる。
- **検討した代替案**: 使える action を GitHub の作成したものだけに制限する: CI は `actions/checkout` と `actions/setup-node` だけを使っており、効果はあるが、spec の要件にない(YAGNI)。必要になれば別に扱う。

## §9 公開されるログの最小化(FR-021)

- **決定**:
  - デプロイのワークフローの手順は1つだけにし、`exec 2>/dev/null; cd "${DIARY_LOG_DEPLOY_DIR:?}" && exec node scripts/private/auto-deploy.ts job` を実行する。最初に手順のシェル全体の標準エラーを捨てるため、`cd` の失敗の説明(Mac のパスを含む)も公開されない(監査 M1)。
  - `auto-deploy.ts job` は、標準出力に**1行の要約だけ**を出す(`auto-deploy: deployed <SHA>`、`auto-deploy: skipped (<理由>) <SHA>`、`auto-deploy: failed (<段階>) <SHA>`。contracts/deploy-workflow.md)。判定の詳細、git の出力、`private:deploy` の出力、バックアップの名前は、Mac のログ(`~/Library/Logs/diary-log/auto-deploy.log`)にだけ書く。
  - 想定外の例外は `auto-deploy.ts` の中で受け止め、Mac のログに例外の名前を書き、要約は `failed (deploy)` にする。Node が起動できない場合などは、終了コードだけが GitHub に出る。
  - ガードの公開される出力は `runner-guard: accepted` か `runner-guard: job rejected` だけにする。拒否の理由は Mac のログにだけ書く。`job-started.sh` も最初に標準エラーを捨て、Node の警告や起動の失敗の説明を「Set up runner」に出さない。
  - `job-started.sh` に書く Node の絶対パスは、ホームのディレクトリの外のものにする(ユーザー名を含まないため。監査 L2)。
  - フックのパスは `/usr/local/libexec/...`(ユーザー名を含まない。§4)。runner の名前は `diary-log-deploy`。
  - ジョブのログの「Set up job」には、runner が自動で runner の名前と **Mac のコンピュータの名前(Machine name)** を出す(と理解している)。登録の前に `hostname` を確かめ、ユーザーの名前などの個人の情報を含む場合は、手順書のとおり Mac の名前を一般的な名前に変える。Tailscale のマシンの名前が Mac の名前から自動で付いている場合は、本番の URL が変わらないよう、先に Tailscale の管理画面でマシンの名前を固定する(手順書)。実際に出る内容は quickstart.md の V-13 で、公開されるログを取り込んで確かめる。
- **理由**: 公開リポジトリのワークフローのログは誰でも読める(憲章 III、SC-009)。要約の形を固定し、単体テストで確かめる。
- **検討した代替案**: `private:deploy` の出力をそのまま出す: バックアップの名前、Mac のパス、docker の出力が公開される。`$GITHUB_STEP_SUMMARY` に書く: 同じく公開され、出す内容が増えるだけである。

## §10 ジョブの中の処理(`private:auto-deploy job`)

- **決定**: ADR-0011 の方式の確認の流れ(`check()`)を、**対象のコミットを受け取る**形に改めて使う。
  1. 環境変数 `GITHUB_EVENT_PATH` のファイルから `workflow_run.head_sha`(対象のコミット)を、`GITHUB_RUN_ATTEMPT` から試行の回数を読み、形を確かめる(SHA は40桁の16進数、回数は正の整数)。読めなければ段階 `config` の失敗。読み終えたら、`GITHUB_`、`ACTIONS_`、`RUNNER_` で始まる環境変数を自分のプロセスから消す(§13)。
  2. 状態を読み、一時停止中なら、更新せずに `skipped (paused)` として記録して成功で終わる(FR-009)。
  3. ロックを取る。取れなければ15秒ごとに最大60分待つ(仕様の Edge Cases「後のジョブは前の更新が終わってから判定する」)。待っても取れなければ段階 `lock` の失敗。
  4. `git fetch` で main の先頭を取る。対象のコミットが main の先頭でなければ `skipped (superseded)`。本番の版と同じなら `skipped (up-to-date)`。
  5. 対象のコミットが最後に失敗したコミットと同じ場合: 再実行(試行が2回目以上)なら記録を消してやり直す(§11)。1回目なら `skipped (known-failure)`(通知しない。FR-007)。
  6. 以降は ADR-0011 の方式と同じ: 早送りの確認、CI の結果(GitHub の API。認証なし)、Docker の待ち、`clean`、早送り、新しい版の `deploy.ts` の実行、失敗したら戻す。
- **CI の結果を API でも確かめる理由**: FR-002 は「そのコミットの CI がすべて成功している」ことを求める。`workflow_run` のイベントは1つの実行の結果だけを表し、ガードも `conclusion == 'success'` を確かめるが、同じコミットの CI の実行が複数ある場合を含めて判定するため、既存の `github-ci.ts` をそのまま使う。運営者の `resume` と `retry`(§11、イベントがない)でも同じ判定を使う。API を呼ぶのはジョブと運営者の操作のときだけで、定期的には呼ばない(SC-008)。
- **`resume` の変更**: 再開の操作では、`paused` を `false` にした後、確認を1回行い、CI に成功した main の先頭が本番の版と異なれば更新する(FR-009、US4-2)。定期的な確認がなくなったため、再開の後に誰も確認しないことを防ぐ。
- **検討した代替案**: ジョブの中では対象のコミットを使わず、main の先頭だけで判定する: 古いコミットのジョブが新しいコミットを更新してしまい、そのコミットの CI の結果より前に動くおそれがある。FR-002 の「ジョブのコミットが main の先頭でない場合は更新せずに終わる」に反する。

## §11 やり直し(FR-008)

- **決定**:
  - GitHub の画面での再実行: ジョブの試行の回数(`GITHUB_RUN_ATTEMPT`)が 2 以上で、対象のコミットが最後に失敗したコミットと同じなら、Mac の `retry` と同じく記録を消してから判定する。`rollback` の記録は、本番の版が戻すはずだった版に直っている場合だけ消す(既存の `retry` の規則。監査 M5)。直っていなければ、通知を繰り返さずに `failed (rollback)` で終わる。
  - Mac でのやり直し: 既存の `npm run private:auto-deploy -- retry`。対象は CI に成功した main の先頭。
- **理由**: 再実行だけが試行の回数を増やすため、自動の繰り返しと区別できる(FR-007)。CI を再実行して新しく起きたデプロイのジョブ(試行1回目)では、失敗したコミットの更新を繰り返さない。
- **検討した代替案**: 再実行でも記録を消さない: GitHub の画面でやり直せず、FR-008 に反する。

## §12 失敗と通知の扱いの変更

- **決定**:
  - 自動で再び試されないため、`git fetch` の失敗や GitHub の API に到達できないこと(ADR-0011 では「一時的な失敗」で通知しなかった)を、段階 `network` の失敗として記録し、通知する(FR-013)。結果 `transient` はなくなる。
  - ロックを待っても取れない場合は、段階 `lock` の失敗として記録し、通知する。
  - 段階 `config`(状態のファイルが壊れている、`origin` の URL が受け付けられない形、ジョブのイベントの内容が読めない)は、コミットに結び付けられないため記録せず、ジョブのたびに通知する。定期的な確認がないため、通知の回数はマージの回数を超えない。
  - 失敗したジョブは、GitHub のワークフローの結果も失敗にする(終了コード 1。FR-006)。
- **理由**: FR-006、FR-007、FR-013。SC-004 の「1つのコミットについて通知は1回」は、ジョブは1回のマージで1回だけ起き、試行1回目で失敗の記録があれば通知しないことで守る。
- **GitHub からの通知**: 失敗したワークフローについて、GitHub が運営者にメールなどで知らせる場合がある。内容はワークフローの名前と成否だけで、自動デプロイが出す通知ではない(SC-004 の数に含めない)。

## §13 子のプロセスに渡す環境変数

- **決定**: `job` のサブコマンドは、イベントの内容を読み終えたら、`GITHUB_`、`ACTIONS_`、`RUNNER_` で始まる環境変数を自分のプロセスの環境から消し、その後に起動する `git`、`docker`、`deploy.ts` に渡さない。消す対象を決める関数(`jobEnvKeysToRemove`)を切り出して単体テストする。
- **理由**: runner がジョブに渡す環境変数には、runner の内部の値やトークンが含まれうる。`deploy.ts` とその子(docker)には要らないため、渡さない(最小の権限、憲章 I)。`permissions: {}` で `GITHUB_TOKEN` に権限はないが、多層にする。
- **検討した代替案**: ワークフローの `env:` で消す: ワークフローのファイルに依存し、runner の内部の値は消せない。

## §14 Mac が止まっている間、runner が動いていない間

- **決定**: 特別な処理はしない。ジョブは GitHub 側で runner を待ち、Mac が復帰して runner がつながった時に実行される。待っている間に新しいジョブが来ると、`concurrency` により古いジョブは取り消される(§2)。長く(GitHub の規定で、およそ24時間)runner が現れずにジョブが取り消された場合は、自動では反映されない。運営者は GitHub の画面での再実行か、Mac の `retry` で反映する(手順書)。
- **ログインの直後**: runner の LaunchAgent が先に動き、Docker Desktop がまだ起動していない場合に備えて、既存の Docker の待ち(最大3分)を残す(ADR-0011 から引き継ぐ)。
- **理由**: 仕様の Edge Cases と Assumptions のとおり。

## §15 ADR-0011 の方式から引き継ぐもの(実装済み)

次の決定と実装は、方式 B でもそのまま使う。根拠は旧版の research.md(このファイルの 2026-12-05 の版。git の履歴)と ADR-0011 にある。

| 決定 | 実装 |
|---|---|
| デプロイ専用のチェックアウト(認証なしの HTTPS の別の clone、既定 `~/diary-log-deploy`) | 手順書 |
| `origin` の URL の形の検証(`https://github.com/<owner>/<repo>(.git)`) | `github-ci.ts` の `parseRepoUrl` |
| 自動デプロイが実行する git に、認証情報、askpass、グローバルとシステムの設定を使わせない(`gitInvocation`) | `auto-deploy.ts` |
| 反映するコミットは `git fetch` の結果から決め、API は CI の成否だけに使う | `auto-deploy.ts`、`github-ci.ts` |
| CI の結果の判定(`ci.yml` の `push` の実行がすべて成功) | `github-ci.ts`(contracts/github-ci-status.md) |
| 本番の版はデプロイ専用のチェックアウトの `HEAD`。早送りだけ。失敗したら `git reset --keep` で戻す。戻せなければ `rollback` を記録 | `auto-deploy.ts` |
| 新しい版の `deploy.ts` を子のプロセスで実行し、出力の行を解釈する。時間切れを設けない | `auto-deploy.ts`、`deploy.ts` の `parseDeployOutput` |
| 状態のファイル(`~/.config/diary-log/auto-deploy.json`、600)。書き込みは `updateState` だけで、読み直して1項目だけ変える | `auto-deploy-state.ts` |
| ロック(PID と作成の時刻。古いロックの判定) | `auto-deploy-state.ts` |
| Docker の起動を最大3分待つ | `auto-deploy.ts` |
| macOS の通知(`process.ts` の `notify`)。文言は固定の文字列、段階の名前、検証した SHA だけ | `process.ts` |
| `status`、`pause`、`retry` のサブコマンド | `auto-deploy.ts` |
| 本番の操作と毎時のバックアップのジョブをデプロイ専用のチェックアウトで行う | 手順書 |
| main を守る設定(ブランチの保護)と運用のルール(マージは運営者だけ) | 手順書 |

## §16 やめるもの

- launchd のジョブ `com.diary-log.auto-deploy`(5分ごとの確認とログインの時の確認)と、その雛形 `deploy/private/com.diary-log.auto-deploy.plist`。手順書から登録の手順を消し、既に登録している場合の解除の手順(`launchctl bootout`)を書く(SC-008)。
- 引数なしの `npm run private:auto-deploy`(定期の確認)。引数なしは使い方の誤りとして終了コード 2 にする。
- 結果 `transient` と、一時的な失敗を通知しない扱い(§12)。
- `resume` が確認をしない動作(§10)。

## §17 依存とツール

- **npm の依存**: 加えない。ガードは Node の標準のモジュールだけを使う。
- **新しく本番の Mac に入れるツール**: GitHub Actions の runner(`actions/runner`)。必要な理由は §1。
  - **脆弱性の状況**: GitHub のセキュリティ勧告には、過去に GHSA-2c6m-6gqh-6qg3(CVE-2022-39321、Docker の CLI に渡す環境変数の扱いによるコマンドの注入、High)がある。修正済みの版(2.296.2 など)より新しい版を使い、この機能はコンテナの action、ジョブのコンテナ、サービスのコンテナを使わないため、この種類の問題の影響を受けにくい。2026-12-19 の時点で、導入する版に未修正の既知の脆弱性がないことを、導入の時に `https://github.com/actions/runner/security/advisories` で確かめる手順を手順書に書く。
  - **更新(監査 H1 で改めた)**: runner の**自動の更新を止め**(`--disableupdate`)、運営者が手で更新する。
    - 理由: §3 の「フックの環境」の 4 の前提(ジョブ側の環境変数がフックに届かない)は runner の実装で決まり、V-5 g で確かめるのは「その版の」挙動である。自動の更新は運営者の知らないうちに版を変え、ふだんの `deploy.yml` のジョブ(`env:` を持たない)では変化に気付けないため、確かめた前提が黙って外れ、受け付ける側に倒れうる。手で更新すれば、更新のたびに V-5 g をやり直せる。
    - 手での更新の手順(手順書 7.3): `./svc.sh stop` → 新しい版を GitHub のリリースから取得し、SHA-256 とセキュリティ勧告を確かめる → runner のディレクトリの配布物を置き換える(`.runner`、`.credentials*`、`.env`、`.path`、`_work` は残す)→ `./svc.sh start` → **ほかのジョブより前に V-5 g** → 結果と版を記録する。g で届いた証拠があれば、止めたまま相談する。
    - 脆弱性の修正を知る方法: GitHub で `actions/runner` のリポジトリを Watch し(Releases と Security alerts)、修正の版が出たら上の手順で更新する。
    - 古い版を GitHub が受け付けなくなった場合: runner がつながらず、ジョブは GitHub 側で待ちのまま(または取り消し)になる。本番の Mac では何も動かない安全な側に倒れるため許容し、手順書に「ジョブが待ちのままなら runner の版を確かめ、上の手順で更新する」と書く。
    - 検討した代替案: 自動の更新を残し、V-5 g で確かめた版をガードの条件にする(監査の第2案)。版の調べ方を実際の runner で確かめておらず、仕組みが増えるため採らない(KISS)。
  - **導入の確かめ**: runner の配布物は GitHub のリリースから取得し、リリースのページに示された SHA-256 で確かめる(GitHub の登録の画面の手順のとおり)。
- **ホストの既存のツール**: git、Docker Desktop、`osascript`、Node 26。

## §18 残るリスク

ADR-0012 の「影響」に記録する。

- 運営者の GitHub のアカウントが乗っ取られた場合、main へのマージやリポジトリの設定の変更で、本番の Mac でコードを動かせる(ADR-0011 でも同じ)。ガードの条件は Mac にあるため、リポジトリの設定を変えても、ガードは緩まない。
- エージェントは運営者の GitHub の認証情報を使うため、技術的にはマージでき、ブランチの保護や FR-019 の設定も変えられる(spec の Clarifications、Q1: a で運用のルールで受け入れる)。
- ガードを通ったジョブ(main にマージされた `deploy.yml` の手順)は、運営者の権限で動き、runner の `.env` を書き換えてフックを外すこともできる。これは「main にマージされたコードは運営者の権限で動く」という ADR-0011 からの前提と同じで、`deploy.yml` の変更を特に注意して確かめる運用のルールで守る(FR-014)。
- runner のソフトウェア自体の脆弱性、GitHub 自体の侵害。自動の更新を止めるため、修正の版を入れるまでの間は古い版のまま動く。`actions/runner` の Watch で修正を知り、§17 の手順で手で更新する。疑わしいときは止めて登録を外す(FR-022)。
- フックの中で使える環境変数、イベントの内容の場所と形(§3 の「確かめていないこと」)。ガードは安全な側に倒れるため、誤って受け付けることはなく、誤って拒否する場合は V-1 で気付く。
- **フックがジョブ側の環境変数を受け取る場合のシェルの段階(§3 の「フックの環境」の 4)**。Node の段階は `env -i` で防ぎ、偽の `GITHUB_*` はイベントの内容の確認で防ぐが、`BASH_ENV` などシェルが `job-started.sh` より前に評価するものは防げない。この前提だけは外れると受け付ける側に倒れるため、runner の登録の直後に V-5 g で確かめ、届いていれば runner を止めて相談する。runner の自動の更新を止め(§5、§17)、運営者が手で更新、入れ直したときに必ず V-5 g をやり直す(runner の更新で挙動が変わりうるため)。これにより、ジョブを受け付けるのは V-5 g で確かめた版の runner だけになる(監査 H1)。
- 公開されるログに Mac の名前が出る(§9)。登録の前の確認と V-13 で扱う。
