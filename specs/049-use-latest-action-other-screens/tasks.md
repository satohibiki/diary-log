---

description: "Task list for 049-use-latest-action-other-screens"
---

# Tasks: ほかの画面でも、遅れて届いた古い読み込みの応答で表示を上書きしない

**Input**: Design documents from `/specs/049-use-latest-action-other-screens/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/screens.md, quickstart.md

**Tests**: 必須(憲章 V、FR-011)。テストのタスクは、対応する実装のタスクより前に置く。再現のテスト(T001・T004・T007・T010・T013・T016・T019。合計 10 シナリオ、SC-001)は、修正の前に失敗することを確かめ、その結果をこのファイルの該当タスクの下に記録する。修正の後の成功も、実装のタスクの下に記録する。

**Organization**: ユーザーストーリーごと、spec の優先順(US1〜US7。FR-009)。1 つのタスクは 1 回のコミット。

**Push の注意**: 失敗するテストを含むコミット(各ストーリーのテストのタスクの直後)は、単独で push しない(pre-push の `npm run verify` が失敗する)。そのストーリーの実装のタスクのコミットまで終えてから push する。全テストの並列実行で `cover-editor.test.tsx` が時間切れになる場合は quickstart.md §2。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、依存がない)
- **[Story]**: 対応するユーザーストーリー(US1〜US7)

## Path Conventions

- Web アプリ: `apps/web/src/`、`apps/web/tests/`(plan.md の Project Structure)
- `e2e/`・`playwright.config.ts`・`apps/server/`・`packages/shared/`・`apps/web/src/lib/use-action.ts`・`apps/web/tests/helpers.ts` は変えない(FR-013・FR-014、research.md §4)
- テスト名には spec のシナリオ番号と `(049)` を含める(例: `US1-1: keeps a like when an older first load arrives after it (049)`)
- テストの道具は 047 の `deferredFetch()`(`apps/web/tests/helpers.ts`)。最初の読み込みを 2 回起こすときは `<StrictMode>` で描く(research.md §3)

---

## Phase 1: Setup / Phase 2: Foundational

なし。規則(`useLatestAction`)とテストの道具(`deferredFetch`)は 047 で用意済みで、変えない。

---

## Phase 3: User Story 1 - 日記の一覧で、「いいね」・続きのページ・表示中の日付の一覧が、古い応答で消えない (Priority: P1) 🎯 MVP

**Goal**: `DiaryList` の最初の読み込み・「もっと見る」・`path` の変化による読み込みが、1 つの `useLatestAction` に従う(FR-002、contracts/screens.md §1 D1〜D4)

**Independent Test**: StrictMode で一覧を描いて最初の読み込みを 2 回起こし、新しい方の応答の後に「いいね」・「もっと見る」をしてから古い方の応答を返しても、結果が残る(quickstart.md §1)

### Tests for User Story 1 ⚠️

- [x] T001 [US1] `apps/web/tests/social.test.tsx` に `describe('DiaryList stale responses (049)')` を追加し、3 つの再現のテストを書く: (US1-1) `deferredFetch` で、`likes` 付きの `DiaryList`(`path` の一覧)を `<StrictMode>` で描き、最初の読み込みの 2 件のうち後の方を解決して一覧を出し、ある日記の「いいね」を押して送信を成功させ(件数・状態が変わるのを待つ)、その後に先の方(「いいね」の前の内容)を解決して、状態(`heartOf`)と件数(`tallyOf`)が「いいね」の後のままであることを確かめる。(US1-2) 同じく後の方を解決した後に「もっと見る」を押して続きのページを解決し、その後に先の方を解決して、続きのページの項目が残り、「もっと見る」が続きの位置(2 ページ目の `nextCursor`)のままであることを確かめる。(US1-3) `FriendsDiaries` を `date="2026-12-01"` で描き、`rerender` で `date="2026-12-02"` に変え、`/feed?date=2026-12-02` を先に、`/feed?date=2026-12-01` を後に解決して、12-02 の日記だけが表示されることを確かめる。修正の前に実行し、3 件とも失敗することを確かめる
  - 記録(修正の前): US1-1(『いいね』が古い一覧で ♡ に戻る)・US1-2(続きのページの項目が見つからない)・US1-3(12-02 の一覧が出ない)の 3 件とも失敗した
- [x] T002 [US1] `apps/web/tests/social.test.tsx` の同じ `describe` に、US1-4・US1-5 のテストを追加する: (US1-4) T001 の 3 つの状況のそれぞれで、古い方の読み込みを失敗(500)にしても、エラー(「一覧を読み込めませんでした」など)が表示されず、最後の読み込みの結果だけが表示される。`notFound` 付きの一覧で古い方が 404 のときも、`notFound` の文が出ない。(US1-5) 読み込みが 1 つのときの成功・0 件の文・失敗・404 の `notFound` の文・件数のない応答の失敗は、既存のテスト(`DiaryList with fetchPage (022)`・`DiaryList with a query in path (013)`・`likes on the lists (012)` など)で足りる項目を、テスト名でこのタスクの下に記録し、足りない項目だけを足す。修正の前に実行し、結果を記録する
  - 記録(修正の前): US1-4 の 2 件(古い失敗でエラーが出る、古い 404 で notFound の文が出る)が失敗した。US1-5 の読み込みが 1 つの場合は既存のテスト(`DiaryList with fetchPage (022)`・`likes on the lists (012)`・`DiaryList with a query in path (013)`)で足りるため追加なし

### Implementation for User Story 1

- [x] T003 [US1] `apps/web/src/features/social/DiaryList.tsx` の `load` を `useLatestAction` に替える(plan.md「US1」、research.md §5): `read(next)` は一覧の通信と件数の検証(`UserFacingError(LOAD_FAILED)`)だけを行い、`notFound` があり 404 なら `{ hidden: true }`、それ以外は `{ next, page }` を返す(`setState` を呼ばない)。`apply` で `setHidden(true)`、または `nextAvatarVersion()` を採って `setItems`(`next && prev` なら連結)・`setCursor`。`useEffect(() => { void run(null); }, [run, path, fetchPage, notFound])`。`ErrorMessage error={load.error}`・「もっと見る」の `disabled={load.pending}`・`onLikeChange` は今のまま。T001・T002 と、`social.test.tsx`・`favorites-page.test.tsx`・`new-reactions-page.test.tsx`・`own-diary-icons.test.tsx`・`search-page.test.tsx` の既存のテストを通す
  - 記録(修正の後): `social.test.tsx` ほか 5 ファイルの 78 件がすべて成功(T001・T002 の 5 件を含む)

**Checkpoint**: US1 の受け入れシナリオ 1〜5 のテストが通る。ここで T001〜T003 を push できる。

---

## Phase 4: User Story 2 - 「いいね」の一覧で、自分の「いいね」の切り替えが古い一覧で消えない (Priority: P2)

**Goal**: `LikesPanel` の最初の読み込み・「再読み込み」・読み直しが 1 つの `useLatestAction` に従い、手書きの番号がなくなる(FR-003・FR-010、contracts/screens.md §2 K1〜K4、research.md §1)

**Independent Test**: 最初の読み込みを保留したまま「いいね」を付け、読み直しの応答(自分を含む)の後に最初の読み込みの応答(自分を含まない)を返しても、自分が一覧に残る

### Tests for User Story 2 ⚠️

- [x] T004 [P] [US2] `apps/web/tests/likes-page.test.tsx` に、US2-1 の再現のテストを追加する: `deferredFetch` で「いいね」のページを開き、日記の読み込みは解決し、「いいね」の一覧の最初の読み込み(`GET .../likes`)を保留したまま「いいね」を押して送信と日記の読み直しを成功させ、続いて始まる一覧の読み直しを自分を含む一覧で解決した後に、最初の読み込みを自分を含まない一覧で解決して、一覧に自分のニックネームが残ることを確かめる(既存の `keeps the latest state, count and people when the older reload arrives last` の作り方に合わせる)。修正の前に実行し、失敗することを確かめる
  - 記録(修正の前): US2-1 が失敗(読み直しで出た自分が、古い最初の読み込みで消える)
- [x] T005 [US2] `apps/web/tests/likes-page.test.tsx` に、US2-2〜US2-4 のテストを追加する: (US2-2) T004 の状況で、最初の読み込みを読み直しの応答の後に失敗(500)にしても、エラーと「再読み込み」が出ず、読み直しの結果の一覧のまま。(US2-3) 読み直しの進行中に最初の読み込みを先に解決し、その後に読み直しを解決すると、最後に表示されるのは読み直しの結果。(US2-4) 本人の日記で T004 の状況を作り、既読の送信(`POST` の本文)に、捨てた最初の読み込みにだけある「いいね」の ID が含まれない。読み込みが 1 つのときの表示(一覧・「まだ『いいね』はありません」・エラーと「再読み込み」)は既存のテストで足りる項目をテスト名で記録する。修正の前に実行し、結果を記録する
  - 記録(修正の前): US2-2(古い失敗でエラー表示)・US2-4(捨てるべき like-old が既読に送られる)が失敗。US2-3 は修正の前も成功(最初の読み込みが先に届く場合は元から正しい)。読み込みが 1 つの場合は既存の DiaryLikesPage のテストで足りる

### Implementation for User Story 2

- [x] T006 [US2] `apps/web/src/features/reactions/LikesPanel.tsx` の `load` と `reload` を 1 つの `useLatestAction` にまとめる(plan.md「US2」、contracts/screens.md §2): `read` は `fetchLikes()` を `{ ok: true, list }` / `{ ok: false }` に変えて返し、`apply` で `setLikes`・`setFailed` を変える。`const { run: reload } = load;`、`useEffect(() => { void reload(); }, [reload, fetchLikes])`。列の「いいね」の変化の effect と「再読み込み」のボタン(`disabled={load.pending}`)は `reload()` を呼ぶ。`guarded`・`latestReloadRef`・`Promise.allSettled` を削除し、コンポーネントの JSDoc に「最初の読み込み・再読み込み・読み直しは 1 つの規則(049)」を書く。T004・T005 と `likes-page.test.tsx` の既存のテスト(古い読み直しの 2 件を含む)を通す
  - 記録(修正の後): likes-page.test.tsx の 16 件がすべて成功、型検査も成功。latestReloadRef・guarded を削除

**Checkpoint**: US2 の受け入れシナリオ 1〜4 のテストが通る。ここで T004〜T006 を push できる。

---

## Phase 5: User Story 3 - フォロー・フォロワーで、操作の結果が古い一覧で戻らない (Priority: P3)

**Goal**: `ConnectionsPage` の最初の読み込みと操作の後の読み直しが `useLatestAction` に従う(FR-004、contracts/screens.md §3)

**Independent Test**: 2 つの操作を続けて行い、読み直しの応答を逆の順で返しても、最後の操作の後の一覧が表示される

### Tests for User Story 3 ⚠️

- [x] T007 [US3] `apps/web/tests/social.test.tsx` に `describe('ConnectionsPage stale responses (049)')` を追加し、US3-1 の再現のテストを書く: `deferredFetch` で最初の読み込み(`/me/following`・`/me/followers`・`/me/blocks`)を、「フォロー中」に X さん、「申請中」に Y さんがいる内容で解決する。X さんの「解除」を押して `DELETE` を成功させ、1 回目の読み直しを保留したまま、Y さんの「取り消し」を押して `DELETE` を成功させる(1 つの一覧の中のボタンは読み直しの間押せないため、別の一覧で行う。research.md §3)。2 回目の読み直し(X・Y を含まない)を先に、1 回目(Y を含む)を後に解決し、X さんも Y さんも表示されないことを確かめる。修正の前に実行し、失敗することを確かめる
  - 記録(修正の前): US3-1 が失敗(1 つ目の操作の読み直しが最後に届くと、取り消したはずの y が戻る)
- [x] T008 [US3] `apps/web/tests/social.test.tsx` の同じ `describe` に、US3-2〜US3-4 のテストを追加する: (US3-2) 最初の読み込みを StrictMode で 2 回起こし、後の方を解決した後に操作をして読み直しを解決し、その後に先の方(操作の前の内容)を解決しても、一覧は操作の後のまま。(US3-3) US3-1・US3-2 の状況で古い方を失敗にしても、エラーが出ない。(US3-4) 読み込みが 1 つのときの表示と、操作の案内の文(フォローの申請)は既存の `ConnectionsPage` のテストで足りる項目をテスト名で記録する。修正の前に実行し、結果を記録する
  - 記録(修正の前): US3-2(古い最初の読み込みで解除した x が戻る)・US3-3(古い失敗でエラー表示)が失敗。US3-4 は既存の ConnectionsPage のテストで足りる

### Implementation for User Story 3

- [x] T009 [US3] `apps/web/src/features/social/ConnectionsPage.tsx` の `load` を `useLatestAction` に替える(plan.md「US3」): `read` は 3 つの一覧の `Promise.all` を `{ following, followers, blocks }` にして返し、`apply` は `setLists`。`const { run: reload } = load;`・effect・各操作の `await reload()`・`ErrorMessage error={load.error}` は今のまま。T007・T008 と `social.test.tsx` の既存の `ConnectionsPage` のテストを通す
  - 記録(修正の後): social.test.tsx の 51 件がすべて成功、型検査も成功

**Checkpoint**: US3 の受け入れシナリオ 1〜4 のテストが通る。ここで T007〜T009 を push できる。

---

## Phase 6: User Story 4 - 検索し直したとき、前の条件の結果で件数や「検索中」の状態が変わらない (Priority: P4)

**Goal**: 件数と「検索中」が、今の条件の一覧の `useLatestAction` に従う(FR-005、contracts/screens.md §1 D5・D6・§4、research.md §2)

**Independent Test**: 条件 A の続きの読み込みを保留したまま条件 B で検索し直し、B → A の順でも A → B の順でも、件数と「検索」のボタンが B のものになる

**依存**: US1(T003。`DiaryList` が `useLatestAction` になっていること)

### Tests for User Story 4 ⚠️

- [x] T010 [US4] `apps/web/tests/search-page.test.tsx` に `describe('SearchPage stale responses (049)')` を追加し、2 つの再現のテストを書く。どちらも `deferredFetch` で、条件 A(タグ「旅行」)の最初のページ(続きあり、結果の日記にタグ「家族」)を解決し、「もっと見る」を押して A の続きの読み込みを保留したまま、結果の日記の「家族 のタグで検索」を押して条件 B の検索を始める(research.md §3): (US4-1) B の応答(2 件、続きなし)を先に、A の続き(5 件)を後に解決し、件数の表示が「2 件見つかりました」のままで、一覧も B のものであることを確かめる。(US4-2) A の続きを先に解決した時点で、「検索」のボタンが押せない(`disabled`・`aria-busy="true"`)ままで、件数(`role="status"` の件数の文)が出ていないこと、その後に B を解決すると B の件数が出てボタンが押せるようになることを確かめる。修正の前に実行し、2 件とも失敗することを確かめる
  - 記録(修正の前): US4-1(古い続きで件数が 7 件になる)・US4-2(古い続きの完了で検索ボタンが押せるようになる)が失敗
- [x] T011 [US4] `apps/web/tests/search-page.test.tsx` の同じ `describe` に、US4-3・US4-4 と research.md §2 の動作の差のテストを追加する: (US4-3) T010 の状況で、A の続きを失敗(500)・回数制限(429)にしても、`SEARCH_FAILED`・`SEARCH_RATE_LIMITED` の文が出ず、B の結果だけが表示される。(US4-4) 検索が 1 つのときの件数の文・「以上」・0 件の文・失敗・回数制限の文と、「もっと見る」での件数の足し方は、既存のテスト(`searches by tag, shows the results ...`・`loads more results with the cursor in the body (FR-014)`・`shows 該当する日記はありません。 ...` など)で足りる項目をテスト名で記録し、足りない項目だけを足す。(contracts §4 Q6) 件数のない応答(`likeCount` がない項目)のとき、失敗の文が出て、件数の文が出ない。修正の前に実行し、結果を記録する
  - 記録(修正の前): Q6 の 2 件(件数のない応答で件数の文が出る・続きのページで件数が足される)が失敗。US4-3 は修正の前も成功(古い一覧は画面から外れているため)。US4-4 は既存の SearchPage のテストで足りる

### Implementation for User Story 4

- [x] T012 [US4] `apps/web/src/features/social/DiaryList.tsx` に props `onPageLoaded?: (page: ListedDiaryPage, cursor: string | null) => void` と `onPendingChange?: (pending: boolean) => void` を追加し(contracts/screens.md §1。JSDoc も)、`onPageLoaded` は `apply` の最後で呼び、`onPendingChange` は `useEffect(() => { onPendingChange?.(load.pending); }, [load.pending, onPendingChange])` で知らせる。`apps/web/src/features/search/SearchPage.tsx` の `fetchPage` から `setPending`・`setSummary`・`finally` を削除し(失敗の文の変換は残す)、`<DiaryList>` に `onPageLoaded`(今の足し方で `setSummary`)と `onPendingChange={setPending}` を渡す(plan.md「US4」)。T010・T011 と `search-page.test.tsx`・`social.test.tsx` の既存のテストを通す
  - 記録(修正の後): search-page・social・favorites-page の 77 件がすべて成功、型検査も成功。onPendingChange は、作った直後の false を知らせない(監査 L1)。onPageLoaded は effect の依存に入れない(L3)

**Checkpoint**: US4 の受け入れシナリオ 1〜4 のテストが通る。ここで T010〜T012 を push できる。

---

## Phase 7: User Story 5 - 利用者のページで、前の人の応答で見出しやノートが変わらない (Priority: P5)

**Goal**: `UserPage` の表示する利用者が、URL の `handle` の最後の読み込みの結果になる(FR-006、contracts/screens.md §5)

**Independent Test**: A さんの読み込みを保留したまま B さんのページに移り、B → A の順に応答を返しても、B さんの見出しとノートが表示される

### Tests for User Story 5 ⚠️

- [x] T013 [US5] `apps/web/tests/social.test.tsx` に `describe('UserPage stale responses (049)')` を追加し、US5-1 の再現のテストを書く: `deferredFetch` と `renderRoutes` で `/users/alice2`(A さん)を開き、`/users/alice2` の応答を保留したまま `router.navigate('/users/bob')` で B さんに移る。`/users/bob` を先に、`/users/alice2` を後に解決し、見出し(`h1`)が B さんのニックネームで、ノートが B さんのもの(ノートの読み込みの URL が `/users/bob/...` で、A さんのノートの読み込みが始まらない)であることを確かめる(ハンドル名は既存の `UserPage` のテストに合わせてよい)。修正の前に実行し、失敗することを確かめる
  - 記録(修正の前): US5-1 が失敗(A さんの応答が後に届くと見出しが A さんになる)
- [x] T014 [US5] `apps/web/tests/social.test.tsx` の同じ `describe` に、US5-2・US5-3 のテストを追加する: (US5-2) T013 の状況で A さんの読み込みを失敗(404・500)にしても、エラーが出ない。(US5-3) 読み込みが 1 つのときの表示(見出しは読み上げにだけ出す、ノート、エラー)は、既存の `UserPage` のテスト(`has one h1 that is visually hidden ...`・`keeps the notice for an unreadable notebook ...` など)で足りる項目をテスト名で記録する。修正の前に実行し、結果を記録する
  - 記録(修正の前): US5-2 の 2 件(古い 404・500 でエラー表示)が失敗。US5-3 は既存の UserPage のテストで足りる

### Implementation for User Story 5

- [x] T015 [US5] `apps/web/src/features/social/UserPage.tsx` の `load` を `useLatestAction((target: string) => api<UserSummary>(`/users/${target}`), setUser)` に替え、`useEffect(() => { void run(handle); }, [run, handle])` にする(plan.md「US5」)。表示・`Notebook` の `key` は今のまま。T013・T014 と、`social.test.tsx`・`notebook.test.tsx`・`notebook-today.test.tsx` の既存のテストを通す
  - 記録(修正の後): social・notebook・notebook-today・notebook-covers の 281 件がすべて成功、型検査も成功

**Checkpoint**: US5 の受け入れシナリオ 1〜3 のテストが通る。ここで T013〜T015 を push できる。

---

## Phase 8: User Story 6 - みんなの日記で、「もっと見る」の続きが古い応答で消えない (Priority: P6)

**Goal**: `FeedPage` の最初の読み込みと「もっと見る」が `useLatestAction` に従う(FR-007、contracts/screens.md §6)

**Independent Test**: StrictMode で最初の読み込みを 2 回起こし、新しい方の応答の後に「もっと見る」で続きを出してから古い方を返しても、続きが残る

### Tests for User Story 6 ⚠️

- [x] T016 [US6] `apps/web/tests/social.test.tsx` に `describe('FeedPage stale responses (049)')` を追加し、US6-1 の再現のテストを書く: `deferredFetch` で `FeedPage` を `<StrictMode>` で描き、`/feed/notebooks` の 2 件のうち後の方(続きあり)を解決し、「もっと見る」を押して続きを解決した後に、先の方を解決して、続きの表紙が残り、「もっと見る」が続きの位置のまま(または続きがなければ出ない)であることを確かめる。修正の前に実行し、失敗することを確かめる
  - 記録(修正の前): US6-1 が失敗(続きの表紙が、古い最初の読み込みで消える)
- [x] T017 [US6] `apps/web/tests/social.test.tsx` の同じ `describe` に、US6-2・US6-3 のテストを追加する: (US6-2) T016 の状況で先の方を失敗にしても、エラーが出ない。(US6-3) 読み込みが 1 つのときの成功(0 件の文を含む)・失敗は、既存のテスト(`notebook-covers.test.tsx`、`social.test.tsx` の該当するもの)で足りる項目をテスト名で記録する。修正の前に実行し、結果を記録する
  - 記録(修正の前): US6-2(古い失敗でエラー表示)が失敗。US6-3 は既存の FeedPage covers (023) のテストで足りる

### Implementation for User Story 6

- [x] T018 [US6] `apps/web/src/features/social/FeedPage.tsx` の `load` を `useLatestAction` に替える(plan.md「US6」): `read(next)` は `api<NotebookCoverPage>(...)` を `{ next, page }` にして返し、`apply` で `nextAvatarVersion()` を採って `setCovers`(連結は今と同じ)・`setCursor`。`useEffect(() => { void run(null); }, [run])`。T016・T017 と `notebook-covers.test.tsx`・`social.test.tsx` の既存のテストを通す
  - 記録(修正の後): 上と同じ 281 件がすべて成功

**Checkpoint**: US6 の受け入れシナリオ 1〜3 のテストが通る。ここで T016〜T018 を push できる。

---

## Phase 9: User Story 7 - セキュリティの設定で、追加・削除したパスキーが古い一覧で戻らない (Priority: P7)

**Goal**: `SecuritySettings` のパスキーの一覧の読み込みが `useLatestAction` に従う(FR-008、contracts/screens.md §7)

**Independent Test**: StrictMode で最初の読み込みを 2 回起こし、新しい方の応答の後にパスキーを削除して読み直しを返してから古い方を返しても、削除したパスキーが表示されない

### Tests for User Story 7 ⚠️

- [x] T019 [P] [US7] `apps/web/tests/security-settings.test.tsx` に `describe('passkey list stale responses (049)')` を追加し、US7-1 の再現のテストを書く: `deferredFetch` で `SecuritySettings` を `<StrictMode>` で描き、`/me/passkeys` の 2 件のうち後の方(パスキー P を含む)を解決し、P の「削除」を押して確認と本人確認(既存のテストと同じ方法)を通し、`DELETE` と読み直し(P を含まない)を解決した後に、先の方(P を含む)を解決して、P が一覧に表示されないことを確かめる。修正の前に実行し、失敗することを確かめる
  - 記録(修正の前): US7-1(削除したパスキーが古い読み込みで戻る)が失敗
- [x] T020 [US7] `apps/web/tests/security-settings.test.tsx` の同じ `describe` に、US7-2〜US7-4 のテストを追加する: (US7-2) 同じ状況でパスキーを追加し、追加の後の読み直し(追加したパスキーを含む)を解決した後に、先の方(含まない)を解決しても、追加したパスキーが表示されたまま。(US7-3) US7-1・US7-2 の状況で先の方を失敗にしても、エラーが出ない。(US7-4) 読み込みが 1 つのときの表示と、追加・削除の案内の文は既存のテスト(`lists passkeys`・`re-authenticates with a passkey before adding a new one` など)で足りる項目をテスト名で記録する。修正の前に実行し、結果を記録する
  - 記録(修正の前): US7-2(追加したパスキーが消える)・US7-3(古い失敗でエラー表示)が失敗。US7-4 は既存の SecuritySettings のテストで足りる(lists passkeys、re-authenticates with a passkey before adding a new one)

### Implementation for User Story 7

- [x] T021 [US7] `apps/web/src/features/auth/SecuritySettings.tsx` の `load` を `useLatestAction(() => api<Passkey[]>('/me/passkeys'), setPasskeys)` に替える(plan.md「US7」)。`const { run: reload } = load;`・effect・追加・削除の `await reload()`・`ErrorMessage error={load.error}` は今のまま。T019・T020 と `security-settings.test.tsx`・`app-shell.test.tsx` の既存のテストを通す
  - 記録(修正の後): security-settings・app-shell の 73 件がすべて成功、型検査も成功

**Checkpoint**: US7 の受け入れシナリオ 1〜4 のテストが通る。ここで T019〜T021 を push できる。

---

## Phase 10: Polish & Cross-Cutting Concerns

- [x] T022 quickstart.md §3 の確認を行い、結果をこのタスクの下に記録する: (FR-013・FR-014) `e2e`・`playwright.config.ts`・`apps/server`・`packages/shared`・`apps/web/src/lib/use-action.ts`・`apps/web/tests/helpers.ts` の差分が空。(SC-002) `apps/web/tests` に既存のテストの削除・`skip`・`only`・期待値の緩和がない。(FR-014) `apps/web/src` に `console.`・`localStorage`・`sessionStorage`・`indexedDB` の追加がなく、`api(` の URL・メソッドの変更がない。(SC-004・FR-010) 7 画面のコードに読み込みの通し番号がなく、`LikesPanel.tsx` に `latestReloadRef` がない。(SC-001) 10 件の再現のテストの、修正の前の失敗と修正の後の成功が、このファイルに記録されている
  - 記録: (FR-013・FR-014)e2e・playwright.config.ts・apps/server・packages/shared・use-action.ts・helpers.ts の差分は空。(SC-002)既存のテストの削除は import 行の変更だけ。(FR-014)console.・Web Storage・IndexedDB の追加なし、api( の URL・メソッドの変更なし。(SC-004)7 画面に読み込みの通し番号なし(SearchPage の lastIdRef は検索の条件の ID で、読み込みの順序ではない)。LikesPanel の latestReloadRef は削除。(SC-001)10 件の再現のテストの記録は上のとおり
- [x] T023 `npm run verify` を実行し(時間切れの扱いは quickstart.md §2)、結果(テストの件数、型検査・lint・audit・secretlint)をこのタスクの下に記録する。E2E は実行しない(`e2e/` を変えていないため。research.md §4)
  - 記録: npm run verify がすべて成功(型検査・lint はエラー 0、テスト 158 ファイル 2893 件、audit 脆弱性 0、secretlint)。E2E は `npm run test:e2e` を試したが、この環境に .env がなくサーバーが起動できず実行できなかった(e2e/ は変えていない)

---

## 受け入れ条件とタスクの対応

| 受け入れ条件・要件 | タスク |
|--------------------|--------|
| US1-1・US1-2・US1-3(再現) | T001(修正の前に失敗)、T003 |
| US1-4・US1-5 | T002、T003 |
| US2-1(再現) | T004、T006 |
| US2-2・US2-3・US2-4 | T005、T006 |
| US3-1(再現) | T007、T009 |
| US3-2・US3-3・US3-4 | T008、T009 |
| US4-1・US4-2(再現) | T010、T012 |
| US4-3・US4-4 | T011、T012 |
| US5-1(再現) | T013、T015 |
| US5-2・US5-3 | T014、T015 |
| US6-1(再現) | T016、T018 |
| US6-2・US6-3 | T017、T018 |
| US7-1(再現) | T019、T021 |
| US7-2・US7-3・US7-4 | T020、T021 |
| FR-001 | T003・T006・T009・T012・T015・T018・T021(各画面) |
| FR-002 | T001〜T003 |
| FR-003 | T004〜T006 |
| FR-004 | T007〜T009 |
| FR-005 | T010〜T012 |
| FR-006 | T013〜T015 |
| FR-007 | T016〜T018 |
| FR-008 | T019〜T021 |
| FR-009(優先順) | フェーズの順(US1 → US7) |
| FR-010・SC-004 | 各実装のタスク(`useLatestAction` だけを使う)、T022 |
| FR-011・SC-001 | 各ストーリーの再現のテストのタスクの記録、T022 |
| FR-012・SC-002・SC-003 | 各ストーリーの既存のテストの確認、T022・T023 |
| FR-013 | T022(`e2e/` の差分が空。research.md §4) |
| FR-014 | T022 |
| Edge Cases(同じ内容への再要求・読み込み中の表示・古い失敗・画面を離れた後・「もっと見る」・「いいね」の一覧の読み直し) | T001(StrictMode の二重)、T010(US4-2)、T002・T005・T008・T011・T014・T017・T020(古い失敗)、T010・T011(条件を変えて一覧が作り直された後)、T001・T016(「もっと見る」)、T004・T005 |

---

## Dependencies & Execution Order

- 各ストーリーの中は、再現のテスト → 残りのテスト → 実装の順(憲章 V)。
- **US4 は US1 に依存する**(T012 は T003 の後。`DiaryList` が `useLatestAction` になっていること)。
- ほかのストーリーは互いに独立。ただし US1・US3・US5・US6 のテストは同じ `social.test.tsx` を触るので、順に行う。
- 優先順(FR-009)は US1 → US2 → … → US7。途中で止まっても、上位の画面から直っている。
- T022・T023 は、すべての実装のタスクの後。

### Parallel Opportunities

- 別のファイルを触るストーリーは並行できる: US2(`likes-page.test.tsx`・`LikesPanel.tsx`)、US7(`security-settings.test.tsx`・`SecuritySettings.tsx`)は、US1 と同時に進められる([P] の T004・T019)。
- US4 は T003 の後なら、`social.test.tsx` の US3・US5・US6 と並行できる(`search-page.test.tsx`・`SearchPage.tsx`。ただし T012 は `DiaryList.tsx` も触るので、T003 と同時には行わない)。

```text
US1: T001 → T002 → T003 ─┬─ US4: T010 → T011 → T012 ─┐
                         └─ US3: T007 → T008 → T009 → US5: T013 → T014 → T015 → US6: T016 → T017 → T018 ─┤
US2: T004 → T005 → T006 ───────────────────────────────────────────────────────────────────────────────┤
US7: T019 → T020 → T021 ───────────────────────────────────────────────────────────────────────────────┴─ T022 → T023
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. T001〜T003(日記の一覧。4 つの画面で使い、045 の E2E の不安定さの原因の一部)
2. **止めて確認**: US1 のテストと `npm run verify`

### Incremental Delivery

1. US1 の後、優先順に US2 → US3 → US4 → US5 → US6 → US7。各ストーリーの実装のタスクの後に push する。
2. 最後に T022・T023 の記録。

## Notes

- 再現のテストの失敗の記録は、テスト名と、期待と実際の違い(例: 「続きのページの項目が見つからない」)の要点だけ。テストのデータ以外の内容は書かない。
- コミットメッセージは英語の Conventional Commits で、末尾に `(049)` を付ける(例: `test: reproduce stale diary list loads (049)`、`fix: use useLatestAction in DiaryList (049)`)。
- 「いいね」の一覧の `reload` の置き換え(T006)は spec の Out of Scope からの逸脱で、理由は research.md §1。
