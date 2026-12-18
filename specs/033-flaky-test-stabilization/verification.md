# 調査記録: 不安定なテスト（単体・E2E）の原因の切り分け

**Feature**: `033-flaky-test-stabilization`

## 環境

| 項目 | 内容 |
|---|---|
| 実行日 | 2026-12-18 |
| 基点のコミット | `66de9a0`（main `748db98` の上） |
| 手元の環境 | macOS 27.2.1（Darwin 27.2.0）、Node v26.14.0、npm 11.21.3、Playwright 1.65.0 |
| Linux の環境 | `mcr.microsoft.com/playwright:v1.65.0-noble`（T3・T4 の再現で使う。`--ipc`・`--cpus` の指定は各節に書く） |
| DB | 一時 postgres（`postgres:18`、ポート 55432、ボリュームなし）。開発用 DB（5432）には触れていない。`.env` の `DATABASE_URL` は書き換えず、`DATABASE_URL=postgres://diary:diary@127.0.0.1:55432/diary` を環境変数で上書きして実行している |

## 修正前の動作確認（T001）

修正前の状態で、4 件のテストが手元で 1 回ずつ動く（合格する）ことを確かめた。

| テスト | コマンド | 結果 |
|---|---|---|
| T1 | `npx vitest run --project web apps/web/tests/keep-field-visible.test.tsx` | 15/15 合格 |
| T2（chromium） | `npx playwright test e2e/my-notebook-today.spec.ts:284 --project=chromium` | 1/1 合格 |
| T3（firefox） | `npx playwright test e2e/diary-styles.spec.ts:142 --project=firefox` | 1/1 合格 |
| T4（firefox） | `npx playwright test e2e/toolbar.spec.ts:592 --project=firefox` | 1/1 合格 |
| （参考）T4（chromium） | `npx playwright test e2e/toolbar.spec.ts:592 --project=chromium` | 1/1 合格 |

## T1: `keep-field-visible.test.tsx` の `Layout focusin`（単体）

### 観測された失敗（T002、CI のログから）

- run 49800297871（`032-detail-action-icons`、head `e349bc1`）と run 49764411645（`031-my-diary-hide-edit-when-saved`、head `c821299`）の `verify`（`npm run test` の段階）で、どちらも同じ 1 件だけ失敗した。
- テスト名: `Layout focusin (026 FR-010) > registers a focusin listener on mount and removes it on unmount`（`web` プロジェクト）。所要は 53〜105 ms。
- メッセージ: `AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times`。失敗した行は `keep-field-visible.test.tsx:102` の `expect(scroll).toHaveBeenCalledTimes(1)`（マウント中の `focusIn` の確認）。
- 他の 1882 件（または 1858 件）は合格。同じ branch の再実行（run 49814202717 の 2 回目、run 49860379552）では合格した。

### 再現の試み（T003）

手元（macOS、一時 DB）。再試行なし。

| 条件 | 実行回数 | 失敗回数 |
|---|---|---|
| 単独（`npx vitest run --project web apps/web/tests/keep-field-visible.test.tsx`、1 回ずつ起動） | 30 | **1** |
| 単独 + 記録用コード（下記）を入れた状態 | 60 | **1** |
| 単独を 4 本同時（負荷）、各 25 回 | 100 | **2** |

失敗のメッセージは CI と同じ: `expected "vi.fn()" to be called 1 times, but got 0 times`（`:102` の最初の `toHaveBeenCalledTimes(1)`）。

記録用のコード（コミットしない。戻して `git diff apps/` が空であることを確かめた）: `focusIn` の直前に、`document.addEventListener('focusin', ...)` が呼ばれた回数と `field.isConnected` を出力した。

| 実行 | `focusin` の受け手の登録数 | `field.isConnected` | 結果 |
|---|---|---|---|
| 59 回 | 1 | true | 合格 |
| 1 回 | **0** | true | 失敗（CI と同じメッセージ） |

### 原因（T004）— **確定**（H1-a）

`Layout` の `useKeepFieldAboveToolbar` は `useEffect` の中で `focusin` の受け手を登録する。テストは `await view.findByLabelText('タグ')` の後すぐ `fireEvent.focusIn(field)` を送る。`findByLabelText` は、DOM に入力欄が現れた直後（MutationObserver）に解決する。`useEffect`（パッシブエフェクト）は、その描画の後に React のスケジューラーのタスクとして実行されるため、**タスクが走る前にテストが `focusIn` を送ると、受け手がまだなく、`scroll` が 0 回のままになる**。上の記録（失敗した回だけ登録数 0・入力欄は接続済み）が根拠。アプリの不具合ではない（実際の操作では、描画の後にフォーカスが動くまでに十分な時間がある）。H1-b（要素が未接続）は否定、H1-c（前のテストの影響）は単独の実行でも失敗することから否定。

スケジューラーのタスクを遅らせる一時的な変更（`setImmediate` を無効にして `MessageChannel` を 40 ms 遅らせる）も試したが、この環境ではスケジューラーが実行の前に読み込まれており、効果がなかった（失敗せず）。このため、決定的な再現は取れず、自然な再現（上の表）の記録を根拠にしている。

## T2: `e2e/my-notebook-today.spec.ts:284`（chromium）

### 観測された失敗（T002、CI のログから）

- run 49814202717 の 1 回目（`032-detail-action-icons`、head `ddbe854`）。2 回目（再実行）は成功した。
- 失敗した行: `e2e/my-notebook-today.spec.ts:295` の `shows(page, 'なおした にっき')`（`mine(page).click()` の直後）。`backCover` ではなく `shows` の側。
- メッセージ: `expect(locator).toBeVisible() failed`、`Locator: locator('.notebook__page').getByText('なおした にっき', { exact: true })`、`Timeout: 5000ms`、`element(s) not found`。所要は 6.3 s（`expect` の 5 s ＋ それ以前）。
- 直前の `saveButton(page).click()` から `mine(page).click()` までの間に、保存の完了を確かめる `expect` はない（ログから読み取った事実）。

## T3: `e2e/diary-styles.spec.ts:142`（firefox）

### 観測された失敗（T002、CI のログから）

- run 49835538336（`032-detail-action-icons`、head `a11fc5e`）の `npm run test:e2e`（1318 件合格、1 件失敗、35.4 分）。次の run 49860379552 は成功した。
- 失敗した行: `e2e/diary-styles.spec.ts:144` の `locator.click`（`getByRole('tab', { name: '1行日記' })` を待っていた）。`Test timeout of 30000ms exceeded`、所要 30.1 s。
- 146 行目に `page.waitForTimeout(800)` がある（置き換えの対象は T012）。

## T4: `e2e/toolbar.spec.ts:592`（firefox）

### 観測された失敗（T002）

- `gh run list --branch 032-detail-action-icons` の 4 件（49800297871・49814202717・49835538336・49860379552）と、031 の branch の run（49764411645・49765700687）のログを検索したが、`Page crashed` や `toolbar.spec.ts:592` の失敗は見つからなかった（49765700687 では 3 プロジェクトとも合格）。該当の run は、残っている履歴にない。
- 失敗の内容は、Issue（PALH-31）の表の記述（firefox、axe 実行中に `Page crashed`、単独で 3 回繰り返すと 3 回とも通った）のみを根拠とする。
- 参考（範囲外）: run 49765700687 の mobile-360 で `e2e/diary-share.spec.ts:256` が失敗している。この Issue の 4 件ではないため扱わない。

## 全体の確認
