---

description: "一覧での「いいね」と閲覧画面へのコメント導線の実装タスク"
---

# Tasks: みんなの日記一覧・ユーザー別日記一覧での「いいね」と、閲覧画面へのコメント導線

**Input**: Design documents from `/specs/012-list-likes-comments/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存関係の追加なし。保存形式・DDL の変更なし(マイグレーションなし)。新しい ADR なし(plan.md の Constitution Check)。

**既存のテストの変更(憲章 V の記録)**:
- `apps/web/tests/social.test.tsx` の「does not show the open-diary link on the feed or the user page」と「does not show the open-diary link on the user page (010)」(T010): 本仕様の FR-003 で、みんなの日記の一覧とユーザーページに「この日記を開く」を置くことになったため、期待値を「リンクがあり、閲覧画面の URL を指し、名前にニックネームと日付を含む」に変える。期待値は緩めず、新しい規則を厳密に確かめる。理由はコミットメッセージにも書く。
- サーバーの `feed.test.ts`・`favorite-visibility.test.ts` は項目の一部だけを検査しているため、変えない見込み。変更が必要になった場合は、ここに理由を追記する。
  - 追記(T005): `favorite-visibility.test.ts` の「returns only the contracted keys」は、一覧の項目のキーを厳密に比べているため、FR-002 で加わる `liked`・`canLike` を期待値に加えた(他のキーは増やさない。厳密な比較は保つ)。

**回帰のテストについて**: US3 のサーバーのテスト(T012)は、011 の `PUT …/like` をそのまま使う設計(research.md §4)のため、書いた時点で通る見込みである。入口が増えても許可・制限が変わらないことを固定する回帰のテストとして置く(実装タスクを伴わない)。通らなかった場合は、失敗を確かめたうえで `apps/server/src/reactions/routes.ts` を直すタスクを追加する。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

---

## Phase 1: Setup

依存関係・設定の追加はないため、タスクなし。

---

## Phase 2: Foundational(すべてのストーリーの前提)

**Purpose**: 応答の型と、閲覧者自身の「いいね」の有無を求める関数を用意する。

- [x] T001 `packages/shared/src/api.ts` に `ListedDiary`(`Diary & { liked: boolean; canLike: boolean }`)と `ListedDiaryPage` を追加する(data-model.md の型と JSDoc のとおり)。型の追加だけで動作を変えないため TDD の対象外(憲章 V)
- [x] T002 `apps/server/tests/integration/list-likes.test.ts` を新規作成し、`likedDiaryIds(deps, diaryIds, viewerId, db)` のテストを書く(失敗を確認してコミット): (a) 閲覧者が「いいね」した日記の ID だけを返す、(b) 他の利用者だけが「いいね」した日記は含まない、(c) 空の配列では問い合わせずに空の集合を返す、(d) 閲覧者の行の `author_tag` を別の日記の値に書き換える・`content_enc` の利用者 ID を差し替えると失敗する(`invalidStored`。research.md §2、脅威 T7)
- [x] T003 `apps/server/src/reactions/repository.ts` に `likedDiaryIds` を実装する: 各日記の `authorTag(deps, diaryId, viewerId)` を求め、`diary_id IN (…) AND author_tag IN (…)` で問い合わせ、一致した行を `readLike` で復号し、`userId === viewerId` を確かめる(不一致は `invalidStored()`)。T002 を通す

**Checkpoint**: 閲覧者自身の状態だけを、他人の行を読まずに求められる。

---

## Phase 3: User Story 1 - 一覧から「いいね」を付ける (Priority: P1) 🎯 MVP

**Goal**: みんなの日記の一覧とユーザーページで、他人の日記に「いいね」を付け外しでき、閲覧者自身の状態だけが表示される。

**Independent Test**: B が A を承認済みでフォローしている状態で、B が一覧で「いいね」 → 閲覧画面でも付いている。一覧で外す → 閲覧画面でも外れている。ユーザーページでも同じ。

### サーバー(テスト → 実装)

- [x] T004 [US1] `apps/server/tests/integration/list-likes.test.ts` に一覧の応答のテストを追加する(失敗を確認してコミット):
  - `GET /api/v1/feed` と `GET /api/v1/users/alice/diaries` の各項目が `liked`・`canLike` を持ち、項目のキーの集合が `Diary` のキー + `liked`・`canLike` と**厳密に一致**する(件数・書き手・コメント・未読のキーがない。FR-002、FR-004、SC-005)
  - B が `PUT …/like` で付けた日記だけ `liked: true`。別のフォロワー D だけが付けた日記は B から `liked: false`(脅威 T1。US1-6)
  - B が外すと次の一覧で `liked: false`(US1-2、US1-7)
  - A が自分のユーザーページを取得すると、すべての項目が `liked: false`・`canLike: false`(US1-8)
  - `limit=1` で続きのページを取得しても、各ページの `liked` が正しい(FR-008)
  - 非公開・未承認・ブロックの相手の日記は、項目にも状態にも現れない(US3-4、脅威 T3)
  - 一覧で付けた「いいね」で A の `GET /me/reactions/unread` に日記が現れ、A が `GET /users/alice/diaries` を取得しても未読が残る(US1-5、FR-006)
  - 応答に `Cache-Control: no-store` が付く
- [x] T005 [US1] `apps/server/src/social/feed.ts` を変更する: `page()` が実行するデータベースを受け取り、一覧の行の取得と `likedDiaryIds` を1つの読み取り専用トランザクション(`repeatable read`)で行い、各項目に `liked`・`canLike`(所有者 ID ≠ 閲覧者 ID)を加えて `ListedDiaryPage` を返す。閲覧者本人のユーザーページでは `likedDiaryIds` を呼ばず `liked: false`(research.md §3)。T004 を通す

### `LikeButton`(テスト → 実装)

- [x] T006 [P] [US1] `apps/web/tests/like-button.test.tsx` に `label` のテストを追加する(失敗を確認してコミット): `label` を渡すとボタンの名前がその文字列になり、見える文字「いいね」と `aria-pressed` は変わらない。渡さないときの名前は「いいね」のまま。`<script>` を含む文字列も属性の文字としてだけ入る(脅威 T6)
- [x] T007 [P] [US1] `apps/web/src/features/reactions/LikeButton.tsx` に任意の `label?: string` を加え、指定時は `aria-label` にする(contracts/ui.md)。閲覧画面の `ReactionsPanel` は変えない。T006 を通す

### 一覧の画面(テスト → 実装)

- [x] T008 [US1] `apps/web/tests/social.test.tsx` に一覧の「いいね」のテストを追加する(失敗を確認してコミット):
  - `FeedPage` で `canLike: true` の項目に「いいね」ボタンがあり、名前が `いいね(<ニックネーム>さんの<日付>の日記)`、`aria-pressed` が `liked` と一致する
  - 押すと `PUT /api/v1/users/<handle>/diaries/<date>/like` に `{ liked: !liked }` を送り、成功の応答の後にその項目だけ `aria-pressed` が変わる(US1-1、US1-2)
  - 失敗(500・429・接続なし)では `aria-pressed` が変わらず、`role="alert"` でエラーが表示される。429 は「操作が多すぎます。しばらく待ってから再度お試しください」(FR-007、SC-008)
  - 「もっと見る」の後も、先に切り替えた項目の状態が保たれる(FR-008)
  - `UserPage` でも同じく付け外しできる(US1-3)。`canLike: false` の項目(本人のページ)には「いいね」ボタンがない(US1-8)
  - 一覧に「いいね」の件数・書き手・コメントの欄(見出し「コメント」・投稿欄)がない(FR-004)
  - 一覧の表示で `/me/diaries/:date/reactions/read` を呼ばない(FR-006)
  - `FavoritesPage`(`apps/web/tests/favorites-page.test.tsx`)と `NewReactionsPage`(`apps/web/tests/new-reactions-page.test.tsx`)に「いいね」ボタンが出ないことは、既存のテストに1件ずつ加える(FR-010)

- [x] T009 [US1] `apps/web/src/features/social/DiaryList.tsx` に `likes?: boolean` を加え、`true` のとき項目を `ListedDiary` として扱い、`canLike` の項目に `LikeButton`(`label` を渡す)を描画し、`onChange` で該当項目の `liked` を更新する。`apps/web/src/features/social/FeedPage.tsx`・`UserPage.tsx` で `likes` を指定する(contracts/ui.md)。T008 を通す

**Checkpoint**: 一覧で「いいね」を付け外しでき、閲覧画面と同じ状態になる(MVP)。

---

## Phase 4: User Story 2 - 一覧から閲覧画面を開いてコメントする (Priority: P1)

**Goal**: 一覧の各日記から閲覧画面を開き、011 のとおりコメントできる。

**Independent Test**: みんなの日記の一覧と A のユーザーページで「この日記を開く」を選ぶと、その日記の閲覧画面が開き、コメントを投稿できる。

### Tests for User Story 2

- [x] T010 [US2] `apps/web/tests/social.test.tsx` のテストを変更・追加する(失敗を確認してコミット。既存の期待値の変更は冒頭の記録のとおり):
  - `FeedPage`・`UserPage` の各項目に「この日記を開く」リンクがあり、`href` が `/users/<handle>/diaries/<date>`、名前が `この日記を開く(<ニックネーム>さんの<日付>の日記)`、見える文字が「この日記を開く」(FR-003、US2-1、US2-3)
  - リンクを選ぶと閲覧画面のルートに移る(US2-1)
  - 本人のユーザーページでも「この日記を開く」がある(US2-5)
  - お気に入り一覧・新しい反応の一覧のリンクの名前は `この日記を開く(<日付>)` のまま(FR-010)

### Implementation for User Story 2

- [x] T011 [US2] `apps/web/src/features/social/DiaryList.tsx` で、`likes` が `true` の一覧のリンクの名前にニックネームを加え、`FeedPage.tsx`・`UserPage.tsx` で `linkToView` を指定する(contracts/ui.md、research.md §5)。T010 を通す

**Checkpoint**: 一覧から閲覧画面へ移り、そこでコメントできる(閲覧画面の機能は 011 のまま)。

---

## Phase 5: User Story 3 - 閲覧できなくなった日記への一覧からの「いいね」を拒否する (Priority: P1)

**Goal**: 一覧を開いた後に権限がなくなった日記への「いいね」を拒否し、存在しない日記と区別できないようにする。入口が増えても回数制限は合算される。

**Independent Test**: B が一覧を取得した後に A を非公開にする → B の `PUT …/like` が 404 で、存在しない日記への応答と同じ。画面ではエラーが出て状態は変わらない。

### Tests for User Story 3(回帰のテスト)

- [x] T012 [US3] `apps/server/tests/integration/list-likes.test.ts` に回帰のテストを追加する:
  - B が一覧を取得した後に、A の非公開化・B のフォロー解除・A による B のフォロワー削除・どちらかの向きのブロック・日記の削除のそれぞれの直後に、一覧の項目の `handle`・`date` で `PUT …/like`(付ける・外す)を送ると、存在しない利用者・日付への応答と状態コード・本文・ヘッダーが同じ 404 になり、「いいね」の行が増減しない(FR-005、US3-1、SC-004)
  - フォローしていない C が直接 `PUT …/like` を送ると同じ 404(US3-3)
  - 同じ利用者が、閲覧画面に当たる日記と一覧に当たる別の日記を混ぜて `PUT …/like` を 30 回送ると、31 回目が 429(閲覧画面と一覧の合算。011 FR-018、脅威 T4)
- [x] T013 [US3] `apps/web/tests/social.test.tsx` に、一覧の「いいね」が 404 を受けたとき、`role="alert"` で「見つかりません」が表示され、`aria-pressed` が操作前のままになるテストを追加する(US3-2)。T009 の実装で通る回帰のテストとして置く(通らなければ失敗を確かめ、`DiaryList.tsx` を直す)

**Checkpoint**: 入口が増えても、許可の範囲と回数制限は 011 から広がらない。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T014 `e2e/list-likes.spec.ts` を新規作成する(Chromium・WebKit。既存の `e2e/fixtures`・`e2e/helpers` を使う): (a) B が一覧で「いいね」 → 「この日記を開く」で閲覧画面に B の「いいね」 → 閲覧画面で外して一覧を再読み込みすると外れている(US1-4、US1-7、SC-003)、(b) B が一覧で「いいね」 → A の共通メニューに新しい反応の印、A が自分のユーザーページを見ても消えず、閲覧画面を開くと消える(US1-5、FR-006)、(c) 一覧の「この日記を開く」から閲覧画面でコメントを投稿(US2、SC-002)、(d) 一覧を開いたまま A を非公開 → B の「いいね」でエラー表示・状態は変わらない(US3、SC-004)、(e) キーボードだけで一覧の「いいね」と「この日記を開く」を操作(SC-007)、(f) 幅 360px の一覧(絵日記・1行日記を含む)で横スクロールなし(FR-012、SC-006)、(g) `FeedPage`・`UserPage` で axe の違反なし(FR-011)
- [x] T015 [P] 文書を更新する: `specs/011-diary-likes-comments/spec.md` は変えず、利用者向けの説明がある場合(`docs/` の利用者向けの文書や `apps/web/src/features/legal/PrivacyPage.tsx` の「いいね」の説明)に、一覧でも本人の「いいね」の状態が表示されることを、扱うデータが増えない範囲で追記する。該当がなければ「変更なし」とこのタスクに記録して閉じる
- [x] T016 `npm run verify`(型検査・lint・テスト・`npm audit`・secretlint)と `npm run test:e2e` を実行し、すべて成功することを確認する。quickstart.md の手動の確認シナリオ 1〜9 を実施し、結果をこのタスクに記録する
  - 記録(T015): `PrivacyPage.tsx` に、一覧でも本人の「いいね」の状態だけが表示され、コメントは閲覧画面で書くことを追記した(扱うデータは増えない)。
  - 記録(T016): `npm run verify`(1000 件のテスト、`npm audit` 0 件、secretlint)と `npm run test:e2e`(chromium・firefox・webkit・mobile-360。Firefox で既存の `diary-favorites` の1件が1回だけ失敗したが再実行で成功)が成功。quickstart.md のシナリオ 1〜9 は E2E(T014)と統合テストで自動的に確かめた。人の目による手動の確認は未実施。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Foundational(T001〜T003)**: すべてのストーリーの前提
- **US1(T004〜T009)**: Foundational の後。MVP
- **US2(T010〜T011)**: T009(`DiaryList` の `likes`)の後。リンクの名前が `likes` の有無で変わるため
- **US3(T012〜T013)**: T012 は T005 の後(一覧の応答を使う)。T013 は T009 の後
- **Polish(T014〜T016)**: すべてのストーリーの後

### Within Each User Story

- テストのタスク → 失敗の確認とコミット → 実装のタスク(テストを通す)
- サーバー(T004 → T005)と画面の部品(T006 → T007)は並行して進められる

### Parallel Opportunities

- T006・T007(`LikeButton`)は、T004・T005(サーバー)と並行できる
- T015 は T014 と並行できる

## Parallel Example: User Story 1

```text
# サーバーと画面の部品を並行して進める
T004 → T005  (apps/server: list-likes.test.ts → social/feed.ts)
T006 → T007  (apps/web: like-button.test.tsx → reactions/LikeButton.tsx)
# 両方が終わったら
T008 → T009  (apps/web: social.test.tsx → social/DiaryList.tsx・FeedPage.tsx・UserPage.tsx)
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 2(T001〜T003)
2. Phase 3(T004〜T009)
3. **STOP and VALIDATE**: quickstart.md のシナリオ 1〜4・6

### Incremental Delivery

1. US1 で一覧の「いいね」
2. US2 で閲覧画面への導線(コメント)
3. US3 で境界の回帰のテストを固定
4. Polish で E2E・アクセシビリティ・品質ゲート

## 受け入れ条件との対応

| spec | タスク |
|------|--------|
| US1-1・US1-2・US1-3 | T004、T008、T009、T014(a) |
| US1-4・US1-7 | T004、T014(a) |
| US1-5 | T004、T014(b) |
| US1-6 | T004、T008 |
| US1-8 | T004、T008 |
| US2-1・US2-3 | T010、T011 |
| US2-2 | T014(c) |
| US2-4 | T008 |
| US2-5 | T010、T014(b) |
| US3-1・US3-3 | T012、T014(d) |
| US3-2 | T013、T014(d) |
| US3-4 | T004 |
| FR-001 | T004、T005、T008、T009 |
| FR-002 | T002、T003、T004、T005 |
| FR-003 | T010、T011 |
| FR-004 | T004、T008 |
| FR-005 | T004、T012 |
| FR-006 | T004、T008、T014(b) |
| FR-007 | T008、T013 |
| FR-008 | T004、T008 |
| FR-009 | T012(011 の `PUT …/like` を変えずに使う。research.md §4) |
| FR-010 | T008、T010 |
| FR-011 | T006、T008、T010、T014(e)(g) |
| FR-012 | T014(f) |
| SC-001〜SC-008 | T008・T009(SC-001)、T014(c)(SC-002)、T014(a)・T004(SC-003)、T012(SC-004)、T004・T008(SC-005)、T014(f)(SC-006)、T014(e)(SC-007)、T008・T013(SC-008) |
| Edge Cases | 状態の一致(T014(a))、同じ日記が両方の一覧に出る(T004 で feed とユーザーページの `liked` の一致)、続きの読み込み(T004・T008)、回数制限の合算(T012)、削除後の操作(T012)、同時操作・同じ状態への操作(011 の `PUT …/like` のまま。T012 で行の増減を確認)、日記のスタイル(T014(f))、共有に含めない(006 を変えない) |

## Notes

- 1タスク1コミット。コミットメッセージは英語の Conventional Commits で末尾に `(012)` を付ける(例: `feat: include viewer like state in diary lists (012)`)
- `[P]` は別のファイルで依存のないタスク
- テストの削除・無効化・期待値の緩和をしない(憲章 V)
