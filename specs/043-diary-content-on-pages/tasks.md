---

description: "Task list for 043-diary-content-on-pages"
---

# Tasks: 「いいね」・コメント・みんなの日記のページに、その日記の内容も表示する

**Input**: Design documents from `/specs/043-diary-content-on-pages/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD)により必須。各実装のタスクの前に、そのテストのタスクを置く。テストのタスクでは、テストを書いて**失敗することを確かめてから**コミットする(push は対応する実装のタスクの後、品質ゲートを通してから)。

**Organization**: ユーザーストーリーごとに分ける。US1 と US3 は同じ部品(`DiarySubpage`)で実現するため、US3 のテストは US1 の実装より前(Phase 3)に置く。

**コミット**: 1タスク = 1コミット。メッセージは英語の Conventional Commits で末尾に `(043)`。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 別のファイルで、未完了のタスクに依存しない(並行できる)
- **[Story]**: US1〜US4(spec.md のユーザーストーリー)

---

## Phase 1: Setup(ファイルの移動。動作の変更なし)

**Purpose**: `DiaryCard` を単独のファイルにし、`DiarySubpage.tsx` ⇄ `DiaryView.tsx` の循環 import を起こさずに使えるようにする(research.md §3)

- [x] T001 `DiaryCard` を `apps/web/src/features/diary/DiaryView.tsx` から新しい `apps/web/src/features/diary/DiaryCard.tsx` へ中身を変えずに移し(必要な import も移す)、import 先を `apps/web/src/features/diary/DiaryView.tsx`・`apps/web/src/features/social/DiaryListItem.tsx`・`apps/web/src/features/notebook/Notebook.tsx`・`apps/web/tests/diary-view.test.tsx` で `./DiaryCard.tsx`(テストは `../src/features/diary/DiaryCard.tsx`)に変える。`DiaryView.tsx` から再 export は残さない。テストの変更は import 文だけ(理由: research.md §6)。`npm run typecheck && npx vitest run apps/web/tests` が変更前と同じく通ることを確かめる(`refactor: move DiaryCard to its own file (043)`)

**Checkpoint**: 既存のテストがすべて通る。画面の見た目は変わらない

---

## Phase 2: Foundational(「日記 + アイコンの列」の共通部品)

**Purpose**: 閲覧画面と各ページが同じ1つの部品で日記と列を描くようにする(FR-002、憲章 VII。research.md §2、contracts/ui.md `DiaryWithIcons`)

**⚠️ CRITICAL**: US1〜US3 の実装はこのフェーズの完了後に行う

- [x] T002 `apps/web/tests/diary-with-icons.test.tsx` を新規作成し、`DiaryWithIcons` のテストを書く(失敗を確認): (a) `DiaryCard` の `.diary-page` が、`.diary-view__icons` の中の `.card-reactions` より DOM で前にある(`compareDocumentPosition`)。(b) 本人の日記は列が7つ(`いいねを見る N件`・`コメントを見る N件`・`みんなの日記を見る`・`お気に入り`・`編集する`・`削除する`・`共有する`)、他人の日記は2つで、`.diary-page__nickname` に書き手のニックネームが出る。(c) `current="comments"` でコメントのリンクに、`current="likes"` で「いいね」のリンクに、`current="friends"` でみんなの日記のリンクに `aria-current="page"` が付き、`current` なしではどれにも付かない。(d) お気に入りのボタンの成功で `onFavoriteChange(true)` が呼ばれる。(e) 削除の確認の後、`/calendar` へ replace で移る。(f) `style: 'picture'` の日記で `img` の `alt` が `{formatJapaneseDate(date)}の絵`、`style: 'line'` で絵の枠がない(`test: add DiaryWithIcons tests (043)`)
- [x] T003 `apps/web/src/features/diary/DiaryWithIcons.tsx` を新規作成し、contracts/ui.md の props(`diary: ListedDiary`・`avatarVersion: number`・`onLikeChange`・`onFavoriteChange`・`current?: DiaryPageKind`)で、`DiaryCard` → `<div className="diary-view__icons">` の中の `CardReactions withTarget={false}`(本人なら `actions` に `OwnDiaryIcons`。`current` は `'likes'`・`'comments'` を `CardReactions` に、`'friends'` を `OwnDiaryIcons current` に渡す。削除後は `navigate('/calendar', { replace: true })`)の順に描く。状態を持たない。`dangerouslySetInnerHTML` を使わない。T002 を通す(`feat: add DiaryWithIcons for a diary and its icon row (043)`)
- [x] T004 `apps/web/src/features/diary/DiaryView.tsx` の日記ありの表示(`DiaryCard` + `.diary-view__icons` + `CardReactions` + `OwnDiaryIcons`)を `DiaryWithIcons`(`current` なし)に置き換える。動作は変えない(リファクタリング)。`apps/web/tests/diary-view.test.tsx` と `e2e/diary-icon-pages.spec.ts` の閲覧画面の確認が変更なしで通ることを確かめる(`refactor: use DiaryWithIcons on the diary view (043)`)

**Checkpoint**: 閲覧画面が `DiaryWithIcons` で描かれ、見た目・テストは変わらない

---

## Phase 3: User Story 1 - 「いいね」・コメントのページで、どの日記への反応かが分かる (P1) 🎯 MVP ／ User Story 3 - 他人の日記のページでも日記が見える (P2)

**Goal**: 「いいね」・コメントのページ(本人・他人の日記)で、見出しとアイコンの列の間に、閲覧画面と同じ日記を表示する

**Independent Test**: 本人の絵日記(本文・タグ・天気つき)のコメントのページと「いいね」のページ、フォロワーから見た公開中の日記の両ページを開き、日記が閲覧画面と同じ内容で、見出しと列の間に出ることを確かめる

### Tests(先に書き、失敗を確認する)

- [x] T005 [US1] `apps/web/tests/diary-subpage.test.tsx` の先頭のテストを、名前を "shows a loading message, then the back link, the heading, the diary, the icons and the content for your own diary" に変え、既存の確認はそのまま残して、`日記に戻る` のリンク → `h1` → `.diary-page`(本文 `にっき` を含む)→ `.card-reactions` → `中身 2` が DOM でこの順に並ぶことの確認を加える(仕様変更 043 FR-003 による名前・確認の更新。期待値の緩和なし。research.md §6)。あわせて、絵日記(`style: 'picture'`、本文・タグ・天気つき)で `.diary-page` 内に日付の `h2`・絵(`alt="{日付}の絵"`)・天気・本文の全文・タグが出ること、1行日記(`style: 'line'`)で絵の枠がないことのテストを加える(US1-1〜US1-3)(`test: expect the diary on likes and comments pages (043)`)
- [x] T006 [US1] `apps/web/tests/diary-subpage.test.tsx` に、本文 `<script>alert(1)</script>`・タグ `<img src=x onerror=alert(1)>`・ニックネーム `<b>ボブ</b>` の日記で、`.diary-page` 内にそれらが文字のまま表示され、`.diary-page` の中に `script`・`img[onerror]`・`b` の要素が生成されないテストを加える(US1-5、FR-007、脅威 T1)(`test: render diary content on subpages as text only (043)`)
- [x] T007 [P] [US1] `apps/web/tests/comments-page.test.tsx` に、コメントを投稿した後・削除した後も `.diary-page` と本文 `にっき` が表示されたままで、`コメントを見る N件` の件数が更新されるテストを加える(US1-4、FR-004)(`test: keep the diary while posting and deleting comments (043)`)
- [x] T008 [P] [US3] `apps/web/tests/likes-page.test.tsx` に、他人(`bob`)の公開中の日記の「いいね」のページで `.diary-page` に本文と書き手のニックネームが出て、列が2つ(`いいね N件` のボタン・`いいねを見る N件`・`コメントを見る N件` のリンクだけ)であること、♡を押して成功した後も `.diary-page` が残り件数が更新されることのテストを加える(US3-2・US3-3、FR-004)。他人の日記のコメントのページで日記が出ること(US3-1)は `apps/web/tests/diary-subpage.test.tsx` の "uses the comments heading for the comments page" に `.diary-page` の確認を加える(`test: expect the diary on someone else’s likes and comments pages (043)`)

### Implementation

- [x] T009 [US1] `apps/web/src/features/diary/DiarySubpage.tsx` の `DiarySubpage` で、`useViewedDiary` から `avatarVersion` も受け取り、`h1` と `children` の間の `CardReactions`(+ `OwnDiaryIcons`)を `<DiaryWithIcons diary={diary} avatarVersion={avatarVersion} current={kind} onLikeChange={likeChanged} onFavoriteChange={(favorite) => setDiary({ ...diary, favorite })} />` に置き換える。読み込み中・失敗の表示は変えない。不要になった import を消し、コメント(並びの説明)を「戻るリンク・見出し・日記・アイコンの列・中身」に直す。T005〜T008 と 042 の既存テストを通す(`feat: show the diary on likes and comments pages (043)`)

**Checkpoint**: US1・US3 を単独で確かめられる(MVP)

---

## Phase 4: User Story 2 - 「みんなの日記」のページで、自分の日記と見比べる (P1)

**Goal**: 本人の日記がある日の「みんなの日記」のページで、見出しと列の間に本人の日記を出す。日記がない日は今のまま

**Independent Test**: 本人の日記と、同じ日付のフォロー中の人の日記がある状態で「みんなの日記」のページを開き、本人の日記 → 列 → フォロー中の人の日記の順に出ることを確かめる

### Tests(先に書き、失敗を確認する)

- [x] T010 [US2] `apps/web/tests/friends-page.test.tsx` の先頭のテストを、名前を "shows the back link, the heading, your diary, the 7 icons with みんなの日記 as the current page, and the friends’ diaries (US4-1、043 US2-1)" に変え、既存の確認はそのまま残して、`日記に戻る` → `h1` → `region` の外の `.diary-page`(本文 `じぶんの日記`)→ ページの先頭の `.card-reactions` → `region「みんなの日記」` が DOM でこの順に並ぶことの確認を加える(仕様変更 043 FR-003 による名前・確認の更新。research.md §6)。"says there are none when nobody wrote on the date" に、本人の日記(`じぶんの日記`)が表示されていることの確認を加える(US2-2)(`test: expect your diary on the friends page (043)`)
- [x] T011 [US2] `apps/web/tests/friends-page.test.tsx` に次を加える: (a) 本人の日記がない日付(404)のページで、`region「みんなの日記」` の外に `.diary-page` がなく、「日記がありません」の文言も出ない(US2-3、FR-005)。(b) 本人の日記の本文・タグに `<script>`・`<img onerror>` を含むとき、文字のまま表示され要素が生成されない(US1-5、FR-007、脅威 T1)(`test: cover the friends page without your diary and with markup in it (043)`)

### Implementation

- [x] T012 [US2] `apps/web/src/features/diary/DayFriendsPage.tsx` の `OwnDayFriends` で、日記がある日の `CardReactions`(+ `OwnDiaryIcons current`)を `<DiaryWithIcons diary={diary} avatarVersion={avatarVersion} current="friends" onLikeChange={likeChanged} onFavoriteChange={(favorite) => setDiary({ ...diary, favorite })} />` に置き換える(`useViewedDiary` から `avatarVersion` も受け取る)。日記がない日(404)・他人の URL・失敗の表示は変えない。不要な import(`useNavigate`・`CardReactions`・`OwnDiaryIcons`)を消す。T010・T011 と 042 の既存テストを通す(`feat: show your diary on the friends page (043)`)

**Checkpoint**: US1〜US3 がすべて動く

---

## Phase 5: User Story 4 - 閲覧を許されない人には日記の内容を一切出さない (P1)

**Goal**: 各ページに日記が加わっても、閲覧を許されない場合に日記の内容が出ないことを確かめる(憲章 III)

**Independent Test**: 非公開の日記・承認されていない閲覧者・他人の `/friends`・未ログインで各 URL を直接開き、本文が出ないことを確かめる

> このストーリーは新しい実装を要しない(既存の 042 の振る舞いで満たす)。追加するテストは、T009・T012 の変更で保護が崩れないことを固定する回帰テストであり、追加時点で成功してよい。

- [x] T013 [US4] `apps/web/tests/diary-subpage.test.tsx` の "shows only the error, without heading, icons or content, on %s"(404・500)に、`.diary-page` がなく本文 `にっき` が出ないことの確認を加える。`apps/web/tests/friends-page.test.tsx` の "DayFriendsPage failures and someone else’s URL" の各テストに、`.diary-page` がなく本人の日記の本文が出ないことの確認を加える(US4-1〜US4-3、FR-006、脅威 T2)。あわせて、中身だけが失敗するテスト(`apps/web/tests/likes-page.test.tsx`・`apps/web/tests/comments-page.test.tsx` の「反応を読み込めませんでした」、`apps/web/tests/friends-page.test.tsx` の "keeps the heading and the icons and shows the error in the section when only the list fails")に、`.diary-page` と本文が残ることの確認を加える(Edge Cases「中身だけが失敗」)(`test: assert no diary content on subpages when not allowed (043)`)

**Checkpoint**: 単体テストで US1〜US4 を確かめられる

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T014 [P] `e2e/diary-content-on-pages.spec.ts` を新規作成する(既存の `e2e/helpers/seed-session.ts` の `seedUser`・`seedFollow`・`seedStyledDiary`・`signInAs` を使う): (a) 本人の絵日記(本文・タグ・天気つき)のコメント・「いいね」・みんなの日記のページで、本文・タグ・絵(`alt`)が見え、`.diary-page` が `.card-reactions` より上にある(US1-1・US1-2・US2-1)。(b) コメントの投稿・削除、お気に入りの切り替えの後も本文が見え、お気に入りの印が変わる(US1-4、FR-004)。(c) フォロワーから公開中の日記の両ページで本文が見え、♡の後も残る(US3)。(d) 本人の日記がない日のみんなの日記のページは 042 と同じ(US2-3)。(e) 幅 360px で、各ページの `document.documentElement.scrollWidth <= clientWidth`(SC-005)。文字拡大 200% では、天気欄が 032 より前から 360px を超えるため、同じ文字の大きさの閲覧画面の横のはみ出しを超えないことを確かめる(`e2e/diary-actions.spec.ts` と同じ扱い。research.md §8)(`test: add e2e for the diary on likes, comments and friends pages (043)`)
- [x] T015 `e2e/diary-content-on-pages.spec.ts` に次を加える: (a) 本文・タグ・ニックネームに `<script>alert(1)</script>`・`<img src=x onerror=alert(1)>` を含む日記で各ページを開き、`page.on('dialog')` が一度も呼ばれず文字のまま見える(US1-5、SC-004、脅威 T1)。(b) 非公開の日記・承認されていない閲覧者・他人の `/friends` の URL を直接開くと本文が見えない(US4-1〜US4-3、SC-003、脅威 T2)。(c) フォロワーがコメントのページを開いた後、書き手が非公開にすると、再読み込みで本文が消える(US4-4、脅威 T3)。(d) 未ログインで各 URL を開くとログイン画面になり本文が見えない(US4-5)(`test: add e2e for safety of the diary on subpages (043)`)
- [ ] T016 quickstart.md の手動の確認 1〜10 を `npm run dev` で行い、結果を PR の説明に記す(特に 10: 各ページの要求と応答の項目が 042 と同じで、新しい項目がないこと。SC-006、FR-008、脅威 T4)
- [ ] T017 品質ゲートを実行する: `npm run verify`(型検査・lint・全テスト・`npm audit`・secretlint)と `npm run test:e2e`。サーバーの既存のテスト(`GET /users/:handle/diaries/:date` の権限)が変更なしで通ること、`apps/server`・`packages/shared` に差分がないこと(`git diff --stat main -- apps/server packages/shared` が空)を確かめる(脅威 T4・T5)

---

## Dependencies & Execution Order

- **Phase 1(T001)** → **Phase 2(T002 → T003 → T004)** → Phase 3〜5
- **Phase 3(US1・US3)**: T005 → T006(同じファイル)、T007・T008 は T005 と並行可 → T009
- **Phase 4(US2)**: Phase 2 の後なら Phase 3 と並行可。T010 → T011(同じファイル)→ T012
- **Phase 5(US4)**: T009・T012 の後(変更後の保護を固定するため)
- **Phase 6**: T014・T015 は T009・T012 の後。T016・T017 は最後

### ストーリー間の依存

- US1・US3: `DiarySubpage` の1つの変更(T009)で同時に満たす
- US2: US1 に依存しない(`DayFriendsPage`)
- US4: 新しい実装なし。US1〜US3 の実装の後に回帰テストを加える

## Parallel Example

```text
# Phase 3 のテスト(別ファイル)
T007 apps/web/tests/comments-page.test.tsx
T008 apps/web/tests/likes-page.test.tsx
# Phase 3 と Phase 4 は、Phase 2 の後に別の担当で並行できる
T005〜T009(DiarySubpage)  ／  T010〜T012(DayFriendsPage)
```

## Implementation Strategy

1. **MVP**: Phase 1 → Phase 2 → Phase 3(US1・US3)。この時点で「いいね」・コメントのページに日記が出る
2. Phase 4(US2)で「みんなの日記」のページ(スクリーンショットの画面)
3. Phase 5(US4)で保護の回帰テスト
4. Phase 6 で e2e・手動の確認・品質ゲート

## 受け入れ条件の対応(spec.md → tasks)

| spec | タスク |
|---|---|
| US1-1・US1-2・US1-3 | T005、T014(a) |
| US1-4 | T007、T014(b) |
| US1-5 | T006、T011(b)、T015(a) |
| US2-1・US2-2 | T010、T014(a) |
| US2-3 | T011(a)、T014(d) |
| US3-1・US3-2・US3-3 | T008、T014(c) |
| US4-1〜US4-3 | T013、T015(b) |
| US4-4 | T015(c) |
| US4-5 | T015(d) |
| Edge: 日記を読めない・中身だけ失敗 | T013 |
| Edge: 長い本文・多くのタグ・360px | T014(e) |
| Edge: お気に入りの切り替え | T002(d)、T014(b) |
| Edge: 削除 | T002(e) |
| FR-001〜FR-005 | T005・T008・T009・T010〜T012 |
| FR-006 | T013、T015(b)(c) |
| FR-007 | T006、T011(b)、T015(a) |
| FR-008・FR-009・SC-006 | T016、T017 |
| FR-010・SC-005 | T005(alt)、T014(e) |
| SC-001・SC-002 | T014 |
| SC-003 | T015(b) |
| SC-004 | T015(a) |
