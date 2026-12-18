---

description: "ノートの表紙に、ストーリーのようにテキスト・絵文字を自由に配置して飾る の実装タスク"
---

# Tasks: ノートの表紙に、ストーリーのようにテキスト・絵文字を自由に配置して飾る

**Input**: Design documents from `/specs/035-cover-story-decorations/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, contracts/export-format.md, quickstart.md, ADR-0024

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**(テストのコミットと実装のコミットをまとめて push する)。既存の振る舞いを確かめるだけのテスト(CASCADE による削除など)は、書いた時点で通ってよい(その旨をコミットメッセージに書く)。

**ID の注記**: T052・T053 は Spec Auditor の指摘(L4)で後から加えた。既存のタスクの番号と、引き継ぎで参照した番号を変えないよう末尾の番号を使い、Phase 9 の中で T049 の後・T050 の前に置く(実行の順番は記載の順)。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。エクスポート・インポート・退会・ログ(FR-023〜FR-026)は特定のストーリーに属さないため、ストーリーの後の横断の Phase に置く。

**コミットメッセージ**: 英語の Conventional Commits、末尾に `(035)`(例: `test: add cover decoration schema tests (035)`)。

## 既存テストの変更の記録(憲章 V)

次の既存テストは、本仕様による応答・形式の追加で期待値が変わる。**期待値を新しい振る舞いに置き換える(削除・無効化・緩和はしない)**。各テストのコメントとコミットメッセージに「035 FR-xxx による仕様変更」と理由を書く。

| 既存のテスト | 変える内容 | 理由(本仕様) | タスク |
|---|---|---|---|
| `apps/server/tests/integration/notebook-pages.test.ts` の応答を `toEqual({ items, hasOlder, hasNewer, latestDate })` で比べるもの | 期待値に `coverDecorations`(飾りなしは `[]`)を加える | `NotebookSlice` に `coverDecorations` が加わる(contracts/api.md) | T011 |
| `apps/server/tests/integration/notebook-covers.test.ts` の `Object.keys(item).sort()` が `['author', 'latestDate']` であること(表紙に余計な情報を載せない確認) | `['author', 'coverDecorations', 'latestDate']` にする。`coverDecorations` 以外が増えないことの確認は残す | FR-019(表紙の一覧に飾りを表示する) | T030 |
| `apps/server/tests/integration/export.test.ts` の `schemaVersion` の期待値 `4` | `5` にし、`coverDecorations` を確かめる | FR-023、contracts/export-format.md | T039 |
| `apps/web/tests/import.test.ts` の「対応していない版」の例 `schemaVersion: 5`(3箇所) | `6` にする | schemaVersion 5 が対応する版になる(contracts/export-format.md) | T041 |
| `apps/web/tests/` で `NotebookSlice`・`NotebookCover` の値を作るテスト(`notebook.test.tsx`・`notebook-covers.test.tsx`・`notebook-today.test.tsx`・`notebook-state.test.ts`・`social.test.tsx`)と `covers.test.tsx` の `FrontCover` の呼び出し | 値に `coverDecorations: []`、`FrontCover` に `decorations={[]}` を加える(既存の期待値は変えない) | 型の追加(data-model.md §4)。0 個の表紙は 027 と同じ表示(spec Edge Cases) | T008、T012、T031 |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US5)
- パスはリポジトリのルートからの相対パス
- `apps/web/src/features/cover/CoverEditorPage.tsx`・`apps/web/tests/cover-editor.test.tsx`・`e2e/cover-decorations.spec.ts`・`apps/web/src/features/notebook/Notebook.tsx`・`apps/web/tests/notebook.test.tsx`・`apps/server/src/social/notebook.ts`・`apps/web/src/styles.css` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定の追加なし。research.md §9)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのストーリーが使う飾りの規則、テーブルと暗号化、表示の部品

**⚠️ CRITICAL**: US1〜US5 はこの Phase の後に始める

- [x] T001 [P] `packages/shared/tests/cover.test.ts`(新規)に、data-model.md §1 の表のすべての行を確かめるテストを書く: 5つのキーだけ(未知のキーは不可)、`kind` の値、テキストの 1・50・51 書記素(結合の絵文字・結合文字を含む書記素の数え方)、UTF-16 の長さの境界(書記素が 50 以下で `length` が 200 は受け付け・201 は `too_long`。例: `a` + 結合文字 `U+0301` を 199 個連ねた1書記素(200)と 200 個(201)、肌の色付きの ZWJ の絵文字 `👩🏻‍❤️‍💋‍👩🏼`(15 単位)を 13 個 + `abcde`(200)と 14 個(210)。data-model.md §1 の「UTF-16 の長さの上限」)、空白だけ・`\n`・`\r`・`\t`・`U+2028`・`U+2029` の拒否、絵文字の `🌸`・`👍🏽`(肌の色)・`👨‍👩‍👧`(ZWJ)・`🇯🇵`(国旗)・`1️⃣`(キーキャップ)・`☺️`・`🫩`(Emoji 16.0。T052 で使う)の受け付けと、`a`・`🌸🌸`・`🌸a`・`©`・肌の色の修飾子だけ・空の拒否、`x`・`y` の 0・1・-0.01・1.01・`NaN`・`Infinity`・文字列の扱い、`size` の 0.05・1・0.049・1.01、集まりの 0・20・21 個、`clampCenter`・`clampSize`。違反のコード(`empty`・`too_long`・`invalid_char`・`not_single_emoji`・`out_of_range`)も確かめる。失敗を確かめる(FR-003、FR-003a、FR-005、FR-009、FR-010)
- [x] T002 `packages/shared/src/cover.ts`(新規)に、data-model.md §1 の型 `CoverDecoration`・定数(`COVER_TEXT_MAX_UNITS` = 200 を含む)・`coverDecorationSchema`(書記素の上限と UTF-16 の長さの上限を同じ規則の中で確かめ、どちらの違反も `too_long`)・`coverDecorationsSchema`・`isSingleEmoji`(`Intl.Segmenter` と `/^\p{RGI_Emoji}$/v`)・`clampCenter`・`clampSize` を実装し、`packages/shared/src/index.ts` から公開して T001 を通す。書記素の数え方は既存の `graphemeLength`(`schemas.ts`)を使う(憲章 VII)
- [x] T003 [P] `apps/server/tests/integration/cover-migration.test.ts`(新規)に、既存の `tests/helpers/migrations.ts` の `migrateUpTo` で 0004 まで適用した DB に利用者・日記(タグ・お気に入り付き)を入れ、すべてのマイグレーションを適用したあと、(a) 既存の利用者・日記がそのまま読める、(b) `cover_decorations` が空、(c) `cover_decorations` が `user_id`(PK、`users` への `ON DELETE CASCADE`)・`content_enc`(bytea NOT NULL)・`key_version`(integer NOT NULL)だけを持ち、日時の列がない、を確かめるテストを書く。失敗を確かめる(憲章 IV、data-model.md §2)
- [x] T004 `apps/server/src/platform/db/schema.ts` に `coverDecorations` テーブルを加え、`npm run db:generate -w @diary/server` で `apps/server/drizzle/0005_cover_decorations.sql` と `meta/` を生成して T003 を通す。既存の `apps/server/tests/integration/schema.test.ts` がテーブルの一覧を確かめていれば、`cover_decorations` を加える(新しいテーブルの追加のため。期待値の緩和ではない)
- [x] T005 [P] `apps/server/tests/integration/cover-storage.test.ts`(新規)に、`apps/server/src/cover/repository.ts` の関数について、(a) `saveCover(userId, decorations)` で1行になり、DB の生の `content_enc` に飾りの文字(テキスト・絵文字)・数値の JSON が平文で含まれない、(b) `loadCover` が同じ値・同じ順番を返す、(c) 0 個の保存で行が削除され、`loadCover` は `[]`、(d) 2回の保存で後の値が残る(1行のまま)、(e) 他の利用者の行の `content_enc`・`key_version` を写すと `loadCover` が失敗する(AAD)、(f) 復号できても JSON が不正・未知のキー・規則違反なら失敗し、エラーのメッセージに飾りの文字を含まない、(g) `coversFor(tx, viewerCondition, ownerIds)` が条件を満たす所有者の飾りだけを `Map` で返す、を確かめるテストを書く。失敗を確かめる(FR-020、plan T8、T9)
- [x] T006 `apps/server/src/cover/repository.ts`(新規)に、`sealCover`・`readCover`(`aad('cover.decorations', userId)`、strict な `{ decorations }` と `coverDecorationsSchema` で検証、不正なら内容を含まない `Error('保存されている表紙の飾りが不正です')`)・`loadCover`・`saveCover`(0 個は `DELETE`、それ以外は `INSERT … ON CONFLICT (user_id) DO UPDATE`)・`coversFor` を実装し、T005 を通す
- [x] T007 [P] `apps/web/tests/covers.test.tsx` に、`FrontCover` に `decorations` を渡すと `.cover-decorations[role=group][aria-label="表紙の飾り"]` の中に配列の順番で `.cover-decoration` が描かれ、各要素の `style` の `--x`・`--y`・`--size` が数値の文字列であること、絵文字に `cover-decoration--emoji` が付くこと、`<img src=x onerror=alert(1)>` などの文字が文字のまま描かれ要素が作られないこと、0 個なら `.cover-decorations` がなく 027 と同じ DOM であること、表紙の中にフォーカスできる要素がないこと(027 の契約)を確かめるテストを加える。`apps/web/tests/cover-look.test.ts` に、`--cover-decoration-ink` と板の色(`--cover-board`)の比 ≥ 4.5、`.cover-board` に `container-type: inline-size`、層の `z-index` が「飾りの層 < リング < ラベル」の順、`.cover-decorations` に `overflow: hidden` を確かめるテストを加える。失敗を確かめる(FR-006、FR-007a、FR-016、FR-017、contracts/ui.md §1)
- [x] T008 `apps/web/src/features/notebook/Covers.tsx` に `CoverDecorationLayer` と `FrontCover` の必須の引数 `decorations` を、`apps/web/src/styles.css` に contracts/ui.md §1 の規則とトークン(強制カラーを含む)を実装し、T007 を通す。`FrontCover` の既存の呼び出し(`FeedPage.tsx`・`Notebook.tsx` の表紙と `SheetCopy`)は、この時点では `decorations={[]}` を渡す(US1・US4 で API の値に置き換える)。既存の Web のテストの `FrontCover` の呼び出しに `decorations={[]}` を加える(「既存テストの変更の記録」)。既存の `apps/web/tests/paper-look.test.ts`・`cover-look.test.ts` の 027 の検査が通ることを確かめる

**Checkpoint**: 規則・テーブル・暗号化・表示の部品がそろう。027 の表紙の見た目は変わらない

---

## Phase 3: User Story 1 - 自分の表紙にテキストと絵文字を置いて飾る (Priority: P1) 🎯 MVP

**Goal**: 自分のノートの表紙から編集画面を開き、テキスト・絵文字を追加して動かし、大きさを変えて保存すると、自分のノートの表紙に同じ見た目で表示される

**Independent Test**: A で自分のノートの表紙から「表紙を編集」を開き、「2027年の日記」と「🌸」を追加・移動・拡大して保存する。ノートの表紙に同じ位置・大きさで表示され、別の端末・360px でも同じであること(spec US1 の Independent Test)

### Tests for User Story 1 ⚠️

- [x] T009 [P] [US1] `apps/server/tests/integration/cover.test.ts`(新規)に、(a) `GET /api/v1/me/cover` は飾りなしで `{ decorations: [] }`、(b) `PUT` で保存した値・順番を `GET` で同じに返す(サーバーは丸めない)、(c) `PUT` の 422: JSON でない・`decorations` なし・未知のキー(`field: 'decorations'`, `invalid`)、21 個(`too_many`)、各飾りの違反(`field: 'decorations.<i>.<key>'` とコード)、64 KiB を超える本文(`too_large`)で、いずれも何も保存されない、(d) 422 の本文に飾りの値が含まれない、(e) 0 個の `PUT` で `GET` が `[]`、(f) 2回の `PUT` で後の値が残る、(g) 未ログインは 401、(h) `PUT`・`POST`・`DELETE` の `/api/v1/users/<他人>/cover` が 404 で、他人の飾りが変わらない、を確かめるテストを書く。失敗を確かめる(contracts/api.md、FR-002、FR-014、FR-020、plan T3、T5、T6)
- [x] T010 [US1] `apps/server/src/cover/routes.ts`(新規)に `GET /me/cover`・`PUT /me/cover`(`requireAuth('full')`、`bodyLimit` 64 KiB で超過は 422、`coverDecorationsSchema` の違反を contracts/api.md の `fieldErrors` に写す)を実装し、`apps/server/src/app.ts` に登録、`packages/shared/src/api.ts` に `CoverDecorations` を加えて T009 を通す

- [x] T011 [P] [US1] `apps/server/tests/integration/notebook-pages.test.ts` に、本人の `GET /users/<本人>/notebook` のすべての読み方(なし・`date`・`before`・`after`・`start=oldest`)の応答に `coverDecorations` があり、保存した値・順番であること、飾りなしは `[]`、日記0件の本人のノートでも返ることを確かめるテストを加える。既存の `toEqual` に `coverDecorations: []` を加える(「既存テストの変更の記録」)。失敗を確かめる(FR-015、contracts/api.md)
- [x] T012 [US1] `packages/shared/src/api.ts` の `NotebookSlice` に `coverDecorations` を加え、`apps/server/src/social/notebook.ts` の `GET /users/:handle/notebook` で、`items`・`latestDate` と同じトランザクション・同じ `where` で `coversFor` を使って飾りを読み、応答に加えて T011 を通す。Web のテストで `NotebookSlice` の値を作る箇所に `coverDecorations: []` を加える(型の追従)。既存の `apps/server/tests/perf/notebook.perf.test.ts` が通ることを確かめる

- [ ] T013 [P] [US1] `apps/web/tests/notebook.test.tsx` に、(a) 応答の `coverDecorations` がノートの表紙と、めくりの写し(`SheetCopy`。`aria-hidden` の枠の中)の表紙に描かれる、(b) 自分のノート(`own`)で表紙を表示しているときだけ「表紙を編集」(`href="/cover/edit"`)が表紙の部品の外にあり、日記のページ・裏表紙・他人のノートにはない、を確かめるテストを加える。失敗を確かめる(FR-001、FR-002、FR-015、contracts/ui.md §2)
- [ ] T014 [US1] `apps/web/src/features/notebook/notebook-state.ts`(応答の `coverDecorations` を `latestDate` と同じく状態に持つ)と `apps/web/src/features/notebook/Notebook.tsx`(`FrontCover`・`SheetCopy` に渡す、「表紙を編集」のリンク)を実装し、T013 を通す。`apps/web/tests/notebook-state.test.ts` の値の追従を含む

- [ ] T015 [P] [US1] `apps/web/tests/cover-editor-state.test.ts`(新規)に、data-model.md §5 の reducer の `add`(中央・`size: 0.12`・末尾・選択、20 個で `limit`、絵文字が1つでなければ `not_single_emoji`、空白だけのテキストは追加しない)、`select`・`deselect`、`moveTo`・`moveBy`(0〜1 に収める)、`resizeTo`・`scale`(0.05〜1 に収める)、`prepareSave`(空白だけのテキストを除き、除いた数で `removed_empty`、値を小数第4位で丸める)、`dirty` を確かめるテストを書く。失敗を確かめる(FR-003〜FR-006、FR-009、FR-010)
- [ ] T016 [US1] `apps/web/src/features/cover/cover-editor-state.ts`(新規)に reducer と `dirty` を実装し、T015 を通す(規則は `@diary/shared` の `cover.ts` を使う。憲章 VII)

- [ ] T017 [P] [US1] `apps/web/tests/cover-editor.test.tsx`(新規。jsdom、`api` をモック)に、(a) 開くと `GET /me/cover` を読み、保存済みの飾りを編集の板に描く(US1-1)、(b) `GET` が失敗したら編集の板を出さずに失敗を示す、(c) 入力欄と「テキストを追加」「絵文字を追加」で飾りが中央に追加されて選ばれ(`aria-pressed="true"`)、不正な絵文字では案内が出る(US1-2、FR-003a)、(d) 「上へ」「下へ」「左へ」「右へ」「大きく」「小さく」のボタンで値が変わり、100% を超えない(US1-4)、(e) 20 個で追加のボタンが `disabled` になり理由が出る、(e2) 書記素が 50 以下でも UTF-16 の長さが 200 を超える入力で「文字が長すぎます」が出て追加されない、(e3) 空白だけのテキストの飾りがある状態で「保存」すると、その飾りを除いた集まりを `PUT` し、除いたことの知らせ(`role="status"`)が画面に出る(FR-010、spec Edge Cases)、(f) 「保存」で `PUT /me/cover` に編集中の集まりを送り、成功で「保存しました」を示して `/users/<自分>?cover=front` へ移る(US1-5)、(g) 「キャンセル」で `PUT` を送らずに移る(US1-8)、(h) 飾りの文字のマークアップが文字のまま、(i) すべての操作のボタンに名前がある、を確かめるテストを書く。失敗を確かめる(contracts/ui.md §3)
- [ ] T018 [US1] `apps/web/src/features/cover/CoverEditorPage.tsx`(新規。追加・選択・移動と大きさのボタン・保存・キャンセル・知らせ)、`apps/web/src/routes.tsx` の `/cover/edit`、`apps/web/src/styles.css` の編集画面の規則(編集の板 `min(100%, 24rem)`・`touch-action: none`・選択の枠・ボタン 44px 以上・折り返し、**表示用の層の `pointer-events: none` を編集の板では `.cover-editor .cover-decorations { pointer-events: auto }` で上書きする**(contracts/ui.md §1・§3。上書きしないと飾りのボタンをポインタで選べない。ラベルの下に入った飾りは Tab で選べる))を実装し、T017 を通す。飾りの描画は `CoverDecorationLayer` を使い、飾りをボタンとして描く形を引数で切り替える(憲章 VII)

- [ ] T019 [P] [US1] `e2e/cover-decorations.spec.ts`(新規)に US1 の受け入れ条件を書く: 自分のノートの表紙から編集画面を開く(US1-1)、テキスト・絵文字の追加(US1-2)、マウスのドラッグで右上へ動き、表紙の外へのドラッグで中心が端で止まる(US1-3、FR-006)、`mobile-360` のプロジェクトで1本指のドラッグと2本指のピンチ(CDP のタッチ、または `page.touchscreen` と合成の `PointerEvent`)で動く・大きさが変わる(FR-012)、「大きく」で 100% を超えない(US1-4)、保存後のノートの表紙で編集画面と同じ位置(表紙の幅の 2% 以内。SC-002)・大きさ(US1-5)、別のブラウザコンテキストでログインして同じ表示(US1-6)、360px とデスクトップで同じ割合・横スクロールなし(US1-7、SC-004)、キャンセルで変わらない(US1-8)。あわせて、すべての画面で `securitypolicyviolation` が 0 件、同じ配信元以外への要求が 0 件であることを確かめる(FR-028、plan T5、T11)。失敗を確かめる
- [ ] T020 [US1] `apps/web/src/features/cover/use-cover-gestures.ts`(新規。Pointer Events のドラッグ・2点のピンチ、`setPointerCapture`、板の `getBoundingClientRect()` による割合への変換、`pointercancel` の扱い)を実装して `CoverEditorPage.tsx` で使い、T019 を通す

**Checkpoint**: 自分の表紙を飾って保存し、自分のノートで見られる(MVP)

---

## Phase 4: User Story 2 - 飾りを直す・消す (Priority: P1)

**Goal**: 保存済みの飾りの文字・位置・大きさ・重なり順を後から変え、1つずつ・すべてを消せる

**Independent Test**: 飾りが2つある A の表紙で、1つの文字を書き換え、もう1つを削除して保存し、表紙に書き換えた1つだけが表示されること(spec US2 の Independent Test)

### Tests for User Story 2 ⚠️

- [ ] T021 [P] [US2] `apps/web/tests/cover-editor-state.test.ts` に `editText`(51 文字目で `too_long`、テキストの飾りだけ)、`remove`(選択が外れる)、`toFront`・`toBack`(配列の順番)のテストを加え、`apps/web/tests/cover-editor.test.tsx` に、保存済みの飾りを選んで「文字を変更」「削除」「最前面へ」「最背面へ」を使い、`PUT` の本文がその結果(順番を含む)になること、何も選んでいないときこれらのボタンが `disabled` であることを確かめるテストを加える。失敗を確かめる(US2-1、US2-2、US2-4、FR-007)
- [ ] T022 [US2] `apps/web/src/features/cover/cover-editor-state.ts` に `editText`・`remove`・`toFront`・`toBack` を、`apps/web/src/features/cover/CoverEditorPage.tsx` に「文字を変更」「削除」「最前面へ」「最背面へ」のボタンを実装し、T021 を通す

- [ ] T023 [P] [US2] `apps/web/tests/notebook.test.tsx` に、飾りのある自分の表紙でだけ「すべての飾りを消す」が表紙の部品の外にあり、選ぶと確認が出て、やめると要求を送らず、確認すると `PUT /me/cover` に `{ decorations: [] }` を送って飾りのない表紙になり、失敗なら理由を示して表紙を変えないことを確かめるテストを加える。飾りのない表紙・他人のノートには出ないことも確かめる。失敗を確かめる(US2-3、FR-008、contracts/ui.md §2)
- [ ] T024 [US2] `apps/web/src/features/notebook/Notebook.tsx` に「すべての飾りを消す」(確認、`PUT`、状態の `coverDecorations` の更新、失敗の表示)を実装し、T023 を通す

- [ ] T025 [US2] `e2e/cover-decorations.spec.ts` に US2 の受け入れ条件(US2-1〜US2-4。保存後も重なり順が保たれる)を加え、通ることを確かめる(US1・US2 の実装で通る。通らなければ原因を直すタスクを追加する)

**Checkpoint**: 飾りの作成・変更・削除・全消去がそろう

---

## Phase 5: User Story 3 - キーボードやボタンだけで飾りを編集する (Priority: P2)

**Goal**: ドラッグ・ピンチを使わず、キーボードと画面のボタンだけですべての編集ができ、読み上げで飾りの種類・内容・選択状態が分かる

**Independent Test**: マウスを使わず、Tab・矢印キー・Enter と画面のボタンだけで、テキストの飾りを追加し、右へ動かし、大きくし、保存できること(spec US3 の Independent Test)

### Tests for User Story 3 ⚠️

- [ ] T026 [P] [US3] `apps/web/tests/cover-editor.test.tsx` に、(a) 飾りのボタンの名前が「テキストの飾り: <文字>」「絵文字の飾り: <文字>」で `aria-pressed` が選択状態(US3-5)、(b) Tab で飾りのボタン → 操作のボタンの順にフォーカスが移り、Enter・Space で選ぶ(US3-1)、(c) 選んだ飾りで矢印キーが 2%、Shift+矢印が 10% 動かす(US3-2)、(d) `+`・`=`・`-` で 1.2 倍・1/1.2 倍(US3-3)、(e) Delete・Backspace で削除(入力欄にフォーカスがあるときは文字の削除で、飾りを消さない)(US3-4)、(f) Esc で選択を外す、(g) 知らせが `role="status"`、保存の失敗が `role="alert"`、を確かめるテストを加える。失敗を確かめる(FR-013、contracts/ui.md §3)
- [ ] T027 [US3] `apps/web/src/features/cover/CoverEditorPage.tsx` に、編集の板のキーボードの操作(`keydown` を編集の板で受け、入力欄のキーは横取りしない)と、飾りのボタンの名前・状態を実装し、T026 を通す
- [ ] T028 [US3] `e2e/cover-decorations.spec.ts` にキーボードだけ(`page.keyboard`)の追加・選択・移動・大きさ・重なり順・削除・保存(SC-003)と、`mobile-360` でボタンのタップだけの同じ操作を加え、`e2e/accessibility.spec.ts` に編集画面(飾りを選んだ状態を含む)と飾りのある表紙(ノート・一覧)を axe の対象として加える。拡大200%(幅 640px 相当)で編集画面に横スクロールがないことを確かめる(FR-011)。通ることを確かめる

**Checkpoint**: マウス・タッチなしで全操作ができる

---

## Phase 6: User Story 4 - 飾った表紙をノートのどこからでも見る (Priority: P2)

**Goal**: 持ち主のノートを閲覧できるフォロー中の人が、「みんなの日記」の表紙の一覧と相手のノートの表紙で同じ飾りを見られる。閲覧できない人には飾りの有無も提供しない

**Independent Test**: A の表紙が、A のノートの「前のページ」「表紙へ」の両方で飾り付きで表示され、閲覧できる B の一覧と A のノートに同じ飾りが表示され、閲覧できない C には飾りが提供されないこと(spec US4 の Independent Test)

### Tests for User Story 4 ⚠️

- [ ] T029 [P] [US4] `apps/server/tests/integration/cover-visibility.test.ts`(新規)に、A が飾りを保存した状態で、(a) 承認済みでフォローする B の `GET /users/<A>/notebook` と `GET /feed/notebooks` に同じ `coverDecorations`(値・順番)がある(US4-4、US4-5)、(b) A が変えて保存すると B の次の応答が変わる(US4-7)、(c) フォローしていない C・承認前の D・ブロックの関係(どちらの向きも)・A が非公開の場合に、ノートは 404・一覧に A がいない(US4-6)、(d) フォローの解除・承認の取り消し・ブロック・非公開への変更の直後から同じく提供されない(FR-029)、(e) 飾りのある A と飾りのない利用者の、C から見た 404 の状態・本文・`content-type`・`content-length` が同じ(SC-006)、(f) `GET /users/<A>`・`/users/<A>/diaries`・`/feed`・検索・日記の単体・反応・`/me/calendar` 相当の B の応答に飾りの文字が含まれない(plan T2)、(g) 一覧に複数の所有者があるとき、それぞれ自分の飾りだけが付き、飾りのない所有者は `[]`、を確かめるテストを書く。失敗を確かめる(FR-019、FR-029、plan T1、T2)
- [ ] T030 [US4] `packages/shared/src/api.ts` の `NotebookCover` に `coverDecorations` を加え、`apps/server/src/social/notebook.ts` の `coverPage` を読み取り専用(`repeatable read`)のトランザクションにして、ページの所有者の飾りを `coversFor`(`feedOwnerCondition(viewer)` と `users.id IN (…)`)で1回で読み、各表紙に加えて T029 を通す。`apps/server/tests/integration/notebook-covers.test.ts` のキーの確認を置き換える(「既存テストの変更の記録」)。既存の `notebook.perf.test.ts` が通ることを確かめる

- [ ] T031 [P] [US4] `apps/web/tests/notebook-covers.test.tsx` に、「みんなの日記」の一覧の各表紙に応答の `coverDecorations` が描かれ、飾りがあればリンクに `aria-describedby` で「表紙の飾り: 2027年の日記、🌸」の補足が付き(リンクの名前は 027 のまま。FR-018)、一覧に「表紙を編集」がないことを確かめるテストを加える。`NotebookCover` の値を作るテストに `coverDecorations: []` を加える(型の追従)。失敗を確かめる(FR-002、FR-018、FR-019)
- [ ] T032 [US4] `apps/web/src/features/social/FeedPage.tsx` で `FrontCover` に `coverDecorations` を渡し、補足の要素と `aria-describedby` を実装して T031 を通す

- [ ] T033 [US4] `e2e/cover-decorations.spec.ts` に US4 の受け入れ条件を加える: A の最初のページから「前のページ」、途中のページから「表紙へ」で飾りのある表紙(US4-1、US4-2)、ラベルが飾りに隠れない(飾りをラベルの位置に置いても、ラベルの要素が最前面。`elementFromPoint` で確かめる。US4-3、SC-004)、B の一覧と A のノートに同じ飾りで「表紙を編集」がない(US4-4、US4-5)、C には A の表紙がなく、ノートは開けない(US4-6)、A の変更が B に反映される(US4-7)。通ることを確かめる

**Checkpoint**: 閲覧範囲を広げずに、閲覧できる人に飾りが見える

---

## Phase 7: User Story 5 - 編集中の内容が失われない (Priority: P2)

**Goal**: 保存前にタブを閉じたり保存に失敗したりしても編集中の飾りが失われず、保存・キャンセル・破棄の後は端末に残らない

**Independent Test**: 飾りを追加して保存せずにタブを閉じ、開き直すと復元できる。通信を切って保存すると失敗が示され、内容が残る(spec US5 の Independent Test)

### Tests for User Story 5 ⚠️

- [ ] T034 [P] [US5] `apps/web/tests/draft-store.test.ts` に、`saveCoverDraft`・`loadCoverDraft`・`clearCoverDraft` がキー `<user>:cover` だけを読み書きし、利用者ごとに分かれ、`listNewDraftDates` に現れず、`clearAllDrafts` で消え、保持した値が規則を満たさなければ `loadCoverDraft` が例外を投げて値を消さない、を確かめるテストを加える。失敗を確かめる(FR-022、data-model.md §3)
- [ ] T035 [US5] `apps/web/src/lib/draft-store.ts` に `saveCoverDraft`・`loadCoverDraft`・`clearCoverDraft` を実装し、T034 を通す(データベース名・バージョン・ストアは変えない。ADR-0007)

- [ ] T036 [P] [US5] `apps/web/tests/cover-editor.test.tsx` に、(a) 変更すると下書きを保持し、保存済みと同じに戻すと消す、(a2) ドラッグの途中(`pointermove` の連続)では `saveCoverDraft` を呼ばず `pointerup` で1回だけ呼ぶ、矢印キーの連続の押下では最後の押下から 300ms 後に1回だけ呼ぶ(フェイクタイマー)、(b) 開いたとき下書きがあれば「復元する」「破棄する」が出て、復元で下書きの内容、破棄で保存済みの内容になり下書きが消える(US5-2)、(c) 不正な下書きは復元せずに知らせ、消さない、(d) 保存の成功・キャンセルで下書きが消える(US5-4)、(e) 保存の失敗(状態 0 = 接続なし)で「インターネットに接続してから、もう一度保存してください」、その他の失敗で「保存できませんでした」を示し、編集中の内容と下書きが残る(US5-3、FR-021)、(f) 保存していない変更があるときのアプリ内の移動で確認が出て、「保存」「キャンセル」での移動では出ない(US5-1)、を確かめるテストを加える。`useLeaveGuard` が文言を引数で受け取り、既定の文言(コメント)が変わらないことを確かめるテストを、既存の `comment-section.test.tsx` の近くに加える。失敗を確かめる
- [ ] T037 [US5] `apps/web/src/lib/use-leave-guard.ts` に文言の引数(既定は今のコメントの文言)を加え、`apps/web/src/features/cover/CoverEditorPage.tsx` に下書きの保持・復元・破棄・消去(**書き込みの頻度**: ドラッグ・ピンチの途中の `pointermove` では書かず `pointerup`・`pointercancel` で書く、ボタン・キー・文字の変更は最後の変更から 300ms 間引いて書く、`pagehide` では待たずに書く。data-model.md §3)と、保存の失敗の表示、`useLeaveGuard(dirty, '保存していない表紙の編集があります。この画面を離れますか?')` を実装して T036 を通す

- [ ] T038 [US5] `e2e/cover-decorations.spec.ts` に US5 の受け入れ条件を加える: 別の画面へ移ろうとすると確認(US5-1)、タブを閉じて開き直すと復元・破棄を選べる(US5-2)、`context.setOffline(true)` で保存すると接続が必要と示され内容が残る(US5-3)、保存・キャンセルの後に IndexedDB `diary-drafts` に `<user>:cover` がなく、`localStorage`・`sessionStorage` に飾りの文字がない(US5-4、plan T10)。通ることを確かめる

**Checkpoint**: すべてのユーザーストーリーがそろう

---

## Phase 8: 横断(エクスポート・インポート・退会・ログ・運用の確認)

**Purpose**: 飾りを日記データと同じ水準で扱う(FR-020〜FR-027)

- [ ] T039 [P] `apps/server/tests/integration/export.test.ts` に、manifest が `schemaVersion: 5` で、最上位に `coverDecorations` を必ず持ち(飾りなしは `[]`)、保存した値・順番であること、他の利用者の飾りを含まないことを確かめるテストを加える。既存の版の期待値を 5 にする(「既存テストの変更の記録」)。失敗を確かめる(FR-023、contracts/export-format.md)
- [ ] T040 `apps/server/src/diaries/export.ts` の `EXPORT_SCHEMA_VERSION` を 5 にし、`loadCover` で読んだ飾りを `coverDecorations` として manifest に加えて T039 を通す

- [ ] T041 [P] `apps/web/tests/import.test.ts` に、contracts/export-format.md のインポートの表のすべての行(配列でない・ない・21 個で飾りをすべて取り込まない、各違反でその飾りだけを「表紙の飾り N 番目」と理由で示し残りを順番どおり `PUT`。UTF-16 の長さの境界: 書記素 50 以下で `length` 200 の飾りは取り込み、201 の飾りは「文字が空か、長すぎます(50 文字まで)」で除く。画面の検証を通った飾りがサーバーで `too_long`・`too_large` にならないこと)、schemaVersion 1〜4 で `/me/cover` を呼ばない、`GET /me/cover` が1つ以上なら `PUT` せずに「表紙の飾りはすでにあるため取り込みませんでした」、飾りの取り込みが日記より前、飾りの要求の接続の切断・401 で中断、飾りの失敗があっても日記の取り込みを続ける、`schemaVersion: 6` を拒否する、を確かめるテストを加える。既存の「対応していない版」の例を 6 にする(「既存テストの変更の記録」)。失敗を確かめる(FR-024、plan T7)
- [ ] T042 `apps/web/src/features/profile/import.ts` に manifest の schemaVersion 5(`coverDecorations: z.unknown()`)と飾りの検証・取り込み(`ImportResult` に `cover: { imported: number; skippedExisting: boolean; failed: { index: number; reason: string }[] } | null`)を、`apps/web/src/features/profile/ProfilePage.tsx` に結果の表示を実装し、T041 を通す。`apps/web/tests/profile.test.tsx` に結果の表示のテストがあれば同じタスクで先に加える
- [ ] T043 [P] `docs/export-format.md` を contracts/export-format.md のとおり schemaVersion 5 に改訂し、4 を「以前の形式」の節に移す(文書。TDD の対象外)

- [ ] T044 [P] `apps/server/tests/integration/account-delete.test.ts` に、飾りのある利用者の退会で `cover_decorations` の行が消えること、`apps/server/tests/integration/log-safety.test.ts` に、飾りの保存・422・ノート・表紙の一覧・エクスポートの経路で、飾りのテキスト・絵文字がログに出ないことを確かめるテストを加える(CASCADE と既存のログの規則で、書いた時点で通ってよい。通らなければ失敗として扱い、次のタスクで直す)(FR-025、FR-026、plan T8、T12)
- [ ] T045 [P] `apps/server/tests/integration/verify-restore.test.ts` に、飾りの行の復号の確認(件数と失敗の数)のテストを加え、失敗を確かめる
- [ ] T046 `apps/server/src/platform/db/verify-restore.ts` に飾りの復号の確認を、`scripts/verify-encryption.ts` に飾りのテキスト(2文字以上)を平文の検査の対象に加え、T045 を通す(research.md §10)

- [ ] T047 [P] `apps/web/tests/privacy.test.tsx` に、プライバシーポリシーに表紙の飾りの保存・表示の範囲・エクスポート・削除の説明があることを確かめるテストを加え、失敗を確かめる
- [ ] T048 `apps/web/src/features/legal/PrivacyPage.tsx` に research.md §12 の説明を加え、T047 を通す

---

## Phase 9: Polish & Cross-Cutting Concerns

- [ ] T049 `e2e/cover-decorations.spec.ts` にダークモードで飾りの文字が板の上で読めること(axe の色のコントラスト)と、動きを減らす設定(`reducedMotion: 'reduce'`)でドラッグ・大きさの変更が即座に反映されることを加え、`e2e/notebook-covers.spec.ts`・`notebook-cover-jump.spec.ts`・`notebook-look.spec.ts`・`notebook.spec.ts`・`my-notebook.spec.ts` が変えずに通る(027・028 の見た目・動きを変えない。FR-030)ことを確かめる
- [ ] T052 `e2e/cover-decorations.spec.ts` に FR-003a の確かめを加える: 対象の端末のフォントにない可能性が高い新しい RGI の絵文字(例: Emoji 16.0 の `🫩`。`isSingleEmoji` で受け付けることは T001 で確かめる)とテキストの飾りを保存し、ノートの表紙と編集画面で、(a) テキストの飾りが表示され(要素の大きさが 0 でない)位置が保存どおり、(b) 絵文字の飾りの要素があり、アプリが画像・別のフォントに置き換えない(同じ配信元以外への要求・`/assets/` の新しい画像の要求が 0 件)、(c) コンソールのエラーが 0 件、を確かめる。端末が表示できない場合の見た目(代替の記号など)は端末に任せ、検査しない(FR-003a、FR-028)。通ることを確かめる(表示の部品は T008 で実装済み。通らなければ原因を直すタスクを追加する)
- [ ] T053 `e2e/cover-decorations.spec.ts` に、表示側の拡大200%(幅 640px 相当の viewport と `deviceScaleFactor`、および 360px)で、飾り(はみ出す長いテキストと大きな絵文字を含む)のある表紙が、自分のノート・相手のノート・「みんなの日記」の一覧で横スクロールを起こさず(`document.documentElement.scrollWidth <= clientWidth`)、名前のラベルが飾りに隠れない(`elementFromPoint`)ことを加える(FR-011、FR-016、SC-004。T028 は編集画面だけのため)。通ることを確かめる
- [ ] T050 quickstart.md §2(既存のデータでのマイグレーションと `npm run verify:encryption`)と §4〜§9 を開発環境で実行し、結果を `docs/adr/0024-cover-decorations-storage.md` の「実装結果」に記録する(本番には触れない)
- [ ] T051 `npm run verify`(typecheck・lint・test・audit・secrets)と、quickstart.md §1 の Playwright のテストをすべて通してから push する(品質ゲート)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 2(Foundational)**: すぐに始められる。US1〜US5・Phase 8 をブロックする
- **US1(Phase 3)**: Phase 2 の後。MVP
- **US2(Phase 4)**: US1 の編集画面(T018)と `Notebook.tsx` の表紙の受け渡し(T014)の後
- **US3(Phase 5)**: US1(T018)と US2(T022。重なり順・削除のボタン)の後
- **US4(Phase 6)**: Phase 2 と T010・T012 の後(サーバーの保存とノートの応答)。US2・US3 と並行できる(別のファイル。ただし `notebook.ts` は T012 の後)
- **US5(Phase 7)**: US1(T018)の後。US4 と並行できる
- **Phase 8**: Phase 2 と T010 の後。エクスポート・インポートは US1 と並行できる
- **Phase 9**: すべての後

### Within Each User Story

- テストのタスク(失敗を確かめる)→ 実装のタスク(通す)の順。テストと実装のコミットはまとめて push する
- サーバーの応答の型(`packages/shared/src/api.ts`)は、それを使う実装のタスクで変え、Web のテストの値の追従も同じタスクで行う

### Parallel Opportunities

- Phase 2: T001・T003・T005・T007 は別のファイルで並行できる(T004 は T003、T006 は T004・T005 の後)
- US1: T009・T011・T013・T015・T017 のテストは並行できる
- US4 のサーバー(T029・T030)と US5 の下書き(T034・T035)は並行できる
- Phase 8: T039・T041・T043・T044・T045・T047 は並行できる
- Phase 9: T049・T052・T053 は同じファイル(`e2e/cover-decorations.spec.ts`)のため、記載の順に行う

## Parallel Example: User Story 1

```bash
# テストを並行して書く(別のファイル)
Task: "T009 apps/server/tests/integration/cover.test.ts"
Task: "T011 apps/server/tests/integration/notebook-pages.test.ts"
Task: "T013 apps/web/tests/notebook.test.tsx"
Task: "T015 apps/web/tests/cover-editor-state.test.ts"
Task: "T017 apps/web/tests/cover-editor.test.tsx"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 2(規則・テーブル・暗号化・表示の部品)
2. Phase 3(US1)
3. **止めて確かめる**: US1 の Independent Test。自分の表紙を飾って保存し、自分のノート・別の端末・360px で同じに見える
4. この時点では閲覧者への表示(US4)・エクスポート(Phase 8)がないため、**main へのマージは Phase 8 まで終えてから**にする(憲章 IV: 保存するデータはエクスポートできなければならない)

### Incremental Delivery

1. Phase 2 → US1(MVP)→ US2(直す・消す)→ Phase 8(エクスポート・インポート・退会)→ マージ可能
2. US3(キーボード)・US4(閲覧者への表示)・US5(下書き)を加える。憲章の Web プラットフォーム要件(キーボード)と憲章 IV(入力の保護)のため、US3・US5 もマージの前に終える
3. Phase 9 で仕上げる

## spec の受け入れ条件とタスクの対応

| 受け入れ条件・要件 | タスク |
|---|---|
| US1-1〜US1-8 | T013/T014(入り口)、T017/T018、T019/T020 |
| US2-1、US2-2、US2-4 | T021/T022、T025 |
| US2-3(すべての飾りを消す) | T023/T024、T025 |
| US3-1〜US3-5 | T026/T027、T028 |
| US4-1〜US4-3 | T013/T014、T033 |
| US4-4〜US4-7 | T029/T030、T031/T032、T033 |
| US5-1〜US5-4 | T034/T035、T036/T037、T038 |
| Edge Cases: 0 個の表紙・空の飾り・51 文字/21 個・マークアップ・端で止まる・ラベルが手前・はみ出しの切り抜き | T007/T008、T015/T016、T017(e3: 空の飾りを除いたことの表示)、T019、T033、T053 |
| FR-003a(絵文字を表示できない端末でも他の飾りを妨げない) | T052 |
| 1つの飾りの UTF-16 の長さの上限(Spec Auditor M1) | T001/T002、T017(e2)、T041/T042 |
| Edge Cases: 同時保存(後が残る) | T005、T009 |
| Edge Cases: インポートの不正な飾り | T041/T042 |
| Edge Cases: 飾りの取得の失敗(飾りのない表紙として見せない) | T005(不正な暗号文で失敗)、T017(b) |
| Edge Cases: 動きを減らす設定 | T049 |
| FR-001〜FR-014 | T001/T002、T013〜T028 |
| FR-015〜FR-019 | T007/T008、T011〜T014、T029〜T033 |
| FR-020(サーバーが正本・暗号化) | T003〜T006、T009/T010 |
| FR-021、FR-022 | T034〜T038 |
| FR-023、FR-024 | T039〜T043 |
| FR-025、FR-026 | T044、T046 |
| FR-027(新しい個人情報なし) | T003(列の確認)、T009(strict な値) |
| FR-028(外部の資源なし) | T019、T049、T052 |
| FR-029(閲覧できない人に有無も出さない) | T029/T030、T033 |
| FR-030(既存の振る舞いを変えない) | T008、T012、T030、T049 |
| SC-001〜SC-007 | T019(SC-001 は quickstart §4 で手で確かめる)、T019/T033/T053(SC-002、SC-004)、T028(SC-003)、T038(SC-005)、T029(SC-006)、T039〜T042(SC-007) |

## Notes

- [P] は別のファイルで、未完了のタスクに依存しないもの
- 各タスクの後にコミットする。push は品質ゲート(`npm run verify`)を通してから
- 本番へのデプロイ(`private:*`)・main へのマージは行わない
