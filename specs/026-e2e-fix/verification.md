# 検証の記録: CI の E2E が失敗し続けている状態を直す

**Feature**: `026-e2e-fix`

## 環境(T001)

- 実行日: 2026-12-14
- 開始時のコミット: `c522c4f`
- Playwright: 1.65.0(chromium・firefox・webkit は `npx playwright install` で取得)
- OS: macOS 27.2.1(Darwin 27.2.0)、Node v26.14.0
- DB: 一時 postgres(`postgres:18`、コンテナ名 `diary-e2e-026`、ポート 55432)。開発用 DB(5432)には触れていない。`.env` はコミットしない(`.gitignore` 対象)
- 修正前の `npx playwright test e2e/toolbar.spec.ts -g "FR-015" --project=chromium`: 3 件すべて合格(環境は動作する)

## A: 修正前の原因の確認(T002)

コミットしない一時的な変更で、FR-015 のテスト(`200% text`)の各フォーカスについて、Tab の直後に測った値(before)と、「画面内かつ連続する 2 フレームで `scrollY` と `top` が同じ」になるまで待った後の値(after)を出した。判定の式は変えていない。webkit(Desktop Safari)・`--repeat-each=30`。測定のために判定は after 側で行った(before の値はログのみ)。一時的な変更は戻し、`git diff e2e/` は空。

### 実測した寸法(M1: 256px を前提にしない)

| 項目 | 実測 |
|---|---|
| 画面の高さ(`innerHeight`) | 640px(360×640) |
| ツールバーの高さ(`bar.height`、200%) | 111.19px |
| ツールバーの上端 | 528.81px |
| `scroll-padding-bottom`(`html`、200%) | 128px(256px ではない) |

### 要素ごとの結果(overlap = 要素の下端 − ツールバーの上端。0.5 以下が合格)

| Tab 回数 | 要素 | before の overlap | after の overlap(待った後) | 回数 |
|---|---|---|---|---|
| 6 | ボタン(テキスト日記のタブ) | -16.53 | -16.53 | 30/30 |
| 7 | 入力欄(天気) | -266.78 | -266.78 | 30/30 |
| 8 | textarea(文章) | -10.66 | -10.66 | 30/30 |
| 9 または 25 | **入力欄(タグ、combobox)** | **1439.09**(29/30 回。1 回は -230.91) | **-230.91**(30/30) | 30/30 |
| 10 または 26 | ボタン(保存する) | -16.53 | -16.53 | 30/30 |

(1 回の実行で Tab の周回が 2 回あるため、要素ごとに 2 つの回数がある。)

### 判断

- (a) 失敗はタグの入力欄だけで起きる。Tab の直後に測った時点では、入力欄はまだ画面の外(`top` = 1882.7、`scrollY` = 853、画面の高さ 640)で、`overlap` は 1439.09。ページが自動でスクロールし終わった後(`scrollY` = 2523、`top` = 212.7)は -230.91 で、0.5 以下。待った後に 0.5 を超えた要素はなかった(最大は -10.66)。アプリの不具合ではなく、測るのが早すぎるテストの問題である。spec の「A の切り分け」と一致した。
- (b) `6.09` は、この環境(macOS 27.2.1・webkit)では再現しなかった。before・after のどちらでも、`6.09` に近い値の要素はなかった。M3 に従い記録して先へ進む。PR の CI で数 px の失敗が出ても、待ち方を足して合わせない。
- 待つ条件は、research §1 の弱い条件(画面内かつ 2 フレーム静止)で足りると判断した(待った後にさらにスクロールした例はなかった)。強い条件には進まない。
- 1 回目の 30 回の実行で、タグの入力欄の before が -230.91 になった実行が 1 回あった(タイミングで結果が変わる。spec と同じ)。

## A: 修正後の確認(T003・T004)

修正: `e2e/toolbar.spec.ts` に `expectFocusScrollSettled` を加え、本文(`main`)の中の要素にフォーカスしたとき、その要素が画面内で、連続する 2 フレームで `scrollY` と `top` が変わらない状態になるまで `expect.poll` で待ってから測る。`message` に何回目の Tab と要素を入れた。判定の式・`toBeLessThanOrEqual(0.5)`・`checked > 3`・Tab の回数とキーは変えていない。

`-g "FR-015"` は 3 件(360px・1280px の並び、200%)に当たるため、回数は繰り返し数の 3 倍になる。

| プロジェクト | 繰り返し | 結果 |
|---|---|---|
| webkit | 30 | 90/90 合格 |
| chromium | 10 | 30/30 合格 |
| firefox | 10 | 30/30 合格 |
| mobile-360 | 10 | 30/30 合格 |

## A: 隠れたことを見逃さないことの確認(T005)

コミットしない一時的な変更として、200% にした後に次のスタイルを加えた(使ったスタイル): `html { scroll-padding-bottom: 0 !important } main { padding-bottom: 0 !important }`

- webkit: 位置の判定で失敗した。`Expected: <= 0.5`、`Received: 111.46875`(ツールバーの高さ 111.19px 分、裏に残った)
- chromium: 同じく `Expected: <= 0.5`、`Received: 111.46875` で失敗した

待ちで合格することはなく、本当に隠れたときは位置の判定で失敗する。一時的な変更は戻した(`git diff e2e/` は空)。

## D: `diary-favorites.spec.ts` オフライン(SC-001)(T006・T007)

- 修正前の再現: 任意(CI のログと 017 の前例で原因が確定しているため)。行っていない。
- 修正: オフラインにする前に、反応の欄(`region「反応」`)の見出し「いいね」が見えることを待つ。`alert` の確認は、お気に入りのボタンの欄(`.favorite-toggle`)の `alert` が `インターネットに接続できません。接続を確認してから、もう一度お試しください` であることの `toHaveText` に置き換えた。`aria-pressed="false"`・星マーク 0 件・`setOffline(false)` は変えていない。
- 修正後の確認: firefox 30/30、webkit 30/30、chromium 10/10、mobile-360 10/10 合格。

## C: `diary-share.spec.ts` FR-020(T008〜T010)

### 修正前の再現(T008)

- chromium・mobile-360 で `-g FR-020 --repeat-each=30`: どちらも 30/30 合格(修正前のテストでは再現しなかった)。
- ただし、途中で入れた別の変更(`1枚の画像` の `aria-pressed` を待つ行。後で戻した)でタイミングが変わると、mobile-360 で 30 回中 5〜7 回、chromium で 1 回、同じ場所(`e2e/diary-share.spec.ts:276` の `await expect(dialog).toBeVisible()`、2 回目の Enter の後)で失敗した。これを、次の測定で原因まで切り分けた。

### 原因(仮説 (a): 待ち方の問題)

一時的な変更で、確定の Enter の後(`toBeHidden` と `toBeFocused` を通った後)に、`document` の `keydown`・`click`・`close` の順序と `dialog` 要素の有無を記録した。失敗した回の記録:

```
start: dialogs=1 open=0        ← 見えない(閉じた)が、要素はまだ DOM にある
keydown → click → keyup        ← 2 回目の Enter(「共有する」を押して、開く指示)
close@+5ms (DIALOG)            ← ここで、前のダイアログの close イベントが届く
結果: dialogs=0                ← 開き直しが、前のダイアログを片付ける処理に打ち消された
```

合格した回は、`start` の時点で `dialogs=0`(片付け済み)だった。

- ダイアログは `close()` の直後に見えなくなり、フォーカスも元のボタンへ戻る(`toBeHidden`・`toBeFocused` はここで合格する)。画面の部品が外れるのは、少し後に届く `close` イベントで `onClose`(`setSharing(false)`)が呼ばれたとき。その前に Enter を押すと、`setSharing(true)` が `close` イベントの `setSharing(false)` に打ち消され、ダイアログが開かない。
- 利用者の操作(数 ms 以内の連続した操作)では起きない順序で、テストが「閉じ終わった」状態を待たずに次の操作をしていることが原因。アプリの不具合ではなく、待ち方の問題と判断した。

### 修正(T009)

確定の Enter の後、`await expect(dialog).toBeHidden()` を `await expect(page.locator('dialog')).toHaveCount(0)` に置き換えた(ダイアログの要素が外れるまで待つ。`getByRole` は見えない要素を数えないので、要素そのものを数える `locator('dialog')` を使う)。期待値(共有 1 件・フォーカス)は変えていない。

### 修正後の確認(T010)

chromium 30/30、mobile-360 30/30(2 回実行して連続で合格)、firefox 10/10、webkit 10/10 合格。

## E: `notebook.spec.ts` US2-1〜US2-6(T011〜T013)— **差し戻し**

### 修正前の再現(T011)

chromium で `-g "US2-1" --repeat-each=30`(2 つのテストが対象)を 2 回実行した。1 回目は 60 回中 1 回、2 回目は 60 回中 4 回、`flips with the buttons, arrow keys and touch swipes, and the ends are disabled (US2-1〜US2-6)` が失敗した(もう 1 つのテストは失敗なし)。失敗の場所は `e2e/notebook.spec.ts:168`(2 回目のスワイプの後に `ぺーじ 2026-01-02` が見えない)と `:175`(最後の確認)。画面は「2026年1月1日」のページのままだった。

トレースの通信を、失敗した 4 回すべてで調べた。どれも、同じ形の余分な要求があった:

```
GET /users/<handle>/notebook?limit=10                    (開く。StrictMode のため 2 回)
GET /users/<handle>/notebook?date=2026-01-01&limit=10    ← めくった後に、URL の date で開き直している
```

### 原因(仮説 (b): アプリの状態の不整合)

- `Notebook.tsx` は、めくった後に表示中の日記の日付を URL の `date` へ書く(`setSearchParams`、履歴は増やさない)。URL の `date` が変わると、開く処理(`useEffect`、`urlDate` に依存)が、「表示中の日記の日付と URL の日付が同じなら何もしない」という条件を通らない場合に、その日付で開き直す。
- めくる操作が URL の反映より先に続くと(テストは、ページが見えた直後に次の操作を送る)、先に書かれた古い `date`(2026-01-01)が後から反映され、表示中のページ(2026-01-02)と食い違い、2026-01-01 で開き直されてページが戻る。
- テストの待ち方ではなく、アプリの状態の更新の順序の問題である。待ちを足せば(例: URL が変わるのを待つ)合格できるが、それは原因を隠すことになる。tasks.md の差し戻しの条件(「アプリの表示・通信・状態が揺れている」)に当たるため、**テストは変更せず**、要件定義(Requirements Analyst)へ差し戻す。
- 補足: 実際の利用者の操作(数 ms 以内の連続しためくり)で起きるかは未確認。再現率はこの環境の chromium で 1〜7%。

### 判断

T012・T013 は行わない(テストは変更していない)。他の項目は続ける(tasks.md「差し戻しの項目があっても、残りは進めてよい」)。

## F: `toolbar.spec.ts` US1-8(T014〜T016)

### 修正前の再現(T014)

firefox で `-g US1-8 --repeat-each=30`: 30/30 合格(再現しなかった)。CI の失敗の原因は確定していない。

### 修正(T015)

再現しなかったため、推定の待ち不足を直した: `/profile` を開いた後、ツールバーとログアウトボタンの確認の前に、ログイン済みの画面の見出し(`heading` level 1)が表示されることを確かめる 1 行を加えた(推定であり、CI の失敗の原因を確定したものではない)。ツールバーの確認は変えていない。

### 修正後の確認(T016)

firefox 30/30、chromium・webkit・mobile-360 各 10/10 合格。webkit の FR-015 も 3/3 合格(T003 の修正と衝突しない)。

## G: `diary-tags-search.spec.ts` 取り消しの直後(T017〜T019)

### 修正前の再現(T017)

webkit で `-g "right after" --repeat-each=30`(3 つのテスト): 90/90 合格(再現しなかった)。

### 修正(T018)

再現しなかったため、推定の待ち不足を直した(推定であることを記録する): タグの入力欄で Enter を押した後、「検索」を押す前に、チップ `タグ「旅行」を外す` のボタンが表示されることを待つ。取り消しの前の検索と、後の再検索の、両方に加えた(チップが加わる前に「検索」を押すと、タグなしの検索になるため)。件数(2 → 1)と B の日記が出ないことの確認は変えていない(件数の `toHaveCount` は待ち不足の修正として加えていない)。

### 修正後の確認(T019)

webkit 90/90(30 回 × 3 テスト)、chromium・firefox・mobile-360 各 30/30(10 回 × 3 テスト)合格。

## 全体の確認(T020)

- `npm run verify`: 合格(型・lint・単体テスト 1608 件・audit・secrets。`git push` の pre-push フックでも実行され、合格した)。
- `npx playwright test`(4 つのプロジェクトの全体を 1 回、E の修正なし・B を含む): **922 合格、57 スキップ、1 失敗**。失敗は `[firefox] e2e/toolbar.spec.ts` の `underlines the current screen and has no violations (US3-5、SC-006)`(axe の実行中に `frame.evaluate: Page crashed`)。
  - この Feature の対象外で、過去の CI でも失敗していない(spec の A〜G に含まれない)。
  - この環境(macOS・Firefox)では、`toolbar.spec.ts` を firefox で通して実行すると毎回起きる(単独で 30 回実行すると 30/30 合格する)。
  - この Feature の修正が原因ではないことの確認: 修正前の `toolbar.spec.ts`(`c522c4f`)に差し替えて firefox で通して実行しても、同じテストが同じように失敗した。ブラウザの異常終了で、環境(この Mac の Firefox)の問題と判断した。範囲外のため、直していない。CI(ubuntu)で合格するかは PR の CI で確かめる。
- `git diff --stat origin/main...HEAD -- apps packages playwright.config.ts .github package.json`: 空(変更なし)。
- `e2e/` の追加した行(`grep '^+'`)に、禁止する直し方(`waitForTimeout`・`setTimeout`・`retries`・`test.skip`/`fixme`/`fail`・`timeout:`)はない。
- 一時 postgres(`diary-e2e-026`、55432)は停止する。今回の `.env`(一時 DB を指す、コミット対象外)は削除した(元の `.env` は無かった)。

## E の扱い(まとめ)

E(`notebook.spec.ts` US2)は、アプリの状態の不整合(めくった後の URL の `date` による開き直し)と判断し、テストを変えず、要件定義へ差し戻す(上の「E」を参照)。この PR で E は直らないため、CI で E が稀に失敗する可能性が残る。

## PR(T021)

https://github.com/satohibiki/diary-log/pull/34(base: `main`)。CI の結果の確認は Code Reviewer / QA の段階で行う。

# 2 回目(2026-12-14。E・H を含める決定を受けて)

## 環境(T022)

- 開始時のコミット: `1c892af`
- OS: macOS 27.2.1(Darwin 27.2.0)、Node v26.14.0、Playwright 1.65.0
- Linux の WebKit: Docker イメージ `mcr.microsoft.com/playwright:v1.65.0-noble`(`@playwright/test` と同じ版)。作業ツリーの外に `git archive` で展開し、`CI=1` で実行した。展開先・`.env`・`.certs/` の写しはコミットしない
- DB: 一時 postgres(`postgres:18`、ポート 55432)。開発用 DB(5432)には触れていない
- Linux の WebKit が動くことの確認: `e2e/toolbar.spec.ts -g "US1-8" --project=webkit` が合格した
- 制限: コンテナの中からは、テストが `127.0.0.1:8025` で呼ぶ Mailpit に届かないため、Linux の全体の実行では `auth.spec.ts` の 7 件が `ECONNREFUSED 127.0.0.1:8025` で失敗する(環境の問題。CI では Mailpit が `localhost` にある)

## H: セッションが切れた後の「自分の日記」(T023・T034・T035)

### 修正前の再現(T023)

| 実行 | 結果 |
|---|---|
| macOS webkit `-g "session is gone" --repeat-each=30` | 30/30 合格(再現せず) |
| Linux WebKit 同上 | 30/30 合格(再現せず) |
| macOS webkit `my-notebook.spec.ts` 全体 `--repeat-each=10` | **170 回中 1 回失敗**(1 回目)。もう 1 回の同じ実行(E の修正後)では 170 回中 3 回失敗した |
| Linux WebKit `my-notebook.spec.ts` 全体 `--repeat-each=10` | 170/170 合格 |
| Linux WebKit E2E 全体(`--project=webkit`、CI と同じ順序) | 「session is gone」は合格(auth の 7 件は Mailpit に届かないため。FR-015 は A のアプリ修正前で失敗) |

### 原因(トレース。(h1) テストの待ち不足)

失敗した回のトレースで、`my-notebook.spec.ts` の「session is gone」は、CI の失敗と同じ形(`locator.click: Test timeout of 30000ms exceeded`、`element was detached from the DOM, retrying`)だった。通信と操作の時刻は次のとおり。

```
GET /me → 200
GET /me/diaries?month=2026-12            → 401   ┐ すべて clearCookies と同じ時刻
GET /me/reactions/unread-count (2 回)     → 401   ┘
clearCookies
click「自分の日記」 → 待っている間に画面が /login へ移り、ツールバーごとリンクが外れる
```

- テストは「前の月」のボタンが見えたことだけを待って Cookie を消すため、月の日記と件数の確認の読み込みが終わっていない。
- 読み込みが 401 になり、アプリは(025 の Edge Cases のとおり)`/login` へ移る。押す前に移ると、押すリンクが画面から消え(detached)、`/login` にはツールバーがないので、リンクはもう現れない。クリックは見つからないまま 30 秒待って失敗する。
- アプリの繰り返し(h2)ではない。最後の画面はログイン画面で、`Layout` が作り直され続ける様子はなかった。(h1) と確定した。T033 は行わない。

### 修正(T034)

`my-notebook.spec.ts` の「session is gone」で、Cookie を消す前に次を待つようにした。判定(`/login` へ移る・日記の本文が 0 件)は変えていない。
- 月の日記の読み込みの完了: カレンダーの凡例「自分の日記がある日」が見えること(`dates` が読み込まれた後にだけ描かれる)
- ツールバーの件数の確認の完了: 件数 0 のときは画面に何も出ないため、`page.goto` の**前**に登録した `page.waitForResponse`(`/me/reactions/unread-count`)

### 修正後の確認(T035)

| 実行 | 結果 |
|---|---|
| macOS webkit `-g "session is gone" --repeat-each=30` | 30/30 合格 |
| Linux WebKit 同上 | 30/30 合格 |
| chromium・mobile-360 各 `--repeat-each=10` | 10/10、10/10 合格 |
| `-g "Edge Cases"`(4 件。「session is gone」「signed in again」を含む)webkit・chromium | 各 4/4 合格 |

firefox は 025 から対象外。セッションが切れた状態で押すと `/login` へ移り日記の本文が出ないこと(US5-2)は、判定のまま合格している。

## A: 1 行の入力欄(Linux の WebKit。T024〜T028)

### 修正前の失敗(T025)

FR-011 のメッセージを足したコミット(`84f5871`)で、Linux WebKit の `-g "FR-015" --repeat-each=5`(3 テスト × 5): タグの入力欄のテストが 5/5 失敗した。

```
10 回目の Tab のフォーカス(INPUT combobox )がツールバーの裏にある: overlap=5.09375 scrollY=2287 ツールバーの上端=528.8125 高さ=111.1875 scroll-padding-bottom=128px
```

### CSS の試し(T025)

展開先の `styles.css` に、コミットしない規則 `.app-main input { scroll-margin-bottom: 24px; }` を足して、同じ実行を 5 回: **5/5 失敗(overlap=5.09375 で変わらない)**。WebKit は 1 行の入力欄で要素の `scroll-margin` を使っていない。**CSS の直し方は採らず、JS の補正(research §8 の Decision)を採る**。

### 失敗する単体テスト(T026)

`apps/web/tests/keep-field-visible.test.tsx`(15 件)を、実装の前に書いて、モジュールがないために失敗することを確かめてからコミットした(`jsdom` には配置がないため、`getBoundingClientRect` と `scrollIntoView` を差し替えた)。

### 修正(T027)

`apps/web/src/lib/keep-field-visible.ts`(`revealFieldAboveToolbar`)と、`Layout.tsx` の `document` への `focusin` の登録・解除。本文(`main`)の中の、文字を入力する 1 行の `input` で、ツールバーが `visibility: hidden` でなく、下端がツールバーの上端より 0.5px を超えて下にあるときだけ、`scrollIntoView({ block: 'nearest', inline: 'nearest' })` を呼ぶ。`textarea`・ボタン・ラジオ・チェックボックスなどは対象外。

### 修正後の確認(T028)

| 実行 | 結果 |
|---|---|
| Linux WebKit `-g "FR-015" --repeat-each=30`(SC-006) | 90/90 合格(30 回 × 3 テスト) |
| macOS webkit `--repeat-each=30`(SC-001) | 90/90 合格 |
| chromium・firefox・mobile-360 各 `--repeat-each=10` | 30/30 ずつ合格 |
| `toolbar.spec.ts` 全体(標準の文字の大きさのテストを含む。US1-8) | chromium 20/20、webkit 20/20、mobile-360 20/20、firefox 18 合格・2 スキップ |
| US1-5(`scroll-padding-bottom: 0`・`main` の下余白 0 の一時的なスタイル) | webkit・chromium とも位置の判定で失敗した。メッセージ: `7 回目の Tab のフォーカス(BUTTON tab テキスト日記)がツールバーの裏にある: overlap=111.46875 scrollY=29 ツールバーの上端=528.8125 高さ=111.1875 scroll-padding-bottom=0px`(補正は、入力欄でないボタンの隠れを見逃さない。一時的な変更は戻した) |

L3(待ちの記録): FR-015 の待ち(`expectFocusScrollSettled`)は、画面内で 2 フレーム静止するまで待つもので、時間や回数に頼らない。待った後に 0.5 を超える値は、アプリの補正の前は 5.09375(Linux)で、補正の後は出ていない。

## E: ノートの競合(T029〜T032)

### 修正前の再現(T029)

E2E に、`/notebook?` を含み `date=` を含む要求を集め、最後に 0 件であることを確かめる判定を足した(ほかの判定は変えていない)。修正前の `Notebook.tsx` で chromium `-g "US2-1" --repeat-each=60`(2 テスト × 60):

| 実行 | 結果 |
|---|---|
| 1 回目 | 120/120 合格(Linux の WebKit の全体の実行を同時に動かしていた) |
| 2 回目 | 120/120 合格 |
| 3 回目(ほかの実行なし) | **119 合格・1 失敗**。トレースの通信に `notebook?date=2026-01-01&limit=10`(余分な開き直しの要求)があり、ページが 1 月 1 日に戻った(`notebook.spec.ts:181` の `shows(page, jan(2))`) |

1 回目の記録(要求の確認なしで 4/60・1/60)と同じ原因(自分が書いた古い `date` による開き直し)であることを確かめた。再現は実行時の負荷で変わる(競合のため)。そのため、失敗する単体テストを根拠にした。

### 失敗する単体テスト(T030)

- `apps/web/tests/notebook-state.test.ts` の `consumeOwnWrite`(4 件): 関数がないために失敗した
- `apps/web/tests/notebook.test.tsx` に、「めくりの URL の反映の前にもう一度めくる」順序を決定的に作るテストを加えた。`router.navigate` を差し替えて URL への反映を遅らせ、`prev` → `next` とめくった後に、遅れた書き込みを書いた順に反映する。修正前は、`notebook?date=2026-01-01&limit=10` が要求されて(テストの fetch にはなく、読み込みの失敗の表示になる)失敗した。**決定的に作れた**

### 修正(T031)

`notebook-state.ts` に `consumeOwnWrite(pending, urlDate)`、`Notebook.tsx` に自分が書いた `date` の並び(`useRef<string[]>`)。書き戻すときに足し(すでにあれば足さない)、開く処理では、並びにある `date` の反映なら、その `date` までを取り除いて開き直さない。並びにない `date`(「戻る」「進む」・リンク)は、並びを空にして、これまでどおり開き直す(L4: 並びにない `date` で並びが空になることは `consumeOwnWrite` の単体テストに含めた)。Web Storage・`history.state` には書かない(既存の単体テストが合格)。

### 修正後の確認(T032)

| 実行 | 結果 |
|---|---|
| chromium `-g "US2-1" --repeat-each=60`(要求の確認を含む) | 120/120 合格(要求は 0 件) |
| webkit・mobile-360 各 `--repeat-each=10` | 20/20、20/20 合格 |
| chromium `my-notebook.spec.ts --repeat-each=10` | 170/170 合格 |
| webkit `my-notebook.spec.ts --repeat-each=10` | 修正前に H が失敗した回があるため、H の修正後に再実行する予定だった。**実行の途中で Docker が停止し、結果を取れていない**(下の「未完了」) |

## 全体の確認の補足(Docker の再起動後。T032・T036・T037)

作業の途中で Docker が停止し、再起動後に続けた。macOS では、Vite・Node の開発サーバーが `EMFILE: too many open files, watch`(この Mac のファイル監視の上限。ほかの作業ツリーの `node --watch` が動いている)で起動せず、macOS での E2E の続きは実行できなかった。そのため、残りは **Linux の Playwright イメージ**(`mcr.microsoft.com/playwright:v1.65.0-noble`、CI と同じ版)で実行した。Postgres と Mailpit は、同じネットワークの名前空間(`localhost`)に置き、CI と同じ形にした(`auth.spec.ts` も動く)。

| 実行(Linux、`CI=1`、再試行なし) | 結果 |
|---|---|
| `npx playwright test`(4 つのプロジェクトの全体を 1 回。B・firefox を含む) | **923 合格・57 スキップ・0 失敗**(18.6 分) |
| `my-notebook.spec.ts --project=webkit --repeat-each=10` | 170/170 合格 |

- T037(Linux WebKit での E2E 全体)は、上の全体の実行に webkit が含まれる(CI の webkit と同じ環境)。
- T036: `git diff --stat origin/main...HEAD -- apps packages playwright.config.ts .github package.json` は、research §11 のファイルだけ(`Layout.tsx`・`Notebook.tsx`・`notebook-state.ts`・`lib/keep-field-visible.ts` と、そのテスト 3 つ)。`packages/`・`playwright.config.ts`・`.github/`・`package.json` の変更はない。`e2e/`・`apps/` の追加した行に、禁止する直し方(`waitForTimeout`・`setTimeout(`・`retries`・`test.skip`/`fixme`/`fail`・`timeout:`)はない。
- macOS での全体の実行は、上の `EMFILE` のため行えなかった(1 回目の macOS の全体の実行は、E・H・A の修正の前に済み)。macOS の webkit での A・H の 30 回の確認は、それぞれ上に記録した。
- `npm run verify` は、push のときの pre-push フックで実行される(DB なし)。
- 作業後: Postgres・Mailpit のコンテナを止め、Linux の展開先と `.env`・`.certs/` の写しを消す。

## PR の更新(T038)

PR #34(https://github.com/satohibiki/diary-log/pull/34)に `026-e2e-fix` を push し(5b4374f)、本文に E・H を含めたこと、アプリの変更(FR-010・FR-012)の要点を加えた。CI の結果の確認は QA の段階で行う。
