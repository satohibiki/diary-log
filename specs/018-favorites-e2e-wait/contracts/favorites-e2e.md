# Contract: お気に入りの引き継ぎの E2E が依存する画面の状態

アプリは**変更しない**。この文書は、`e2e/diary-favorites.spec.ts` の US5-1 のテスト(`round-trips favorites to another account and shows them on the favorites page and the calendar (US5-1, SC-005)`)が依存する既存の画面の振る舞いと、テストの手順を固定する。

## 1. 依存する画面の振る舞い(既存)

| 要素 | 振る舞い | 実装の場所 |
|---|---|---|
| お気に入り画面の見出し | `h1`「お気に入り」を、一覧の読み込みを待たずに表示する | `apps/web/src/features/favorites/FavoritesPage.tsx` |
| お気に入りの一覧 | 画面を開くたびに `GET /api/v1/me/favorites` を読み込み、日付の新しい順に並べる。終わるまで何も描画しない | `apps/web/src/features/social/DiaryList.tsx` |
| 一覧の項目の本文 | `article.diary-page` の中の `p.ruled-text` | `apps/web/src/features/diary/DiaryView.tsx` |

これらが変わった場合はテストが失敗し、変更に気づける(期待値を緩めて合わせない)。

## 2. テストの手順(修正後)

変更するのは手順 3 の判定だけ。他は修正前のまま。

| # | 手順 | 確かめること | 要件 |
|---|---|---|---|
| 1 | インポート先でカレンダーの確認の後、共通メニューの「お気に入り」を押す | — (既存) | — |
| 2 | — | 見出し「お気に入り」(`h1`)が見える(既存) | — |
| 3 | **一覧の判定** | `expect(otherPage.locator('article.diary-page .ruled-text')).toHaveText(['ほぞんの さん', 'ほぞんの いち'])`。件数がちょうど2で、順序と本文が一致するまで自動で再判定する | FR-001、FR-002、FR-006 |
| 4 | 後始末 | `finally` でインポート先のコンテキストを閉じる(既存) | Edge Cases |

修正前の手順 3: `expect(await otherPage.locator('article.diary-page .ruled-text').allTextContents()).toEqual(['ほぞんの さん', 'ほぞんの いち'])`(一度だけ読み取る)。

## 3. 禁止事項(FR-003、FR-005、SC-004)

- `waitForTimeout` などの固定時間の待機、`test.setTimeout`・`{ timeout }` による制限時間の延長、`retries`、`test.skip`・`test.fixme`・`test.fail`、プロジェクトの除外(`testIgnore`・`grepInvert` を含む)を使わない。
- 期待値(2件・順序・本文)を削らない・緩めない(`toContainText` や件数の確認の省略を含む)。
- `apps/`・`packages/`・`playwright.config.ts` を変更しない。
- 通信を止める・遅らせる `page.route` を、このテストに常設しない(FR-004 の再現はコミットしない一時的なテストで行う)。
