---

description: "日記帳(ノート)に表紙と裏表紙を付け、めくる操作を矢印にする の実装タスク"
---

# Tasks: 日記帳(ノート)に表紙と裏表紙を付け、めくる操作を矢印にする

**Input**: Design documents from `/specs/027-notebook-covers/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**(テストのコミットと実装のコミットをまとめて push する)。見た目だけの微調整(影の濃さ・線の太さ)は TDD の対象外だが、spec の受け入れ条件(色のコントラスト、横スクロールなし、重ならない、44px)は先にテストにする。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。表紙(US2)と裏表紙(US3)は、状態の規則を「古い側」「新しい側」で分けて、それぞれのストーリーで変える(data-model.md §2)。

**計画で済んでいること**: 依存の追加・DDL の変更・マイグレーション・ADR はない(research.md §9、§10)。

## 既存テストの変更の記録(憲章 V)

本仕様は 023・024・025 の振る舞いの一部を置き換える。次の既存テストは、**期待値を新しい振る舞いに置き換える(削除・無効化・緩和はしない)**。各テストのコメントとコミットメッセージに「027 FR-xxx による仕様変更」と理由を書く。

| 既存のテスト | 変える内容 | 理由(本仕様) | タスク |
|---|---|---|---|
| `apps/server/tests/integration/notebook-pages.test.ts` の応答を `toEqual({ items, hasOlder, hasNewer })` で比べるもの | 期待値に `latestDate` を加える(値も確かめる) | 応答に `latestDate` が加わる(contracts/api.md) | T001 |
| `apps/web/tests/notebook-state.test.ts` の `isFirst` のテスト、`canFlip` の古い側の端、`loaded` で古い側の仮のページから0件で最初のページへ戻るテスト | `frontCover` のテストにし、最初のページから「前」にめくれる、0件なら表紙になる、に置き換える | FR-011、FR-013、FR-015、research.md §4 | T012 |
| `apps/web/tests/notebook-state.test.ts` の `isLast` のテスト、`canFlip` の新しい側の端、`loaded` で新しい側の仮のページから0件で最後のページへ戻るテスト | `backCover` のテストにし、最後のページから「次」にめくれる、0件なら裏表紙になる、に置き換える | FR-012、FR-013、FR-015 | T017 |
| `apps/web/tests/notebook.test.tsx`「disables the button at each real end with a sentence…(US2-3, US2-4, FR-009)」、「has both buttons disabled for a notebook of one diary」、「moves focus to the opposite button…(audit L1)」、読み上げの「最初のページです」「最後のページです」、`queryByText('最初のページです')` | 最初のページでは「前のページ」が使える → 表紙で使えない、最後のページでは「次のページ」が使える → 裏表紙で使えない、1件のノートは表紙・1件・裏表紙、フォーカスの移動は表紙・裏表紙で確かめる、読み上げは表紙・裏表紙の文 | FR-011〜FR-014、FR-018、FR-020(023 US2-3・US2-4 の置き換え) | T013、T018 |
| `e2e/notebook.spec.ts`「flips with the buttons, arrow keys and touch swipes, and the ends are disabled (US2-1〜US2-6)」、「…24 ページ前へ…`toBeDisabled` と『最初のページです』」、オフラインの失敗のテストの `getByText('最初のページです')` | 端では表紙・裏表紙が出て、その先で使えない。失敗のときは表紙が出ない(`.cover-board` が 0 件) | FR-011〜FR-015 | T014、T019 |
| `e2e/my-notebook.spec.ts`「…with the ends disabled…(US2-1〜US2-4、US2-6)」、「has both buttons disabled for a notebook of one diary (Edge Cases)」 | 自分のノートでも表紙・裏表紙。1件のノートは表紙 ⇄ 1件 ⇄ 裏表紙 | FR-011〜FR-014、FR-024(025 US2-2・US2-3 の置き換え) | T014、T019 |
| `e2e/my-notebook.spec.ts`「shows only my pages and no other diary in the responses (US3-1〜US3-3、SC-005、FR-013)」の、1月1日で `prev` が `toBeDisabled` であることの確認(Spec Auditor M1) | 1月1日から「前のページ」で表紙を表示し、表紙で `prev` が使えないことを確かめる。他人の日記が含まれないことの確認は残す | FR-011、FR-013、FR-024(025 US3 の置き換え) | T014 |
| `e2e/notebook-look.spec.ts` (C12)「the notebook cover on the feed gets no ring and keeps its corners」 | 表紙にリングが付き、四隅が小さく丸いことを確かめる | FR-001(024 FR-009 の置き換え) | T010 |
| `e2e/toolbar.spec.ts` の相手のページで「ページの末尾の『前のページ』」がツールバーに隠れない確認 | ページの末尾の操作(「コメントを見る」のリンク)で同じ性質を確かめ、「前のページ」はページの上にあることを確かめる | FR-023(ボタンがページの上へ移る) | T023 |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US4)
- パスはリポジトリのルートからの相対パス
- `apps/web/tests/notebook.test.tsx`・`apps/web/tests/notebook-state.test.ts`・`e2e/notebook-covers.spec.ts`(新規)・`apps/web/src/features/notebook/Notebook.tsx`・`apps/web/src/styles.css` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定・DDL の追加なし。research.md §9)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのストーリーが使う API の追加、URL の解釈、表紙・裏表紙の部品、ノートへの `owner`・`latestDate` の受け渡し

**⚠️ CRITICAL**: US1〜US4 はこの Phase の後に始める

- [x] T001 [P] `apps/server/tests/integration/notebook-pages.test.ts` に、(a) `?start=oldest&limit=2` が最も古い2件を古い順に返し `hasOlder: false`・`hasNewer: true`、(b) 日記が `limit` 以下なら `hasNewer: false`、(c) すべての読み方の応答に `latestDate` が付き、他人のノートでは非公開の日記を含まない最新の日付、本人のノートでは本人の最新の日付、(d) `before` で0件のときも `latestDate` は値を持つ、(e) 閲覧できる日記が0件なら `latestDate: null`、(f) `start=newest`・`start=` 空は 422(`field: 'start'`)、(g) `start` と `date`/`before`/`after` の同時指定・`start` の複数指定は 422(`field: 'query'`)、(h) 承認前・ブロック・存在しない利用者は `start=oldest` でも今と同じ 404、を確かめるテストを追加する。既存の `toEqual({ items, hasOlder, hasNewer })` は `latestDate` を含めた期待値に置き換える(「既存テストの変更の記録」)。失敗を確かめる(contracts/api.md、FR-026、T1、T3)
- [x] T002 `packages/shared/src/api.ts` の `NotebookSlice` に `latestDate: string | null` を加え、`apps/server/src/social/notebook.ts` に `start` のクエリ(`z.literal('oldest')`)、`assertSinglePointer` の対象への `start` の追加、`readSlice` の `start=oldest` の読み方(古い順に `limit + 1` 件、`hasOlder: false`)、同じトランザクション・同じ `where` での `max(diary_date)` による `latestDate` を実装し、T001 を通す。既存の `apps/server/tests/perf/notebook.perf.test.ts` が通ることも確かめる
- [x] T003 [P] `apps/web/tests/notebook-url.test.ts`(新規)に、`parseNotebookLocation()` の data-model.md §3 の表のすべての行(なし・`date`・`cover=front`・`cover=back`・不正な値・大文字・空・複数指定・`cover` と `date` の同時・不正な日付・関係のないキーの無視)と、`locationQuery()` の日記・表紙・裏表紙・`null` の書き出しを確かめるテストを書き、失敗を確かめる(FR-017、T2)
- [x] T004 `apps/web/src/features/notebook/notebook-url.ts`(新規)に `NotebookLocation`・`Position` の型、`parseNotebookLocation()`、`locationQuery()` を実装し、T003 を通す(日付の検証は `@diary/shared` の `diaryDateSchema` を使う。憲章 VII)
- [x] T005 [P] `apps/web/tests/cover-look.test.ts`(新規。Node)に、`apps/web/src/styles.css` から `--cover-board`・`--cover-edge`・`--cover-label`・`--cover-ink` と `--bg`(ライト・ダーク)・`.diary-page` の `--page-paper` を読み、research.md §3 の比(板 / ライトの背景 ≥ 3、板 / ダークの背景 ≥ 3、板 / 紙 ≥ 3、ラベルの文字 / ラベルの背景 ≥ 4.5)と、リングの値の宣言が `.diary-page, .cover-board` の1箇所だけにあることを確かめるテストを書く。あわせて `apps/web/tests/covers.test.tsx`(新規。jsdom)に、`FrontCover` がラベルにプロフィール画像(または既定のアイコン)・「〇〇さんのノート」・「最新 YYYY年M月D日」だけを持ち、リンク・ボタン・フォーカスできる要素・ID・本文がないこと、マークアップを含むニックネームが文字のまま描かれること、`BackCover` が文字・画像を持たないことを確かめるテストを書く。失敗を確かめる(FR-003〜FR-005、FR-007a、FR-027)
- [x] T006 `apps/web/src/features/notebook/Covers.tsx`(新規)に `FrontCover`・`BackCover` を、`apps/web/src/styles.css` に contracts/ui.md §1 の `.cover-board`(板・縁・縦横比・紙の束の影・`::before` のリング)・`.cover-board--front`・`.cover-board--back`・`.cover-board__label`・`.cover-board__name`(2行の省略)・`.cover-board__latest`・強制カラーの規則と、data-model.md §5 のトークンを実装する。`.diary-page` のリングの値の宣言のセレクターを `.diary-page, .cover-board` に広げる(024 の値は変えない)。T005 を通し、既存の `apps/web/tests/paper-look.test.ts` が通ることを確かめる
- [x] T007 `apps/web/tests/notebook-state.test.ts` に `openState()`・`loaded()` が `latestDate` を受け取り保持・更新するテストを、`apps/web/tests/notebook.test.tsx` に、応答の `latestDate` が `null`・日付の文字列以外(欠けている、`'2026-13-01'`、数値)のとき読み込みの失敗(`ErrorMessage`)になるテストを追加し、モックの応答に `latestDate` を加える。失敗を確かめる(data-model.md §1、憲章 VIII)
- [x] T008 `apps/web/src/features/notebook/notebook-state.ts` の `NotebookState` に `latestDate` を加え(`openState`・`loaded` の引数)、`apps/web/src/features/notebook/Notebook.tsx` の `toItems()` の検証に `latestDate` を加え、`Notebook` の受け取る値を `nickname` から `owner: UserSummary` に変え、開いたときに `avatarVersion` を1つ採る。`apps/web/src/features/social/UserPage.tsx` から `owner={user}` を渡す。表示はまだ変えない。T007 を通す

**Checkpoint**: API・URL の解釈・表紙の部品がそろい、既存のテストがすべて通る

---

## Phase 3: User Story 1 - みんなの日記で、リングノートの表紙を選んで日記を開く (Priority: P1) 🎯 MVP

**Goal**: みんなの日記の表紙の一覧を、リングノートの表紙の見た目にする。選ぶと今と同じく最新のページで開く

**Independent Test**: B・C をフォローする A でみんなの日記を開き、2冊がリングノートの表紙の見た目で最近書いた順に並び、B の表紙で B のノートが最新のページで開く

### Tests for User Story 1 ⚠️

- [x] T009 [P] [US1] `apps/web/tests/notebook-covers.test.tsx` に、各表紙のリンクが `.cover-board--front` を1つ含み、その中のラベルにアイコン・ニックネーム・最新の日付があること、リンクの読み上げの名前が今と同じ「〇〇さんのノート 最新 YYYY年M月D日」であること、長いニックネーム(200文字)でも DOM の文字が全体のまま残ることを確かめるテストを追加する。既存のテスト(順序・アイコン・内容なし・0冊・失敗・もっと見る・Tab と Enter・マークアップ)は変えずに通す。失敗を確かめる(US1-1〜US1-4、FR-003、FR-010、FR-027)
- [x] T010 [P] [US1] `e2e/notebook-covers.spec.ts`(新規)に US1 の e2e を書く: (1) 表紙が C、B の順、各表紙に青い板(背景色 `rgb(79, 116, 160)`)・左端のリングの背景画像(`notebook-ring.svg`)・四隅の丸み・生成りのラベル、ラベルにニックネーム・日付、本文・件数・いいねがない(US1-1、US1-2)、(2) Tab でフォーカスし Enter で B の最新のページが開く(US1-3)、(3) A 本人の表紙がない(US1-4)、(4) 幅 360px と拡大200%相当(幅 640px・`deviceScaleFactor` 2)で横スクロールなし、ラベルの文字の矩形が板の中に収まりリングの領域と交わらない、360px で2列(US1-5、FR-008)、(5) ダークモードで axe の `color-contrast` を含む重大な違反なし(US1-6、FR-007a)、(6) プロフィール画像の読み込みを失敗させても表紙とラベルの文字があり、選んで開ける(Edge Cases)、(7) リングの SVG を失敗させてもラベルの文字と選ぶ操作が使える(Edge Cases)。あわせて `e2e/notebook-look.spec.ts` の (C12) を「表紙にリングが付き、角の丸みが紙と同じ 0.5rem」に置き換える(「既存テストの変更の記録」)。失敗を確かめる

### Implementation for User Story 1

- [x] T011 [US1] `apps/web/src/features/social/FeedPage.tsx` の表紙を `<Link className="notebook-cover"><FrontCover … /></Link>` に置き換え、`apps/web/src/styles.css` の 023 の `.notebook-cover` の枠線のカードの見た目を取り除き、`.notebook-covers` の格子(`minmax(min(9.5rem, 100%), 1fr)`、各表紙の最大幅 15rem)、リンクのホバー・フォーカスの影を実装する。T009・T010 を通す

**Checkpoint**: みんなの日記がリングノートの表紙の一覧になる(ノートの中はまだ 023 のまま)

---

## Phase 4: User Story 2 - 最初のページからめくって表紙を見る (Priority: P1)

**Goal**: 最初の日記のページからさらに前へめくると表紙、表紙から次へめくると最初のページ。URL `?cover=front`

**Independent Test**: 日記3件の B のノートで 1月1日から右へスワイプ(または「前のページ」・←)で表紙が出て、「前のページ」が使えず、「次のページ」で 1月1日に戻る

### Tests for User Story 2 ⚠️

- [x] T012 [P] [US2] `apps/web/tests/notebook-state.test.ts` に、古い側について: `canFlip(s, 'prev')` が最初のページ(`older: 'end'`)で true・表紙で false、`flip` で `index -1` かつ `frontCover` が true、表紙から「次」で最初のページ、`loaded(older)` が仮のページで0件・`hasMore: false` なら `index -1` のまま `frontCover` になる、`failed`・`gone`・`loading` では `frontCover` が false、`sheetAt`・`flip` の `turn` と `turnLayers()` が「最初のページ → 表紙」で `{ under: 最初のページ, leaf: 'front' }`・「表紙 → 最初のページ」で `{ under: null, leaf: 'front' }`、動きを減らす設定で `turn: null`、`positionOf()` が表紙で `{ kind: 'front' }`・仮のページで `null`、日記0件で `frontCover` が false、を確かめるテストを追加する。`isFirst` のテストと、古い側の仮のページから0件で最初のページへ戻るテストを置き換える(「既存テストの変更の記録」)。失敗を確かめる(FR-011、FR-013〜FR-016、FR-019)
- [x] T013 [US2] `apps/web/tests/notebook.test.tsx` に、(1) 最初のページで「前のページ」・←・右へのスワイプのそれぞれで表紙(`.cover-board--front`、ラベルにニックネーム・`latestDate` の日付)が出る、(2) 表紙で「前のページ」が `disabled`、← が何もしない、押したボタンが使えなくなったら「次のページ」へフォーカスが移る、(3) 読み上げが「〇〇さんのノートの表紙。最新 YYYY年M月D日。これより前のページはありません」、(4) 表紙から「次のページ」で最初のページ、(5) めくった後の URL が `?cover=front`、開き直しの要求が出ない、(6) `?cover=front` で開くと `notebook?start=oldest&limit=10` を要求し表紙が出る、ラベルの日付は応答の `latestDate`(読み込んだ範囲の外の日付でも)、(7) `?cover=front` で日記0件なら「まだ絵日記がありません」、(8) 不正な URL(data-model.md §3 の `invalid` の各例)で要求が0件・「このページは開けません」、(9) 古い側が読み込み中・失敗・404 のときは表紙が出ず仮のページ、失敗から再試行で0件なら表紙、(10) めくりの枠の中に表紙の写しがあり、枠の中にフォーカスできる要素がない、(11) 「戻る」で `?cover=front` に戻ると表紙で開き直す、を確かめるテストを追加する。023 の「最初のページで前のページが使えない」「最初のページです」を確かめる部分を置き換える(「既存テストの変更の記録」)。失敗を確かめる(US2-1〜US2-6、FR-011、FR-013〜FR-018、T2、T7、T8)
- [x] T014 [P] [US2] `e2e/notebook-covers.spec.ts` に US2 の e2e を追加する: (1) 1月1日から右へのスワイプ(タッチ)・「前のページ」・← のそれぞれで表紙が出る(US2-1、US2-2)、(2) 表紙で「前のページ」が使えず、`aria-live` の文に「表紙」(US2-3)、(3) 「次のページ」・→・左へのスワイプで 1月1日に戻る(US2-4)、(4) めくる途中(100・200・300ms でアニメーションを止めて)の表紙の写しの軸がリングの位置で、ノートの領域からはみ出さず、リングが動かない(FR-016。024 の SC-008 の測り方)、(5) 動きを減らす設定で枠が出ない(US2-5)、(6) `notebook?before=*` を失敗させて前へめくると表紙が出ず再試行が出る(US2-6、SC-005)、(7) 表紙で再読み込み・「戻る」「進む」で同じ表示(FR-017)、(8) 自分のノートでも同じ(FR-024)。あわせて `e2e/notebook.spec.ts`・`e2e/my-notebook.spec.ts` の、古い側の端で「前のページ」が使えない・「最初のページです」の確認を、表紙が出てその先で使えない確認に置き換え、オフラインの失敗のテストは `.cover-board` が 0 件であることを確かめる形にする(「既存テストの変更の記録」)。失敗を確かめる

### Implementation for User Story 2

- [x] T015 [US2] `apps/web/src/features/notebook/notebook-state.ts` に `Sheet` 型、`sheetAt()`、`frontCover()`、`positionOf()` を加え、`canFlip(prev)` を `index > -1` に、`loaded(older)` を data-model.md §2 の規則に、`flip()`・`turnLayers()` を `Sheet` に対応させ、`isFirst` を取り除く(`Notebook.tsx` の `isFirst` の利用は、同じコミットで `frontCover` を使う形に最小限で直す)。T012 を通す
- [x] T016 [US2] `apps/web/src/features/notebook/Notebook.tsx` で、表紙の位置に `FrontCover`(`owner`、`state.latestDate`、開いたときの `avatarVersion`)を `.notebook__page` の中に描き、URL の解釈を `parseNotebookLocation()` に置き換え(`invalid` で要求しない、`front` で `start=oldest` を要求し `index -1` で開く)、URL の書き出しと 026 の自分の書き込みの判定を `locationQuery()` の文字列で行い、読み上げに表紙の文を出し、「最初のページです」を取り除き、めくりの枠の写しに `'front'` を描き、枠を測る対象に `.notebook__page .cover-board` を加える。`apps/web/src/styles.css` に、枠の中の `.cover-board` の写し(リング・紙の束なし、`transform-origin: var(--ring-axis) 50%`、024 と同じアニメーション)と、ノートの中の表紙の外側の余白・最大幅を `.diary-page` と同じにする規則を加える。T013・T014 を通す

**Checkpoint**: 表紙までめくれる。裏表紙側は 023 のまま(最後のページで「次のページ」が使えない)

---

## Phase 5: User Story 3 - 最後のページからめくって裏表紙を見る (Priority: P1)

**Goal**: 最後の日記のページからさらに次へめくると裏表紙、裏表紙から前へめくると最後のページ。URL `?cover=back`

**Independent Test**: B のノートを開き(1月3日)、左へスワイプ(または「次のページ」・→)で裏表紙が出て、「次のページ」が使えず、「前のページ」で 1月3日に戻る

### Tests for User Story 3 ⚠️

- [x] T017 [P] [US3] `apps/web/tests/notebook-state.test.ts` に、新しい側について T012 と対になるテスト(`canFlip(next)`、`backCover`、`loaded(newer)` の仮のページで0件 → 裏表紙、失敗では裏表紙にならない、`turnLayers()` が「最後のページ → 裏表紙」で `{ under: null, leaf: 最後のページ }`・「裏表紙 → 最後のページ」で `{ under: 'back', leaf: 最後のページ }`、`positionOf()` が `{ kind: 'back' }`、日記1件のノートで 表紙 ⇄ 1件 ⇄ 裏表紙)を追加し、`isLast` のテストと新しい側の仮のページから0件で最後のページへ戻るテストを置き換える(「既存テストの変更の記録」)。失敗を確かめる(FR-012〜FR-016、Edge Cases)
- [x] T018 [US3] `apps/web/tests/notebook.test.tsx` に、(1) 最後のページで「次のページ」・→・左へのスワイプで裏表紙(`.cover-board--back`)が出て、裏表紙にニックネーム・画像・ID・日記の内容がない、(2) 裏表紙で「次のページ」が `disabled`、「前のページ」へフォーカスが移る、(3) 読み上げが「裏表紙。これより後ろのページはありません」、(4) 「前のページ」で最後のページ、(5) URL が `?cover=back`、`?cover=back` で開くと `notebook?limit=10` を要求して裏表紙が出る、(6) 新しい側が読み込み中・失敗のときは裏表紙が出ない、(7) 日記1件のノートで 表紙 → 1件 → 裏表紙 と進み、それぞれの端でボタンが使えない、(8) めくりの枠の中に最後のページの写しと裏表紙の写しがあり、フォーカスできる要素がない、を確かめるテストを追加する。023 の「最後のページで次のページが使えない」「最後のページです」「1件のノートで両方使えない」を確かめる部分を置き換える(「既存テストの変更の記録」)。失敗を確かめる(US3-1〜US3-5、FR-005、FR-012〜FR-018)
- [x] T019 [P] [US3] `e2e/notebook-covers.spec.ts` に US3 の e2e を追加する: (1) 1月3日から左へのスワイプ・「次のページ」・→ で裏表紙(US3-1、US3-2)、(2) 裏表紙に利用者の情報・日記の内容がなく、表紙と同じ板の色とリング(US3-3)、(3) 「次のページ」が使えず、`aria-live` の文に「裏表紙」(US3-4)、(4) 「前のページ」・←・右へのスワイプで 1月3日に戻る(US3-5)、(5) めくる途中の測定(T014 (4) と同じ)、(6) `notebook?after=*` を失敗させて次へめくると裏表紙が出ない(SC-005)、(7) 日記1件のノートで 表紙 ⇄ 1件 ⇄ 裏表紙(Edge Cases)、(8) 自分のノートでも同じ(FR-024)。あわせて `e2e/notebook.spec.ts`・`e2e/my-notebook.spec.ts` の、新しい側の端で「次のページ」が使えない・「最後のページです」の確認と「1件のノートで両方のボタンが使えない」を、裏表紙・表紙が出てその先で使えない確認に置き換える(「既存テストの変更の記録」)。失敗を確かめる

### Implementation for User Story 3

- [x] T020 [US3] `apps/web/src/features/notebook/notebook-state.ts` に `backCover()` を加え、`canFlip(next)` を `index < items.length` に、`loaded(newer)` を data-model.md §2 の規則に、`sheetAt()` に `'back'` を加え、`isLast` を取り除く(`Notebook.tsx` の `isLast` の利用は、同じコミットで `backCover` を使う形に最小限で直す)。T017 を通す
- [x] T021 [US3] `apps/web/src/features/notebook/Notebook.tsx` で、裏表紙の位置に `BackCover` を描き、`?cover=back` で開く(指定なしと同じ要求で `index = items.length`)、読み上げに裏表紙の文を出し、「最後のページです」を取り除き、めくりの枠の写しに `'back'` を描く。`apps/web/src/styles.css` の `.cover-board--back` の影と、枠の中の写しの規則を仕上げる。T018・T019 を通す

**Checkpoint**: 表紙 ⇄ 日記のページ ⇄ 裏表紙 が、ボタン・キー・スワイプ・URL のすべてでそろう

---

## Phase 6: User Story 4 - 矢印のボタンでページをめくる (Priority: P2)

**Goal**: めくるボタンを、ページの紙の上の外側に1行で並ぶ左右の矢印にする(人間の回答 Q1 = A)

**Independent Test**: 幅 1280px で B のノートを開き、見出しとページの間に左右の矢印が1行で並び、それぞれでめくれ、キーボードで操作でき、名前が「前のページ」「次のページ」

### Tests for User Story 4 ⚠️

- [x] T022 [US4] `apps/web/tests/notebook.test.tsx` に、(1) `nav[aria-label="ページをめくる"]` が `.notebook__stage` より前にあり、中のボタンは「前のページ」「次のページ」の順の2つだけ、(2) 各ボタンの名前は `aria-label` で、中の SVG は `aria-hidden="true"`・`focusable="false"`、ボタンに見える文字がない、(3) ページの下に文字のボタン・「最初のページです」「最後のページです」がない、(4) ボタンに `data-notebook-flip` があり、フォーカスがあるときも ←/→ でめくれる、を確かめるテストを追加する。失敗を確かめる(US4-1〜US4-3、FR-020)
- [x] T023 [P] [US4] `e2e/notebook-covers.spec.ts` に US4 の e2e を追加する: (1) 幅 1280px で、ボタンの行が相手の見出し(`header.user-header`)の下端より下・ページの紙(`.diary-page` または `.cover-board`)の上端より上にあり、「前のページ」が行の左端・「次のページ」が右端、ボタンの矩形が紙・表紙・裏表紙と交わらない(US4-1、FR-022、FR-023)、(2) 左右の矢印でそれぞれ前後へめくれる(US4-2)、(3) Tab でボタンにフォーカスが移り、輪郭が見え、名前が「前のページ」「次のページ」(US4-3)、(4) 幅 360px と拡大200%相当でボタンが縦横 44px 以上、日付・天気・文章・絵・見出し・いいね・コメントの行の矩形と交わらず、横スクロールなし(US4-4、FR-021、FR-022)、(5) 使えないボタンの枠が点線で不透明度が下がる(FR-021)、(6) めくる途中の枠の矩形がボタンの矩形と交わらない(FR-022)、(7) 自分のノート(ツールバーの「自分の日記」)でも同じボタン・表紙・裏表紙(US4-5、FR-024)。あわせて `e2e/toolbar.spec.ts` の相手のページの「ページの末尾の『前のページ』」の確認を、末尾の「コメントを見る」で同じ性質を確かめ、「前のページ」がページの上にあることを確かめる形に置き換える(「既存テストの変更の記録」)。失敗を確かめる

### Implementation for User Story 4

- [x] T024 [US4] `apps/web/src/components/icons.tsx` に `ArrowLeftIcon`・`ArrowRightIcon` を加え、`apps/web/src/features/notebook/Notebook.tsx` の `nav.notebook__controls` を `.notebook__stage` の前へ移し、ボタンを `aria-label` と矢印のアイコンにする。`apps/web/src/styles.css` の `.notebook__controls`(1行、`space-between`)と `.notebook__arrow`(2.75rem 以上、丸い枠、使えない状態の点線と不透明度 0.4)を実装する。T022・T023 を通す

**Checkpoint**: すべてのストーリーが独立して動く

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T025 [P] `e2e/accessibility.spec.ts` の「the covers and the notebook pages have no serious violations…」と、ダークモードの color-contrast のテストに、ノートの表紙・裏表紙を表示した状態(`?cover=front`・`?cover=back`)を axe と横スクロールの確認の対象として追加する(FR-007a、SC-003、SC-004)
- [x] T026 [P] `e2e/notebook-covers.spec.ts` に、表紙・裏表紙までめくった後に `localStorage`・`sessionStorage`・IndexedDB に表紙・日記の情報がないこと、同じ配信元以外への要求が 0 件であること、表紙・裏表紙の表示のための応答(`/notebook`)に件数・日付の一覧・閲覧できない人の情報がないことを確かめる e2e を追加する(FR-025、FR-026、FR-028、SC-007。023 の `e2e/notebook.spec.ts`「privacy of reading」と同じ判定)
- [x] T027 [P] 023 の `specs/023-feed-notebook-flip/contracts/ui.md` の「端」の行と、024 の `specs/024-realistic-notebook-look/contracts/ui.md` の表紙に関する記述に、「027 で置き換え(`specs/027-notebook-covers/contracts/ui.md`)」の注記だけを加える(023・024 の spec は書き換えない)。023 の `contracts/api.md` の `GET /users/:handle/notebook` に、027 で `start`・`latestDate` を加えた旨の注記を加える
- [x] T028 品質ゲートと回帰の確認: `npm run verify`(typecheck・lint・test・audit・secrets)と `npm run test:e2e` を実行し、023〜026 の既存の e2e(`e2e/notebook.spec.ts`・`e2e/notebook-look.spec.ts`・`e2e/my-notebook.spec.ts`・`e2e/toolbar.spec.ts`・`e2e/performance.spec.ts`・`e2e/diary-*.spec.ts`)を含めてすべて成功することを確かめる(FR-029)。`quickstart.md` §3 を手で行い(SC-006 の見た目の確認を含む)、結果を PR の説明に書く

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 2**: T001 → T002(サーバー)、T003 → T004(URL)、T005 → T006(表紙の部品)、T007 → T008(状態と受け渡し。T002 の型の後)。サーバー・URL・表紙の部品の3つの組は互いに独立
- **US1(Phase 3)**: T006 の後。US2〜US4 とは独立(ノートの中を変えない)
- **US2(Phase 4)**: T004・T006・T008 の後
- **US3(Phase 5)**: US2 の後(`Sheet` 型・`sheetAt()`・URL の書き出しを US2 で作るため)
- **US4(Phase 6)**: Phase 2 の後。US2・US3 と同じ `Notebook.tsx`・`notebook.test.tsx` を変えるため、US3 の後に行う
- **Polish(Phase 7)**: すべてのストーリーの後

### Within Each User Story

- テスト → 失敗の確認 → 実装 → 成功の確認
- 失敗するテストのコミットは、通す実装のコミットと一緒に push する

### Parallel Opportunities

- Phase 2: T001、T003、T005 は並行できる(別のファイル)。T002・T004・T006 もそれぞれの組の中で順に、組の間は並行できる
- US1 の T009・T010 は並行できる。US1 全体は US2 と並行できる(別のファイル。`styles.css` の変更は別の節)
- US2 の T012 と T014、US3 の T017 と T019 は並行できる(別のファイル)
- Polish の T025・T026・T027 は並行できる

## Parallel Example: Phase 2

```bash
Task: "T001 notebook-pages.test.ts に start=oldest と latestDate のテスト"
Task: "T003 notebook-url.test.ts(新規)"
Task: "T005 cover-look.test.ts・covers.test.tsx(新規)"
# その後、T002・T004・T006 をそれぞれ実装し、T007 → T008
```

## Parallel Example: User Story 2

```bash
Task: "T012 notebook-state.test.ts の古い側のテスト"
Task: "T014 e2e/notebook-covers.spec.ts の US2"
# T013(notebook.test.tsx)を書いた後、T015 → T016 で実装する
```

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 2(T001〜T008)
2. US1(T009〜T011)で、みんなの日記がリングノートの表紙の一覧になる
3. ここで止めても、要望の「表紙の作成」と「みんなの日記での表示・選んで開く」を届けられる

### Incremental Delivery

1. MVP → US2(表紙へめくる)→ US3(裏表紙へめくる)→ US4(矢印のボタン)→ Polish
2. 各段階で `npm run verify` を通す。US2 の後は「表紙はあるが裏表紙はまだ」の状態でも、既存の振る舞いを壊さない(最後のページは 023 のまま)

## 受け入れ条件の対応表

spec.md のすべての受け入れ条件・要件・成功基準を、少なくとも1つのタスクで扱う。

| 対象 | タスク |
|---|---|
| US1-1 | T009、T010、T011 |
| US1-2 | T005、T009、T010、T011 |
| US1-3 | T010、T011(既存の `notebook-covers.test.tsx` の Tab と Enter) |
| US1-4 | T010(既存のサーバーの範囲の判定は変えない) |
| US1-5 | T010、T011 |
| US1-6 | T005、T010、T025 |
| US2-1 | T013、T014、T015、T016 |
| US2-2 | T013、T014、T016 |
| US2-3 | T012、T013、T014、T016 |
| US2-4 | T012、T013、T014、T016 |
| US2-5 | T012、T014、T016 |
| US2-6 | T012、T013、T014、T015 |
| US3-1 | T018、T019、T021 |
| US3-2 | T018、T019、T021 |
| US3-3 | T005、T018、T019、T021 |
| US3-4 | T017、T018、T019、T021 |
| US3-5 | T017、T018、T019、T021 |
| US4-1 | T022、T023、T024 |
| US4-2 | T023、T024 |
| US4-3 | T022、T023、T024 |
| US4-4 | T023、T024 |
| US4-5 | T014、T019、T023 |
| Edge Cases(1件のノート) | T017、T018、T019 |
| Edge Cases(動きの途中の操作、表紙で止まる) | T012、T014(024 の既存のテストも維持) |
| Edge Cases(表示中に閲覧できなくなる) | T013 (9)(仮のページの 404。既存の 023 のテストも維持) |
| Edge Cases(入力欄などのフォーカスで矢印キー) | 既存の `notebook-input.test.ts` を維持、T022 (4) |
| Edge Cases(プロフィール画像・装飾の画像の失敗) | T010 (6)(7) |
| Edge Cases(長い・HTML に見えるニックネーム) | T005、T009 |
| Edge Cases(URL の同時・不正な指定) | T003、T013 (8) |
| FR-001、FR-002 | T005、T006、T010、T019 |
| FR-003、FR-004、FR-005 | T005、T006、T009、T018 |
| FR-006 | T006、T010 (7)、T026 |
| FR-007 | T006(人ごとの切り替えを作らない。部品の引数に色・デザインがない) |
| FR-007a | T005、T010、T025 |
| FR-008、FR-009、FR-010 | T009、T010、T011 |
| FR-011、FR-012 | T012〜T016、T017〜T021 |
| FR-013、FR-014 | T012、T013、T017、T018 |
| FR-015 | T012、T013、T014、T017、T018、T019 |
| FR-016 | T012、T014、T016、T017、T019、T021 |
| FR-017 | T003、T004、T013、T014、T018 |
| FR-018 | T013、T018 |
| FR-019 | T012、T013 (7) |
| FR-020〜FR-023 | T022、T023、T024 |
| FR-024 | T014 (8)、T019 (8)、T023 (7) |
| FR-025、FR-028 | T026 |
| FR-026 | T001、T026 |
| FR-027 | T005、T009 |
| FR-029 | T028 |
| SC-001 | T010 (2) |
| SC-002 | T014、T019 |
| SC-003 | T013、T018、T023、T025 |
| SC-004 | T010、T023、T025 |
| SC-005 | T014 (6)、T019 (6) |
| SC-006 | T028(quickstart.md の手での確認、PR に記録) |
| SC-007 | T001、T026 |
