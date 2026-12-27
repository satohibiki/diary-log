# Research: E2E テストの実行時間を短縮する

Technical Context に `NEEDS CLARIFICATION` は残っていない。以下は、設計の判断の根拠である。

## §1 基準の内訳（どこに時間がかかっているか）

- 出典: 2026-12-25 に成功した CI の実行 `51742842053`（`044-like-count-ui`、コミット `682aec7`）のログと、`gh run view --json jobs` の手順ごとの時刻。この実行の `e2e/` と `playwright.config.ts` は、`045-e2e-test-speedup` の起点（`936e01b`）と差分がない（`git diff` で確認）。
- 参考として、同じ期間の成功した 2 回（`51715661931`・`51629783944`）の手順の時間も見た。

| 手順 | 3 回の値（秒） |
|---|---|
| コンテナの起動（PostgreSQL・Mailpit） | 20・19・25 |
| `npm ci` | 4・4・6 |
| 開発用の証明書 | 9・9・12 |
| `npm run verify` | 201・146・225 |
| `npx playwright install --with-deps` | 34・29・31 |
| `npm run test:e2e` | 3067・2645・3471 |

- E2E 以外の準備は合計で約 70 秒と小さい。ジョブを分けても、増える時間は 1 ジョブあたり約 1〜2 分にとどまる。
- テストの件数と時間（ログの各行の所要時間を集計）:

| プロジェクト | 合格 | 省略 | 所要時間の合計 |
|---|---|---|---|
| chromium | 507 | 1 | 12.3 分 |
| firefox | 301 | 207 | 10.2 分 |
| webkit | 498 | 10 | 16.1 分 |
| mobile-360 | 508 | 0 | 12.0 分 |
| **計** | **1814** | **218** | **50.6 分** |

- 時間のかかるファイル（4 プロジェクトの合計）: `accessibility.spec.ts` 4.9 分、`notebook-cover-jump.spec.ts` 4.1 分、`my-notebook-today.spec.ts` 3.4 分。ファイル × プロジェクトの最大の塊は 1.56 分（webkit の `notebook-cover-jump.spec.ts`）。1 件の最長は約 10 秒。
- `performance.spec.ts` は合計 32.6 秒、`auth.spec.ts` は合計 113.6 秒。
- `e2e/` の spec は 32 ファイル（spec の「33 ファイル」は補助を含めた数と見られる。件数の比較には影響しない）。

**結論**: 時間のほとんどは、テストを 1 本ずつ実行していることによる。準備の時間は小さく、1 件ずつも短いため、複数台への分割と同時実行で大きく縮められる。

## §2 同時実行の方法

- **Decision**: 1 台の中では `fullyParallel: true` と `workers`（CI 2・手元の既定）。複数台には Playwright の `--shard=N/4`。
- **Rationale**:
  - `fullyParallel: false` のままだと、shard への配分の単位がファイル × プロジェクト（最大 1.56 分）になる。`true` ならテストの単位（最長 約 10 秒）になり、4 台の終わる時刻がそろう。
  - テストはすべて独立している。`beforeAll`・`afterAll`・`describe.serial`・`mode: 'serial'` はない。モジュールの変数（`let handle` など 8 ファイル）は `beforeEach` で毎回代入しており、worker ごとに別のモジュールなので、同時実行で共有されない。
  - CI の `ubuntu-latest`（公開リポジトリ）は 4 vCPU。開発サーバー（Vite と API）、PostgreSQL、Mailpit と同居するため、worker は 2 にする。3 以上は、044 で見つかった開発サーバーの遅れ（約 5 秒）を増やすおそれがある。
- **Alternatives considered**:
  - shard だけで同時実行しない（8 台 × 1 worker）: 1 台の中の干渉がなく単純。ただし同時のジョブ数が倍になり、Squad が複数の PR の CI を同時に動かすと、無料の上限（同時 20 ジョブ）で待ちが出やすい。手元の短縮（US3）にはどのみち同時実行が要り、その安定性を CI で毎回確かめられる 4 × 2 を選んだ。
  - プロジェクト（ブラウザー）ごとにジョブを分ける: webkit 16.1 分が最長になり、15 分に届かない。
  - `workers` を環境変数で設定できるようにする: Playwright の `--workers` で足りるため加えない（憲章 VI）。

## §3 共有データの干渉の調査（FR-006）

### §3.1 干渉しないもの

- **DB（利用者・日記・フォロー・セッション）**: すべてのテストが `uniqueHandle` で一意の ID の利用者を作り、その利用者のデータだけを見る。全件を消す処理は `resetRateLimits()`（`rate_limits` の表）だけ。
- **公開の日記の一覧**: 「みんなの日記」（`/feed`）、検索（`/search`）、カレンダーの印は、すべて `viewableOwnerCondition`（`apps/server/src/social/view-policy.ts`）で絞られる。条件は「本人」または「公開」かつ「閲覧者が承認済みでフォローしている」。テストの中で作ったフォローの関係だけが対象になるため、別のテストが同時に作った公開の日記は数えられない。例: `calendar-friends.spec.ts` の「範囲外の日の feed が空」は、閲覧者 B のフォローの範囲だけを見る。
- **Mailpit**: `fetchOtp`・`waitForMail` は、宛先（`<一意の ID>@example.com`）と送信の時刻で検索する。メールを全件消すテストはない。Mailpit の保存の上限（既定 500 通）を超えると古いメールから消えるが、テストは送った直後のメールを読むため影響しない。
- **時刻の固定**: `page.clock`（`notebook-cover-jump`・`notebook-look`・`diary`・`my-notebook-today`）は、そのページのブラウザーの中の時計だけを変える。サーバーの時刻と、他のテストのブラウザーには影響しない。
- **時間の判定**: 所要時間の上限を判定しているのは `performance.spec.ts` だけ（`toBeLessThan` の調査）。他の `toBeLessThan` は位置・大きさ・色の判定で、負荷で変わらない。

### §3.2 干渉するもの: IP 単位の回数制限

- 回数制限（`apps/server/src/platform/rate-limit.ts`）は、DB の `rate_limits` に保存する。認証の経路の多くは、IP を鍵にしている（`apps/server/src/auth/routes.ts`）。

| 名前 | 上限 |
|---|---|
| `register-start`・`otp-send-ip` | IP ごとに 1 時間 10 回 |
| `otp-verify-ip` | IP ごとに 1 時間 30 回 |
| `login-options-ip`・`login-verify-ip` | IP ごとに 1 分 10 回 |
| `login-password-ip`・`login-passkey-ip` | IP ごとに 1 分 5 回 |

- 手元も CI も、全テストが localhost からアクセスするため、同じ IP の回数を使う。今は 1 本ずつ実行し、`auth.spec.ts` の `beforeEach` で `resetRateLimits()` を呼んで回数を消しているため、上限に達していない。
- 同時に実行すると、(a) 4 プロジェクトの `auth.spec.ts` が同時に登録・ログインし、1 分 5 回などの上限に達する、(b) あるテストの `resetRateLimits()` が、別のテストの途中で回数を消す、の両方が起きうる。結果が実行の順序と同時に動くテストに左右される（FR-006 違反）。
- 画面から登録・ログイン・復旧を行うテスト（調査: `goto('/signup' | '/login' | '/recover')`、`fetchOtp`、`waitForMail` の利用）:
  - `auth.spec.ts`: 全 9 件。
  - `accessibility.spec.ts`: `logs in with a password using only the keyboard, ...`（パスワードでのログイン）。同じファイルの他の `/login` などのテストは、画面を開いて検査するだけで、回数制限のある API を呼ばない。実装の際に、テストが送る要求を確認し、回数制限のある API を呼ぶテストがほかにあれば同じ指定を加える。
  - 他のテストは `signInAs`（DB に直接セッションを作る）を使い、認証の API を呼ばない。
- **Decision**: 上のテストを、IP の回数制限用のロックで 1 本ずつにする。ロックを取った直後に `resetRateLimits()` を呼ぶ。
- `resetRateLimits()` は `rate_limits` を全件消すため、同時に動く他のテストの、利用者ごとの回数（検索・コメント・ユーザーの検索など）も消える。回数は減る方向にしか変わらず、回数制限に達することを確かめる E2E はない（`429`・「回数」「上限」で調査）。そのため他のテストの結果は変わらない。名前を指定して IP の回数だけを消す方法は、サーバーの回数制限の名前をテストに重ねて書くことになる（憲章 VII）ため採らない。
- **Alternatives considered**:
  - テスト用の環境で `x-forwarded-for` を信頼させ、worker ごとに別の IP に見せる: テスト用でもサーバーの設定（信頼するプロキシ）を変え、本番と違う経路を確かめることになる。セキュリティに関わる設定を、テストの都合で変えない（憲章 I）。
  - 回数制限を手元とCI で無効にする: アプリの振る舞いを変える（FR-009 違反）。
  - 認証のテストを別のプロジェクトにして 1 worker で実行する: プロジェクトごとの件数が変わる（SC-002 の比較ができなくなる）。

### §3.3 ID の衝突

- `uniqueHandle` は「接頭辞 + 時刻（36 進 8 文字）+ 0〜999 の乱数」。時刻が違えば ID は必ず違うため、衝突しうるのは **同じ接頭辞の ID を、同じミリ秒に作った場合だけ** である。
- 1 本ずつの実行では、同じミリ秒に作られるのは 1 つのテストの中の ID だけで、接頭辞がそれぞれ違う（例: `seedWorld` の `vb`・`va`・`vc`）。同時実行では、同じテストを実行する別の worker（別のプロジェクト、または別のテスト）が、同じ接頭辞の ID を同じミリ秒に作りうる。同時に作るのは worker の数（CI は 2、手元は数個）までである。
- そのとき 2 つの ID が衝突する確率は、今の乱数では 1/1000 である。同じミリ秒に重なること自体はまれだが、同時実行を毎回の CI と手元で続けると、まれな衝突でも一意の制約の違反（テストの失敗）として現れ、原因が分かりにくい。
- **Decision**: 乱数を `node:crypto` の 4 文字（36^4 ≒ 168 万通り）に変える。同じ接頭辞・同じミリ秒の 2 つの ID が衝突する確率は約 1/168 万になる。worker の数が数個なら、組の数は数組なので、十分に小さい。最長の接頭辞は 6 文字で、`^[a-z0-9_]{3,20}$` に収まる（19 文字）。ID の形（英小文字・数字・`_`）は変わらない。
- テストは偶然に左右されない形にする（tasks.md T002）。多数の ID を作って重複がないことを確かめる形は、乱数の性質上、正しい実装でも一定の確率で失敗するため採らない。

## §4 性能の測定の条件（FR-007）

- 短縮前の条件: 4 vCPU の実行環境で、開発サーバーと本番用の画面の配信を起動したまま、テストが 1 本だけ動いている。
- **Decision**: PostgreSQL の advisory lock を、読み手・書き手のロックとして使う。通常のテストは共有ロック、性能の測定は排他ロックを、テストの間だけ持つ。
  - 排他ロックは、そのマシンで実行中のテストがすべて終わるまで待つ。測定の間は、他のテストが始まらない。これで短縮前と同じ条件になる。
  - PostgreSQL のロックの待ち行列では、待っている排他ロックと衝突する新しい共有ロックは、排他ロックの後に並ぶ。性能の測定が、次々に来るテストに追い越され続けることはない。
  - CI の DB は shard ごとに別のため、ロックの範囲は 1 台の中になる。他の shard は別のマシンで動くため、測定の CPU を使わない。
  - 待つ時間: 排他ロックは、実行中のテスト（最長 約 10 秒、制限時間 30 秒）の終わりを待つ。共有ロックは、性能の測定の 1 件（最長 約 10 秒）を待つ。テストの制限時間を使わないように、fixture に別の制限時間（60 秒）を設ける。超えたら、どのロックを待っていたかが分かるメッセージで失敗させる。
  - worker の準備: ブラウザーの起動は、`browser` の fixture の上書きで共有ロックの中に入れる。worker のプロセスの起動は覆わず、残る危険として受け入れる（根拠は plan.md §3.1）。
  - 費用: 性能の測定は 4 プロジェクトの合計で 33 秒。その間、その shard の他の worker が止まる。全体への影響は 1 分未満。
- **Alternatives considered**:
  - 性能の測定だけを別の CI のジョブで 1 本ずつ実行する: CI では同じ条件にできるが、手元の `npm run test:e2e` で同時に測ってしまう。手元でも分けるには 2 回の実行に分ける必要があり、`npx playwright test` を直接実行したときに条件が崩れる。
  - 性能の測定を別のプロジェクトにして `workers: 1`: プロジェクトごとの件数が変わる（SC-002）。また、別のプロジェクトでも他の worker のテストと同時に動くため、条件を保てない。
  - ファイルのロック（`fs.open` の `wx`）: プロセスが異常終了したときにロックが残る。advisory lock は接続が切れると自動で外れる。

## §5 CI のジョブの構成と成否（FR-005）

- main の保護規則の必須チェックは `verify`（`gh api repos/.../branches/main/protection` で確認、2026-12-25）。
- 自動デプロイの判定（`scripts/private/github-ci.ts` の `ciResult`）は、ワークフローの実行の `conclusion` だけを見る。ジョブの名前や数には依存しないため、ジョブを分けても変更は要らない。
- **Decision**: job id `verify` を、`needs: [checks, e2e]` と `if: always()` を持つ集約ジョブにする。`needs` の結果がすべて `success` のときだけ成功させる。E2E 以外は `checks`、E2E は `e2e`（matrix の 4 shard）。
- **Rationale**:
  - 必須チェックの名前を変えると、保護規則の変更（人間の操作）が要る。名前を保てば、保護規則も `deploy.yml` も変えずに済む。
  - `if: always()` がないと、前段が失敗したときに `verify` が「skipped」になる。GitHub の保護規則は skipped を合格として扱うため、E2E が失敗した PR をマージできてしまう。`if: always()` と結果の判定で防ぐ。
  - ワークフロー `CI` の結論は、どれかのジョブが失敗すれば `failure` になる。`deploy.yml` の条件（`conclusion == 'success'`）は満たされない。
  - `fail-fast: false`: 1 つの shard が失敗しても、他の shard の結果も見られるようにする。結論が `success` にならないことは変わらない。
- **Alternatives considered**: `verify` の名前で matrix を作る（`verify (1)` など、チェックの名前が変わり保護規則に合わない）。

## §6 ブラウザーの導入の時間

- `npx playwright install --with-deps` は約 30 秒。shard ごとに必要になる。
- **Decision**: キャッシュ（`actions/cache`）は加えない。
- **Rationale**: 1 ジョブあたり約 30 秒で、見積もり（約 11.5 分）に対して小さい。新しい Action を加えるとサプライチェーンの危険が増える（憲章 I、VI）。15 分に近い場合は、shard の数で調整する（実際に 4 から 6 にした。plan.md の「実測と台数の判断」）。

## §7 件数の集計（FR-010、SC-002）

- **Decision**: Playwright の標準の JSON レポーター（`--reporter=list,json`、`PLAYWRIGHT_JSON_OUTPUT_NAME`）で実行環境の中にレポートを書き、`scripts/e2e-report.ts`（Node の標準機能だけ）でプロジェクトごとの件数を出す。同じレポートのfixture が付ける注記（ロックを持っていた区間 `lock-held` と、指定 `exclusive`）から、排他のテストと他のテストの区間の重なりも確かめる。
- **Rationale**: shard ごとにログが分かれるため、件数を合計する手段が要る。`merge-reports` には blob レポートのアップロードが要り、トレースを含むため使わない（FR-011）。ジョブの要約とログには件数だけを書く。
- 省略の件数は、`test.skip(条件)` が実行のときに決まるため、`--list` ではなく実際の実行の結果から数える。

## §8 新しい依存

- 追加しない。`pg` と `node:crypto` は既存。GitHub Action も追加しない。脆弱性の状況の確認は不要（`npm audit` は `checks` で引き続き実行する）。

## §9 ADR の要否

- 憲章の ADR の対象（技術スタック・実行時依存の選定、保存形式、セキュリティに関わる設計判断、憲章からの逸脱）に当たる変更はない。CI のジョブの構成は、既存の ADR-0012（自動デプロイ）の前提（`CI` の成功を条件にする）を変えない。ADR は作らない。

## §10 手元の WindowServer の停止と trace（2026-12-27 追加）

- **事実**: 手元（macOS 27.2.1、M1 Pro）で E2E を同時に実行している間に、WindowServer が 7 回止まった（12/26 01:14・18:32・20:28・22:18、12/27 07:05・10:56・13:21、日本時間）。どれも同じ形である。
  - `SIGABRT` で、`CaptureSurfaceMetal::Populate` → `MetalIOSurfaceBacking::PrepareForUse` → `MetalBacking::AbortWithTextureInfo` の順に止まる。ウィンドウの画像を作る処理の中である。
  - 直前に `MTLTexture creation failed ... Size=[1280 x 720]` が出る。1280×720 は、Desktop のプロジェクトの画面の大きさと同じである。
  - 止まると、ログインのセッションが作り直され、Docker Desktop・システムの名前解決・システムログが使えなくなる。それまでの「環境が壊れた」報告は、すべてこの停止の後だった。
  - Multica の障害の記録（`ExcUserFault_Multica`）は、停止の 3〜5 秒後に出ている。Multica のアプリには画面キャプチャの処理がない。Multica は原因ではない。
- **検証**（2026-12-27、最終のコード、webkit だけ、5 worker、`--trace` の引数だけを切り替えた）:

  | trace | 回数 | 結果 | WindowServer の CPU（平均） |
  |---|---|---|---|
  | off | 3 | 3 回とも合格 498・省略 10、2.7 分、停止なし、確保の失敗 0 | 約 6% |
  | `retain-on-failure` | 1 | 開始から約 3.4 分で停止。停止の 0.1 秒前に 1280×720 の確保の失敗 | 約 28% |

- **原因の判断**: `retain-on-failure` は、合格するテストも含めて全テストで trace を記録し、失敗したものだけを残す設定である。macOS の WebKit では、trace の画面の画像が WindowServer を通して作られる。そのため、同時実行の数だけ WindowServer の負荷が増え、描画の面を確保できなくなったときに WindowServer が止まる。止まり方そのものは macOS の弱さ（確保の失敗をエラーにせず、プロセスごと止める）である。
- **Decision**: 手元だけ trace を `off` にする（`process.env.CI ? 'retain-on-failure' : 'off'`）。人間が 2026-12-27 に案 (a) として選んだ。
- **Rationale**: 手元の同時実行（US3）を保ったまま、停止を防げる。CI の挙動は変わらない（`CI` の環境変数があるため）。依存の追加はなく、設定の 1 行の変更である。
- **代償**: 手元で失敗したテストの trace が残らない。必要なときは `--trace=retain-on-failure` で記録できる。ただし、その場合は WindowServer が止まりうるため、対象のテストを絞って（ファイルやプロジェクトを指定して）実行する。
- **Alternatives considered**:
  - (b) 手元の webkit の worker の数だけを減らす: Playwright には、プロジェクトごとに worker の数を変える簡単な方法がなく、設定が複雑になる。全体の worker を減らすと、手元の短縮（US3）が小さくなる。
  - (c) 対策しない: 手元の全体の実行のたびに、Mac の再起動が必要になるおそれがある。
  - `trace: 'on-first-retry'` などに変える: `retries: 0` のため、実質的に `off` と同じになる。意図が分かりにくい。
- **影響の範囲**: FR-003（`retries`・期待値・上限・skip）にも、FR-011（アーティファクトを公開しない）にも当たらない。trace は確かめる内容ではなく、失敗の調べ方の補助である。CI では今までどおり残り、公開もしない。
