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
