---

description: "絵日記の下書き(公開しない保存と、続きからの記入)の実装タスク"
---

# Tasks: 絵日記の下書き(公開しない保存と、続きからの記入)

**Input**: Design documents from `/specs/057-diary-drafts/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, contracts/export-format.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所(テストの補助・フィクスチャを含む)の追従は同じタスクに入れる。

**計画で済んでいること**: ADR-0030(`docs/adr/0030-diary-draft-status.md`)は計画の段階で作成済み。依存関係の追加・DDL の変更・マイグレーションファイルの追加はない。

**本人以外からの除外をまとめた理由**: SC-001 の「本人以外の経路が 0 件」は US1 の中心で、経路ごとに分けると規則が散らばる。第2段の規則と走査の関数(Phase 2)を先に作り、US1 で全経路をその関数に置き換える。

**既存のテストの変更(憲章 V の記録)**: 契約の変更に合わせて、次の既存テストの期待値を変える。期待値は緩めず、新しい項目を厳密に加える。理由はコミットメッセージにも書く。
- 書き込み後に復号した保存 JSON を厳密に比べるテスト(`diary-style-storage.test.ts`・`favorite-storage.test.ts`・`tag-storage.test.ts`・`diary-update.test.ts`・`diary-style-migration.test.ts`): `draft: 0` が加わり、`readStored` の戻り値に `draft` が加わるため(T004)。
- `Diary` を厳密に比べている既存のテスト(サーバーの結合、Web のフィクスチャ `apps/web/tests/helpers.ts`): `draft` が加わるため(T006)。
- `apps/server/tests/integration/export.test.ts`: `schemaVersion` が 7 になり、各日記に `draft` が加わるため(T029)。
- `apps/web/tests/import.test.ts`: 対応していない版の例を 7 から 8 に変える(7 が対応する版になるため。T030)。
- `apps/web/tests/diary-editor.test.tsx` の案内の文言(「書きかけの絵日記があります」→「書きかけ・下書きの絵日記があります」): 案内が下書きも示すようになるため(T020)。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US4)
- パスはリポジトリのルートからの相対パス
- `e2e/diary-drafts.spec.ts`・`apps/server/tests/integration/draft-save.test.ts`・`apps/web/tests/diary-editor.test.tsx` は複数のタスクで追記する。同じファイルのタスクは並行させない

---

## Phase 1: Setup(共有の規則)

**Purpose**: サーバーと画面が共有する下書きの規則を1箇所に置く

- [x] T001 [P] 下書きの規則の単体テストを新しいファイル `packages/shared/tests/draft.test.ts` に書き、失敗を確かめる(data-model.md §1「保存時の判定」、research.md §6)。
  - `draftContentSchema`: 絵日記・テキスト日記で空の文章・天気なしを受け付ける。1 行日記の改行・上限超過(400 / 50 書記素)は公開済みと同じコードで拒む
  - 空の判定 `isEmptyDraftInput({ hasImage, body, weather, tags })`: 画像なし・空白だけの文章・天気なし・タグ 0 個のときだけ真
  - `draftFormSchema`: `'true'` / `'false'` / 省略を受け付け、ほかの文字列は拒む
- [x] T002 `packages/shared/src/schemas.ts` に `draftContentSchema`・`isEmptyDraftInput`・`draftFormSchema` を加え、`packages/shared/src/index.ts` から公開して T001 を通す

---

## Phase 2: Foundational(保存形式・移行・閲覧条件の第2段)

**Purpose**: すべてのストーリーの前提。状態の保存と読み込み、既存データの移行、本人以外から除く規則と走査の関数

**⚠️ CRITICAL**: このフェーズが終わるまで、ストーリーの作業を始めない

- [x] T003 保存形式と移行の結合テストを新しいファイル `apps/server/tests/integration/draft-migration.test.ts` に書き、既存の保存形式のテストに `draft` を加えて、失敗を確かめる(research.md §2、data-model.md §1、plan.md T10・T15)。
  - 008 より前(`{ body, weather }`)・010〜021(`favorite` あり)・022〜056(`tags` あり・`draft` なし)の行を `apps/server/tests/helpers/diaries.ts` で直接書き込み、`readStored` が `draft: false` を返す。読み込みで暗号文のバイト列が変わらない
  - 書き込み後の JSON は必ず `draft: 0` / `1` を持ち、状態だけが違う2行の暗号文の長さが同じ
  - 不正な `draft`(`2`・`true`・`'1'`・`null`、旧形式に `draft`)は例外。メッセージに内容を含まない
  - 下書きの行(`draft: 1`)では、画像のない絵日記スタイルを読み込める。画像のあるテキスト日記は例外
  - お気に入りの登録/解除のあと `draft` が保たれ、既存の形式の行は `draft: 0` で封印し直される
- [x] T004 `apps/server/src/diaries/repository.ts` の `parseStoredJson`・`readStored`・`seal`・`insertDiary`・`updateDiary` に `draft` を加え(`StoredDiary` に `draft`、`DiaryEntry` に下書きの絵日記の画像なしを加える)、`apps/server/src/diaries/service.ts` の `setFavorite` で保存済みの `draft` を引き継ぐ。既存の保存形式のテストの期待値に `draft: 0` を加え(冒頭の記録)、T003 を通す
- [x] T005 閲覧条件の第2段の結合テストを `apps/server/tests/integration/view-policy.test.ts` に追加し、失敗を確かめる(research.md §3、data-model.md §2、plan.md T1・T9)。
  - `isDiaryVisibleTo`: 本人は下書き・公開済みとも真、本人以外は公開済みだけ真
  - `scanViewableDiaries`: 下書きを挟んだ 250 件の行から、`limit` 件ちょうどを順序どおりに返し、走査の区切り(100 件)をまたいでも抜け・重複がない。本人を閲覧者にすると下書きを含む
  - `resolveViewableDiary`: 他人の下書きは、存在しない日付と同じ 404(本文が一致)
  - **番人**: `apps/server/src` の中で `diaries` テーブルを読むファイルの一覧を固定し、一覧にないファイルが読み始めたら失敗する(経路の追加で第2段を通し忘れないため)
- [x] T006 `apps/server/src/social/view-policy.ts` に `isDiaryVisibleTo`・`readDraft`・`scanViewableDiaries`・`resolveReactableDiary` を加え、`resolveViewableDiary` で第2段を確かめる。`packages/shared/src/api.ts` の `Diary` を `PublishedDiary | DraftDiary`(`draft` を持つ)にし、`DraftDates` を加え、`toDiary` で `draft` を写す。`Diary` を厳密に比べる既存のテストとフィクスチャ(`apps/web/tests/helpers.ts` を含む)に `draft: false` を加え(冒頭の記録)、T005 を通す

**Checkpoint**: 状態を保存・解釈でき、既存の日記はすべて公開済み。第2段の規則と走査の関数ができた

---

## Phase 3: User Story 1 - 書き途中の絵日記を、だれにも見せずに保存する (Priority: P1) 🎯 MVP

**Goal**: 「下書き保存」で下書きを作れ、本人以外のどの経路にも下書きの内容・存在が出ない

**Independent Test**: 公開設定の A が下書きを保存し、A を承認済みでフォローする B が、フィード・A のノート・カレンダー・検索・閲覧画面の URL のどれからも見られないことを確かめる

### Tests for User Story 1 ⚠️

- [x] T007 [US1] 下書きの作成の結合テストを新しいファイル `apps/server/tests/integration/draft-save.test.ts` に書き、失敗を確かめる(contracts/api.md の `POST /me/diaries`)。
  - `draft='true'` で文章だけの絵日記スタイル(画像・天気なし)→ 201、`draft: true`、`imageUrl: null`、`weather: null`(US1-1、US1-4)
  - 何も入力がない → 422 `{ field: 'content', code: 'empty' }`、何も保存されない(US1-5)
  - 文章の上限超過・1 行日記の改行・未来の日付・不正なタグ → 公開済みと同じ 422(US1-6)
  - `draft='yes'`・ファイル → 422 `{ field: 'draft', code: 'invalid' }`。省略 → 公開済み(既存の動作のまま)
  - その日付に下書きがある日に作成 → 409 `diary-exists`
  - `log-safety.test.ts` に追加: 下書きの作成(成功・422)で、ログに本文・状態が出ない
- [x] T008 [US1] 本人以外の経路の結合テストを新しいファイル `apps/server/tests/integration/draft-visibility.test.ts` に書き、失敗を確かめる(research.md §3 の表、contracts/api.md「本人以外の経路」、plan.md T1〜T6、SC-001)。各経路について、A が 2026-12-31 に下書きを持つ場合の B の応答が、A がその日付に日記を持たない場合の応答と同じであることを比べる。
  - `GET /users/a/diaries/2026-12-31`・`…/image`・`…/likes`・`…/comments` → 404(US1-3)
  - `PUT …/like`・`POST …/comments` → B は 404、A 本人のコメントも 404(FR-005)
  - `GET /feed`(`limit` を下書きの前後にまたがる値にして `nextCursor` も比べる)・`GET /feed?date=2026-12-31`・`GET /users/a/diaries`(US1-2)
  - `GET /feed/notebooks`(A のほかの日記がない場合は表紙が出ない。ある場合は `latestDate` が最新の公開済みの日付)
  - `GET /users/a/notebook`(`?date=2026-12-31` は 404、`hasOlder`・`hasNewer`・`latestDate`)
  - `GET /me/diaries?month=2026-12` の `followingDates` に 2026-12-31 を含まない(US1-2)
  - `POST /search` で下書きの本文の語 → 0 件。A 本人の検索では `draft: true` で見つかる
  - 本人の経路(`/users/a/diaries`・`/users/a/notebook`・`/me/diaries`)では下書きを含み、`draft: true`
  - 非公開設定の A・承認待ち・ブロックの関係でも、今と同じく見えない
- [ ] T009 [P] [US1] 記入画面の下書き保存の単体テストを `apps/web/tests/diary-editor.test.tsx` に追加し、失敗を確かめる(contracts/ui.md §1)。
  - 新規の画面に「下書き保存」(`type="button"`)と「保存する」(`type="submit"`)が出る
  - 文章だけで「下書き保存」→ `POST /me/diaries` に `draft='true'` を送り、必須項目の不足では止めない(US1-4)。成功で書きかけ(新規・編集の両方のキー)を消し、`onSaved` を呼ぶ
  - 何も入力がない → 「何も入力されていないため、下書き保存できません」で送らない(US1-5)。上限超過・未来の日付は「保存する」と同じ文言で止める(US1-6)
  - 送信の失敗(オフライン)→ エラーを示し、入力と書きかけが残る(US1-7)
  - `apps/web/tests/draft-store.test.ts` に追加: その日付の両方のキーを消す関数
- [ ] T010 [P] [US1] 閲覧画面のアイコンの単体テストを `apps/web/tests/own-diary-icons.test.tsx` に追加し、失敗を確かめる: `draft: true` では共有・いいね・コメントのアイコンが出ず、みんなの日記・お気に入り・編集・削除は出る。`draft: false` は今と同じ 7 つ(contracts/ui.md §3、US3-4、FR-007)
- [ ] T011 [US1] E2E を新しいファイル `e2e/diary-drafts.spec.ts` に書き、失敗を確かめる: A がキーボードだけで文章を入力して「下書き保存」→ 閲覧画面。B(承認済みフォロワー)のフィード・A のノート・カレンダー・その日のみんなの日記・検索に出ず、URL の直接指定は見つからない。オフラインでの下書き保存は失敗を示し、再読み込みで入力が残る(US1-1〜US1-3、US1-7)

### Implementation for User Story 1

- [x] T012 [US1] `apps/server/src/diaries/service.ts` の `createDiaryFromForm` に `draft` 欄を加え、下書きでは `draftContentSchema` と `isEmptyDraftInput` で検証する(判定の順序は今のまま)。T007 を通す
- [x] T013 [US1] `apps/server/src/social/feed.ts` の `page`・`followingDiaryDates` を `scanViewableDiaries` に置き換え、T008 のフィード・利用者の画面・その日・カレンダーの項目を通す
- [x] T014 [US1] `apps/server/src/social/notebook.ts` の `coverPage`(所有者ごとの最新の閲覧できる日付・並べ替え・カーソル)・`rowsWhere`・`existsWhere`・`latestDate` を `scanViewableDiaries` に置き換え、T008 のノートの項目を通す。`apps/server/tests/perf/notebook.perf.test.ts` が 500ms 以内のままであることを確かめる
- [x] T015 [US1] `apps/server/src/diaries/search.ts` の走査で `readDraft` と `isDiaryVisibleTo` を適用し、`apps/server/src/reactions/routes.ts` の反応の追加(`PUT …/like`・`POST …/comments`)を `resolveReactableDiary` にして、T008 の残り(検索・反応)と T005 の番人を通す
- [ ] T016 [US1] `apps/web/src/lib/draft-store.ts` に、その日付の新規・編集の両方のキーを消す関数を加え、`apps/web/src/features/diary/DiaryForm.tsx` に「下書き保存」・下書きの検証・`draft='true'` の送信・成功の後の処理を加えて T009 を通す
- [ ] T017 [US1] `apps/web/src/features/diary/OwnDiaryIcons.tsx` で、下書きでは共有・いいね・コメントのアイコンを出さないようにして T010・T011 を通す

**Checkpoint**: US1 が単独で動く(MVP)。下書きを保存でき、本人以外のどこにも出ない

---

## Phase 4: User Story 2 - 「書く」から下書きの続きを書き、公開する (Priority: P1)

**Goal**: 別の端末からでも「書く」で下書きの続きを書け、「保存する」で公開済みになる。公開済みは下書きに戻せない

**Independent Test**: 今日の下書きを保存した後、書きかけのない別のブラウザで「書く」を開くと下書きの内容で開き、「保存する」でフォロワーから見えるようになる

### Tests for User Story 2 ⚠️

- [ ] T018 [US2] 下書きの更新・公開・戻せないことの結合テストを `apps/server/tests/integration/draft-save.test.ts` に追加し、失敗を確かめる(contracts/api.md の `PUT /me/diaries/:date`、plan.md T7・T8)。
  - 下書きに `draft='true'` で文章を書き足す → 下書きのまま更新、B からは 404 のまま(US2-3)
  - 下書きに `draft` 省略で保存 → 公開済み、B から見える。公開の検証は「保存する」と同じ(必須項目の不足は 422)(US2-2)
  - 公開済みに `draft='true'` → 409 `diary-published`、内容・`updated_at`・いいね・コメントが変わらない(FR-015a)
  - 判定の順序: 本人の行なし(404)→ `draft` の不正(422)→ 公開済みへの `draft='true'`(409)→ 内容の検証(422)
  - お気に入りの登録/解除・タグの省略で、下書きの状態が変わらない。下書きの更新と登録を同時に 20 回送り、状態・内容・印が残る
  - 下書きの削除 → 行が消える。退会で下書きが残らない(`account-delete.test.ts` に追加。FR-022、US2-8)
- [ ] T019 [P] [US2] `GET /me/drafts` の結合テストを `apps/server/tests/integration/draft-save.test.ts` に追加し、失敗を確かめる(contracts/api.md): 本人の下書きの日付だけを新しい順に返す、公開済み・他人の下書きを含まない、0 件は `[]`、応答のキーは `dates` だけ、未ログインは 401
- [ ] T020 [P] [US2] 続きから開く・案内の単体テストを `apps/web/tests/diary-editor.test.tsx` に追加し、失敗を確かめる(contracts/ui.md §1、research.md §7)。
  - 開いた日付が `GET /me/drafts` に含まれる → 下書きのスタイル・天気・絵・文章・タグで開き、日付欄は変えられない。「保存する」は `PUT` で `draft` を送らず、「下書き保存」は `PUT` で `draft='true'`(US2-1〜US2-3)
  - 同じ日付の書きかけがある → 書きかけで開く(US2-4、FR-010)
  - ほかの日付の下書きと書きかけ → 「書きかけ・下書きの絵日記があります」に、同じ日付を1つにまとめて新しい順。下書きの日付に「(下書き)」。リンクは `/diaries/new?date=<date>`(US2-5、FR-012)。案内の文言の変更は冒頭に記録
  - 下書きの編集画面には「下書き保存」が出て、公開済みの編集画面には出ない(FR-015a)
  - 409 `diary-published` → 「公開済みの絵日記は下書きに戻せません」、入力が残る
  - 新規で下書き保存した後の次の保存は `PUT`
- [ ] T021 [P] [US2] 今日のページの単体テストを `apps/web/tests/notebook-state.test.ts`・`apps/web/tests/notebook-today.test.tsx` に追加し、失敗を確かめる(contracts/ui.md §4、research.md §8): 最後の日記が今日の下書き → `todayPageIn` が真、`todayMode` が `'draft'`、そのページは置かれない。今日の公開済み → 今と同じく今日のページなし。今日のページで「下書き保存」→ 今日のページのまま「下書き保存しました」、「保存する」→ 今日の日記のページになる(US2-7、FR-013)
- [ ] T022 [US2] E2E を `e2e/diary-drafts.spec.ts` に追加し、失敗を確かめる: 別のブラウザのコンテキストで「書く」→ 下書きの続き → 「保存する」で B のフィードに出る。昨日の下書きを案内から開く。カレンダーから下書きの日を開いて続きを書く。公開済みの編集画面に「下書き保存」がない。自分のノートの今日のページで下書きの続きを書く。下書きを削除すると確認が出る(US2-1〜US2-8、SC-002)

### Implementation for User Story 2

- [ ] T023 [US2] `apps/server/src/diaries/service.ts` の `updateDiaryFromForm` に `draft` 欄(下書きの更新・公開・409 `diary-published`)を加え、`apps/server/src/diaries/routes.ts` に `GET /me/drafts` を加えて T018・T019 を通す
- [ ] T024 [US2] `apps/web/src/features/diary/DiaryForm.tsx` で、新規の読み込みに `GET /me/drafts` と下書きの続きの読み込み、案内の拡張、編集画面の「下書き保存」の出し分け、409 の表示を加えて T020 を通す
- [ ] T025 [US2] `apps/web/src/features/notebook/notebook-state.ts` の `todayPageIn`・`todayMode` と `apps/web/src/features/notebook/Notebook.tsx`・`TodayPage.tsx` に mode `'draft'` を加えて T021・T022 を通す

**Checkpoint**: US1・US2 が動く。下書きの続きを書いて公開でき、公開済みは戻せない

---

## Phase 5: User Story 3 - 自分の日記の中で、下書きを見分ける (Priority: P2)

**Goal**: 下書きにだけ、日付の横に「下書き」ラベルが出る

**Independent Test**: 下書き 1 件と公開済み 1 件で、閲覧画面・自分のノート・一覧(利用者の画面・検索・お気に入り)の下書きにだけラベルが付く

### Tests for User Story 3 ⚠️

- [ ] T026 [P] [US3] ラベルの単体テストを新しいファイル `apps/web/tests/draft-label.test.tsx` に書き、`apps/web/tests/diary-view.test.tsx`・`apps/web/tests/favorites-page.test.tsx`・`apps/web/tests/search-page.test.tsx`・`apps/web/tests/notebook.test.tsx`・`apps/web/tests/diary-editor.test.tsx` に追加して、失敗を確かめる(contracts/ui.md §2): `draft: true` の `DiaryCard` の日付欄に文字「下書き」があり、日付の直後にある。`draft: false` にはない。下書きの続きの記入画面の日付欄にもある。`aria-hidden` でない(US3-1、US3-2、FR-016〜FR-018)
- [ ] T027 [US3] E2E を `e2e/diary-drafts.spec.ts` に追加し、`e2e/accessibility.spec.ts` に下書きの閲覧画面を加えて、失敗を確かめる: 幅 360px で下書きの閲覧画面・ノートのページに横スクロールがない。axe の違反がない。強制カラーでラベルの枠線が残る(US3-1〜US3-3、SC-003)

### Implementation for User Story 3

- [ ] T028 [US3] 新しいファイル `apps/web/src/features/diary/DraftLabel.tsx` を作り、`apps/web/src/features/diary/DiaryCard.tsx` と `DiaryForm.tsx` の日付欄に置き、`apps/web/src/styles.css` に `.draft-label`(文字と枠線、コントラスト 4.5:1 以上、`forced-colors`、360px で折り返す)を加えて T026・T027 を通す

**Checkpoint**: US1〜US3 が動く

---

## Phase 6: User Story 4 - 下書きもバックアップできる (Priority: P3)

**Goal**: エクスポートに下書きが状態つきで含まれ、インポートで状態が戻る

**Independent Test**: 下書きと公開済みを含めてエクスポートし、別のアカウントにインポートすると状態が保たれる

### Tests for User Story 4 ⚠️

- [ ] T029 [US4] エクスポートの結合テストを `apps/server/tests/integration/export.test.ts` に追加・変更し、失敗を確かめる(contracts/export-format.md): `schemaVersion: 7`、全日記に `draft`、画像のない絵日記スタイルの下書きは `image` を持たず、天気のない下書きは `weather` を持たない(US4-1)。既存の期待値の変更は冒頭に記録
- [ ] T030 [P] [US4] インポートの単体テストを `apps/web/tests/import.test.ts` に追加し、失敗を確かめる(contracts/export-format.md、plan.md T11・T12): v7 の下書きを `draft='true'` で送る(US4-2)。v1〜v6 はすべて `draft` を送らない(公開済み。US4-3)。v7 の `draft` が `"yes"`・なし・`null` の日記は取り込まず「下書きの状態が不正です」、何も入力のない下書きは「下書きの内容が不正です」、ほかの日記は取り込む(US4-4)。対応していない版の例を 8 に変える(冒頭に記録)

### Implementation for User Story 4

- [ ] T031 [US4] `apps/server/src/diaries/export.ts` を `schemaVersion` 7 にし、`docs/export-format.md` を contracts/export-format.md のとおりに改訂して T029 を通す
- [ ] T032 [US4] `apps/web/src/features/profile/import.ts` に v7 の manifest と日記ごとの `draft` の検証(`draftContentSchema`・`isEmptyDraftInput` を使う)を加えて T030 を通す。E2E `e2e/diary-drafts.spec.ts` に、下書きを含むエクスポートを別のアカウントにインポートして状態が一致することを加える(SC-005)

**Checkpoint**: すべてのストーリーが動く

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T033 [P] 性能の計測を `apps/server/tests/perf/notebook.perf.test.ts`・`apps/server/tests/perf/search.perf.test.ts` に追加する: 各利用者の日記の 1 割を下書きにしたデータで、ノート 500ms・検索 2 秒の目標を満たし、表紙の一覧(フォロー中 10 人 × 3,650 件)・カレンダーの印・`GET /me/drafts`(3,650 件、1 秒)を計測する。`npm run test:perf` の結果を ADR-0030 の「実装結果」に記録する(research.md §4)
- [ ] T034 [P] `npm run verify:encryption` の検査に下書きの行を含め、平文の状態・下書きの本文が DB に現れないことを確かめ、結果を ADR-0030 の「実装結果」に記録する(plan.md T10)
- [ ] T035 quickstart.md §2〜§6 を開発用の DB で実行し(既存データでの確認を含む)、結果を ADR-0030 の「実装結果」に記録する。`npm run verify` と `npm run test:e2e` がすべて通ることを確かめる

---

## Dependencies & Execution Order

- **Phase 1(T001–T002)** → **Phase 2(T003–T006)** → 各ストーリー
- **US1(T007–T017)**: Phase 2 の後。T013〜T015 は T008 に、T016 は T009 に、T017 は T010・T011 に依存
- **US2(T018–T025)**: US1 の T012・T016 の後(作成と「下書き保存」のボタンを前提にする)
- **US3(T026–T028)**: Phase 2 の後なら US1・US2 と並行できるが、`DiaryForm.tsx` を触る T028 は T016・T024 の後にする
- **US4(T029–T032)**: Phase 2 と T012 の後
- **Polish(T033–T035)**: すべての後

### 並行できる例

- T001 と、ほかの準備は並行できる
- US1 のテスト T009・T010 は別のファイルで並行できる
- US2 のテスト T019・T020・T021 は別のファイルで並行できる(T019 は T018 と同じファイルなので T018 の後)
- T029 と T030 は並行できる

## Implementation Strategy

1. Phase 1・2 を終える(保存形式・移行・閲覧条件の第2段)
2. US1 を終え、quickstart.md §3 で確かめる(MVP: 下書きを保存でき、本人以外に見えない)
3. US2(続きから書いて公開)→ US3(ラベル)→ US4(バックアップ)の順に足す
4. Polish で性能・暗号化・既存データを確かめ、ADR-0030 に結果を記録する

## 受け入れ条件との対応

| spec | タスク |
|---|---|
| US1-1〜US1-7 | T007・T009・T011(テスト)→ T012・T016・T017 |
| US1-2・US1-3、FR-002〜FR-005、SC-001 | T005・T008(テスト)→ T006・T013・T014・T015 |
| US2-1〜US2-8 | T018〜T022(テスト)→ T023〜T025 |
| US3-1〜US3-4 | T010・T026・T027(テスト)→ T017・T028 |
| US4-1〜US4-4 | T029・T030(テスト)→ T031・T032 |
| FR-001 | T009・T020・T021 → T016・T024・T025 |
| FR-006 | T001・T007・T009 → T002・T012・T016 |
| FR-007 | T010 → T017 |
| FR-008 | T007・T018(本人の行だけ)→ T012・T023 |
| FR-009〜FR-012 | T020 → T024 |
| FR-013 | T021 → T025 |
| FR-014・FR-015a | T018・T020 → T023・T024 |
| FR-015 | T009・T011 → T016 |
| FR-016〜FR-018、SC-003 | T026・T027 → T028 |
| FR-019 | T008(本人の `/me/diaries` は下書きを含む)・T022(カレンダーから開く)→ T013・T025 |
| FR-020 | T003・T034 → T004 |
| FR-021、SC-005 | T029・T030 → T031・T032 |
| FR-022 | T018・T022 → T023 |
| FR-023、SC-004 | T003・T035 → T004 |
| SC-002 | T022 → T024 |
| Edge Cases(同時の保存・別の端末での公開/削除・非公開設定・公開設定への切り替え・同じ日付の書きかけと下書き・お気に入り) | T008・T018・T020・T026 |
