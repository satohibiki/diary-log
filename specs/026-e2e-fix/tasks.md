---

description: "CI の E2E が失敗し続けている状態を直す の実装タスク"
---

# Tasks: CI の E2E が失敗し続けている状態を直す

**Input**: Design documents from `/specs/026-e2e-fix/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/e2e-waits.md, quickstart.md

**Tests**: 1 回目(T001〜T021)の変更は E2E のテストそのものだけだった。2 回目(T022〜T038)は、FR-010・FR-012・FR-013 の範囲でアプリを直すため、アプリの修正の前に、修正前に失敗する単体テスト(vitest)を書いてコミットする(憲章 V)。E2E については、憲章 V の「不具合を再現して失敗するテストを先に」は、各項目で、修正の**前**に修正前のテストの失敗を再現・観察して記録するタスク(ゲート)を置くことで満たす(FR-003・FR-006、SC-003)。テストの修正はその後に行う。

**Organization**: 2 回目は Phase 6〜10(H の再現 → A → E → H の修正 → 全体)。1 回目: Phase 2 で A の原因を確かめ(ゲート)、Phase 3(US1)で A を直す。Phase 4(US2)で D と C・E・F・G を、それぞれ「再現 → 修正 → 30 回の確認」の順で扱う。Phase 5(US3)で全体と CI を確かめる。1つのタスクは1回のコミットで終わる大きさにする(記録だけのタスクも `verification.md` の更新を1回コミットする)。

**変更してよいファイル(2 回目で追加)**: `e2e/my-notebook.spec.ts`(H)と、アプリの research §11 のファイル(A: `apps/web/src/components/Layout.tsx` と新しい判定のファイル、または `apps/web/src/styles.css` の該当の規則だけ。E: `apps/web/src/features/notebook/Notebook.tsx`・`notebook-state.ts`。H: 再現で原因と分かった処理のファイル)、それらの単体テスト `apps/web/tests/`。`apps/server/`・`packages/` は変更しない。

**変更してよいファイル(1 回目)**: `e2e/toolbar.spec.ts`、`e2e/diary-favorites.spec.ts`、`e2e/diary-share.spec.ts`、`e2e/notebook.spec.ts`、`e2e/diary-tags-search.spec.ts`、記録の `specs/026-e2e-fix/verification.md`。`e2e/helpers/` は research §5 の条件を満たす場合だけ。`apps/`・`packages/`・`playwright.config.ts`・`.github/`・`package.json` は変更しない(FR-007、SC-004)。

**禁止する直し方(FR-005)**: 固定時間の待機(`waitForTimeout`、`setTimeout` を使う待ち)、制限時間の延長(`test.setTimeout`、アサーション・操作の `{ timeout }`)、`retries`、`test.skip`・`fixme`・`fail`、プロジェクトの除外、期待値の緩和(判定の式・閾値・件数・文言の確認の省略や `.first()` への置き換え)。

**差し戻しの条件(2 回目)**: A の補正(CSS・JS のどちらも)で SC-006 が合格しない場合は、時間に頼る直し方で合わせず、記録して Solution Architect へ戻す(research §8)。H の直し方が 025 の振る舞いの範囲を超える(新しい振る舞いを決める必要がある)場合は、要件定義へ差し戻す。E の修正で「戻る」・リンク・再読み込みの振る舞い(US2-5)を保てない場合も、Solution Architect へ戻す。

**差し戻しの条件(1 回目)**: 再現の結果がアプリの不具合を示す場合(A: スクロールが落ち着いた後もツールバーの裏に残る、C〜G: アプリの表示・通信・状態が揺れている)は、その項目のテストを直して合わせず、記録をコミットして要件定義(Requirements Analyst)へ差し戻す。他の項目は続けてよい。

**手元の環境**: 開発用 DB(5432)には触れず、quickstart §0 の一時 postgres を使う。`.env` の変更はコミットしない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)。ただし E2E は `workers: 1` で同じ一時 DB を使うため、実行そのものは順に行う
- **[Story]**: 対応するユーザーストーリー(US1〜US5)

---

## Phase 1: Setup

- [x] T001 quickstart §0 のとおり一時 postgres を用意し、`specs/026-e2e-fix/verification.md` を新規作成して、冒頭に実行日・コミット(`git rev-parse --short HEAD`)・Playwright のバージョン・OS・一時 DB を使ったこと(ポート)を書く。修正前の状態で `npx playwright test e2e/toolbar.spec.ts -g "FR-015" --project=chromium` が合格し、環境が動くことを確かめて記録する。`.env` はコミットしない

---

## Phase 2: Foundational(A の修正前の原因の確認。ゲート)

**Purpose**: 修正前の A の失敗が、タグの入力欄で「スクロールが終わる前に測った」ことによること、`6.09` の失敗がどの要素で起きるかを確かめる(FR-003、US1-4、SC-003)。判断と異なれば A の修正(Phase 3)に進まない。

- [x] T002 A の修正前の失敗を、要素ごとの記録で再現し、`verification.md` に記録する(quickstart §1、research §2):
  - コミットしない一時的な変更で、FR-015 のテストの各フォーカスについて、何回目の Tab か・要素(タグ名・名前)・測った `overlap`・`scrollY`・要素の矩形・画面の高さ・ツールバーの高さ(`bar.height`)と、research §1 の条件(画面内かつ2フレーム静止)が成り立つまで待った後の `overlap` を出す。判定はそのまま
  - `npx playwright test e2e/toolbar.spec.ts -g "FR-015" --project=webkit --repeat-each=30` を実行し、合格・失敗の回数と、失敗ごとの要素・値を記録する
  - (a) 失敗がタグの入力欄で、測った時点は画面の外、待った後は 0.5 以下であること、(b) `6.09` 前後の失敗の要素と、待った後の値、を確かめて記録する。`6.09` が出なければ、そのことを記録する
  - 200% のときのツールバーの高さと、`scroll-padding-bottom`(256px)の関係も記録する
  - 待った後も 0.5 を超える要素がある場合は差し戻しの条件に当たる。記録をコミットして A を止める
  - `6.09` の失敗が「画面内で2フレーム静止した後にさらにスクロールした」形なら、research §1「落ち着いた判定が足りなかった場合」の強い条件を採ることを記録する
  - 一時的な変更を戻し、`git diff e2e/` が空であることを確かめてから、`verification.md` だけをコミットする

**Checkpoint**: A の原因が spec の「A の切り分け」と一致し、待ちの条件(弱い/強い)が決まった。

---

## Phase 3: User Story 1 - 200% の文字でのフォーカスの E2E が webkit で安定して合格する (Priority: P1) 🎯 MVP

**Goal**: FR-015 のテストが、フォーカスによるスクロールが落ち着いてから位置を測る。

**Independent Test**: webkit で該当のテストを連続 30 回実行し、すべて合格する。

- [x] T003 [US1] `e2e/toolbar.spec.ts` の `does not overlap or scroll sideways with 200% text, and keeps the focused element visible (FR-015)` を直す(contracts §1、research §1、FR-001・FR-002・FR-008):
  - ファイルの中に、フォーカスした要素が「画面内」かつ「連続する2つのアニメーションフレームで `scrollY` と `top` が同じ」(T002 で強い条件に決めた場合は「前回の観測とも同じ」も)になるまで `expect.poll(...).toBe(true)` で待つ関数を1つ作る。`message` に何回目の Tab と要素の説明を入れる
  - ループの中で、textarea への `a` の入力の後、`overlap` を測る前に、フォーカスした要素が `main` の中のときだけこの関数で待つ
  - 判定の式(`target - bar.top`、textarea は `top + lineHeight`)、`toBeLessThanOrEqual(0.5)`、`checked > 3`、Tab の回数とキーは変えない
  - webkit で1回実行して合格することを確かめてからコミットする(例: `test: wait for focus scrolling to settle before measuring (026)`)
- [x] T004 [US1] 修正後の確認を `verification.md` に記録する(quickstart §2、SC-001、US1-1〜US1-3、US3-3): webkit で `--repeat-each=30`、chromium・firefox・mobile-360 で `--repeat-each=10`。すべて合格すること。1回でも失敗したら、失敗のメッセージ(要素)を記録し、待ちの不足か原因の判断の誤りかを切り分ける。判断の誤りなら差し戻しの条件、待ちの不足なら FR-005 の範囲で T003 を直してやり直す
- [x] T005 [US1] 隠れたことを見逃さないことを確かめて記録する(quickstart §3、US1-5、FR-008): コミットしない一時的な `page.addStyleTag` で、スクロールしてもツールバーの裏に残る状態を作り、修正後のテストが webkit・chromium で位置の判定により失敗することを確かめる。失敗のメッセージと使ったスタイルを記録し、一時的な変更を戻して `verification.md` だけをコミットする

**Checkpoint**: A が webkit で安定して合格し、本当に隠れたときは失敗する(MVP。これだけで CI の主因は解消する)。

---

## Phase 4: User Story 2 - ときどき失敗する E2E が安定して合格する (Priority: P2)

**Goal**: C〜G を、原因を確かめたうえで、待つべき画面の状態を待つよう直す。

**Independent Test**: 失敗した CI と同じプロジェクトで、各テストを連続 30 回実行し、すべて合格する。

### D: `e2e/diary-favorites.spec.ts` オフライン(SC-001)

原因は CI のログ(2つの `alert` の文)と 017 の前例から確定しているため、修正前の再現は任意とする(再現した場合は記録する)。

- [x] T006 [P] [US2] `e2e/diary-favorites.spec.ts` の `keeps the display and shows an error when pressed offline (SC-001)` を直す(contracts §2、research §3、FR-004):
  - オフラインにする前に、`page.getByRole('region', { name: '反応' }).getByRole('heading', { name: 'いいね' })` が見えることを待つ
  - `await expect(page.getByRole('alert')).toBeVisible()` を、`page.locator('.favorite-toggle').getByRole('alert')` が `インターネットに接続できません。接続を確認してから、もう一度お試しください` であることの `toHaveText` に置き換える
  - `aria-pressed="false"`、星マーク 0 件、`setOffline(false)` は変えない
  - firefox・webkit で1回ずつ合格することを確かめてからコミットする(例: `test: wait for reactions before going offline in favorites (026)`)
- [x] T007 [US2] D の確認を記録する(quickstart §5、SC-002、US2-2、US3-3): firefox・webkit で `--repeat-each=30`、chromium・mobile-360 で `--repeat-each=10`。すべて合格すること

### C: `e2e/diary-share.spec.ts` FR-020

- [x] T008 [US2] C の修正前の再現を試み、記録する(quickstart §4、research §4-C、FR-006、US2-1): chromium・mobile-360 でそれぞれ `--repeat-each=30`。失敗したらトレースで、Enter の後に選ばれたボタン(`aria-pressed`)、「共有用の内容を作っています」の有無、画像の取得の通信、エラー表示を確かめ、仮説 (a)〜(c) のどれかを記録する。再現しなければ、ファイル全体の1回の実行も行い、そのことを記録する。(b)・(c)(アプリの性能・不具合)なら差し戻しの条件に当たる
- [x] T009 [US2] C を直す(contracts §3、research §4-C): T008 で待ち方の問題と分かった場合はその状態を待つよう直す。再現しなかった場合は、推定の待ち不足(Enter の後に「1枚の画像」が `aria-pressed="true"` になったことを確かめてからプレビューを待つ)を直し、`verification.md` に推定であることを書く。期待値は変えない。1回合格を確かめてコミットする(T008 で差し戻しになった場合は行わない)
- [x] T010 [US2] C の確認を記録する(SC-002、US2-3、US3-3): chromium・mobile-360 で `--repeat-each=30`、firefox・webkit で `--repeat-each=10`。すべて合格すること

### E: `e2e/notebook.spec.ts` US2-1〜US2-6

- [x] T011 [US2] E の修正前の再現を試み、記録する(quickstart §4、research §4-E、FR-006、US2-1): chromium で `--repeat-each=30`。失敗したらトレースで、「前のページ」の状態、仮のページ・「ページを読み込んでいます」・再試行の表示の有無、「最初のページです」が DOM にあるか・見えないだけか、を確かめ、仮説 (a)・(b) のどちらかを記録する。アプリの状態の不整合・見た目の不具合なら差し戻しの条件に当たる
- [x] T012 [US2] **(2 回目の設計で取り消し。E はアプリの不具合と分かったため、T029〜T032 で扱う。このタスクは行わない)** E を直す(contracts §3、research §4-E): T011 で待ち方の問題と分かった場合だけ、その状態を待つよう直してコミットする。再現せず、推定の待ち不足も見当たらない場合は、テストを変えず、その判断と根拠を `verification.md` に書いてコミットする
- [x] T013 [US2] **(2 回目の設計で取り消し。T032 で扱う。このタスクは行わない)** E の確認を記録する(SC-002、US2-3、US3-3): chromium で `--repeat-each=30`(テストを変えた場合は他の3プロジェクトで `--repeat-each=10` も)。すべて合格すること

### F: `e2e/toolbar.spec.ts` US1-8(T003 と同じファイルのため、T003 の後)

- [x] T014 [US2] F の修正前の再現を試み、記録する(quickstart §4、research §4-F、FR-006、US2-1): firefox で `--repeat-each=30`。失敗したらトレースで、`GET /me` の応答(状態・時間)、表示された画面(読み込み中・エラー・ログイン画面)を確かめ、仮説 (a)・(b) のどちらかを記録する。サーバーの不具合なら差し戻しの条件に当たる
- [x] T015 [US2] F を直す(contracts §3、research §4-F): T014 で待ち方の問題と分かった場合はその状態を待つよう直す。再現しなかった場合は、`/profile` の見出しの表示をツールバーの確認の前に確かめる1行を加え、推定であることを `verification.md` に書く。ツールバーの確認は変えない。1回合格を確かめてコミットする
- [x] T016 [US2] F の確認を記録する(SC-002、US2-3、US3-3): firefox で `--repeat-each=30`、他の3プロジェクトで `--repeat-each=10`。すべて合格すること。あわせて webkit で FR-015 を1回実行し、T003 の修正と衝突していないことを確かめる

### G: `e2e/diary-tags-search.spec.ts` 取り消しの直後(unfollow・block・private)

- [x] T017 [US2] G の修正前の再現を試み、記録する(quickstart §4、research §4-G、FR-006、US2-1): webkit で `-g "right after" --repeat-each=30`(3つのテストが対象)。失敗したらトレースで、タグのチップの有無、条件のエラー(`alert`)、`POST /search` の応答(状態・時間)、「該当する日記はありません。」の有無を確かめ、仮説 (a)・(b) のどちらかを記録する。サーバーの不具合なら差し戻しの条件に当たる
- [x] T018 [US2] G を直す(contracts §3、research §4-G): T017 で待ち方の問題と分かった場合はその状態を待つよう直す。再現しなかった場合は、推定の待ち不足(Enter の後に「タグ「旅行」を外す」ボタンの表示を待ってから「検索」を押す。件数を数える前に `2 件見つかりました`・`1 件見つかりました` の表示を待つ)を、ループの中の取り消しの前と後の両方の検索に加え、推定であることを書く。件数(2 → 1)と B の日記が出ないことの確認は変えない。webkit で1回合格を確かめてコミットする
- [x] T019 [US2] G の確認を記録する(SC-002、US2-3、US3-3): webkit で `-g "right after" --repeat-each=30`、他の3プロジェクトで `--repeat-each=10`。すべて合格すること

**Checkpoint**: C〜G のそれぞれについて、再現の結果と原因(または推定)が記録され、30 回合格している(または差し戻しの記録がある)。

---

## Phase 5: User Story 3 - CI の E2E が合格し、他のテストに影響しない (Priority: P3)

**Goal**: 修正が合わさって、E2E 全体と CI が合格することを確かめる。

**Independent Test**: E2E 全体をローカルで1回実行し、PR の CI の結果を確認する。

- [x] T020 [US3] 全体の確認を記録する(quickstart §6、SC-004、SC-005、US3-1): `npm run verify` が合格すること、`npx playwright test`(4つのプロジェクトの全体)を1回実行してすべて合格すること(B の `list-likes.spec.ts` を含む)、`git diff --stat origin/main...HEAD` に `apps/`・`packages/`・`playwright.config.ts`・`.github/`・`package.json` の変更がないこと、`e2e/` の差分に禁止する直し方(`waitForTimeout`・`setTimeout`・`retries`・`test.skip`/`fixme`/`fail`・`timeout:`)がないことを確かめる。一時 postgres を止め、`.env` を戻したことも記録する
- [x] T021 [US3] フィーチャーブランチを push して PR(base: `main`)を作り、`verification.md` に PR の URL を記録する(US3-2、FR-009、SC-005)。CI の結果の確認は Code Reviewer / QA の段階で行う(main へのマージはしない)

---

---

# 2 回目(2026-12-14。QA の差し戻しと、E・H をこの Feature に含める人間の決定を受けて)

**前提**: T001〜T021 は実施済み(PR #34、047e8a7)。2 回目は、`origin/026-e2e-fix` の最新から始める。結果は `verification.md` の見出し「2 回目」以下に追記する(plan「SC-003 の記録方法」)。

**順序**: 再現 → (アプリの場合は)失敗する単体テスト → 修正 → 繰り返しの確認。H は原因が分からないため、最初に再現する。

---

## Phase 6: Setup と H の再現(ゲート)

- [x] T022 2 回目の環境を用意して記録する(quickstart §0・§7): 一時 postgres(55432)を起動し、`npx playwright --version` と同じ版の Docker イメージ `mcr.microsoft.com/playwright:v<版>-noble` で、Linux の WebKit が動くことを確かめる(例: `e2e/toolbar.spec.ts -g "US1-8" --project=webkit` を 1 回)。`verification.md` に「2 回目」の見出しを作り、実行日・コミット・イメージの名前と版・一時 DB のポートを書く。展開先・`.env`・`.certs/` の写しはコミットしない
- [x] T023 [US5] H の修正前の再現を試み、原因を記録する(quickstart §7・§9、research §10、FR-013、US5-1、SC-003):
  - macOS の webkit: `e2e/my-notebook.spec.ts -g "session is gone" --repeat-each=30`。再現しなければ、ファイル全体を `--repeat-each=10`
  - Linux の WebKit: 同じテストを 30 回。再現しなければ、ファイル全体を 10 回と、E2E 全体の webkit を 1 回(CI と同じ順序)
  - 失敗したら、トレースで次を確かめて (h1)〜(h3) のどれかを記録する: Cookie を消した時点で読み込み中だった通信(`/me/diaries?month=`・`/me/reactions/unread-count` など)、401 の後の移動、ツールバーのリンクが現れては消える(`Layout`・`RequireAuth` の作り直し)様子
  - 再現しなければ、そのことと、コードから推定した原因(research §10 の (h1))を記録する
  - (h2) の直し方が 025 の振る舞いの範囲を超える場合は、差し戻しの条件に当たる。記録をコミットして H を止める(A・E は続けてよい)

**Checkpoint**: H の原因(または推定)が記録され、Phase 9 の直し方が決まった。

---

## Phase 7: User Story 1(2 回目)- A をアプリで直し、Linux の WebKit でも合格する (Priority: P1) 🎯

**Goal**: 本文の 1 行の入力欄が、キーボードでフォーカスしたときにツールバーの裏に隠れない(FR-010)。A のテストは、失敗したときに原因を特定できる値を出す(FR-011)。

**Independent Test**: Linux の WebKit と macOS の webkit で、A のテストを連続 30 回実行し、すべて合格する。

- [x] T024 [US1] `e2e/toolbar.spec.ts` の FR-015 のテストの判定に、失敗時のメッセージを加える(contracts §5、FR-011):
  - `overlap` を測る `page.evaluate` で、同時に、要素(タグ名・`role`・ラベル)、`scrollY`、ツールバーの上端と高さ、`getComputedStyle(document.documentElement).scrollPaddingBottom` を読む
  - `expect(overlap, message).toBeLessThanOrEqual(0.5)` にする。式・閾値・`checked > 3`・待ち(`expectFocusScrollSettled`)は変えない
  - macOS の webkit で 1 回合格することを確かめてからコミットする(例: `test: report measurements when the focused element is hidden (026)`)
- [x] T025 [US1] Linux の WebKit で、修正前のアプリが失敗することを確かめ、直し方を決めて記録する(quickstart §7、research §7・§8、US1-6、FR-010):
  - T024 のコミットで `-g "FR-015" --project=webkit --repeat-each=5` を実行し、タグの入力欄で失敗することと、メッセージの値(overlap・`scrollY`・ツールバーの上端と高さ・`scroll-padding-bottom`)を記録する。失敗しなければ、差し戻しの条件として記録して Solution Architect へ戻す(前提が違う)
  - 展開先の `apps/web/src/styles.css` に、コミットしない一時的な規則(本文の 1 行の入力欄に `scroll-margin-bottom`。値は入力欄の下側の余白と枠を見込んだもの)を加えて、同じテストを 5 回実行する。結果を記録する
  - 5 回すべて合格し、macOS の webkit と chromium でも FR-015 が合格するなら **CSS の直し方**、そうでなければ **JS の補正**(research §8 の Decision)を採ると記録する
  - `verification.md` だけをコミットする
- [x] T026 [US1] (JS の補正を採る場合)失敗する単体テストを先に書く(contracts §5 の 1〜5、憲章 V): `apps/web/tests/` に、判定の関数と、`Layout` の `focusin` の登録・解除のテストを加える。jsdom には配置がないので、`getBoundingClientRect` と `scrollIntoView` を差し替えて確かめる。`npx vitest run <ファイル>` で、実装がないために失敗することを確かめてコミットする(例: `test: cover keeping a focused field above the toolbar (026)`)。CSS の直し方を採る場合は、jsdom ではスクロールを確かめられないため単体テストを作らず、T025 の修正前の失敗(Linux の WebKit の E2E)を失敗するテストとすることを `verification.md` に書く
- [x] T027 [US1] アプリを直す(research §8、contracts §5、FR-010):
  - JS の補正: `apps/web/src/lib/` に判定の関数のファイルを作り、`apps/web/src/components/Layout.tsx` で `focusin` を `useEffect` で登録・解除する。対象は本文の 1 行の入力欄で、ツールバーが表示されていて、隠れているときだけ `scrollIntoView({ block: 'nearest', inline: 'nearest' })` を呼ぶ
  - CSS の直し方: T025 で試した規則だけを `apps/web/src/styles.css` に加え、注記(014・026、WebKit の 1 行の入力欄)を書く
  - T026 のテストと既存の単体テストが合格し、`npm run verify` が合格することを確かめてコミットする(例: `fix: keep a focused text field above the toolbar on webkit (026)`)
- [x] T028 [US1] A の確認を記録する(quickstart §2・§3・§7、SC-001、SC-006、US1-1・US1-5・US1-7・US1-8、US3-3):
  - Linux の WebKit: `-g "FR-015" --repeat-each=30` が 30 回すべて合格する(SC-006)
  - macOS の webkit: 30 回すべて合格する(SC-001)
  - chromium・firefox・mobile-360: 各 10 回、すべて合格する
  - US1-5: コミットしない `page.addStyleTag`(quickstart §3)で隠れる状態を作り、修正後も webkit・chromium で位置の判定により失敗すること(補正で隠れたことを見逃さない)。メッセージに FR-011 の値が出ること
  - `e2e/toolbar.spec.ts` の全体を 4 つのプロジェクトで 1 回ずつ実行し、標準の文字の大きさのテスト(重なり・幅・下端など)が合格する(US1-8)
  - 一時的な変更を戻し、`verification.md` だけをコミットする

**Checkpoint**: A が Linux と macOS の WebKit で安定して合格する。

---

## Phase 8: User Story 4 - ノートをめくった後、ページが戻らない (Priority: P2)

**Goal**: めくった後に、自分が書いた古い `date` で開き直さない(FR-012)。023 と 025 の両方のノートに効く。

**Independent Test**: chromium で E のテストを連続 60 回実行し、すべて合格し、`notebook?date=` の要求が出ない。

- [x] T029 [US4] E の E2E のテストを強め、修正前のアプリで失敗を再現して記録する(contracts §6、quickstart §8、US4-1、SC-003、憲章 V):
  - `e2e/notebook.spec.ts` の `flips with the buttons, arrow keys and touch swipes, and the ends are disabled (US2-1〜US2-6)` で、最初の `shows` の後から `page.on('request')` で、`/notebook?` を含み `date=` を含む要求の URL を集め、テストの最後に 0 件であることを確かめる(`expect(urls).toEqual([])`)。ほかの判定は変えない
  - 修正前のアプリで、chromium で `--repeat-each=60` を実行し、失敗の回数と、失敗ごとの場所(ページが戻った・要求が出た)を記録する。1 回目(`verification.md` の E)と合わせ、`date=` の要求とページの戻りが同じ原因であることを確かめる
  - 60 回で 1 回も失敗しなければ、もう 60 回実行する。それでも失敗しなければ、そのことを記録し、T030 の単体テストを失敗するテストの根拠にする
  - テストと `verification.md` をコミットする(例: `test: assert no reopening request while flipping the notebook (026)`)。push は T031 の後にする
- [x] T030 [US4] 失敗する単体テストを先に書く(contracts §6 の 1〜5、research §9、憲章 V):
  - `apps/web/tests/notebook-state.test.ts` に、`consumeOwnWrite`(名前は例)の 1〜4 のテストを加える
  - `apps/web/tests/notebook.test.tsx` で、「めくりの URL の反映の前にもう一度めくる」順序を決定的に作れるかを試す。作れる場合は、最後にめくった先のページが表示され、`date=` の要求が出ないことのテストを加える。作れない場合は、その理由を `verification.md` に書く
  - 実装がないために失敗することを確かめてコミットする(例: `test: cover own url writes in the notebook (026)`)
- [x] T031 [US4] `Notebook` を直す(research §9、contracts §6、FR-012):
  - `notebook-state.ts` に判定の関数を加える
  - `Notebook.tsx` に、自分が書いた `date` の並び(`useRef<string[]>`)を加える。書き戻すときに足し、開く処理では、並びにある `date` の反映なら取り除いて開き直さない。外からの変化で開き直すときは、並びを空にする
  - Web Storage・`history.state` には書かない
  - T030 のテストと既存の単体テスト(reopens… / returns to the ?date= page… / writes nothing to Web Storage… / does not reopen the notebook on a flip…)が合格し、`npm run verify` が合格することを確かめてコミットする(例: `fix: do not reopen the notebook on its own url write (026)`)
- [x] T032 [US4] E の確認を記録する(quickstart §8、SC-007、US4-2〜US4-5):
  - chromium で `notebook.spec.ts -g "US2-1" --repeat-each=60` が、要求の確認を含めて 60 回すべて合格する(SC-007)
  - webkit・mobile-360 で各 10 回、すべて合格する(firefox は 023 から対象外)
  - `e2e/my-notebook.spec.ts`(025 の自分のノート)と `e2e/notebook.spec.ts` の全体を、chromium・webkit で 1 回ずつ実行し、`?date=` の再読み込み・「戻る」のテストを含めて合格する(US4-2・US4-4)
  - `verification.md` だけをコミットする

**Checkpoint**: E が直り、023・025 のノートの既存の振る舞いが保たれている。

---

## Phase 9: User Story 5 - セッションが切れた後の「自分の日記」の E2E が安定して合格する (Priority: P2)

**Goal**: H を、T023 で分かった原因に合わせて直す(FR-013)。

**Independent Test**: Linux と macOS の webkit で、H のテストを連続 30 回実行し、すべて合格する。

- [x] T033 [US5] (T023 の原因が (h2) アプリの場合)失敗する単体テストを先に書く(research §10、contracts §7、憲章 V): 繰り返しを起こしている処理の単体テストを `apps/web/tests/` に加え、修正前に失敗することを確かめてコミットする。(h1)・再現しない場合・(h3) は、このタスクを行わず、その理由を `verification.md` に書く
- [x] T034 [US5] H を直す(contracts §7、FR-013):
  - (h1)・再現しない場合: `e2e/my-notebook.spec.ts` の「session is gone」で、Cookie を消す前に、カレンダーの画面の読み込みの完了を待つ。画面の要素で分かるもの(月の日記の表示など。T023 で特定する)は要素で待つ。画面に出ないもの(件数が 0 のときのツールバーの件数の確認)は、`page.goto` の**前に**登録した `page.waitForResponse` で待つ。判定(`/login` へ移る、日記の本文が 0 件)は変えない。再現しなかった場合は、推定であることを `verification.md` に書く
  - (h2): T033 のテストが合格するよう、025 の振る舞いの範囲でアプリを直す。`npm run verify` が合格することを確かめる
  - (h3): 変更しない
  - 変更したらコミットする(例: `test: wait for the calendar to load before clearing the session (026)` / `fix: ... (026)`)
- [x] T035 [US5] H の確認を記録する(quickstart §7・§9、SC-008、US5-2〜US5-4):
  - Linux の WebKit と macOS の webkit で、`-g "session is gone" --repeat-each=30` が、それぞれ 30 回すべて合格する(SC-008)
  - chromium・mobile-360 で各 10 回、すべて合格する(firefox は 025 から対象外)
  - `my-notebook.spec.ts` の Edge Cases の 2 つのテスト(「session is gone」「signed in again」)が webkit・chromium で合格し、セッションが切れた状態で押すと `/login` へ移り、日記の本文が出ないこと(US5-2)。リンクが押せる状態になること(US5-3)
  - `verification.md` だけをコミットする

**Checkpoint**: H が安定して合格し、025 の Edge Cases の振る舞いが保たれている。

---

## Phase 10: User Story 3(2 回目)- 全体の確認と PR の更新 (Priority: P3)

- [x] T036 [US3] 全体の確認を記録する(quickstart §10、SC-004、SC-005、US3-1):
  - `npm run verify` が合格する
  - `npx playwright test`(4 つのプロジェクトの全体)を 1 回実行し、すべて合格する(B を含む)
  - `git diff --stat origin/main...HEAD -- apps packages playwright.config.ts .github package.json` に、research §11 のファイル以外が出ない(SC-004)
  - 追加した行(`grep '^+'`)に、禁止する直し方がない
  - 一時 postgres と Linux の WebKit の展開先を消し、`.env` を戻したことを記録する
- [x] T037 [US3] Linux の WebKit で、E2E 全体の webkit を 1 回実行し、すべて合格することを記録する(quickstart §7。CI の webkit と同じ環境での最後の確認。SC-005 の補助)。失敗したら、その項目を A〜H の方針(再現 → 原因 → 直し方)で扱い、記録する
- [ ] T038 [US3] `026-e2e-fix` に push して PR #34 を更新し、PR の本文に E・H を含めたこと、アプリの変更(FR-010・FR-012・FR-013)の要点を加える。`verification.md` に push したコミットを記録する(US3-2、FR-009)。CI の結果の確認は QA の段階で行う(main へのマージはしない)

---

## 受け入れ条件の対応(2 回目で更新)

| spec | タスク |
|---|---|
| SC-001 / US1-1 | T004(1 回目)、T028(macOS の webkit 30 回) |
| SC-002 / US2-3 | T007、T010、T016、T019(1 回目) |
| SC-003 / US2-1 / FR-003 / FR-006 / FR-013 の再現 | T002、T008、T011、T014、T017(1 回目)、T023(H)、T025(A の Linux)、T029(E) |
| SC-004 / FR-007 | 全タスクの「変更してよいファイル」、T020、T036 |
| SC-005 / US3-1 / US3-2 / FR-009 | T020・T021(1 回目)、T036、T037、T038(CI は QA) |
| SC-006 / US1-6 / US1-7 / FR-010 | T025、T026、T027、T028 |
| SC-007 / US4-1〜US4-5 / FR-012 | T029、T030、T031、T032 |
| SC-008 / US5-1〜US5-4 / FR-013 | T023、T033、T034、T035 |
| US1-2 / FR-001 | T003、T004(1 回目) |
| US1-3 / FR-002 | T003(1 回目)、T024(式・閾値を変えない) |
| US1-4 | T002(1 回目) |
| US1-5 / FR-008 | T005(1 回目)、T028 |
| US1-8(ほかのブラウザ・標準の文字の大きさ) | T028 |
| FR-011 | T024、T025、T028 |
| US2-2 / FR-004 | T006、T007(1 回目) |
| US2-4(C・F・G のアプリの不具合は差し戻し) | 1 回目の差し戻しの条件(該当なし) |
| US3-3 | T004・T007・T010・T016・T019(1 回目)、T028、T032、T035 |
| FR-005 | 全タスクの禁止事項、T036 |
| Edge Cases | T003・T005・T006(1 回目)、T028 |

## Dependencies & Execution Order

- 1 回目: T001 → T002 → T003 → T004 → T005、D・C・F・G は記録のとおり(実施済み)。T012・T013 は取り消し
- 2 回目:
  - T022 → T023(H のゲート)
  - A: T024 → T025 → T026 → T027 → T028(T022 の後。T023 と並べて進めてよい)
  - E: T029 → T030 → T031 → T032(T022 の後。A と別のファイルなので並べて進めてよい。ただし E2E の実行は順に行う)
  - H: T033 → T034 → T035(T023 の後。H がアプリの直しで `Layout.tsx` を変える場合は T027 の後)
  - T036 → T037 → T038(差し戻しになった項目を除くすべての後)
- push: 失敗するテストだけのコミット(T026・T029・T030・T033)は、対応する修正のコミットと一緒に push する(push の前の品質ゲートで単体テストが失敗するため)
- 差し戻しになった項目があっても、残りの項目と T036〜T038 は進めてよい。ただし PR #34 は、E と H を含めてすべて直り、CI が合格するまでマージしない(Spec Lead の方針)
