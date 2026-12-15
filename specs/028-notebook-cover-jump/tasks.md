---

description: "ノートの表紙・裏表紙へ一度にめくるボタン の実装タスク"
---

# Tasks: ノートの表紙・裏表紙へ一度にめくるボタン

**Input**: Design documents from `/specs/028-notebook-cover-jump/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**(テストのコミットと実装のコミットをまとめて push する)。記号の座標・影の濃さなど見た目だけの微調整は TDD の対象外だが、spec の受け入れ条件(並び・44px・横スクロールなし・重ならない・1秒以内・白紙に内容がない)は先にテストにする。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存の追加・DDL・API・URL の値の変更・マイグレーション・ADR はない(research.md §2、§7、§8)。サーバー(`apps/server`)と共有の型(`packages/shared`)は変更しない。

## 既存テストの変更の記録(憲章 V)

本仕様は 027 の矢印の行(ボタン2つ)を4つにする。次の既存テストは、**期待値を新しい振る舞いに置き換える(削除・無効化・緩和はしない)**。各テストのコメントとコミットメッセージに「028 FR-xxx による仕様変更」と理由を書く。

| 既存のテスト | 変える内容 | 理由(本仕様) | タスク |
|---|---|---|---|
| `apps/web/tests/notebook.test.tsx`「puts the page-flip navigation before the stage with only the previous and next buttons, in that order (US4-1、FR-020)」 | ボタンの名前の並びを `['表紙へ', '前のページ', '次のページ', '裏表紙へ']`、数を 4 にする。nav が stage より前にあることの確認は残す | FR-001 | T004 |
| `e2e/notebook-covers.spec.ts`「places a single row of arrows between the header and the page, previous at the left and next at the right (US4-1、FR-022、FR-023)」 | 行の左端が「表紙へ」、右端が「裏表紙へ」、「前のページ」は「表紙へ」の右、「次のページ」は「裏表紙へ」の左であることを確かめる。4つが1行で、紙・表紙・裏表紙と交わらないことは残す | FR-001 | T005 |
| `e2e/notebook-covers.spec.ts`「shows the same arrows, front cover and back cover in my own notebook from the toolbar (US4-5、FR-024)」 | `.notebook__controls .notebook__arrow` の数を 4 にする | FR-001、FR-006 | T005 |
| `apps/web/tests/notebook-state.test.ts` の `turnLayers` の各テスト | 戻り値の形を `{ under, leaf }` から `{ under, leaves }`(返る順の紙の並び)にし、比較を書き換える。**期待する紙は同じ**(028 で戻り値の形を変えた。緩めていない) | 028 FR-007(続けてめくる動き) | T001 |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US4)
- パスはリポジトリのルートからの相対パス
- `apps/web/tests/notebook-state.test.ts`・`apps/web/tests/notebook.test.tsx`・`e2e/notebook-cover-jump.spec.ts`(新規)・`apps/web/src/features/notebook/notebook-state.ts`・`apps/web/src/features/notebook/Notebook.tsx`・`apps/web/src/styles.css` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定・DDL の追加なし。research.md §7)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: めくりの紙を「1枚」から「返る紙の並び」に広げる(振る舞いは変えない)。US1・US2 の続けてめくる動きの土台

**⚠️ CRITICAL**: US1〜US4 はこの Phase の後に始める

- [x] T001 `apps/web/tests/notebook-state.test.ts` に、`flip()` の `turn` が `blanks: 0` を持つこと、`turnLayers()` が `{ under, leaves }` を返し、`blanks: 0` の「次」で `leaves = [leaf]`・`under: null`、「前」で `leaves = [leaf]`・`under = from`(`from` が `'blank'` なら `null`)になること、`blanks: 3` の「次」で `leaves = [leaf, 'blank', 'blank', 'blank']`、「前」で `leaves = ['blank', 'blank', 'blank', leaf]` になることを確かめるテストを追加する。既存の `turnLayers()` のテストの `leaf` の比較は `leaves` の比較に書き換える(戻り値の形の変更で、期待する紙は同じ。緩めない)。失敗を確かめる(data-model.md §2)
- [x] T002 `apps/web/src/features/notebook/notebook-state.ts` の `Turn` に `blanks`、`RIFFLE_BLANKS = 3` を加え、`flip()` で `blanks: 0` を入れ、`turnLayers()` の戻り値を `{ under, leaves }` にする。`apps/web/src/features/notebook/Notebook.tsx` のめくりの枠を `leaves` の並びで描く形に直す(返る順のクラス `notebook__leaf--order-N` を付け、「次」は DOM の順を逆にし、`onAnimationEnd` は最後に返る紙だけに付ける。contracts/ui.md §2)。1枚のめくり(`blanks: 0`)の DOM と見た目は今と同じ。T001 を通し、既存の `notebook.test.tsx`・`notebook-look` 系のテストが変わらず通ることを確かめる

**Checkpoint**: 1枚のめくりの振る舞いは 027 のまま。めくりの枠が複数の紙を描ける

---

## Phase 3: User Story 1 - 「表紙へ」で一度に表紙を見る (Priority: P1) 🎯 MVP

**Goal**: 矢印の行に「表紙へ」(と並びをそろえるため「裏表紙へ」の場所)を加え、押すと紙が続けてめくれる動きのあとに表紙が出る

**Independent Test**: 日記 10件(1/1〜1/10)の B のノートを 1/10 で開き、「表紙へ」を1回押すと、白紙が何枚か続けて返ってきて表紙が出る。「次のページ」で 1/1

### Tests for User Story 1 ⚠️

- [x] T003 [US1] `apps/web/tests/notebook-state.test.ts` に `jump(s, 'front', reducedMotion)` のテストを追加する: data-model.md §2 の表の # 1(日記0件・表紙で何もしない)、# 3(`older: 'end'` かつ `index 0` で `flip(s, 'prev')` と同じ結果・`blanks: 0`)、# 4(`older: 'end'` で `index -1`、`frontCover` が true、`turn = { direction: 'prev', from: 今の日記, leaf: 'front', blanks: 3 }`、`seq` が1増える)、裏表紙から(`from: 'back'`)、`reducedMotion` で `turn: null`、件数(3件・10件・30件)によらず `blanks` が 3、`positionOf()` が `{ kind: 'front' }`。失敗を確かめる(FR-004、FR-007〜FR-009、FR-012、T1)
- [x] T004 [US1] `apps/web/tests/notebook.test.tsx` に、(1) 矢印の行のボタンが DOM の順で「表紙へ」「前のページ」「次のページ」「裏表紙へ」の4つで、すべて `data-notebook-flip` を持つ、(2) 「表紙へ」「裏表紙へ」の名前が `aria-label` で、見えている文字がなく、中の SVG が `aria-hidden="true"`・`focusable="false"`、(3) 10件のノートで 1/10 から「表紙へ」を押すと表紙が出て、URL が `?cover=front`(`replace`)、読み上げが 027 の表紙の文、要求が増えない、(4) 表紙で「表紙へ」「前のページ」が `disabled`、それ以外の位置(日記のページ・裏表紙・仮のページ)で「表紙へ」が使える、(5) キーボードで「表紙へ」を押すと(Enter・Space)フォーカスが「次のページ」へ移る、(6) 動きのある設定で、めくりの枠に返る紙が4枚(白紙3枚 + 表紙の写し)あり、白紙に日記の日付・文章・タグ・いいねの文字がない、枠の中にフォーカスできる要素がない、最後の紙の `animationend` でだけ枠が消える、(7) 1/1 で「表紙へ」を押すと返る紙が1枚(「前のページ」と同じ)、(8) 表紙から「次のページ」で 1/1、(9) 「表紙へ」にフォーカスがあるときに ← / → で1枚めくれる、を確かめるテストを追加する。「既存テストの変更の記録」の1行目を置き換える。失敗を確かめる(US1-1、US1-2、US1-4〜US1-8、FR-001〜FR-004、FR-007〜FR-009、FR-013、FR-016〜FR-018、T2、T7)
- [x] T005 [P] [US1] `e2e/notebook-cover-jump.spec.ts`(新規。既存の `e2e/helpers/seed-session.ts` の `seedTextDiaries` などを使う)に US1 の e2e を書く: (1) 4つのボタンが1行で、左端から「表紙へ」「前のページ」、右端から「裏表紙へ」「次のページ」、どれも紙と交わらない(US1-1)、(2) 1/10 から「表紙へ」で `.notebook__leaf--blank` が3つ現れた後に表紙(ラベルのニックネーム)が出る(US1-2)、(3) クリックから枠が消えるまでが 1000ms 以内(`performance.now()` と枠の消失を待って測る。US1-3、SC-002)、(4) 動きの途中(各紙の `animation` を 200ms・500ms で止めて)の白紙に日記の文字がなく、紙の軸がリングの位置で、ノートの領域・矢印の行と交わらない(US1-4、FR-007、FR-009)、(5) 表紙で「表紙へ」「前のページ」が使えず、`aria-live` の文が表紙の文(US1-5)、(6) Tab で「表紙へ」→ Enter でフォーカスが「次のページ」(US1-6、SC-003)、(7) 「次のページ」で 1/1(US1-7)、(8) 1/1 で「表紙へ」は `.notebook__leaf` が1つ(US1-8)。あわせて `e2e/notebook-covers.spec.ts` の2つのテストを「既存テストの変更の記録」のとおり置き換える。失敗を確かめる

### Implementation for User Story 1

- [x] T006 [US1] `apps/web/src/features/notebook/notebook-state.ts` に `jump(s, target, reducedMotion)` を data-model.md §2 の規則で実装する(この段階では `'front'` と `'back'` の両方の向きの # 1・# 3・# 4 と動きを入れる。# 5 は `index` を端の仮のページに移し、その側を `loading` にするところまで。`jumping` は US3 の T016 で加える)。T003 を通す
- [x] T007 [US1] `apps/web/src/components/icons.tsx` に `ArrowToStartIcon`・`ArrowToEndIcon` を加え、`apps/web/src/features/notebook/Notebook.tsx` の矢印の行に「表紙へ」「裏表紙へ」のボタン(contracts/ui.md §1。`disabled` は `frontCover`/`backCover`、`onClick` で `pressedRef` を立てて `jump`、`interactedRef = true`)を加え、`pressedRef` の型を `'prev' | 'next' | 'front' | 'back'` に広げてフォーカスの移動を一般化する。`apps/web/src/styles.css` の `.notebook__controls` から `justify-content: space-between` を外し、`.notebook__arrow--prev { margin-inline-end: auto }` を加える。T004 の (1)〜(5)・(7)〜(9) を通す
- [x] T008 [US1] `apps/web/src/styles.css` に続けてめくる動きの規則を加える: `.notebook__leaf--order-1`〜`-3`(と、その中の `.diary-page`・`.cover-board`)の `animation-delay`(120ms・240ms・360ms)、めくる紙の `animation-fill-mode: both`、白紙の「次」の向き(`.notebook__leaf--next.notebook__leaf--blank { animation-name: notebook-turn-next }`)。1枚の時間・曲線・`@keyframes` は変えない。T004 の (6)・T005 を通す

**Checkpoint**: 端の日記が読み込み済みのノートで、「表紙へ」が使える(読み込みが要るときの振る舞いは US3)

---

## Phase 4: User Story 2 - 「裏表紙へ」で一度に裏表紙を見る (Priority: P1)

**Goal**: 「裏表紙へ」で、今の紙と白紙が続けて左へ返り、裏表紙が現れる

**Independent Test**: B のノートの表紙から「裏表紙へ」を1回押し、表紙と白紙が続けて左へ返った後に裏表紙が出る。「前のページ」で 1/10

### Tests for User Story 2 ⚠️

- [x] T009 [US2] `apps/web/tests/notebook-state.test.ts` に `jump(s, 'back', …)` のテストを追加する: # 1(裏表紙で何もしない)、# 3(`newer: 'end'` かつ最後のページで `flip(s, 'next')` と同じ)、# 4(`index = items.length`、`backCover` が true、`turn = { direction: 'next', from: 今の紙, leaf: 今の紙, blanks: 3 }`)、表紙から(`from: 'front'`)、日記1件のノートで、その1件から `jump('back')` は1枚のめくり・表紙から `jump('back')` は `blanks: 3`(spec Edge Cases)、`reducedMotion` で `turn: null`、`positionOf()` が `{ kind: 'back' }`。T006 で入れた規則のうち未確認の分を確かめる。失敗するテストがない場合は、どの規則を確かめたかをコミットメッセージに書く(FR-004、FR-007、FR-008、FR-012)
- [x] T010 [US2] `apps/web/tests/notebook.test.tsx` に、(1) 1/3 から「裏表紙へ」で裏表紙が出て、URL が `?cover=back`、読み上げが 027 の裏表紙の文、(2) めくりの枠の紙が DOM の順で 白紙3枚 → 1/3 の写し(1/3 が一番上)で、すべて `notebook__leaf--next`、(3) 表紙から「裏表紙へ」で枠の一番上が表紙の写し、(4) 裏表紙で「裏表紙へ」「次のページ」が `disabled`、キーボードで押したときはフォーカスが「前のページ」、(5) 裏表紙から「前のページ」で 1/10、(6) 裏表紙から「表紙へ」で表紙、(7) 1/10 から「裏表紙へ」は返る紙が1枚、を確かめるテストを追加する。失敗を確かめる(US2-1〜US2-6、FR-004、FR-007、FR-008、FR-017、FR-018)
- [x] T011 [P] [US2] `e2e/notebook-cover-jump.spec.ts` に US2 の e2e を追加する: (1) 1/3 から「裏表紙へ」で、1/3 の紙が左へ返り、続けて白紙が返って裏表紙が出る(動きの途中を止めて、一番上の紙が 1/3 の写し・その下が白紙であることを確かめる。US2-1)、(2) 表紙から「裏表紙へ」で裏表紙(US2-2)、(3) 裏表紙で「裏表紙へ」「次のページ」が使えず、`aria-live` の文が裏表紙の文、キーボードで押したときのフォーカスが「前のページ」(US2-3)、(4) 「前のページ」で 1/10(US2-4)、(5) 裏表紙から「表紙へ」で表紙(US2-5)、(6) 1/10 から「裏表紙へ」は `.notebook__leaf` が1つ(US2-6)、(7) クリックから枠が消えるまでが 1000ms 以内(SC-002)。失敗を確かめる

### Implementation for User Story 2

- [x] T012 [US2] T009〜T011 で失敗した点を `apps/web/src/features/notebook/notebook-state.ts`・`apps/web/src/features/notebook/Notebook.tsx`・`apps/web/src/styles.css` で直し、T009〜T011 を通す(「次」の向きの重なりの順・白紙の向き・フォーカスの移動先)

**Checkpoint**: 端の日記が読み込み済みのノートで、「表紙へ」「裏表紙へ」の両方が使える

---

## Phase 5: User Story 3 - 動きを減らす設定・読み込みの失敗でも正しく動く (Priority: P2)

**Goal**: 端がまだ確認できていないときは端の側だけを読み、読み込み中・失敗・再試行を示す。動きを減らす設定・動きの途中の操作・読み込み中の別の操作でも正しく動く

**Independent Test**: 動きを減らす設定で「表紙へ」を押すと即座に表紙。古い側の読み込みを失敗させて「表紙へ」を押すと、表紙は出ず失敗と再試行が出る

### Tests for User Story 3 ⚠️

- [x] T013 [US3] `apps/web/tests/notebook-state.test.ts` に、(1) `jump` の # 5(`older: 'more'`・`'failed'`・`'gone'` で `index -1`、`older: 'loading'`、`jumping: 'older'`、`turn.leaf: 'blank'`、`frontCover` が false)と # 2(同じ読み込み中に押しても `s` のまま)、新しい側の対、(2) `jumpLoaded` が `jumping` の側のときだけ `items` を置き換え、`index` を `-1`/`items.length`、端の状態を応答の `hasOlder`/`hasNewer` から決める(`hasOlder: true` を返されたら表紙にならず仮のページ。T3)、`latestDate` を更新、`jumping: null`、`turn` を変えない、(3) `jumping` が別の側・`null` のときの `jumpLoaded`/`jumpFailed`/`jumpRetry` は `s` のまま、(4) `jumpFailed` が `failed`/`gone` にし `jumping` を残す、`jumpRetry` が `loading` にする、(5) 取り消し: `jumping` 中の `flip()` と反対向きの `jump()` が `jumping: null` にし、その側の `loading` を `more` に戻す、(6) `jumping` の側への `loaded()`・`loadFailed()` は `s` のまま、別の側は 027 のまま、(7) `openState()` が `jumping: null`、を確かめるテストを追加する。失敗を確かめる(FR-011、FR-014、FR-015、T3、T4)
- [x] T014 [US3] `apps/web/tests/notebook.test.tsx` に、(1) 30件のうち最新 10件(`hasOlder: true`)で開いて「表紙へ」を押すと、仮のページ「ページを読み込んでいます」が出て、要求は `notebook?start=oldest&limit=10` の1回だけ(`before=` の要求がない)、応答(`hasOlder: false`)で表紙が出る、(2) その要求が失敗すると表紙は出ず、失敗の文と「再試行」が出て、「再試行」で同じ `start=oldest` の要求をやり直し、成功で表紙、(3) 404 で「閲覧できなくなった可能性があります」、(4) `?cover=front` で開き(`hasNewer: true`)、「裏表紙へ」で `notebook?limit=10` の要求、失敗で裏表紙が出ず失敗と「再試行」、(5) 読み込みを止めた状態で「表紙へ」の直後に「次のページ」を押すと、そのページが表示され、後から応答が届いても表紙へ移らない(FR-015)、(6) 読み込み中に「表紙へ」を何度押しても要求は1回、(7) 動きを減らす設定で「表紙へ」「裏表紙へ」の枠が作られず、すぐ表紙・裏表紙、(8) 動きの途中に「次のページ」・→・左へのスワイプで、表紙の次(最初のページ)が表示される、(9) 読み込みが要るときも、表紙が出てボタンが使えなくなった時点でフォーカスが「次のページ」へ移る、(10) 画面を離れた後に届いた応答で状態が変わらない、を確かめるテストを追加する。失敗を確かめる(US3-1〜US3-5、FR-011、FR-012、FR-014、FR-015、FR-017、T2〜T4)
- [x] T015 [P] [US3] `e2e/notebook-cover-jump.spec.ts` に US3 の e2e を追加する: (1) `page.emulateMedia({ reducedMotion: 'reduce' })` で「表紙へ」「裏表紙へ」の `.notebook__turn` が出ず、すぐ表紙・裏表紙(US3-1)、(2) 30件のノートで「表紙へ」の後に表紙、その間の要求に `start=oldest` が1回、`before=` が0回(US3-2、SC-006)、(3) `notebook?start=oldest*` を `route.abort()` で失敗させて「表紙へ」で `.cover-board--front` が 0 件・「再試行」が出て、失敗を外して「再試行」で表紙(US3-3、SC-005)、(4) `?cover=front` で開いて `notebook?limit=10` を失敗させ「裏表紙へ」で `.cover-board--back` が 0 件(US3-4、SC-005)、(5) 「表紙へ」の動きの途中に「次のページ」・→・左へのスワイプで 1/1(US3-5)、(6) 応答を遅らせて「表紙へ」の直後に「次のページ」を押すと、応答の後も表紙に移らない(Edge Cases)。失敗を確かめる

### Implementation for User Story 3

- [x] T016 [US3] `apps/web/src/features/notebook/notebook-state.ts` の `NotebookState` に `jumping` を加え(`openState` は `null`)、`jump` の # 2・# 5 と取り消し、`jumpLoaded`・`jumpFailed`・`jumpRetry`、`flip` の取り消し、`loaded`・`loadFailed` の `jumping` の側を捨てる規則を data-model.md §2 のとおり実装する。T013 を通す
- [x] T017 [US3] `apps/web/src/features/notebook/Notebook.tsx` に端の読み込み(`jumpRead(side)`: `openQuery({ kind: 'front' | 'back' })` で要求し、`toItems()` で検証し、`generationRef` と `jumpTokenRef` が今のものと同じときだけ `jumpLoaded`/`jumpFailed` に渡す)を加え、`jump` の後に `state.jumping` が立って読み込み中になったら `jumpRead` を呼ぶ。仮のページの「再試行」は、`state.jumping` がその側なら `jumpRetry` → `jumpRead`、それ以外は今の `read`。失敗の `ErrorMessage` には今の `edgeErrors` を使う。T014・T015 を通す

**Checkpoint**: どのノート・どの位置からでも、「表紙へ」「裏表紙へ」が1回の操作で使える(SC-001)

---

## Phase 6: User Story 4 - どのノートでも、どの画面幅でも使える (Priority: P2)

**Goal**: 相手・自分のノート、360px・拡大200%で同じく使える。日記0件ではボタンを出さない

**Independent Test**: 幅 360px と拡大200%で自分のノートを開き、4つのボタンが1行で横スクロールが起きず、「表紙へ」「裏表紙へ」が使える

### Tests for User Story 4 ⚠️

- [x] T018 [US4] `apps/web/tests/notebook.test.tsx` に、日記0件のノート(相手・自分)で「表紙へ」「裏表紙へ」のボタンがない(行がない)こと、`?cover=front` で開き直すと表紙(027 の開き方)であることを確かめるテストを追加する。027 の実装で通る場合は回帰のテストとして残し、そのことをコミットメッセージに書く(US4-3、US4-4、FR-005)
- [x] T019 [P] [US4] `e2e/notebook-cover-jump.spec.ts` に US4 の e2e を追加する: (1) ツールバーの「自分の日記」で開く自分のノートに4つのボタンがあり、「表紙へ」「裏表紙へ」が使える(US4-1、FR-006)、(2) 幅 360px と拡大200%相当(幅 640px・`deviceScaleFactor` 2)で、4つのボタンがどれも縦横 44px 以上、同じ行(上端の差 1px 以内)、横スクロールなし、相手の見出し・日付・文章・いいねの行・表紙のラベルの矩形とボタンの矩形が交わらない(US4-2、SC-004)、(3) 日記0件の自分のノートで4つのボタンがない(US4-3)、(4) 「表紙へ」で表紙を表示して再読み込み・同じ URL を開き直すと表紙(US4-4)、(5) 「みんなの日記」の表紙から開いた相手のノートと、相手のページを直接開いたノートの両方で使える(FR-006)。失敗を確かめる

### Implementation for User Story 4

- [x] T020 [US4] T018・T019 で失敗した点を `apps/web/src/styles.css`(`.notebook__controls` の間隔・折り返しなし、狭い幅での `gap` の縮小)・`apps/web/src/features/notebook/Notebook.tsx` で直し、T018・T019 を通す。失敗がない場合は、確かめた内容をコミットメッセージに書いて空のタスクとして閉じる(コードを変えない)

**Checkpoint**: すべてのユーザーストーリーが独立して動く

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T021 [P] `e2e/accessibility.spec.ts` に、ボタンで表紙・裏表紙を表示した画面(ライト・ダーク)の axe の検査(重大な違反なし)を加え、`e2e/notebook-cover-jump.spec.ts` に、ボタンを使った後の `localStorage`・`sessionStorage`・IndexedDB が空であること、同じ配信元以外への要求が 0 件であること、CSP の違反が 0 件であることの確認を加える(FR-002、FR-003、FR-019、FR-021、FR-022、T6、T8)
- [x] T022 `npm run verify` と `npx playwright test e2e/notebook-cover-jump.spec.ts e2e/notebook-covers.spec.ts e2e/notebook.spec.ts e2e/my-notebook.spec.ts e2e/notebook-look.spec.ts e2e/accessibility.spec.ts e2e/toolbar.spec.ts e2e/performance.spec.ts` を通し、quickstart.md の手での確認(特に 3・12・16・23)を行って結果を PR の説明に記録する。027 の既存テスト(上の記録以外)を変えずに通すこと(FR-023)を確かめる

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: なし
- **Foundational (Phase 2)**: T001 → T002。US1〜US4 の前提
- **US1 (Phase 3)**: Phase 2 の後。T003 → T006、T004 → T007 → T008(T005 は T004 と並行可)
- **US2 (Phase 4)**: US1 の後(`jump` とボタンを US1 で入れるため)。T009・T010 → T012(T011 は並行可)
- **US3 (Phase 5)**: US1 の後(US2 と並行可。ただし同じファイルを変えるため、実際には US2 の後に進める)。T013 → T016、T014 → T017(T015 は並行可)
- **US4 (Phase 6)**: US1〜US3 の後
- **Polish (Phase 7)**: すべての後

### Within Each User Story

- テストを先に書き、失敗を確かめてから実装する(憲章 V)
- 状態の関数(`notebook-state.ts`)→ 部品(`Notebook.tsx`)→ 見た目(`styles.css`)の順
- 失敗するテストのコミットは、通す実装のコミットと一緒に push する

### Parallel Opportunities

- e2e のテストのタスク(T005、T011、T015、T019、T021)は、同じストーリーの単体テストのタスクと並行して書ける(別のファイル)。ただし `e2e/notebook-cover-jump.spec.ts` を変えるタスク同士は並行させない
- サーバーの変更がないため、Web 以外の並行作業はない

## Parallel Example: User Story 1

```bash
# 単体テスト(notebook-state.test.ts → notebook.test.tsx)と並行して、e2e を書く
Task: "T003 [US1] notebook-state.test.ts に jump(front) のテスト"
Task: "T005 [P] [US1] e2e/notebook-cover-jump.spec.ts に US1 の e2e"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 2(T001〜T002)
2. US1(T003〜T008)で、端の日記が読み込み済みのノート(10件以下、または端まで読んだ後)で「表紙へ」が動きとともに使える
3. ここで止めると「裏表紙へ」と、読み込みが要るときの振る舞いが足りないため、マージはしない(Spec Kit の流れで全ストーリーを終えてから PR にする)

### Incremental Delivery

1. Foundational → US1(表紙へ)→ US2(裏表紙へ)→ US3(端の読み込み・失敗・取り消し)→ US4(画面幅・すべてのノート)→ Polish
2. 各段階で `npm run verify` を通す。US1・US2 の時点では、端が未確認のときに押すと仮のページで読み込み中のまま止まるため、US3 まで終えてから push してもよい(push の前に品質ゲートを通すことは必須)

## 受け入れ条件の対応表

spec.md のすべての受け入れ条件・要件・成功基準を、少なくとも1つのタスクで扱う。

| 対象 | タスク |
|---|---|
| US1-1 | T004 (1)(2)、T005 (1)、T007 |
| US1-2 | T003、T004 (3)(6)、T005 (2)、T006、T008 |
| US1-3 | T005 (3)、T008 |
| US1-4 | T004 (6)、T005 (4)、T008 |
| US1-5 | T004 (4)、T005 (5)、T007 |
| US1-6 | T004 (5)、T005 (6)、T007 |
| US1-7 | T004 (8)、T005 (7) |
| US1-8 | T003、T004 (7)、T005 (8)、T006 |
| US2-1 | T009、T010 (1)(2)、T011 (1)、T012 |
| US2-2 | T009、T010 (3)、T011 (2)、T012 |
| US2-3 | T010 (4)、T011 (3)、T012 |
| US2-4 | T010 (5)、T011 (4) |
| US2-5 | T010 (6)、T011 (5) |
| US2-6 | T009、T010 (7)、T011 (6) |
| US3-1 | T003、T009、T014 (7)、T015 (1)、T016 |
| US3-2 | T013 (1)(2)、T014 (1)、T015 (2)、T016、T017 |
| US3-3 | T013 (4)、T014 (2)、T015 (3)、T017 |
| US3-4 | T014 (4)、T015 (4)、T017 |
| US3-5 | T014 (8)、T015 (5)、T016 |
| US4-1 | T019 (1) |
| US4-2 | T019 (2)、T020 |
| US4-3 | T018、T019 (3) |
| US4-4 | T018、T019 (4) |
| Edge Cases(1件のノート) | T009 |
| Edge Cases(仮のページから押す) | T004 (4)、T013 (1) |
| Edge Cases(読み込み中の別の操作) | T013 (5)、T014 (5)、T015 (6) |
| Edge Cases(閲覧できなくなった) | T014 (3) |
| Edge Cases(矢印キー・入力欄) | T004 (9)、既存の `notebook-input.test.ts` を維持 |
| Edge Cases(写しを読み上げない・1回だけ読み上げ) | T004 (3)(6) |
| Edge Cases(何度も押す) | T003 (# 1)、T014 (6) |
| Edge Cases(狭い画面で1行) | T019 (2)、T020 |
| FR-001 | T004 (1)、T005 (1)、T007 |
| FR-002 | T004 (2)、T007、T021 |
| FR-003 | T004 (5)、T019 (2)、T021 |
| FR-004 | T003、T004 (4)、T010 (4)、T007 |
| FR-005 | T018、T019 (3) |
| FR-006 | T019 (1)(5) |
| FR-007 | T003、T004 (6)、T005 (4)、T010 (2)(3)、T011 (1)、T008、T012 |
| FR-008 | T003、T009、T004 (7)、T010 (7) |
| FR-009 | T003、T004 (6)、T005 (4)、T014 (1)、T015 (2) |
| FR-010 | T005 (3)、T011 (7)、T008 |
| FR-011 | T013 (5)、T014 (8)、T015 (5) |
| FR-012 | T003、T009、T014 (7)、T015 (1) |
| FR-013 | T004 (3)(6) |
| FR-014 | T013 (1)(2)、T014 (1)、T015 (2)、T017 |
| FR-015 | T013、T014 (2)〜(5)、T015 (3)(4)(6)、T017 |
| FR-016 | T004 (3)、T010 (1)、T019 (4) |
| FR-017 | T004 (5)、T010 (4)、T014 (9)、T007 |
| FR-018 | T004 (8)、T010 (5)(6) |
| FR-019 | T021(保存・送信なし)、plan.md(DDL・API・形式の変更なし) |
| FR-020 | T003(枚数が件数によらない)、T015 (2)(端の側だけを読む) |
| FR-021 | T021 |
| FR-022 | T021 |
| FR-023 | T002(1枚のめくりを変えない)、T022(既存テストを変えずに通す) |
| SC-001 | T014 (1)、T015 (2)(30件のノートでも1回の操作) |
| SC-002 | T005 (3)、T011 (7) |
| SC-003 | T004 (5)、T005 (6)、T011 (3)、T014 (9) |
| SC-004 | T019 (2) |
| SC-005 | T015 (3)(4) |
| SC-006 | T004 (6)、T015 (2) |
| SC-007 | T022(quickstart.md の手での確認と、試用の感想を PR に記録。自動のテストでは測れない) |

## 実装の記録(Implementer、2026-12-15)

- **既存の e2e セレクタ(監査 L2)**: `e2e/notebook-look.spec.ts:721` と `e2e/toolbar.spec.ts:153` の `.notebook__controls button` の最初のボタンは、028 から「表紙へ」になる。前者は「めくるボタンにフォーカスがあるとき ← で1枚めくれる」(`data-notebook-flip`)、後者は「矢印の行のボタンが紙より上にある」ことを確かめるもので、「表紙へ」でも同じ意図で通ることを確かめた。**セレクタは変えていない**(変えると意図が変わるため)。
- **読み上げ(監査 M1)**: plan のとおり、位置が変わった時点で1回だけ読み上げる(動きの終わりは待たない)。
- **1秒以内(監査 M2)**: `e2e/notebook-cover-jump.spec.ts` で、ページの中の測定(クリックから `.notebook__turn` が消えるまでを `performance.now()` と `MutationObserver`)と、`document.getAnimations()` の各紙の `delay + duration` の最大(760ms)が 1000ms 以下であることの2つで確かめた(表紙へ・裏表紙への両方)。
- **読み込み中の「次のページ」(監査 L3)**: 取り消すと読み込み済みの範囲の最も古いページ(30件なら 1/21)が出て、後から届く応答では表紙へ移らないことを、単体テスト・e2e の両方で確かめた。
- **テストの置き場**: 028 の単体テスト(コンポーネント)は、既存の `notebook.test.tsx` の末尾に追加した。
- **手での確認(quickstart.md の 3・12・16・23、SC-007 の試用の感想)**: この実行環境では人の手による操作・試用ができないため、行っていない。自動のテスト(e2e)で動き・並び・1秒以内・端の読み込み・失敗を確かめた。手での確認と試用の感想は、レビューの段階で人が行う。
