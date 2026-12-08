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

## T006: 同じファイルと E2E 全体(US2-2、US2-3、SC-005) — 未完了

- `npx playwright test e2e/diary-reactions.spec.ts`(4プロジェクト): **40/40 合格**(US2-2)
- `npm run test:e2e` は制限時間の都合で `--project` ごとに分けて実行した

| プロジェクト | 結果 |
|---|---|
| chromium | 147 合格、**1 失敗**(下記) |
| mobile-360 | 148 合格 |
| firefox | 132 合格、16 skip |
| webkit | **確認できていない**(19 合格、125 失敗、4 skip) |

**webkit**: 実行中の 2026-12-07 23:56:35 に macOS の WindowServer が異常終了し(`Abort trap: 6`)、Mac が
ログイン画面に戻った。Docker(開発用の DB を含む)が止まり、以後のテストはブラウザの起動と DB の接続で失敗した。
この実行の失敗は、テストの合否として扱えない。異常終了の原因は特定していない(webkit の全体の実行を始めた
約30秒後だった)。

**chromium の失敗**: `diary-favorites.spec.ts:211`(US5-1、お気に入りの書き出しと取り込み)。お気に入りの一覧が
空のまま比較された。このテストとアプリのコードは main と同じ(差分は `diary-reactions.spec.ts` だけ)なので、
今回の修正は影響しない。ただし main で再び失敗するかは、DB が止まったため確かめていない。コードからの推定では、
見出しの表示後に、自動で待たない `allTextContents()` で比較しているため。

**性能のテストの注意**: 4173 番のポートでは、別の作業(PALH-6 の作業ディレクトリ)が残した preview サーバーが
古いビルド(012 の時点)を配信していて、Playwright はそれを再利用した。`performance.spec.ts` の合格は、
このブランチのビルドの確認になっていない(この修正はアプリを変えない)。

## T007: 差分と品質ゲート — 未完了

| 確認 | 結果 |
|---|---|
| `apps`・`packages`・`playwright.config.ts`・`e2e/helpers` の差分 | なし(SC-004) |
| `e2e` の差分の追加行に禁止した直し方の文字列 | なし(FR-003) |
| `e2e/tmp-017-repro.spec.ts` | 差分にも作業ツリーにもない |
| `typecheck`・`lint`・`secrets` | 成功 |
| `vitest`(shared・scripts・server-unit) | 204/204 合格 |
| `vitest`(web) | 437/437 合格 |
| `vitest`(server-integration) | **実行できていない**(DB が停止) |
| `npm audit` | **実行できていない**(registry.npmjs.org の名前解決に失敗) |

`npm run verify` が成功していないため、push していない(憲章「品質ゲート」)。

## 再確認(2026-12-08 09:55 以降、Docker の再起動後)

| 確認 | 結果 |
|---|---|
| `npm run typecheck`・`lint`・`secrets` | 成功 |
| `npm run test`(server-integration を含む全体) | **95 ファイル、1185 件すべて合格** |
| `npm audit` | **実行できていない**(registry.npmjs.org の名前解決に失敗) |
| ブラウザの E2E | **実行できていない**(ブラウザを起動できない。結果は合否に数えない) |

名前解決とブラウザの起動の失敗は、WindowServer の異常終了より前(2026-12-06)から動き続けている
Multica のデーモンの下で、エージェントが実行されているためと推定している。デーモンの再起動が必要。

