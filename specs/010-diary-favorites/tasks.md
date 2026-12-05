---

description: "日記のお気に入り登録・お気に入り一覧・カレンダーの星マークの実装タスク"
---

# Tasks: 日記のお気に入り登録・お気に入り一覧・カレンダーの星マーク

**Input**: Design documents from `/specs/010-diary-favorites/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, contracts/export-format.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所(テストの補助・フィクスチャを含む)の追従は同じタスクに入れている。

**計画で済んでいること**: ADR-0012(`docs/adr/0012-diary-favorites.md`)は計画の段階で作成済み。依存関係の追加・DDL の変更・マイグレーションファイルの追加はない。

**既存のテストの変更(憲章 V の記録)**: 契約の変更に合わせて、次の既存テストの期待値を変える。期待値は緩めず、新しい項目を厳密に加える。理由はコミットメッセージにも書く。
- `apps/server/tests/integration/diary-update.test.ts`・`diary-style-migration.test.ts`: 編集後に復号した保存 JSON の厳密な比較に `favorite: 0` が加わるため(T004。実装の途中で見つかった追加)。
- `apps/server/tests/integration/diary-style-storage.test.ts`: 保存する JSON に `favorite: 0` が加わり、読み込みの関数が `readStored`(`{ content, favorite }`)になるため(T003)。
- `apps/server/tests/integration/diary-style-migration.test.ts`: カレンダーの応答の厳密な比較に `favoriteDates: []` が加わるため(T018 と同じ理由。実装の途中で見つかった追加)。
- `apps/server/tests/integration/calendar.test.ts`: 応答に `favoriteDates` が加わるため(T018)。
- `Diary` を厳密に比べている既存のテスト(サーバーの結合、Web のフィクスチャ `apps/web/tests/helpers.ts`): `favorite` が加わるため(T006)。
- `apps/web/tests/import.test.ts`: 対応していない版の例を 3 から 4 に変える(3 が対応する版になるため。T027)。
- `apps/server/tests/integration/export.test.ts`: `schemaVersion` が 3 になり、各日記に `favorite` が加わるため(T026)。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US5)
- パスはリポジトリのルートからの相対パス(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)
- `e2e/diary-favorites.spec.ts`、`apps/server/tests/integration/favorites.test.ts` は複数のタスクで追記する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: なし。依存関係・設定・DDL の変更はない(plan.md の Technical Context)。ADR-0012 は作成済み。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのユーザーストーリーが使う、印の検証スキーマ・保存形式・応答の型

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない

- [x] T001 [P] 印の検証スキーマのテストを `packages/shared/tests/schemas.test.ts` に追加し、失敗を確かめる(data-model.md の「共有の型」)。
  - `favoriteBodySchema`: `{ favorite: true }`・`{ favorite: false }` は通る。`{}`、`{ favorite: 'true' }`、`{ favorite: 1 }`、`{ favorite: null }`、`{ favorite: true, extra: 1 }` は失敗
  - `favoriteFormSchema`: `'true'`・`'false'`・`undefined` は通る。`'1'`、`'TRUE'`、`''`、`'yes'` は失敗
- [x] T002 `packages/shared/src/schemas.ts` に `favoriteBodySchema`(`z.strictObject`)と `favoriteFormSchema` を追加し、`packages/shared/src/index.ts` から公開して T001 を通す
- [x] T003 保存形式の結合テストを新しいファイル `apps/server/tests/integration/favorite-storage.test.ts` に書き、失敗を確かめる(data-model.md の「content_enc の中身」、research.md §1〜§3、plan.md T1・T2)。あわせて `apps/server/tests/integration/diary-style-storage.test.ts` を `readStored` の形(`{ content, favorite: false }`)と、復号した JSON の `favorite: 0` に合わせる(理由は冒頭の記録)。
  - リポジトリの関数で `picture`・`text`・`line` を `favorite` の `false` / `true` で保存し、`readStored` が `{ content, favorite }` を返す。復号した JSON の `favorite` が `0` / `1`(数値)で、キーが必ずある
  - 同じ内容で `favorite` だけが違う2行の `content_enc` の長さが等しい(T2)
  - 行の平文の列(`diary_date` 以外)に印を表す値がない。`content_enc` に平文の `"favorite"` の文字列が現れない(T1)
  - 010 より前の JSON(`{ style, body, weather }`)と 008 より前の JSON(`{ body, weather }`)を既存の暗号化の方法(`aad('diary.content', id)`)で直接入れた行が `favorite: false` で読め、読み込みの前後で `content_enc` のバイト列が変わらない(FR-011、research.md §3)
  - `favorite` が `true`、`"1"`、`null`、`2` の JSON、`style` なしで `favorite` ありの JSON は、内容を含まない固定のメッセージの例外になる(憲章 VIII)
- [x] T004 `apps/server/src/diaries/repository.ts` で `readContent` を `readStored`(`StoredDiary = { content, favorite }`)に置き換え、旧形式と `favorite` の解釈をこの1箇所にまとめる。`seal`・`insertDiary`・`updateDiary` に `favorite: boolean` を加え、`0` / `1` で必ず書き込む。呼び出し側(`apps/server/src/diaries/routes.ts`、`service.ts`、`export.ts`、`apps/server/src/social/feed.ts`、`apps/server/src/platform/db/verify-restore.ts` で内容を読む箇所があれば)を追従させ、作成は `false`、編集は保存済みの `favorite` を引き継ぐ。T003 を通す(応答の形はまだ変えない)
- [x] T005 [P] 応答の `favorite` のテストを `apps/server/tests/integration/diary-create.test.ts`(201 の `favorite: false`)、`apps/server/tests/integration/diary-update.test.ts`(200 の `favorite: false`)、`apps/server/tests/integration/feed.test.ts`(一覧の各項目に `favorite` がある)に追加し、失敗を確かめる(contracts/api.md の「共通」)
- [x] T006 `packages/shared/src/api.ts` の `Diary` に `favorite: boolean` を加え、`apps/server/src/diaries/repository.ts` の `toDiary(row, stored, author)` で `stored.favorite` を写す(印を外に出す唯一の場所。research.md §5)。型の追従として、Web のフィクスチャ `apps/web/tests/helpers.ts` と、`Diary` を作っている既存のテストに `favorite: false` を加える(理由は冒頭の記録)。T005 を通す

**Checkpoint**: 印を暗号化して保存・読み込みでき、既存データは `favorite: false` で読め、`Diary` 応答に `favorite` が入る

---

## Phase 3: User Story 1 - 自分の日記をお気に入りに登録・解除する (Priority: P1) 🎯 MVP

**Goal**: 自分の日記の閲覧画面で、確認なしにお気に入りを登録・解除でき、状態が保存される

**Independent Test**: 自分の日記を開いて登録し、開き直しても登録済みと表示され、もう一度押すと解除される(spec US1)

### Tests for User Story 1 ⚠️

- [x] T007 [US1] 登録・解除の結合テストを新しいファイル `apps/server/tests/integration/favorites.test.ts` に書き、`apps/server/tests/integration/log-safety.test.ts` と `apps/server/tests/integration/security-headers.test.ts` にケースを追加して、失敗を確かめる(contracts/api.md の `PUT …/favorite`、research.md §4・§7、plan.md T3・T6・T9・T10・T13・T15)。
  - `PUT /api/v1/me/diaries/:date/favorite` に `{ favorite: true }` → 200 `{ favorite: true }`。`GET /users/:handle/diaries/:date` の `favorite` が `true`。`false` で解除 → `false`(US1-1〜3)
  - 冪等: 登録済みを登録・未登録を解除しても 200 で結果の状態。そのとき `updated_at`・`content_enc` が変わらない
  - 状態が変わったとき(登録・解除の両方)、`content_enc` は封印し直されて変わるが、**`updated_at` は変わらない**。絵日記の `imageUrl`(`?v=` を含む)が、登録・解除の前後で `GET /users/:handle/diaries/:date` の応答上も同じ(T3、監査 H1、FR-007)。比較のため、編集では `updated_at` と `imageUrl` が変わることも確かめる。絵日記の画像のバイト列(閲覧用の画像のエンドポイント)と本文・天気・スタイルは元と同じ。3スタイルすべてで登録できる(US1-7)
  - 008 より前の形式の行(T003 と同じ方法で直接入れる)を登録すると、現在の形式で封印し直され、内容・画像が元と一致する
  - 本文の検証: `{}`、`{ favorite: 'true' }`、余分なキー → 422 `favorite` / `invalid`。存在しない日付・削除済みの日付・不正な形式の日付 → 404 で、3つの応答の状態コード・本文・`content-type` が同一。B が「A の日記がある日付で、B の日記がない日付」に PUT → 同じ 404 で、A の印は変わらない(T6、T9、FR-003a)
  - 状態コードとヘッダーが、登録と解除で同じ(印の値で変わらない。T6)
  - 未ログイン → 401。Origin が違う → 403(`security-headers.test.ts`、T15)
  - 編集で印が保たれる: お気に入りの日記を `PUT /me/diaries/:date` で本文の変更・スタイルの変更(絵日記 → テキスト日記、`discardImage=true`)をしても `favorite: true`(FR-008)。公開設定の変更でも変わらない
  - 競合: 同じ日記に対して「編集」と「登録」を `Promise.all` で同時に送ることを 20 回繰り返し、毎回、編集の本文と登録の印の両方が残っている(T10、research.md §4)
  - 同時の登録と解除: 同じ日記に `{ favorite: true }` と `{ favorite: false }` を `Promise.all` で同時に送ることを 20 回繰り返し、毎回どちらも 200(エラーにならない)、最終状態(`GET` の `favorite`)が `true` か `false` のどちらかで、本文・天気・スタイル・画像のバイト列が元と同じ(spec の Edge Cases「最後の操作の結果になる」、監査 L1)
  - `log-safety.test.ts`: 登録・解除(成功・422・404)で、ログに本文・印の値(`"favorite"` の文字列)が出ない(T13)
- [x] T008 [P] [US1] 画面の単体テストを新しいファイル `apps/web/tests/favorite-toggle.test.tsx` に書き、`apps/web/tests/diary-view.test.tsx` に追加して、失敗を確かめる(contracts/ui.md の `FavoriteToggle`・`FavoriteStar`)。
  - 本人の日記では `aria-pressed` のボタン(名前「お気に入り」)が出る。他人の日記では出ない(US1-6)
  - 押すと `PUT /api/v1/me/diaries/<日付>/favorite` に `{ favorite: true }` を送り、送信中は無効。成功の応答の後に `aria-pressed="true"`・「★ お気に入り」と見出しの星マーク(`role="img"`、名前「お気に入り」)になる
  - 失敗(`ApiError` の 500、通信の切断)では表示が変わらず、エラーが表示される(楽観的な更新をしない。US1-5)
  - `me.visibility === 'public'` のときだけ注意書き「公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。」があり、ボタンの `aria-describedby` で結ばれている(FR-013b、US1-8)
  - `favorite: false` の日記では星マークの要素が描画されない
- [x] T009 [US1] E2E を新しいファイル `e2e/diary-favorites.spec.ts` に書き、失敗を確かめる: 自分の日記をキーボードだけ(Tab・Enter / Space)で登録し、再読み込みしても登録済み、解除できる。オフラインで押すと失敗が表示され表示が変わらない(US1-1〜5、SC-001、SC-007)

### Implementation for User Story 1

- [x] T010 [US1] サーバーの登録・解除を実装し T007 を通す。`apps/server/src/diaries/repository.ts` に `withLockedDiary`(`deps.db.transaction` と `.for('update')`、行がなければ `errors.notFound()`)を加え、`updateDiary` がトランザクションと `{ touchUpdatedAt }` を受け取れるようにする(編集は `true`、登録・解除は `false`。research.md §4)。`apps/server/src/diaries/service.ts` に `setFavorite(deps, userId, date, favorite)`(状態が同じなら書き込まない。絵日記は `readImage` の結果を渡して封印し直す)を加え、`updateDiaryFromForm` を `withLockedDiary` の中で読み込み・検証・書き込みするように変える(画像の `processImage` はロックの前)。`apps/server/src/diaries/routes.ts` に `PUT /me/diaries/:date/favorite`(本文の検証 → 日付の検証 → 本人の行、の順。research.md §7)を加える
- [x] T011 [US1] Web の部品を実装し T008・T009 を通す。新しいファイル `apps/web/src/features/diary/FavoriteStar.tsx`・`apps/web/src/features/diary/FavoriteToggle.tsx` を作り、`apps/web/src/features/diary/DiaryView.tsx` の `DiaryCard` の見出しに `FavoriteStar`、本人の操作の行に `FavoriteToggle` を置く(成功時に閲覧画面の `diary` の `favorite` を更新)。`apps/web/src/styles.css` に星と切り替えボタンのスタイル(360px で横スクロールなし)を加える

**Checkpoint**: US1 が単独で動く(MVP)

---

## Phase 4: User Story 2 - お気に入り一覧で読み返す (Priority: P2)

**Goal**: 共通メニューの「お気に入り」から、本人のお気に入りの日記だけを日付の新しい順に読み返せる

**Independent Test**: 3件のうち2件を登録し、お気に入り画面にその2件だけが新しい順に表示され、選ぶと閲覧画面が開く(spec US2)

### Tests for User Story 2 ⚠️

- [x] T012 [US2] お気に入り一覧の結合テストを `apps/server/tests/integration/favorites.test.ts` に追加し、`apps/server/tests/integration/account-delete.test.ts`・`apps/server/tests/integration/log-safety.test.ts` にケースを追加して、失敗を確かめる(contracts/api.md の `GET /me/favorites`、research.md §6、plan.md T4)。
  - `GET /api/v1/me/favorites` が本人のお気に入りの日記だけを `(date DESC)` で返し、各項目が `favorite: true`。お気に入りでない日記・他の利用者(相手を承認済みでフォローしていても)のお気に入りが入らない(SC-002)
  - 走査の区切り(100件)をまたぐ: リポジトリの関数で日記を 230 件作り、お気に入りを古い側に散らばらせて、`limit=2` でカーソルをたどると漏れ・重複なく全件が順に返り、最後の `nextCursor` が `null`
  - お気に入りがない → `{ items: [], nextCursor: null }`。不正なカーソル → 422 `cursor` / `invalid`。`limit=51` → 422。未ログイン → 401
  - 応答のキーが `items` と `nextCursor` だけ(件数・合計がない。T4)
  - 解除・削除した日記が一覧から消える(US2-4、US2-5)
  - `account-delete.test.ts`: 退会後に、退会した利用者の日記の行(印を含む)が残らない(FR-009)
  - `apps/server/tests/integration/log-safety.test.ts`: `GET /me/favorites`(成功・不正なカーソルの 422・読み込みの失敗)で、ログに本文・印の値(`"favorite"` の文字列)・お気に入りの日付が出ない(FR-014、plan.md T13、監査 M1)
- [x] T013 [P] [US2] 画面の単体テストを新しいファイル `apps/web/tests/favorites-page.test.tsx` に書き、`apps/web/tests/app-shell.test.tsx`・`apps/web/tests/social.test.tsx` に追加して、失敗を確かめる(contracts/ui.md の「お気に入り画面」「共通メニュー」)。
  - 共通メニューに「お気に入り」(`/favorites`)がある
  - `/favorites` が `/me/favorites` を読み、各日記を `DiaryCard` で表示し、「この日記を開く」のリンクが `/users/<handle>/diaries/<日付>` を指す
  - 空のとき、空の文言が出る。読み込みの失敗ではエラーが出て、空の文言が出ない(US2-3、US2-7)
  - `DiaryList` の `linkToView` を指定しない画面(みんなの日記・ユーザーページ)には「この日記を開く」が出ない
- [x] T014 [US2] E2E を `e2e/diary-favorites.spec.ts` に追加し、失敗を確かめる: 3件のうち2件を登録し、**キーボードだけ**(マウス・`page.click`・`page.goto('/favorites')` を使わず、`Tab`・`Enter` のみ)で、共通メニューの「お気に入り」にフォーカスして開き、2件だけが新しい順に表示されること、「この日記を開く」にフォーカスして `Enter` で閲覧画面へ移ること、閲覧画面の切り替えボタンで解除して(`Space`)お気に入り画面に戻ると消えることを確かめる(SC-007、監査 M2)。未ログインで `/favorites` を開くとログイン画面(US2-1〜6)

### Implementation for User Story 2

- [x] T015 [US2] サーバーのお気に入り一覧を実装し T012 を通す。`apps/server/src/social/feed.ts` の `querySchema`・`encodeCursor`・`decodeCursor` を新しいファイル `apps/server/src/diaries/cursor.ts` へ移して両方から使い(`/feed` の動作は変えない。既存の `feed.test.ts` が通ること)、新しいファイル `apps/server/src/diaries/favorites.ts` に `GET /me/favorites`(本人の日記を `diaryListColumns` で 100 件ずつ新しい順に読み、`readStored` で絞り込む)を実装し、`apps/server/src/app.ts` に登録する
- [x] T016 [US2] Web のお気に入り画面を実装し T013・T014 を通す。`apps/web/src/features/social/DiaryList.tsx` に任意の `linkToView` を加え、新しいファイル `apps/web/src/features/favorites/FavoritesPage.tsx` を作り、`apps/web/src/routes.tsx` に `/favorites`、`apps/web/src/components/Layout.tsx` のメニューに「お気に入り」(カレンダーの次)を加える

**Checkpoint**: US1・US2 がそれぞれ単独で動く

---

## Phase 5: User Story 3 - カレンダーでお気に入りの日を見分ける (Priority: P2)

**Goal**: カレンダーのお気に入りの日に星マークが付き、読み上げでも分かる

**Independent Test**: ある月の3件のうち1件を登録し、その日付だけに星マークが付き、ほかの2件は日記がある日として表示される(spec US3)

### Tests for User Story 3 ⚠️

- [x] T017 [P] [US3] カレンダーの Web の単体テストを `apps/web/tests/calendar.test.tsx` に追加し、失敗を確かめる(contracts/ui.md の「カレンダー」): `favoriteDates` の日のリンクに `★` とクラス `favorite`、`aria-label` が「… 絵日記あり お気に入り」。ほかの日記の日は従来どおり。月の移動で読み込み直した `favoriteDates` が反映される
- [x] T018 [US3] カレンダーの結合テストを `apps/server/tests/integration/calendar.test.ts` に追加し、既存の期待値に `favoriteDates: []` を加えて(理由は冒頭の記録)、失敗を確かめる: 登録した日付だけが `favoriteDates` に古い順で入り、`dates` の部分集合。解除で消え、`dates` には残る。ほかの利用者のお気に入りが入らない(SC-003、plan.md T5)。あわせて `apps/server/tests/integration/log-safety.test.ts` に、`GET /me/diaries?month=`(成功・不正な月の 422)でログに本文・印の値・`favoriteDates` の日付が出ないケースを追加する(FR-014、plan.md T13、監査 M1)
- [x] T019 [US3] E2E を `e2e/diary-favorites.spec.ts`(または既存の `e2e/calendar.spec.ts`)に追加し、失敗を確かめる: 星マークの日付を選ぶと閲覧画面。360px で横スクロールなし(US3-2、US3-6、SC-006)

### Implementation for User Story 3

- [x] T020 [US3] `packages/shared/src/api.ts` に `CalendarMonth` を加え、`apps/server/src/diaries/routes.ts` の `GET /me/diaries` で、その月の行を `diaryListColumns` で読み `readStored` で `favoriteDates` を求めて返し、T018 を通す
- [x] T021 [US3] `apps/web/src/features/calendar/CalendarPage.tsx` で `CalendarMonth` を読み、`DayCell` に星マークとラベルを加え、`apps/web/src/styles.css` に星の配置(セルの幅を広げない)を加えて T017・T019 を通す

**Checkpoint**: US1〜US3 がそれぞれ単独で動く

---

## Phase 6: User Story 4 - フォロワーが公開中の日記の星マークを見る (Priority: P3)

**Goal**: 公開中の利用者の承認済みフォロワーにだけ、閲覧できる日記1件ごとの星マークを見せ、件数・一覧・日付の集約は渡さない

**Independent Test**: A のお気に入りの日記に、承認済みフォロワー B の一覧・A のページ・閲覧画面で星マークが付き、未承認の利用者や A の非公開後には何も見えない(spec US4)

### Tests for User Story 4 ⚠️

- [x] T022 [US4] 閲覧条件の結合テストを新しいファイル `apps/server/tests/integration/favorite-visibility.test.ts` に書き、失敗するケースがないか確かめる(research.md §5、plan.md T4〜T8)。T006 で印は既存の閲覧経路に乗っているため、このテストは FR-013・FR-013a の固定(回帰の防止)が主目的である。失敗するケースがあれば T023 で実装を直す。
  - A(公開)のお気に入りの日記・お気に入りでない日記が、承認済みフォロワー B の `/feed`・`/users/a/diaries`・`/users/a/diaries/:date` で `favorite: true` / `false`(US4-1、US4-2、SC-004)
  - 承認待ちの C、A が B をブロック、B が A をブロック、A が非公開に切り替え、B のフォローを A が削除、A の退会: それぞれの直後の要求で、A の日記と印が 404 / 一覧に出ない(US4-5、US4-6、T7)。未ログイン → 401
  - B の `/me/favorites`・`/me/diaries?month=` に A の日記・日付が入らない(US4-7、T4、T5)
  - 本人以外が呼べる応答のキーが契約どおり: `DiaryPage` は `items`・`nextCursor` だけ、`Diary` のキーは 008 のキーと `favorite` だけ(件数・合計・集約がない)
  - A の閲覧できない日記(存在しない日付)と、閲覧できない相手の日記(非公開)の 404 の本文が同一(T6)
  - A が絵日記を登録・解除しても、B が `/feed`・`/users/a/diaries`・`/users/a/diaries/:date` で受け取る `imageUrl`(`?v=` を含む)が前後で同じ。変わるのは `favorite` だけ(T3、監査 H1)
  - A が非公開の間に日記を登録し、公開に戻すと、B の次の要求で `favorite: true` が見える(spec の Edge Cases、監査 L2)
- [x] T023 [P] [US4] Web の単体テストを `apps/web/tests/social.test.tsx` と `apps/web/tests/diary-view.test.tsx` に追加し、`apps/web/tests/share-content.test.ts` に型のテスト(`// @ts-expect-error` で `buildShareText` などに `favorite` を含む値を渡す)を追加して、失敗を確かめる: フォロワーの一覧・閲覧画面で、相手のお気に入りに星マークがあり、切り替えボタンはない(US4-3)。共有の内容に印が入らない(T14)
- [x] T024 [US4] E2E を `e2e/diary-favorites.spec.ts` に追加し、失敗を確かめる: A が公開・B を承認、B の画面で星マーク。A が解除 → B の再読み込みで消える。A が非公開 → B から A の日記が見えない(US4-1、US4-4、US4-5)

### Implementation for User Story 4

- [x] T025 [US4] `apps/web/src/features/share/share-content.ts` の `ShareFields` に `favorite?: never` を加え、T022〜T024 で失敗したケースがあれば、閲覧条件(`viewableOwnerCondition`)を変えずに印の経路を直して通す。印のための別の閲覧判定を加えない(憲章 VII)

**Checkpoint**: US1〜US4 がそれぞれ単独で動く

---

## Phase 7: User Story 5 - お気に入りを含めてエクスポート・インポートする (Priority: P3)

**Goal**: エクスポートに印を含め、同じ形式と旧形式から取り込める

**Independent Test**: お気に入りを含む日記をエクスポートし、別のアカウントにインポートして、お気に入りが一致する(spec US5)

### Tests for User Story 5 ⚠️

- [x] T026 [US5] サーバーの結合テストを `apps/server/tests/integration/export.test.ts`(`schemaVersion: 3`、各日記に `favorite`。既存の期待値の変更の理由は冒頭の記録)、`apps/server/tests/integration/diary-create.test.ts`(`favorite=true` で作成すると `favorite: true`。`'yes'`・ファイル → 422 `favorite` / `invalid`。409 の既存の日付では既存の日記の印が変わらない)、`apps/server/tests/integration/favorite-storage.test.ts`(010 より前・008 より前の行がエクスポートで `favorite: false`)に追加し、失敗を確かめる(contracts/export-format.md、FR-010)
- [x] T027 [P] [US5] インポートの単体テストを `apps/web/tests/import.test.ts` に追加し、失敗を確かめる: schemaVersion 3 で `favorite: true` の日記は `FormData` に `favorite=true`、`false` は `favorite=false`。1・2 のファイルは `favorite` を送らない。3 で `favorite` がない・`"true"`・`1`・`null` の日記は取り込まず「お気に入りの値が正しくありません」、残りは続ける。schemaVersion 4 は何も取り込まない(US5-1〜3、T11、T12)

- [x] T028 [US5] E2E を `e2e/diary-favorites.spec.ts` に追加し、失敗を確かめる: エクスポート → 別の利用者でインポート → お気に入り画面とカレンダーで一致(US5-1、SC-005)

### Implementation for User Story 5

- [x] T029 [US5] `apps/server/src/diaries/export.ts` を `schemaVersion` 3(各日記に `favorite`)にし、`apps/server/src/diaries/service.ts` の作成で `favoriteFormSchema` を検証してほかの項目のエラーと一緒に返し、`insertDiary` に渡して T026 を通す
- [x] T030 [US5] `apps/web/src/features/profile/import.ts` に schemaVersion 3 の manifest のスキーマと `favorite` の日記ごとの検証を加え、作成の要求に `favorite` を入れて T027・T028 を通す
- [x] T031 [US5] 公開仕様 `docs/export-format.md` を contracts/export-format.md のとおり schemaVersion 3 に改訂する(2・1 の節は残す。文書のみ)

**Checkpoint**: すべてのユーザーストーリーが単独で動く

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T032 [P] `e2e/accessibility.spec.ts` に、お気に入り画面、星マーク付きのカレンダー、切り替えボタンと注意書きのある閲覧画面、フォロワーの星付きの一覧を加え、axe の違反がないこと、360px で横スクロールがないことを確かめる(SC-006、SC-007、WCAG 2.1 AA)
- [x] T033 [P] プライバシーの説明 `apps/web/src/features/legal/PrivacyPage.tsx` の公開範囲の節に「公開中は、承認済みのフォロワーにお気に入りの星マークも表示されます。お気に入りの一覧や件数はフォロワーに表示されません。」、共有の節に「お気に入りの印は共有の内容に含めません。」を加え、`apps/web/tests/privacy.test.tsx` に文言の確認を先に追加する(憲章 III の趣旨。FR-013b の補足)
- [x] T034 quickstart.md の §2(既存データでの確認)・§3〜§6 を手動で実行し、`npm run verify`・`npm run verify:encryption` が通ることを確かめ、結果を ADR-0012 の「実装結果」節に記録する(決定を変えた点があれば新しい ADR にする)。§6 の計測(日記 3,650 件で `GET /me/favorites` の最初のページの応答時間)も記録する。目標の 1 秒は見積もり(plan.md の Performance Goals)であり、超えた場合は合否ではなく ADR-0012 の見直しの材料として Spec Lead に報告する(監査 L3)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 2(Foundational)**: すぐ始められる。すべてのユーザーストーリーの前提
- **US1(Phase 3)**: Phase 2 の後。MVP
- **US2(Phase 4)**・**US3(Phase 5)**: Phase 2 の後に始められるが、印を付ける手段として US1 の API(T010)を結合テスト・E2E で使うため、T010 の後に進める
- **US4(Phase 6)**: T006(印が `Diary` に乗る)と T010(印を付ける API)の後。画面のテストは T011 の後
- **US5(Phase 7)**: Phase 2 の後。E2E(T028)は US2・US3 の画面の後
- **Polish(Phase 8)**: すべてのストーリーの後

### Within Each User Story

- テストを書いて失敗を確かめてから実装する(憲章 V)
- サーバー → Web の順。同じファイルのタスクは順に行う

### Parallel Opportunities

- T001 と T003 は別のパッケージで並行できる
- 各ストーリーの Web の単体テスト([P])は、同じストーリーのサーバーのテスト・実装と並行できる
- US3 と US5 のサーバー側は、US2 と並行できる(別のファイル)。ただし `apps/server/src/diaries/routes.ts`・`service.ts` を触るタスク(T010、T020、T029)は順に行う

## Parallel Example: User Story 1

```text
並行: T007(apps/server/tests/integration/favorites.test.ts ほか)と T008(apps/web/tests/favorite-toggle.test.tsx ほか)
順に: T009(E2E)→ T010(サーバー)→ T011(Web)
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 2(T001〜T006)
2. Phase 3(T007〜T011)
3. 止めて US1 を単独で確かめる(quickstart §3 の 1〜4)

### Incremental Delivery

1. US1 → US2(一覧)→ US3(カレンダー)→ US4(フォロワー)→ US5(エクスポート)
2. 各ストーリーの後に `npm run verify` を通してから push する(品質ゲート)

## 受け入れ条件とタスクの対応

| spec | タスク |
|---|---|
| US1-1〜3、FR-001、FR-002 | T007、T010、T008、T011、T009 |
| US1-4、FR-003、SC-007 | T008、T009、T011、T032 |
| US1-5、FR-015 | T008、T009、T011 |
| US1-6、FR-003a | T007、T008、T023 |
| US1-7 | T007 |
| US1-8、FR-013b | T008、T011、T033 |
| US2-1〜7、FR-004、FR-005、SC-002 | T012〜T016 |
| US3-1〜6、FR-006、FR-007、SC-003、SC-006 | T017〜T021、T032 |
| US4-1〜7、FR-013、FR-013a、SC-004 | T022〜T025、T007(他人の日記の操作) |
| US5-1〜3、FR-010、SC-005 | T026〜T031 |
| FR-008(編集・スタイル・公開設定で保つ) | T007、T010 |
| FR-009(削除・退会) | T012 |
| FR-011(既存データ) | T003、T004、T007、T026、T034 |
| FR-012(暗号化) | T003、T004、T034 |
| FR-014(本人に限る、ログ) | T007、T012 |
| Edge Cases(同時操作・冪等・存在の推測・接続の切断・公開の切り替え・再読み込み) | T007、T009、T022、T024 |
