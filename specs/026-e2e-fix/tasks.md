---

description: "CI の E2E が失敗し続けている状態を直す の実装タスク"
---

# Tasks: CI の E2E が失敗し続けている状態を直す

**Input**: Design documents from `/specs/026-e2e-fix/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/e2e-waits.md, quickstart.md

**Tests**: この Feature の変更は E2E のテストそのものだけで、アプリの動作を変えるコードはない。憲章 V の「不具合を再現して失敗するテストを先に」は、各項目で、修正の**前**に修正前のテストの失敗を再現・観察して記録するタスク(ゲート)を置くことで満たす(FR-003・FR-006、SC-003)。テストの修正はその後に行う。

**Organization**: Phase 2 で A の原因を確かめ(ゲート)、Phase 3(US1)で A を直す。Phase 4(US2)で D と C・E・F・G を、それぞれ「再現 → 修正 → 30 回の確認」の順で扱う。Phase 5(US3)で全体と CI を確かめる。1つのタスクは1回のコミットで終わる大きさにする(記録だけのタスクも `verification.md` の更新を1回コミットする)。

**変更してよいファイル**: `e2e/toolbar.spec.ts`、`e2e/diary-favorites.spec.ts`、`e2e/diary-share.spec.ts`、`e2e/notebook.spec.ts`、`e2e/diary-tags-search.spec.ts`、記録の `specs/026-e2e-fix/verification.md`。`e2e/helpers/` は research §5 の条件を満たす場合だけ。`apps/`・`packages/`・`playwright.config.ts`・`.github/`・`package.json` は変更しない(FR-007、SC-004)。

**禁止する直し方(FR-005)**: 固定時間の待機(`waitForTimeout`、`setTimeout` を使う待ち)、制限時間の延長(`test.setTimeout`、アサーション・操作の `{ timeout }`)、`retries`、`test.skip`・`fixme`・`fail`、プロジェクトの除外、期待値の緩和(判定の式・閾値・件数・文言の確認の省略や `.first()` への置き換え)。

**差し戻しの条件**: 再現の結果がアプリの不具合を示す場合(A: スクロールが落ち着いた後もツールバーの裏に残る、C〜G: アプリの表示・通信・状態が揺れている)は、その項目のテストを直して合わせず、記録をコミットして要件定義(Requirements Analyst)へ差し戻す。他の項目は続けてよい。

**手元の環境**: 開発用 DB(5432)には触れず、quickstart §0 の一時 postgres を使う。`.env` の変更はコミットしない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)。ただし E2E は `workers: 1` で同じ一時 DB を使うため、実行そのものは順に行う
- **[Story]**: 対応するユーザーストーリー(US1、US2、US3)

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
- [ ] T004 [US1] 修正後の確認を `verification.md` に記録する(quickstart §2、SC-001、US1-1〜US1-3、US3-3): webkit で `--repeat-each=30`、chromium・firefox・mobile-360 で `--repeat-each=10`。すべて合格すること。1回でも失敗したら、失敗のメッセージ(要素)を記録し、待ちの不足か原因の判断の誤りかを切り分ける。判断の誤りなら差し戻しの条件、待ちの不足なら FR-005 の範囲で T003 を直してやり直す
- [ ] T005 [US1] 隠れたことを見逃さないことを確かめて記録する(quickstart §3、US1-5、FR-008): コミットしない一時的な `page.addStyleTag` で、スクロールしてもツールバーの裏に残る状態を作り、修正後のテストが webkit・chromium で位置の判定により失敗することを確かめる。失敗のメッセージと使ったスタイルを記録し、一時的な変更を戻して `verification.md` だけをコミットする

**Checkpoint**: A が webkit で安定して合格し、本当に隠れたときは失敗する(MVP。これだけで CI の主因は解消する)。

---

## Phase 4: User Story 2 - ときどき失敗する E2E が安定して合格する (Priority: P2)

**Goal**: C〜G を、原因を確かめたうえで、待つべき画面の状態を待つよう直す。

**Independent Test**: 失敗した CI と同じプロジェクトで、各テストを連続 30 回実行し、すべて合格する。

### D: `e2e/diary-favorites.spec.ts` オフライン(SC-001)

原因は CI のログ(2つの `alert` の文)と 017 の前例から確定しているため、修正前の再現は任意とする(再現した場合は記録する)。

- [ ] T006 [P] [US2] `e2e/diary-favorites.spec.ts` の `keeps the display and shows an error when pressed offline (SC-001)` を直す(contracts §2、research §3、FR-004):
  - オフラインにする前に、`page.getByRole('region', { name: '反応' }).getByRole('heading', { name: 'いいね' })` が見えることを待つ
  - `await expect(page.getByRole('alert')).toBeVisible()` を、`page.locator('.favorite-toggle').getByRole('alert')` が `インターネットに接続できません。接続を確認してから、もう一度お試しください` であることの `toHaveText` に置き換える
  - `aria-pressed="false"`、星マーク 0 件、`setOffline(false)` は変えない
  - firefox・webkit で1回ずつ合格することを確かめてからコミットする(例: `test: wait for reactions before going offline in favorites (026)`)
- [ ] T007 [US2] D の確認を記録する(quickstart §5、SC-002、US2-2、US3-3): firefox・webkit で `--repeat-each=30`、chromium・mobile-360 で `--repeat-each=10`。すべて合格すること

### C: `e2e/diary-share.spec.ts` FR-020

- [ ] T008 [US2] C の修正前の再現を試み、記録する(quickstart §4、research §4-C、FR-006、US2-1): chromium・mobile-360 でそれぞれ `--repeat-each=30`。失敗したらトレースで、Enter の後に選ばれたボタン(`aria-pressed`)、「共有用の内容を作っています」の有無、画像の取得の通信、エラー表示を確かめ、仮説 (a)〜(c) のどれかを記録する。再現しなければ、ファイル全体の1回の実行も行い、そのことを記録する。(b)・(c)(アプリの性能・不具合)なら差し戻しの条件に当たる
- [ ] T009 [US2] C を直す(contracts §3、research §4-C): T008 で待ち方の問題と分かった場合はその状態を待つよう直す。再現しなかった場合は、推定の待ち不足(Enter の後に「1枚の画像」が `aria-pressed="true"` になったことを確かめてからプレビューを待つ)を直し、`verification.md` に推定であることを書く。期待値は変えない。1回合格を確かめてコミットする(T008 で差し戻しになった場合は行わない)
- [ ] T010 [US2] C の確認を記録する(SC-002、US2-3、US3-3): chromium・mobile-360 で `--repeat-each=30`、firefox・webkit で `--repeat-each=10`。すべて合格すること

### E: `e2e/notebook.spec.ts` US2-1〜US2-6

- [ ] T011 [US2] E の修正前の再現を試み、記録する(quickstart §4、research §4-E、FR-006、US2-1): chromium で `--repeat-each=30`。失敗したらトレースで、「前のページ」の状態、仮のページ・「ページを読み込んでいます」・再試行の表示の有無、「最初のページです」が DOM にあるか・見えないだけか、を確かめ、仮説 (a)・(b) のどちらかを記録する。アプリの状態の不整合・見た目の不具合なら差し戻しの条件に当たる
- [ ] T012 [US2] E を直す(contracts §3、research §4-E): T011 で待ち方の問題と分かった場合だけ、その状態を待つよう直してコミットする。再現せず、推定の待ち不足も見当たらない場合は、テストを変えず、その判断と根拠を `verification.md` に書いてコミットする
- [ ] T013 [US2] E の確認を記録する(SC-002、US2-3、US3-3): chromium で `--repeat-each=30`(テストを変えた場合は他の3プロジェクトで `--repeat-each=10` も)。すべて合格すること

### F: `e2e/toolbar.spec.ts` US1-8(T003 と同じファイルのため、T003 の後)

- [ ] T014 [US2] F の修正前の再現を試み、記録する(quickstart §4、research §4-F、FR-006、US2-1): firefox で `--repeat-each=30`。失敗したらトレースで、`GET /me` の応答(状態・時間)、表示された画面(読み込み中・エラー・ログイン画面)を確かめ、仮説 (a)・(b) のどちらかを記録する。サーバーの不具合なら差し戻しの条件に当たる
- [ ] T015 [US2] F を直す(contracts §3、research §4-F): T014 で待ち方の問題と分かった場合はその状態を待つよう直す。再現しなかった場合は、`/profile` の見出しの表示をツールバーの確認の前に確かめる1行を加え、推定であることを `verification.md` に書く。ツールバーの確認は変えない。1回合格を確かめてコミットする
- [ ] T016 [US2] F の確認を記録する(SC-002、US2-3、US3-3): firefox で `--repeat-each=30`、他の3プロジェクトで `--repeat-each=10`。すべて合格すること。あわせて webkit で FR-015 を1回実行し、T003 の修正と衝突していないことを確かめる

### G: `e2e/diary-tags-search.spec.ts` 取り消しの直後(unfollow・block・private)

- [ ] T017 [US2] G の修正前の再現を試み、記録する(quickstart §4、research §4-G、FR-006、US2-1): webkit で `-g "right after" --repeat-each=30`(3つのテストが対象)。失敗したらトレースで、タグのチップの有無、条件のエラー(`alert`)、`POST /search` の応答(状態・時間)、「該当する日記はありません。」の有無を確かめ、仮説 (a)・(b) のどちらかを記録する。サーバーの不具合なら差し戻しの条件に当たる
- [ ] T018 [US2] G を直す(contracts §3、research §4-G): T017 で待ち方の問題と分かった場合はその状態を待つよう直す。再現しなかった場合は、推定の待ち不足(Enter の後に「タグ「旅行」を外す」ボタンの表示を待ってから「検索」を押す。件数を数える前に `2 件見つかりました`・`1 件見つかりました` の表示を待つ)を、ループの中の取り消しの前と後の両方の検索に加え、推定であることを書く。件数(2 → 1)と B の日記が出ないことの確認は変えない。webkit で1回合格を確かめてコミットする
- [ ] T019 [US2] G の確認を記録する(SC-002、US2-3、US3-3): webkit で `-g "right after" --repeat-each=30`、他の3プロジェクトで `--repeat-each=10`。すべて合格すること

**Checkpoint**: C〜G のそれぞれについて、再現の結果と原因(または推定)が記録され、30 回合格している(または差し戻しの記録がある)。

---

## Phase 5: User Story 3 - CI の E2E が合格し、他のテストに影響しない (Priority: P3)

**Goal**: 修正が合わさって、E2E 全体と CI が合格することを確かめる。

**Independent Test**: E2E 全体をローカルで1回実行し、PR の CI の結果を確認する。

- [ ] T020 [US3] 全体の確認を記録する(quickstart §6、SC-004、SC-005、US3-1): `npm run verify` が合格すること、`npx playwright test`(4つのプロジェクトの全体)を1回実行してすべて合格すること(B の `list-likes.spec.ts` を含む)、`git diff --stat origin/main...HEAD` に `apps/`・`packages/`・`playwright.config.ts`・`.github/`・`package.json` の変更がないこと、`e2e/` の差分に禁止する直し方(`waitForTimeout`・`setTimeout`・`retries`・`test.skip`/`fixme`/`fail`・`timeout:`)がないことを確かめる。一時 postgres を止め、`.env` を戻したことも記録する
- [ ] T021 [US3] フィーチャーブランチを push して PR(base: `main`)を作り、`verification.md` に PR の URL を記録する(US3-2、FR-009、SC-005)。CI の結果の確認は Code Reviewer / QA の段階で行う(main へのマージはしない)

---

## 受け入れ条件の対応

| spec | タスク |
|---|---|
| US1-1 / SC-001 | T004 |
| US1-2 / FR-001 | T003、T004 |
| US1-3 / FR-002 | T003(差分の確認は T020) |
| US1-4 / FR-003 | T002 |
| US1-5 / FR-008 | T005 |
| US2-1 / FR-006 / SC-003 | T008、T011、T014、T017(A は T002) |
| US2-2 / FR-004 | T006、T007 |
| US2-3 / SC-002 | T007、T010、T013、T016、T019 |
| US2-4(アプリの不具合は差し戻し) | T002、T008、T011、T014、T017 の差し戻しの条件 |
| US3-1 / SC-005 | T020 |
| US3-2 / FR-009 / SC-005 | T021 |
| US3-3 | T004、T007、T010、T013、T016、T019 |
| FR-005 / FR-007 / SC-004 | 全タスクの禁止事項、T020 |
| Edge Cases(落ち着かない・隠れたまま・D の読み込み失敗・別の通知・後始末) | T003(message と待ちの失敗)、T005、T006 |

## Dependencies & Execution Order

- T001 → T002(ゲート)→ T003 → T004 → T005
- D(T006 → T007)、C(T008 → T009 → T010)、E(T011 → T012 → T013)、G(T017 → T018 → T019)は、T001 の後ならどの順でもよい(別のファイル)。F(T014 → T015 → T016)は T003 の後(同じファイル)
- T020 は、差し戻しになった項目を除くすべての後。T021 は T020 の後
- MVP: T001〜T005 だけで CI の主因(A)は解消する見込み。差し戻しの項目があっても、残りの項目と T020・T021 は進めてよい(差し戻しの項目は `verification.md` と引き継ぎに明記する)
