---

description: "Task list for 047-fix-stale-calendar-load"
---

# Tasks: 遅れて届いた古い読み込みの応答で、新しい表示を上書きしない(カレンダー・コメント一覧)

**Input**: Design documents from `/specs/047-fix-stale-calendar-load/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/use-latest-action.md, quickstart.md

**Tests**: 必須(憲章 V、FR-007)。テストのタスクは、対応する実装のタスクより前に置く。再現のテスト(T004・T007・T010)は、修正の前に失敗することを確かめ、その結果をこのファイルの該当タスクの下に記録する。

**Organization**: ユーザーストーリーごと。1つのタスクは1回のコミット。

**Push の注意**: 失敗するテストを含むコミット(T004・T007・T010 の直後)は、単独で push しない(pre-push の `npm run verify` が失敗する。憲章の品質ゲート)。続く実装のタスクのコミットまで終えてから push する。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、依存がない)
- **[Story]**: 対応するユーザーストーリー(US1、US2)

## Path Conventions

- Web アプリ: `apps/web/src/`、`apps/web/tests/`(plan.md の Project Structure)
- `e2e/`・`playwright.config.ts`・`apps/server/`・`packages/shared/` は変えない(FR-010・FR-011)

---

## Phase 1: Setup(テストの補助)

**Purpose**: 応答の届く順序をテストで制御できるようにする(research.md §3)

- [x] T001 `apps/web/tests/helpers.ts` に、テストの補助 `deferredFetch()` を追加する: `fetch` を `vi.stubGlobal` で差し替え、呼ばれるたびに `Promise.withResolvers<Response>()` で作った保留中の応答を返す。呼び出しを `{ url, method, resolve(reply), reject(error) }` の配列で記録し、テストが URL と呼ばれた順で選んで、好きな順に解決できるようにする(`reply` は既存の `mockFetch` と同じ `{ status, body }`。`GET /api/v1/me` は `mockFetch` と同じく `me` をすぐ返し、記録しない)。既存の `mockFetch` は変えない。補助だけのコミットで、動作の変更はない(憲章 V の TDD の対象外)。

---

## Phase 2: Foundational(規則の一箇所の定義。US1・US2 の前提)

**Purpose**: `useLatestAction`(FR-001〜FR-004・FR-008、contracts §1)

- [x] T002 `apps/web/tests/use-latest-action.test.tsx` を作り、`renderHook` と手で解決する Promise で、contracts §1 の L1〜L8・L10 を確かめる: (L1) 2回 `run` して先のものが後に成功しても `apply` は後の値だけで呼ばれる(順序を変えた両方)。(L2) 先のものの失敗は `error` を変えず、後のものの失敗は `error` に入る。(L3) 先のものが終わっても `pending` は `true` のまま、後のものの終わりで `false`。(L4) `run` の始めに `error` が `null`。(L5) `unmount` の後に終わった読み込みは `apply` を呼ばない。(L6) 進行中の `supersede()` は `true` を返し、その読み込みは反映されず `pending` が `false`。進行中でなければ `false`。(L7) 捨てられた `run` の Promise も解決し、失敗でも reject しない。(L8) 捨てた失敗で `console.error` などが呼ばれない。(L10) 再描画で `run`・`supersede` の参照が変わらない。フックがまだないので失敗することを確かめる。
- [x] T003 `apps/web/src/lib/use-action.ts` に `useLatestAction` を実装し(plan.md「修正の方針・共通」、data-model.md の状態遷移)、T002 を通す。通し番号は `useRef`、画面を離れたときは effect の後片付けで番号を進める(StrictMode の作り直しでも壊れないよう、「外れた」の印は使わない)。`useAction`・`useTrackedAction`・`useActionTracker` は変えない。JSDoc に、規則(最後に始めた読み込みだけを反映する)と、通信を止めない理由(research.md §2)を一文で書く。

**Checkpoint**: フックの単体のテストが通る。画面はまだ変わっていない。

---

## Phase 3: User Story 1 - カレンダーで「前の月」を素早く押しても、先月の日記の日付が表示される (Priority: P1) 🎯 MVP

**Goal**: カレンダーの見出しの月と日付の印が、常に最後に始めた月の読み込みの結果になる(FR-005、contracts §2)

**Independent Test**: 今月の応答を遅らせて「前の月」を押し、先月 → 今月の順に応答を返しても、先月のリンクが表示されたまま(quickstart.md §1・§2)

### Tests for User Story 1 ⚠️

- [x] T004 [US1] `apps/web/tests/calendar.test.tsx` に、US1-1 の再現のテストを追加する(テスト名に `US1-1` を含める): 今日を 2026年12月(`vi.setSystemTime`)にし、`deferredFetch` で `/me/diaries?month=2026-12` を保留したままカレンダーを開き、「前の月」を押し、`month=2026-11`(`dates: ['2026-11-15']`)を先に、`month=2026-12` を後に解決する。見出しが「2026年11月」で、「11月15日 絵日記あり」のリンクがあることを確かめる。**修正の前のコードで失敗することを確かめ、失敗したテスト名と理由の要点をこのタスクの下に記録する**(FR-007・SC-001)。
  - 記録(修正の前): 失敗。`stale month responses (047) > US1-1: keeps the previous month links when the current month answers late` が、「11月15日 絵日記あり」のリンクが見つからない(`Unable to find role="link"`)で失敗した。遅れた12月の応答が11月の表示を上書きしたため。
- [x] T005 [US1] `apps/web/tests/calendar.test.tsx` に、US1-2〜US1-6 のテストを追加する(テスト名に番号を含める): (US1-2) 12月 → 11月の順に解決し、12月の解決の後は表(`table`)がなく、11月の解決の後にリンクが出る。(US1-3) 12月 → 11月 → 10月と押し、10月・11月・12月の順に解決して、表示は 10月の内容だけ。(US1-4) 12月 → 11月 → 「次の月」で 12月に戻り、3つの応答を複数の順(少なくとも「2回目の 12月が最初」「11月が最後」「最初の 12月が最後」)で解決して、最後の表示が2回目の 12月の内容で、11月の印がない。(US1-5) 12月を失敗(500)させ、11月の成功・失敗のそれぞれで、12月のエラーが表示されず 11月の結果だけが出る。(US1-6) 切り替えない1回の読み込みの成功・失敗の表示が今と同じ(既存のテストで足りる項目は、既存のテスト名を記録して重複させない)。US1-6 以外のうち、修正の前に失敗するものを確かめ、このタスクの下に記録する。
  - 記録(修正の前): 7件が失敗(US1-1 は T004 と同じ)。US1-2(遅れた12月の応答で、読み込み中なのに表が出る)、US1-3(10月でなく別の月の印が出る)、US1-4(「12月 → 11月 → 12月」の2件: 応答が「2回目の12月が最初」「最初の12月が最後」の順だと、2回目の12月の印が出ない)、US1-5(古い失敗が表示される、または最後の月の失敗の後に表が残る)。「要求の順に返る」US1-4 と、URL の `?month=` のテストは、修正の前でも通る(既存の動作を確かめるもの)。US1-6 は既存のテストで足りる: `marks dates that have a diary and links to them`、`shows an error instead of an empty calendar when loading fails`、`shows no grid and no legend, only the error, when the request returns 500 (US4-2)`、`shows the connection error and no grid when offline (US4-3)`。

### Implementation for User Story 1

- [x] T006 [US1] `apps/web/src/features/calendar/CalendarPage.tsx` の `load` を `useLatestAction` に替える(plan.md「カレンダー」): `read` は `setDates(null)` の後に `api<CalendarMonth>(...)` を返し、`apply` で `favoriteDates`・`followingDates`・`dates` を反映する。`useEffect` と `ErrorMessage`、`month` の検証、見た目は変えない(contracts §2 C4・C5)。T004・T005 と既存の `calendar.test.tsx` のすべてを通す。T004 の記録の下に「修正の後: 成功」と書く。
  - 記録(修正の後): 成功。T004・T005 と既存の `calendar.test.tsx` の24件がすべて通った。

**Checkpoint**: US1 の受け入れシナリオ 1〜6 のテストが通る。ここで T004〜T006 を push できる。

---

## Phase 4: User Story 2 - コメントを投稿した直後に、遅れた古い一覧で投稿が消えない (Priority: P2)

**Goal**: 投稿・削除の結果が、それより前に始めた一覧の読み込みの応答で置き換わらない(FR-006、contracts §3)

**Independent Test**: 一覧の読み込みを2回同時に始め、後に始めた方の応答で一覧が出た後に投稿し、その後に古い応答を返しても、投稿したコメントが残る(quickstart.md §1・§2)

### Tests for User Story 2 ⚠️

- [x] T007 [US2] `apps/web/tests/comments-page.test.tsx` に、US2-1 の再現のテストを追加する(テスト名に `US2-1` を含める): `deferredFetch` を使い、コメントのページを `<StrictMode>` で描いて一覧の読み込みを2回始める(StrictMode で2回にならない場合は、同じ画面を描き直して2回目の読み込みを起こし、その方法をテストのコメントに書く)。**後に始めた方**の読み込みを解決して一覧を出し、コメントを投稿して成功させ(続きのページなし)、その後に先に始めた方(投稿前の一覧)を解決する。投稿したコメントが一覧に残ることを確かめる。日記の読み込み(`GET /users/:handle/diaries/:date`)・読み直しは成功で返す。**修正の前のコードで失敗することを確かめ、失敗したテスト名と理由の要点をこのタスクの下に記録する**(FR-007・SC-001)。
  - 記録(修正の前): 失敗。`DiaryCommentsPage stale comment responses (047) > US2-1: keeps a posted comment when an older list response arrives after the post` が、投稿したコメント(「とうこう」)が一覧にない(`Unable to find an element with the text`)で失敗した。投稿の後に届いた古い一覧の応答が、投稿の結果を置き換えたため。StrictMode で描き、effect の二重実行で一覧の読み込みを2回始めている。
- [x] T008 [US2] `apps/web/tests/comments-page.test.tsx` に、US2-3・US2-4 のテストを追加する(テスト名に番号を含める): (US2-3) 読み込みが1回のときの成功(一覧)・失敗(エラーと「再読み込み」、読み込み中は押せない)の表示が今と同じ(既存のテストで足りる項目は、既存のテスト名を記録して重複させない)。(US2-4) T007 と同じ状況で、本人の日記のとき、既読の送信(`POST /me/diaries/:date/reactions/read`)に、先に始めた方の応答にだけ含まれるコメントの ID が入らない。修正の前の結果(成功・失敗)を、このタスクの下に記録する。
  - 記録(修正の前): US2-4 は失敗。`US2-4: marks as read only the ids of the shown comments, not ones only in a dropped response` が、捨てるはずの古い応答だけにあるコメントが表示された(`expected <p class="comment__body"> to be null`)で失敗した(既読の送信にも含まれる)。US2-3 は既存のテストで足りる: `shows an error with a retry button, never "no comments yet", when loading fails for %s, then reloads (FR-015)`(本人・フォロワーの2件)、`switches to the error when reloading the comments fails after a post (stale content is not kept)`。

### Implementation for User Story 2

- [x] T009 [US2] `apps/web/src/features/reactions/CommentsPanel.tsx` の `load` と `reloadComments` を、1つの `useLatestAction` にまとめる(plan.md「コメント一覧」、contracts §3 M1・M2): `read` は失敗を `{ ok: false }` に変えて返し、`apply` で成功なら `setComments(page)`・`setFailed(false)`、失敗なら `setComments(null)`・`setFailed(true)`。`reloadComments` は `load.run` にし、使われなくなる `guarded` を削除する。T007・T008 と既存の `comments-page.test.tsx`・`comment-section.test.tsx` のすべてを通す。T007 の記録の下に「修正の後: 成功」と書く。
  - 記録(修正の後): 成功。T007・T008 と既存の `comments-page.test.tsx`・`comment-section.test.tsx` の44件がすべて通った。
- [x] T010 [US2] `apps/web/tests/comments-page.test.tsx` に、US2-2 のテストを追加する(テスト名に `US2-2` を含める): 一覧が表示された後にコメントを削除し、削除の後の一覧の読み直しを保留したまま、コメントを投稿して成功させる。その後に、削除の後の読み直し(投稿を含まない一覧)を解決し、さらに投稿の後の読み直し(投稿を含む一覧)を解決して、投稿したコメントが一覧にあり、削除したコメントがないことを確かめる。解決の順を逆にした場合(投稿の後の読み直しが先)も確かめる。T009 の後のコードで失敗することを確かめ、このタスクの下に記録する。
  - 記録(T011 の前): 失敗(2件。解決の順が両方)。`US2-2: a post made while a reload after deleting is in flight is kept` が、投稿したコメント(「とうこう」)が一覧にない(`Unable to find an element with the text`)で失敗した。投稿が、進行中の読み直しを捨てず、遅れた読み直し(投稿を含まない一覧)が投稿の結果を置き換えたため。
- [x] T011 [US2] `apps/web/src/features/reactions/CommentSection.tsx` に props `supersedeReload?: () => boolean` を追加し、`post` で `POST` の成功と `setBody('')` の直後に呼ぶ。`true` なら `await reload(); await onChanged?.(); return;`、`false` なら今と同じ(contracts §3 M3・M4、research.md §5)。`CommentsPanel.tsx` から `load.supersede` を渡す。props の JSDoc に、呼ぶ時点と意味を書く。T010 と、既存の `comment-section.test.tsx`・`comments-page.test.tsx` のすべてを通す。T010 の記録の下に「T011 の後: 成功」と書く。
  - 記録(T011 の後): 成功。T010(2件)と、`apps/web/tests` のすべて(65ファイル・1396件)が通った。

**Checkpoint**: US2 の受け入れシナリオ 1〜4 のテストが通る。ここで T007〜T011 を push できる。

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T012 SC-003 の確認(quickstart.md §3): `git diff main --stat -- e2e playwright.config.ts` が空であることを確かめ(FR-011)、`npx playwright test e2e/calendar.spec.ts -g "opens a past diary from the calendar" --project=mobile-360 --repeat-each=20` を実行し、成功の数・所要時間をこのタスクの下に記録する。失敗があれば、原因(アプリの競合か、E2E の待ち方か)を記録し、後者なら別の Issue として提案する旨を引き継ぎに書く(spec Clarifications Q6)。`e2e/` は変えない。コミットは記録だけ。
  - 記録: **SC-003 は未実施(満たしたことにしない)**。`git diff origin/main --stat -- e2e playwright.config.ts` は空(FR-011 は満たす)。`npx playwright test` は、開発サーバー(HTTPS)・PostgreSQL 18・メールサーバー・秘密の環境変数(`.env`)を起動する必要があり、この実行環境では用意しなかった(別の作業ツリーと共有する 5432 番のポートと DB を、勝手に起動・変更しないため)。CI の `e2e` のジョブ、または人間が quickstart.md §3 の手順で `--repeat-each=20` を実行して確かめる必要がある。
- [x] T013 最後の確認を行い、結果をこのタスクの下に記録する: (SC-002) `git diff main -- apps/web/tests` で、既存のテストの削除・`skip`・`only`・期待値の緩和がない。(FR-010) `git diff main -- apps/web/src` に `console.`・`localStorage`・`sessionStorage`・`indexedDB` の追加がなく、`api(` の URL・メソッドの変更がない。(FR-008) 規則の判定(通し番号の比較)が `useLatestAction` の中だけにあり、`CalendarPage.tsx`・`CommentsPanel.tsx`・`CommentSection.tsx` に番号の比較がない。`npm run verify` が通る。コミットは記録だけ。
  - 記録: (SC-002) 既存のテストの削除・`skip`・`only`・期待値の緩和はない(`apps/web/tests` の削除行は、`import` の行の差し替えだけ)。(FR-010) `apps/web/src` に `console.`・`localStorage`・`sessionStorage`・`indexedDB` の追加はなく、`api(` の URL・メソッドは変わらない(カレンダーの呼び出しは `return api<CalendarMonth>(...)` に形を変えただけ)。(FR-008) 通し番号の比較は `useLatestAction` の中だけ(`CalendarPage.tsx`・`CommentsPanel.tsx`・`CommentSection.tsx` にない。既存の `DiarySubpage.tsx`・`LikesPanel.tsx`・`unread.tsx` は plan.md の記録のとおり変えない)。`npm run verify` は通った(typecheck・lint・test 65ファイル 1396件・audit・secrets。lint の警告は既存の `DiaryForm.tsx` の1件だけ)。

---

## 受け入れ条件とタスクの対応

| 受け入れ条件・要件 | タスク |
|--------------------|--------|
| US1-1(再現の確認) | T004(修正の前に失敗)、T006 |
| US1-2・US1-3・US1-4・US1-5 | T005、T006 |
| US1-6 | T005(既存のテストの確認を含む)、T006 |
| US2-1(再現の確認) | T007(修正の前に失敗)、T009 |
| US2-2 | T010、T011 |
| US2-3・US2-4 | T008、T009 |
| FR-001〜FR-004 | T002、T003(フック)。画面で T005・T008・T010 |
| FR-004(画面を離れた後) | T002 の L5、T003 |
| FR-005 | T004〜T006(月の切り替えは `month` の変化として一箇所で `run`) |
| FR-006 | T007〜T011 |
| FR-007・SC-001 | T004・T007 の記録(T010 も記録) |
| FR-008 | T003、T013 |
| FR-009 | research.md §4(設計で完了)。提案は引き継ぎで Spec Lead から人間に |
| FR-010 | T002 の L8、T013 |
| FR-011・SC-003 | T012 |
| SC-002 | T005・T008・T010 と既存のテスト、T013 |
| SC-004 | T005 の US1-6、T008 の US2-3、既存のテスト |
| Edge Cases(同じ月への再要求・読み込み中の表示・古い失敗・画面を離れた後・URL で月を変える) | T005(US1-4・US1-2・US1-5)、T002 の L5、T006(`month` の変化ごとの `run`) |

---

## Dependencies & Execution Order

- **Phase 1(T001)** → **Phase 2(T002 → T003)** → **Phase 3(US1)** と **Phase 4(US2)** → **Phase 5**
- US1(T004 → T005 → T006)と US2(T007 → T008 → T009 → T010 → T011)は、どちらも T001・T003 にだけ依存する。別のファイルなので、並行して進められる。
- T012・T013 は、T006・T011 の後。
- 各ストーリーの中は、テスト → 実装の順(憲章 V)。

### Parallel Opportunities

- T003 の後、US1 と US2 を別の担当で同時に進められる(`calendar.test.tsx`・`CalendarPage.tsx` と、`comments-page.test.tsx`・`CommentsPanel.tsx`・`CommentSection.tsx` は重ならない)。
- ストーリーの中のタスクは、同じテストファイルを触るため、順に行う。

```text
T001 → T002 → T003 ─┬─ US1: T004 → T005 → T006 ─┐
                    └─ US2: T007 → T008 → T009 → T010 → T011 ─┴─ T012 → T013
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. T001〜T003(補助とフック)
2. T004〜T006(カレンダー。Issue の本題、E2E の失敗の原因)
3. **止めて確認**: US1 のテストと `npm run verify`。可能なら T012 を先に行い、E2E が通るかを見る

### Incremental Delivery

1. MVP(US1)の後、US2(T007〜T011)
2. 最後に T012・T013 の記録

## Notes

- 再現のテストの失敗の記録は、テスト名と、期待と実際の違い(例: 「11月15日 絵日記あり」のリンクが見つからない)の要点だけ。テストのデータ以外の内容は書かない。
- コミットメッセージは英語の Conventional Commits で、末尾に `(047)` を付ける(例: `test: reproduce stale calendar load (047)`)。
