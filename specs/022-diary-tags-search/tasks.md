---

description: "日記のタグ付けと、タグ・本文キーワードによる日記の検索の実装タスク"
---

# Tasks: 日記のタグ付けと、タグ・本文キーワードによる日記の検索

**Input**: Design documents from `/specs/022-diary-tags-search/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, contracts/export-format.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所(テストの補助・フィクスチャを含む)の追従は同じタスクに入れる。

**計画で済んでいること**: ADR-0020(`docs/adr/0020-diary-tags-storage.md`)と ADR-0021(`docs/adr/0021-encrypted-diary-search.md`)は計画の段階で作成済み。依存関係の追加・DDL の変更・マイグレーションファイルの追加はない。

**検索のサーバー側をまとめた理由**: US4(閲覧範囲。P1)と US5(フォロー中の人の日記。P2)のサーバー側は、US2 の検索 API が既存の `viewableOwnerCondition` を使うことで同時に満たされる。テストを実装より先に失敗させるため、US4・US5 のサーバーの受け入れテストを Phase 4 で検索 API の実装(T025)より前に書く。

**既存のテストの変更(憲章 V の記録)**: 契約の変更に合わせて、次の既存テストの期待値を変える。期待値は緩めず、新しい項目を厳密に加える。理由はコミットメッセージにも書く。
- `apps/server/tests/integration/diary-style-storage.test.ts`・`favorite-storage.test.ts`・`diary-update.test.ts`・`diary-style-migration.test.ts`: 書き込み後に復号した保存 JSON の厳密な比較に `tags: []` が加わり、`readStored` の戻り値に `tags` が加わるため(T004)。
- `Diary` を厳密に比べている既存のテスト(サーバーの結合、Web のフィクスチャ `apps/web/tests/helpers.ts`): `tags` が加わるため(T007)。
- `apps/server/tests/integration/export.test.ts`: `schemaVersion` が 4 になり、各日記に `tags` が加わるため(T037)。
- `apps/web/tests/import.test.ts`: 対応していない版の例を 4 から 5 に変える(4 が対応する版になるため。T038)。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US5)
- パスはリポジトリのルートからの相対パス(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)
- `e2e/diary-tags-search.spec.ts`、`apps/server/tests/integration/search.test.ts`、`apps/web/tests/search-page.test.tsx` は複数のタスクで追記する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 性能の計測(SC-002)を、既定のテストとは別に実行できるようにする

- [x] T001 `vitest.config.ts` に、環境変数 `PERF=1` のときだけ加わるプロジェクト `server-perf`(`include: ['apps/server/tests/perf/**/*.test.ts']`、`environment: 'node'`、`setupFiles` と `globalSetup` は `server-integration` と同じ、`fileParallelism: false`、`testTimeout: 600_000`)を追加し、ルートの `package.json` に `"test:perf": "PERF=1 vitest run --project server-perf"` を加える。`npm run test` に perf が含まれないことを確かめる(設定のみ。TDD の対象外)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのユーザーストーリーが使う、タグの規則・保存形式・応答の型

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない

- [x] T002 [P] タグの規則のテストを新しいファイル `packages/shared/tests/tags.test.ts` に書き、失敗を確かめる(data-model.md の「タグ」「共有の型」、research.md §2・§7・§8)。
  - `normalizeTag`: `'ｔｒａｖｅｌ'` → `'travel'`、`'ﾘｮｺｳ'` → `'リョコウ'`、`'#旅行'`・`'##旅行'`・`'＃旅行'` → `'旅行'`、`'Travel'` → `'Travel'`(大文字・小文字を保つ)、`'#'` → `''`
  - `tagKey`: `'Travel'` と `'ｔｒａｖｅｌ'` が同じキー。`matchKey('Ｔｏｋｙｏ')` → `'tokyo'`
  - `splitTagInput('旅行 家族　Travel')` → `['旅行','家族','Travel']`。`splitKeywords('  花火　浴衣 ')` → `['花火','浴衣']`。`splitKeywords('   ')` → `[]`
  - `tagSchema`: 1〜20 書記素は通る(絵文字の結合文字列 1 つを 1 文字と数える)。「`正規化後に1〜20文字で、空白(全角・半角)、改行、制御文字を含まない`」に反する値は失敗し、コードが `empty`(`''`、`'#'`)・`too_long`(21 書記素)・`invalid_character`(`'a b'`、`'a\nb'`、`'a\u0007b'`)。`'<script>'` は通る(文字として扱う)
  - `tagsSchema`: 10 個は通る、11 個は `too_many`。`['Travel','travel']` は `duplicate`。出力は正規化後の値
  - `tagsFormSchema`: `'["旅行"]'` は `['旅行']`、`'[]'` は `[]`。`'旅行'`(JSON でない)、`'{"a":1}'`、`'[1]'` は `invalid`
  - `searchRequestSchema`: `{ tags: ['旅行'] }`・`{ keywords: ['花火'] }` は通る(省略は `[]`、`limit` の既定は 20)。両方が空は `query`/`empty`。キーワード 11 個・51 書記素・空白を含む要素は失敗。未知のキー・`limit: 51`・`cursor` が 201 文字は失敗
- [x] T003 `packages/shared/src/tags.ts` を新しく作り(定数 `TAG_MAX_COUNT = 10`、`TAG_MAX_LENGTH = 20`、`KEYWORD_MAX_COUNT = 10`、`KEYWORD_MAX_LENGTH = 50`、`normalizeTag`、`tagKey`、`matchKey`、`splitTagInput`、`splitKeywords`、`tagSchema`、`tagsSchema`、`tagsFormSchema`、`searchRequestSchema`。書記素は既存の `graphemeLength` を使う)、`packages/shared/src/index.ts` から公開して T002 を通す
- [x] T004 保存形式の結合テストを新しいファイル `apps/server/tests/integration/tag-storage.test.ts` に書き、既存テストの期待値を更新して(理由は冒頭の記録)、失敗を確かめる(data-model.md の「`diaries.content_enc` の中身」、research.md §1・§3、plan.md T1)。
  - リポジトリの関数で `picture`・`text`・`line` を `tags: ['旅行','Travel']` と `[]` で保存し、`readStored` が `{ content, favorite, tags }` を返す。復号した JSON が必ず `tags` のキーを持つ(0 個なら `[]`)
  - 行の平文の列と `content_enc` のバイト列に、タグの文字列(UTF-8)が現れない(T1)
  - 010〜021 の形式(`{ style, body, weather, favorite }`)、008〜009 の形式(`{ style, body, weather }`)、008 より前の形式(`{ body, weather }`)を `aad('diary.content', id)` で直接入れた行が `tags: []` で読め、読み込みの前後で `content_enc` のバイト列が変わらない(FR-023)
  - `tags` が `"旅行"`(配列でない)・`[1]`・`null` の JSON、`style` なしで `tags` ありの JSON は、内容を含まない固定のメッセージの例外になる(憲章 VIII)
- [x] T005 `apps/server/src/diaries/repository.ts` に `parseStoredJson`(復号 + JSON の解釈 + 旧形式・`favorite`・`tags` の既定 + 型の確認。書記素を数えない)を切り出し、`readStored` をその上に作り直して `StoredDiary` に `tags: string[]` を加える。`seal`・`insertDiary`・`updateDiary` に `tags: string[]` を加え、必ず書き込む。呼び出し側(`service.ts` の作成は `[]`、編集とお気に入りの登録/解除は保存済みの `tags` を引き継ぐ、`export.ts` の読み込み)を追従させて T004 を通す(応答の形はまだ変えない)
- [x] T006 [P] 応答の `tags` のテストを `apps/server/tests/integration/diary-create.test.ts`(201 の `tags: []`)、`diary-update.test.ts`(200 の `tags: []`)、`feed.test.ts`(一覧の各項目に `tags`)、`favorites.test.ts`(お気に入り一覧の各項目に `tags`)に追加し、`calendar.test.ts` に「カレンダーの応答にタグのキー・値がない」を追加して、失敗を確かめる(contracts/api.md の「共通」、plan.md T13)
- [x] T007 `packages/shared/src/api.ts` の `Diary` に `tags: string[]` を、`OwnTags = { tags: string[] }` を加え、`apps/server/src/diaries/repository.ts` の `toDiary` で `stored.tags` を写す(タグを外に出す唯一の場所)。型の追従として、Web のフィクスチャ `apps/web/tests/helpers.ts` と `Diary` を作っている既存のテストに `tags: []` を加える(理由は冒頭の記録)。T006 を通す

**Checkpoint**: タグを暗号化して保存・読み込みでき、既存データは `tags: []` で読め、`Diary` 応答に `tags` が入る

---

## Phase 3: User Story 1 - 自分の日記にタグを付ける・外す (Priority: P1) 🎯 MVP

**Goal**: 記入画面でタグを付け外しして日記と一緒に保存でき、閲覧画面と一覧にタグが表示される。公開中の日記のタグは閲覧できる承認済みフォロワーにも見える

**Independent Test**: 日記にタグを2つ付けて保存すると閲覧画面に2つ表示され、編集で1つ外すと1つになる(spec US1)

### Tests for User Story 1 ⚠️

- [x] T008 [US1] 作成・編集のタグの結合テストを新しいファイル `apps/server/tests/integration/diary-tags.test.ts` に書き、`log-safety.test.ts`・`account-delete.test.ts` にケースを追加して、失敗を確かめる(contracts/api.md の `POST`・`PUT /me/diaries`、research.md §10、plan.md T12・T15・T16)。
  - `POST /me/diaries` の `tags='["旅行","家族"]'` → 201 の `tags: ['旅行','家族']`。省略 → `[]`。`'["ｔｒａｖｅｌ","#旅行"]'` → `['travel','旅行']`(US1-1、US1-3、US1-7)
  - 422 の `{ field: 'tags', code }`: `'旅行'` → `invalid`、11 個 → `too_many`、21 書記素 → `too_long`(切り詰めて保存しない。US1-5)、`'["#"]'` → `empty`、`'["a b"]'` → `invalid_character`、`'["Travel","travel"]'` → `duplicate`。422 のとき何も保存されない。エラーの本文に値が含まれない
  - `PUT /me/diaries/:date` の `tags='["旅行"]'` → `['旅行']`(US1-2)。`'[]'` → `[]`。**`tags` の省略 → 保存済みのタグが残る**(T12)。スタイルの変更(絵日記 → テキスト日記、`discardImage=true`)でもタグが残る
  - `PUT /me/diaries/:date/favorite` の登録・解除でタグが変わらない。`<script>` のタグはそのままの文字列で保存・返却される(US1-11)
  - 008 より前・010〜021 の形式の行を編集してタグを付けると、現在の形式で封印し直され、本文・天気・画像・お気に入りが元と一致する
  - 競合: 同じ日記に「タグを変える編集」と「お気に入りの登録」を `Promise.all` で同時に送ることを 20 回繰り返し、毎回タグと印の両方が残る(T15)
  - `log-safety.test.ts`: 作成・編集(成功・422)で、ログにタグの文字列が出ない
  - `account-delete.test.ts`: 退会後に、タグ付きの日記の行が残らない(FR-024)
- [x] T009 [US1] タグの閲覧範囲と入力候補の結合テストを新しいファイル `apps/server/tests/integration/tag-visibility.test.ts` に書き、失敗を確かめる(contracts/api.md の「共通」「`GET /me/tags`」、research.md §5、plan.md T5・T6)。
  - 公開中の B のタグ付きの日記: B を承認済みでフォローする A が `GET /users/b/diaries/:date`・`GET /feed`・`GET /users/b/diaries` で `tags` を受け取る(US1-13)
  - B が非公開 → A の閲覧は 404、フィードに出ない(US1-14)。承認待ち・ブロック(どちらの向きも)・未ログイン(401)でも、タグを含む応答が得られない(FR-016a)
  - `GET /me/tags`: 本人の日記のタグを `tagKey` で重複なく返し、表記は最も新しい日記のもの、並びは新しい日記から見つかった順(US1-8)。A が承認済みでフォローする B の日記にだけあるタグを含まない(US5-5、FR-009)。削除した日記にだけ付いていたタグを含まない(US4-9)。タグがない → `{ tags: [] }`。応答のキーは `tags` だけ。未ログイン → 401
- [x] T010 [P] [US1] タグ欄の単体テストを新しいファイル `apps/web/tests/tag-input.test.tsx` に書き、失敗を確かめる(contracts/ui.md の `TagInput`)。
  - `role="combobox"` の入力欄で「旅」と入力すると、渡した本人のタグのうち `matchKey` が前方一致する候補(最大 8 件)が `role="option"` で出る。↓ と Enter で選ぶとチップになる(US1-8)
  - 空白・Enter で確定。`'旅行 家族'` の貼り付けで2つのチップ。`'#旅行'` → チップ「旅行」(US1-7)
  - 「Travel」の後に「ｔｒａｖｅｌ」→ 追加されず、`role="status"` に「「Travel」は既に付いています。同じタグとしてまとめました。」(US1-6)
  - 10 個の後の 11 個目 → 追加されず、`role="alert"` に「タグは10個までです。」(US1-4)。21 文字 → チップにならず、超過量を含むエラー(US1-5)
  - 外すボタン(名前「タグ「旅行」を外す」)で外せる。Escape で候補が閉じる。キーボードだけで追加・選択・削除ができる(SC-007)
  - `<script>` のタグが文字として表示される(US1-11)
- [x] T011 [P] [US1] タグの表示の単体テストを新しいファイル `apps/web/tests/diary-tags.test.tsx` に書き、`apps/web/tests/diary-view.test.tsx` に追加して、失敗を確かめる(contracts/ui.md の `DiaryTags`): `tags` が `['旅行','家族']` の `DiaryCard` に `aria-label="タグ"` の一覧と「旅行」「家族」が出る。`[]` では一覧の要素が描画されない。`<b>x</b>` のタグが文字として出る。他人の日記の閲覧画面にタグを変える操作(編集へのリンク・タグ欄)が出ない(US1-10、US5-6)
- [x] T012 [P] [US1] 記入画面と書きかけの単体テストを `apps/web/tests/diary-editor.test.tsx`・`apps/web/tests/draft-store.test.ts` に追加し、失敗を確かめる(contracts/ui.md の「記入画面のタグ欄」)。
  - 3つのスタイルすべてでタグ欄が出る。注意書き「公開中の日記のタグは、日記を閲覧できる承認済みのフォロワーにも表示されます。」が、公開設定にかかわらず出て、入力欄の `aria-describedby` で結ばれている(US1-12、FR-016b)
  - 保存で `tags` 欄に JSON の配列の文字列を送る。確定していない入力欄の文字も確定して送る。編集画面を開くと保存済みのタグがチップで出る
  - 422 の `tags` のエラーがタグ欄に示され、入力が残る
  - 書きかけ: タグを変えると書きかけに `tags` が保持され、開き直すと戻る(US1-9)。`tags` のない古い書きかけは `[]` として読める。タグだけの書きかけも保持される
- [x] T013 [US1] E2E を新しいファイル `e2e/diary-tags-search.spec.ts` に書き、失敗を確かめる: キーボードだけで日記にタグ「旅行」「家族」を付けて保存し閲覧画面に表示、編集で「家族」を外す、候補から「旅行」を選ぶ、保存の失敗(オフライン)と再読み込みでタグが残る、承認済みフォロワーの閲覧画面とみんなの日記にタグが出る、非公開にすると URL の直接指定で日記もタグも出ない(US1-1、US1-2、US1-8、US1-9、US1-13、US1-14、SC-001)

### Implementation for User Story 1

- [x] T014 [US1] `apps/server/src/diaries/service.ts` で、作成・編集の `tags` 欄を `tagsFormSchema` で検証する(作成の省略は `[]`、編集の省略は保存済みのタグ、`[]` で全部外す)。検証エラーは既存の `fieldErrors` に加え、判定の順序(404 → 検証 → 画像)を変えない。T008 を通す
- [x] T015 [US1] 新しいファイル `apps/server/src/diaries/tags.ts` に `GET /me/tags`(本人の日記を `diaryListColumns` で新しい順に読み、`parseStoredJson` の `tags` を `tagKey` で重複なく集める)を実装し、`apps/server/src/app.ts` に登録して T009 を通す
- [x] T016 [US1] 新しいファイル `apps/web/src/lib/own-tags.ts`(`GET /me/tags` を1回読み、`matchKey` の前方一致で最大 8 件に絞る)と `apps/web/src/features/diary/TagInput.tsx` を実装し、`apps/web/src/styles.css` にチップと候補のスタイル(360px で横スクロールなし)を加えて T010 を通す
- [x] T017 [US1] 新しいファイル `apps/web/src/features/diary/DiaryTags.tsx`(この段階では文字の一覧。検索への移動は T030 で加える)を実装し、`apps/web/src/features/diary/DiaryView.tsx` の `DiaryCard` の本文の下に置いて T011 を通す
- [x] T018 [US1] `apps/web/src/features/diary/DiaryEditor.tsx` に `TagInput` と注意書きを置き、保存で `tags` を送り、422 の `tags` を示す。`apps/web/src/lib/draft-store.ts` の `Draft` に `tags?: string[]` を加え、空の判定でタグを入力として扱う。T012・T013 を通す

**Checkpoint**: US1 が単独で動く(MVP)。タグを付け外しでき、本人と承認済みフォロワーに表示される

---

## Phase 4: User Story 2・4・5(サーバー側)- タグで検索し、閲覧できる日記だけが見つかる (Priority: P1)

**Goal**: 検索画面でタグを指定して、自分の日記と閲覧できるフォロー中の人の日記を新しい順に見られる。閲覧できない日記は一切見つからず、取り消しは直ちに反映される

**Independent Test**: 「旅行」タグの日記2件と、タグなし1件で「旅行」を検索すると2件だけが新しい順に出る(US2)。非公開の B の語で A が検索しても 0 件(US4)

### Tests for User Story 2・4・5 ⚠️

- [x] T019 [US2] 検索の結合テストを新しいファイル `apps/server/tests/integration/search.test.ts` に書き、失敗を確かめる(contracts/api.md の `POST /search`、research.md §4・§7・§8・§12、plan.md T8・T9)。
  - 「旅行」タグの日記(2026-08-10、2026-12-01)とタグなし(2026-10-05)→ `{ tags: ['旅行'] }` で 2026-12-01、2026-08-10 の順に2件(US2-1)
  - 「旅」→ 0 件(完全一致。US2-2)。「Travel」タグを `travel`・`ｔｒａｖｅｌ` で見つける(US2-3)。`['旅行','家族']` → 両方が付いた日記だけ(US2-4)
  - 本人の項目は `liked: false`・`canLike: false`、`likeCount`・`commentCount` が整数、`tags` がある。応答のキーが `items` と `nextCursor` だけ
  - 非公開に設定した本人の日記も見つかる(Edge Cases)。3つのスタイルすべてが見つかる
  - 走査の区切り(500 件)をまたぐ: リポジトリの関数で日記を 1,200 件作り、一致する日記を古い側に散らばらせて、`limit: 2` でカーソルをたどると漏れ・重複なく全件が順に返り、最後の `nextCursor` が `null`
  - 422: 両方が空(`query`/`empty`)、`tags` の不正(`too_many`・`too_long`・`duplicate`・`invalid_character`)、未知のキー、`limit: 51`、不正なカーソル(`cursor`/`invalid`)、JSON でない本文。エラーの本文に検索語が含まれない
  - 未ログイン → 401。31 回目の要求 → 429(回数制限。別の利用者は影響を受けない)
  - 閲覧できない日記の扱いは T020、フォロー中の人の日記は T021
- [x] T020 [US4] 閲覧範囲の結合テストを新しいファイル `apps/server/tests/integration/search-visibility.test.ts` に書き、失敗を確かめる(spec US4、FR-016、FR-017、plan.md T2・T6)。B の日記に、A のどの日記にもない本文「秘密の計画」とタグ「秘密」を付ける。
  - B が非公開 → A のタグ・キーワードの検索が `{ items: [], nextCursor: null }` で、本文のバイト列が「該当なし」の応答と同じ(US4-1)。承認待ち(US4-2)・未申請の C(US5-4)でも同じ
  - 公開・承認済みで結果に出ることを確かめたうえで、それぞれの直後(待たずに)の検索と閲覧: A のフォロー解除(US4-3)、B による A のブロック・A による B のブロック・B による A のフォロワーからの削除(US4-4)、B の非公開への変更(US4-5)、日記の削除・B の退会(US4-6)→ 検索の結果に出ない。`GET /users/b/diaries/:date` が 404 でタグを含まない(US4-7)。フィード・ユーザーページにも出ない
  - 削除した自分の日記は検索に出ず、`GET /me/tags` にも出ない(US4-9)
  - 未ログインの `POST /search` → 401(US4-8)
- [x] T021 [US5] フォロー中の人の日記の結合テストを新しいファイル `apps/server/tests/integration/search-following.test.ts` に書き、失敗を確かめる(spec US5): A の「旅行」(2026-08-10)と、A が承認済みでフォローする公開中の B の「旅行」(2026-09-01)→ 2026-09-01(B)、2026-08-10(A)の順で、B の項目の `author` が B のハンドル・ニックネーム・`hasAvatar`、`canLike: true`(US5-1)。同じ日付の A と B の日記が両方出る(Edge Cases)。B の日記のタグで検索した結果が、A の日記と B の日記の両方を含む(US5-3)
- [x] T022 [US2] `apps/server/tests/integration/log-safety.test.ts` と `security-headers.test.ts` にケースを追加し、失敗を確かめる: `POST /search`(成功・422・429・内部エラー)と `GET /me/tags` で、ログにタグ・キーワード・カーソルの値が出ず、パスはルートのパターン(FR-019、plan.md T4)。`POST /search` で Origin が違う → 403、JSON 以外の Content-Type → 415(plan.md T10)

### Implementation for User Story 2・4・5

- [x] T023 [US2] `apps/server/src/social/feed.ts` の `page` から、一覧の項目の組み立て(いいねの状態・閲覧者に見える反応の件数・`toDiary`)を関数 `toListedItems(deps, tx, viewerId, rows)` に切り出す(動作は変えない。既存の `feed.test.ts`・`list-likes.test.ts`・`reaction-counts.test.ts` が通ること。憲章 VII のための準備)
- [x] T024 [US2] `apps/server/src/diaries/repository.ts` に `readSearchFields(deps, row)`(`parseStoredJson` の結果から `{ bodyKey: matchKey(body), tagKeys: Set<tagKey> }`)を加える
- [x] T025 [US2] 新しいファイル `apps/server/src/diaries/search.ts` に `POST /search` を実装し、`apps/server/src/app.ts` に登録する: 回数制限(`rateLimiter.consume('search', userId, 30, 60)`)→ `searchRequestSchema` の検証 → 読み取り専用・`repeatable read` のトランザクションで `diaries JOIN users WHERE viewableOwnerCondition(viewerId)` を `diary_date DESC, id DESC` で 500 件ずつ走査し、`readSearchFields` のタグの条件で照合、`limit + 1` 件で停止、一致した行を `readStored` で検証して `toListedItems` で応答を作る。キーワードの照合は T034 で加える。T019〜T022 を通す
- [x] T026 [US2] 性能の計測を新しいファイル `apps/server/tests/perf/search.perf.test.ts` に書いて実行する(SC-002、ADR-0021 決定6、quickstart.md §5): A の日記 3,650 件と、A が承認済みでフォローする公開中の 10 人の日記 3,650 件ずつ(本文 400 文字、タグ 3 個)を、`seal` と同じ形式で一括の INSERT で入れ、一致 0 件のキーワードとよく一致するタグで `POST /search` を 5 回ずつ計測し、最大が 2,000 ms 未満であることを確かめる。**2,000 ms 以上なら以降のタスクに進まず、人間に相談する**(目標を緩めない)。結果を ADR-0021 に「実装結果」の節として記録する(キーワードの照合を加えた T034 の後にも再計測する)

### Web for User Story 2 ⚠️(テスト → 実装)

- [ ] T027 [P] [US2] 画面の単体テストを新しいファイル `apps/web/tests/search-page.test.tsx` に書き、`apps/web/tests/social.test.tsx`・`app-shell.test.tsx`・`diary-tags.test.tsx` に追加して、失敗を確かめる(contracts/ui.md の「検索画面」「共通メニュー」「`DiaryTags`」、plan.md T4・T17)。
  - 共通メニューに「検索」(`/search`、「お気に入り」の次)がある
  - タグ欄に「旅行」を入れて検索すると `POST /api/v1/search` に `{ tags: ['旅行'], keywords: [] }` を送り、結果を `DiaryCard` で表示し、「この日記を開く」が `/users/<handle>/diaries/<日付>` を指す(US2-1、US2-6)。`role="status"` に件数
  - 条件なしでは送らず、「タグかキーワードを入力してください。」(US3-7)
  - 0 件は「該当する日記はありません。」。失敗(500、通信の切断、429)は `role="alert"` で失敗を示し、条件が残り、0 件の文言が出ない(FR-026)
  - 検索の後も `location.pathname` が `/search` で `location.search` が空、`history.state` に検索語がなく、`localStorage`・`sessionStorage` が空(FR-019)
  - `DiaryTags` のタグがボタン(名前「旅行 のタグで検索」)で、押すと `/search` に移り、そのタグで検索する。戻る・再読み込みでは再検索しない(US2-5)
  - `DiaryList` に `fetchPage` を渡すと、最初と続き(`cursor`)をその関数で読む。`path` の既存の動作は変わらない
- [ ] T028 [US2] E2E を `e2e/diary-tags-search.spec.ts` に追加し、失敗を確かめる: キーボードだけで共通メニューの「検索」を開き、タグ「旅行」で検索して新しい順に表示、結果から閲覧画面を開く。閲覧画面の「#旅行」を押すと検索結果になり、アドレスバーが `/search` でクエリがない(US2-1、US2-5、US2-6、FR-019)。未ログインで `/search` → ログイン画面(US4-8)
- [ ] T029 [US2] `apps/web/src/features/social/DiaryList.tsx` に任意の `fetchPage(cursor: string | null) => Promise<ListedDiaryPage>` を加える(`path` との両立。既存の画面の動作は変えない)
- [ ] T030 [US2] 新しいファイル `apps/web/src/features/search/pending-tag.ts`(メモリ上の受け渡し。1回読むと消える)と `apps/web/src/features/search/SearchPage.tsx`(タグ欄は `TagInput` を再利用。この段階ではタグだけ)を実装し、`apps/web/src/routes.tsx` に `/search`、`apps/web/src/components/Layout.tsx`・`icons.tsx` に「検索」を加え、`DiaryTags` をボタンにして T027・T028 を通す。`apps/web/src/styles.css` に検索画面のスタイルを加える

**Checkpoint**: US1・US2 が動き、閲覧範囲(US4)とフォロー中の人の日記(US5)のサーバー側が満たされる

---

## Phase 5: User Story 3 - 本文のキーワードで日記を検索する (Priority: P2)

**Goal**: 本文のキーワード(部分一致、複数語は AND)で検索でき、タグと組み合わせて絞り込める

**Independent Test**: 本文に「花火」を含む日記と含まない日記で、「花火」を検索すると含む日記だけが出る(spec US3)

### Tests for User Story 3 ⚠️

- [ ] T031 [US3] キーワードの結合テストを `apps/server/tests/integration/search.test.ts` に追加し、失敗を確かめる(research.md §8): 「今日は花火大会に行った」→「花火」で見つかる(US3-1)。「花火 浴衣」は両方を含む日記だけ(US3-2)。「Tokyo」を `tokyo`・`ｔｏｋｙｏ` で見つける(US3-3)。タグ「旅行」+「海」(US3-4)。008 より前・010〜021 の形式で直接入れた行が本文の語で見つかる(US3-5、SC-006)。該当なし → 空(US3-6)。行末の「花」と次の行頭の「火」は「花火」に一致しない。`<b>` を含むキーワードが文字として照合される。キーワードだけの検索でフォロー中の B の日記が見つかる(US5-2)
- [ ] T032 [P] [US3] キーワード欄の単体テストを `apps/web/tests/search-page.test.tsx` に追加し、失敗を確かめる: キーワード欄の「 花火　浴衣 」を `keywords: ['花火','浴衣']` で送る。空白だけは条件なしとして扱う(Edge Cases)。タグとキーワードを両方送る。失敗時にキーワードが残る
- [ ] T033 [US3] E2E を `e2e/diary-tags-search.spec.ts` に追加し、失敗を確かめる: タグのない日記を本文のキーワードで見つける、「花火 浴衣」の AND、タグ + キーワード、該当なしの表示、条件なしで検索できない(US3-1、US3-2、US3-4、US3-6、US3-7)

### Implementation for User Story 3

- [ ] T034 [US3] `apps/server/src/diaries/search.ts` に、キーワード(`matchKey` 後の部分一致、すべてを含む)の照合を加えて T031 を通し、T026 の計測を再実行して ADR-0021 の記録を更新する
- [ ] T035 [US3] `apps/web/src/features/search/SearchPage.tsx` にキーワード欄(`type="search"`、説明文)を加え、`splitKeywords` で送って T032・T033 を通す

**Checkpoint**: US1〜US4 のすべてが動く

---

## Phase 6: User Story 4・5(画面)- 取り消し後とフォロー中の人の日記の確認 (Priority: P1・P2)

**Goal**: 画面の上でも、フォロー中の人の日記が書いた人の表示付きで見つかり、取り消し後は見つからない

**Independent Test**: A が B をフォローして B の日記を検索で見つけ、フォロー解除後に再検索すると出ない(spec US4・US5)

- [ ] T036 [US4] E2E を `e2e/diary-tags-search.spec.ts` に追加して実行する: A が承認済みでフォローする公開中の B の「旅行」の日記が、A の検索結果に B のニックネームとアイコン付きで出る(US5-1)。B の閲覧画面の「#旅行」から A の日記と B の日記が出る(US5-3)。A の候補に B だけのタグが出ない(US5-5)。B の日記に編集・タグの操作が出ない(US5-6)。A のフォロー解除・B による A のブロック・B の非公開への変更の後(5 秒以内)に再検索すると B の日記が出ず、表示済みの結果から開くと「見つかりません」で日記とタグが出ない(US4-3〜US4-5、US4-7、SC-004)。サーバーと画面は Phase 4 で実装済みのため、**このタスクで失敗した場合は不具合として、再現するテストを先に追加してから修正する**(憲章 V)

---

## Phase 7: エクスポート・インポート(FR-022)

**Purpose**: タグを含めて書き出し、同じ形式から取り込める。旧形式はタグなしで取り込む

- [ ] T037 [P] エクスポートの結合テストを `apps/server/tests/integration/export.test.ts` で更新し(理由は冒頭の記録)、失敗を確かめる(contracts/export-format.md): `schemaVersion: 4`、各日記に `tags` が必ずある(0 個は `[]`)、値は保存した正規化後の表記。022 より前の形式の行も `tags: []` で書き出される。エクスポートの失敗のログにタグが出ない
- [ ] T038 [P] インポートの単体テストを `apps/web/tests/import.test.ts` に追加し、対応していない版の例を 5 に変えて(理由は冒頭の記録)、失敗を確かめる(contracts/export-format.md の「インポート」、plan.md T11): v1〜v3 はすべてタグなしで送る(`tags` 欄を送らないか `[]`)。v4 は各日記の `tags` を `tagsSchema` で確かめ、`tags` がない・配列でない・11 個・21 文字・`"#"`・空白を含む・重複の日記を取り込まず、契約の理由を「日付: 理由」で示し、残りを続ける(自動で直さない)。`'ｔｒａｖｅｌ'` は `'travel'` で送る。タグは作成と同じ要求の `tags` 欄で送る
- [ ] T039 `apps/server/src/diaries/export.ts` を `schemaVersion` 4 にし、各日記に `tags` を書き出して T037 を通す。`docs/export-format.md` を contracts/export-format.md のとおり schemaVersion 4 に改訂する(schemaVersion 3 を「以前の形式」の節に移す)
- [ ] T040 `apps/web/src/features/profile/import.ts` に schemaVersion 4(`tags` の日記ごとの確かめと送信)を加えて T038 を通す

---

## Phase 8: Polish & Cross-Cutting Concerns

- [ ] T041 [P] 共有の単体テストを `apps/web/tests/share-content.test.ts` に追加し(`tags` を持つ値を `ShareFields` として渡すと型エラーになること、`buildShareText` の結果にタグが出ないこと)、失敗を確かめてから `apps/web/src/features/share/share-content.ts` の `ShareFields` に `tags?: never` を加えて通す(FR-025、plan.md T13。型の確認は `// @ts-expect-error` で行う)
- [ ] T042 [P] `scripts/verify-encryption.ts` で、復号した日記の `tags` のうち 2 文字以上のものを平文の検出対象に加える(SC-005。既存の本文と同じ方法。誤検出を避ける長さの閾値はコメントに理由を書く)
- [ ] T043 [P] `e2e/accessibility.spec.ts` に、タグ付きの記入画面(候補を開いた状態)、タグ付きの閲覧画面、検索画面(結果あり・0 件・失敗)を追加し、axe の違反がないこと、360px で横スクロールがないことを確かめる(SC-007、Web プラットフォーム要件)。違反があれば修正する
- [ ] T044 quickstart.md §2(既存データでの確認)と §4(ログ)を実施し、結果(既存の行の件数、検索で見つかったこと、`npm run verify:encryption` の結果)を ADR-0020 に「実装結果」の節として記録する。`npm run verify` と `npm run test:e2e` がすべて通ることを確かめる

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1(Setup)**: 依存なし
- **Phase 2(Foundational)**: Phase 1 の後。すべてのユーザーストーリーを止める
- **Phase 3(US1)**: Phase 2 の後
- **Phase 4(US2・US4・US5 サーバー + US2 画面)**: Phase 2 の後。画面(T027〜T030)は US1 の `TagInput`(T016)と `DiaryTags`(T017)を使うため Phase 3 の後。**T026(性能の計測)が通るまで、T027 以降に進まない**
- **Phase 5(US3)**: Phase 4 の T025・T030 の後
- **Phase 6(US4・US5 の E2E)**: Phase 5 の後
- **Phase 7(エクスポート・インポート)**: Phase 2 の後ならいつでもよい(T038 は T003 の `tagsSchema` を使う)
- **Phase 8(Polish)**: すべての後

### Within Each User Story

- テスト → 失敗の確認 → 実装の順。同じファイルに追記するタスクは並行させない
- サーバー → 画面の順(画面のテストは API の契約に従うため、サーバーと並行して書いてよい)

### Parallel Opportunities

- T002 と T001
- T006 と T004 の後半(別ファイル)
- Phase 3 のテスト: T010・T011・T012(別ファイル)。T008・T009 はサーバーの別ファイルで並行可
- Phase 4 のテスト: T019・T020・T021 は別ファイルで並行可(T022 は既存ファイル)
- Phase 7 の T037・T038 は Phase 3 以降のどの時点でも並行可
- Phase 8 の T041・T042・T043

## Parallel Example: User Story 1

```text
# サーバーのテスト(別ファイル)
T008 apps/server/tests/integration/diary-tags.test.ts
T009 apps/server/tests/integration/tag-visibility.test.ts

# 画面のテスト(別ファイル)
T010 apps/web/tests/tag-input.test.tsx
T011 apps/web/tests/diary-tags.test.tsx + diary-view.test.tsx
T012 apps/web/tests/diary-editor.test.tsx + draft-store.test.ts
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1・2 を終える
2. Phase 3(US1)を終える → タグを付けて表示できる状態で確認する
3. ここで止めても、タグの付け外しと表示の価値がある

### Incremental Delivery

1. US1(タグ付け)→ US2 + US4 + US5 のサーバー(タグの検索と閲覧範囲)→ 性能の計測 → US2 の画面 → US3(キーワード)→ US4・US5 の E2E → エクスポート・インポート → Polish
2. 閲覧範囲(US4、P1)は、検索 API を公開する前(T025)にテストで固定する

## 受け入れ条件の対応表

spec.md のすべての受け入れ条件・要件・成功基準を、少なくとも1つのタスクで扱う。

| 対象 | タスク |
|---|---|
| US1-1〜3 | T008、T012、T013、T014、T018 |
| US1-4、US1-5、US1-6、US1-7 | T002、T008、T010、T016 |
| US1-8 | T009、T010、T013、T015、T016 |
| US1-9 | T012、T013、T018 |
| US1-10 | T011、T017 |
| US1-11 | T008、T010、T011 |
| US1-12 | T012、T018 |
| US1-13、US1-14 | T009、T013 |
| US2-1〜4 | T019、T025、T027、T028 |
| US2-5 | T027、T028、T030 |
| US2-6 | T019、T027、T028 |
| US3-1〜6 | T031、T033、T034 |
| US3-7 | T002、T019、T027、T033 |
| US4-1、US4-2 | T020、T025 |
| US4-3〜US4-7 | T020、T025、T036 |
| US4-8 | T020、T028 |
| US4-9 | T009、T020 |
| US5-1、US5-3 | T021、T036 |
| US5-2 | T031 |
| US5-4 | T020 |
| US5-5 | T009、T036 |
| US5-6 | T011、T036 |
| Edge Cases(空白だけ・`#` だけ・空白でタグを区切る・マークアップ・改行をまたぐ・1行日記・同じ日付・自分の非公開・インポートの不正・開いたときの閲覧不可・切断) | T002、T010、T019、T020、T021、T027、T031、T032、T038 |
| FR-001〜FR-010 | T008〜T018、T030 |
| FR-011〜FR-015 | T019、T021、T025、T027、T031、T034 |
| FR-016、FR-016a、FR-017 | T009、T020、T036 |
| FR-016b | T012、T018 |
| FR-018 | T027、T028、T030 |
| FR-019 | T022、T027、T028、T044 |
| FR-020 | T002、T008、T010、T011、T019 |
| FR-021 | T004、T005、T042 |
| FR-022 | T037〜T040 |
| FR-023 | T004、T005、T031、T044 |
| FR-024 | T008、T020 |
| FR-025 | T041 |
| FR-026 | T027、T032、T013 |
| SC-001 | T013 |
| SC-002 | T026、T034 |
| SC-003 | T019、T031 |
| SC-004 | T009、T020、T036 |
| SC-005 | T004、T022、T042、T044 |
| SC-006 | T031、T044 |
| SC-007 | T010、T013、T027、T028、T043 |
