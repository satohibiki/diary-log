---

description: "自分のノートの裏表紙の前に「今日の日記」を書くページを置く の実装タスク"
---

# Tasks: 自分のノートの裏表紙の前に「今日の日記」を書くページを置く

**Input**: Design documents from `/specs/029-my-notebook-today-entry/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**(テストのコミットと実装のコミットをまとめて push する)。余白・間隔など見た目だけの調整は TDD の対象外だが、spec の受け入れ条件(横スクロールなし・重ならない・白紙に内容がない)は先にテストにする。

**Organization**: 土台(共通の入力部品・状態・URL)のあと、ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存の追加・DDL・API・共有の型・保存形式・マイグレーション・ADR はない(research.md §12、§13)。サーバー(`apps/server`)と共有の型(`packages/shared`)は変更しない。

**E2E の「今日」**: 新しい `e2e/my-notebook-today.spec.ts` は、ブラウザの時計の日付を過去の日付(例: `2026-01-05T10:00:00`)に `page.clock.setFixedTime()` で固定する(research.md §14)。既存の E2E は時計を固定せず、seed の日付が今日でないため、自分のノートは今日のページ(新規)で開く。

## 既存テストの変更の記録(憲章 V)

plan.md「既存テストの変更」の E1〜E19・U1〜U3 を、下のタスクで**期待値を新しい振る舞いに置き換える(削除・無効化・緩和はしない)**。各テストのコメントとコミットメッセージに「029 FR-xxx による仕様変更」と理由を書く。

| plan.md の # | ファイル | 理由(029) | タスク |
|---|---|---|---|
| E1〜E9、E12、E14 | `e2e/my-notebook.spec.ts` | FR-019、FR-014 | T016 |
| E15、E16 | `e2e/notebook-covers.spec.ts` | FR-014、FR-019 | T017 |
| E17 | `e2e/notebook-cover-jump.spec.ts` | FR-016、FR-019 | T017 |
| E19 | `e2e/toolbar.spec.ts` | FR-019 | T017 |
| E20 | `e2e/list-likes.spec.ts` | FR-019(監査 H2) | T017 |
| E21 | `e2e/diary-card-reactions.spec.ts` | FR-019(監査 H2) | T017 |
| E22 | `e2e/diary-author-icon.spec.ts`(`user page` の組) | FR-019(実装中に発見) | T038 |
| E10、E11、E13 | `e2e/my-notebook.spec.ts` | FR-006a、SC-008 | T029 |
| E18 | `e2e/notebook-cover-jump.spec.ts` | FR-006a(028 FR-005 の自分のノートの部分) | T029 |
| U1〜U3 | `apps/web/tests/notebook.test.tsx` | FR-006a、FR-010 | T027 |

`apps/web/tests/diary-editor.test.tsx` の既存のテストは変えずに通す(T001、T003)。変える必要が見つかったら、実装を止めて plan.md に追記してから進める。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US6)
- パスはリポジトリのルートからの相対パス
- `apps/web/tests/notebook-today.test.tsx`(新規)・`e2e/my-notebook-today.spec.ts`(新規)・`apps/web/src/features/notebook/Notebook.tsx`・`apps/web/src/features/notebook/TodayPage.tsx`(新規)・`apps/web/src/features/notebook/notebook-state.ts`・`apps/web/tests/notebook-state.test.ts` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定・DDL の追加なし。research.md §12)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 入力・保存の規則と書きかけを1か所にし(憲章 VII)、ノートの状態・URL・入力の判定・表紙を今日のページに対応させる。どのユーザーストーリーもこの土台を使う

**⚠️ CRITICAL**: US1〜US6 はこの Phase の後に始める

- [x] T001 `apps/web/src/features/diary/DiaryEditor.tsx` の入力・検証・保存・書きかけの処理を、新しい `apps/web/src/features/diary/DiaryForm.tsx`(`target`・`heading`・`onSaved`・`onDraftError` を受け取る。contracts/ui.md §2)へ移す。`DiaryEditor` は URL から `target`(`/diaries/new` は `{ kind: 'new', date, fixedDate: false }`、`/diaries/:date/edit` は `{ kind: 'edit', date }`)を作り、`heading` に今の `h1`、`onSaved` で今と同じく閲覧画面へ `replace` で移る。`NewDiaryEditor` と `routes.tsx` の参照は変えない。**振る舞いを変えない移動**(TDD の対象外)で、`apps/web/tests/diary-editor.test.tsx` の既存のテストを変えずにすべて通すことを確かめる(research.md §3)
- [x] T002 `apps/web/tests/diary-editor.test.tsx` に、(1) 編集画面を開いて何も入力しないまま 500ms 以上たっても、編集の書きかけ(`loadDraft(handle, date)`)がない、(2) 入力してから 500ms 以内に部品を外す(`unmount`)と、その入力が書きかけとして残る(新規・編集の両方)、(3) 保存に成功したあと部品が外れても、書きかけを書き直さない、(4) 外れたあとの書きかけの保存が失敗すると `onDraftError` が呼ばれる(`draft-store` の保存を失敗させる)、(5) `DiaryForm` を `{ kind: 'new', date: '2026-01-05', fixedDate: true }` で描くと日付欄が `disabled` で、ほかの日付の書きかけの案内は出る、(6) `onSaved` は書きかけの消去のあとに、保存した日付で呼ばれる、(7) **記入画面で今日の書きかけが戻った状態で、何も入力せずに日付だけ変え(例: 2026-11-22 → 2026-11-20)、すぐ部品を外すと、変更後の日付(`loadNewDraft(handle, '2026-11-20')`)に書きかけがあり、変更前の日付にはない**。変更後の日付への書き込みを失敗させたときは、変更前の日付の書きかけが残り、失敗が表示される(監査 H1)、(8) 保存の要求を止めている間に入力して部品を外し、そのあと保存を成功させると、書きかけが残らず(外れるときに書いたものも消える)、`onSaved` が呼ばれる。保存を失敗させると、外れるときに書いた書きかけが残り、`onSaveError` が呼ばれる(監査 M1)、を確かめるテストを追加する。失敗を確かめる(FR-007、FR-009、FR-012、FR-022、T3、T4)
- [x] T003 `apps/web/src/features/diary/DiaryForm.tsx` に、入力の変更の印(`dirty`)・保存の成功の印(`savedRef`)・外れるときの書きかけの書き込み(未保存の変更があるときだけ。失敗は `onDraftError`。書き込みの Promise を `flushRef` に持つ)・`fixedDate` を実装する。`changeDate` では `dirty` を立て、変更後の日付の書きかけをその場で書き、成功してから変更前の日付の書きかけを消す(監査 H1)。保存の成功では `flushRef` を待ってから書きかけを消し、部品が外れていても `onSaved` を呼ぶ。外れたあとの保存の失敗は `onSaveError` に渡す(監査 M1)(research.md §4、§5)。コミットメッセージに「編集画面を開いただけでは書きかけを作らなくなり、次に開いたときはサービスの最新の内容が出る」ことを書く(監査 L1)。T002 を通し、`diary-editor.test.tsx` の既存のテストが変えずに通ることを確かめる
- [x] T004 [P] `apps/web/tests/notebook-url.test.ts` に、`page=today` を `{ kind: 'today' }` と読むこと、`page=TODAY`・`page=`・`page=yesterday`・`page=today&page=today`・`page=today&date=2026-01-02`・`page=today&cover=back` が `invalid`、ほかのキーと一緒なら無視すること、`locationQuery({ kind: 'today' })` が `{ page: 'today' }` を確かめるテストを追加する。失敗を確かめる(FR-017、FR-018、T7)
- [x] T005 `apps/web/src/features/notebook/notebook-url.ts` の `NotebookLocation`・`Position` に `{ kind: 'today' }` を加え、`parseNotebookLocation()`・`locationQuery()` を data-model.md §5 のとおりにする。`Notebook.tsx` の `keyOf()`・`openQuery()` の型の追従(`today` の要求は `limit=10`)も同じコミットで行う。T004 を通す
- [x] T006 `apps/web/tests/notebook-state.test.ts` に、data-model.md §3 の関数のテストを追加する: (1) `hasTodayPage`(`todayDate` が `null`・`newer` が `more`/`loading`/`failed`/`gone` なら false)、(2) `todayMode`(最後の日記が今日 → `edit`、前・0件 → `new`、後 → `clock-behind`、今日のページなし → `null`)、(3) `backIndex`、(4) `sheetAt`(`items.length` が `'today'`、`items.length + 1` が裏表紙、0件で今日のページがあれば `-1` が表紙・`0` が今日のページ・`1` が裏表紙、`todayDate: null` の0件は表紙・裏表紙なし(今と同じ))、(5) `positionOf` が `{ kind: 'today' }`、(6) `canFlip`(今日のページで「次」、裏表紙で「次」は不可)、(7) `flip` で 3件の最後 → 今日のページ → 裏表紙、裏表紙 → 今日のページ、めくる紙(`turn.from`/`turn.leaf`)が `'today'`、(8) `openIndex` の表(指定なし・`today`・`back`・`front`・`date`、自分/他人、今日の日記あり/なし/0件)、(9) `todaySaved`(新規で最後に加わり `index` が今日のページのまま、編集で置き換え、`todayDate` と違う日付・今日のページがないときは `s` のまま、`latestDate`、`turn`・`seq` を変えない。**保存のあとの位置(data-model.md §3。監査 M1 の (a))**: 新規で表示中が裏表紙なら `index + 1`(裏表紙のまま)、日記のページ・表紙なら `index` を変えない、編集ではどの位置でも `index` を変えない)、(10) `jump('back')` が 1/3 から `backIndex` へ `blanks: 3`、今日のページから1枚(`blanks: 0`)、0件で今日のページから1枚、`jump('front')` が0件の今日のページから1枚、(11) `newer` が `loading` の `jump('back')` のあと `jumpLoaded` で `newer: 'end'` になると `index` が今日のページの次(裏表紙)、(12) `turnLayers` が `'today'` を `leaves`/`under` に返す、(13) 新しい側の仮のページで `loaded(s, 'newer', [], false, …)` のあと、その位置が今日のページになる。失敗を確かめる(FR-002〜FR-004、FR-006a、FR-014〜FR-016、FR-019、T8、T9)
- [x] T007 `apps/web/src/features/notebook/notebook-state.ts` に `todayDate`(`openState` の末尾の引数、既定 `null`)、`hasTodayPage`・`todayMode`・`backIndex`・`openIndex`・`todaySaved` を加え、`Sheet` に `'today'`、`sheetAt`・`positionOf`・`canFlip`・`jump`・`jumpLoaded` を data-model.md §3 のとおりにする。`apps/web/src/features/notebook/Notebook.tsx` の `SheetCopy` は `'today'` を白紙(`.notebook__leaf--blank` と同じ紙の見た目、中身なし)として描く(research.md §7)。この段階では `Notebook` は `todayDate` を渡さないため、画面の振る舞いは変わらない。T006 を通す
- [x] T008 [P] `apps/web/tests/notebook-input.test.ts` に `startsOnTodayControl(target)` のテストを追加する: `[data-notebook-today]` の中の `textarea`・`input`・`button`・`label`・`a`・`[role="tab"]`(とその子の要素)で true、`[data-notebook-today]` の中の余白の `div` で false、`[data-notebook-today]` の外の `button`・`a`(日記のページのいいね・リンク)で false、`null`・`Element` でない値で false。失敗を確かめる(FR-013)
- [x] T009 `apps/web/src/features/notebook/input.ts` に `startsOnTodayControl()` を実装する(contracts/ui.md §6)。T008 を通す
- [x] T010 [P] `apps/web/tests/covers.test.tsx` に、`FrontCover` を `latestDate` なしで描くと、プロフィール画像と「〇〇さんのノート」があり、`.cover-board__latest` と「最新」の文字がないこと、`latestDate` ありの今のテストが変わらないことを確かめるテストを追加する。失敗を確かめる(FR-006a)
- [x] T011 `apps/web/src/features/notebook/Covers.tsx` の `FrontCover` の `latestDate` を省けるようにする(contracts/ui.md §5)。みんなの日記の一覧の呼び出しは変えない。T010 を通す

**Checkpoint**: 記入画面・編集画面は同じ見え方で動き、入力前に書きかけを書かない。ノートの状態・URL・入力の判定が今日のページを扱えるが、画面にはまだ出ない

---

## Phase 3: User Story 1 - 自分のノートを開いてすぐ今日の日記を書く (Priority: P1) 🎯 MVP

**Goal**: 自分のノートが、今日の日記のない日は今日のページで開き、そこで新しく書いて保存すると、今日の日記のページが加わって今日のページが編集に変わる

**Independent Test**: 1/1〜1/3 の日記がある利用者で、今日を 1/5 にして「自分の日記」を選ぶ。今日のページで開き、保存すると 1/5 のページが今日のページの前に加わる

### Tests for User Story 1 ⚠️

- [x] T012 [US1] `apps/web/tests/notebook-today.test.tsx`(新規。`notebook.test.tsx` の `mockFetch`・`renderRoutes`・`signedIn` の書き方に合わせ、me は alice。`vi.useFakeTimers({ toFake: ['Date'] })` と `vi.setSystemTime()` で今日を 2026-01-05 にする)に、(1) `/users/alice`(1/1〜1/3、`hasNewer: false`)で今日のページが出る: 見出し「今日の日記を書く」、紙の日付欄 1月5日、スタイルのタブ・天気・絵・文章・タグ・「保存する」、日付欄が `disabled`、削除のボタンがない、(2) `aria-live` の文が「今日の日記を書くページ。2026年1月5日(月)」で、`document.activeElement` が入力欄でない、(3) 「前のページ」で 1/3、「次のページ」で今日のページ、もう1回で裏表紙、裏表紙から「前のページ」で今日のページ、(4) 文章だけで「保存する」→ 記入画面と同じ「次の項目を入力してください: 絵(画像)、天気」、要求なし、入力が残る、(5) 必須の項目を入れて「保存する」→ `POST /api/v1/me/diaries`(`date=2026-01-05`)、続けて `GET /api/v1/users/alice/notebook?date=2026-01-05&limit=1`、「保存しました」(`role="status"`)、見出しが「今日の日記を編集」、閲覧画面へ移らない、URL が `?page=today`、「前のページ」で 1/5 の日記のページ(023 FR-012 と同じ内容)、(6) 保存のボタンをキーボードで押したとき、作り直したあとの「保存する」にフォーカスがある、(7) 他人(carol)のノートは今と同じ(最新の日記で開き、最後の日記の次が裏表紙、今日のページの見出しがない)、を確かめるテストを書く。失敗を確かめる(US1-1〜US1-7、US1-9、FR-001〜FR-003、FR-005〜FR-008、FR-010、FR-014、FR-015、FR-017、FR-019、FR-020、SC-001)
- [x] T013 [P] [US1] `e2e/my-notebook-today.spec.ts`(新規。Chromium と WebKit。`e2e/helpers/seed-session.ts` の `seedUser`・`seedTextDiaries`・`signInAs` を使い、`page.clock.setFixedTime(new Date('2026-01-05T10:00:00'))`)に US1 の e2e を書く: (1) 「自分の日記」で今日のページが紙の見た目(024 の角の丸み・リング)で開き、日付 1月5日と入力項目がある(US1-1)、(2) ←・右へのスワイプで 1/3、→で今日のページ(US1-2、US1-3)、(3) 今日のページから「次のページ」で裏表紙、めくりの枠が出る(US1-4)、裏表紙から「前のページ」で今日のページ(US1-5)、(4) 必須の項目を入れて保存 → 「保存しました」、1/3 と今日のページの間に 1/5 のページ、今日のページが編集(US1-7)、(5) カレンダーから 1/5 を開くと入力した内容(US1-8、SC-002)、(6) 文字数超過・画像の形式の誤りで記入画面と同じ文(US1-9)。失敗を確かめる

### Implementation for User Story 1

- [x] T014 [US1] `apps/web/src/features/notebook/TodayPage.tsx`(新規)を作る: 見出し(`h2`。新規「今日の日記を書く」・編集「今日の日記を編集」)、`DiaryForm`(新規は `{ kind: 'new', date: todayDate, fixedDate: true }`、編集は `{ kind: 'edit', date: todayDate }`、`key` を mode にして作り直す)、「保存しました」の `role="status"`、作り直したあとのフォーカスの戻し(保存のときに「保存する」にフォーカスがあった場合だけ)。ルートの要素に `className="notebook__page notebook__today"` と `data-notebook-today`。`apps/web/src/styles.css` に `.notebook__today` の余白・並びを加える(contracts/ui.md §1、§7)。この段階ではまだ `Notebook` から使わない(型と描画だけ。T012 の一部が通ることは T015 で確かめる)
- [x] T015 [US1] `apps/web/src/features/social/UserPage.tsx` から `own`(`user.handle === me.handle`)を `Notebook` に渡し、`apps/web/src/features/notebook/Notebook.tsx` に、開くときの `todayDate`(`own` のときだけ `todayLocal()`)と `openIndex()`、今日のページの描画(`TodayPage`)、読み上げの文(contracts/ui.md §1)、保存のあとの読み直し(`?date=<今日>&limit=1` → `toItems()` → `todaySaved()`。`generationRef` と読み直しの通し番号が一致するときだけ反映)、保存のあとの `interactedRef = true`(URL を `?page=today` に)を加える。T012 を通す
- [x] T016 [US1] `e2e/my-notebook.spec.ts` の E1〜E9・E12・E14(plan.md「既存テストの変更」)を、今日のページで開く形に置き換える。各テストのコメントに「029 FR-019(FR-014)による仕様変更」と書く。T013 とあわせて通す
- [x] T017 [US1] `e2e/notebook-covers.spec.ts` の E15・E16、`e2e/notebook-cover-jump.spec.ts` の E17、`e2e/toolbar.spec.ts` の E19、`e2e/list-likes.spec.ts` の E20、`e2e/diary-card-reactions.spec.ts` の E21(監査 H2)を、plan.md「既存テストの変更」のとおり置き換える。各テストのコメントに理由を書く。これらのファイルの他人のノートのテストは変えずに通ることを確かめる

**Checkpoint**: 自分のノートで今日の日記を書いて保存できる(MVP)。T012〜T017 をまとめて push する

---

## Phase 4: User Story 2 - 今日の日記をノートの中で直す (Priority: P1)

**Goal**: 今日の日記がある日は、今日の日記のページの次の今日のページで、保存済みの内容を直して保存できる

**Independent Test**: 1/5 の日記がある利用者で「自分の日記」→ 1/5 のページで開き、「次のページ」の今日のページで文章を直して保存すると、1/5 のページが直した内容になる

### Tests for User Story 2 ⚠️

- [x] T018 [US2] `apps/web/tests/notebook-today.test.tsx` に、(1) 1/1〜1/5(1/5 が今日)で開くと 1/5 の日記のページ(今と同じ)、(2) 「次のページ」で今日のページ(編集): 見出し「今日の日記を編集」、`GET /api/v1/users/alice/diaries/2026-01-05` の内容(スタイル・天気・文章・タグ・保存済みの絵)が入っている、日付欄が `disabled`、削除のボタンがない、読み上げ「今日の日記を編集するページ。2026年1月5日(月)」、(3) 文章を直して保存 → `PUT /api/v1/me/diaries/2026-01-05`、読み直し、「保存しました」、今日のページのまま、「前のページ」で 1/5 のページが直した内容、(4) 日記のページ(1/5・1/3)には編集・削除の操作がなく、1/5 のページのいいね・コメントの件数・お気に入りの星・閲覧画面へのリンクは今と同じ、(5) 読み直しが失敗すると「保存しました。ノートのページを更新できませんでした」と「再試行」、ノートの並びは変わらず、「再試行」の成功で 1/5 のページが置き換わる、(6) 最後の日記が 1/6(端末の今日 1/5 より後)なら、今日のページに入力欄がなく、端末の日付を確認する文がある、(7) 今日のページ(編集)を開いて何も入力しなければ、編集の書きかけ(`loadDraft('alice', '2026-01-05')`)がない、を確かめるテストを追加する。失敗を確かめる(US2-1〜US2-6、FR-002、FR-007、FR-010、FR-022、FR-026、T3、T9)
- [x] T019 [P] [US2] `e2e/my-notebook-today.spec.ts` に US2 の e2e を追加する: 1/5 の日記を seed して、(1) 「自分の日記」で 1/5 のページ(US2-1)、(2) 「次のページ」で保存済みの内容が入った今日のページ、日付を変えられない、削除のボタンがない(US2-2、US2-4)、(3) 直して保存 → 今日のページのまま「保存しました」、「前のページ」の 1/5 が直した内容(US2-3)、(4) 1/5 のページの件数・星・「コメントを見る」が今と同じで、日記のページに「編集する」「削除する」がない(US2-5、US2-6)。失敗を確かめる

### Implementation for User Story 2

- [x] T020 [US2] T018・T019 で失敗した点を `apps/web/src/features/notebook/TodayPage.tsx`・`apps/web/src/features/notebook/Notebook.tsx` で直す: 編集の `target`、読み直しの失敗の表示と「再試行」(`todayError`)、`clock-behind` の表示(research.md §9)。T018・T019 を通す

**Checkpoint**: 今日の日記をノートの中で書き終えられる(US1 + US2)

---

## Phase 5: User Story 3 - 書きかけと保存の失敗で入力内容を失わない (Priority: P1)

**Goal**: めくって離れる・記入画面や編集画面と行き来する・タブを閉じる・保存に失敗する、のどれでも入力が残る

**Independent Test**: 今日のページで途中まで書いてすぐ「前のページ」→ 戻ると残っている。「書く」の記入画面でも同じ文章が戻る。保存の失敗でも残る

### Tests for User Story 3 ⚠️

- [x] T021 [US3] `apps/web/tests/notebook-today.test.tsx` に、(1) 今日のページで文章・天気・タグ・タブを変えて、すぐ(500ms 以内)「前のページ」→ 確認(`window.confirm`)が出ない → 「次のページ」で全部戻る、(2) 今日の日記がない日に今日のページで入れた内容が、`/diaries/new` の記入画面で戻る。逆に、記入画面で入れた今日の書きかけが今日のページで戻る、(3) 今日の日記がある日に今日のページで入れた内容が、`/diaries/2026-01-05/edit` で戻る。逆も同じ、(4) 保存の失敗(500・接続なし(`fetch` の reject)・401)で、今日のページに記入画面と同じ文、入力が残る、ノートの並びが変わらない、(5) 新規の保存が 409(`diary-exists`)で、記入画面と同じ文と「その日の絵日記を編集する」のリンク、入力が残る、(6) 編集の保存が 404 で編集画面と同じ文、入力が残る、(7) 1/10 の書きかけがあると、今日のページ(新規)に「書きかけの絵日記があります」と 1/10 のリンク(`/diaries/new?date=2026-01-10`)、(8) 今日のページを離れたあとの書きかけの保存が失敗すると、ノートの領域に失敗の文が出る、(9) **保存の要求を止めている間に「前のページ」で 1/3 へ移り、そのあと保存が成功すると、表示は 1/3 のまま、「保存しました」と URL の `?page=today` がなく、「次のページ」で 1/5 の日記のページ、もう1回で今日のページ(編集)。裏表紙へ移っていた場合は裏表紙のまま**(監査 M1 の (a))、(10) 同じく離れたあとに保存が失敗すると、ノートの領域に失敗の文が出て、並びは変わらず、今日のページに戻ると入力が戻る(監査 M1)、(11) 今日のページを表示したまま端末の日付を 1/6 に進めて(`vi.setSystemTime`)保存しても、保存の要求の日付は 2026-01-05 で、見出し・日付欄も 1/5 のまま(Edge Cases、監査 L3)を確かめるテストを追加する。失敗を確かめる(US3-1〜US3-3、US3-5〜US3-7、FR-008、FR-009、FR-011、FR-012、T4、T5)
- [x] T022 [P] [US3] `e2e/my-notebook-today.spec.ts` に US3 の e2e を追加する: (1) 入力してすぐ「前のページ」→ 確認なし → 戻ると全項目が残る(US3-1、SC-003)、(2) 今日のページ ⇄「書く」の記入画面で同じ書きかけ(US3-2)、(3) 今日の日記がある日、今日のページ ⇄ 編集画面で同じ書きかけ(US3-3)、(4) 入力 → タブを閉じて新しいタブで `?page=today` → 戻る(US3-4)、(5) `context.setOffline(true)` で保存 → 接続が必要な文、入力が残る、ノートの並びが変わらない(US3-5)、(6) 別のコンテキストで同じ利用者が今日の日記を保存したあとに保存 → 既存の日記がある文、入力が残り、既存の日記が上書きされない(API で内容を確かめる。US3-6)、(7) 1/10 の書きかけ(記入画面で作る)の案内とリンク(US3-7)。失敗を確かめる

### Implementation for User Story 3

- [x] T023 [US3] T021・T022 で失敗した点を直す: `apps/web/src/features/notebook/Notebook.tsx` の `saveError`(`onSaveError` を受ける。監査 M1)、保存の成功の反映を表示中の位置で分ける処理(URL・「保存しました」は今日のページのときだけ)、`draftError`(`TodayPage` → `DiaryForm` の `onDraftError` を受けて、矢印の行の下に `ErrorMessage`)、ほかに失敗した点(`DiaryForm` の flush の時点など)。T021・T022 を通す

**Checkpoint**: 入力内容を失わない(憲章 IV)

---

## Phase 6: User Story 4 - 日記が0件でもノートの中で書き始められる (Priority: P1)

**Goal**: 0件の自分のノートは、表紙・今日のページ・裏表紙のノートとして今日のページで開く

**Independent Test**: 日記0件の利用者で「自分の日記」→ 今日のページ。「前のページ」で表紙、「次のページ」で裏表紙。保存で今日の日記のページが加わる

### Tests for User Story 4 ⚠️

- [x] T024 [US4] `apps/web/tests/notebook-today.test.tsx` に、(1) 0件(`items: []`・`latestDate: null`)の自分のノートで、ノートの領域・4つのボタン・今日のページ、「まだ絵日記がありません」「絵日記を書く」がない、(2) 「前のページ」と「表紙へ」で表紙、ラベルにニックネームがあり「最新」がない、表紙で「次のページ」→ 今日のページ、(3) 今日のページで「次のページ」「裏表紙へ」で裏表紙、(4) 保存すると 表紙 → 1/5 のページ → 今日のページ(編集)→ 裏表紙、(5) 読み込みの失敗(500)で `alert` があり、今日のページ・表紙・空の文がない、(6) 他人(carol)の0件のノートは今と同じ「まだ絵日記がありません。」でボタンがない、を確かめるテストを追加する。失敗を確かめる(US4-1〜US4-6、US5-5、FR-006a、SC-008、T9)
- [x] T025 [P] [US4] `e2e/my-notebook-today.spec.ts` に US4 の e2e を追加する: 0件の利用者で (1) 今日のページで開き、4つのボタン、空の文がない(US4-1)、(2) 「前のページ」で1枚のめくりで表紙、ラベルにニックネームとプロフィール画像、日付なし(US4-2)、(3) 表紙 → 今日のページ → 裏表紙(US4-3、US4-4)、(4) 保存後の並び(US4-5)、(5) `notebook` の要求を `route.abort()` で失敗させて、失敗の表示と再試行の操作があり、今日のページ・表紙がない(US4-6、SC-008)。失敗を確かめる

### Implementation for User Story 4

- [x] T026 [US4] `apps/web/src/features/notebook/Notebook.tsx` で、`own` のときは0件でも `empty` を返さずにノートを描き、表紙は `latestDate` がなければ日付なしの `FrontCover`(0件のときだけ。日記があるのに `latestDate` がないときは今と同じく失敗の文)にする。`apps/web/src/features/social/UserPage.tsx` の自分のノートの `empty`(「絵日記を書く」のリンク)をなくす。T024・T025 を通す
- [x] T027 [US4] `apps/web/tests/notebook.test.tsx` の U1〜U3(plan.md「既存テストの変更」)を置き換える。各テストのコメントに「029 FR-006a による仕様変更(025 FR-010 の置き換え)」と書く。T026 のあとで通ることを確かめる

**Checkpoint**: 新規登録の直後からノートの中で書ける

---

## Phase 7: User Story 5 - 他人のノートは今と変わらない (Priority: P1)

**Goal**: 今日のページ・書きかけ・編集中であることは本人の画面の外に出ない。他人のノートの表示と要求は変わらない

**Independent Test**: A と B が互いにフォロー。A が B のノートを最後までめくっても今日のページがない。B が A のノートを開いても、A の今日のページ・書きかけが見えない

### Tests for User Story 5 ⚠️

- [x] T028 [US5] `apps/web/tests/notebook-today.test.tsx` に、(1) `/users/carol?page=today` で「このページは開けません。日記がないか、閲覧できません。」と「最新のページを開く」が出て、`/api/v1/users/carol/notebook` の要求がなく、入力欄がない、(2) carol のノートの最後の日記の次が裏表紙で、`aria-live` に今日のページの文が出ない、(3) `/users/alice`(自分の ID の相手のページ)を直接開いたときと、ツールバーと同じ経路で開いたときが同じ今日のページ、(4) `/users/alice?page=today` で今日のページ、`?page=TODAY` で開けない、を確かめるテストを追加する。実装済みで通る場合は回帰のテストとして残し、そのことをコミットメッセージに書く(US5-1、US5-2、US5-4、US5-6、FR-001、FR-018、FR-020、T1、T7)
- [x] T029 [US4][US5] `e2e/my-notebook.spec.ts` の E10・E11・E13、`e2e/notebook-cover-jump.spec.ts` の E18 を、plan.md「既存テストの変更」のとおり置き換える(E18 は、自分の0件のノートにボタンがあることと、他人の0件のノートにボタンがないことの2つにする)。各テストのコメントに理由を書く
- [x] T030 [P] [US5] `e2e/my-notebook-today.spec.ts` に US5 の e2e を追加する: A・B が互いに承認済みでフォロー。(1) A が B のノート(みんなの日記の表紙から・直接)を開くと B の最新の日記、最後の日記の次が裏表紙(US5-1、US5-2)、(2) A が今日のページに「ひみつのしたがき」と入力した状態で、B が A のノートを開いて最後までめくっても、その文字列と今日のページの見出しがなく、B が受けた `notebook` の応答にその文字列がない。A が保存したあとは、B には保存済みの日記のページだけ(US5-3、SC-004、FR-023)、(3) A が `/users/<B>?page=today` を開くと開けない表示で、`/me/diaries` への要求がない(US5-4、SC-005)、(4) B の閲覧できる日記が0件のとき A が B のページを開くと今と同じ表示(US5-5)、(5) A が `/users/<A>` を直接開くと今日のページ(US5-6)。失敗を確かめる
- [x] T031 [US5] T028・T030 で失敗した点を `apps/web/src/features/notebook/Notebook.tsx`(他人のノートの `page=today` は要求を送らずに開けない表示)などで直し、T028・T030 を通す。失敗がない場合は、確かめた内容をコミットメッセージに書いて空のタスクとして閉じる(コードを変えない)

**Checkpoint**: 憲章 III の範囲が守られている

---

## Phase 8: User Story 6 - 表紙・裏表紙・ボタンが今日のページと一緒に正しく働く (Priority: P2)

**Goal**: 「表紙へ」「裏表紙へ」・URL・スワイプ・動きを減らす設定・狭い画面で、今日のページが矛盾なく働く

**Independent Test**: 1/3 から「裏表紙へ」でペラペラめくる動きのあと裏表紙。今日のページで再読み込みしても今日のページ

### Tests for User Story 6 ⚠️

- [x] T032 [US6] `apps/web/tests/notebook-today.test.tsx` に、(1) 動きのある設定で 1/3 から「裏表紙へ」→ めくりの枠の紙が4枚(1/3 の写し + 白紙3枚)で、枠の中に `textarea`・`input`・今日のページの見出し・入力した文字がない、裏表紙が出る、(2) 今日のページから「裏表紙へ」→ 返る紙が1枚で白紙(入力欄・入力文字なし)、(3) 今日のページから「前のページ」→ 下に敷く紙が白紙で入力欄がない、(4) 今日のページから「表紙へ」→ 表紙、戻ると入力が残る、(5) 文章欄にフォーカスして ←/→ を押してもめくれない、(6) 文章欄・タブ・「保存する」の上で始めたタッチの横の移動でめくれず、今日のページの余白で始めたタッチでめくれる、日記のページのリンクの上で始めたタッチは今と同じくめくれる、(7) 動きを減らす設定で今日のページへ・今日のページからのめくりに枠がない、(8) `MemoryRouter` の履歴で `?page=today` → 別の画面 → 戻ると今日のページで、書きかけが戻る、を確かめるテストを追加する。失敗を確かめる(US6-1〜US6-4、US6-6、FR-005、FR-013、FR-015〜FR-017、T10)
- [x] T033 [P] [US6] `e2e/my-notebook-today.spec.ts` に US6 の e2e を追加する: (1) 1/3 から「裏表紙へ」→ `.notebook__leaf--blank` が現れたあと裏表紙。動きの途中を止めて(028 の e2e と同じ方法)枠の中に入力欄・入力文字がない(US6-1)、(2) 今日のページから「裏表紙へ」は `.notebook__leaf` が1つ(US6-2)、(3) 今日のページから「表紙へ」→ 表紙、戻ると入力が残る(US6-3)、(4) 再読み込み・「戻る」「進む」・同じ URL を開き直すと今日のページと書きかけ(US6-4)、(5) 幅 360px と拡大200%相当(幅 640px・`deviceScaleFactor` 2)で横スクロールなし、入力項目・「保存する」・矢印の行の矩形が交わらず、ボタンが 44px 以上(US6-5、SC-007)、(6) `reducedMotion: 'reduce'` で `.notebook__turn` が出ない(US6-6)、(7) Tab・Enter・矢印キーだけで、今日のページへめくる → 文章欄へ移って入力 → 保存 → 離れる(SC-006)、(8) 今日のページの文章欄の上で始めたスワイプでめくれず、余白で始めたスワイプでめくれる(FR-013)。失敗を確かめる

### Implementation for User Story 6

- [x] T034 [US6] `apps/web/src/features/notebook/Notebook.tsx` の `onPointerDown` で `startsOnTodayControl(event.target)` のときスワイプを記録しない。ほかに T032・T033 で失敗した点(めくりの枠の測る対象に今日のページの紙を含める、`.notebook__today` の狭い幅での並び、URL の書き戻し)を `Notebook.tsx`・`apps/web/src/styles.css` で直し、T032・T033 を通す

**Checkpoint**: 027・028 の操作と今日のページが一緒に働く

---

## Phase 9: Polish & Cross-Cutting Concerns

- [x] T035 [P] `e2e/my-notebook-today.spec.ts` にプライバシーとセキュリティの確認を加える: (1) 今日のページの表示・入力・保存のあと、`localStorage`・`sessionStorage`・Cache Storage・`history.state` に日記の内容・日付・`page=today` がなく、IndexedDB には保存の成功後に今日の書きかけがない、(2) 今日のページ(編集)を表示しただけでは IndexedDB に `<handle>:<今日>` の書きかけがない(T3)、(3) 同じ配信元以外への要求 0 件、CSP の違反 0 件、コンソールに入力した文字列が出ない(FR-024、FR-025、T12)、(4) 本文・タグに `<script>window.__xss = 1</script>` を入れて保存 → 日記のページに文字として出て、`window.__xss` が未定義(T6)、(5) ログアウトして別の利用者でログインし「自分の日記」→ 今日のページに前の利用者の書きかけがない(Edge Cases、T11)、(6) `e2e/accessibility.spec.ts` 相当の axe の検査(ライト・ダーク、今日のページ(新規・編集)・0件のノート)で重大な違反がない。失敗した点は同じタスクの中で直さず、直すタスクを追加してから進める
- [x] T036 [P] 025・027・028 の `contracts/ui.md`(`specs/025-my-diary-notebook-view/`・`specs/027-notebook-covers/`・`specs/028-notebook-cover-jump/`)の自分のノートの開く位置・裏表紙の前・0件の表示・`FrontCover` の日付の記述に、「029 で変更(自分のノートの今日のページ)」の注記を加える(本文の決定は書き換えない。文書のみで TDD の対象外)
- [ ] T038 `e2e/diary-author-icon.spec.ts` の E22(plan.md「既存テストの変更」)を置き換える: `user page` の組だけ、`/users/<自分>` を開いたあと「前のページ」で 2026-11-25 の日記のページへ移り、URL が `?date=2026-11-25` になるのを待ってから今の確認を続ける。`view screen` の組と確認の内容は変えない(緩めない)。テストのコメントとコミットメッセージに「029 FR-019 による仕様変更(E22)」と書く。Chromium・WebKit で通ることを確かめる
- [ ] T037 `npm run verify` と quickstart.md §1 の Playwright のコマンドを通し、quickstart.md §3・§4 の手での確認を行って結果を PR の説明に記録する。plan.md「既存テストの変更」以外の既存テストを変えずに通したこと(FR-026、SC-004)を確かめる

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: なし
- **Foundational (Phase 2)**: すぐ始められる。すべてのユーザーストーリーをブロックする
  - T001 → T002 → T003(`DiaryForm`)
  - T004 → T005(URL)。T005 は `Notebook.tsx` を触るため T007 と並行させない
  - T006 → T007(状態)
  - T008 → T009、T010 → T011 は、ほかと並行できる
- **US1 (Phase 3)**: Phase 2 のあと。T012・T013 → T014 → T015 → T016・T017(T015 で既存の E2E の期待が変わるため、T015〜T017 をまとめて push する)
- **US2 (Phase 4)**: US1 のあと(`TodayPage`・保存のあとの読み直しを使う)
- **US3 (Phase 5)**: US1 のあと(US2 と並行可。ただし `notebook-today.test.tsx` と `Notebook.tsx` は同じファイルなので順に進める)
- **US4 (Phase 6)**: US1 のあと
- **US5 (Phase 7)**: US1 のあと。T029 は T026 のあと
- **US6 (Phase 8)**: US1 のあと
- **Polish (Phase 9)**: すべてのストーリーのあと

### Within Each User Story

- テスト(失敗を確かめてコミット)→ 実装 → 既存テストの置き換え の順
- 失敗するテストのコミットは、通す実装のコミットと一緒に push する

### Parallel Opportunities

- Phase 2 の T004・T008・T010(別のファイル)
- 各ストーリーの単体テスト(`notebook-today.test.tsx`)と e2e(`my-notebook-today.spec.ts`)のタスク([P])
- T035・T036

---

## Parallel Example: User Story 1

```bash
# 単体テストと e2e を並行して書く(別のファイル)
Task: "T012 apps/web/tests/notebook-today.test.tsx に US1 の単体テスト"
Task: "T013 e2e/my-notebook-today.spec.ts に US1 の e2e"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 2(共通の入力部品・状態・URL・入力の判定・表紙)
2. Phase 3(US1)で、自分のノートの今日のページで新しく書ける
3. **止めて確かめる**: quickstart.md §3「新しく書く」

### Incremental Delivery

1. US1 → US2(直す)→ US3(入力を失わない)→ US4(0件)→ US5(他人のノート)→ US6(表紙・裏表紙・URL・見た目)
2. US1〜US5 はどれも P1。PR は1本にまとめ(1 Issue 1 ブランチ)、コミットで区切る

---

## 受け入れ条件の対応表

| 受け入れ条件 | タスク |
|---|---|
| US1-1 | T012 (1)、T013 (1)、T015 |
| US1-2、US1-3 | T012 (3)、T013 (2) |
| US1-4、US1-5 | T012 (3)、T013 (3) |
| US1-6 | T012 (2) |
| US1-7 | T012 (5)(6)、T013 (4)、T015 |
| US1-8 | T013 (5) |
| US1-9 | T012 (4)、T013 (6) |
| US2-1 | T018 (1)、T019 (1) |
| US2-2 | T018 (2)、T019 (2)、T020 |
| US2-3 | T018 (3)、T019 (3) |
| US2-4 | T018 (2)、T019 (2) |
| US2-5、US2-6 | T018 (4)、T019 (4) |
| US3-1 | T002 (2)、T021 (1)、T022 (1) |
| US3-2 | T021 (2)、T022 (2) |
| US3-3 | T021 (3)、T022 (3) |
| US3-4 | T022 (4)、T033 (4) |
| US3-5 | T021 (4)、T022 (5) |
| US3-6 | T021 (5)、T022 (6) |
| US3-7 | T002 (5)、T021 (7)、T022 (7) |
| US4-1 | T024 (1)、T025 (1)、T027(U1)、T029(E10) |
| US4-2 | T010、T024 (2)、T025 (2) |
| US4-3、US4-4 | T024 (2)(3)、T025 (3) |
| US4-5 | T024 (4)、T025 (4)、T027(U2) |
| US4-6 | T024 (5)、T025 (5)、T027(U3)、T029(E11) |
| US5-1、US5-2 | T012 (7)、T028 (2)、T030 (1) |
| US5-3 | T030 (2) |
| US5-4 | T028 (1)、T030 (3) |
| US5-5 | T024 (6)、T029(E18)、T030 (4) |
| US5-6 | T028 (3)、T030 (5) |
| US6-1 | T006 (10)、T032 (1)、T033 (1) |
| US6-2 | T006 (10)、T032 (2)、T033 (2) |
| US6-3 | T032 (4)、T033 (3) |
| US6-4 | T004、T032 (8)、T033 (4) |
| US6-5 | T033 (5) |
| US6-6 | T032 (7)、T033 (6) |
| Edge Cases(矢印キー・スワイプ) | T008、T032 (5)(6)、T033 (8) |
| Edge Cases(表示中に日付が変わる) | T006 (8)(`todayDate` は開いた時点)、T021 (11) |
| 監査 H1(日付だけ変えたときの書きかけ) | T002 (7)、T003 |
| 監査 M1(保存中に離れる) | T002 (8)、T006 (9)、T021 (9)(10)、T023 |
| Edge Cases(別の端末で保存・削除) | T021 (5)(6)、T022 (6) |
| Edge Cases(最新の日記が今日より後) | T006 (2)、T018 (6) |
| Edge Cases(新しい側の読み込み中・失敗) | T006 (1)(13)、T024 (5) |
| Edge Cases(HTML・スクリプトの文字列) | T035 (4) |
| Edge Cases(ログインの期限切れ) | T021 (4) |
| Edge Cases(別の利用者でログインし直す) | T035 (5) |
| FR-001 | T012 (7)、T028 (3) |
| FR-002 | T006 (2)(4)、T018 (2) |
| FR-003 | T006 (8)、T012 (1) |
| FR-004 | T006 (1)(13)、T024 (5) |
| FR-005 | T013 (1)、T032 (1)〜(3) |
| FR-006 | T012 (2)、T018 (2) |
| FR-006a | T006 (4)、T010、T024、T025、T027 |
| FR-007 | T002 (5)、T012 (1)、T018 (2) |
| FR-008 | T001、T012 (4)、T021 (4)〜(6) |
| FR-009 | T002、T021 (2)(3)(7) |
| FR-010 | T006 (9)、T012 (5)、T018 (3) |
| FR-011 | T021 (4)〜(6)、T022 (5)(6) |
| FR-012 | T002 (2)、T021 (1)、T022 (1) |
| FR-013 | T008、T032 (5)(6)、T033 (8) |
| FR-014 | T006 (7)、T012 (3) |
| FR-015 | T032 (4) |
| FR-016 | T006 (10)(11)、T032 (1)(2)、T033 (1)(2) |
| FR-017 | T004、T012 (5)、T032 (8)、T033 (4) |
| FR-018 | T004、T028 (1)(4)、T030 (3) |
| FR-019 | T006 (8)、T012 (1)、T018 (1) |
| FR-020 | T012 (7)、T028 (2)、T030 (1)(4) |
| FR-020a | T030 (3)、plan.md(既存の `/me/diaries` だけを使う)。送信内容を書き換えた検査は既存のサーバーのテスト `apps/server/tests/integration/diary-update.test.ts`「returns 404 for a date without a diary and for other users」・「returns 404 when another user tries to delete it」(`/me/diaries` はセッションの本人だけ。029 では変えない) |
| FR-021 | plan.md(DDL・API・形式の変更なし)、T013 (5) |
| FR-022 | T002 (1)、T018 (7)、T035 (1)(2) |
| FR-023 | T030 (2) |
| FR-024 | T035 (3) |
| FR-025 | T035 (3) |
| FR-026 | T001、T003、T018 (4)、T037 |
| SC-001 | T012 (1)、T013 (1) |
| SC-002 | T013 (5) |
| SC-003 | T002 (7)(8)、T021 (1)〜(6)(9)(10)、T022 |
| SC-004 | T030 (2)、T017・T038・T037(023・027・028 の既存テスト) |
| SC-005 | T028 (1)、T030 (3)、既存の `apps/server/tests/integration/diary-update.test.ts`「returns 404 for a date without a diary and for other users」(監査 L2) |
| SC-006 | T033 (7) |
| SC-007 | T033 (5) |
| SC-008 | T024 (5)、T025 (5) |
