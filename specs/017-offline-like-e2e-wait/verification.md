# Verification: オフライン「いいね」の E2E が時間切れしないよう待ち方を直す

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-07

## 実行環境

- macOS、Node.js 26.14.0、`playwright.config.ts` は変更なし(`retries: 0`、`workers: 1`)
- DB は開発用の PostgreSQL の中に、この確認のためだけの空のデータベースを作って使った(確認の後に削除する)。
  共有の開発用データベースは、手元で作った鍵では復号できず API が起動しないため
  (`email-lookup-backfill-failed`)。この状態で行った最初の10回は、API が起動していないため本文の表示で失敗した。
  今回の症状ではないので、下の回数に含めない

## T001: 修正前の自然な失敗(FR-004、research §2-1)

`npx playwright test e2e/diary-reactions.spec.ts -g "US1-6" --project=mobile-360 --repeat-each=10`

**結果: 6 回合格、4 回失敗**(失敗は 3・4・6・7 回目)

失敗した4回すべてで、`error-context.md` とトレースから次を確かめた。

| 確認 | 結果 |
|---|---|
| (a) 失敗した操作 | 「いいね」のボタンの `click()` が完了しないまま、テストの制限時間(30秒)を超えた。レポートの末尾に出る行は `finally` の `w.close()`(`Test ended`)だが、トレースで完了していない操作は `click()` だけ |
| (b) 画面 | 反応の欄は「反応を読み込めませんでした」と「再読み込み」で、「いいね」のボタンはない |
| (c) 通信 | `GET .../likes` と `.../comments` が、`setOffline(true)` の後に `net::ERR_INTERNET_DISCONNECTED` で失敗した |

補足: 開発サーバーでは `likes`・`comments` がそれぞれ2回要求される。1回目は 200、2回目が上の失敗だった。
2回目はオフラインにする直前に始まり、オフラインにした後に失敗している。

research §2 の判断と一致する。
