---

description: "下部ツールバーの「自分の日記」から、自分のノートをめくって読む の実装タスク"
---

# Tasks: 下部ツールバーの「自分の日記」から、自分のノートをめくって読む

**Input**: Design documents from `/specs/025-my-diary-notebook-view/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。見た目だけの調整(CSS)は TDD の対象外。

**既存の振る舞いを確かめるテスト**: US2・US3・US5 は既存の 023・024 のノートと API がそのまま満たす設計(research.md §1・§3)のため、実装タスクがない。これらのテストは最初から成功しうる。**失敗した場合は不具合として扱い、そのストーリーの中に「失敗するテスト → 修正」のタスクを追加する**(テストの期待値を緩めない)。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存の追加・DDL の変更・マイグレーション・API の変更・ADR はない(research.md §7)。

**既存のテストの変更(憲章 V の記録)**: 本仕様 FR-001 は 014 FR-001(ツールバーは3項目)を置き換える。そのため次の既存テストの期待値を4項目に更新する。**検証している性質(項目の順序、リンク先、位置、現在の画面の表示、配置)は削らず、4項目で同じ厳しさで確かめる。** 理由をテストのコメントとコミットメッセージに書く。
- `apps/web/tests/app-shell.test.tsx` の `describe('Layout toolbar (014 US1)')`(項目の順序、`aria-current` の配列)と、「新しい反応」が3番目であることのテスト(4番目にする)(T002)
- `e2e/toolbar.spec.ts` の `ITEMS`(T004)

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US5)
- パスはリポジトリのルートからの相対パス
- `e2e/my-notebook.spec.ts`(新規)と `apps/server/tests/integration/notebook-pages.test.ts`、`apps/web/tests/notebook.test.tsx` は複数のタスクで追記する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

追加の準備はない(依存・設定の変更なし)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: `Layout` と `UserPage` が `useMe()` を使えるよう、jsdom のテストをログイン中の文脈で描く

**⚠️ CRITICAL**: このフェーズが終わるまで、US1・US4 の作業を始めない

- [x] T001 jsdom のテストで `Layout` と `UserPage` を `RequireAuth` の内側で描くようにする。`apps/web/tests/helpers.ts` に、`RequireAuth` で包んで描く補助(`/api/v1/me` は既存の `me`(handle `alice`)を返す mock)を加え、`apps/web/tests/app-shell.test.tsx` の `describe('Layout toolbar (014 US1)')` ほか `Layout` を描くテスト、`apps/web/tests/notebook.test.tsx` と `apps/web/tests/social.test.tsx` の `UserPage` を描くテストで使う。テストの期待値は変えない。製品コードは変えず、既存のテストがすべてそのまま通ることを確かめる(research.md §8。テストの準備の変更で TDD の対象外)

**Checkpoint**: 既存の jsdom のテストがすべて成功し、`Layout`・`UserPage` の中で `useMe()` を呼べる状態

---

## Phase 3: User Story 1 - ツールバーから自分のノートを開く (Priority: P1) 🎯 MVP

**Goal**: どの画面からでも下部ツールバーの「自分の日記」で、自分のノートを最新のページで開け、その画面で「自分の日記」が現在の画面として示される

**Independent Test**: 日記を3件(1月1日〜1月3日)書いた利用者 A でカレンダーからツールバーの「自分の日記」を選び、1月3日のページが A のノートとして表示され、「自分の日記」が `aria-current="page"` になる

### Tests for User Story 1 ⚠️

> **NOTE: 先に書き、失敗を確かめてから実装する**

- [x] T002 [US1] `apps/web/tests/app-shell.test.tsx` の `describe('Layout toolbar (014 US1)')` を 025 に合わせて更新・追加する(失敗を確かめる): (a) 項目が `[['自分の日記', '/users/alice'], ['みんなの日記', '/feed'], ['フォロー', '/connections'], ['新しい反応', '/reactions']]` の順(US1-1、FR-001。期待値の更新理由「025 FR-001 で4項目」をコメントに書く)、(b) 「新しい反応」が4番目(`getAllByRole('link')[3]`)、(c) 「自分の日記」がアイコン(`svg[aria-hidden="true"]`、style 属性なし)と `.toolbar__label` のラベルを持ち、アクセシブルネームが「自分の日記」(FR-002)、(d) ヘッダー(`navigation` 「メイン」)に `/users/alice` のリンクがない(FR-001)、(e) contracts/ui.md「現在の画面」の表のとおりの `aria-current`: `/users/alice` と `/users/alice?date=2026-01-02` で「自分の日記」だけ `page`、`/users/alice/diaries/2026-01-02`・`/users/bob`・`/users/ALICE`・`/calendar` で「自分の日記」は `null`、`/feed` で「みんなの日記」だけ `page`(US1-3、US1-4、FR-003)
- [x] T003 [P] [US1] `e2e/my-notebook.spec.ts` を新規作成し、US1 の e2e を書く(失敗を確かめる): A(1月1日・1月2日・1月3日)でログインし `/calendar` から、(1) ツールバーの4項目の順とラベル(US1-1)、(2) 「自分の日記」を選ぶと URL が `/users/<A>` になり、region「〇〇さんのノート」に 1月3日のページが表示され、`.diary-page` にリングノートの見た目(024 の `notebook-look.spec.ts` と同じ判定)がある(US1-2)、(3) 「自分の日記」が `aria-current="page"` で、上端の線と太字(色以外の手がかり)がある(US1-3)、(4) `/users/<A>` を直接開いても同じで、`/users/<B>` では `aria-current` がない(US1-4)、(5) ログアウト後の `/login`・`/signup`・`/recover`・`/privacy` にツールバーがない(US1-5)、(6) キーボードだけで Tab で「自分の日記」へ移り Enter で開ける(SC-003)、(7) A でログアウトし C でログインし直して「自分の日記」を選ぶと C の画面が開き A の日記が出ない、(8) セッションの Cookie を消してから「自分の日記」を選ぶとログイン画面になり、日記が出ない(Edge Cases)。`e2e/helpers/seed-session.ts` の `seedUser`・`seedTextDiaries`・`signInAs` を使う
- [x] T004 [P] [US1] `e2e/toolbar.spec.ts` の `ITEMS` に先頭の「自分の日記」(パスはログインした利用者の `/users/<handle>`。`signedIn` が返す利用者から作るよう、`ITEMS` を利用者を受け取る関数にする)を加え、既存の 360px・1280px の重なりと 44px、`html { font-size: 200% }` での重なりと横スクロールなし、下端の固定、キーボードの検査を4項目で行う(FR-004、SC-004。期待値の更新理由をコメントに書く)。実装前は「自分の日記」がないため失敗する

### Implementation for User Story 1

- [x] T005 [US1] `apps/web/src/components/icons.tsx` に `NotebookIcon` を追加し(既存の `Icon` を使い、縦長の表紙の矩形と左端の3つのリングの輪で描く。research.md §5)、`apps/web/src/components/Layout.tsx` のツールバーの先頭に「自分の日記」を加える。リンク先は `useMe().handle` から作る `/users/${me.handle}` とし、URL・クエリ・保存値から作らない(FR-007)。この項目の `NavLink` には `end` と `caseSensitive` を付ける(research.md §2)。ほかの3項目の振る舞いは変えない。T002 を通す。CSS は変えない(research.md §6)。T003・T004 の US1 部分が通ることを確かめる。360px・200% の検査が失敗した場合に限り、`apps/web/src/styles.css` の `.toolbar` の見た目のみを調整し、理由を CSS のコメントに書く

**Checkpoint**: ツールバーから自分のノートを開ける(MVP の入口)

---

## Phase 4: User Story 2 - 自分のノートのページをめくって読む (Priority: P1)

**Goal**: 自分のノートを 023 と同じ操作でめくれる。本人が非公開でも全件読める

**Independent Test**: A のノートで「前のページ」・←・右スワイプで 1月2日、1月1日 とめくれ、1月1日で「前のページ」が使えない

### Tests for User Story 2 ⚠️

- [x] T006 [P] [US2] `apps/server/tests/integration/notebook-pages.test.ts` に、本人のノートの結合テストを追加する: 公開設定が `private` の本人が `GET /users/<本人>/notebook`(指定なし・`before`・`after`・`date`)で 200 を受け、自分の日記を `hasOlder`・`hasNewer` でたどって全件読める(US2-6、FR-006、contracts/api.md 性質1)
- [x] T007 [US2] `e2e/my-notebook.spec.ts` に US2 の e2e を追加する: ツールバーから開いた A(非公開)のノートで、(1) 「前のページ」・←・タッチ端末の右スワイプで 1月2日、1月1日 へめくれ、めくる動き(`.notebook__turn`)が出る(US2-1)、(2) 1月1日で「前のページ」が disabled で「最初のページです」、1月3日で「次のページ」が disabled で「最後のページです」(US2-2、US2-3)、(3) `reducedMotion: 'reduce'` の文脈ではめくる動きが出ない(US2-4)、(4) 1月2日で再読み込み、別の画面へ移って「戻る」で 1月2日が出る(US2-5)、(5) A が非公開でも全ページ読める(US2-6)、(6) 日記1件だけの利用者では両方のボタンが disabled、(7) `/users/<A>?date=2026-01-09`(日記なし)と `?date=2026-13-40`(不正)で日記の内容を出さず「このページは開けません」が出る(Edge Cases)

**Checkpoint**: 自分のノートを 023 と同じ操作でめくれることを自動テストで固定した(実装の変更なし。失敗した場合は上の注記のとおり修正タスクを追加)

---

## Phase 5: User Story 3 - 自分の日記だけが表示される (Priority: P1)

**Goal**: 自分のノートとその応答に、本人以外の日記が1件も含まれない

**Independent Test**: A が B(公開)を承認済みでフォローし、B が 1月2日・1月4日に書いている状態で、A のノートをすべてめくり、A の3件だけが出て、`/notebook` の応答にも B の日記がない

### Tests for User Story 3 ⚠️

- [x] T008 [P] [US3] `apps/server/tests/integration/notebook-pages.test.ts` に結合テストを追加する: 閲覧者 A が公開の B を承認済みでフォローし、A と B が同じ日付(1月2日)に書いている状態で、`GET /users/<A>/notebook` の各読み方(指定なし・`date=2026-01-02`・`before`・`after`)の `items` がすべて `author.handle === A` で、B の日記の日付(1月4日)・本文が応答の JSON 文字列のどこにも現れない(US3-1、US3-2、FR-006、FR-007、SC-005、contracts/api.md 性質2)
- [x] T009 [US3] `e2e/my-notebook.spec.ts` に US3 の e2e を追加する: 上と同じ状態で、A がツールバーから自分のノートを開いて最初から最後までめくり、表示されるページが A の3件だけで 1月2日のページが A の日記であること、その間の `/api/v1/users/*/notebook` の応答をすべて記録し、B の本文・1月4日が含まれないこと(US3-1、US3-2、SC-005)、A のノートの本文・タグに `<script>` などを含めても文字として表示され、実行されないこと(Edge Cases、FR-013)、ツールバーの「自分の日記」のリンク先が `/users/<A>` で、`/users/<B>` を開いても「自分の日記」は現在の画面にならないこと(US3-3、FR-007)

**Checkpoint**: 他人の日記が混ざらないことをサーバーと画面の両方で固定した

---

## Phase 6: User Story 4 - 日記がまだないときに書き始められる (Priority: P2)

**Goal**: 日記0件の本人には、日記がないことと「絵日記を書く」を表示する。読み込みの失敗では表示しない

**Independent Test**: 日記0件の C で「自分の日記」を選び、「まだ絵日記がありません。」と「絵日記を書く」が出て、選ぶと記入画面が開く

### Tests for User Story 4 ⚠️

- [x] T010 [US4] `apps/web/tests/notebook.test.tsx` にテストを追加する(失敗を確かめる。T001 の補助で `me` は `alice`): (a) `/users/alice` で `/api/v1/users/alice/notebook?limit=10` が `{ items: [], hasOlder: false, hasNewer: false }` のとき、「まだ絵日記がありません。」とリンク「絵日記を書く」(`href="/diaries/new"`)が出て、めくるボタン・ノートの region がない(US4-1、FR-010)、(b) 既存の他人のページの0件のテスト(`carol`)では「絵日記を書く」が出ない(FR-015)、(c) `/users/alice` で notebook が 500 のとき、エラーが表示され「まだ絵日記がありません。」も「絵日記を書く」も出ない(FR-010、憲章 VIII)、(d) 「絵日記を書く」を選ぶと `/diaries/new` のルートが描かれる(US4-2)
- [x] T011 [P] [US4] `e2e/my-notebook.spec.ts` に US4 の e2e を追加する: 日記0件の C で「自分の日記」を選び、「まだ絵日記がありません。」と「絵日記を書く」が出て、めくるボタンがない。「絵日記を書く」をキーボードで選ぶと記入画面が開く(US4-1、US4-2、SC-003)。オフラインにして開き直すと0件の文ではなく失敗が表示される(FR-010)

### Implementation for User Story 4

- [x] T012 [US4] `apps/web/src/features/notebook/Notebook.tsx` の `empty` プロパティの型を `string` から `ReactNode` に広げ(`<p>{empty}</p>` のまま描く)、`apps/web/src/features/social/UserPage.tsx` で `useMe()` の `handle` と `user.handle` が同じときだけ `empty` を「まだ絵日記がありません。」+ `<Link to="/diaries/new">絵日記を書く</Link>` にする。他人のページの文字列・`notFound` は変えない(research.md §4、contracts/ui.md)。T010・T011 を通す

**Checkpoint**: 日記がまだない本人が、自分のノートから書き始められる

---

## Phase 7: User Story 5 - 自分のページから日記を開き、編集する (Priority: P3)

**Goal**: 自分のノートのページから閲覧画面を開き、既存の編集・削除を使える。いいねは付けられない

**Independent Test**: A のノートの 1月2日のページから閲覧画面を開き、編集の操作が使える

### Tests for User Story 5 ⚠️

- [x] T013 [US5] `e2e/my-notebook.spec.ts` に US5 の e2e を追加する: (1) A のノートの 1月2日のページで閲覧画面を開く操作を選ぶと `/users/<A>/diaries/2026-01-02` が開き、既存の編集・削除の操作がある。この画面ではツールバーの「自分の日記」は `aria-current` を持たない(US5-1、FR-003)、(2) 1月2日を削除してからツールバーの「自分の日記」で開き直すと、1月3日の前が 1月1日になる(US5-2)、(3) 自分のページにいいねのボタンがなく、B が付けたいいねとコメントの件数が表示される(US5-3、FR-009)

**Checkpoint**: すべてのユーザーストーリーが独立して確かめられる

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T014 [P] `e2e/my-notebook.spec.ts` に、自分のノートの画面(ページ表示と0件)で axe の違反がないこと、幅 360px でノートとツールバーに横スクロールがないこと、閲覧の後に `localStorage`・`sessionStorage`・IndexedDB に日記の内容・日付がなく、ほかの配信元への要求がないことを確かめる e2e を追加する(FR-004、FR-012、FR-013、SC-004。023 の `e2e/notebook.spec.ts`「privacy of reading」と同じ判定)
- [x] T015 [P] `apps/web/src/features/legal/PrivacyPage.tsx` を確認し、ツールバーの項目を列挙している記述がある場合だけ「自分の日記」を加える(列挙がなければ変更しない。閲覧範囲・保存の説明は変えない。plan.md「判断の記録」)。変更する場合は先に `apps/web/tests/privacy.test.tsx` に期待する文を加え、失敗を確かめる
- [x] T016 品質ゲートと回帰の確認: `npm run verify`(typecheck・lint・test・audit・secrets)と `npm run test:e2e` を実行し、023・024 の既存の e2e(`e2e/notebook.spec.ts`、`e2e/notebook-look.spec.ts`)と 014 の `e2e/toolbar.spec.ts` を含めてすべて成功することを確かめる(SC-006、FR-014、FR-015)。`quickstart.md` の「画面での確認」を手で行い、結果を PR の説明に書く

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 2(T001)**: すべての jsdom のテスト(T002、T010)の前提
- **US1(Phase 3)**: Phase 2 の後。US2・US3・US5 の e2e はツールバーから開く手順を含むため、T005 の後に成功する
- **US2・US3(Phase 4・5)**: サーバーの結合テスト(T006、T008)は Phase 2 にも US1 にも依存せず、いつでも書ける。e2e(T007、T009)は T005 の後
- **US4(Phase 6)**: Phase 2 の後。US1 とは独立(`/users/<C>` を直接開いても確かめられる)。e2e の T011 のツールバーからの手順は T005 の後
- **US5(Phase 7)**: T005 の後
- **Polish(Phase 8)**: すべてのストーリーの後

### Within Each User Story

- テスト → 失敗の確認 → 実装 → 成功の確認
- 失敗するテストのコミットは、通す実装のコミットと一緒に push する

### Parallel Opportunities

- T003・T004(別の e2e ファイル)は並行できる
- T006・T008 は同じファイルのため並行しない。ただし Phase 3 の作業とは並行できる
- T011 は T010(別のファイル)と並行できる
- T014・T015 は並行できる

## Parallel Example: User Story 1

```bash
# T002(jsdom)を書いた後、e2e を並行して書く
Task: "T003 e2e/my-notebook.spec.ts の US1"
Task: "T004 e2e/toolbar.spec.ts の ITEMS を4項目に"
# その後 T005 で実装し、T002〜T004 を通す
```

## Implementation Strategy

### MVP First (User Story 1 + 2 + 3)

1. Phase 2(T001)
2. US1(T002〜T005)でツールバーから自分のノートを開ける
3. US2・US3(T006〜T009)で、めくる操作と「自分の日記だけ」を固定する(P1 はすべて必須。US3 は憲章 II・III に関わる)
4. ここで止めても、要望の中心(自分のノートをめくって読む)を届けられる

### Incremental Delivery

1. MVP → US4(0件のときの「書く」)→ US5(閲覧画面への入口の確認)→ Polish
2. 各段階で `npm run verify` を通す

## 受け入れ条件の対応表

spec.md のすべての受け入れ条件・要件・成功基準を、少なくとも1つのタスクで扱う。

| 対象 | タスク |
|---|---|
| US1-1 | T002、T003、T004、T005 |
| US1-2 | T003、T005 |
| US1-3 | T002、T003、T005 |
| US1-4 | T002、T003、T005 |
| US1-5 | T003(ログイン前の画面にツールバーがない。既存の 014 のテストも維持) |
| US2-1〜US2-5 | T007 |
| US2-6 | T006、T007 |
| US3-1、US3-2 | T008、T009 |
| US3-3 | T002、T005、T009 |
| US4-1 | T010、T011、T012 |
| US4-2 | T010、T011、T012 |
| US5-1 | T013 |
| US5-2 | T013 |
| US5-3 | T013(サーバー側は既存の「shows my own notebook without likes」) |
| Edge: 1件だけのノート | T007 |
| Edge: 別の端末での追加・削除は開き直しで反映 | T013(削除後に開き直す)。自動反映しないのは 023 の設計のまま |
| Edge: 読み込みの失敗を0件や端として出さない | T010、T011(0件)、023 の既存テスト(端の失敗) |
| Edge: 日付の URL に日記がない・不正 | T007 |
| Edge: HTML・スクリプトに見える文字列 | T009 |
| Edge: 360px・200% で重ならない | T004、T014 |
| Edge: セッション切れ | T003 |
| Edge: 別の利用者でログインし直し | T003 |
| FR-001 | T002、T003、T004、T005 |
| FR-002 | T002、T005 |
| FR-003 | T002、T003、T005、T009、T013 |
| FR-004 | T004、T005、T014 |
| FR-005 | T003、T005 |
| FR-006 | T006、T008、T009 |
| FR-007 | T002、T005、T008、T009 |
| FR-008 | T003、T007(024 の見た目は T003 の判定と既存の `notebook-look.spec.ts`) |
| FR-009 | T013 |
| FR-010 | T010、T011、T012 |
| FR-011 | 設計で満たす(保存・送信の追加なし。plan.md)。T014(ほかの配信元への要求なし)、T016(サーバーの変更なし) |
| FR-012 | T014 |
| FR-013 | T009、T014 |
| FR-014、FR-015 | T010(b)、T016 |
| SC-001 | T003(1回の選択で最新のページ) |
| SC-002 | 023 と同じ経路・API のため、T016 で既存の `e2e/performance.spec.ts`・023 の計測が成功することを確かめる(plan.md Performance Goals) |
| SC-003 | T003、T011 |
| SC-004 | T004、T014 |
| SC-005 | T008、T009 |
| SC-006 | T016 |
