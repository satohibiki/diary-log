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
