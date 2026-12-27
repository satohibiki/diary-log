# Contract: E2E の実行（`npm run test:e2e`、`e2e/helpers/test.ts`、`scripts/e2e-report.ts`）

## R1. 実行のコマンド（FR-012）

- 手元: `npm run test:e2e`（今と同じ 1 つのコマンド）。追加の引数・環境変数は不要。
  - worker の数は Playwright の既定（論理コア数の半分）。`npm run test:e2e -- --workers=N` で変えられる。
  - Playwright の他の引数（`--project`、ファイルの指定など）も今と同じように渡せる。
- CI: `npm run test:e2e -- --shard=<n>/<total> --reporter=list,json`（`PLAYWRIGHT_JSON_OUTPUT_NAME` でレポートの置き場所を指定）。`CI` の環境変数があるため worker は 2。
- `playwright.config.ts` の変更は `fullyParallel: true`、`workers`、`trace`（CI は `retain-on-failure`、手元は `off`。research.md §10）だけ。`retries: 0`、`expect.timeout: 15_000`、`forbidOnly`、プロジェクト、`webServer`、`reporter`（既定の `list` と `html`）は変えない。

## R2. テストの書き方（`e2e/helpers/test.ts`）

- spec は `test` と `expect` を `./helpers/test.ts` から import する。型（`Page`・`BrowserContext` など）は今までどおり `@playwright/test` から import してよい。
- `@playwright/test` の `test` を直接使う spec を残さない（排他のロックを通らないテストができるため）。lint の規則（`no-restricted-imports` など）で、`e2e/*.spec.ts` からの `@playwright/test` の値の import を禁止する（型の import は許す）。
- 排他の指定は、ファイルの先頭または `describe` の中の `test.use` で行う。

| 指定 | 意味 | 使うテスト |
|---|---|---|
| なし（既定） | 実行のロックを共有で持つ | 通常のテスト |
| `test.use({ exclusive: 'performance' })` | 実行のロックを排他で持つ。そのマシンの他のテストが止まっている間に実行する | `e2e/performance.spec.ts` |
| `test.use({ exclusive: 'ip-rate-limit' })` | 実行のロックを共有で持ち、IP の回数制限のロックを排他で持つ。取った後に `rate_limits` を消す | `e2e/auth.spec.ts`、`e2e/accessibility.spec.ts` のパスワードでのログインのテスト |

- 区間の重なりを後から確かめられるように、fixture はすべてのテストに、ロックを持っていた区間の注記 `{ type: 'lock-held', description: '<取った時刻 ISO 8601>/<外した時刻 ISO 8601>' }` を付ける。取った時刻は、ロックを取り終えた **後** に記録する。外した時刻は、ロックを外す **前** に記録する。こうすると、記録した区間は、実際にロックを持っていた区間の内側に必ず収まる。排他を指定したテストには、さらに `{ type: 'exclusive', description: 'performance' | 'ip-rate-limit' }` を付ける（R4）。テストの結果の `startTime`・`duration` は、ロックを待つ時間を含むため使わない（待っている間の重なりを誤って数えるため）。
- worker 単位の `browser` の fixture を上書きし、ブラウザーの起動（`playwright[browserName].launch()`。組み込みの fixture と同じ呼び出し）を、実行のロックの共有ロックを持ったまま行う。起動が終わったら外す。ブラウザーを閉じる処理と、worker のプロセスの起動は覆わない（plan.md §3.1 の残る危険）。`connectOptions` は使っていないため、上書きでは扱わない。
- ロックは自動の fixture が、テスト（`beforeEach`・`afterEach` を含む）の前に取り、後に外す。テストが失敗しても外す。
- ロックを待つ上限は 60 秒（fixture の `timeout`）。超えたら `「<ロックの名前> を 60 秒待っても取れませんでした」` の形のメッセージで失敗する。
- `auth.spec.ts` の `beforeEach` の `resetRateLimits()` は、fixture に移す（同じ処理を 2 か所に書かない）。

## R3. 利用者の ID（`uniqueHandle`）

- 形式は今と同じ `<接頭辞>_<時刻(36進)><乱数>`、20 文字以下、`^[a-z0-9_]{3,20}$`。
- 乱数を `node:crypto` による 36 進の 4 文字にする。

## R4. 件数の集計と排他の確認（`scripts/e2e-report.ts`）

- 入力: Playwright の JSON レポートのファイルのパス（引数）。
- 出力（標準出力）: プロジェクトごとの 1 行 `<project>\texpected=<n>\tunexpected=<n>\tflaky=<n>\tskipped=<n>` と、合計の 1 行。`GITHUB_STEP_SUMMARY` があれば、同じ内容の Markdown の表をそこに追記する。
- 出力しないもの: テストの名前以外の本文、エラーのメッセージ、標準出力・標準エラーの内容、添付ファイル。
- 排他の確認: fixture は、排他を指定したテストに注記 `{ type: 'exclusive', description: 'performance' | 'ip-rate-limit' }` を付ける。スクリプトは、各テストの `lock-held` の注記から区間 `[取った時刻, 外した時刻)`（終わりを含まない）を作り、次の重なりがあれば、重なったテストの名前とプロジェクトを出して終了コード 1 で終わる。
  - `performance` のテストの区間と、他のどのテストの区間との重なり。
  - `ip-rate-limit` のテスト同士の区間の重なり。
  - 2 つの区間 `[a1, a2)` と `[b1, b2)` は、`a1 < b2` かつ `b1 < a2` のときだけ重なるとする。前のテストの終わりと次のテストの始まりが同じ時刻でも、重ならない。
  - 1 つのレポートは 1 台のマシンの実行である（CI は shard ごと）。別のレポートの間では比べない。
- `lock-held` の注記がないテストの結果がある場合も失敗する（ロックを通らないテストがあることを示す。R2）。
- レポートが読めない・形式が違う場合は、理由を出して終了コード 1 で終わる（憲章 VIII）。
- 単体テスト（Vitest、`scripts/tests/`）で、サンプルの JSON から正しい件数が出ること、重なりのある・ない入力を正しく判定すること、壊れた入力で失敗することを確かめる。
