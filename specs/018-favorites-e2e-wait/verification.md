# 検証記録: お気に入りの E2E が一覧の読み込み前に失敗しないよう待ち方を直す

**Feature**: [spec.md](./spec.md) | **実行日**: 2026-12-08 | **開始時のコミット**: `57d720b`(main `80be0c8` + 仕様・計画・監査) | **Playwright**: 1.65.0 | **Node.js**: 26.14.0

## 実行環境(tasks のコマンドとの違い)

- ポート 4173 を、以前の実行(PALH-6 のワークツリー)が残した `vite preview` が使っていた。配信するファイルがなく 404 を返すため、Playwright の `webServer` が起動に失敗した。自分が起動したプロセスではないので停止していない。
- そのため、コミットしない一時的な設定 `playwright.tmp-018.config.ts` を作り、`-c` で指定して実行した。`playwright.config.ts` を読み込み、本番用ビルドの配信ポートだけを 4183 にしたもので、制限時間・再試行(0)・並列数(1)・プロジェクトは同じ。以下のコマンドはすべてこの `-c` を付けて実行した。
- 他の作業と DB が重ならないように、E2E は専用の DB `diary_palh11_e2e` を使った。

## T001: 修正前の自然な失敗(FR-004)

`npx playwright test e2e/diary-favorites.spec.ts -g "US5-1" --project=webkit --repeat-each=15`

- 結果: **9 回失敗、6 回合格**。
- 失敗 9 回はすべて、(a) 並び順の確認の行(`e2e/diary-favorites.spec.ts:244` の `toEqual`)で、(b) 受け取った値が `[]` だった。他の行の失敗はない。

```text
Error: expect(received).toEqual(expected) // deep equality
- Array [
-   "ほぞんの さん",
-   "ほぞんの いち",
- ]
+ Array []
> 244 | expect(await otherPage.locator('article.diary-page .ruled-text').allTextContents()).toEqual([...]);
```

## T002: 一覧の読み込みを保留した再現(FR-004、SC-003、US1-4、US1-5)

コミットしない一時的なテスト `e2e/tmp-018-repro.spec.ts` を作り、実行後に削除した。

- **対象は US5-1 の手順の写し**で、元のテストそのものではない(監査 L1)。データの用意からカレンダーの確認までは同じ手順で、修正前の版の判定の行は修正前の `:244` と同じ書き方(`allTextContents()` + `toEqual`)。
- 通信の保留: 共通メニューの「お気に入り」を押す**前**に、インポート先のページへ `page.route('**/api/v1/me/favorites')` を登録し、GET は応答せずに保留した。保留が効いたこと(保留した通信が1件以上)も各版で確かめた。
- 修正前の版: 見出しの表示の後に一度だけ読み取り、比べた後、`finally` で `route.continue()`。
- 修正後の版: `const check = expect(list).toHaveText([...])` を開始 → `toHaveCount(0)` で空を確認 → `finally` で `route.continue()` と `await check`(監査 L2)。

`npx playwright test e2e/tmp-018-repro.spec.ts -g "before:|after:" --repeat-each=5`

| プロジェクト | 修正前の版 | 修正後の版 |
|---|---|---|
| chromium | 5 回すべて失敗 | 5 回すべて合格 |
| firefox | 5 回すべて失敗 | 5 回すべて合格 |
| webkit | 5 回すべて失敗 | 5 回すべて合格 |
| mobile-360 | 5 回すべて失敗 | 5 回すべて合格 |

修正前の版の失敗 20 回は、すべて `toEqual` が `Received: Array []` を受け取ったものだった。原因は spec の「原因の切り分け」と一致する。

### 一覧の読み込みが失敗したとき(監査 M1、Edge Case)

同じ一時的なテストで、`route.fulfill` で 500 を返し、修正後の判定を webkit で1回実行した。**合格せず失敗**し、受け取った値が示された。

```text
Error: expect(locator).toHaveText(expected) failed
Locator: locator('article.diary-page .ruled-text')
Timeout: 5000ms
+ Received: Array []
  14 × locator resolved to 0 elements
```

## T003: テストの修正

`e2e/diary-favorites.spec.ts:244` の1行を、配列の `toHaveText` に置き換えた。webkit で1回実行して合格。

T004〜T006 の前に `git fetch` で確認し、main は `80be0c8` から進んでいなかった(監査 L3)。

## T004〜T005: 繰り返し実行(再試行なし)

| 対象 | コマンドの要点 | 結果 |
|---|---|---|
| SC-001 / US1-1 | `-g "US5-1" --project=webkit --repeat-each=30` | **30 回すべて合格** |
| SC-002 / US2-1 | `-g "US5-1"`、chromium・firefox・mobile-360、`--repeat-each=10` | **各 10 回、計 30 回すべて合格** |

## T006: 他のテストへの影響(US2-2、US2-3、SC-005)

- `npx playwright test e2e/diary-favorites.spec.ts`(4つのプロジェクト): **32 件すべて合格**。
- `npm run test:e2e`: 1回の実行が長いため、`--project` で4回に分けて全体を1回ずつ実行した。
  - 性能テスト `e2e/performance.spec.ts` は接続先が 4173 固定のため、実行の間だけ作業ツリーで 4183 に書き換え、終了後に元へ戻した(コミットしていない)。

| プロジェクト | 合格 | 失敗 | 省略(既存の指定) |
|---|---|---|---|
| chromium | 147 | 1 | 0 |
| firefox | 131 | 1 | 16 |
| webkit | 143 | 0 | 5 |
| mobile-360 | 148 | 0 | 0 |

失敗した2件は、どちらも今回変更していないファイルのテストで、そのテスト・アプリ・補助関数・設定は origin/main と同じ内容であることを `git diff` で確認した。

| 失敗したテスト | 内容 | 単独で10回繰り返した結果 | 判断 |
|---|---|---|---|
| chromium `diary-reactions.spec.ts` US1-6(オフラインの「いいね」) | 30 秒の時間切れ | 3 回失敗、7 回合格 | 修正と無関係の既存の不安定。PR #25(017)が対応中 |
| firefox `toolbar.spec.ts` US3-5 | axe の実行中に `Page crashed` | 10 回すべて合格 | ブラウザーのクラッシュで、再現しない。修正と無関係 |

修正によって新たに失敗するテストはない。ただし、このブランチでは E2E 全体がすべて合格した状態にはなっていない。

## T007: 差分と品質ゲート

- `git diff --stat origin/main...HEAD -- apps packages playwright.config.ts e2e/helpers`: 出力なし。
- `git diff origin/main...HEAD -- e2e` に、禁止した書き方(`waitForTimeout`・`setTimeout`・`retries`・`test.skip`/`fixme`/`fail`・`page.route`・`timeout:`)と `tmp-018` は含まれない。`e2e/` の変更は1行だけ。
- `npm run verify`: 成功(95 ファイル・1185 件合格、脆弱性 0 件)。テスト用の DB は `TEST_DATABASE_URL` で専用の `diary_palh11_test` にした。

## 受け入れ条件の対応の結果

| 受け入れ条件・成功基準 | 確認したタスク | 結果 |
|---|---|---|
| US1-1、SC-001 | T004 | 合格 |
| US1-2、FR-001 | T003、T002 | 合格 |
| US1-3、FR-002 | T003 | 合格 |
| US1-4、FR-004、SC-003 | T001、T002 | 合格(手順を写した一時テストで確認) |
| US1-5、SC-003 | T002 | 合格 |
| US2-1、SC-002 | T005 | 合格 |
| US2-2 | T006 | 合格 |
| US2-3、SC-005 | T006 | 合格(新たな失敗なし。無関係の失敗2件は上記) |
| FR-003 | T003、T007 | 合格 |
| FR-005、SC-004 | T007 | 合格 |
| FR-006 | T003、T002 | 合格 |
| Edge Case: 読み込みの失敗で合格しない | T002(監査 M1) | 合格 |
| Edge Case: 途中までの表示・余分な項目 | T003(件数の一致を求める) | 合格(アサーションの仕様による。個別の再現はしていない) |
| Edge Case: 失敗してもコンテキストを閉じる | T003 | 合格(既存の `finally` を変えていない) |
