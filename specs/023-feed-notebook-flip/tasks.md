---

description: "みんなの日記を、人ごとのノートとしてページをめくって読む の実装タスク"
---

# Tasks: みんなの日記を、人ごとのノートとしてページをめくって読む

**Input**: Design documents from `/specs/023-feed-notebook-flip/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。見た目だけの調整(CSS の動き・表紙のデザイン)は TDD の対象外。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: ADR-0022(`docs/adr/0022-notebook-pages.md`)は計画の段階で作成済み。依存関係の追加・DDL の変更・マイグレーションはない。

**既存のテストの変更(憲章 V の記録)**: 本仕様で、みんなの日記(`/feed`)の画面から全員の日記を混ぜた一覧がなくなり(FR-001。001 FR-033 の置き換え)、相手のページの一覧がノートになる(FR-001b)。そのため、画面の上で「一覧」を前提にした次の既存テストを直す。**検証している性質(日記の見た目、反応の件数・操作、星、タグ、書き手のアイコン、閲覧範囲、ブロック)は削らず、表紙→ノートのページ、または変わらない画面(日付の画面の欄 `FriendsDiaries`、お気に入り、新しい反応)の上で同じ期待値で確かめる。** 理由はコミットメッセージにも書く。
- `apps/web/tests/social.test.tsx`: `describe('FeedPage')`(各スタイル・続きの読み込み・コメントへのリンク・星・空・失敗)、`describe('UserPage')`(一覧・コメントへのリンク・閲覧画面への移動・承認前の文)、`describe('likes on the lists (012)')` と `describe('author icons on the diary lists (021)')` のうち `FeedPage`・`UserPage` を描画しているもの(T005・T006)。
- `e2e/social.spec.ts`、`e2e/list-likes.spec.ts`、`e2e/diary-card-reactions.spec.ts`、`e2e/diary-author-icon.spec.ts`、`e2e/diary-styles.spec.ts`、`e2e/diary-page.spec.ts`、`e2e/diary-favorites.spec.ts`、`e2e/diary-tags-search.spec.ts`、`e2e/accessibility.spec.ts`、`e2e/toolbar.spec.ts` のうち、`/feed` または `/users/:handle` の一覧に日記が並ぶことを前提にした手順(T012)。共通メニューの「みんなの日記」が `/feed` を開くこと(`toolbar.spec.ts`)は変えない。
- サーバーの既存テスト(`feed.test.ts`・`feed-date.test.ts`・`calendar-following.test.ts` など)は変えない(`GET /feed`・`GET /users/:handle/diaries` を変えないため。research.md §4)。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US4)
- パスはリポジトリのルートからの相対パス(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)
- `apps/server/tests/integration/notebook-pages.test.ts`、`apps/web/tests/notebook.test.tsx`、`e2e/notebook.spec.ts`、`apps/server/src/social/notebook.ts`、`apps/web/src/features/notebook/Notebook.tsx` は複数のタスクで追記する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

追加の準備はない(依存・設定の変更なし。`npm run test:perf` は 022 で導入済み)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのユーザーストーリーが使う型と、ページの内容の共有

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない

- [x] T001 `packages/shared/src/api.ts` に型 `NotebookCover = { author: UserSummary; latestDate: string }`、`NotebookCoverPage = { items: NotebookCover[]; nextCursor: string | null }`、`NotebookSlice = { items: ListedDiary[]; hasOlder: boolean; hasNewer: boolean }` を追加し、`packages/shared/src/index.ts` から公開する(contracts/api.md「共有の型」。型のみで TDD の対象外。`npm run typecheck` が通ることを確かめる)
- [x] T002 `apps/web/src/features/social/DiaryList.tsx` の1件の表示(`DiaryCard`、`openLink` のときの「この日記を開く」、`CardReactions` と `onLikeChange`)を、新しいファイル `apps/web/src/features/social/DiaryListItem.tsx` の `DiaryListItem`(props: `item`、`likes`、`openLink`、`onLikeChange`)に切り出し、`DiaryList` から使う。振る舞いを変えないリファクタリングで、既存の `apps/web/tests/social.test.tsx`・`favorites-page.test.tsx`・`search-page.test.tsx`・`new-reactions-page.test.tsx`・`calendar.test.tsx` がそのまま通ることを確かめる(research.md §11。憲章 VII)

**Checkpoint**: 型とページの内容の部品がそろう

---

## Phase 3: User Story 1 - フォロー中の人のノートを選ぶ (Priority: P1) 🎯 MVP

**Goal**: みんなの日記で、最近書いた人から順に並んだ表紙を選び、その人の相手のページでノートの最新のページを開ける

**Independent Test**: 閲覧できる日記のあるフォロー先が2人いる利用者でみんなの日記を開き、2人分の表紙が最新の日付の新しい順に表示され、片方を選ぶとその人の相手のページで最新の日記のページが開く

### Tests for User Story 1 ⚠️

> **NOTE: 先に書き、失敗を確かめてから実装する**

- [x] T003 [P] [US1] 表紙の結合テストを新しいファイル `apps/server/tests/integration/notebook-covers.test.ts` に書き、失敗を確かめる(contracts/api.md「GET /api/v1/feed/notebooks」、plan.md T1・T2・T5)。
  - B(最新 1月3日)・C(最新 1月5日)で `items` が C、B の順。各項目のキーが厳密に `author`・`latestDate` だけで、`author` は `{ handle, nickname, hasAvatar }`(US1-1、FR-001a)
  - `latestDate` は、その人の日記の最大の日付(古い日記を後から作っても変わらない)
  - 同じ最新の日付の2人は `handle` の昇順。日記を作った順を入れ替えても同じ順(research.md §2)
  - 承認待ち(D)・未申請・非公開(E)・ブロック(A→F、F→A の両方)・本人・日記0件(G)・退会した人は含まれない。D・E・F・G がいる場合の応答が、いない場合の応答と同じ(US1-5、US1-7、FR-002)
  - 閲覧できる表紙が0冊なら `{ items: [], nextCursor: null }`(US1-6)
  - `limit=1` で `nextCursor` を使い、2ページ目に次の人、最後は `nextCursor: null`。同じ日付をまたぐカーソルでも重複・欠落がない
  - `limit=0`・`limit=51`・壊れた `cursor`(base64url でない、日付が不正、ID が `handleSchema` を満たさない、201 文字)は 422。未ログインは 401
- [x] T004 [P] [US1] ページの結合テスト(指定なし)を新しいファイル `apps/server/tests/integration/notebook-pages.test.ts` に書き、失敗を確かめる(contracts/api.md「GET /api/v1/users/:handle/notebook」、plan.md T3・T8)。
  - 日記が 1月1日〜1月3日の B で、指定なしの `items` が 1月1日、1月2日、1月3日の順(古い順)、`hasOlder: false`・`hasNewer: false`(US1-2、FR-005、FR-006)
  - 日記が 15 件で既定の `limit`(10)のとき、`items` が新しい側の 10 件(古い順)で `hasOlder: true`・`hasNewer: false`(FR-013)
  - 各項目が既存の `ListedDiary`(`liked`・`canLike`・`likeCount`・`commentCount`・`tags`・`favorite`・スタイル)で、`GET /users/:handle/diaries` の同じ日記の項目と一致する(FR-012)
  - 自分のノートは `canLike: false`・`liked: false`
  - 日記0件の G は `{ items: [], hasOlder: false, hasNewer: false }`
  - 承認待ち・未申請・非公開・ブロック(両方向)・存在しない ID・不正な ID は、すべて 404 で、本文がバイト単位で同じ(US1-9、FR-003)。未ログインは 401
- [x] T005 [P] [US1] 表紙の画面のテストを新しいファイル `apps/web/tests/notebook-covers.test.tsx` に書き、`apps/web/tests/social.test.tsx` の `describe('FeedPage')` を直して(理由は冒頭の記録)、失敗を確かめる(contracts/ui.md「みんなの日記」)。
  - `GET /feed/notebooks` の順に表紙のリンクが並び、各リンクの名前が「〇〇さんのノート 最新 2026年1月5日」、行き先が `/users/:handle`。プロフィール画像の有無で `AuthorIcon` の画像/既定のアイコン(US1-1、FR-001a)
  - 本文・絵・件数・タグ・いいねが表示されず、`GET /feed` を要求しない(FR-001)
  - 0冊で「まだ読めるノートがありません。…」と「フォローの管理」のリンク(US1-6、FR-003a)
  - 失敗で `ErrorMessage` が出て、0冊の文が出ない(憲章 VIII)
  - `nextCursor` があるとき「もっと見る」で続きを読み、前の表紙を残す
  - Tab で各表紙のリンクにフォーカスが移り、Enter で `/users/:handle` に移る(US1-8)
  - `<script>` を含むニックネームが文字として出る(FR-020)
- [x] T006 [US1] ノートの最初の表示のテストを新しいファイル `apps/web/tests/notebook.test.tsx` に書き、`apps/web/tests/social.test.tsx` の `describe('UserPage')` と、`FeedPage`・`UserPage` を描画している `likes on the lists (012)`・`author icons on the diary lists (021)` のテストを、同じ期待値で `Notebook` のページ、または `FriendsDiaries` の上に移して(理由は冒頭の記録)、失敗を確かめる(contracts/ui.md「相手のページ」「ノート」)。
  - `UserPage` で、見出し(画像・ニックネーム・ID)の下に、名前「〇〇さんのノート」の領域があり、最新の日記のページ(`DiaryCard`)が1件だけ表示される(US1-2、US1-3、FR-004、FR-006)
  - 要求が `GET /users/:handle/notebook?limit=10` で、`GET /users/:handle/diaries` を要求しない
  - 404 で「フォローの申請が承認されると、この人が公開している絵日記を読めます。」が出て、ノートの領域がない(US1-9、FR-001b)
  - 0件で「まだ絵日記がありません。」
  - 件数が整数でない応答は読み込みの失敗になる(020 FR-012)
  - 自分の相手のページでもノートが出て、いいねのボタンがない(件数だけ)
- [x] T007 [P] [US1] E2E を新しいファイル `e2e/notebook.spec.ts` に書き、失敗を確かめる(Chromium・WebKit)。
  - A・B・C の例(US1-1)で表紙が C、B の順に出て、最新の日付が表示され、日記の本文が表紙の画面にない
  - B の表紙を選ぶと `/users/<B>` で 1月3日のページ(US1-2)。`/users/<B>` を直接開いても同じ(US1-3)
  - A の 1月3日の日付の画面の「みんなの日記」の欄に B の日記が一覧で出る(US1-4、FR-022)
  - D(承認待ち)・E(非公開)・F(ブロック)・G(0件)の表紙がない(US1-5、US1-7)。D の相手のページで承認後に読める旨が出てノートがない(US1-9)
  - 閲覧できるノートがない利用者で、文と「フォローの管理」のリンク(US1-6)
  - キーボードだけで表紙を選んでノートを開ける(US1-8、SC-003)。メニューの「みんなの日記」と表紙の選択の2回で最新のページ(SC-001)

### Implementation for User Story 1

- [x] T008 [US1] 新しいファイル `apps/server/src/social/notebook.ts` に `notebookRoutes(api, deps)` を作り、`GET /feed/notebooks` を実装して `apps/server/src/app.ts` に登録し、T003 を通す(data-model.md「ノートの表紙」)。対象は `feedOwnerCondition(viewerId)`(再定義しない)、`latestDate` は `(select max(diary_date) from diaries where user_id = users.id)` が null でない行、並びは「`latestDate` 降順、`handle` 昇順」、カーソルは `base64url("<latestDate>|<handle>")` で復号後に `diaryDateSchema`・`handleSchema` で検証、`limit` は既存の `querySchema`(1〜50、既定 20)。`summaryOf` で `author` を作り、ほかの列を応答に入れない
- [x] T009 [US1] `apps/server/src/social/notebook.ts` に `GET /users/:handle/notebook`(指定なし)を実装して T004 を通す(data-model.md「ノートのページのまとまり」)。所有者は既存の `resolveVisibleUser` と `canViewDiaries`(閲覧できなければ `errors.notFound()`)で解決し、行の条件は `eq(users.id, owner.id)` と `viewableOwnerCondition(userId)`。新しい側から `limit + 1` 行を `diary_date` 降順で読み、`limit` 件を古い順に並べ替える。`hasOlder` は `limit + 1` 行目の有無、`hasNewer` は `false`。項目は `toListedItems` で作り、行の取得と項目の組み立てを1つの読み取り専用トランザクション(`repeatable read`)で行う。`limit` は「整数 1〜50、既定 10」
- [x] T010 [US1] `apps/web/src/features/social/FeedPage.tsx` を表紙の一覧に置き換え(`DiaryList` を使わない)、`apps/web/src/styles.css` に `.notebook-covers`・`.notebook-cover` を追加して T005 を通す(contracts/ui.md「みんなの日記」。表紙のデザインは見た目の調整)
- [x] T011 [US1] 新しいファイル `apps/web/src/features/notebook/Notebook.tsx` に、最初の読み込みと表示中の1ページ(`DiaryListItem`)だけを表示する `Notebook`(props: `handle`、`nickname`、`notFound`、`empty`)を作り、`apps/web/src/features/social/UserPage.tsx` の `DiaryList` を置き換えて T006 を通す。読み込んだ項目には読み込みごとに `nextAvatarVersion()` を付ける(021)
- [x] T012 [US1] 冒頭の記録の既存の E2E(`e2e/social.spec.ts`、`e2e/list-likes.spec.ts`、`e2e/diary-card-reactions.spec.ts`、`e2e/diary-author-icon.spec.ts`、`e2e/diary-styles.spec.ts`、`e2e/diary-page.spec.ts`、`e2e/diary-favorites.spec.ts`、`e2e/diary-tags-search.spec.ts`、`e2e/accessibility.spec.ts`、`e2e/toolbar.spec.ts`)の `/feed`・`/users/:handle` の一覧を前提にした手順を、表紙→ノートのページ(必要なら `?date=` で特定のページ。US4 の後は `?date=` を使える)に直し、期待値を緩めずに T007 とあわせて通す(理由はコミットメッセージに書く)

**Checkpoint**: 表紙からノートを開き、最新のページが読める(めくる操作はまだない)

---

## Phase 4: User Story 2 - ノートのページをめくって日記を読む (Priority: P1)

**Goal**: ボタン・矢印キー・スワイプでページをめくり、紙がめくれる動きを見ながら1日ずつ読める

**Independent Test**: 日記が3件(1月1日〜1月3日)ある人のノートを開き、1月3日から「前のページ」で 1月2日、1月1日へ移り、「次のページ」で戻れる。ボタン・矢印キー・スワイプのどれでも同じ

### Tests for User Story 2 ⚠️

- [x] T013 [US2] `apps/server/tests/integration/notebook-pages.test.ts` に `before`・`after` のテストを追記し、失敗を確かめる(contracts/api.md「読み方」、plan.md T5・T9)。
  - 日記 1月1日〜1月30日で、`before=2026-01-20&limit=5` が 1月15日〜1月19日(古い順)で `hasOlder: true`・`hasNewer: true`。`after=2026-01-20&limit=5` が 1月21日〜1月25日
  - 境界の日付に日記がなくても(日記のない日)前後が返る。`before=2026-01-01` は `items: []`・`hasOlder: false`・`hasNewer: false`
  - 日記のない日をはさんでも、隣の日記が返る(1月1日・1月5日だけなら `after=2026-01-01&limit=1` が 1月5日)
  - `before=abc`・`after=2026-02-30`・`limit=51`・`limit=0`、`before` と `after` の同時指定、`before` の重複(`?before=…&before=…`)は 422
  - 取り消しの直後(B が非公開にした、A のフォローを B が削除した、B が A をブロックした、B が退会した)の `before`/`after` は 404 で、T004 の 404 と本文が同じ(T9、001 FR-036)
- [x] T014 [P] [US2] 状態の移り変わりの単体テストを新しいファイル `apps/web/tests/notebook-state.test.ts` に書き、失敗を確かめる(data-model.md「画面の状態」「状態の移り変わり」)。
  - 開いた直後の `index` が最後、端が `hasOlder`/`hasNewer` から決まる
  - 前へ/次へで `index` が動き、`turn` が `{ from: 出ていく項目, direction, seq }` になる。`reducedMotion` のとき `turn` は `null`
  - 本当の端(`'end'`)で前へ/次へは状態が変わらない。最初・最後のページの判定(`isFirst`・`isLast`)
  - 読み込んだ範囲の端で `'more'` のときに前へ → `index === -1`(仮のページ)と読み込みの開始。仮のページからさらに前へは変わらない。逆向きには戻れる
  - 古い側の成功で先頭に足し `index` がずれる。仮のページにいた場合は隣の日記(足した最後の項目)を表示する。新しい側は対称
  - 失敗で `'failed'`、404 で `'gone'` になり、`items` と表示中のページは変わらない。再試行で `'loading'`
  - 先読み: 端から3ページ以内で `'more'` の向きの読み込みを求める。`'loading'` の間は二重に求めない
  - いいねの変化で該当する項目の `liked`・`likeCount` だけが変わる
  - 動きの途中の前へ: `turn` が新しい `seq` の `turn` に置き換わり、`index` がさらに1つ動く(FR-011)
- [x] T015 [P] [US2] 入力の判定の単体テストを新しいファイル `apps/web/tests/notebook-input.test.ts` に書き、失敗を確かめる(research.md §9)。
  - `flipForKey`: ←/→ で `'prev'`/`'next'`。Alt・Ctrl・Meta・Shift 付き、`isComposing`、`defaultPrevented` は `null`。対象が `body`・ノートの領域・ノートのめくるボタンのときだけ反応し、`input`・`textarea`・`select`・`contenteditable`・いいねのボタン・リンクでは `null`
  - `classifySwipe(dx, dy)`: `dx = 60, dy = 10` → `'prev'`、`dx = -60, dy = 10` → `'next'`、`dx = 40` → `null`、`dx = 60, dy = 40` → `null`(縦のスクロール)
- [x] T016 [US2] `apps/web/tests/notebook.test.tsx` にめくる操作のテストを追記し、失敗を確かめる(contracts/ui.md「めくる操作」「めくる動き」「読み込み」「読み上げ」)。
  - 3件のノートで「前のページ」→ 1月2日、「前のページ」→ 1月1日、「次のページ」→ 1月2日(US2-1、US2-2)
  - 1月3日で「次のページ」が `disabled` で「最後のページです」、1月1日で「前のページ」が `disabled` で「最初のページです」(US2-3、US2-4、FR-009)。1件だけのノートでは両方が使えない
  - ←/→(`body` にフォーカス)で同じ結果。いいねのボタンにフォーカスがあるときの → はめくらない(US2-5、Edge Cases)
  - `pointerType: 'touch'` の右/左のスワイプで同じ結果。縦の移動が大きいときはめくらない(US2-6、FR-008)
  - めくると `.notebook__leaf` が1つ出て、`aria-hidden="true"` と `inert` を持ち、中のボタンにフォーカスできない。`animationend` で消える(FR-010、plan.md T11)
  - `matchMedia('(prefers-reduced-motion: reduce)')` が一致するとき `.notebook__leaf` が出ず、すぐに隣のページ(US2-7)
  - 動きの途中で「前のページ」を続けて押すと、さらに1ページ前のページが出て、`.notebook__leaf` は1つだけ(US2-8、FR-011)
  - `aria-live` の文が、めくるたびに「2026年1月2日のページ」になり、端で「最初のページです」が加わる(US2-9、FR-011a)
  - 読み込んだ範囲の外へめくると、その位置に「ページを読み込んでいます」。成功で隣の日記。失敗で `ErrorMessage` と「再試行」が出て、「最初のページです」は出ず、逆向きのページへは戻れる。再試行で読める(FR-014)。404 で「この先のページは読み込めません。閲覧できなくなった可能性があります。」
  - 端から3ページ以内で、`before` の要求を `limit=20` で1回だけ送る(FR-013)
- [x] T017 [US2] `e2e/notebook.spec.ts` にめくる操作の E2E を追記し、失敗を確かめる(Chromium・WebKit)。
  - ボタン・←/→・タッチのスワイプ(`hasTouch` のコンテキストで `page.touchscreen` または Pointer Events の送出)で前後にめくれる。端でボタンが使えない(US2-1〜6)
  - `page.emulateMedia({ reducedMotion: 'reduce' })` で `.notebook__leaf` が出ない。既定ではめくる間に出る(US2-7、FR-010)
  - 動きの途中で続けてめくると2ページ進む(US2-8)
  - 幅 360px で横スクロールなし、ページが縦に長いときは縦にスクロールでき、縦のスクロールでめくれない(US2-10、SC-004、Edge Cases)
  - オフラインにして読み込んだ範囲の外へめくると失敗と「再試行」、オンラインに戻して読める(FR-014)
  - 25 件のノートで最初まで戻ってもすべてのページが順に出る(先読み、FR-013)

### Implementation for User Story 2

- [x] T018 [US2] `apps/server/src/social/notebook.ts` に `before`・`after` を実装して T013 を通す。`before=D` は `diary_date < D` を降順で `limit + 1` 行読み、`limit` 件を古い順に。`after=D` は `diary_date > D` を昇順で `limit + 1` 行。反対側の `hasNewer`/`hasOlder` は、返す最初/最後の日付より新しい/古い行を1行だけ読んで決める(`items` が空なら両方 `false`)。指定の数と重複は `c.req.queries()` で数えて 422(`field: 'query'`)。`before`・`after` は `diaryDateSchema` で検証して 422
- [x] T019 [P] [US2] 新しいファイル `apps/web/src/features/notebook/notebook-state.ts` に、data-model.md の `NotebookState` と純粋な関数(`openState`、`flip`、`loaded`、`loadFailed`、`retry`、`likeChanged`、`turnEnded`、`isFirst`、`isLast`、`wantsPrefetch`)を実装して T014 を通す
- [x] T020 [P] [US2] 新しいファイル `apps/web/src/features/notebook/input.ts` に `flipForKey(event, region)` と `classifySwipe(dx, dy)`(しきい値: 横 50 px 以上、かつ横 > 縦 × 2)を実装して T015 を通す
- [x] T021 [US2] `apps/web/src/features/notebook/Notebook.tsx` に、めくる操作(ボタン、`document` の `keydown` と `flipForKey`、ページの領域の Pointer Events と `classifySwipe`)、端の表示、仮のページ(読み込み中・失敗と再試行・404)、先読み(`before`/`after`、`limit=20`)、`aria-live` の文、めくれる紙(出ていくページを同じ `key` のまま `.notebook__leaf` にし `aria-hidden`・`inert`、`animationend` で `turnEnded`)、`matchMedia('(prefers-reduced-motion: reduce)')` の判定を実装して T016 を通す
- [x] T022 [US2] `apps/web/src/styles.css` に `.notebook`・`.notebook__stage`(`position: relative`、`perspective`、`touch-action: pan-y`)・`.notebook__page`・`.notebook__leaf`(`position: absolute; inset: 0`、`backface-visibility: hidden`、影)・`@keyframes notebook-turn-next`(左端を軸に左へ)・`@keyframes notebook-turn-prev`(右端を軸に右へ)・約 400 ms・`.notebook__controls`・`@media (prefers-reduced-motion: reduce) { .notebook__leaf { display: none; } }` を追加し、360px で横スクロールがないことを確かめて T017 を通す(見た目の調整。`.diary-page` は変えない。インラインスタイルを使わない)

**Checkpoint**: ノートをめくって読める(MVP: US1 + US2)

---

## Phase 5: User Story 3 - ページの上で反応し、閲覧画面へ進む (Priority: P2)

**Goal**: ノートのページでも、いいねを付け外しし、件数を見て、閲覧画面(コメント)へ進める

**Independent Test**: B のノートの1ページでいいねを付けて件数が増え、閲覧画面を開く操作でその日記の閲覧画面が開く

### Tests for User Story 3 ⚠️

- [x] T023 [US3] `apps/web/tests/notebook.test.tsx` に反応のテストを追記し、失敗を確かめる(contracts/ui.md「いいね」、FR-012)。
  - 1月2日のページでいいねを付けると、そのページの状態と件数が変わり、「前のページ」→「次のページ」で戻っても変わった状態(US3-1)
  - 「コメントを見る」が `/users/<B>/diaries/2026-01-02` へのリンクで、選ぶとその経路に移る(US3-2)
  - 絵日記・テキスト日記・1行日記の各スタイル、書いた人のアイコンとニックネーム、お気に入りの星、タグが、`DiaryList` の1件と同じ要素で出る(US3-4)
  - `<script>` を含む本文・タグが文字として出る(FR-020、plan.md T8)
- [x] T024 [US3] `e2e/notebook.spec.ts` に反応の E2E を追記し、失敗を確かめる: ノートのページでいいねを付け、めくって戻っても付いたまま。「コメントを見る」で閲覧画面が開き、コメントを書ける(US3-1、US3-2、US3-4)

### Implementation for User Story 3

- [x] T025 [US3] `apps/web/src/features/notebook/Notebook.tsx` で `DiaryListItem` の `onLikeChange` を `likeChanged` につなぎ(`likes` は `true`)、T023・T024 を通す

**Checkpoint**: ノートの上で、今の一覧と同じ反応の操作ができる

---

## Phase 6: User Story 4 - 開いていたページに戻れる (Priority: P3)

**Goal**: 再読み込みや「戻る」をしても、開いていたノートの同じページに戻れる。不正な URL・閲覧できない日記では内容を出さない

**Independent Test**: B のノートで 1月1日のページを開いた状態で再読み込みし、1月1日のページが表示される

### Tests for User Story 4 ⚠️

- [x] T026 [P] [US4] `apps/server/tests/integration/notebook-pages.test.ts` に `date` のテストを追記し、`apps/server/tests/integration/log-safety.test.ts` に追記して、失敗を確かめる(contracts/api.md、plan.md T3・T7)。
  - 日記 1月1日〜1月30日で `date=2026-01-15&limit=3` が 1月12日〜1月18日(古い順)、`hasOlder: true`・`hasNewer: true`。`date=2026-01-01` は `hasOlder: false`
  - 日記のない日付、`2026-02-30`、`abc`、`2026-1-1`、`../x`、201 文字の値は 404 で、承認待ち・非公開・ブロック・存在しない ID の 404 と本文・`content-type` がバイト単位で同じ(US4-3、FR-017)。`date` と `before` の同時指定は 422
  - B が非公開にした直後の `date=` は同じ 404(US4-2)
  - `date`・`before`・`after` を付けた成功・404・422 の要求で、ログの行に日付の値が出ない(FR-018)
- [x] T027 [P] [US4] `apps/web/tests/notebook.test.tsx` に URL のテストを追記し、失敗を確かめる(contracts/ui.md「URL」「相手のページ」)。
  - `/users/<B>?date=2026-01-01` で開くと `date=2026-01-01&limit=10` を要求し、1月1日のページ(FR-006、FR-016)
  - めくると URL の `date` が表示中の日付に変わり、履歴の項目数(`MemoryRouter` の `index`)が増えない。仮のページへめくったときは変わらない
  - `?date=2026-02-30`・`?date=abc` では要求を送らず「このページは開けません。日記がないか、閲覧できません。」と「最新のページを開く」(`/users/<B>`)。`date` 付きの 404 でも同じ表示で、承認前の文は出ない(US4-3、FR-017)
  - 閲覧画面へ移ってから「戻る」で、`?date=` のページに戻る(US3-3)
  - Web Storage・`history.state` に日記の内容・日付が入らない(FR-015)
- [x] T028 [US4] `e2e/notebook.spec.ts` に URL の E2E を追記し、失敗を確かめる: 1月1日のページで再読み込みしても 1月1日(US4-1)。「コメントを見る」→ 閲覧画面 →「戻る」で 1月2日のページ(US3-3)。B が非公開にした後に URL を開くと内容が出ず、閲覧できない旨(US4-2)。日付・ID を不正な値にした URL で内容が出ず、同じ表示(US4-3)

### Implementation for User Story 4

- [x] T029 [US4] `apps/server/src/social/notebook.ts` に `date` を実装して T026 を通す。`date` は `diaryDateSchema.safeParse` が失敗したら `errors.notFound()`(422 にしない)。所有者の判定の後、その日付の行(`diary_date = D`)、`D` より古い `limit + 1` 行、新しい `limit + 1` 行を同じトランザクションで読み、その日付の行がなければ `errors.notFound()`
- [x] T030 [US4] `apps/web/src/features/notebook/Notebook.tsx` と `apps/web/src/features/social/UserPage.tsx` で、`useSearchParams` の `date` を `diaryDateSchema` で検証して開くページを決め、めくるたびに `setSearchParams({ date }, { replace: true })` し、不正な値・`date` 付きの 404 で「このページは開けません。日記がないか、閲覧できません。」と「最新のページを開く」を表示して、T027・T028 を通す。`handle` または `date` が変わったら状態を開き直す

**Checkpoint**: すべてのユーザーストーリーが動く

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T031 [P] `apps/server/tests/integration/security-headers.test.ts` に、`GET /api/v1/feed/notebooks` と `GET /api/v1/users/:handle/notebook` の応答が `Cache-Control: no-store` で、既存の CSP・`Referrer-Policy: no-referrer` を持つことのテストを追加する(plan.md T6・T10。既存の仕組みの確認)
- [ ] T032 [P] 新しいファイル `apps/server/tests/perf/notebook.perf.test.ts` に、日記 3650 件の人の `GET /users/:handle/notebook`(指定なし・`date`(中ほど)・`before`・`after`)と、フォロー先 10 人の `GET /feed/notebooks` の応答時間を計測し、それぞれ 500 ms 以内を確かめるテストを書く(`npm run test:perf`。research.md §13)。結果を ADR-0022 の末尾に「実装結果」として追記する
- [ ] T033 `e2e/performance.spec.ts` に SC-002 の E2E を追記する: 3650 件の人の表紙を選んでから最初のページの表示まで 2 秒以内、動きを減らす設定で「前のページ」から隣のページの表示まで 1 秒以内(30 回めくって最大値)
- [x] T034 `e2e/accessibility.spec.ts` に表紙の画面と、ノート(最初・途中・最後のページ、仮のページ)の axe(重大な違反なし)と 360px の横スクロールなしを追加し、`e2e/notebook.spec.ts` に、ノートを読み進めた後の Local Storage・Session Storage・IndexedDB(書きかけ以外)・Cache Storage に日記の本文・日付がないこと(FR-015)と、外部オリジンへの要求がないこと(FR-021)を追加する
- [ ] T035 quickstart.md の手順(§2〜§5)を実施し、`npm run verify` と `npm run test:e2e` が通ることを確かめる。日付の画面の欄とカレンダーの印の既存テスト(`feed-date.test.ts`、`calendar-following.test.ts`、`apps/web/tests/calendar.test.tsx`、`e2e/calendar-friends.spec.ts`)が変更なしで通ること(FR-022)を確かめる

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: なし
- **Foundational (Phase 2)**: T001 → T002(T002 は T001 に依存しないが、型の公開を先にそろえる)。すべてのストーリーの前に終える
- **US1 (Phase 3)**: Phase 2 の後
- **US2 (Phase 4)**: US1 の `Notebook`(T011)とページの API(T009)の後
- **US3 (Phase 5)**: US2 の後(めくって戻る確認のため)
- **US4 (Phase 6)**: US2 の後(URL の書き換えはめくる操作に依存)。US3 と並行できるが、同じファイル(`notebook.test.tsx`、`Notebook.tsx`、`e2e/notebook.spec.ts`)は並行させない
- **Polish (Phase 7)**: すべてのストーリーの後

### Within Each User Story

- テスト(失敗を確認)→ サーバー → 純粋なモジュール → 部品 → スタイル
- 失敗するテストのコミットは、通す実装のコミットができるまで push しない

### Parallel Opportunities

- T003・T004・T005・T007(別のファイル)。T006 は T005 と同じ `social.test.tsx` を直すため、T005 の後
- T014・T015(別のファイル)、T019・T020(別のファイル)
- T026・T027(別のファイル)
- T031・T032

---

## Parallel Example: User Story 1

```bash
# テストを並行して書く
Task: "T003 表紙の結合テスト apps/server/tests/integration/notebook-covers.test.ts"
Task: "T004 ページの結合テスト apps/server/tests/integration/notebook-pages.test.ts"
Task: "T005 表紙の画面のテスト apps/web/tests/notebook-covers.test.tsx"
Task: "T007 E2E e2e/notebook.spec.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 + 2)

1. Phase 2 を終える
2. Phase 3(US1)で表紙からノートの最新のページを開ける状態にする
3. Phase 4(US2)でめくれるようにする。要望の中心(ペラペラめくる)はここで満たされる

### Incremental Delivery

1. US1(表紙とノートの入り口)→ US2(めくる)→ US3(反応)→ US4(URL)→ Polish
2. 閲覧範囲(T1・T3)は、API を画面から使う前(T008・T009)にテストで固定する

## 受け入れ条件の対応表

spec.md のすべての受け入れ条件・要件・成功基準を、少なくとも1つのタスクで扱う。

| 対象 | タスク |
|---|---|
| US1-1 | T003、T005、T007、T008、T010 |
| US1-2、US1-3 | T004、T006、T007、T009、T011 |
| US1-4 | T007、T035 |
| US1-5、US1-7 | T003、T007、T008 |
| US1-6 | T003、T005、T007、T010 |
| US1-8 | T005、T007、T010 |
| US1-9 | T004、T006、T007、T011 |
| US2-1〜US2-6 | T014、T015、T016、T017、T019、T020、T021 |
| US2-7 | T014、T016、T017、T021、T022 |
| US2-8 | T014、T016、T017、T021 |
| US2-9 | T016、T021 |
| US2-10 | T017、T022、T034 |
| US3-1、US3-2、US3-4 | T023、T024、T025 |
| US3-3 | T027、T028、T030 |
| US4-1 | T027、T028、T030 |
| US4-2 | T026、T028、T029 |
| US4-3 | T026、T027、T028、T029、T030 |
| Edge Cases(1件だけのノート・読み込み中のめくり・隣の読み込みの失敗・新しい日記の自動追加なし・取り消し後・マークアップ・画像の失敗・縦に長いページ・入力欄やいいねのボタンでの矢印キー) | T013、T014、T015、T016、T017、T021、T023(画像の失敗は既存の `DiaryCard`・`AuthorIcon` の扱いのまま。新しい日記の自動追加はしない = 読み込み済みの範囲を再取得しない設計で満たす) |
| FR-001、FR-001a | T003、T005、T008、T010 |
| FR-001b | T004、T006、T011 |
| FR-002、FR-003 | T003、T004、T013、T026 |
| FR-003a | T005、T010 |
| FR-004、FR-005、FR-006 | T004、T006、T009、T011、T016、T027 |
| FR-007、FR-008、FR-009 | T015、T016、T017、T020、T021 |
| FR-010、FR-011 | T014、T016、T017、T021、T022 |
| FR-011a | T016、T021 |
| FR-012 | T002、T004、T023、T025 |
| FR-013 | T004、T013、T016、T017、T018、T021、T032 |
| FR-014 | T014、T016、T017、T021 |
| FR-015 | T027、T031、T034 |
| FR-016 | T027、T028、T030 |
| FR-017 | T026、T027、T028、T029、T030 |
| FR-018 | T026 |
| FR-019 | T035(保存形式・範囲・反応の既存テストが変更なしで通る) |
| FR-020 | T005、T023 |
| FR-021 | T022、T031、T034 |
| FR-022 | T007、T035 |
| SC-001 | T007 |
| SC-002 | T032、T033 |
| SC-003 | T005、T007、T016、T017 |
| SC-004 | T017、T022、T034 |
| SC-005 | T003、T004、T013、T026 |
| SC-006 | リリース後の利用者への聞き取り(自動テストの対象外。quickstart.md §3 の画面での確認で、めくる動きの見た目を確かめる) |
