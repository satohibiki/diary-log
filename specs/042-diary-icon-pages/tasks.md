---

description: "「みんなの日記」アイコンを加えて7つにそろえ、「いいね」「コメント」「みんなの日記」を別ページにする の実装タスク"
---

# Tasks: 「みんなの日記」アイコンを加えて7つにそろえ、「いいね」「コメント」「みんなの日記」を別ページにする

**Input**: Design documents from `/specs/042-diary-icon-pages/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。push してよい区切りは下の「push の区切り」だけとする。見た目だけの調整(CSS)は TDD の対象外だが、先に書いた E2E で配置・大きさを確かめる。

**Organization**: 「(確認のタスク)」はコミットを作らず、テストを実行して区切りを確かめるだけのタスク(失敗したら直すコミットを足す)。共通の部品(Phase 2)の後は、依存の順にユーザーストーリーを並べる。ページ(US2・US3・US4)を先に作り、アイコンの列から移れるようにしてから(US1・US6)、閲覧画面の欄を取り除く(US5)。US5・US7 は P2。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型・import の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存の追加・DDL・保存形式・マイグレーションはない(research.md §14)。サーバーの変更は `GET /users/:handle/diaries/:date` の応答だけ(ADR-0027、contracts/api.md)。

## 既存テストの変更の記録(憲章 V)

research.md §15 の各行を、下のタスクで変更する。**削除・無効化・期待値の緩和はしない**。閲覧画面で行っていた確認は、同じ内容を新しいページで行う形に移す。各テストのコメントとコミットメッセージに「042 FR-xxx による仕様変更」と理由を書く。

| research.md の # | ファイル | タスク |
|---|---|---|
| E1 | `apps/web/tests/reactions-panel.test.tsx` | T005(既読の確認を移す)、T009(ボタンの見える内容)、T015・T020(「いいね」・コメントの確認を移す)、T041(移し先の照合表)、T044(ファイルの削除) |
| E2 | `apps/web/tests/diary-view.test.tsx` | T030、T035、T040、T046 |
| E3 | `apps/web/tests/card-reactions.test.tsx` | T009、T021 |
| E4 | `apps/web/tests/social.test.tsx`・`favorites-page.test.tsx`・`new-reactions-page.test.tsx`・`notebook*.test.tsx` | T009、T021 |
| E5 | `e2e/diary-reactions.spec.ts` | T016(「いいね」)、T022(コメント)、T042(US6 の未読) |
| E6 | `e2e/diary-card-reactions.spec.ts`・`e2e/list-likes.spec.ts` | T010(ボタンの見える内容)、T016(いいねした人)、T022(コメントのリンクの移動先) |
| E7 | `e2e/calendar-friends.spec.ts`・`e2e/diary-author-icon.spec.ts`・`e2e/notebook.spec.ts`・`e2e/notebook-look.spec.ts`・`e2e/performance.spec.ts` | T043 |
| E8 | `e2e/diary-favorites.spec.ts` | T043 |
| E9 | `e2e/accessibility.spec.ts` | T052 |
| E10 | `e2e/my-notebook*.spec.ts`・`e2e/notebook.spec.ts`・`e2e/toolbar.spec.ts` | T022(コメントのページ)、T031(アイコンの数 6 → 7) |
| E11 | `apps/server/tests/integration/*`(日記1件の GET を `toEqual` で比べる箇所があれば) | T001 |
| E12 | `apps/web/tests/privacy.test.tsx` | T053 |

上の一覧にない既存テストが失敗した場合は、実装を止めて research.md §15 に E13 以降として追記してから進める。011 の権限・規則のサーバーのテスト、013 の範囲のテスト、032・039 の4つの操作の振る舞いのテストは**変えずに**通す。

## push の区切り(品質ゲート)

pre-push フック(`.githooks/pre-push`)は `npm run verify`(vitest を含む)を実行する。E2E は pre-push では動かないため、各区切りの push の前に、その区切りで触れた E2E をローカルで実行して成功を確かめる。

| # | push する時点 | 含むタスク | 確認 |
|---|---|---|---|
| 1 | T018 のあと | T001〜T018 | `npm run verify`、`npx playwright test e2e/diary-icon-pages.spec.ts e2e/diary-card-reactions.spec.ts e2e/list-likes.spec.ts e2e/diary-reactions.spec.ts e2e/my-notebook.spec.ts e2e/notebook.spec.ts` |
| 2 | T023 のあと | T019〜T023 | `npm run verify`、`npx playwright test e2e/diary-icon-pages.spec.ts e2e/diary-reactions.spec.ts e2e/diary-card-reactions.spec.ts e2e/list-likes.spec.ts e2e/my-notebook.spec.ts e2e/my-notebook-actions.spec.ts e2e/my-notebook-today.spec.ts e2e/notebook.spec.ts e2e/toolbar.spec.ts` |
| 3 | T027 のあと | T024〜T027 | `npm run verify`、`npx playwright test e2e/diary-icon-pages.spec.ts e2e/calendar-friends.spec.ts` |
| 4 | T038 のあと | T028〜T038 | `npm run verify`、`npx playwright test e2e/diary-icon-pages.spec.ts e2e/diary-actions.spec.ts e2e/diary-favorites.spec.ts e2e/diary-share.spec.ts e2e/my-notebook-actions.spec.ts e2e/my-notebook.spec.ts e2e/notebook.spec.ts e2e/diary-reactions.spec.ts` |
| 5 | T048 のあと | T039〜T048 | `npm run verify`、`npm run test:e2e`(すべて) |
| 6 | T054 のあと | T049〜T054 | `npm run verify`、`npm run test:e2e`、quickstart.md の全手順 |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(spec.md の US1〜US8)
- パスはリポジトリのルートからの相対パス
- `e2e/diary-icon-pages.spec.ts`・`apps/web/tests/diary-view.test.tsx`・`apps/web/src/features/diary/DiaryView.tsx`・`apps/web/src/routes.tsx`・`apps/web/src/styles.css` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定・DDL の追加なし。research.md §14)。ADR-0027 は plan で作成済み。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 列に件数を出すためのサーバーの応答、URL の組み立て、既読の処理、列の部品、ページの枠を先に作る。この Phase の終わりでも、閲覧画面の見た目・振る舞いは「いいね」ボタンの見える内容を除いて変えない。

**⚠️ CRITICAL**: この Phase が終わるまで、ユーザーストーリーの作業を始めない

### サーバー: 日記1件の取得に件数を加える(ADR-0027)

- [x] T001 [P] 統合テストを書く `apps/server/tests/integration/diary-view-counts.test.ts`: contracts/api.md「テストで確かめること」1〜4(本人の `likeCount`・`commentCount`・`liked: false`・`canLike: false`、フォロワーの `liked`・`canLike` とカードの件数の一致、ブロックの関係にある書き手を除く、閲覧不可・日記なし・形式の不正は同じ 404 で件数を含まない)。既存の統合テストに日記1件の `GET` の応答全体を `toEqual` で比べる箇所があれば、4つのフィールドを加えた期待に置き換える(E11)。失敗を確かめてコミット
- [x] T002 `apps/server/src/diaries/routes.ts` の `GET /users/:handle/diaries/:date` を、`resolveViewableDiary` の後に、1つの読み取り専用トランザクション(`repeatable read`)で `toListedItems`(`apps/server/src/social/feed.ts`)を日記1件に使って `ListedDiary` を返すようにする。`packages/shared/src/api.ts` の `ListedDiary` のコメントに、この応答でもあることを書く。T001 を通す

### URL の組み立て

- [x] T003 [P] 単体テストを書く `apps/web/tests/diary-path.test.ts`: `diaryPath(handle, date)` と `'likes'`・`'comments'`・`'friends'` の4つの形、`handle`・`date` の `encodeURIComponent`(data-model.md §3)。失敗を確かめてコミット
- [x] T004 `apps/web/src/features/diary/diary-path.ts` に `diaryPath` と `DiaryPageKind` 型を実装する。T003 を通す

### 既読の処理を切り出す(research.md §6)

- [x] T005 [P] 単体テストを書く `apps/web/tests/use-mark-reactions-read.test.tsx`: `enabled` が偽なら送らない、まだ送っていない ID だけを送る、1000 件ずつに分ける、失敗した ID は次の `report` で送り直す、成功の後に `useUnread().refresh` を呼ぶ、失敗を `error` で返す(contracts/ui.md「既読」)。`apps/web/tests/reactions-panel.test.tsx` の「marks the shown reactions as read」の分割・送り直しの確認と同じ観点をここに持つ(E1 の移し先)。失敗を確かめてコミット
- [x] T006 `apps/web/src/features/reactions/use-mark-reactions-read.ts` を実装し、`apps/web/src/features/reactions/ReactionsPanel.tsx` の既読の処理をこのフックに置き換える(振る舞いは変えない。`reactions-panel.test.tsx` を変えずに通す)。T005 を通す

### 列の部品(research.md §3〜§5)

- [x] T007 [P] 単体テストを書く `apps/web/tests/own-diary-icons.test.tsx`: `FriendsDiariesLink` の名前「みんなの日記を見る」(`target` があれば「(〇〇さんの…の日記)」を含む)・`href`(`/users/<本人>/diaries/<日付>/friends`)・件数を出さない・`current` で `aria-current="page"`。`OwnDiaryIcons` の子の順が みんなの日記 → お気に入り → 編集 → 削除 → 共有、削除の確認で OK のときだけ `onDeleted`、公開中の注記。失敗を確かめてコミット
- [x] T008 `apps/web/src/features/social/FriendsDiariesLink.tsx`(`BookIcon`、`.icon-link`、`.icon-link__name`)と `apps/web/src/features/diary/OwnDiaryIcons.tsx`(`FriendsDiariesLink` + 既存の `OwnDiaryActions`)を実装する。T007 を通す
- [x] T009 [P] 単体テストを書く `apps/web/tests/like-link.test.tsx`(名前「いいねを見る N件」/「…(target)」、`href` が `/likes`、`showSymbol` で `♡ N`・なしで `N`、`current` で `aria-current`)。`apps/web/tests/card-reactions.test.tsx` に追加・変更(E3): 本人の日記(`canLike` なし)は `LikeLink`(`♡ N`)、他人で `canLike` は `LikeButton`(見える内容は記号だけ、名前は「いいね N件(…)」のまま)+ 件数だけの `LikeLink`、`withTarget={false}` で名前に対象を含めない、`current` の印、`actions` はコメントのリンクの後ろ。`LikeCount` の文字(`♡`・「いいね N件」の読み上げ)を確かめている箇所を `social.test.tsx`・`favorites-page.test.tsx`・`new-reactions-page.test.tsx`・`notebook*.test.tsx` で `LikeLink` の名前に置き換える(E4)。`reactions-panel.test.tsx` の「like button shows only the symbol and the count」の見える内容の期待を記号だけに置き換える(E1。件数は列の `LikeLink` が出すため。042 FR-024b)。失敗を確かめてコミット
- [x] T010 [P] E2E の期待を置き換える `e2e/diary-card-reactions.spec.ts`・`e2e/list-likes.spec.ts`(E6): `LikeButton` の見える内容 `♡ N`/`♥ N` を記号だけにし、件数は隣の「いいねを見る N件」のリンクの文字で確かめる。本人の日記の押せない件数を、`いいねを見る N件` のリンクとして確かめる。コミット(ローカルでの失敗の確認は T011 の前)
- [x] T011 `apps/web/src/features/reactions/LikeLink.tsx` を作り、`LikeButton.tsx`(見える内容を記号だけに)・`CardReactions.tsx`(`LikeLink`、`withTarget`、`current`)を変更し、`LikeCount.tsx` を削除する。`apps/web/src/styles.css` に `.like-link`(`.icon-link` の幅を `min-width: 44px` にして件数の桁に合わせる、列の `flex-wrap: wrap`)を足す。T009・T010 を通す

### ページの枠(research.md §9、§11)

- [x] T012 [P] 単体テストを書く `apps/web/tests/diary-subpage.test.tsx`: `useViewedDiary` が `GET /users/:handle/diaries/:date` を読み、`:handle`・`:date` が変わると前の日記を残さない。読み込み中「読み込んでいます」。404・その他の失敗では `ErrorMessage` だけを出し、見出し・列・中身を出さない。見出しの文言(research.md §9 の表。本人/他人、`<h1>`)、マークアップを含むニックネームがテキストとして出る(T6)、戻るリンク「日記に戻る」の `href`、列に `current` の印、本人の日記だけ `OwnDiaryIcons`(他人で お気に入り・編集・削除・共有・みんなの日記が 0)、削除の後 `/calendar` へ `replace`(T9)。失敗を確かめてコミット
- [x] T013 `apps/web/src/features/diary/DiarySubpage.tsx` に `useViewedDiary`(日記の状態、`reloadDiary`、`likeChanged`)と枠 `DiarySubpage` を実装する(contracts/ui.md「共通の枠」)。T012 を通す

**Checkpoint**: 列の部品とページの枠ができた。閲覧画面はまだ今の欄を出している

---

## Phase 3: User Story 2 - 「いいね」のページを開く (Priority: P1)

**Goal**: 「いいね」のアイコンから、その日記の「いいね」のページを開き、いいねした人を見る。表示した「いいね」だけが既読になる

**Independent Test**: B が A の日記に「いいね」を付けた状態で、A が自分のノートの ♡ 1 を押し、B の名前が出る「いいね」のページに移る

### Tests for User Story 2 ⚠️

- [x] T014 [P] [US2] E2E を書く `e2e/diary-icon-pages.spec.ts`(新規)の US2: US2-1(ノートの ♡ 1 → `/likes`、見出しと B のニックネーム)、US2-2(「まだ「いいね」はありません」)、US2-3(A がページを開くと「新しい反応」の件数が減る)、US2-4(列で「いいね」が今のページ。`aria-current`、下線)。失敗を確かめてコミット
- [x] T015 [P] [US2] 単体テストを書く `apps/web/tests/likes-page.test.tsx`: いいねした人の一覧、空の文言、読み込みの失敗で「反応を読み込めませんでした」と「再読み込み」(FR-015)、本人の日記では読み込んだ「いいね」の ID だけを既読に送る、他人の日記では既読を送らない、♡ の成功で列の件数が変わり一覧を読み直す、追い越された読み直しの結果は捨てる(`reactions-panel.test.tsx` の「ignores a likes reload that was overtaken」「likes」の確認の移し先。E1)。失敗を確かめてコミット
- [x] T016 [US2] 既存 E2E の期待を置き換える(E5・E6): `e2e/diary-reactions.spec.ts` の US1(「いいね」)と、`e2e/diary-card-reactions.spec.ts`・`e2e/list-likes.spec.ts` の「いいねした人」の確認を、閲覧画面ではなく「いいね」のページ(`/likes` を開く、または件数のリンクを押す)で行う。付ける・外す・オフラインでの失敗・キーボードだけの操作の確認は残す。コミット

### Implementation for User Story 2

- [x] T017 [US2] `apps/web/src/features/reactions/LikesPanel.tsx`(`ReactionsPanel` の「いいね」の部分を移す。`useMarkReactionsRead` を使う)と `apps/web/src/features/diary/DiaryLikesPage.tsx`(`DiarySubpage kind="likes"`)を実装し、`apps/web/src/routes.tsx` に `/users/:handle/diaries/:date/likes` を加える。T014・T015 を通す
- [x] T018 [US2] (確認のタスク)T016 の E2E を通す(閲覧画面の欄はまだあるが、確認は「いいね」のページで行う)。通らない箇所があれば `LikesPanel.tsx` を直す。push の区切り 1

**Checkpoint**: 「いいね」のページが単独で使える

---

## Phase 4: User Story 3 - コメントのページを開いて読み書きする (Priority: P1)

**Goal**: コメントのアイコンから、その日記のコメントのページでコメントを読み書きする。表示したコメントだけが既読になる

**Independent Test**: B が A の日記にコメントした状態で、A がコメントのアイコンを押し、コメントのページで B のコメントを読み、返事を投稿できる

### Tests for User Story 3 ⚠️

- [x] T019 [P] [US3] E2E を書く `e2e/diary-icon-pages.spec.ts` の US3: US3-1(アイコン → `/comments`、B のコメントと「コメントを書く」)、US3-2(投稿すると一覧に加わり、列の件数が増える)、US3-3(開くと表示したコメントの未読が消える)、US3-4(「まだコメントはありません」)。失敗を確かめてコミット
- [x] T020 [P] [US3] 単体テストを書く `apps/web/tests/comments-page.test.tsx`: `CommentSection` の一覧・書く欄・注記、投稿・削除の成功の後にコメントと日記を読み直して列の件数が変わる、日記の読み直しの失敗を `ErrorMessage` で示す(research.md §7)、読み込みの失敗で「反応を読み込めませんでした」と「再読み込み」、本人の日記では `onShown` の ID だけを既読に送る、他人の日記では送らない(`reactions-panel.test.tsx` のコメントの確認の移し先。E1)。失敗を確かめてコミット
- [x] T021 [P] [US3] 単体テストの期待を置き換える(E3・E4): `card-reactions.test.tsx`・`social.test.tsx`・`favorites-page.test.tsx`・`new-reactions-page.test.tsx`・`notebook*.test.tsx` のコメントのリンクの `href` を `/users/<書き手>/diaries/<日付>/comments` に。`card-reactions.test.tsx` に `withTarget={false}` の名前「コメントを見る N件」と `current="comments"` の印を加える。失敗を確かめてコミット
- [x] T022 [US3] 既存 E2E の期待を置き換える(E5・E6・E10): `e2e/diary-reactions.spec.ts` の US2・US4・US5・US7(コメント)、`e2e/diary-card-reactions.spec.ts`・`e2e/list-likes.spec.ts`・`e2e/my-notebook.spec.ts`・`e2e/my-notebook-actions.spec.ts`・`e2e/my-notebook-today.spec.ts`・`e2e/notebook.spec.ts`・`e2e/toolbar.spec.ts` で、コメントのリンクを押した後・コメントを書く確認を、コメントのページで行う。マークアップの無害化(US2-5)、キーボードだけの投稿(US2-7)、離れるときの確認(M2)、削除の確認、ブロック・フォロー解除後の扱いの確認は残す。コミット

### Implementation for User Story 3

- [x] T023 [US3] `apps/web/src/features/reactions/CommentsPanel.tsx`(`ReactionsPanel` のコメントの部分を移す。`useMarkReactionsRead` を使う)と `apps/web/src/features/diary/DiaryCommentsPage.tsx`(`DiarySubpage kind="comments"`)を実装し、`apps/web/src/routes.tsx` に `/comments` を加え、`apps/web/src/features/reactions/CommentLink.tsx` の移動先を `diaryPath(…, 'comments')` に、`target` を省略可能に、`current` を受け取るように変える。T019〜T022 を通す。push の区切り 2

**Checkpoint**: コメントのページが単独で使え、すべての一覧のコメントのリンクがコメントのページへ移る

---

## Phase 5: User Story 4 - その日の「みんなの日記」のページを開く (Priority: P1)

**Goal**: その日付にフォロー中の人が書いた日記を、別のページで見る

**Independent Test**: A がフォロー中の公開の B が A と同じ日付に日記を書いた状態で、A が `/users/A/diaries/<日付>/friends` を開き、B の日記が出る

### Tests for User Story 4 ⚠️

- [x] T024 [P] [US4] E2E を書く `e2e/diary-icon-pages.spec.ts` の US4: US4-1(ノートの「みんなの日記を見る」→ その日付のページ、B の日記が 013 と同じ見た目と操作)、US4-2(ないとき「この日のみんなの日記はありません。」)、US4-3(承認待ち・非公開・ブロックの関係の相手の日記が出ない)。失敗を確かめてコミット
- [x] T025 [P] [US4] 単体テストを書く `apps/web/tests/friends-page.test.tsx`: `:handle` が本人でない・日付が不正なら `/feed` を呼ばず「見つかりません」だけ(T2)、本人の日記ありで `<h1>{日付}のみんなの日記</h1>`・7つの列(`current="friends"`)・`/feed?date=` の一覧・戻るリンク「日記に戻る」、本人の日記が 404 で「この日の日記を書く」(今日以前のみ)・`FriendsDiariesLink` だけの列・戻るリンク「この日の画面に戻る」、その他の失敗で `ErrorMessage` だけ。失敗を確かめてコミット

### Implementation for User Story 4

- [x] T026 [US4] `apps/web/src/features/diary/DayFriendsPage.tsx` を実装し(contracts/ui.md「みんなの日記のページ」。中身は既存の `FriendsDiaries`)、`apps/web/src/routes.tsx` に `/friends` を加える。T024・T025 を通す
- [x] T027 [US4] (確認のタスク)`npx playwright test e2e/diary-icon-pages.spec.ts e2e/calendar-friends.spec.ts` を通す(閲覧画面の「みんなの日記」の欄はまだある)。push の区切り 3

**Checkpoint**: 3つのページがすべて URL で開ける

---

## Phase 6: User Story 1 - どの画面でも同じ7つのアイコンが並ぶ (Priority: P1) 🎯 MVP

**Goal**: 本人の日記で、自分のノートと閲覧画面の両方に同じ順の7つのアイコンを出す

**Independent Test**: 自分の日記が1件ある状態で、自分のノートのそのページと、その日付の閲覧画面を開き、両方に同じ順で7つのアイコンが並ぶ

### Tests for User Story 1 ⚠️

- [x] T028 [P] [US1] E2E を書く `e2e/diary-icon-pages.spec.ts` の US1: US1-1・US1-2(ノートと閲覧画面で7つの名前がこの順、SC-001)、US1-3(360px で横スクロールなし、重ならない、押せる範囲 44px 以上)、US1-4(「みんなの日記」にマウスを重ねる・キーボードで選ぶと「みんなの日記を見る」、Esc で消える、読み上げの名前)、SC-002(各アイコンから1回の操作で3つのページへ)。失敗を確かめてコミット
- [x] T029 [P] [US1] 単体テストに追加する `apps/web/tests/notebook.test.tsx`: 自分のノートの日記のページの列が7つでこの順、「みんなの日記を見る」の `href`、他人のノートには本人の5つが出ない。失敗を確かめてコミット
- [x] T030 [P] [US1] 単体テストの期待を置き換える `apps/web/tests/diary-view.test.tsx`(E2): 032 の「actions row」を、本人の日記の列が7つでこの順(4つの操作の名前・振る舞いの確認は残す)、閲覧画面の名前に対象の日記を含めない(`withTarget={false}`)、日記の `GET` の応答を `ListedDiary` にしたモック。失敗を確かめてコミット
- [x] T031 [P] [US1] 既存 E2E の期待を置き換える(E10): `e2e/my-notebook-actions.spec.ts`・`e2e/my-notebook.spec.ts` のアイコンの数・並びの確認を 6 → 7 に(039 の4つの操作の確認は残す)。コミット

### Implementation for User Story 1

- [x] T032 [US1] `apps/web/src/features/notebook/Notebook.tsx` で、`own` のとき `OwnDiaryActions` の代わりに `OwnDiaryIcons`(`target={diaryTarget(sheet)}`、`tracker`)を渡す。T029・T031 のノートの分を通す
- [x] T033 [US1] `apps/web/src/features/diary/DiaryView.tsx` で日記を `useViewedDiary` で読み、本人の日記では `DiaryCard` の下に `CardReactions withTarget={false} actions={<OwnDiaryIcons …>}` を出す(今の `OwnDiaryActions` の単独の描画を置き換える。欄はこの時点では残す)。`apps/web/src/styles.css` で閲覧画面の列の余白を整える。T028・T030 を通す

**Checkpoint**: 本人の日記の7つのアイコンがノートと閲覧画面でそろう(MVP)

---

## Phase 7: User Story 6 - 他人の日記でも「いいね」・コメントは別ページ (Priority: P1)

**Goal**: 他人の日記の閲覧画面とカードで、「いいね」(♡ で付け外し、件数でページへ)とコメントの2つのアイコンを使う

**Independent Test**: B が A の日記の閲覧画面を開き、2つのアイコンだけが出て欄がないこと、♡ で付け外しでき、件数で「いいね」のページ、吹き出しでコメントのページに移れる

### Tests for User Story 6 ⚠️

- [x] T034 [P] [US6] E2E を書く `e2e/diary-icon-pages.spec.ts` の US6: US6-1(2つだけ、本人だけの操作・欄が出ない。SC-007)、US6-2(♡ で付け外し、件数が変わり、画面は移らない)、US6-3(件数 → `/likes`)、US6-4(吹き出し → `/comments`、011 の規則で読み書き)、US6-5(みんなの日記の一覧のカードのコメントのリンク → `/comments`)。他人の日記の `/likes`・`/comments` にも2つの列と今のページの印が出る(FR-024e)。失敗を確かめてコミット
- [x] T035 [P] [US6] 単体テストに追加する `apps/web/tests/diary-view.test.tsx`(E2): 他人の日記では `CardReactions` の2つだけで、お気に入り・編集・削除・共有・みんなの日記が 0、「いいね」・コメントの欄が出ない(T5)。`likes-page.test.tsx`・`comments-page.test.tsx` に他人の日記の2つの列を加える。失敗を確かめてコミット

### Implementation for User Story 6

- [x] T036 [US6] `apps/web/src/features/diary/DiaryView.tsx` で、他人の日記では `CardReactions withTarget={false}`(♡ の成功で `likeChanged`)だけを出し、`ReactionsPanel` を本人の日記のときだけ描くようにする。T034・T035 を通す
- [x] T037 [US6] `e2e/diary-reactions.spec.ts`・`e2e/list-likes.spec.ts` のうち、他人の日記の閲覧画面に「いいね」の欄があることを前提にしていた箇所が T016・T022 で移し終わっていることを確かめ、残りがあれば各ページで確かめる形に置き換える(E5・E6)。コミット
- [x] T038 [US6] (確認のタスク)push の区切り 4 の E2E を通す

**Checkpoint**: 他人の日記でも「いいね」・コメントが別ページになる

---

## Phase 8: User Story 5 - 閲覧画面は日記とアイコンだけになる (Priority: P2)

**Goal**: 本人の日記の閲覧画面から、「いいね」・コメント・みんなの日記の欄を取り除き、閲覧画面を開いただけでは未読を消さない

**Independent Test**: 「いいね」・コメント・同じ日のみんなの日記がある日記の閲覧画面を開き、欄が表示されず、未読の印が消えない

### Tests for User Story 5 ⚠️

- [x] T039 [P] [US5] E2E を書く `e2e/diary-icon-pages.spec.ts` の US5: US5-1(日記と7つ・注記だけ)、US5-2(閲覧画面を開くだけでは「新しい反応」の件数が減らない。SC-006)。失敗を確かめてコミット
- [x] T040 [P] [US5] 単体テストの期待を置き換える `apps/web/tests/diary-view.test.tsx`(E2): 013 の「friends diaries」の確認を、閲覧画面に「みんなの日記」の欄が出ない形に置き換える(範囲・空の文言の確認は `friends-page.test.tsx` に移っていることを確かめる)。閲覧画面が `…/likes`・`…/comments`・`…/reactions/read` を要求しない(T4)。失敗を確かめてコミット
- [x] T041 [US5] `apps/web/tests/reactions-panel.test.tsx` の各 `describe`・`it` の確認が、`use-mark-reactions-read.test.tsx`・`likes-page.test.tsx`・`comments-page.test.tsx` のどのテストに移ったかを1つずつ照合し、照合表(元のテスト名 → 移し先のテスト名)を research.md §15 の E1 の下に追記してコミットする(移し先がない確認があれば、先に移し先のテストを足す。E1)
- [x] T042 [US5] 既存 E2E の期待を置き換える `e2e/diary-reactions.spec.ts` の US6(E5): 新しい反応の一覧から閲覧画面を開いただけでは件数が消えず、「いいね」のページ・コメントのページを開くと消えることを確かめる。キーボードだけの操作の確認は残す。コミット
- [x] T043 [P] [US5] 既存 E2E の期待を置き換える(E7・E8): `e2e/calendar-friends.spec.ts`・`e2e/diary-author-icon.spec.ts`・`e2e/notebook.spec.ts`・`e2e/notebook-look.spec.ts`・`e2e/performance.spec.ts` の「日付の画面の `<h2>みんなの日記</h2>` の欄」を、「みんなの日記を見る」からその日付のページへ移り `<h1>{日付}のみんなの日記</h1>` の下で確かめる形に。`e2e/diary-favorites.spec.ts` の `region '反応'` の確認を7つの列の確認に。コミット

### Implementation for User Story 5

- [x] T044 [US5] `apps/web/src/features/diary/DiaryView.tsx` から `ReactionsPanel` と `FriendsDiaries` の描画を取り除き、`apps/web/src/features/reactions/ReactionsPanel.tsx` と `apps/web/tests/reactions-panel.test.tsx` を削除する(T041 の照合表を根拠としてコミットメッセージに書く)。`apps/web/src/features/social/FriendsDiaries.tsx` の `<h2>` を外す(`<section aria-label="みんなの日記">` は残す。research.md §10)。T039・T040・T042・T043 を通す

**Checkpoint**: 閲覧画面は日記とアイコンだけ

---

## Phase 9: User Story 7 - 自分の日記がない日は「書く」と「みんなの日記」のアイコンだけ (Priority: P2)

**Goal**: 自分の日記がなくフォロー中の人の日記がある日付の画面に、「この日の日記を書く」と「みんなの日記」のアイコンだけを出す

**Independent Test**: A の日記がなく B の日記がある日付を選び、「この日の日記を書く」と「みんなの日記を見る」だけが出て、アイコンでその日付のページに移り B の日記が出る

### Tests for User Story 7 ⚠️

- [x] T045 [P] [US7] E2E を書く `e2e/diary-icon-pages.spec.ts` の US7: US7-1(カレンダーでその日付 → 「この日の日記を書く」と「みんなの日記を見る」だけ、他の6つ・欄なし)、US7-2(アイコン → その日付のページ、B の日記。ページにも「この日の日記を書く」と今のページの印)、US7-3(「この日の日記を書く」→ 記入画面)。失敗を確かめてコミット
- [x] T046 [P] [US7] 単体テストに追加する `apps/web/tests/diary-view.test.tsx`(E2): 本人・404・今日以前で「この日の日記を書く」と `FriendsDiariesLink` だけ、未来の日付では書くリンクなし・`FriendsDiariesLink` あり、他人の URL の 404 では `ErrorMessage` だけでアイコンなし、`/feed` を要求しない(research.md §8)。失敗を確かめてコミット

### Implementation for User Story 7

- [x] T047 [US7] `apps/web/src/features/diary/DiaryView.tsx` の本人・日付が正しい・404 の分岐に、`FriendsDiariesLink` だけの列(`.card-reactions` と同じ見た目)を加える。T045・T046 を通す
- [x] T048 [US7] (確認のタスク)push の区切り 5(`npm run test:e2e` をすべて通す)

**Checkpoint**: 日付の画面のすべての状態が spec のとおり

---

## Phase 10: User Story 8 - 他の人は他人のページを開けない (Priority: P1)

**Goal**: URL を直接指定しても、他人の「みんなの日記」のページ、閲覧を許されていない日記の「いいね」・コメントのページの内容・存在が分からない

**Independent Test**: B が A の日付の「みんなの日記」のページの URL と、閲覧を許されていない C の日記の「いいね」・コメントのページの URL を直接開き、内容も存在も分からない

権限の判定は既存のサーバーの1か所(T002 の前から `resolveViewableDiary`・`/feed`)とクライアントの `DayFriendsPage`(T026)で実装済み。この Phase では E2E で通しで確かめる。

### Tests for User Story 8 ⚠️

- [x] T049 [P] [US8] E2E を書く `e2e/diary-icon-pages.spec.ts` の US8: US8-1(B が A の `/friends` を開く → 「見つかりません」だけ。A の日記がある日付とない日付で表示が同じ)、US8-2(承認されていない・非公開・ブロックの C の日記の `/likes`・`/comments` → 日記がない場合と同じ表示、件数・内容・アイコンなし。SC-005)、US8-3(ログアウト中 → ログイン画面)、US8-4(`/users/A/diaries/2026-13-40/likes` などの不正な日付・ハンドル → 「見つかりません」)。コミット
- [x] T050 [US8] T049 を実行し、失敗する箇所があれば、その箇所の部品(`DiarySubpage.tsx`・`DayFriendsPage.tsx`)を、失敗を再現する単体テストを先に足してから直す(憲章 V)。コミット

**Checkpoint**: すべてのユーザーストーリーが独立に確かめられる

---

## Phase 11: Polish & Cross-Cutting Concerns

- [x] T051 [P] 見た目の調整 `apps/web/src/styles.css`: 7つの列の間隔、文字拡大 200% での折り返し(要素を重ねない)、`.like-link` の件数の桁が増えたときの幅、各ページの見出し・戻るリンクの余白。ライト・ダークの両方で確かめる(TDD の対象外。T028 の E2E で配置・大きさを確かめる)
- [x] T052 [P] アクセシビリティの E2E を置き換える・加える `e2e/accessibility.spec.ts`(E9): コメント一覧を待つ場所をコメントのページに。3つのページ(本人・他人)と7つの列のある閲覧画面・自分のノートを axe の検査に加え、キーボードだけで7つのアイコンと各ページの操作を完了できることを確かめる(SC-003)。コミット
- [x] T053 [P] `apps/web/src/features/legal/PrivacyPage.tsx` の「コメントは、一覧の「コメントを見る」から開く閲覧画面で読み書きします。」を、コメントのページ・「いいね」のページの説明に改め、`apps/web/tests/privacy.test.tsx` に文言を確かめる箇所があれば置き換える(E12。テストを先に変える)
- [x] T054 quickstart.md の全手順(1〜13)を実行し、結果を確かめる。research.md §15 に実装中の追加の変更(E13 以降)があれば記録されていることを確かめる。push の区切り 6

---

## Dependencies & Execution Order

### Phase Dependencies

- **Foundational (Phase 2)**: すぐ始められる。すべてのユーザーストーリーをブロックする
- **US2 (Phase 3)**: Phase 2 の後
- **US3 (Phase 4)**: Phase 2 の後(US2 と同じ `routes.tsx`・`e2e/diary-icon-pages.spec.ts` を変更するため、順に進める)
- **US4 (Phase 5)**: Phase 2 の後(同上)
- **US1 (Phase 6)**: US2〜US4 の後(アイコンの移動先のページが必要)
- **US6 (Phase 7)**: US1 の後(`DiaryView.tsx` の同じ箇所を変更する)
- **US5 (Phase 8)**: US1・US6 の後(列ができてから欄を取り除く)
- **US7 (Phase 9)**: US5 の後(欄を取り除いた後の 404 の分岐)
- **US8 (Phase 10)**: US2〜US4 の後(どこでもよいが、通しの確認のため US7 の後に置く)
- **Polish (Phase 11)**: すべての後

### Within Each Phase

- テスト(単体・E2E・既存の期待の置き換え)→ 失敗の確認 → 実装 → 成功の確認
- push は「push の区切り」の時点だけ

### Parallel Opportunities

- Phase 2: T001・T003・T005・T007・T009・T012 のテストは別のファイルで並行できる(実装 T002・T004・T006・T008・T011・T013 はそれぞれのテストの後)
- 各ユーザーストーリーの [P] のテスト(別のファイル)は並行できる。`e2e/diary-icon-pages.spec.ts` を変更するタスク同士は並行させない
- Polish: T051・T052・T053 は並行できる

---

## Parallel Example: Phase 2

```bash
# 別のファイルのテストを並行して書く
Task: "T001 統合テスト apps/server/tests/integration/diary-view-counts.test.ts"
Task: "T003 単体テスト apps/web/tests/diary-path.test.ts"
Task: "T005 単体テスト apps/web/tests/use-mark-reactions-read.test.tsx"
Task: "T007 単体テスト apps/web/tests/own-diary-icons.test.tsx"
```

## Parallel Example: User Story 1

```bash
Task: "T029 単体テスト apps/web/tests/notebook.test.tsx"
Task: "T030 単体テスト apps/web/tests/diary-view.test.tsx"
Task: "T031 E2E e2e/my-notebook-actions.spec.ts・e2e/my-notebook.spec.ts"
```

---

## Implementation Strategy

### MVP First

1. Phase 2(Foundational)
2. Phase 3〜5(3つのページ。アイコンの移動先)
3. Phase 6(US1: 7つのアイコン)→ **ここで止めて確かめる**: ノートと閲覧画面で7つがそろい、各ページへ移れる(MVP。push の区切り 4 の前に US6 まで進めるのが望ましい)

### Incremental Delivery

- push の区切り 1〜6 ごとに、`npm run verify` と該当する E2E を通してから push する
- main へのマージ・本番へのデプロイは人間が行う

## Spec の受け入れ条件とタスクの対応

| spec | タスク |
|---|---|
| US1-1〜US1-4、FR-001〜FR-006、SC-001・SC-002・SC-004 | T007〜T011、T028〜T033、T051 |
| US2-1〜US2-4、FR-007・FR-008・FR-011・FR-013・FR-015 | T009〜T018 |
| US3-1〜US3-4、FR-009・FR-012・FR-015 | T019〜T023 |
| US4-1〜US4-3、FR-010・FR-014 | T024〜T027 |
| US5-1・US5-2、FR-016・FR-017・FR-018、SC-006 | T005・T006、T039〜T044 |
| US6-1〜US6-5、FR-024(a)〜(e)、SC-007 | T009〜T011、T021〜T023、T034〜T038 |
| US7-1〜US7-3、FR-025 | T025・T026、T045〜T048 |
| US8-1〜US8-4、FR-019〜FR-021、SC-005 | T001・T002、T012・T013、T025・T026、T049・T050 |
| FR-022(同じ配信元)、FR-023(記録しない) | T008(`BookIcon`)、T054(quickstart 13) |
| SC-003(キーボード)、Web プラットフォーム要件 | T028、T052 |
| spec Edge Cases(読み込めない日記、送信中の ♡、付けられない一覧、ページを開いている間の削除、読み込みの失敗、削除の後の移動、入力中の移動、200%、戻る操作) | T012・T013、T009〜T011、T015、T020、T022(M2)、T028、T051、quickstart 11・12 |

## Notes

- [P] = 別のファイルで、未完了のタスクに依存しない
- コミットメッセージは英語の Conventional Commits で末尾に `(042)`(例: `test: add likes page tests (042)`)
- 既存テストの期待を変えるコミットには、変更の理由(042 FR-xxx による仕様変更)を本文に書く
