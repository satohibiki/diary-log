---

description: "Task list for 050-use-latest-action-dedupe"
---

# Tasks: 手書きの古い応答の番号を一箇所の規則に寄せ、規則の重複をなくす

**Input**: Design documents from `/specs/050-use-latest-action-dedupe/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/viewed-diary.md, quickstart.md

**Tests**: 必須(憲章 V、FR-011)。テストのタスクは、対応する実装のタスクより前に置く。守る動作のテストは置き換えの前に**成功**し、変わる点(spec Clarifications Q3・Q5。contracts V7・V8・V9 の失敗の場合)のテストは置き換えの前に**失敗**することを確かめ、その結果をこのファイルの該当タスクの下に記録する。置き換えの後の成功も、実装のタスクの下に記録する。

**Organization**: ユーザーストーリーごと、spec の優先順(US1〜US3)。1 つのタスクは 1 回のコミット。

**Push の注意**: 失敗するテストを含むコミット(T003 の直後)は、単独で push しない(pre-push の `npm run verify` が失敗する)。T004 のコミットまで終えてから push する。全テストの並列実行で `cover-editor.test.tsx` が時間切れになる場合は quickstart.md §4。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、依存がない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

## Path Conventions

- Web アプリ: `apps/web/src/`、`apps/web/tests/`(plan.md の Project Structure)
- 変えない: `apps/web/src/lib/use-action.ts`(FR-012、research.md §1)、`LikesPanel.tsx`(FR-007)、`CommentsPanel.tsx`、`apps/web/tests/helpers.ts`、`e2e/`、`apps/server/`、`packages/shared/`
- 既存のテスト(`diary-subpage.test.tsx`・`comments-page.test.tsx`・`likes-page.test.tsx`・`app-shell.test.tsx`・`use-latest-action.test.tsx`)の期待値を変えない・削除しない(FR-008)
- テスト名には spec のシナリオ番号か contracts の番号と `(050)` を含める(例: `US1-6: keeps the later reload when the earlier reload arrives last (050)`)
- テストの道具は 047 の `deferredFetch()`(`apps/web/tests/helpers.ts`)

---

## Phase 1: Setup

- [x] T001 置き換えの前の状態を記録する: quickstart.md §3 の重複の検索(`git grep -nE 'useRef\(0\)|\+\+[A-Za-z]+Ref\.current|[A-Za-z]+Ref\.current \+= 1' -- apps/web/src`)を実行し、出力が research.md §5 の表(`use-action.ts`・`DiarySubpage.tsx`・`unread.tsx`・`Notebook.tsx`・`ShareDialog.tsx`・`SearchPage.tsx`)と一致することを確かめて、このタスクの下に記録する(spec Clarifications Q6: 検索の方法が手書きの番号を見つけられることの確認)。quickstart.md §2 の既存のテストを実行し、すべて成功することを記録する。この記録だけを `specs/050-use-latest-action-dedupe/tasks.md` にコミットする
  - 記録(2026-12-28): 検索の出力は `use-action.ts`(`latest`)・`DiarySubpage.tsx`(`latestRef` 19・23・38 行)・`unread.tsx`(`latestRef` 22・26 行)・`Notebook.tsx`(`generationRef`・`jumpTokenRef`)・`ShareDialog.tsx`(`generationRef`)・`SearchPage.tsx`(`lastIdRef`)で、research.md §5 の表と一致した(検索の方法が手書きの番号を見つけられる)。quickstart.md §2 の既存のテスト 5 ファイル・107 件はすべて成功した。

## Phase 2: Foundational

なし。規則(`useLatestAction`)とテストの道具(`deferredFetch`)は 047 で用意済みで、変えない。

---

## Phase 3: User Story 1 - 日記のページで、日記と件数がこれまでどおり正しく表示される (Priority: P1) 🎯 MVP

**Goal**: `useViewedDiary` の最初の読み込みと読み直しを 1 つの `useLatestAction` に通し、`latestRef` を取り除く(FR-001〜FR-005、contracts V1〜V10)

**Independent Test**: `renderHook` と `deferredFetch` で、読み込み・読み直しの応答の届く順を入れ替えても、最後に始めた読み込みの結果だけが反映され、`reload` の失敗は最後の読み直しのときだけ呼び出し側に届く(quickstart.md §1)。既存の `diary-subpage.test.tsx`・`comments-page.test.tsx` が期待値を変えずに通る

### 既存のテストとの対応(新しいテストを足さない項目)

| シナリオ | 既存のテスト |
|----------|--------------|
| US1-1 | `diary-subpage.test.tsx` `shows a loading message, then the back link, the heading, the diary, the icons and the content for your own diary`・`puts the back link, the heading, the diary, the icons and the content in this order (043 FR-003)` |
| US1-2 | `diary-subpage.test.tsx` の 404 で `ErrorMessage` だけを出すテスト(`.diary-page` が出ないことを確かめるもの) |
| US1-3 | `diary-subpage.test.tsx` `does not keep the previous diary when the handle or the date changes`(前の日記の応答が後から届く点は T003 で足す) |
| US1-4 | `comments-page.test.tsx` `keeps the diary shown while posting and deleting comments, and updates the count (US1-4)`・`reads the diary again after deleting a comment` |
| US1-5 | `comments-page.test.tsx` `shows an error and does not keep the old count as correct when reading the diary again fails`(ページが `ErrorMessage` にならない点は T002 で足す) |

### Tests for User Story 1 ⚠️

- [x] T002 [US1] 新しいファイル `apps/web/tests/use-viewed-diary.test.tsx` を作り、`describe('useViewedDiary (050)')` に**守る動作**のテストを書く。`deferredFetch()` を使い、`renderHook(({ handle, date }) => useViewedDiary(handle, date), { initialProps: { handle: 'bob', date: '2026-12-05' } })` で描く(`useViewedDiary` は `apps/web/src/features/diary/DiarySubpage.tsx` から import。日記の応答の本文は `diary-subpage.test.tsx` の `listed()` と同じ形の `ListedDiary` をファイル内に用意する)。テスト: (V5・US1-4) 最初の読み込みの成功の後に `reload()` を始めると `diary` は消えず、応答の後に件数が置き換わり、`reload()` が解決する。(V6・US1-5) 最初の読み込みの成功の後の `reload()` を 500 で失敗させると、`reload()` がその失敗で reject し、`result.current.error` は `null`、`diary` は残る。(US1-6) `reload()` を 2 回続けて始め、後の方(コメント 2 件)を先に、前の方(コメント 1 件)を後に成功で解決すると、`diary.commentCount` は後の方の値のまま。(US1-7 a) `reload()` を始めた後に `rerender({ handle: 'carol', date: '2026-12-06' })` し、carol の応答を先に、bob の読み直しの応答を後に成功で解決すると、`diary` は carol のまま。(US1-7 b) StrictMode を使わず、`rerender` で carol に変えた後、carol の応答の前に bob の最初の読み込みの応答(成功)が届いても `diary` は `null` のまま(読み込み中)で、その後 carol が表示される。(US1-8 成功) `reload()` の進行中に `unmount()` し、応答を成功で解決しても例外が出ず、`reload()` が解決する。置き換えの前に実行し、すべて成功することを確かめる(今の番号の共有で守られている動作)。結果をこのタスクの下に記録してコミットする
  - 記録(置き換えの前): 6 件(V5・V6・US1-6・US1-7a・US1-7b・US1-8 成功)すべて成功した(`npx vitest run apps/web/tests/use-viewed-diary.test.tsx`)。監査の前提どおり。
- [x] T003 [US1] `apps/web/tests/use-viewed-diary.test.tsx` の同じ `describe` に、**変わる点**(spec Clarifications Q3・Q5)のテストを足す: (V7) `reload()` を 2 回続けて始め、後の方を成功で解決した後に前の方を 500 で失敗させると、前の `reload()` は reject せずに解決し、`diary` は後の方の値のまま。(V7 b) `reload()` の進行中に `rerender` で carol に変え、carol の成功の後に bob の読み直しを 500 で失敗させると、その `reload()` は解決し、`error` は `null`。(V8) `rerender` で carol に変えた後、carol の成功の後に bob の最初の読み込みを 404 で失敗させても、`error` は `null` のままで carol が表示される。(V9) `reload()` の進行中に `unmount()` し、応答を 500 で失敗させると、`reload()` は reject せずに解決する。置き換えの前に実行し、4 件とも失敗することを確かめ、失敗の理由の要点をこのタスクの下に記録してコミットする(このコミットは単独で push しない)
  - 記録(置き換えの前): 4 件とも失敗した。V7・V7b・V9 は、追い越された・画面を離れた後の `reload()` が、番号に関係なく `api()` の失敗でそのまま reject する(期待は解決)。V8 は、追い越された bob の最初の読み込みの 404 が `error` に入る(期待は `null`)。

### Implementation for User Story 1

- [x] T004 [US1] `apps/web/src/features/diary/DiarySubpage.tsx` の `useViewedDiary` を置き換える(plan.md「US1」、data-model.md §1、research.md §1〜§3): `latestRef` と `useAction` をやめ、1 つの `useLatestAction<[Request], Result>` に最初の読み込みと読み直しを通す。`Request` は `{ mode: 'load' | 'reload', handle, date }` で、`mode: 'reload'` のときだけ `outcome: { failed?: { error: unknown } }` を持つ。`read` は、`mode: 'load'` なら最初に `setDiary(null)` してから `api<ListedDiary>(`/users/${handle}/diaries/${date}`)` を待ち、失敗は投げる。`mode: 'reload'` なら同じ通信の失敗を `{ mode: 'reload', ok: false, error, outcome }` に変えて返す。`apply` は `load` の成功で `setAvatarVersion(nextAvatarVersion())`・`setDiary`、`reload` の成功で `setDiary`、`reload` の失敗で `outcome.failed = { error }` だけを行う。`useEffect(() => { void run({ mode: 'load', handle, date }); }, [run, handle, date])`。`reload` は `useCallback` で、受け皿を作って `await run({ mode: 'reload', handle, date, outcome })` し、`outcome.failed` があればその `error` を投げる。戻り値(`error: load.error`、`loading: diary === null && load.error === null` など)と `DiarySubpage` は変えない。不要になった `useRef`・`useAction` の import を削除する。関数の上のコメントを、規則を `useLatestAction` に任せたこと(050)に合わせて直す。T002・T003 と、quickstart.md §2 の既存のテストを通す。結果をこのタスクの下に記録してコミットし、T002〜T004 を push する
  - 記録(置き換えの後): `use-viewed-diary.test.tsx` 10 件(守る動作 6・変わる点 4)がすべて成功。`diary-subpage`・`comments-page`・`likes-page` の既存のテストも成功(4 ファイル 62 件)。`tsc`・`eslint` は新しい指摘なし。監査 L3 のとおり、`apply` は引数を書き換えず、受け皿の `fail(error)` を呼ぶ形にした(受け皿の設計は変えていない)。

**Checkpoint**: US1 の受け入れシナリオ 1〜8 がテストで確かめられ、すべて通る。

---

## Phase 4: User Story 2 - ツールバーの未読の件数が、これまでどおり最新の確認の結果を示す (Priority: P2)

**Goal**: `UnreadProvider` の `latestRef` を取り除き、`useLatestAction` に任せる(FR-001・FR-006、contracts U1〜U6)

**Independent Test**: `app-shell.test.tsx` の未読の件数のテスト(既存と T005)が、置き換えの前後で通る

### 既存のテストとの対応

| シナリオ | 既存のテスト(`app-shell.test.tsx` の未読の件数の `describe`) |
|----------|--------------|
| US2-1 | 確認の前に件数も失敗の印も出ないテスト(`link().textContent` が `新しい反応` のもの) |
| US2-2 | `shows the number of unread reactions and reads it after the label (US2-1)`、「99+」のテスト |
| US2-3 | 成功の後の失敗で前の件数を残さず失敗の印を出すテスト |
| US2-4 | `checks again on every screen change`・`checks again when a screen asks for it with refresh()` |
| US2-5(成功) | `ignores the response of an older request that arrives late` |

### Tests for User Story 2 ⚠️

- [x] T005 [P] [US2] `apps/web/tests/app-shell.test.tsx` の未読の件数の `describe` の、`ignores the response of an older request that arrives late` の後に、`US2-5: ignores a failure of an older request that arrives late (050)` を足す。書き方は隣のテストと同じ(`withImplicitMe` と手で解決する `fetch`、`Reader` の `refresh()`)で、前の確認の応答を失敗(500、または reject)にする。後の確認(件数 1)を先に解決して `新しい反応 1件` を待ち、その後に前の確認を失敗させても、表示が `1` のままで失敗の印が出ないことを確かめる。置き換えの前に実行し、成功することを確かめる(今のコードも前の失敗を捨てている)。結果をこのタスクの下に記録してコミットする
  - 記録(置き換えの前): `npx vitest run apps/web/tests/app-shell.test.tsx -t 050` で成功した。

### Implementation for User Story 2

- [x] T006 [US2] `apps/web/src/features/reactions/unread.tsx` の `UnreadProvider` を置き換える(plan.md「US2」、data-model.md §2): `latestRef` と手書きの `refresh` をやめ、`const { run: refresh } = useLatestAction((): Promise<UnreadState> => api<UnreadCount>('/me/reactions/unread-count').then(({ count }) => ({ kind: 'count', count }), () => ({ kind: 'failed' })), setState)` にする。初期の状態 `{ kind: 'unknown' }`、`useEffect(() => { void refresh(); }, [refresh, pathname])`、`useMemo` の `value` は今のまま。不要になった `useRef` の import を削除し、`useLatestAction` を `../../lib/use-action.ts` から import する。コンポーネントの上のコメントを、規則を `useLatestAction` に任せたこと(050)に合わせて直す。T005 と `app-shell.test.tsx` の既存のテストを通す。結果をこのタスクの下に記録してコミットし、push する
  - 記録(置き換えの後): `app-shell.test.tsx` 45 件(US2-5 の新しいテストを含む)がすべて成功。`tsc`・`eslint` は指摘なし。

**Checkpoint**: US2 の受け入れシナリオ 1〜5 がテストで確かめられ、すべて通る。

---

## Phase 5: User Story 3 - 古い応答を捨てる規則が、コードの中で一箇所にだけ定義されている (Priority: P3)

**Goal**: 手書きの番号が規則の一箇所以外に残っていないことを検索で確かめ、記録する(FR-007・FR-009、SC-001)

**Independent Test**: quickstart.md §3 の検索の結果が、research.md §5 の「置き換えの後に期待する結果」と一致する

- [x] T007 [US3] quickstart.md §3 の検索と確認をすべて実行し、結果をこのタスクの下に記録する: (1) 手書きの番号の検索の出力に `DiarySubpage.tsx`・`unread.tsx`・`LikesPanel.tsx` がなく、出るのが `use-action.ts` と、除いた `Notebook.tsx`・`ShareDialog.tsx`・`SearchPage.tsx` だけであること(除いた理由は research.md §5 の表を引用する)。(2) `DiarySubpage.tsx`・`unread.tsx`・`LikesPanel.tsx` が `useLatestAction` を使っていること(US3-2)。(3) `use-action.ts`・`LikesPanel.tsx`・`CommentsPanel.tsx`・`e2e`・`apps/server`・`packages/shared` に差分がないこと(FR-007・FR-012)。(4) 既存のテストの削除・期待値の変更がないこと(FR-008)。(5) `console`・Web Storage・IndexedDB への書き込みを足していないこと(FR-010)。記録を `specs/050-use-latest-action-dedupe/tasks.md` にコミットする
  - 記録(2026-12-28):
    1. 検索の出力は `Notebook.tsx`(`generationRef`・`jumpTokenRef`: 開く・先読み・表紙への移動をまとめて無効にする世代)・`SearchPage.tsx`(`lastIdRef`: `DiaryList` の `key` にする条件ごとの ID。応答と比べない)・`ShareDialog.tsx`(`generationRef`: 共有の画像の作成の世代)・`use-action.ts`(規則の定義)だけ。`DiarySubpage.tsx`・`unread.tsx`・`LikesPanel.tsx` は出ない。除いた理由は research.md §5 の表のとおり。
    2. `DiarySubpage.tsx`・`unread.tsx`・`LikesPanel.tsx` はすべて `useLatestAction` を使っている(US3-2)。
    3. `use-action.ts`・`LikesPanel.tsx`・`CommentsPanel.tsx`・`e2e`・`apps/server`・`packages/shared` の `git diff origin/main --stat` は空。
    4. 既存のテストの削除・変更の行(`git diff origin/main -- apps/web/tests` の `-` 行)は 0 件。足したのは `use-viewed-diary.test.tsx` と US2-5 のテストだけ。
    5. `console.`・`localStorage`・`sessionStorage`・`indexedDB` を足した行は 0 件。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T008 quickstart.md §4 の `npm run verify` を実行し、すべて成功することを確かめる。spec.md の SC-001〜SC-004 の達成をこのタスクの下に記録し(SC-003: US1・US2 の 13 シナリオとテストの対応は Phase 3・4 の表と T002・T003・T005)、`specs/050-use-latest-action-dedupe/tasks.md` をコミットして push する
  - 記録(2026-12-28): `npm run verify` は成功(lint・型・159 ファイル 2904 件のテスト・`npm audit` 脆弱性 0 件・secretlint)。`npm run test:e2e` は、使い捨ての Postgres(別ポート)と一時の `.env`・開発用の証明書で実行し、chromium 532 件が成功。firefox・webkit・mobile-360 は 1381 件が成功し、`my-notebook.spec.ts`(mobile-360)の 1 件が 1 回だけ失敗したが、単独で再実行して 17 件すべて成功した(この Feature と関係のないノートの画面で、間欠的な失敗とみられる)。SC-001: 手書きの番号は規則の定義と除いた 3 ファイルだけ(T007)。SC-002: 既存のテストの変更・削除なし。SC-003: US1・US2 の全シナリオが既存のテストか T002・T003・T005 に対応。SC-004: 変更は 2 ファイルと追加のテストだけで、新しい保存・通信・依存なし。

---

## Dependencies & Execution Order

- **T001** → すべての前(置き換えの前の検索と既存のテストの記録)。
- **US1**: T002 → T003 → T004(同じテストファイルで、T004 は T002・T003 の結果に依存)。
- **US2**: T005 → T006。US1 とは別のファイルなので、T001 の後なら US1 と並行して進められる(T005 に [P])。
- **US3**: T007 は T004・T006 の後。
- **Polish**: T008 は最後。

```text
T001 ─┬─ T002 → T003 → T004 ─┬─ T007 → T008
      └─ T005 → T006 ────────┘
```

## Parallel Example

```text
# T001 の後、2 人で進める場合:
担当 A: T002 → T003 → T004   (apps/web/tests/use-viewed-diary.test.tsx, apps/web/src/features/diary/DiarySubpage.tsx)
担当 B: T005 → T006          (apps/web/tests/app-shell.test.tsx, apps/web/src/features/reactions/unread.tsx)
```

## Implementation Strategy

- **MVP**: Phase 3(US1)。3 箇所のうち最も危険の大きい日記のページを先に置き換え、T004 で push する。
- 次に US2(小さい置き換え)、最後に US3 の検索の記録と品質ゲート。
- 各実装のタスクの後に、そのストーリーの既存のテストがすべて通ることを確かめてから次に進む。

## spec の受け入れ条件とタスクの対応

| spec | タスク |
|------|--------|
| US1-1〜US1-5 | 既存のテスト(Phase 3 の表)+ T002(V5・V6)、T004 |
| US1-6・US1-7・US1-8 | T002、T004 |
| Clarifications Q3・Q5(変わる点) | T003、T004 |
| US2-1〜US2-5 | 既存のテスト(Phase 4 の表)+ T005、T006 |
| US3-1・US3-2 | T001(前)、T007(後) |
| FR-001 | T004・T006・T007 |
| FR-002〜FR-005 | T002・T003・T004 |
| FR-006 | T005・T006 |
| FR-007 | T007 |
| FR-008 | T001・T004・T006・T007・T008 |
| FR-009 | T001・T007 |
| FR-010 | T007 |
| FR-011 | T002・T003・T005 |
| FR-012 | T004(`use-action.ts` を変えない)・T007 |
| SC-001〜SC-004 | T007・T008 |
