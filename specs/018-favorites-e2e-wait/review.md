# コードレビュー記録: お気に入りの E2E が一覧の読み込み前に失敗しないよう待ち方を直す

**Feature**: [spec.md](./spec.md) | **レビュー日**: 2026-12-08 | **レビュー担当**: Code Reviewer | **対象**: PR #26、ヘッド `d2394e8`(base: main `80be0c8`)

**判定**: **承認**。必須の指摘はない。提案が1件ある。

## 1. 対象と方法

- PR の差分と、spec.md・plan.md・tasks.md・verification.md を突き合わせた。
- `/code-review` と `/security-review` を実行した。どちらも指摘はない。
- 正しさ・セキュリティ・プライバシー・仕様との一致・保守性の観点で、自分でも確認した。

## 2. 確認の結果

| 観点 | 結果 |
|---|---|
| 変更してよいファイル(tasks.md) | コードの変更は `e2e/diary-favorites.spec.ts` の1行だけ。ほかは `specs/018-favorites-e2e-wait/` の文書。`apps/`・`packages/`・`playwright.config.ts`・`e2e/helpers/` は main と同じ(SC-004、FR-005) |
| FR-002(期待値を緩めていない) | 配列を渡した `toHaveText` は、件数・順序がすべて一致し、各要素の文字列が全体で一致したときだけ合格する(部分一致ではない)。2件で、「ほぞんの さん」→「ほぞんの いち」の順という確認は変わらない。余分な項目があれば件数の違いで失敗する |
| FR-006(揃うまで自動で再判定) | `toHaveText` はウェブファーストのアサーションで、制限時間(既定)まで判定し直す。途中まで表示された一覧で合格することはない |
| FR-003(禁止する直し方) | 固定時間の待機、制限時間の延長、`retries`、`skip`、`page.route` の常設、`toContainText` への変更は、どれも使っていない |
| Edge Case(読み込みの失敗) | verification.md の監査 M1 の記録で、500 を返すと `Received: Array []` で失敗することを確認済み |
| 後片付け | 既存の `try`/`finally` で、インポート先のコンテキストを閉じる処理が保たれている |
| セキュリティ・プライバシー | テストと文書だけの変更。入力の処理・認可・外部への送信は追加されていない。verification.md に日記の内容(テスト用の固定文字列を除く)・メールアドレス・認証情報はない |
| 保守性 | 配列の `toHaveText` は既存の `e2e/diary-styles.spec.ts:60` と同じ書き方 |

## 3. E2E 全体の失敗 2 件の扱い

Implementer が報告した2件は、**このブランチの変更とは関係ない**と判断した。

- `e2e/diary-reactions.spec.ts` と `e2e/toolbar.spec.ts` は、main とこのブランチで同じ内容(`git diff` で差分なし)。このブランチがアプリ・設定・補助関数を変えていないことも確認した。
- `playwright.config.ts` は `workers: 1`・`fullyParallel: false` で、各テストは独自のユーザーとブラウザーコンテキストを使う。変更した US5-1 のアサーションは読み取りの待ち方だけを変えるもので、ほかのテストのデータや状態に影響する経路はない。
- chromium の `diary-reactions.spec.ts` US1-6 は、単独の実行でも 10 回中 3 回失敗する既存の不安定なテスト。PR #25(017、OPEN)が対応している。
- firefox の `toolbar.spec.ts` US3-5 は、axe の実行中の `Page crashed`(ブラウザーのクラッシュ)。単独の 10 回はすべて合格した。

## 4. 指摘

| # | 区分 | 場所 | 内容 |
|---|---|---|---|
| 1 | 提案 | `e2e/diary-favorites.spec.ts:244` | `toHaveText` は比べる前に空白を正規化するので、修正前の `toEqual`(生の `textContent`)より空白の違いにわずかに寛容になる。期待値の本文に空白の違いはないので、FR-002 の「件数と順序」を緩めることにはならない。このままでよい |

## 5. 申し送り(QA Engineer)

- verification.md の E2E 全体の結果は、ポート 4183 にした一時的な設定(コミットしていない)で実行したもの。ポート 4173 に残っている `vite preview`(人間が判断する件)を止めてから、通常の `npm run test:e2e` で確かめるとよい。
- chromium の US1-6 は、PR #25 がマージされるまでは失敗することがある。このブランチの合否の判断には含めない。
