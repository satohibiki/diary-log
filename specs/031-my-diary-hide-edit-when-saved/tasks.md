---

description: "自分のノートで、今日の日記を保存済みなら「今日の日記を編集」のページを置かない の実装タスク"
---

# Tasks: 自分のノートで、今日の日記を保存済みなら「今日の日記を編集」のページを置かない

**Input**: Design documents from `/specs/031-my-diary-hide-edit-when-saved/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**(テストのコミットと実装のコミットをまとめて push する)。push してよい区切りは下の「push の区切り」の2か所だけとする。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存の追加・DDL・API・共有の型・保存形式・マイグレーション・ADR はない(research.md §8)。サーバー(`apps/server`)と共有の型(`packages/shared`)は変更しない。029 の spec・plan・tasks は書き換えない(031 spec の「029 との差分」表を正とする)。

**E2E の「今日」**: 029 と同じく、`e2e/my-notebook-today.spec.ts` はブラウザの時計を `2026-01-05T10:00:00` に固定する。

## 既存テストの変更の記録(憲章 V)

plan.md「既存テストの変更」の各行を、下のタスクで**期待値を新しい振る舞いに置き換える(削除・無効化・緩和はしない)**。「編集の今日のページが出る」ことを確かめていた箇所は、「出ない」ことと代わりに出るものを確かめる形にする。各テストのコメントとコミットメッセージに「031 FR-xxx による仕様変更(029 Q3 を A に改めた)」と理由を書く。

| plan.md の # | ファイル | 理由(031) | タスク |
|---|---|---|---|
| S1〜S4、S6、S8 | `apps/web/tests/notebook-state.test.ts` | FR-001〜FR-003、FR-005 | T001 |
| S5、S7 | `apps/web/tests/notebook-state.test.ts` | FR-004 | T005 |
| U-c、U-d、U-f、U-g、U-l | `apps/web/tests/notebook-today.test.tsx` | FR-001、FR-002、FR-004、FR-007、FR-008 | T002 |
| U-a、U-b、U-e、U-j、U-k | `apps/web/tests/notebook-today.test.tsx` | FR-004 | T006 |
| N1 | `apps/web/tests/notebook.test.tsx` | FR-004 | T007 |
| U-h、U-i | `apps/web/tests/notebook-today.test.tsx` | FR-008、FR-001(Edge Cases) | T011 |
| P3、P5、P9(今日の日記があるノートの部分) | `e2e/my-notebook-today.spec.ts` | FR-001〜FR-003、FR-008、FR-010 | T003 |
| P1、P2、P6、P7、P8、P9(保存後の部分) | `e2e/my-notebook-today.spec.ts` | FR-004 | T008 |
| P4 | `e2e/my-notebook-today.spec.ts` | FR-007 | T012 |

`apps/web/tests/diary-editor.test.tsx` の既存のテストは変えずに通す(T010)。上の一覧にない既存テストが失敗した場合は、実装を止めて plan.md に追記してから進める。

## push の区切り(品質ゲート。監査 H1)

pre-push フック(`.githooks/pre-push`)は `npm run verify`(vitest を含む)を実行する。T004 で `todayMode()` から `edit` をなくすと、置き換え前の既存テスト(S5・S7、U-a・U-b・U-e・U-h・U-i・U-j・U-k、N1)が落ち、T009 で `todaySaved()` の `index` を直すまでは保存した直後に裏表紙が出る。そのため、push は「既存テストの置き換えと、それを通す実装がそろった時点」だけにする。

| # | push する時点 | 含むタスク | その時点で落ちる既存テストがないことの根拠 |
|---|---|---|---|
| 1 | T012 のあと | T001〜T012 | T004 で落ちる既存テストのうち、S5・S7 は T005、U-a・U-b・U-e・U-j・U-k は T006、N1 は T007、U-h・U-i は T011 で置き換え、T004・T009 の実装で通る。E2E(pre-push では動かないが、push 1 の前に実行する)の P3・P5・P9 は T003、P1・P2・P6〜P9 は T008、P4 は T012 で置き換える。T004 より前に置き換える S1〜S4・S6・S8 は T001、U-c・U-d・U-f・U-g・U-l は T002。push の前にローカルで `npm run verify` と `npx playwright test e2e/my-notebook-today.spec.ts` を実行し、すべて成功を確かめる |
| 2 | T015 のあと | T013〜T015 | T013・T014 は新しいテストの追加だけで、既存テストの期待値を変えない。T015 で T013・T014 が通る。push の前に `npm run verify` を実行する |

- T001〜T011 の途中、T013〜T014 の途中では push しない(コミットは各タスクで行う)。
- push 1 の前に、上の一覧にない既存テストが落ちた場合は、止めて plan.md に追記してから進める。
- **実際の push(記録)**: T013〜T015 の実装を最初の実装コミットにまとめたため、push は2回に分けず、T017 のあとに1回(`e6d8aba`)行った。レビューの修正(再試行の連打・フォーカスの記録)は、そのあとの別コミットで push する。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(031 の US1〜US4)
- パスはリポジトリのルートからの相対パス
- `apps/web/tests/notebook-today.test.tsx`・`apps/web/src/features/notebook/Notebook.tsx`・`apps/web/src/features/notebook/notebook-state.ts`・`apps/web/tests/notebook-state.test.ts`・`e2e/my-notebook-today.spec.ts` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定・DDL の追加なし。research.md §8)。

## Phase 2: Foundational (Blocking Prerequisites)

該当なし。今日のページを置く条件(`todayPageIn()`)は US1 の中心そのものなので、US1 で扱う。

---

## Phase 3: User Story 1 - 今日の日記を書いた日は、ノートに編集のページが出ない (Priority: P1) 🎯 MVP

**Goal**: 今日の日記がある自分のノートは、今日の日記のページの次が裏表紙になり、「今日の日記を編集」のページ・編集の入力欄がどこにも出ない

**Independent Test**: 1/1〜1/3 と 1/5(今日)の日記がある利用者 A で自分のノートを開き、1/5 の次が裏表紙であること、「今日の日記を編集」の見出しを持つページがないことを確かめる

### Tests for User Story 1 ⚠️

- [x] T001 [US1] `apps/web/tests/notebook-state.test.ts` の `today page (029)` の組を、plan.md S1〜S4・S6・S8 のとおり置き換える(組の名前に「031」を足す): (1) `todayPageIn(items, newerEnd, todayDate)` は `todayDate` が `null`・`newerEnd` が false・最後の日記が今日のとき false、最後の日記が今日より前・後(`clock-behind`)・0件で true、(2) `hasTodayPage` が最後の日記が今日なら false(今の確認は残す)、(3) `todayMode` は最後の日記が今日なら `null`、`todayWritten()` のあとは `saved`、`new`・`clock-behind` は今のまま、`edit` を返す場合がない、(4) 今日の日記ありで `backIndex = items.length`、`sheetAt(items.length)` が `'back'`、`canFlip` は裏表紙で「次」不可、`flip` で 1/5 → 裏表紙 → 1/5(めくる紙は 1/5 の日記で `'today'` を含まない)、(5) `openIndex` の表(data-model.md §3): 今日の日記ありで指定なし → `items.length - 1`、`today` → `items.length - 1`、`back` → `items.length`、今日の日記なし・0件・他人のノートは今のまま、(6) 今日の日記がある状態で `todaySaved(s, item(5))` が `s` を返す(置き換えの分岐がない)、(7) 今日の日記ありで `jump('back')` が 1/5 から1枚(`blanks: 0`)、1/3 から `index = items.length` へ `blanks: 3`、`jumpLoaded` で新しい側が `end` になり最後が今日なら `index` が裏表紙。失敗を確かめる(US1-1〜US1-5、FR-001〜FR-003、FR-005、T5)
- [x] T002 [US1] `apps/web/tests/notebook-today.test.tsx` の 029 US2 の組(`today page: editing today in my notebook (029 US2)`)を `today page: when today is already written (031 US1)` に改め、plan.md U-c・U-d・U-f・U-g・U-l のとおり置き換える。各テストのコメントに理由を書く: (1) 1/1〜1/3・1/5 で開くと 1/5 のページ(今のまま)、(2) 「次のページ」で裏表紙、読み上げ「裏表紙。これより後ろのページはありません」、見出し「今日の日記を編集」・文章の入力欄がない。「前のページ」で 1/5(U-c、U-l)、(3) 1/3 で「裏表紙へ」→ 裏表紙、1/5 で「裏表紙へ」→ 1枚のめくりで裏表紙(US1-4、US1-5)、(4) 表紙から裏表紙までめくっても、`PUT /api/v1/me/diaries/2026-01-05` と `GET /api/v1/users/alice/diaries/2026-01-05` の要求がなく、どのページにも入力欄・「保存する」がない(U-d。US1-7、SC-001)、(5) 同じ操作のあと `loadDraft('alice', '2026-01-05')`・`loadNewDraft('alice', '2026-01-05')` がない(U-g。FR-008、FR-010)、(6) 自分の ID の相手のページ(`/users/alice`)をツールバーを通さずに開いても同じく 1/5 の次が裏表紙(US1-6)、(7) 日記のページに編集・削除がなく件数・星・リンクが今のまま(既存のテストを変えずに残す。US1-8)、(8) 新しく書いて保存し、読み直しに失敗したとき: 今日のページは見出し「今日のページ」と「保存しました。ノートのページを更新できませんでした」「再試行」で、文章の入力欄・「保存する」がない。めくって離れて戻っても同じ。`PUT` を送らない(U-f。FR-004、憲章 VIII)。端末の日付の遅れ(clock-behind)のテストは変えずに残す。失敗を確かめる(US1-1〜US1-8、FR-001〜FR-003、FR-007、FR-008、FR-010)
- [x] T003 [P] [US1] `e2e/my-notebook-today.spec.ts` の 029 US2 の組を `US1 (031): today is already written` に改め、plan.md P3・P5・P9(今日の日記があるノートの部分)のとおり置き換える: (1) 1/5 を seed して「自分の日記」→ 1/5 のページ、「次のページ」(と →、左スワイプ)で裏表紙、めくりの枠が出る、裏表紙から「前のページ」で 1/5(US1-1〜US1-3)、(2) 1/3 から「裏表紙へ」で裏表紙、1/5 から「裏表紙へ」で1枚のめくり(US1-4、US1-5)、(3) 表紙から裏表紙までめくって `editHeading` が `toHaveCount(0)`、`textarea` がない(US1-7、SC-001)、(4) 1/5 のページの件数・星・「コメントを見る」と、「編集する」「削除する」がないこと(029 のテストを残す。US1-8)、(5) 今日の日記があるノートをめくっても IndexedDB `diary-drafts` に今日の書きかけがない(P9 の前半。FR-010)。`editHeading` は「出ないこと」の確認にだけ使う。失敗を確かめる

### Implementation for User Story 1

- [x] T004 [US1] `apps/web/src/features/notebook/notebook-state.ts` に `todayPageIn()` を加え、`hasTodayPage()`・`openIndex()` をそれで書き直し、`todayMode()` の戻り値を `'new' | 'saved' | 'clock-behind' | null` にする(`edit` を削除、`todayWritten` は `saved`)。`todaySaved()` の置き換えの分岐を消す(data-model.md §3、research.md §1、§2)。同じコミットで型を追従する: `apps/web/src/features/notebook/TodayPage.tsx` の `TodayMode` を同じ値にし、`DiaryForm` の `target` を新規だけにし、`saved` のときは入力欄を描かず見出し「今日のページ」・失敗の文・「再試行」だけを描く(contracts/ui.md §1)。`apps/web/src/features/notebook/Notebook.tsx` の `todayAnnouncement()` から編集の文を消し、`saved` の文「今日のページ。今日の日記は保存しました」を加える。コメントの 029 FR の参照は、変えた部分だけ 031 FR に書き換える。T001・T002・T003 を通す

**Checkpoint**: 今日の日記がある日は、ノートに編集のページが出ない。**ここではまだ push しない**: 保存後の置き換え(US2)の既存テスト(S5・S7、U-a・U-b・U-e・U-j・U-k、N1)と U-h・U-i、E2E の P4 が落ちたままで、保存した直後に裏表紙が出る(T009 で直る)。push 1 は T012 のあと

---

## Phase 4: User Story 2 - 今日のページで書いて保存すると、今日の日記のページに変わる (Priority: P1)

**Goal**: 今日のページで新しく書いて保存すると、同じ位置が今日の日記のページになり、その次が裏表紙になる。編集の入力欄には変わらない

**Independent Test**: 今日の日記がない利用者 A で今日のページから保存し、今日のページが 1/5 の日記のページに置き換わり、次が裏表紙であることを確かめる

### Tests for User Story 2 ⚠️

- [x] T005 [US2] (T001 の組に続けて)`apps/web/tests/notebook-state.test.ts` の `todaySaved` のテストを plan.md S5・S7 のとおり置き換える: (1) 今日のページ(`index` 3)で `todaySaved(s, item(5))` → `items` の最後に 1/5、`index` 3 のまま、`sheetAt(3)` が 1/5、`sheetAt(4)` が `'back'`、`hasTodayPage` が false、`turn`・`seq` は変わらない、(2) 裏表紙(`index` 4)で保存が終わると `index` 4 のまま裏表紙(029 の `index + 1` の置き換え。監査 M1)、日記のページ・表紙では `index` を変えない、(3) `todayWritten()` のあとに `todaySaved()` すると今日のページがなくなる、(4) `todayDate` と違う日付・今日のページがないときは `s` のまま、`latestDate` は今のまま。失敗を確かめる(FR-004、T6)。T001 と同じファイルのため、T004 のあとに行う
- [x] T006 [US2] `apps/web/tests/notebook-today.test.tsx` を plan.md U-a・U-b・U-e・U-j・U-k のとおり置き換える: (1) 今日のページで保存 → `POST`、読み直し、同じ位置に 1/5 のページ(本文が表示され、めくりの枠 `.notebook__turn` がない)、矢印の行の下の `role="status"` に「保存しました」、見出し「今日の日記を編集」がない、`router.state.location.search` が `?date=2026-01-05`、「次のページ」で裏表紙、「前のページ」で 1/3(U-a。US2-2、US2-3)、(2) 「保存する」にフォーカスがあった(キーボードで押した)とき、保存後のフォーカスが「次のページ」(U-b)、(3) 「保存しました」はめくると消える、(4) 読み直しの失敗(T002 (8))のあと「再試行」で読み直せたら、同じ位置に 1/5 のページになり、失敗の文が消え、次が裏表紙(U-e。憲章 VIII)、(5) 監査 M1 の2件: 保存中に 1/3 へ移って成功 → 1/3 のまま、「保存しました」と `?page=today` なし、「次のページ」で 1/5、もう1回で裏表紙。裏表紙へ移って成功 → 裏表紙のまま、「前のページ」で 1/5(U-j)、(6) 保存の日付(監査 L3)・監査 L4 のテストの `todayHeading('今日の日記を編集')` を、1/5 のページと裏表紙の確認に置き換える(U-j)、(7) 0件のノートで保存 → 表紙 → 1/5 → 裏表紙、編集の見出しなし(U-k。US2 の 0件の場合)、(8) 保存の失敗(接続なし・必須の項目不足・409)は今のテストを変えずに残す(US2-5、FR-011)、(9) 保存後に `?date=2026-01-05` で開き直す(再読み込みに当たる)と 1/5 のページで、次が裏表紙(US2-4。監査 L2)。失敗を確かめる(US2-1〜US2-5、FR-004、FR-011)
- [x] T007 [P] [US2] `apps/web/tests/notebook.test.tsx` の「becomes the front cover, the diary, the edit today page and the back cover after saving in the today page (US4-5)」を plan.md N1 のとおり、保存後に 表紙 → 1/5 のページ → 裏表紙 で、見出し「今日の日記を編集」がないことを確かめる形に置き換える。テストの名前とコメントに理由を書く。失敗を確かめる(FR-004)
- [x] T008 [P] [US2] `e2e/my-notebook-today.spec.ts` を plan.md P1・P2・P6・P7・P8・P9(保存後の部分)のとおり置き換える: (1) US1-7(029): 保存 → 同じ位置に 1/5 のページ、「保存しました」、URL `?date=2026-01-05`、「次のページ」で裏表紙、`editHeading` なし(P1)、(2) US1-8(029): 保存後の確認を 1/5 のページで行い、閲覧画面・編集画面の確認は残す(P2)、(3) US4-5(029): 0件から保存 → 表紙 → 1/5 → 裏表紙(P6)、(4) US5-3(029): A の保存後は 1/5 のページ、B 側の確認は残す(P7)、(5) SC-006: キーボードだけで書いて保存し、フォーカスが「次のページ」にあり、Shift+Tab などで「前のページ」へ移れる(P8)、(6) T6: スクリプトの文字列を保存すると 1/5 のページに文字として表示され、実行されない。a11y(axe)は 1/5 のページと今日のページで確かめる(P9)、(7) 保存後に再読み込み → 1/5 のページ(031 US2-4)。失敗を確かめる

### Implementation for User Story 2

- [x] T009 [US2] `apps/web/src/features/notebook/notebook-state.ts` の `todaySaved()` を、最後に加えて `index` を変えないようにし、`todayWritten` を外す(data-model.md §3)。`apps/web/src/features/notebook/Notebook.tsx` の `refreshToday` に、表示中が今日のページだったときの「保存しました」(`todayNotice`。矢印の行の下の `role="status"`。めくる・表紙へ・裏表紙へ・開き直すときに消す)と、フォーカスが今日のページの中または `body` にあったときに反映のあと「次のページ」へ移す処理を加える(contracts/ui.md §2、research.md §3、§4)。T005・T006・T007・T008 を通す
- [x] T010 [US2] 使われなくなったものを消す: `apps/web/src/features/notebook/TodayPage.tsx` の `version`・`saveHadFocusRef`・`saved` と `role="status"`・`onEdit` の受け渡し、`apps/web/src/features/diary/DiaryForm.tsx` の `focusSaveWhenReady`・`onEdit`(contracts/ui.md §3、research.md §2)。振る舞いを変えない削除(TDD の対象外)で、`apps/web/tests/diary-editor.test.tsx` の既存のテストを変えずに通し、T006〜T008 が通ったままであることを確かめる

**Checkpoint**: 今日のページで書いて保存すると、ノートの中で今日の日記のページになる(US1 + US2 = MVP)。**ここではまだ push しない**: U-h・U-i は T011、E2E の P4 は T012 で置き換える

---

## Phase 5: User Story 3 - 今日の日記は閲覧画面から編集画面で直す (Priority: P2)

**Goal**: 今日の日記は、ノートの今日の日記のページ → 閲覧画面 → 既存の編集画面で直せる。編集画面の書きかけは今のまま戻る

**Independent Test**: 1/5 のページから閲覧画面 → 編集画面で直して保存し、自分のノートの 1/5 が直した内容になることを確かめる

### Tests for User Story 3 ⚠️

- [x] T011 [US3] `apps/web/tests/notebook-today.test.tsx` を plan.md U-h・U-i のとおり置き換える: (1) `saveDraft('alice', '2026-01-05', …)` で編集の書きかけを置いた状態で自分のノートを開くと、1/5 のページ・裏表紙に入力欄がなく、`/diaries/2026-01-05/edit` を開くとその書きかけが戻り、書きかけは消えていない(U-h。US3-3、FR-008)、(2) 1/5 の日記を(閲覧画面の削除の応答で)消したあとに自分のノートを開くと、今日のページ(「今日の日記を書く」)で開く(U-i。Edge Cases)、(3) 1/5 のページの閲覧画面へのリンクの `href` が `/diaries/2026-01-05`(既存の部品のまま。US3-1)。実装の変更は見込まない(T004・T009 のあとで通る)。通らなければ止めて plan.md に追記する
- [x] T012 [P] [US3] `e2e/my-notebook-today.spec.ts` の 029 US2「saves the edit, stays on the today page and shows the new content on the diary page」を plan.md P4 のとおり置き換える: 1/5 のページから閲覧画面を開き、「編集する」から編集画面で文章を直して保存し、「自分の日記」→ 1/5 のページが直した内容、「次のページ」で裏表紙(US3-1、US3-2、SC-006)。029 US3-3 の e2e(P5)は T003 で置き換え済み。実装の変更は見込まない

**Checkpoint**: 今日の日記を直す導線は既存の編集画面の1つ(FR-007)。**push 1**: ここで `npm run verify` と `npx playwright test e2e/my-notebook-today.spec.ts` が成功することを確かめ、T001〜T012 をまとめて push する

---

## Phase 6: User Story 4 - 今日のページの URL を開いたときに、今日の日記があれば日記のページを表示する (Priority: P2)

**Goal**: `?page=today` を、今日の日記を保存した後に開くと、今日の日記のページを表示し、URL を `?date=<今日>` に置き換える

**Independent Test**: `?page=today` の URL を控え、記入画面で今日の日記を保存してから控えた URL を開く。1/5 のページが表示され、URL が `?date=2026-01-05` になることを確かめる

### Tests for User Story 4 ⚠️

- [x] T013 [US4] `apps/web/tests/notebook-today.test.tsx` の 029 US5・US6 の組に追加する: (1) 1/1〜1/3・1/5 で `/users/alice?page=today` を開くと 1/5 のページ、`router.state.location.search` が `?date=2026-01-05`、`router.state.historyAction` が `REPLACE`(履歴を増やさない)、`GET /users/alice/diaries/2026-01-05` の要求がない、開き直しの要求(2回目の `notebook?limit=10`)がない(US4-1、FR-005、T2)、(2) 同じ URL を開き直しても同じ(US4-1)、(3) 今日の日記がなければ `?page=today` は今日のページ(029 のテストを変えずに残す。US4-2)、(4) 他人のノートの `?page=today`・`?page=TODAY` は開けない(029 のテストを変えずに残す。US4-3)。失敗を確かめる(US4-1〜US4-3、FR-005)
- [x] T014 [P] [US4] `e2e/my-notebook-today.spec.ts` の US6(029)の組に追加する: 今日の日記がない日に `?page=today` を開き、別のページ(記入画面)で 1/5 を保存してから「戻る」で `?page=today` に戻ると 1/5 のページ、URL が `?date=2026-01-05`、もう一度「戻る」で `?page=today` に戻らない(US4-1)。029 US6-4(今日のページで再読み込み・戻る・進む)は変えずに残す。失敗を確かめる

### Implementation for User Story 4

- [x] T015 [US4] `apps/web/src/features/notebook/Notebook.tsx` の開く効果で、URL の指定が `today` で、開いた位置が今日のページでないとき、`interactedRef = true` と `setUrlWriteTick` で `?date=<今日>` を `replace` で書く(research.md §6、contracts/ui.md §2)。T013・T014 を通す

**Checkpoint**: すべてのユーザーストーリーが動く。**push 2**: `npm run verify` と `npx playwright test e2e/my-notebook-today.spec.ts` の成功を確かめ、T013〜T015 をまとめて push する

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T016 `npm run verify`(typecheck・lint・test・audit・secrets)と、quickstart.md §1 の Playwright(Chromium・WebKit)をすべて実行し、成功を確かめる。上の一覧にない既存テストが失敗した場合は止めて plan.md に追記してから進める
- [x] T017 quickstart.md §3・§4 の手順を手で確かめる(今日の日記を保存済み・今日のページで保存・閲覧画面から直す・URL・プライバシー)。動作を変えない文書の修正があれば同じコミットで行う

---

## Dependencies & Execution Order

- **US1(Phase 3)**: 最初に行う。T001・T002 → T004(T003 は [P] で T001・T002 と並行できる)
- **US2(Phase 4)**: T004 のあと。T005 → T006 → T009 → T010。T007・T008 は [P] で T005・T006 と並行できる
- **US3(Phase 5)**: T009 のあと(保存後の並びが 031 になっていることを前提にする)。T011・T012 は実装を伴わない
- **US4(Phase 6)**: T004 のあと(`openIndex()` の `today` の結果を使う)。T013 → T015。T014 は [P]
- **Polish(Phase 7)**: すべてのあと
- 同じファイル(`notebook-today.test.tsx`・`notebook-state.test.ts`・`e2e/my-notebook-today.spec.ts`・`Notebook.tsx`)のタスクは、番号順に1つずつ行う

## Implementation Strategy

1. MVP: Phase 3(US1)と Phase 4(US2)。今日の日記があれば編集のページを出さず、保存した直後にも編集の入力欄や裏表紙を出さない。Phase 3 だけでは、保存した直後に裏表紙が出るため MVP にならない(監査 H1)
2. Phase 5(US3)で U-h・U-i・P4 を置き換え、既存の導線(閲覧画面 → 編集画面)を確かめてから push 1
3. Phase 6(US4)で URL の振る舞いを加えて push 2

## 受け入れ条件との対応(spec.md のすべての受け入れ条件・FR・SC)

| spec | タスク |
|---|---|
| US1-1 | T001 (5)、T002 (1)、T003 (1) |
| US1-2 | T001 (4)、T002 (2)、T003 (1) |
| US1-3 | T001 (4)、T002 (2)、T003 (1) |
| US1-4 | T001 (7)、T002 (3)、T003 (2) |
| US1-5 | T001 (7)、T002 (3)、T003 (2) |
| US1-6 | T002 (6) |
| US1-7 | T002 (4)、T003 (3) |
| US1-8 | T002 (7)、T003 (4) |
| US2-1 | 029 US1 の既存テスト(`notebook-today.test.tsx`「opens on the today page when there is no diary of today」)を変えずに通す(T016) |
| US2-2 | T005 (1)、T006 (1)(2)(3)(7)、T007、T008 (1)(3) |
| US2-3 | T005 (1)、T006 (1)、T008 (1) |
| US2-4 | T006 (9)、T008 (7) |
| US2-5 | T006 (8) |
| US3-1 | T011 (3)、T012 |
| US3-2 | T012 |
| US3-3 | T011 (1) |
| US4-1 | T013 (1)(2)、T014 |
| US4-2 | T013 (3) |
| US4-3 | T013 (4) |
| Edge Cases(表示中に別の端末で保存) | T006 (8)(409 のテストを残す) |
| Edge Cases(閲覧画面から削除) | T011 (2) |
| Edge Cases(表示中に日付が変わる) | T006 (6)(監査 L3 のテスト) |
| Edge Cases(新しい側の読み込み中・失敗) | T001 (1)(7) |
| Edge Cases(今日の1件だけ) | T001 (5)(`items` が1件の行を表に入れる)、T006 (7) |
| Edge Cases(他人のノート) | T013 (4)、029 US5 のテストを変えずに残す |
| FR-001 | T001 (1)(2)(3)、T002 (2)(4)、T003 (3) |
| FR-002 | T001 (4)、T002 (2)、T003 (1) |
| FR-003 | T001 (7)、T002 (3)、T003 (2) |
| FR-004 | T002 (8)、T005、T006 (1)〜(7)、T007、T008 |
| FR-005 | T001 (5)、T013、T014 |
| FR-006 | T001 (5)、T002 (1) |
| FR-007 | T002 (4)(7)、T010(`diary-editor.test.tsx` を変えずに通す)、T012 |
| FR-008 | T002 (5)、T003 (5)、T011 (1) |
| FR-009 | T013 (4)、029 US5 のテストを変えずに残す |
| FR-010 | T002 (5)、T003 (5)、plan.md(DDL・API・形式の変更なし) |
| FR-011 | T006 (8) |
| SC-001 | T002 (4)、T003 (3) |
| SC-002 | T002 (2)、T003 (1) |
| SC-003 | T006 (1)、T008 (1) |
| SC-004 | T013 (1)、T014 |
| SC-005 | T016(029 の新規の今日のページ・他人のノートのテストを変えずに通す) |
| SC-006 | T012 |
