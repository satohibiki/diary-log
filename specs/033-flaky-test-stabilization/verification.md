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

### 決定的な再現（T004 の補足。コミットしない一時的な変更）

`apps/web/tests/setup.ts` の先頭で、`setImmediate` を 40 ms 遅らせ、`MessageChannel` の配送も 40 ms 遅らせる一時的なファイルを読み込む（React のスケジューラーは、`react-dom` の読み込み時に、この 2 つのどちらかを使う）。この状態で、修正前のテストは **3 回とも失敗**した（`expected "vi.fn()" to be called 1 times, but got 0 times`）。これで、「受け手の登録がテストの `focusIn` より遅れる順序が起きうる」ことが決定的に確かめられた。確かめた後、一時的なファイルは削除した（`git status` で `setup.ts` に差分がないこと、`git diff apps/web/src` が空であることを確認）。

### 修正（T005）

`apps/web/tests/keep-field-visible.test.tsx` の `Layout focusin` のテストを、次のように直した。

- `document.addEventListener` を `vi.spyOn` で見張り、`findByLabelText` の後、`focusIn` を送る前に、`await waitFor(() => { expect(addListener).toHaveBeenCalledWith('focusin', expect.any(Function)) })` で「`focusin` の受け手が登録された」状態を待つ。時間（`timeout` や固定の待機）は変えていない（`waitFor` の既定のまま）。
- 検討して採らなかった直し方: `await act(async () => {})` で保留中の処理を流し切る形（research の第一候補）。遅らせたスケジューラーの下で **3 回とも失敗した**（空の `act` は、`act` の外で予定されたパッシブエフェクトを流さない）ため、原因に対応していない。
- 直し方が原因に対応している理由: 原因は「登録（`useEffect`）がテストの `focusIn` より遅れうること」。修正後は、登録されたことを確かめてから `focusIn` を送るため、順序が決まる。遅らせたスケジューラーの下でも、10 回すべて合格した（修正前は 3/3 失敗）。
- 確かめる内容: 「マウント中の `focusIn` で 1 回呼ばれ、アンマウント後の `focusIn` では 1 回のまま」「送る `focusIn` は 2 回」は変えていない。**追加**した確認が 1 つある（下の T006 の理由）: アンマウントで、登録した受け手そのものが `removeEventListener('focusin', ...)` で解除されること。減らした確認はない。

### 壊したアプリで失敗することの確認（T006、FR-006、US1-4）

一時的な変更を `apps/web/src/components/Layout.tsx` に入れ、確かめた後に戻した（`git diff apps/web/src` が空）。

| 壊し方 | 結果 |
|---|---|
| (a) `useKeepFieldAboveToolbar()` の呼び出しを外す | 失敗する（`addEventListener` が `focusin` で呼ばれない） |
| (b) `removeEventListener('focusin', ...)` を外す（修正前のテストの確認だけの場合） | **合格してしまう**（修正前のテストでは見つけられない） |
| (b) 同上、アンマウントでの解除の確認を加えた修正後のテスト | 失敗する（`removeEventListener` が登録した受け手で呼ばれない） |

(b) が修正前のテストで見つからなかった理由: アンマウントの後の確認（`field` を `body` に戻して `focusIn`）は、アンマウントでツールバー（`nav`）も消えるため、受け手が解除されていなくても `revealFieldAboveToolbar` が「ツールバーなし」で何もせず、`scroll` は 1 回のままになる。tasks.md T006 は (b) が「アンマウント後の確認で失敗する」としていたが、実際にはそうならないため、上の確認を 1 つ足した。これは確かめる対象を増やす変更で、FR-004（確認を減らさない）に反しない。

### 確認の結果（T007、SC-003、US1-2）

修正後のテストを、再現した条件（単独・負荷）と `web` 全体で繰り返した。`--reporter=dot`、再試行なし。

| 条件 | 実行回数 | 合格 | `keep-field-visible.test.tsx` の失敗 |
|---|---|---|---|
| 単独（1 回ずつ起動） | 30 | 30 | 0 |
| 単独を 4 本同時（負荷）、各 25 回 | 100 | 100 | 0 |
| `web` プロジェクト全体 | 100（30 + 30 + 40） | 98 | 0 |
| （参考）遅らせたスケジューラーの下の単独（一時的な変更） | 10 | 10 | 0 |

修正前の同じ条件では、単独 1/30（と記録用コードの下で 1/60）、負荷 2/100 で失敗していた。

**`web` 全体の 2 回の失敗（T1 以外のテスト）**: 100 回のうち 2 回、`web` 全体の実行が失敗した。失敗を記録できた 1 回は、別のテストだった。

- `apps/web/tests/notebook-today.test.tsx` > `today page: turning to and from it, swiping and the history (029 US6)` > `riffles three blank leaves and the outgoing diary to the back cover, with no input in the frame (US6-1, FR-016)`
- メッセージ: `TestingLibraryElementError: Found multiple elements with the text: みっかめ`（`notebook-today.test.tsx:1097`）
- もう 1 回の失敗は、ログを残さなかったため、どのテストか分からない（T1 ではない可能性が高い。T1 は上の別の条件でも 0 件）。

この 2 回は、この Issue の 4 件ではない別の不安定なテストと見られる。tasks.md の扱い（T1〜T4 以外のテストが落ちた場合は、記録して人間に報告する）に従い、ここでは直さず、記録して報告する。原因は調べていない。

## T2: `e2e/my-notebook-today.spec.ts:284`（chromium）

### 観測された失敗（T002、CI のログから）

- run 49814202717 の 1 回目（`032-detail-action-icons`、head `ddbe854`）。2 回目（再実行）は成功した。
- 失敗した行: `e2e/my-notebook-today.spec.ts:295` の `shows(page, 'なおした にっき')`（`mine(page).click()` の直後）。`backCover` ではなく `shows` の側。
- メッセージ: `expect(locator).toBeVisible() failed`、`Locator: locator('.notebook__page').getByText('なおした にっき', { exact: true })`、`Timeout: 5000ms`、`element(s) not found`。所要は 6.3 s（`expect` の 5 s ＋ それ以前）。
- 直前の `saveButton(page).click()` から `mine(page).click()` までの間に、保存の完了を確かめる `expect` はない（ログから読み取った事実）。

### 再現の試み（T008）

再試行なし。`e2e/my-notebook-today.spec.ts:284` を `--project=chromium` で実行した。

| 条件 | 実行回数 | 失敗回数 |
|---|---|---|
| 手元（macOS）、`--repeat-each=30` | 30 | 0 |
| 手元、ファイル全体 `--repeat-each=10` | 410 | 0 |
| Docker（`mcr.microsoft.com/playwright:v1.65.0-noble`、`--ipc=host`、Node v26.13.1、10 CPU）、開発サーバーの起動直後の 1 回目 | 30 | **1**（30 回のうち最初の 1 回目） |
| 同じ Docker、2 回目（Vite の依存の最適化の写しなし）・3 回目 | 60 | 0 |
| 同じ Docker、6 バッチ（`--repeat-each=30`、各バッチで開発サーバーを起動し直す） | 180 | 0 |

Docker の 1 回目の失敗は CI と同じ形だった: `e2e/my-notebook-today.spec.ts:295` の `shows(page, 'なおした にっき')`、`Locator: locator('.notebook__page').getByText('なおした にっき', { exact: true })`、`element(s) not found`（`Timeout: 5000ms`）。この失敗のトレースは、次の実行で上書きされて残らなかった（`--output` を分けたのは、その後の実行から）。そのため、トレースによる時刻の確認はできていない。

### 決定的な再現と原因（T008）— **確定**（H2-a）

一時的な変更（コミットしない）で、テストの先頭に `page.route('**/api/v1/**', ...)` を足し、GET 以外（保存の要求）を 1.5 秒遅らせた。

| テスト | 結果 |
|---|---|
| 修正前のテスト | **3 回とも失敗**。CI・Docker の失敗と同じ `Locator: locator('.notebook__page').getByText('なおした にっき', { exact: true })`、`element(s) not found` |
| 修正後のテスト | 3 回とも合格 |

原因: テストは `saveButton(page).click()` の直後に、保存の完了を確かめずに `mine(page).click()` を押している。アプリは、保存の要求が終わり、書きかけを消してから閲覧画面（`/users/<handle>/diaries/<日付>`）へ移る（`DiaryForm.submit` → `onSaved` → `DiaryEditor` の `navigate`）。保存が遅い回（開発サーバーの起動直後など）は、保存の完了より先に「自分の日記」へ移るため、ノートが保存前の内容を読み込み、新しい本文が出ない。アプリの不具合ではない（保存が終わるのを待たずに別の画面へ移れるのは、通常の操作として起きうる）。ただし、トレースがなく、実際の CI・Docker の失敗が保存の遅れによるものだと直接は確かめられていない（自然な再現は 1/270）。同じメッセージ・同じ行で、保存を遅らせたときに決定的に再現することを根拠に、原因を **確定** とする。

### 修正（T009）

`e2e/my-notebook-today.spec.ts` の `saveButton(page).click()` の後、`mine(page).click()` の前に、`await expect(page).toHaveURL(`/users/${a.handle}/diaries/${TODAY}`)` を足した（保存が終わった後に移る閲覧画面の URL を待つ。時間は足していない）。新しい本文が出ること・古い本文が 0 件であること・裏表紙へ進めることの確認は変えていない（FR-004）。

### 壊したアプリで失敗することの確認（FR-006、M1）

足したのは、保存の完了を表す状態（URL）を待つ `expect` で、待ち時間を延ばしたものではない。アプリが壊れていても、次の理由で失敗する。

- 保存の後に閲覧画面へ移らなくなったアプリ: 足した `toHaveURL` が失敗する。
- 保存しない、または別の内容を保存するアプリ: 既存の `shows(page, 'なおした にっき')` と `toHaveCount(0)`（古い本文）が失敗する（この 2 つは変えていない）。
- 保存した内容が読み込まれないアプリ: 同上。

### 確認の結果（T010、SC-003、US2-2）

| 条件 | 実行回数 | 合格 |
|---|---|---|
| 手元、`--repeat-each=30` | 30 | 30 |
| Docker の chromium（開発サーバーを起動し直す 3 バッチ） | 90 | 90 |
| 保存を 1.5 秒遅らせた一時的な変更の下（修正前は 3/3 失敗） | 3 | 3 |

## T3: `e2e/diary-styles.spec.ts:142`（firefox）

### 観測された失敗（T002、CI のログから）

- run 49835538336（`032-detail-action-icons`、head `a11fc5e`）の `npm run test:e2e`（1318 件合格、1 件失敗、35.4 分）。次の run 49860379552 は成功した。
- 失敗した行: `e2e/diary-styles.spec.ts:144` の `locator.click`（`getByRole('tab', { name: '1行日記' })` を待っていた）。`Test timeout of 30000ms exceeded`、所要 30.1 s。
- 146 行目に `page.waitForTimeout(800)` がある（置き換えの対象は T012）。

### 再現の試み（T011）

Docker（`mcr.microsoft.com/playwright:v1.65.0-noble`、`--ipc=host`、Firefox 159.0、Node v26.13.1、10 CPU）の firefox。再試行なし。展開先の作業ツリーは、`git archive` で作ったもの。

| 条件 | 実行回数 | 失敗回数 |
|---|---|---|
| `e2e/diary-styles.spec.ts:142`（修正前のテスト）`--repeat-each=30` | 30 | 0 |
| `e2e/diary-styles.spec.ts` 全体 `--repeat-each=10`（`DEBUG=pw:webserver`） | 170 | 0 |
| firefox の全体 1 回（メールサーバー（Mailpit）あり） | 217 合格（153 は仕様どおり skip） | 0 |
| （参考）firefox の全体 1 回（Mailpit なし） | auth 系 8 件が失敗 | Docker に Mailpit（`127.0.0.1:8025`）がないため。この Feature とは無関係で、この記録の対象外 |
| 修正後の `diary-styles.spec.ts:168`（行番号は T012 でずれた）`--repeat-each=30` | 30 | 0 |
| 修正後の `diary-styles.spec.ts` 全体 `--repeat-each=10` | 170 | **1**（下記） |

### 観測できた別の失敗（T011、トレースあり）

修正後のファイル全体の 10 回の繰り返しのうち 1 回で、同じファイルの別のテスト（`switches tabs and keeps the input while offline`、`:185`）が、同じ画面 `/diaries/new?date=2026-11-07` で失敗した。`goto` の後、`保存する` ボタンが 5 秒（`expect` の既定）出なかった（`Error: element(s) not found`）。T3 の失敗（同じ画面で `1行日記` タブが 30 秒出ない）と同じ「画面が描かれない」形。トレースから確かめたこと:

- 開発サーバーは、`/diaries/new` の HTML と、画面のモジュール（`main.tsx`・`app.tsx`・`DiaryForm.tsx` など約 70 件）にすべて 200 で応答した。
- **`/api/v1/me` の要求が一度も出ていない**（アプリが起動しなかった）。
- Firefox の警告: `Loading failed for the module with source “https://localhost:5173/node_modules/.vite/deps/zod.js?v=0e229157”`（読み込み元は `packages/shared/src/tags.ts`）。
- そのモジュール（`zod.js`、約 650 KB、`cache-control: max-age=31536000,immutable`）の応答は、ステータス 200 だが、**本文の受信が完了していない**（トレースの `receive: -1`、`size: -1`）。ほかのモジュールは受信が完了している。
- ほかのモジュールが 1 つでも読み込めないと、ES モジュールの読み込み全体が失敗し、アプリが起動しない。テストの待ち時間の長さでは解決しない（5 秒でも 30 秒でも、起動しないまま）。

### 原因（T011）— **推定**（H3-c に近い。Firefox と開発サーバー（Vite 8.4.4）の間の、大きなモジュールの転送の失敗）

- 根拠: 上の記録。T3 の CI の失敗（run 49835538336）は、トレースが残っておらず、同じ原因だと直接は確かめられない（そのため推定）。ただし、症状（同じ画面で、アプリが描かれず 30 秒待っても出ない）は同じ。
- アプリの不具合ではない可能性が高い（HTTP の応答は 200 で、本文の受信が途中で終わっている。実際の利用者は、ビルドした画面（4173 の配信）か本番のサーバーを使う）。
- この失敗は、開発サーバーを使う E2E（`playwright.config.ts` の `webServer`）の、Firefox での読み込みの失敗であり、**テストの書き方では避けられない**。避けるには、`playwright.config.ts` の変更（例: 開発サーバーの代わりにビルドした画面を使う）や、Vite の設定（`apps/web/vite.config.ts`）の変更が要るが、どちらもこの Feature では変更しないと定めたもの（FR-005、FR-008、SC-005）。テストの中で画面を読み込み直す・失敗を無視する形は、再試行と同じなので採らない（FR-003）。
- 発生の頻度（手元の Docker）: firefox の 1 つの画面で、約 600 回の `goto` のうち 1 回。CI（2 CPU 程度）では、負荷が高い分、起きやすい可能性がある。

### 修正（T012、T013）

- T012: `e2e/diary-styles.spec.ts` の `page.waitForTimeout(800)` を、下書きが IndexedDB（`diary-drafts` の `drafts`）に、この日付の新規の下書きのキー（`:new:2026-11-06` で終わる）として書かれたことを `expect.poll` で待つ形に置き換えた。キーを読む処理は、後半の既存の読み方と同じものを 1 つの関数 `draftKeys` にまとめて共有した（新規の下書きがまだ作られていないときに、空の DB を作ってしまわないよう、作成を取り消す処理を足した）。再読み込みの後にタブと本文が戻ること、保存後に下書きが消えることの確認は変えていない（FR-004）。
- T013: **この修正は、CI で観測された失敗の原因には対応していない**。CI の失敗は、`waitForTimeout` より前の、`1行日記` タブのクリックで起きている（`:144`）。固定の待機は、失敗の原因ではなく、原因が隠れる可能性のある箇所（FR-003 で禁止されている形）として置き換えた。観測された失敗の原因（アプリが起動しない）は、テストの書き方では直せないため、このタスクではテストを変えず、記録して人間に報告する。

### 確認の結果（T014、SC-003、US2-4）

| 条件 | 実行回数 | 合格 |
|---|---|---|
| Docker の firefox、`diary-styles.spec.ts:168`（修正後）`--repeat-each=30` | 30 | 30 |
| 手元の firefox、同上 | 30 | 30 |
| Docker の firefox、ファイル全体（修正後）`--repeat-each=10` | 170 | 169（1 件は上記の別の失敗） |

SC-003 の「T3 を連続 30 回」は満たした。ただし、同じ画面の起動の失敗は残っているため、CI の 3 回の確認（SC-002）で再び落ちる可能性がある。

## T4: `e2e/toolbar.spec.ts:592`（firefox）

### 観測された失敗（T002）

- `gh run list --branch 032-detail-action-icons` の 4 件（49800297871・49814202717・49835538336・49860379552）と、031 の branch の run（49764411645・49765700687）のログを検索したが、`Page crashed` や `toolbar.spec.ts:592` の失敗は見つからなかった（49765700687 では 3 プロジェクトとも合格）。該当の run は、残っている履歴にない。
- 失敗の内容は、Issue（PALH-31）の表の記述（firefox、axe 実行中に `Page crashed`、単独で 3 回繰り返すと 3 回とも通った）のみを根拠とする。
- 参考（範囲外）: run 49765700687 の mobile-360 で `e2e/diary-share.spec.ts:256` が失敗している。この Issue の 4 件ではないため扱わない。

### 再現の試み（T015）

Docker（`mcr.microsoft.com/playwright:v1.65.0-noble`、`--ipc=host`、Firefox 159.0、`@axe-core/playwright` 4.14.0 / `axe-core` 4.14.0、Node v26.13.1、10 CPU、メモリ約 7.75 GiB）の firefox。再試行なし。

| 条件 | 実行回数 | 失敗回数 |
|---|---|---|
| `e2e/toolbar.spec.ts:592` `--repeat-each=30` | 30 | 0 |
| `e2e/toolbar.spec.ts` 全体 `--repeat-each=30` | 540 | 0 |
| firefox の全体 1 回（Mailpit あり） | 217 合格 | 0 |
| 手元の firefox、`:592` を 1 回（T001） | 1 | 0 |

- メモリ: `docker stats` を 30 秒おきに記録した。最大は約 2.3 GiB / 7.75 GiB（`toolbar.spec.ts` 540 回の間）で、メモリ不足の兆候はなかった。
- ブラウザーのコンテキスト: `e2e/` のコンテキスト（`browser.newContext`）は、使った箇所がすべて `close()` している（`grep` で確認）。`context`・`page` は Playwright が閉じる。閉じ忘れによる蓄積（H4-a）の証拠はない。
- `--ipc=host` の有無での比較（H4-c）は、再現しなかったため行っていない。

### 原因（T015）— **特定できず**（再現せず）

- `Page crashed` は再現せず、トレースもない（T002: CI の履歴にも該当の run が残っていない）。原因（H4-a 閉じ忘れ、H4-b Firefox と axe の不具合、H4-c 共有メモリの不足）を、証拠で切り分けることができなかった。H4-a は、上のとおり証拠がない。
- 参考: Firefox の `Page crashed` は、ブラウザーのプロセスが異常終了したときに出る。テストの内容（axe の実行）を変えても、原因が分からないまま変えることになるため、変えない。

### 修正、または「直せない」の記録（T016）

- テストは変えない（原因が特定できず、変えても根拠がない。axe の対象・規則も減らさない。FR-003）。
- 人間への報告: T4 の `Page crashed` は、手元の Docker で約 600 回（`:592` 30 回、ファイル全体 540 回、全体 1 回）実行しても再現しなかった。CI で再び落ちた場合は、その run のトレースと `Page crashed` の前後のログを残して、再度調べる必要がある（SC-002 の CI の 3 回の確認で再び落ちた場合の扱いは、人間の判断を待つ）。

### 確認の結果（T017、SC-003、US2-6）

テストを変えていないため、上の再現の試みが、そのまま確認の結果になる: Docker の firefox で、`:592` 30/30 合格、`toolbar.spec.ts` 全体 540/540 合格（30 回の繰り返し）。ただし、原因が特定できていないため、「直した」ではなく「再現せず」と扱う。

## 全体の確認

### 差分の確認（T018、SC-004・SC-005）

- `git diff --stat origin/main...HEAD`: 変更は `apps/web/tests/keep-field-visible.test.tsx`、`e2e/diary-styles.spec.ts`、`e2e/my-notebook-today.spec.ts`、`specs/033-flaky-test-stabilization/` だけ。`apps/`・`packages/` の実行時のコード、`playwright.config.ts`、`vitest.config.ts`、`.github/`、`package.json`・`package-lock.json` に差分はない。
- 追加された行（`e2e`・`apps`）を、tasks.md 冒頭の禁止事項すべて（`skip`・`fixme`・`fail(`・`it.todo`・`test.todo`・`retries`・`setTimeout`・`waitForTimeout`・`timeout`・`testTimeout`・`hookTimeout`・`.first()`・`advanceTimersByTime`・`include`・`exclude`・`disableRules`）で検索した結果: 該当なし。
- `waitForTimeout` は、`e2e/diary-styles.spec.ts` の既存の 1 か所（`-` の行）が消え、ファイルに残っていない。

### 全体のテスト（T018）

- `npm run verify`: `git push` の `pre-push` フックで実行し、合格（単体テスト 1883 件、`npm audit` 0 件）。手元のほかの作業と重なって、別の不安定なテスト（`app-shell.test.tsx` の `checks again on every screen change`、`notebook-today.test.tsx` の US6-1）が、それぞれ 1 回落ちた。この Issue の 4 件ではなく、扱いは人間の判断を待つ。
- E2E 全体（全プロジェクト）: 手元の 5173 に別の作業の開発サーバーが起動していたため、Docker（`mcr.microsoft.com/playwright:v1.65.0-noble`、`--ipc=host`、Mailpit v1.27、`CI=1`）で実行した。コミット `a93d6a9` の内容で、`npx playwright test` が **終了コード 0（全件合格）**。

### 人間の判断（A）

T3・T4 は直していない。T3 は「アプリが起動しない（`zod.js` の転送の途中の停止）」と推定され、T4 は再現せず（約 600 回）。E2E の設定の見直しは別の Issue で扱う。

### レビューの提案の反映（`draftKeys`）

Code Reviewer の提案 2 件を、`e2e/diary-styles.spec.ts` の `draftKeys` に反映した。

- DB がまだないとき（作成を取り消した場合）は reject せず、`[]` を返す。待つ側（`expect.poll`）が待ち続けられる。ほかの失敗（読み取り・開く）は、従来どおり reject する。
- 開いた IndexedDB の接続を、読み取りの後（成功・失敗とも）`db.close()` で閉じる。
- 確認: `diary-styles.spec.ts` の該当のテストを firefox で 30/30 合格、ファイル全体を chromium と firefox で 34/34 合格（手元、一時 DB）。`npm run verify` は push のフックで実行する。

## CI（SC-002）

数えたコミット: `af5c13e19b352c68bccaa0acfe03a422ea292959`（PR #42 の head。3 回とも同じコミット）。ワークフロー `CI` の `verify` ジョブ。

| 回 | run（attempt） | ジョブ ID | 開始（UTC） | 完了（UTC） | 結果 |
|---|---|---|---|---|---|
| 1 | 50402744175（1、push による実行） | 155509106711 | 2026-12-18 22:35 | 2026-12-18 23:11 | 成功 |
| 2 | 50402744175（2、再実行） | 155527777386 | 2026-12-18 23:12 | 2026-12-18 23:48 | 成功 |
| 3 | 50402744175（3、再実行） | 155544785332 | 2026-12-18 23:49 | 2026-12-19 00:25 | 成功 |

- 3 回続けて成功した。失敗はなく、US3-2 の対応（数え直し・人間への相談）は発生していない。T3・T4 の CI での失敗も出ていない。
- 差分の確認: `git diff --stat af5c13e..HEAD`（記録の時点の HEAD は `af5c13e`）は空。数えた後に、テスト・アプリ・設定の変更はない。
- この記録の push による CI の実行は、3 回に数えない（research §6）。

### 受け入れ条件の確認（QA）

| 条件 | 結果 | 根拠 |
|---|---|---|
| SC-000 | 合格 | 上の「全体の確認」と PR の基点（PALH-32 反映済みの main）。Implementer の記録による |
| SC-001 | 合格 | T1・T2 は原因が確定、T3 は推定と根拠、T4 は「再現せず（約 600 回）」を記録（判断 A） |
| SC-002 | 合格 | 上の表。同じ head で `verify` が 3 回連続で成功 |
| SC-003 | 記録を確認（QA は再実行していない） | 各テストの 30 回合格は Implementer の記録（T7・T10・T14・T17）による |
| SC-004・SC-005 | 合格 | 「差分の確認（T018）」の記録と、`af5c13e` の差分がテスト 3 ファイルと `specs/033-flaky-test-stabilization/` だけであること。CI の `verify`（単体・E2E・`npm audit`）が 3 回成功 |
| US1・US2 | 合格 | 上記 SC-001・SC-003・SC-004 に同じ。T3・T4 は判断 A の記録のとおり |
| US3-1 | 合格 | 同じ head で CI が 3 回成功 |
| US3-2 | 該当なし | CI で失敗が出ていない |
