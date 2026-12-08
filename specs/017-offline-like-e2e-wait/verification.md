# Verification: オフライン「いいね」の E2E が時間切れしないよう待ち方を直す

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-07

## 実行環境

- macOS、Node.js 26.14.0、`playwright.config.ts` は変更なし(`retries: 0`、`workers: 1`)
- DB は開発用の PostgreSQL の中に、この確認のためだけの空のデータベースを作って使った(確認の後に削除した)。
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

## T002: 修正前の決定的な再現(FR-004、SC-003、research §2-2)

コミットしない一時的なテスト `e2e/tmp-017-repro.spec.ts` を使った(実行後に削除し、`git status` に残っていないことを確かめた)。

- 手順と `world` の作り方は、修正前の US1-6 と同じ
- 違いは route だけ: `goto` の前に、フォロワーのページで `**/api/v1/users/*/diaries/*/likes` の GET を保留し、
  `setOffline(true)` の直後に解決する Promise を待ってから `route.abort('internetdisconnected')` する

`npx playwright test e2e/tmp-017-repro.spec.ts --repeat-each=5`(2プロジェクトずつ2回に分けて実行)

| プロジェクト | 失敗 | 「反応を読み込めませんでした」 | 「いいね」のボタン | 完了していない操作 |
|---|---|---|---|---|
| chromium | 5/5 | あり | なし | `click()` |
| firefox | 5/5 | あり | なし | `click()` |
| webkit | 5/5 | あり | なし | `click()` |
| mobile-360 | 5/5 | あり | なし | `click()` |

**20 回すべてが同じ形で失敗した。** 原因は spec の「原因の切り分け」と一致するので、修正に進む。

## T003: テストの修正

`e2e/diary-reactions.spec.ts` の US1-6 だけを contracts §2 のとおりに直した。mobile-360 で1回合格。

## T004: mobile-360 で連続 30 回(SC-001、US1-1)

**30/30 合格**(再試行なし)。修正前は同じ環境で 10 回中 4 回失敗していた(T001)。

## T005: chromium・firefox・webkit で連続 10 回(SC-002、US2-1)

**30/30 合格**(各 10 回、再試行なし)。

## T006: 同じファイルと E2E 全体(US2-2、US2-3、SC-005)

`npx playwright test e2e/diary-reactions.spec.ts`(4プロジェクト): **40/40 合格**(US2-2)

E2E 全体は、コマンドの実行時間の制限があるため `--project` ごとに分けて実行した。

| プロジェクト | 結果 |
|---|---|
| chromium | 147 合格、1 失敗(下記) |
| mobile-360 | 148 合格 |
| firefox | 132 合格、16 skip |
| webkit | 142 合格、1 失敗(下記)、5 skip |

**失敗は `diary-favorites.spec.ts:211`(US5-1)だけで、今回の修正による新たな失敗ではない。** 修正前の
`origin/main`(`80be0c8`)を別の作業ツリーに取り出し、このテストを chromium と webkit で10回ずつ実行すると、
20 回中 3 回(chromium 1、webkit 2)が同じ形(お気に入りの一覧が空のまま比較される)で失敗した。
この不安定さは PALH-11 で扱っているため、この Feature では直さない。

**4173 番のポート**: 別の作業(PALH-6)が残した preview サーバーが使っていた。webkit の全体と、
chromium・firefox・mobile-360 の性能のテスト(8 合格、4 skip)は、コミットしない一時的な設定と性能のテストの
写しを使い、このブランチのビルドを 4174 番で配信して実行した(実行後に削除した)。

**中断した実行**: 2026-12-07 の webkit の全体の実行中に macOS の WindowServer が異常終了し(`Abort trap: 6`)、
Mac がログイン画面に戻って本番と開発用の Docker が止まった。原因は特定していない。2026-12-08 に復旧後、
利用者の了承を得て実行し直した(上の表の webkit)。このときは異常終了しなかった。

## T007: 差分と品質ゲート

| 確認 | 結果 |
|---|---|
| `apps`・`packages`・`playwright.config.ts`・`e2e/helpers` の差分 | なし(SC-004) |
| `e2e` の差分の追加行に禁止した直し方の文字列 | なし(FR-003) |
| 一時的なファイル(`tmp-017-*`) | 差分にも作業ツリーにもない |
| `npm run verify` | **成功**(95 ファイル 1185 件合格、脆弱性 0 件) |

共有のテスト用 DB(`diary_test`)を別の作業が同時に使っていた1回目は、デッドロックと外部キー違反で失敗した。
`TEST_DATABASE_URL` で専用の DB を指定して実行した結果が上の表である。

## 受け入れ条件の結果

| 受け入れ条件・成功基準 | 結果 |
|---|---|
| US1-1、SC-001 | 合格(30/30。同じ環境の修正前は 10 回中 4 回失敗) |
| US1-2、US1-3、FR-001、FR-002、FR-006 | 合格(T003) |
| US1-4、FR-004、SC-003 | 確認済み(T001、T002) |
| US2-1、SC-002 | 合格(各 10/10) |
| US2-2 | 合格(40/40) |
| US2-3、SC-005 | 新たな失敗なし(T006) |
| FR-003、FR-005、SC-004 | 合格(T007) |
| Edge Cases(3件) | T003 の手順で対応 |
