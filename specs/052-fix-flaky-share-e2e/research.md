# Research: 共有ダイアログの E2E(FR-020)の不安定さの確認

**Feature**: `052-fix-flaky-share-e2e` | **Date**: 2026-12-29

spec の「概要」(失敗した run 49455789268 が 044 より前の main から分かれ、5 秒の上限で落ちたこと、044 の後の CI 46 回で失敗が 0 件だったこと)は確定した事実として扱い、ここでは繰り返さない。

## §1 CI で対象テストを 50 回以上繰り返す方法

- **Decision**: フィーチャーブランチ `052-fix-flaky-share-e2e` に、**一時的な測定用のワークフロー** `.github/workflows/e2e-repeat-052.yml` を加える。
  - トリガーは `push: branches: [052-fix-flaky-share-e2e]` と `paths: [.github/workflows/e2e-repeat-052.yml, e2e/**, apps/**, packages/**, playwright.config.ts]` だけ(ワークフロー・テスト・アプリを変えた push で動き、直した後の確認(SC-002)にも同じワークフローを使える。文書だけの push では動かない)。
  - ジョブは、`ci.yml` の `e2e` ジョブと同じ `runs-on`・service container(PostgreSQL 18・Mailpit)・環境変数・手順(鍵の生成、`npm ci`、証明書、`.env`、`db:migrate`、`playwright install --with-deps`)を写す。
  - matrix を `run: [1, 2, 3, 4, 5, 6]` の 6 台にし、各台で `npm run test:e2e -- e2e/diary-share.spec.ts --project=chromium --repeat-each=10 --reporter=list,json` を実行する。対象テストは 6 × 10 = **60 回**(FR-001 の 50 回以上)。
  - `playwright.config.ts` は変えない。CI(`CI=true`)の設定のまま、`workers: 2`・`fullyParallel`・`retries: 0`・`expect.timeout` 15 秒・`trace: 'retain-on-failure'` が効く(FR-002)。
  - main にはマージしない。測定が終わったら(再現して直した場合は、直した後の確認が終わったら)削除するコミットを足し、PR の差分に残さない。
- **Rationale**:
  - **ブランチを分けない**: 1 Issue 1 ブランチの規則に合う。フィーチャーブランチのコードは main(`60637bf`)に文書を足しただけで、アプリとテストは main と同じ(「今の main の状態」を測れる)。測るコミットの SHA を記録に残す。
  - **push トリガー**: 新しいワークフローは、そのブランチへの push で動く。`workflow_dispatch` は既定のブランチ(main)にファイルがないと使えないため選べない。
  - **ファイル全体を繰り返す**: 対象テストだけ(`--grep`)を繰り返すより、同じファイルの他の 28 件(プレビューの生成を待つ FR-021 などを含む)が 2 worker で同時に動き、通常の CI に近い負荷になる。044 §11 では、遅れは新しい DB で少数のテストを `--repeat-each=8` しただけで再現しており、全件の負荷は必要ない。spec の Edge Cases(同じ待ち方をする別のテスト)の様子も同時に見られる。
  - **6 台**: 通常の CI と同じ台数。1 台あたり 290 件・2 worker で、1 回の実行が 20 分程度に収まる(§2)。
  - **実行の単位を台で分ける**: 1 台で 60 回にすると、開発サーバーの起動直後の状態(Vite の最初の変換など)が 1 回しか起きない。6 台にすると、起動直後を含む条件が 6 回現れる。
- **Alternatives considered**:
  - `ci.yml` の `e2e` ジョブに繰り返しの設定を足す: main に残る設定項目が増え(憲章 VI)、`scripts/tests/workflows.test.ts` の C2 の構成の規則にも触れる。却下。
  - 通常の CI を 50 回以上再実行する(`gh run rerun`): 1 回で全件(約 2000 件・6 台)を実行するため、50 回で数十時間分の実行環境を使う。対象テストの回数あたりの費用が大きすぎる。却下。ただし、044 の後の通常の CI 46 回(全件の負荷の下で失敗 0 件)は、補助の根拠として記録に含める。
  - 作業用の別ブランチ(`052-repeat-*`)で実行する: main にマージしない点は同じだが、1 Issue 1 ブランチの規則から外れる。今回のブランチで十分なため却下。
  - 対象テストだけを `--grep` で 60 回: 負荷が通常の CI より軽く、再現しなかったときの根拠が弱い。却下。
  - 手元で繰り返す: FR-002 で禁止。

## §2 実行時間の見積もり

- 1 台の準備(`npm ci`・`playwright install --with-deps`・証明書・`webServer` の起動と本番用のビルド)は、通常の CI の `e2e` ジョブと同じで 5〜7 分。
- `diary-share.spec.ts` の 29 件 × 10 回 = 290 件を 2 worker で実行する。1 件あたり数秒のため、10〜15 分程度と見込む。
- 合計で 1 回の実行が 20 分程度。直した後の確認(SC-002)を含めても 2 回分。実測を `measurements.md` に書く。

## §3 対象テストの結果の数え方

- **Decision**: 各台のログの `list` レポーターの最後の要約(`N failed` と、失敗したテストの `[chromium] › diary-share.spec.ts:256:3 › … (FR-020)` の行。`--repeat-each` の何回目かは `(retry/repeat)` の表示または行の数で分かる)から、対象テストの失敗件数を数える。全体の件数は、既存の `node scripts/e2e-report.ts` の出力(プロジェクトごとの `expected`・`unexpected`)で確かめる。
- **Rationale**: 既存の仕組み(`--reporter=list,json` と `scripts/e2e-report.ts`)をそのまま使い、新しいスクリプトを書かない(憲章 VI)。`e2e-report.ts` は件数とテストの名前しか出さないため、要約に秘密情報が入らない。実行回数は、`diary-share.spec.ts` の chromium の件数(`npx playwright test e2e/diary-share.spec.ts --project=chromium --list` で数える。2026-12-29 時点で 29)× 10 × 6 と、6 台の `expected + unexpected + flaky + skipped` の合計が一致することで確かめる(どれかの台の準備が失敗して回数が足りない場合を見落とさない)。
- **Alternatives considered**: 対象テスト別の件数を出すスクリプトを足す: 一時的な測定のためだけのコードで、YAGNI。却下。

## §4 トレースの保存(FR-004・FR-010〜012)

- **Decision**: **保存する。ただし測定用のワークフローでだけ、失敗したテストのトレースだけ、保存期間 3 日**。
  - 手順: `if: failure()` の手順で `actions/upload-artifact@v7` を使い、`path: test-results/**/trace.zip`、`retention-days: 3`、`name: trace-run-${{ matrix.run }}` とする。
  - `playwright.config.ts` の `trace: 'retain-on-failure'` により、`test-results/` に残るのは失敗したテストの `trace.zip` だけ(成功したテストのトレースは消える)。
  - 記録を書いた後、保存したアーティファクトを削除する(3 日を待たない)。削除できなかった場合も 3 日で消える。
  - 通常の `ci.yml` は変えない(045 contracts/ci-workflow.md C4「アーティファクトをアップロードしない」と `workflows.test.ts` の C4 を保つ)。
- **Rationale**:
  - spec の概要 5 のとおり、今の CI はトレースを記録するが実行環境の外に出さないため、失敗しても原因(FR-003)を確かめられない。再現した 1 件を無駄にしないため、測定の時点から保存しておく。
  - 失敗が 0 件なら、アップロードの手順は動かず、何も保存されない(FR-012 の「失敗したテストのものだけ」)。
  - 3 日は、測定の結果を見て原因を記録するのに足りる最短の目安(FR-012 の「数日程度」)。
- **依存の確認(新しい Action)**: `actions/upload-artifact` は GitHub 公式の Action。最新は v7.0.2(2026-10-07 公開)。リポジトリのセキュリティアドバイザリーの公表は 0 件(2026-12-29 に `gh api repos/actions/upload-artifact/security-advisories` で確認)。既存の `actions/checkout@v5`・`actions/setup-node@v5` と同じく、メジャー版のタグで指定する。実行時依存・npm の依存ではないため、`npm audit` の対象は変わらない。main に残らないため、ADR は不要(§7)。
- **Alternatives considered**:
  - 保存しない: 失敗しても原因が分からず、FR-003 を満たせない(再度の測定が必要になる)。却下。
  - `ci.yml` に保存の手順を足す: すべての PR の失敗のトレースが公開され続け、045 C4 と FR-012(必要なときだけ)に反する。却下。
  - `test-results/` 全体を保存する: JSON レポート(エラーの本文・標準出力を含む)まで公開される。トレースの確認には `trace.zip` だけで足りる。却下。
  - HTML レポート(`playwright-report/`)を保存する: トレースの内容を含み、重複する。却下。

## §5 トレースに入るもの・入らないもの(FR-010・FR-011)

- **入る**: ブラウザーの画面(DOM のスナップショット・スクリーンキャスト)、Playwright の操作の記録、ブラウザーの通信(`https://localhost:5173` の要求・応答の本文とヘッダー。テスト用セッションの Cookie を含む)、テストのソースの該当行。すべて `e2e/helpers/seed-session.ts` が作る架空のデータ(`uniqueHandle` のハンドル、`@example.com`、固定の文章 `BODY`)と、そのテスト用のセッション。
- **入らない**: プロセスの環境変数、`.env`(`DATA_ENCRYPTION_KEYS`・`HMAC_SECRET` はサーバーの側でだけ使う)、API サーバー・開発サーバーのログ、`GITHUB_TOKEN`(ブラウザーに渡らない。さらに `persist-credentials: false` で `.git/config` にも残さない)。
- **確かめ方**: 保存したトレースを `npx playwright show-trace` で開き、通信の記録と画面に、架空の利用者と固定の文章以外がないこと、`DATA_ENCRYPTION_KEYS`・`HMAC_SECRET`・`ghs_`/`github_pat_` の文字列がないことを確かめる(quickstart.md Q3)。失敗が 0 件で保存されなかった場合は、「保存なし」と記録する。

## §6 再現が 0 件の場合の tasks の範囲

- **Decision**: 「測る・記録する・後始末する」だけで足りる。具体的には、(1) 測定用のワークフローを足して push する、(2) 結果を `measurements.md` に記録し、FR-005 の判定と根拠を書く、(3) ワークフローを削除し、main との差分が `specs/052-*/` だけであることを確かめる。
- **Rationale**: FR-005 は「コードを変えずに閉じる」と定め、SC-002 は「再現しなかった場合は SC-001 の実行がこれを兼ねる」としている。US2 の受け入れ条件 2〜4(テストの内容・待ち方・不具合の再現テスト)は、コードを変えないため、変更前と同じであることで満たされる。US2-5(全件で新しい失敗がない)は、main に残る変更が文書だけなので、PR の通常の CI の結果で確かめる。
- **再現した場合**: 原因が分かるまで直し方を決められないため、tasks では「原因に応じて直す」タスクを条件付きで置き、具体化は原因の記録の後に行う(FR-009 と矛盾しない)。

## §7 ADR の要否

- main に残る変更は、再現しなければ文書だけ。測定用のワークフローとアーティファクトの扱いは一時的で、main の CI の方針(045 C4)は変えない。技術スタック・実行時依存・保存形式・セキュリティの判断の変更に当たらないため、ADR は不要と判断する。
- 再現してアプリを直す場合に、セキュリティに関わる設計の変更が必要になったときは、その時点で ADR の要否を見直す。
