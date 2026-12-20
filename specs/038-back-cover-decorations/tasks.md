---

description: "ノートの裏表紙にも、表紙と同じようにテキスト・絵文字を配置して飾る の実装タスク"
---

# Tasks: ノートの裏表紙にも、表紙と同じようにテキスト・絵文字を配置して飾る

**Input**: Design documents from `/specs/038-back-cover-decorations/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, contracts/export-format.md, quickstart.md, ADR-0025(と前提の 035 の文書・ADR-0024)

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**(テストのコミットと実装のコミットをまとめて push する)。035 の仕組みで既に満たされる振る舞いを確かめるだけのテスト(面の独立・CASCADE など)は、書いた時点で通ってよい(その旨をコミットメッセージに書く)。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型・関数の引数の変更とその呼び出し箇所の追従は同じタスクに入れる。エクスポート・インポート(US6)の後に、退会・ログ・運用の確認の横断の Phase を置く。

**コミットメッセージ**: 英語の Conventional Commits、末尾に `(038)`(例: `test: add back cover route tests (038)`)。

## 既存テストの変更の記録(憲章 V)

次の既存テストは、本仕様による応答・形式の追加で期待値が変わる。**期待値を新しい振る舞いに置き換える(削除・無効化・緩和はしない)**。各テストのコメントとコミットメッセージに「038 FR-xxx による仕様変更」と理由を書く。

| 既存のテスト | 変える内容 | 理由(本仕様) | タスク |
|---|---|---|---|
| `apps/server/tests/integration/notebook-pages.test.ts` の応答全体を `toEqual` で比べるもの | 期待値に `backCoverDecorations`(飾りなしは `[]`)を加える | `NotebookSlice` に `backCoverDecorations` が加わる(contracts/api.md、FR-007) | T014 |
| `apps/server/tests/integration/cover-migration.test.ts` の (c)「`cover_decorations` が `user_id`・`content_enc`・`key_version` だけを持つ」 | 0006 の後は `side` を含む。0005 の時点の列の確認として `migrateUpTo` を 0005 までに留める、または期待値に `side` と複合主キーを加える(日時の列がないことの確認は残す) | 0006 で列と主キーが変わる(data-model.md §3) | T005 |
| `apps/server/tests/integration/export.test.ts` の `schemaVersion` の期待値 `5` | `6` にし、`backCoverDecorations` を確かめる | FR-014、contracts/export-format.md | T032 |
| `apps/web/tests/import.test.ts` の「対応していない版」の例 `schemaVersion: 6` | `7` にする | schemaVersion 6 が対応する版になる | T033 |
| `apps/web/tests/` で `NotebookSlice` の値を作るテスト(`notebook.test.tsx`・`notebook-covers.test.tsx`・`notebook-today.test.tsx`・`notebook-state.test.ts` など)と、`BackCover` の呼び出し(`covers.test.tsx`) | 値に `backCoverDecorations: []`、`BackCover` に `decorations={[]}` を加える(既存の期待値は変えない) | 型の追加(data-model.md §5)。0 個の裏表紙は 027 と同じ表示(spec Edge Cases) | T007、T016 |
| `e2e/notebook-covers.spec.ts` の「ノートの応答の項目」の `Object.keys(json)` の期待値 | `backCoverDecorations` を項目に加える(ほかの項目は増やさない確認は残す) | `NotebookSlice` に `backCoverDecorations` が加わる(FR-007)。T047 の e2e の実行で判明し、実装者が追記 | T047 |
| `apps/web/tests/draft-store.test.ts`・`cover-editor.test.tsx` の `saveCoverDraft(user, …)` などの呼び出し | 面の引数 `'front'` を加える(期待値は変えない) | 下書きの関数に面の引数が加わる(data-model.md §4) | T009 |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US6)
- パスはリポジトリのルートからの相対パス
- `apps/web/src/features/notebook/Notebook.tsx`・`apps/web/tests/notebook.test.tsx`・`apps/web/src/features/cover/CoverEditorPage.tsx`・`apps/web/tests/cover-editor.test.tsx`・`apps/server/tests/integration/cover.test.ts`・`apps/server/tests/integration/cover-visibility.test.ts`・`e2e/back-cover-decorations.spec.ts` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定の追加なし。research.md §9)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのストーリーが使う面の定義、テーブル・暗号化の面への拡張、裏表紙の表示の部品、面ごとの下書き

**⚠️ CRITICAL**: US1〜US6 はこの Phase の後に始める

- [x] T001 [P] `packages/shared/tests/cover.test.ts` に、`COVER_SIDES` が `['front', 'back']` であること、`packages/shared/src/api.ts` の `COVER_API_PATHS` が `{ front: '/me/cover', back: '/me/back-cover' }` で、すべての面に経路があることを確かめるテストを加える。既存の規則のテストが面によらず同じ定義で通ること(裏表紙用の規則を作らない)は変えない。失敗を確かめる(FR-002、data-model.md §2・§5)
- [x] T002 `packages/shared/src/cover.ts` に `COVER_SIDES`・`CoverSide`、`packages/shared/src/api.ts` に `COVER_API_PATHS`(`satisfies Record<CoverSide, string>`)を加え、`packages/shared/src/index.ts` から公開して T001 を通す
- [x] T003 [P] `apps/server/tests/integration/back-cover-migration.test.ts`(新規)に、`tests/helpers/migrations.ts` の `migrateUpTo` で 0005 まで適用した DB に利用者2人と、そのうち1人の表紙の飾り(035 の形式・AAD `cover.decorations:<id>` で封印した行)を入れ、すべてのマイグレーションを適用したあと、(a) 既存の行が `side = 'front'` になり、`loadCover(…, 'front')` で同じ値・同じ順番が読める(暗号文が変わっていない)、(b) `side = 'back'` の行がない、(c) 主キーが `(user_id, side)` で、`side` に既定値がない(`side` を省いた `INSERT` が失敗する)、(d) 同じ利用者に `front` と `back` の2行を入れられ、同じ面の2行目は主キー違反になる、(e) `users` の削除で両方の行が消える(CASCADE)、(f) 既存の利用者・日記がそのまま読める、を確かめるテストを書く。失敗を確かめる(憲章 IV、plan T11、data-model.md §3)
- [x] T004 [P] `apps/server/tests/integration/cover-storage.test.ts` に、面の引数を取る repository について、(a) `saveCover(userId, 'back', …)` で `side = 'back'` の1行になり、生の `content_enc` に飾りの文字が平文で含まれない、(b) `loadCover(userId, 'back')` が同じ値・順番を返し、`loadCover(userId, 'front')` には表紙の値だけが返る、(c) 裏表紙の 0 個の保存で裏表紙の行だけが消え、表紙の行は残る(その逆も)、(d) 同じ人の表紙の行の `content_enc`・`key_version` を裏表紙の行へ写すと `loadCover(…, 'back')` が失敗し、他人の裏表紙の行へ写しても失敗する(AAD に面と持ち主)、(e) 裏表紙の暗号文が不正なとき、例外のメッセージが「保存されている裏表紙の飾りが不正です」で飾りの文字を含まない、(f) `coversFor(tx, cond, ownerIds, 'front')` が裏表紙の行を返さず、`'back'` が表紙の行を返さない、を確かめるテストを加える。既存のテストの呼び出しには `'front'` を加える(期待値は変えない)。失敗を確かめる(FR-003、FR-012、plan T4、T9)
- [x] T005 `apps/server/src/platform/db/schema.ts` に `coverSide` enum・`side` 列・複合主キーを加え、`npm run db:generate -w @diary/server` で `apps/server/drizzle/0006_back_cover_decorations.sql` と `meta/` を生成し、data-model.md §3 の手順(既定値 `'front'` で加えて外す)になるよう調整する。`apps/server/src/cover/repository.ts` の `sealCover`・`readCover`・`loadCover`・`saveCover`・`coversFor` に面の引数を加え、面と AAD の種別名の表(`front: 'cover.decorations'`、`back: 'cover.back.decorations'`)を1箇所に置き、`ON CONFLICT (user_id, side)` にする。呼び出し箇所(`cover/routes.ts`・`social/notebook.ts` の2箇所・`diaries/export.ts`)は `'front'` を渡す(振る舞いは変えない)。既存の `cover-migration.test.ts` の列の確認を「既存テストの変更の記録」のとおり直し、`schema.test.ts` がテーブルの列・制約を確かめていれば `side` を加える。T003・T004 を通す
- [x] T006 [P] `apps/web/tests/covers.test.tsx` に、`BackCover` に `decorations` を渡すと `.cover-board--back` の中の `.cover-decorations[role=group][aria-label="裏表紙の飾り"]` に配列の順番で `.cover-decoration` が描かれ、`--x`・`--y`・`--size` が数値の文字列であること、`<img src=x onerror=alert(1)>` が文字のまま描かれ要素が作られないこと、0 個なら `.cover-decorations` がなく 027 と同じ DOM であること、裏表紙の中にフォーカスできる要素がないこと、ラベル・日付を描かないこと、`FrontCover` の層の名前が「表紙の飾り」のままであることを確かめるテストを加える。失敗を確かめる(FR-008、FR-010、FR-019、contracts/ui.md §1)
- [x] T007 `apps/web/src/features/notebook/Covers.tsx` の `CoverDecorationLayer` に読み上げの名前の引数 `label` を、`BackCover` に必須の `decorations` と任意の `editing` を加えて T006 を通す。`BackCover` の既存の呼び出し(`Notebook.tsx` の裏表紙と `SheetCopy`)は、この時点では `decorations={[]}` を渡す(US1 で応答の値に置き換える)。既存の Web のテストの `BackCover` の呼び出しを「既存テストの変更の記録」のとおり直す。必要なら `apps/web/src/styles.css` で裏表紙の重なりを調整する(必要がなければ変えない)。既存の `paper-look.test.ts`・`cover-look.test.ts` が通ることを確かめる
- [x] T008 [P] `apps/web/tests/draft-store.test.ts` に、`saveCoverDraft(user, 'back', …)` が `<user>:back-cover` に書き、`loadCoverDraft(user, 'front')` には表紙の下書きだけが返る、`clearCoverDraft(user, 'back')` で表紙の下書きが残る、裏表紙の下書きが不正なら「保存していない裏表紙の編集を読み込めませんでした」の例外で値を消さない、`clearAllDrafts` で両方消える、表紙のキーが `<user>:cover` のまま(035 の下書きを読める)、を確かめるテストを加える。失敗を確かめる(FR-006、plan T10、data-model.md §4)
- [x] T009 `apps/web/src/lib/draft-store.ts` の `saveCoverDraft`・`loadCoverDraft`・`clearCoverDraft` に面の引数を加え、面からキーと面の名前を引く表を1箇所に置いて T008 を通す。`CoverEditorPage.tsx` の呼び出しは `'front'` を渡す。既存のテストの呼び出しを「既存テストの変更の記録」のとおり直す

**Checkpoint**: 表紙の振る舞いは変わらず(035 のテスト・e2e がそのまま通る)、面ごとの保存・表示・下書きの土台ができた

---

## Phase 3: User Story 1 - 自分の裏表紙にテキストと絵文字を置いて飾る (Priority: P1) 🎯 MVP

**Goal**: 自分のノートの裏表紙から編集画面を開き、飾りを置いて保存すると、自分のノートの裏表紙(どの端末・画面幅でも)に同じ見た目で表示される

**Independent Test**: spec US1 の Independent Test(A で裏表紙を開き「おしまい」「🌙」を置いて保存し、裏表紙に同じ位置・大きさで表示される)

### Tests for User Story 1 ⚠️

- [x] T010 [P] [US1] `e2e/back-cover-decorations.spec.ts`(新規)に US1-1〜US1-7 を書く: 自分のノートで「裏表紙へ」→「裏表紙を編集」で見出し「裏表紙を編集」、テキストと絵文字の追加・ドラッグ・大きく・保存、ノートの裏表紙に同じ位置(板の幅の 2% 以内。SC-002)、別のコンテキストでログインして同じ飾り、360px とデスクトップ・拡大200%で横スクロールなし(SC-004)、キャンセルで保存されない、`securitypolicyviolation` 0 件・同じ配信元以外への要求 0 件(FR-017)。Chromium・Firefox・WebKit・mobile-360 で失敗を確かめる
- [x] T011 [P] [US1] `apps/server/tests/integration/cover.test.ts` に `/me/back-cover` のテストを加える: 未ログインで 401、`GET` は飾りなしで `{ decorations: [] }`、`PUT` で保存して `GET` で同じ値・順番、`/me/cover` と同じ 422 の各コード(文字列・`NaN`・範囲外・21 個・51 文字・空白だけ・未知のキー・不正な JSON)と 64 KiB 超で `too_large`、422 で何も保存しない、`PUT`・`POST`・`DELETE /users/:handle/back-cover` が 404 で他人の飾りが変わらない(FR-005、plan T3、T6、T7)。失敗を確かめる
- [x] T012 [P] [US1] `apps/web/tests/cover-editor.test.tsx` に `side="back"` のテストを加える: 見出し「裏表紙を編集」、編集の板が `.cover-board--back` でラベルがない、開くと `GET /me/back-cover` を読み、保存で `PUT /me/back-cover` を送る(`/me/cover` を呼ばない)、保存の後とキャンセルの後に `/users/<自分>?cover=back` へ移る、空の飾りを除いた後のリンクが「裏表紙を見る」、`GET` の失敗で板を出さずに失敗を示す。失敗を確かめる(FR-001、FR-002、contracts/ui.md §3)
- [x] T013 [P] [US1] `apps/web/tests/notebook.test.tsx` に、自分のノートで裏表紙を表示しているとき「裏表紙を編集」(`/back-cover/edit` へのリンク)が出て、表紙を表示しているときは出ないこと、応答の `backCoverDecorations` が裏表紙(動かない層)と、最後の日記から「次」・「裏表紙へ」のめくりの写し(`SheetCopy`)の両方に描かれること、表紙の飾りが裏表紙に描かれないこと(US2-4)、日記が0件の自分のノート(029)でも裏表紙を表示していれば入り口が出ること(research.md §6)、応答の `backCoverDecorations` が規則を満たさなければ読み込みの失敗として示すこと(憲章 VIII)を確かめるテストを加える。失敗を確かめる(FR-001、FR-007)
- [x] T014 [P] [US1] `apps/server/tests/integration/notebook-pages.test.ts` と `cover-visibility.test.ts` に、本人と閲覧できるフォロー中の人の `GET /users/:handle/notebook` の応答に、最新・`date`・`before`・`after` のすべての読み方で `backCoverDecorations`(保存した値、なければ `[]`)が含まれ、`coverDecorations` と取り違えないこと、閲覧できない人(未承認・非公開・ブロック・フォロー解除・存在しない利用者)への 404 の状態・本文・`content-length` が裏表紙の飾りの有無で同一であること、フォロー解除・ブロック・非公開への変更の直後に見えなくなること、`GET /feed/notebooks` の項目のキーが `['author', 'coverDecorations', 'latestDate']` のままで裏表紙の飾りの文字を含まないこと、プロフィール・日記の一覧・検索・共有の応答に裏表紙の飾りの文字が含まれないこと、裏表紙の暗号文が不正ならノートの応答が失敗すること(内容を含まない)を確かめるテストを加える。`notebook-pages.test.ts` の既存の期待値を「既存テストの変更の記録」のとおり直す。失敗を確かめる(FR-007、FR-009、FR-011、FR-018、SC-007、plan T1、T2)

### Implementation for User Story 1

- [x] T015 [US1] `apps/server/src/cover/routes.ts` を、`COVER_API_PATHS` の面ごとに同じ処理(`GET`・`PUT`、`bodyLimit`、`coverFieldErrors`)を登録する形にし、`/me/back-cover` を加えて T011 を通す。`/me/cover` の振る舞いは変えない(既存のテストが通る)
- [x] T016 [US1] `packages/shared/src/api.ts` の `NotebookSlice` に `backCoverDecorations` を加え、`apps/server/src/social/notebook.ts` の `/users/:handle/notebook` で、表紙の飾りと同じトランザクション・同じ `where` で `coversFor(…, [owner.id], 'back')` を読んで応答に加える(一覧は `'front'` のまま)。Web のテストの `NotebookSlice` の値に `backCoverDecorations: []` を加える。T014 を通す
- [x] T017 [US1] `apps/web/src/features/cover/CoverEditorPage.tsx` に `side: CoverSide` の引数を加え、見出し・板(`FrontCover` / `BackCover`)・API の経路(`COVER_API_PATHS[side]`)・下書きの面・戻り先(`?cover=front` / `?cover=back`)・「表紙を見る」/「裏表紙を見る」を面で切り替える(面の名前の文言は1つの表にまとめる)。`apps/web/src/routes.tsx` で `/cover/edit` を `side="front"`、`/back-cover/edit` を `side="back"` にする。T012 を通し、既存の表紙の編集画面のテストが変わらず通ることを確かめる
- [x] T018 [US1] `apps/web/src/features/notebook/Notebook.tsx` に `backCoverDecorations` の状態を加え(応答の値は表紙と同じ `toCover` で検証)、裏表紙(動かない層)と `SheetCopy` の `BackCover` に渡す。自分のノートで `sheet === 'back'` のとき、ノートの領域の下に「裏表紙を編集」の入り口を表紙と同じ形で置く(contracts/ui.md §2)。T013 を通し、続けて T010 の US1 の e2e を通す

**Checkpoint**: US1 の Independent Test が通る(MVP)。ただしエクスポート(US6)が入るまで main へマージしない(憲章 IV)

---

## Phase 4: User Story 2 - 表紙と裏表紙を別々に飾る (Priority: P1)

**Goal**: 表紙と裏表紙の飾りが互いに影響しない(保存・全消去・上限)

**Independent Test**: spec US2 の Independent Test

### Tests for User Story 2 ⚠️

- [x] T019 [P] [US2] `apps/server/tests/integration/cover.test.ts` に、表紙に 20 個保存した利用者が `PUT /me/back-cover` で 20 個保存でき、21 個は 422(FR-004)、`PUT /me/back-cover` の `[]` で表紙の飾りが残る、`PUT /me/cover` の書き換えで裏表紙の飾りが変わらない、表紙と裏表紙の `PUT` を同時に送ると両方が残る(spec Edge Cases)、同じ面を2回送ると後が残る、を確かめるテストを加える。Phase 2 の行の分離で既に通る見込みのため、通った場合はその旨をコミットメッセージに書く(FR-003、FR-004、SC-005)
- [x] T020 [P] [US2] `apps/web/tests/notebook.test.tsx` に、裏表紙の飾りがあるとき裏表紙の下に「すべての飾りを消す」が出て、確認の文言が「裏表紙の飾りをすべて消します。元に戻せません。消しますか?」、了承で `PUT /me/back-cover` に `{ decorations: [] }` を送り、裏表紙が飾りなしになり表紙の飾りは残る、取り消しで何も送らない、失敗は裏表紙の下に示して裏表紙を変えない、表紙の全消去が裏表紙の飾りの反映を止めない(面ごとの通し番号)、裏表紙の全消去より前に出した要求の古い応答で消した裏表紙の飾りを描き直さない、を確かめるテストを加える。失敗を確かめる(US2-2、FR-003、contracts/ui.md §2)
- [x] T021 [US2] `e2e/back-cover-decorations.spec.ts` に US2-1〜US2-4 を加え、失敗を確かめる(SC-005)

### Implementation for User Story 2

- [x] T022 [US2] `apps/web/src/features/notebook/Notebook.tsx` で、全消去の処理・通し番号(`coverEpochRef`)・失敗の表示を面ごとにし、裏表紙の下に「すべての飾りを消す」を加えて T020・T021 を通す。表紙の全消去の既存のテストが変わらず通ることを確かめる

**Checkpoint**: US1・US2(P1)がそろう

---

## Phase 5: User Story 3 - 飾った裏表紙をフォロー中の人が見る (Priority: P2)

**Goal**: 閲覧できるフォロー中の人が、相手のノートの裏表紙で飾りを見られる。編集の入り口は出ない。閲覧できない人・一覧には出ない

**Independent Test**: spec US3 の Independent Test

サーバーの閲覧範囲(FR-009、FR-011、FR-018)は T014/T016 で実装・確認済み。ここでは画面と端から端までを確かめる。

### Tests for User Story 3 ⚠️

- [x] T023 [P] [US3] `apps/web/tests/notebook-covers.test.tsx` に、他人のノートで裏表紙を表示したとき `backCoverDecorations` が描かれ、「裏表紙を編集」「すべての飾りを消す」が出ないこと、「みんなの日記」の一覧(`FeedPage`)が裏表紙・裏表紙の飾りを描かないことを確かめるテストを加える。T018 で既に通る見込みのため、通った場合はその旨をコミットメッセージに書く(US3-1、US3-4、FR-005)
- [x] T024 [US3] `e2e/back-cover-decorations.spec.ts` に US3-1〜US3-5 を加える: B(閲覧できるフォロー中)が最後の日記から「次」・「裏表紙へ」で飾りのある裏表紙を見て、入り口がない、C(閲覧できない)の `GET /api/v1/users/<A>/notebook` が 404、一覧の応答に裏表紙の飾りの文字がない、A が変更して保存した後に B が次に開くと変更後の飾り。失敗を確かめる

### Implementation for User Story 3

- [x] T025 [US3] T023・T024 が失敗した箇所を `apps/web/src/features/notebook/Notebook.tsx`(他人のノートでの描画・入り口の条件)で直して通す。失敗がなければ、変更なしで通ったことを T024 のコミットメッセージに書いてこのタスクを閉じる

---

## Phase 6: User Story 4 - キーボードやボタンだけで裏表紙の飾りを編集する (Priority: P2)

**Goal**: キーボード・ボタンだけで裏表紙の飾りの全操作ができ、読み上げで裏表紙と飾りが分かる

**Independent Test**: spec US4 の Independent Test

### Tests for User Story 4 ⚠️

- [x] T026 [P] [US4] `apps/web/tests/cover-editor.test.tsx` に、`side="back"` で 035 の User Story 3 と同じキーボード・ボタンの操作(Tab で飾りへ、Enter・Space で選ぶ、矢印・Shift+矢印、`+`/`=`/`-`、Delete・Backspace、Esc、各ボタン)が表紙と同じ結果になることを、面を引数にした同じテストで確かめる(テストを写さず、面ごとに回す)。通った場合はその旨をコミットメッセージに書く(US4-2、FR-002)
- [x] T027 [US4] `e2e/back-cover-decorations.spec.ts` にキーボードだけの操作(Tab で「裏表紙を編集」→ Enter、追加・右へ・大きく・保存)を、`e2e/accessibility.spec.ts` に裏表紙の編集画面と飾りのある裏表紙(自分・相手のノート)を axe の対象として加え、裏表紙のページの `aria-live` の文言が「裏表紙。これより後ろのページはありません」のままで、飾りが `role=group`「裏表紙の飾り」の中で読めることを確かめる。失敗を確かめる(US4-1、US4-3、SC-003、FR-010)

### Implementation for User Story 4

- [x] T028 [US4] T026・T027 が失敗した箇所(フォーカスの順番・名前・コントラストなど)を `apps/web/src/features/cover/CoverEditorPage.tsx`・`apps/web/src/features/notebook/Covers.tsx`・`apps/web/src/styles.css` で直して通す。失敗がなければ、変更なしで通ったことを T027 のコミットメッセージに書いてこのタスクを閉じる

---

## Phase 7: User Story 5 - 裏表紙の編集中の内容が失われない (Priority: P2)

**Goal**: 裏表紙の編集中の内容がタブの終了・保存の失敗で失われず、表紙の編集中の内容と混ざらない

**Independent Test**: spec US5 の Independent Test

### Tests for User Story 5 ⚠️

- [x] T029 [P] [US5] `apps/web/tests/cover-editor.test.tsx` に、`side="back"` で、下書きの案内が「保存していない裏表紙の編集があります。」、離れるときの確認の文言が「保存していない裏表紙の編集があります。この画面を離れますか?」、表紙の下書きだけがあるとき裏表紙の画面に案内が出ず、裏表紙の下書きだけがあるとき表紙の画面に案内が出ない、裏表紙の保存・キャンセル・「破棄する」で `clearCoverDraft(user, 'back')` だけが呼ばれ表紙の下書きが残る、通信できないときの保存で「インターネットに接続してから、もう一度保存してください」を示し編集中の内容と下書きが残る、を確かめるテストを加える。失敗を確かめる(US5-1〜US5-5、FR-006、FR-013)
- [x] T030 [US5] `e2e/back-cover-decorations.spec.ts` に US5-1〜US5-5 を加える(タブを閉じて開き直して復元、表紙の画面に出ない、オフラインの保存、保存・キャンセル後に IndexedDB `diary-drafts` に `<user>:back-cover` がなく `<user>:cover` は残る、`localStorage`・`sessionStorage` に飾りがない)。失敗を確かめる(SC-006、plan T10)

### Implementation for User Story 5

- [x] T031 [US5] `apps/web/src/features/cover/CoverEditorPage.tsx` の下書きの案内・離れるときの確認の文言を面で切り替え(T017 の面の名前の表を使う)、下書きの読み書き・消去を `side` で行って T029・T030 を通す

---

## Phase 8: User Story 6 - 裏表紙の飾りをエクスポート・インポートする (Priority: P3)

**Goal**: エクスポートに裏表紙の飾りを含め、インポートで表紙と取り違えずに復元する。既存の形式も取り込める

**Independent Test**: spec US6 の Independent Test

### Tests for User Story 6 ⚠️

- [x] T032 [P] [US6] `apps/server/tests/integration/export.test.ts` に、manifest が schemaVersion 6 で、`coverDecorations` と `backCoverDecorations` がそれぞれ保存した値・順番であること、裏表紙の飾りがなければ `backCoverDecorations: []` を必ず含むこと、他人の飾りを含まないことを確かめ、既存の版の期待値を「既存テストの変更の記録」のとおり直す。失敗を確かめる(FR-014)
- [x] T033 [P] [US6] `apps/web/tests/import.test.ts` に、contracts/export-format.md の各行を確かめるテストを加える: schemaVersion 6 で表紙・裏表紙の飾りをそれぞれ `PUT /me/cover`・`PUT /me/back-cover` で取り違えずに取り込む(US6-1)、5 で裏表紙の飾りを取り込まず `PUT /me/back-cover` を呼ばない(US6-2)、6 で `backCoverDecorations` がない・配列でない・21 個以上・飾りごとの違反(種類・文字・絵文字・位置・大きさ)で「裏表紙の飾り N 番目」と理由を示し、表紙の飾りと日記の取り込みが続く(US6-3)、既存の裏表紙の飾りがあれば上書きせず「裏表紙の飾りはすでにあるため取り込みませんでした」、取り込みの順番が表紙 → 裏表紙 → 日記。「対応していない版」の例を「既存テストの変更の記録」のとおり直す。失敗を確かめる(FR-015、SC-008、plan T8)
- [x] T034 [P] [US6] `apps/web/tests/profile.test.tsx` に、インポートの結果に裏表紙の飾りの結果(取り込んだ数・すでにあるため飛ばした・失敗の一覧)が表紙の結果と別の見出し・文言で表示されることを確かめるテストを加える。失敗を確かめる(US6-3)

### Implementation for User Story 6

- [x] T035 [US6] `apps/server/src/diaries/export.ts` の `EXPORT_SCHEMA_VERSION` を 6 にし、`loadCover(deps, userId, 'back')` の値を `backCoverDecorations` として manifest に加えて T032 を通す
- [x] T036 [US6] `apps/web/src/features/profile/import.ts` に `manifestV6Schema`(`backCoverDecorations: z.unknown().optional()`)を加え、`checkCoverDecorations`・`importCover` を面の引数で共有して(理由の文言の「表紙の飾り」/「裏表紙の飾り」を面で切り替え、経路は `COVER_API_PATHS`)、`ImportResult.backCover` を加えて T033 を通す
- [x] T037 [US6] `apps/web/src/features/profile/ProfilePage.tsx` の `CoverImportSummary` を面の名前を引数に取る形にし、裏表紙の結果を表示して T034 を通す
- [x] T038 [P] [US6] `docs/export-format.md` を contracts/export-format.md のとおり schemaVersion 6 に改訂する(5 の節は「以前の形式」として残す)。文書のみのため TDD の対象外
- [x] T039 [US6] `e2e/back-cover-decorations.spec.ts` に US6-1(表紙・裏表紙に飾りがある利用者のエクスポートを別の利用者でインポートして両方が復元)と US6-2(schemaVersion 5 のファイルがエラーなく取り込まれ裏表紙は飾りなし)を加えて通す

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: 退会・ログ・運用の確認・プライバシーポリシー・文書・品質ゲート

- [x] T040 [P] `apps/server/tests/integration/account-delete.test.ts` に、表紙・裏表紙の両方の飾りを持つ利用者の退会で `cover_decorations` の両方の行が消えることを確かめるテストを加える(CASCADE は変わらないため書いた時点で通ってよい。その旨をコミットメッセージに書く)(FR-016、plan T12)
- [x] T041 [P] `apps/server/tests/integration/log-safety.test.ts` に、`/me/back-cover` の保存・422・ノートの応答の失敗で、裏表紙の飾りの文字がログ・エラーの本文に出ないことを確かめるテストを加える。失敗した場合は該当箇所を直す(FR-017、plan T9)
- [x] T042 [P] `apps/server/tests/integration/verify-restore.test.ts` に、裏表紙の行(`cover.back.decorations` の AAD)を含む DB で復元の確認が成功し、表紙の AAD で封印した暗号文を裏表紙の行に入れると `failed` が数えられることを確かめるテストを加える。失敗を確かめる
- [x] T043 `apps/server/src/platform/db/verify-restore.ts` と `scripts/verify-encryption.ts` で、行の `side` から repository の面と AAD の表を使って AAD を選び、裏表紙の飾りの文字も平文の検査の対象にして T042 を通す(スクリプトから表を import できない場合は、理由をコードに書く)
- [x] T044 [P] `apps/web/tests/privacy.test.tsx` に、保存するデータの説明が「表紙・裏表紙の飾り」になっていることを確かめるテストを加え、失敗を確かめる
- [x] T045 `apps/web/src/features/legal/PrivacyPage.tsx` の「表紙の飾り」の記述を「表紙・裏表紙の飾り」にして T044 を通す(research.md §12)
- [x] T046 `apps/server/tests/perf/notebook.perf.test.ts` を変えずに通ることを確かめ、quickstart.md の手順 2(既存データでのマイグレーション)と手順 3 を開発用の使い捨て DB で実行し、結果を `docs/adr/0025-back-cover-decorations.md` の末尾に「実装結果」として追記する(本番には触れない)
- [x] T047 `npm run verify`(テスト・lint・型検査・`npm audit`・秘密情報の検査)と `npm run test:e2e` がすべて成功することを確かめ、035 の `e2e/cover-decorations.spec.ts` と既存のノートの e2e(`notebook-covers`・`notebook-cover-jump` など)が変わらず通ることを確かめる(FR-019)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 2(Foundational)**: すぐに始められる。US1〜US6・Phase 9 をブロックする
- **US1(Phase 3)**: Phase 2 の後。MVP
- **US2(Phase 4)**: US1 の `Notebook.tsx` の受け渡し(T018)とサーバーの経路(T015)の後
- **US3(Phase 5)**: US1(T016・T018)の後。US2 と並行できる(ただし `Notebook.tsx` は T022 と同時に変えない)
- **US4(Phase 6)**: US1(T017)の後。US2・US3 と並行できる
- **US5(Phase 7)**: US1(T017)の後。US4 と同じ `cover-editor.test.tsx`・`CoverEditorPage.tsx` を変えるため、US4 の後に行う
- **US6(Phase 8)**: Phase 2 と T015 の後。US1 の画面と並行できる
- **Phase 9**: すべての後(T040〜T045 は Phase 2 の後なら前倒しできる)

### Within Each User Story

- テストのタスク(失敗を確かめる)→ 実装のタスク(通す)の順。テストと実装のコミットはまとめて push する
- サーバーの応答の型(`packages/shared/src/api.ts`)は、それを使う実装のタスクで変え、Web のテストの値の追従も同じタスクで行う

### Parallel Opportunities

- Phase 2: T001・T003・T004・T006・T008 は別のファイルで並行できる(T005 は T002・T003・T004 の後、T007 は T006、T009 は T008 の後)
- US1: T010・T011・T012・T013・T014 のテストは並行できる
- US6: T032・T033・T034・T038 は並行できる
- Phase 9: T040・T041・T042・T044 は並行できる
- `e2e/back-cover-decorations.spec.ts` を変える T010・T021・T024・T027・T030・T039 は、記載の順に行う

## Parallel Example: User Story 1

```bash
# テストを並行して書く(別のファイル)
Task: "T010 e2e/back-cover-decorations.spec.ts"
Task: "T011 apps/server/tests/integration/cover.test.ts"
Task: "T012 apps/web/tests/cover-editor.test.tsx"
Task: "T013 apps/web/tests/notebook.test.tsx"
Task: "T014 apps/server/tests/integration/notebook-pages.test.ts / cover-visibility.test.ts"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 2(面の定義・テーブルと暗号化・表示の部品・下書き)
2. Phase 3(US1)
3. **止めて確かめる**: US1 の Independent Test
4. エクスポート(US6)がないため、**main へのマージは US6 まで終えてから**にする(憲章 IV: 保存するデータはエクスポートできなければならない)

### Incremental Delivery

1. Phase 2 → US1(MVP)→ US2(面の独立)→ US6(エクスポート・インポート)→ マージ可能な最小の範囲
2. US3(閲覧者)・US4(キーボード)・US5(下書き)を加える。憲章の Web プラットフォーム要件(キーボード)と憲章 IV(入力の保護)のため、US4・US5 もマージの前に終える
3. Phase 9 で仕上げる

## spec の受け入れ条件とタスクの対応

| 受け入れ条件・要件 | タスク |
|---|---|
| US1-1〜US1-7 | T010、T011/T015、T012/T017、T013/T018 |
| US2-1〜US2-4 | T019、T020/T022、T021、T013(US2-4) |
| US3-1〜US3-5 | T014/T016、T023、T024/T025 |
| US4-1〜US4-3 | T006/T007(読み上げの名前)、T026、T027/T028 |
| US5-1〜US5-5 | T008/T009、T029/T031、T030 |
| US6-1〜US6-3 | T032/T035、T033/T036、T034/T037、T038、T039 |
| FR-001 | T012/T017、T013/T018 |
| FR-002 | T001/T002、T011/T015、T026 |
| FR-003 | T003/T004/T005、T019、T020/T022 |
| FR-004 | T019 |
| FR-005 | T011/T015、T023 |
| FR-006 | T008/T009、T029/T031、T030 |
| FR-007 | T013/T018、T014/T016、T024 |
| FR-008 | T006/T007、T010 |
| FR-009 | T014/T016、T024 |
| FR-010 | T006/T007、T027 |
| FR-011 | T014/T016、T023 |
| FR-012 | T003/T004/T005 |
| FR-013 | T012/T017、T029/T031 |
| FR-014 | T032/T035、T038 |
| FR-015 | T033/T036、T039 |
| FR-016 | T003(CASCADE)、T040 |
| FR-017 | T010、T041、T042/T043 |
| FR-018 | T014/T016、T024 |
| FR-019 | T005(表紙の振る舞い)、T007、T047 |
| SC-001 | T046(人の目での確認。未確認なら ADR の実装結果に記録) |
| SC-002〜SC-004 | T010、T027 |
| SC-005 | T019、T021 |
| SC-006 | T029、T030 |
| SC-007 | T014、T024 |
| SC-008 | T032、T033、T039 |
| spec Edge Cases(0 個の裏表紙・0 件のノート・空の飾り・51 文字・21 個・XSS・端で止まる・はみ出し・同時保存・飾りの取得の失敗・閲覧の取り消し・動きを減らす設定) | T006(0 個・XSS)、T013(0 件・取得の失敗)、T011(51 文字・21 個・空)、T010(端・はみ出し)、T019(同時保存)、T014(閲覧の取り消し)、035 の e2e の設定を T010 に引き継ぐ(動きを減らす設定) |
