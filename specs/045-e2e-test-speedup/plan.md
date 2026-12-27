# Implementation Plan: E2E テストの実行時間を短縮する

**Branch**: `045-e2e-test-speedup` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/045-e2e-test-speedup/spec.md`

## Summary

CI の所要時間（中央値 50.2 分）を 15 分以下にし（SC-001）、手元の E2E の全体も短くする（SC-004）。テスト・ブラウザー・期待値は減らさない。

方針は次の 3 つ。

1. **同時実行**: Playwright を `fullyParallel: true` にし、1 台のマシンの中で複数の worker を使う（CI は 2、手元は Playwright の既定（論理コア数の半分））。
2. **ジョブ分割**: CI の E2E を `--shard` で **6 台の実行環境**に分ける（4 台で始め、実測により 6 台にした。§見積もりの「実測と台数の判断」）。E2E 以外（`npm run verify`）は別のジョブで同時に進める。必須チェック `verify` は、全ジョブの結果を集約するジョブとして残す。E2E が 1 件でも失敗すれば `verify` と `CI` は失敗になる（FR-005）。
3. **干渉の解消**: 1 台のマシンの中で同時に動くテストが共有するもののうち、干渉しうるのは **IP 単位の回数制限**（`rate_limits` の表）だけだった（research.md §3）。性能の測定（FR-007）とあわせて、**PostgreSQL の advisory lock** を使う Playwright の自動 fixture で排他する。
   - 性能の測定は、そのマシンの他のテストが止まっている間に、1 本だけで実行する（排他ロック）。
   - IP の回数制限を使うテスト同士は、順に実行する。

アプリのコードは変えない（FR-009）。新しい依存は加えない（`pg` は E2E の補助ですでに使っている）。

**見積もり**: 4 台の見積もりは約 11.5 分（悪い場合 約 14 分）だった。実測では 4 台で 14.6 分、6 台で 10.5 分（いずれも成功した実行）。6 台を採用する（§見積もり）。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js 26（`.nvmrc`）

**Primary Dependencies**: `@playwright/test` ^1.65（既存）、`pg`（既存。E2E の補助 `e2e/helpers/seed-session.ts` で使用）。追加なし

**Storage**: PostgreSQL 18（テスト用。CI はジョブごとの service container、手元は `compose.yaml`）。スキーマの変更なし

**Testing**: Playwright（E2E、4 プロジェクト: chromium・firefox・webkit・mobile-360）、Vitest（対象外）

**Target Platform**: GitHub Actions `ubuntu-latest`（公開リポジトリの標準の実行環境。4 vCPU / 16 GB）、開発者の手元（macOS など）

**Project Type**: Web アプリ（`apps/web`・`apps/server`・`packages/shared` のモノレポ）。この Feature の変更はテストと CI の設定だけ

**Performance Goals**: 同じコードの CI を最大 3 回実行し、1 回以上が成功し、その成功した実行の所要時間が 15 分以下（SC-001・SC-003、2026-12-26 の spec の変更）。手元は同じ端末で短縮前より短い（3 回ずつの中央値）。手元の合格の条件（3 回とも、または 3 回のうち 1 回以上）は未確定（人間に確認中）

**Constraints**: テストの削除・skip・retries・期待値と性能の上限の変更・プロジェクトの除外・一部だけの実行をしない（FR-003）。待ち時間の上限 15 秒を変えない。アプリのコードを変えない（FR-009）。CI のアーティファクトを公開しない（FR-011）。`deploy.yml` を変えない

**Scale/Scope**: spec 32 ファイル（`e2e/*.spec.ts`）、4 プロジェクトで 2032 件（合格 1814・省略 218）。テストの所要時間の合計 50.6 分（2026-12-25 の CI の記録から集計。research.md §1）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 確認 | 結果 |
|---|---|---|
| I. セキュリティ最優先 | 下の「扱うデータ・想定される脅威・対策」を設けた。秘密情報をリポジトリに含めない。鍵はジョブごとに実行のたびに生成する。アーティファクトを公開しない。`permissions: contents: read` を保つ。E2E の失敗時に自動デプロイが動かない関係を保つ | ✅ |
| II. データの最小化 | テスト用のデータだけを扱う。計測の記録に日記の内容・メールアドレスを含めない。新しい個人情報なし | ✅ |
| III. プライバシー | 外部サービスへ送るものはない。件数の要約（`$GITHUB_STEP_SUMMARY`）には件数だけを書く | ✅ |
| IV. データの保全 | 保存形式の変更なし | ✅（対象外） |
| V. TDD | テストの削除・無効化・期待値の緩和をしない。書き方を変えたテスト（import の変更、`test.use` の追加、ID の生成）は理由を記録する。不具合を検出できることを確かめる（US2-4） | ✅ |
| VI. シンプルさ | 実行時依存・開発時依存の追加なし。新しい GitHub Action も加えない。排他は 1 つの fixture にまとめる。ジョブは 3 種類（`checks`・`e2e`・`verify`） | ✅ |
| VII. DRY | ロックのキーと排他の規則は `e2e/helpers/test.ts` の 1 か所で定義する。CI の環境変数は workflow の `env` に 1 回だけ書く。service container の定義の重複は YAML のアンカーで解消する（使えない場合は、重複の理由を ci.yml に書く） | ✅ |
| VIII. 明示的なエラー処理 | ロックを待つ時間に上限を設け、取れなければテストを失敗させる。集約ジョブは、どれかのジョブが成功以外なら失敗させる | ✅ |
| Web プラットフォーム要件 | 4 プロジェクトをすべて実行する | ✅ |
| 開発ワークフロー（ADR） | 技術スタック・実行時依存・保存形式・セキュリティの判断に当たる変更はない。ADR は不要と判断する（research.md §9） | ✅ |

違反なし。Complexity Tracking は空。

**Phase 1 の後の再確認**: contracts/・data-model.md・quickstart.md を作った後も、上の判定は変わらない。✅

## 扱うデータ・想定される脅威・対策（憲章 I）

### 扱うデータ

- E2E がテストのたびに作るテスト用のデータ（一意の ID の利用者、日記、セッション、Mailpit に届くテスト用のメール）。テスト用の DB と Mailpit の中だけにあり、実行環境とともに消える。
- CI の実行の記録（実行の ID、所要時間、件数）。`specs/045-e2e-test-speedup/measurements.md` に書く。
- 手元の計測では、端末の CPU のコア数とメモリーの量だけを記録する（SC-004）。端末を特定できる名前は書かない。

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|---|---|
| T1 | ジョブを分けた結果、E2E の一部のジョブが失敗しても `CI` が成功扱いになり、main への push で本番に自動デプロイされる | `CI` の結論は、ジョブが 1 つでも失敗・取り消しになれば `success` にならない（GitHub Actions の仕様）。加えて、必須チェック `verify` を集約ジョブにし、`needs` の結果がすべて `success` でなければ失敗させる。`if: always()` で、前段の失敗時にも必ず実行する（contracts/ci-workflow.md C3）。`scripts/tests/workflows.test.ts` の構成のテストと、集約の手順の手元での確認で確かめる（quickstart.md Q5。失敗するコミットは push しない） |
| T2 | 失敗時のトレース・JSON レポートが公開され、テスト用セッションの Cookie や通信の内容が漏れる | アーティファクトのアップロードを加えない（FR-011）。JSON レポートは実行環境の中だけで読み、ジョブの要約には件数だけを書く（contracts/e2e-runner.md R4） |
| T3 | CI の変更で秘密情報をリポジトリに入れる、または鍵を使い回す | 鍵はこれまでどおり各ジョブで `openssl rand` により生成する。ジョブの間で鍵を受け渡さない（各ジョブは自分の DB を使うため不要） |
| T4 | 新しい依存・Action によるサプライチェーンの危険 | 追加しない。使う Action は既存の `actions/checkout@v5`・`actions/setup-node@v5` だけ |
| T5 | ロックのための DB 接続が、テスト用でない DB を指す | 接続先は、既存の `seed-session.ts` と同じ `.env` の `DATABASE_URL`（テスト用の DB）だけ。advisory lock はデータを読み書きしない |
| T6 | `pull_request` の権限が広がる | `permissions: contents: read` をそのまま保つ。新しいジョブにも追加の権限を与えない |

## 設計

### 1. 作業の順序（Spec Lead からの依頼への回答）

| 段階 | 内容 | 理由 |
|---|---|---|
| 0 | 短縮前の計測（手元 3 回）と件数の記録。CI の基準は spec の 10 回と、2026-12-25 の実行の件数 | 変更の前でないと短縮前を測れない（SC-004、FR-010） |
| 1 | **干渉の解消**（`workers: 1` のまま）: 排他の fixture、全 spec の import の切り替え、性能の測定と IP の回数制限のテストへの指定、ID の衝突の防止 | 1 本ずつの実行のままなら、入れても結果は変わらない。先に入れておけば、同時実行を始めたときに新しい失敗の原因を絞りやすい |
| 2 | **並列化**: `fullyParallel: true`、`workers`（CI 2・手元の既定）。手元で繰り返し実行し、新しく出た失敗を直す（FR-008） | 干渉の対策があるうえで同時実行を始める |
| 3 | **ジョブ分割**: `checks`・`e2e`（4 shard で始め、実測で 6 shard）・`verify`（集約）。件数の集計 | 1 台で同時実行が安定してから、複数台に分ける。分けると失敗の切り分けが難しくなるため最後にする |
| 4 | 計測: CI を同じコードで最大 3 回（1 回以上が成功し、その所要時間が 15 分以下）。手元 3 回（合格の条件は未確定） | SC-001・SC-003・SC-004 |
| 5 | 文書（README）と記録の仕上げ | FR-010・FR-012 |

### 2. 1 台の中の同時実行（`playwright.config.ts`）

- `fullyParallel: true`: ファイルの中のテストも別の worker に配る。shard への配分が、ファイルの単位（最大 1.56 分の塊）からテストの単位（最大約 10 秒）になり、偏りが小さくなる（research.md §2）。
- `workers: process.env.CI ? 2 : undefined`。CI の 4 vCPU には、開発サーバー（Vite と API）、PostgreSQL、Mailpit も載るため 2 にする。手元は Playwright の既定（論理コア数の半分）とし、端末に合わせて `--workers` で変えられる（Playwright の標準の機能）。
- `trace: process.env.CI ? 'retain-on-failure' : 'off'`（2026-12-27 に追加。人間の決定）。手元（macOS）では、全テストで trace を記録すると、WebKit の画面の画像の記録が WindowServer に集中し、WindowServer が止まる（研究の記録は research.md §10）。止まると、ログインのセッションごと Docker・名前解決・Multica への接続が使えなくなる。CI（Linux）には WindowServer がないため、今までどおり `retain-on-failure` とする。手元で失敗を調べるときは、`npm run test:e2e -- --trace=retain-on-failure` で一時的に記録できる。
- `retries: 0`、`expect.timeout: 15_000`、プロジェクトの定義、`webServer` は変えない。

### 3. 干渉の解消（`e2e/helpers/test.ts`）

research.md §3 の調査で、同時に動くテストが共有するものを分類した。

| 共有するもの | 同時実行で干渉するか | 対応 |
|---|---|---|
| DB の利用者・日記・フォロー・セッション | しない。テストごとに一意の ID の利用者を作り、一覧・検索・「みんなの日記」はすべて閲覧者のフォローの関係で絞られる（`viewableOwnerCondition`） | ID の衝突の確率を下げる（§3.3） |
| DB の `rate_limits`（IP 単位の回数制限） | **する**。全テストが同じ IP（localhost）からアクセスする。パスワードでのログインは IP ごとに 1 分 5 回 | IP の回数制限のロック（§3.2） |
| Mailpit | しない。宛先（一意のメールアドレス）と送信時刻で検索し、全件の削除もしていない | なし |
| 公開の日記の一覧 | しない。「みんなの日記」・検索・カレンダーの印は、承認済みのフォローの相手だけを含む | なし |
| 時刻の固定（`page.clock`） | しない。ブラウザーのコンテキストの中だけの時計で、サーバーや他のテストの時刻を変えない | なし |
| マシンの CPU（性能の測定） | **する**。他のテストの負荷で、測る値が変わる | 性能の測定の排他ロック（§3.1） |

#### 3.1 性能の測定の排他（FR-007）

- PostgreSQL の advisory lock を、読み手・書き手のロックとして使う。
  - 通常のテスト: 共有ロック（`pg_advisory_lock_shared`）を、テストの間だけ持つ。
  - 性能の測定（`e2e/performance.spec.ts`）: 排他ロック（`pg_advisory_lock`）を持つ。そのマシンで実行中の他のテストが終わるまで待ち、測定中は他のテストを始めさせない。
- PostgreSQL は、待っている排他ロックの後から来た共有ロックを先に通さないため、性能の測定が待たされ続けることはない（research.md §4）。
- これで、性能の測定は短縮前と同じ「そのマシンでテストが 1 本だけ動いている」条件で測れる。開発サーバーと本番用の画面の配信は、短縮前と同じく起動したままである。
- CI では DB がジョブごとに別なので、ロックの範囲は 1 台の実行環境の中になる。他の shard は別のマシンなので、測定に負荷をかけない。
- **worker の準備の扱い（監査 M2）**: テストごとの fixture のロックは、worker ごとに 1 回だけ行う準備（worker のプロセスの起動、ブラウザーの起動）を覆わない。worker は、担当するプロジェクトが変わるときと、テストが失敗した後に起動し直される。
  - **対策**: worker 単位の `browser` の fixture を `e2e/helpers/test.ts` で上書きし、ブラウザーの起動（`playwright[browserName].launch()`。Playwright の組み込みの fixture と同じ呼び出しで、起動の設定は組み込みの `_browserOptions` がそのまま使われる）を、実行のロックの共有ロックを持ったまま行う。起動が終わったらロックを外す。これで、性能の測定の間にブラウザーが起動することはなくなる。ブラウザーの起動は、準備のうち最も重い処理（Chromium・Firefox・WebKit のプロセスの起動）である。
  - **残る危険**: worker のプロセス（Node.js）の起動と、テストのファイルの読み込みは覆わない。Playwright の外の処理で、ロックを取る場所がないためである。これは受け入れる。根拠は次のとおり。
    - 頻度: 1 台の 2 worker のうち、もう一方の worker が起動し直すのは、プロジェクトが変わるときと失敗の後だけである。1 台の実行（約 8 分）の中で数回である。
    - 重さ: Node.js のプロセスの起動と TypeScript のファイルの読み込みで、4 vCPU のうち 1 つを 1 秒前後使う。ブラウザーの起動（数百 MB のプロセス、複数のコア）よりはるかに軽い。
    - 上限に対する余裕: 性能の測定の上限は 1〜10 秒で、いずれも画面の表示や API の応答を待つ区間である。他の 3 vCPU が空いているため、1 つのコアを 1 秒前後使われても、上限を超えるほど遅くなるとは見込まない。
    - 検出: 性能の測定が上限を超えて失敗した場合は、FR-008 の「新しく起きた失敗」として扱う。原因が worker の起動と重なったことだと分かった場合は、この残る危険を見直す（目標と上限は変えない）。

#### 3.2 IP の回数制限を使うテストの排他

- 対象: 画面からの登録・ログイン・復旧を行うテスト（`e2e/auth.spec.ts` の全体、`e2e/accessibility.spec.ts` のパスワードでのログインの 1 件）。対象の決め方は research.md §3.2。
- これらのテストは、共有ロックに加えて、IP の回数制限用の別のキーの排他ロックを持つ。ロックを取った後に、既存の `resetRateLimits()` で回数を消す。
- 回数を消すと、同時に動く他のテストの利用者ごとの回数も消える。回数が減る方向にしか働かず、回数制限に達することを確かめる E2E はないため、他のテストの結果は変わらない（research.md §3.2）。

#### 3.3 利用者の ID の衝突の防止

- `uniqueHandle` の末尾の乱数（0〜999）を、`node:crypto` による 4 文字（36^4 通り）に変える。ID の規則（`^[a-z0-9_]{3,20}$`）に収まる（最長 6 文字の接頭辞 + `_` + 時刻 8 文字 + 4 文字 = 19 文字）。
- 理由: 同時実行では、同じ接頭辞の ID を同じミリ秒に作ることがある。今の 1/1000 の確率では、1 回の実行で約 2000 件を動かすと衝突しうる。

#### 3.4 fixture の形

- `e2e/helpers/test.ts` が、Playwright の `test` を拡張した `test` と `expect` を書き出す。全 spec の `import { test, expect } from '@playwright/test'` を、ここからの import に変える（型の import はそのまま）。
- 自動の fixture（`auto: true`）が、テストごとにロックを取り、終わったら外す。DB の接続は worker ごとに 1 本。
- テストは `test.use({ exclusive: 'performance' })` や `test.use({ exclusive: 'ip-rate-limit' })` で指定する（contracts/e2e-runner.md R2）。
- ロックを待つ時間は、テストの制限時間とは別に上限を設け（fixture の `timeout`）、取れなければ理由の分かるメッセージで失敗させる（憲章 VIII、026 FR-008）。

### 4. CI のジョブ分割（`.github/workflows/ci.yml`）

```mermaid
flowchart LR
  push["push / pull_request"] --> checks["checks<br/>npm run verify"]
  push --> e2e1["e2e (1/6)"]
  push --> e2eN["e2e (2/6 … 5/6)"]
  push --> e2e6["e2e (6/6)"]
  checks --> verify["verify（集約・必須チェック）"]
  e2e1 --> verify
  e2eN --> verify
  e2e6 --> verify
  verify -. "workflow_run: CI success" .-> deploy["deploy.yml（変更しない）"]
```

- **`checks`**: 今の `verify` のうち、E2E 以外の手順（鍵の生成、`npm ci`、証明書、`.env`、`db:migrate`、`npm run verify`）。
- **`e2e`**: `strategy.matrix.shard: [1, 2, 3, 4, 5, 6]`、`fail-fast: false`（失敗をすべて表示するため）。各ジョブは自分の PostgreSQL と Mailpit を持ち、鍵を生成し、`npm run test:e2e -- --shard=N/6` を実行する（分母は `E2E_SHARD_TOTAL` に 1 回だけ書く）。終わったら、プロジェクトごとの件数をジョブの要約に書く（`if: always()`）。
- **`verify`**: `needs: [checks, e2e]`、`if: always()`。前段のすべてが `success` のときだけ成功する。job id `verify` は、main の保護規則の必須チェック（`verify`）と同じ名前で残す。
- 3 種類のジョブに共通の環境変数は、workflow の `env` に 1 回だけ書く。service container の定義は 2 か所（`checks`・`e2e`）に要るため、YAML のアンカーでまとめる。
- `deploy.yml` は変えない。`workflow_run` は `CI` の結論が `success` のときだけ動く。

### 5. 件数の集計と排他の確認（FR-010、SC-002、US1-2、FR-007）

- `e2e` の各ジョブで、`--reporter=list,json` により JSON レポートを実行環境の中に書き、`scripts/e2e-report.ts` がプロジェクトごとの件数（合格・失敗・省略・不安定）を、ログとジョブの要約に出す。
- 同じスクリプトが、排他を指定したテスト（fixture が、ロックを持っていた区間と `exclusive` の指定を注記としてレポートに残す）の区間に、他のテストの区間が重なっていないことを確かめ、重なりがあれば失敗する。性能の測定が他のテストの負荷を受けていないことを、CI の毎回の実行で確かめられる（FR-007）。
- 手元でも同じスクリプトで、全体の件数を出せる。短縮前と短縮後の比較は `measurements.md` に書く（data-model.md）。

### 6. 手元（US3、FR-012）

- コマンドは `npm run test:e2e` のまま（1 つのコマンドで全体を実行できる）。
- 同時実行は Playwright の既定の worker 数で自動的に有効になる。手順は増えない。README に、同時に実行すること、`--workers` で数を変えられること、性能の測定は他のテストを止めて測ることを書く。

## 見積もり（SC-001）

基準: 2026-12-25 の成功した CI（`51742842053`）の記録。テストの所要時間の合計 50.6 分、E2E 以外の準備は約 70 秒（コンテナ 20 秒、`npm ci` 4 秒、証明書 9 秒、ブラウザーの導入 30 秒）、`npm run verify` は 146〜225 秒（research.md §1）。

| 項目 | 値 | 根拠 |
|---|---|---|
| 1 台あたりのテストの時間（直列の場合） | 50.6 ÷ 4 = 12.7 分 | テストの単位で均等に配る |
| 2 worker の効果 | ÷ 1.6 → 7.9 分 | 4 vCPU に開発サーバーと DB が同居するため、2 倍にはならないと見る |
| shard の偏りと、ロックによる待ち | × 1.15 → 9.1 分 | テストの単位の配分（最長 約 10 秒）。性能の測定（約 33 秒）と認証（約 2 分を 4 shard に分散）の排他 |
| ジョブの準備（コンテナ、`npm ci`、証明書、ブラウザー、開発サーバーと本番用の画面の起動） | + 約 2 分 | 上の記録 + 本番用のビルドと起動 |
| 集約ジョブ（`verify`）の起動と実行 | + 約 0.5 分 | |
| **合計（中央値の見込み）** | **約 11.5 分** | `checks`（約 5 分）は E2E と同時に進むため、合計に入らない |
| 悪い場合（実行環境の混雑。基準の最大 ÷ 中央値 = 1.25 倍） | 約 14 分 | |

- 上の表は 4 台の見積もりである。届かない見込みの要因は、(a) 2 worker の効果が 1.3 倍以下（CPU の取り合い）、(b) 実行環境の割り当ての待ち（他の PR の CI と同時に動く場合。無料の上限は同時 20 ジョブ）だった。

### 実測と台数の判断（2026-12-26 更新）

- 実測（Implementer の記録。`measurements.md`）:
  - 4 台（`508a39c`）: 成功 1 回、14.6 分。shard ごとの E2E の時間の偏りが大きかった（8.1〜13.0 分）。
  - 6 台（`3b9eb7e`）: 成功した実行は 10.5 分。E2E 以外のジョブが失敗した回でも、E2E は 9.9 分で終わった。
- 当初の計画では、「成功 5 回の中央値が 13 分を超えたら 6 台にする」としていた。この条件で 4 台から 6 台にした。
- 2026-12-26 の spec の変更で、判定は「最大 3 回のうち 1 回以上が成功し、その所要時間が 15 分以下」になった。中央値を使わないため、13 分という発動の条件は根拠を失った。
- **判断: 6 台を維持する。** 新しい判定では、4 台の 14.6 分も合格になる。しかし 15 分に対する余裕が 0.4 分しかなく、実行環境の混雑（基準の最大 ÷ 中央値 = 1.25 倍）で簡単に超える。6 台なら 10.5 分で、約 4.5 分の余裕がある。費用（公開リポジトリでは無料）と、同時のジョブ数（`checks`・`verify` を合わせて 8。上限 20）にも問題はない。台数を戻すと、計測をやり直す必要もある（tasks.md の「T014 の後のコミットの制限」）。
- 6 台でも、最大 3 回のうち、15 分以下で成功した実行がない場合は、目標を下げず、計測の結果を添えて人間に報告する（spec の Clarifications）。台数をさらに増やすかどうかは、そのときに人間と決める。

## Project Structure

### Documentation (this feature)

```text
specs/045-e2e-test-speedup/
├── spec.md              # 確定済み
├── plan.md              # この文書
├── research.md          # Phase 0
├── data-model.md        # Phase 1（計測の記録と件数の記録の形）
├── quickstart.md        # Phase 1（確かめ方）
├── contracts/
│   ├── ci-workflow.md   # CI のジョブの構成と、成否の規則
│   └── e2e-runner.md    # E2E の実行のコマンド、排他の fixture、件数の集計
├── measurements.md      # 実装の中で作る（FR-010）
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
.github/workflows/
└── ci.yml                   # ジョブを checks・e2e（6 shard）・verify（集約）に分ける
playwright.config.ts         # fullyParallel: true、workers
e2e/
├── helpers/
│   ├── test.ts              # 新規: 排他の fixture を持つ test と expect
│   └── auth.ts              # uniqueHandle の乱数を増やす
├── auth.spec.ts             # test.use({ exclusive: 'ip-rate-limit' })
├── accessibility.spec.ts    # パスワードでのログインの 1 件に同じ指定
├── performance.spec.ts      # test.use({ exclusive: 'performance' })
└── *.spec.ts                # import を ./helpers/test.ts に変える（32 ファイル）
scripts/
└── e2e-report.ts            # 新規: JSON レポートから件数を出し、排他の重なりを確かめる
README.md                    # 手元の E2E の実行の説明
```

**Structure Decision**: 既存の `e2e/`・`e2e/helpers/`・`scripts/`・`.github/workflows/` に置く。`apps/` と `packages/` は変えない（FR-009、SC-005）。

## Complexity Tracking

違反なし。
