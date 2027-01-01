---

description: "「下書き」ラベルを日付欄から出し、ページの上の年の行の右端に置く(058)の実装タスク"
---

# Tasks: 「下書き」ラベルを日付欄から出し、ページの上の年の行の右端に置く

**Input**: Design documents from `/specs/058-fix-draft-label-position/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。不具合の修正のため、**崩れを再現して失敗するテストを先に書く**。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**(テストと実装のコミットをまとめて push する)。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。

**計画で済んでいること**: 依存関係の追加・保存形式・API・DDL の変更はない。ADR は不要(plan.md Constitution Check)。

**既存のテストの変更(憲章 V の記録)**: 仕様の変更(PALH-56 / 058 FR-001: ラベルの場所を「日付欄の中の日付の直後」から「ページの上の行の右端」に改める)により、ラベルの場所を前提にした次の既存テストの期待値を改める。期待値は緩めず、新しい場所を厳密に確かめる。理由はコミットメッセージにも書く。
- `apps/web/tests/diary-editor.test.tsx` の `shows the 下書き label next to the date of a draft, and not for a published diary (US3-2)`: `.diary-page__day .draft-label` を、年の行(`.diary-page__year-row`)の最後の子であることに改める(T001)。
- `apps/web/tests/draft-label.test.tsx` の `shows 下書き right after the date for a draft, …`: 日付欄の中・日付の直後を、見出しの行(`header.diary-page__heading`)の最後の子であることに改め、日付欄の文字が日付だけであることを加える(T004)。

**変えない既存のテスト**: `e2e/diary-drafts.spec.ts` の `.draft-label` の確認(131 行目の US3、161 行目の US4)と 71 行目の `getByText('下書き')` は、ラベルが見えること・枠線があることだけを確かめ、場所を前提にしないため変えない。`diary-page.test.tsx`・`diary-view.test.tsx`・`notebook-today.test.tsx`・`e2e/diary.spec.ts` などの `.diary-page__day` の文字の確認は公開済み・新規の画面で、ラベルがないため影響しない。T009 で成功を確かめる。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

---

## Phase 1: Setup

なし(既存の構成・依存のまま)。

## Phase 2: Foundational

なし(US1 と US2 は別の部品で、互いに依存しない。共通の CSS `.draft-label` は US1 の T003 で改め、US2 はそれを使う)。

---

## Phase 3: User Story 1 - 下書きの続きを書くとき、天気欄が崩れない (Priority: P1) 🎯 MVP

**Goal**: 記入画面・編集画面・今日のページで、ラベルが年の行の右端にあり、日付欄・天気欄の幅がラベルの有無で変わらず、天気の見出し・選択肢がほかの欄に重ならない。

**Independent Test**: 絵日記の下書き(絵なし・天気「くもり」)の記入画面を幅 360px で開き、ラベルが年の行の右端にあること、天気の見出し・選択肢が天気欄の中にあること、同じ日付を公開した後の編集画面と日付欄・天気欄の幅と左端が同じことを確かめる。

### Tests for User Story 1 ⚠️(先に書き、失敗を確かめる)

- [x] T001 [P] [US1] `apps/web/tests/diary-editor.test.tsx` の `shows the 下書き label next to the date of a draft, …` を改め、失敗を確かめる(contracts/ui.md §2、FR-001・FR-002・FR-006・FR-008): 下書きの続き(`/diaries/new?date=${DATE}`)で、`.draft-label`(文字「下書き」)が `div.diary-page__year-row` の**最後の子**で、直前の兄弟が `p.diary-page__year`(「2026年」)。`.diary-page__day` の中に `.draft-label` がない。`aria-hidden="true"` の祖先がない。公開済みの編集画面(`/diaries/${DATE}/edit`)と下書きのない新規の記入画面では `.draft-label` がなく、`div.diary-page__year-row` の子は `p.diary-page__year` だけ(FR-010)。テストの名前も場所に合わせて改める(例: `shows the 下書き label at the end of the year row of a draft, …`)。既存テストの変更理由は上の「既存のテストの変更」。
- [x] T002 [P] [US1] 新しいファイル `e2e/draft-label-position.spec.ts` に記入側の E2E を書き、失敗を確かめる(research.md §6、SC-001〜SC-003、US1-1〜US1-6、FR-003〜FR-005・FR-009)。配置の補助の関数(矩形の取得、内側か・交わるかの判定、横スクロールの量)はこのファイルの中に置く。
  - 準備(Issue の再現): 利用者を `seedUser` で作り、`/diaries/new?date=D`(D は過去の固定の日付。例 `2026-03-20`)で絵日記のまま絵を選ばず、天気「くもり」と文章を入れて「下書き保存」。`/diaries/new?date=D` を開き直す(下書きの続き)
  - `for (const width of [360, 768, 1280])` で `page.setViewportSize({ width, height: 900 })` し、次を確かめる:
    - ラベルが `.diary-page__year-row` の中にあり、`.diary-page__day` の中にない。ラベルの右端と行の右端の差が 1px 以内、ラベルの上端がラベルのある行の上端(行の要素の上端、または折り返した行の上端)にそろう。ラベルの矩形と年の `p` の矩形が交わらない
    - `.diary-page__weather legend` と各 `.diary-page__weather label`(なし・晴れ・くもり・雨・雪)の矩形が `.diary-page__weather` の矩形の中にあり、`.diary-page__picture`(`.diary-page__picture-input` を含む)・`.diary-page__body` の矩形と交わらない
    - ラベルの矩形が `.diary-page__weather`(見出し・選択肢)の矩形と交わらない(US1-2)
    - 各天気の選択肢を順に `click()` し(Playwright の当たり判定で、ほかの要素に隠れていればクリックが失敗する)、選んだものが `checked` になる(US1-3)
    - `document.documentElement.scrollWidth - clientWidth <= 0`
    - `.diary-page__day`・`.diary-page__weather` の `width` と `left` を記録する
  - 絵(`e2e/fixtures/photo-with-gps.jpg`)を選んで「保存する」で公開し、`/diaries/D/edit` を各幅で開き、`.diary-page__day`・`.diary-page__weather` の `width`・`left` が下書きのときと 1px 以内で同じこと、`.draft-label` がないことを確かめる(SC-003・US1-4)
  - テキスト日記・1行日記の下書き(`seedDraft` はテキスト日記。1行日記は画面の「1行日記」のタブで下書き保存)で、360px のときラベルが年の行の右端にあり、天気欄が崩れないこと(US1-5)
  - 今日の日付の下書き(`seedDraft(a, today(), …)`)で自分のノートを開き、`.notebook__today` の年の行の右端にラベルがあり、天気欄が崩れないこと(US1-6)
  - 失敗の確認: 今のコードでは、少なくともラベルの場所(年の行にない)と SC-003 の幅の比較(日付欄がラベルの分だけ広い)が失敗すること。360px の重なりの確認が今のコードで失敗するかどうかも記録する(Chromium・WebKit)

### Implementation for User Story 1

- [x] T003 [US1] 記入側のラベルを年の行に移し、T001・T002(記入側)を通す(contracts/ui.md §2・§3、research.md §3・§4):
  - `apps/web/src/features/diary/DiaryForm.tsx`: `heading` を `<div className="diary-page__year-row"><p className="diary-page__year">{date.slice(0, 4)}年</p>{serverDraft && <DraftLabel />}</div>` にし、`day` から `DraftLabel` とそのコメントを取り除く。コメントは「058: 下書きの続き・下書きの編集のときだけ、年の行の右端に示す(058 FR-001・FR-002)」
  - `apps/web/src/styles.css`: `.draft-label` の `margin-left: 0.5rem` を `margin-left: auto` にし、`align-self: flex-start` を加える。`.diary-page__year-row`(`display: flex; flex-wrap: wrap; align-items: flex-start; gap: 0 1rem; margin: 0 0 0.5rem`)と `.diary-page__year-row .diary-page__year { margin: 0; }` を加える。057 の `.diary-page__day { flex-wrap: wrap; row-gap: 0.125rem; }` とそのコメントを取り除く。`.draft-label` の上のコメントを「058: ページの上の行の右端・上端に置く。幅が足りなければ次の行に折り返し、その右端に寄る」に改める
  - `apps/web/src/features/diary/DraftLabel.tsx`: コメントの「日付の横に置く」を「ページの上の行(年の行・見出しの行)の右端に置く(058)」に改める。部品は変えない
  - 確認: T001 と T002 の記入側が成功する。ラベルのない新規の記入画面で、年の文字の位置とページの枠の上端が変更前と同じ(SC-004。T002 の公開後の編集画面の測定、`e2e/diary-page.spec.ts` の成功)

**Checkpoint**: Issue の不具合(記入画面の天気欄の崩れ)が直り、US1 を単独で確かめられる。

---

## Phase 4: User Story 2 - どの画面でも、下書きかどうかをページの上の同じ場所で見分けられる (Priority: P2)

**Goal**: 閲覧画面・自分のノート・自分の日記の一覧で、ラベルが見出しの行(日付・星・書いた人)の右端にあり、日付欄にない。

**Independent Test**: 下書き 1 件と公開済み 1 件で閲覧画面・ノート・利用者の画面・検索・お気に入りを開き、下書きにだけ見出しの行の右端にラベルがあり、日付欄にどちらもラベルがないことを確かめる。

### Tests for User Story 2 ⚠️(先に書き、失敗を確かめる)

- [x] T004 [P] [US2] `apps/web/tests/draft-label.test.tsx` の1件目を改め、失敗を確かめる(contracts/ui.md §1、FR-001・FR-002・FR-008): `draft: true` の `DiaryCard` で、`.draft-label`(文字「下書き」)が `header.diary-page__heading` の**最後の子**で、その前の子の並びが `['h2', 'p']`(お気に入りのときは `['h2', 'span', 'p']`)。`.diary-page__day` の中にラベルがなく、`.diary-page__day` の `textContent` が `formatDiaryDay('2026-11-08')` だけ。`aria-hidden="true"` の祖先がない。2件目(公開済みに出ない)に、公開済みの `header.diary-page__heading` の子が `['h2', 'p']` のままであること(FR-010)を加える。ファイル先頭のコメント「日付の直後に文字『下書き』があり」を「見出しの行の最後に文字『下書き』があり(058)」に改める。テストの名前も場所に合わせて改める。既存テストの変更理由は上の「既存のテストの変更」。
- [x] T005 [US2] `e2e/draft-label-position.spec.ts` に閲覧側の E2E を加え、失敗を確かめる(SC-001〜SC-003、US2-1〜US2-4、FR-003〜FR-005・FR-009)。T002 と同じファイルのため T002 の後に行う。
  - 準備: `seedDraft(a, D2, …)`(天気は晴れ。閲覧の天気の値の確認のため、文字の長い天気が必要なら T002 の画面で作った絵日記の下書きを使う)と公開済みの `seedStyledDiary(a, D3, …)`
  - 360・768・1280px のそれぞれで、閲覧画面 `/users/:handle/diaries/D2`: ラベルが `header.diary-page__heading` の中にあり `.diary-page__day` の中にない。右端の差が 1px 以内、上端がラベルのある行の上端にそろう。ラベルの矩形が `h2`・`.favorite-star`・`.diary-page__author` の矩形と交わらない。`.diary-page__weather-text` の矩形が `.diary-page__weather` の中にあり、ほかの欄と交わらない。横スクロールなし
  - 公開の前後で、閲覧画面の `.diary-page__day`・`.diary-page__weather` の `width`・`left` が 1px 以内で同じ(SC-003・US2-4。同じ日付の下書きを測ってから「編集」→「保存する」で公開して測り直す)
  - 自分のノート・利用者の画面 `/users/:handle`・検索の結果・お気に入り(`PUT /api/v1/me/diaries/D2/favorite`)で、D2 のページにだけ見出しの行の右端のラベルがあり、D3 にはどこにも `.draft-label` がない(US2-2)
  - 幅 360px で、ニックネームを長くした(`PATCH /api/v1/me` で `'ながいなまえのひとのえにっきのなまえです'` と `'W'.repeat(20)`。`e2e/diary-author-icon.spec.ts` と同じ方法)下書きの閲覧画面で、ラベルがほかの文字と交わらず、横スクロールがない(US2-3、FR-003)
  - 失敗の確認: 今のコードでは、ラベルの場所(見出しの行にない)と SC-003 の比較が失敗すること

### Implementation for User Story 2

- [x] T006 [US2] `apps/web/src/features/diary/DiaryCard.tsx` で、`day` を `formatDiaryDay(diary.date)` だけにし、`{diary.draft && <DraftLabel />}` を `header.diary-page__heading` の最後の子(`p.diary-page__author` の後)に移す。T004・T005 を通す(contracts/ui.md §1)。CSS は T003 のものを使う(追加しない)

**Checkpoint**: US1 と US2 がどちらも成功し、すべての画面でラベルの場所がそろう。

---

## Phase 5: User Story 3 - 支援技術・強制カラーモードでも、今と同じくラベルが分かる (Priority: P3)

**Goal**: 場所を移しても、読み上げの順と強制カラーモードの枠線が 057 と同じく保たれる。

**Independent Test**: 下書きの記入画面・閲覧画面で、読み上げの順と強制カラーモードの枠線、axe の結果を確かめる。

- [x] T007 [US3] `e2e/draft-label-position.spec.ts` に US3 の E2E を加える(US3-1〜US3-3、FR-007・FR-008): 下書きの記入画面と閲覧画面で、(1) `page.locator('.diary-page__year-row').ariaSnapshot()`(閲覧は `header.diary-page__heading`)で、年(または日付・書いた人)の後に「下書き」が来る、(2) `emulateMedia({ forcedColors: 'active' })` で `.draft-label` の `borderTopWidth` が `0px` でない、(3) 360px で axe(`wcag2a`・`wcag2aa`・`wcag21a`・`wcag21aa`)の serious・critical が 0 件。T003・T006 の後では成功する想定のテスト(場所を移しても性質が保たれることの回帰の確認)。T003・T006 の前に書いた場合は (1) が失敗することを確かめる

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T008 [P] 057 の文書に、058 で場所を改めた注記を加える(research.md §5)。本文は書き換えず、該当箇所の直後に「(058 で場所をページの上の行の右端に改めた。場所は `specs/058-fix-draft-label-position/contracts/ui.md` による)」の形で加える: `specs/057-diary-drafts/spec.md` の概要の「日記の中の日付の横に『下書き』ラベル」・FR-016・SC-003、`specs/057-diary-drafts/contracts/ui.md` の §1「日付の横に『下書き』ラベルを出す」・§2「置く場所」、`specs/057-diary-drafts/research.md` の §9、`specs/057-diary-drafts/quickstart.md` の「日付の横に『下書き』」(2箇所)。コミットは `docs: note draft label position change in 057 docs (058)`
- [ ] T009 回帰と品質ゲート: `npm run verify`(型検査・lint・全テスト・audit・secrets)と `npm run test:e2e`(Chromium・WebKit)がすべて成功することを確かめ、quickstart.md §2 を手で確かめる。特に `e2e/diary-drafts.spec.ts`(変えていない `.draft-label` の確認)、`e2e/diary-page.spec.ts`(日付欄・天気欄の配置)、`e2e/diary-author-icon.spec.ts`(見出しの並び)、`e2e/my-notebook-today.spec.ts`、`e2e/notebook-look.spec.ts`・`e2e/notebook-covers.spec.ts`(見出しの行の矩形)、`e2e/accessibility.spec.ts`。ラベルがないときにも天気欄が崩れる例が見つかった場合は、本件で直さず Issue に報告する(spec の Out of Scope)

---

## Dependencies & Execution Order

- **US1(T001〜T003)**: 依存なし。MVP。
- **US2(T004〜T006)**: T005 は T002 と同じファイルのため T002 の後。T006 は T003 の CSS(`.draft-label` の `margin-left: auto`)を前提に右端の確認(T005)を通す。
- **US3(T007)**: T002・T005 と同じファイル。T003・T006 の後に成功する。
- **Polish(T008・T009)**: T008 はいつでも並行できる。T009 は最後。
- **push の順**: T001・T002 のコミットは T003 のコミットと一緒に、T004・T005 のコミットは T006 のコミットと一緒に push する(失敗するテストだけのコミットを push しない)。

### Parallel Opportunities

- T001(`diary-editor.test.tsx`)・T002(`e2e/draft-label-position.spec.ts`)・T004(`draft-label.test.tsx`)・T008(057 の文書)は別のファイルで、並行して書ける。
- T003 と T006 は別のファイル(`DiaryForm.tsx`・`DiaryCard.tsx`)だが、T006 の確認は T003 の CSS を前提にするため、T003 の後に行う。

## Implementation Strategy

1. **MVP(US1)**: T001 → T002 → T003。Issue の不具合(記入画面の天気欄の崩れ)がここで直る。
2. **US2**: T004 → T005 → T006。閲覧側も同じ場所にそろえる。
3. **US3**: T007 で読み上げ・強制カラー・axe の回帰を確かめる。
4. **Polish**: T008 で 057 の文書に注記、T009 で品質ゲートと手の確認。

## 受け入れ条件の対応表

| spec | タスク |
|---|---|
| US1-1〜US1-3 | T001、T002(US1-2 はラベルと天気欄の非交差を含む。US1-3 は選択肢を順に押す)、T003 |
| US1-4 | T002(公開後の編集画面との幅の比較) |
| US1-5 | T002(テキスト日記・1行日記) |
| US1-6 | T002(ノートの今日のページ) |
| US2-1 | T004、T005、T006 |
| US2-2 | T005(ノート・利用者の画面・検索・お気に入り)、T004(公開済みに出ない) |
| US2-3 | T005(長いニックネーム・360px) |
| US2-4 | T005(公開の前後の幅の比較) |
| US3-1・US3-2 | T001・T004(最後の子・`aria-hidden` なし)、T007(読み上げの順) |
| US3-3 | T007(強制カラー) |
| Edge: 公開済み・新規 | T001・T004(ラベルなし・行の子が今と同じ)、T009 |
| Edge: 公開した直後 | T002・T005(公開後にラベルがない) |
| Edge: 案内のリンクで下書きへ | 057 の既存テスト(`diary-drafts.spec.ts`)、場所は T001 と同じ `serverDraft` の経路 |
| Edge: 年をまたぐ日付 | T001(年の行の文字は `date.slice(0, 4)` のまま。2026 年の日付で「2026年」の行に出る) |
| Edge: 文字の拡大・行の高さ | T005(長いニックネームで折り返し)、T002(重なりの確認) |
| FR-001〜FR-003 | T001〜T006 |
| FR-004・FR-005 | T002、T005 |
| FR-006・FR-010 | T001、T004 |
| FR-007・FR-008 | T007、T001、T004 |
| FR-009 | T002、T005、T007 |
| SC-001 | T002、T005 |
| SC-002 | T002、T005(360・768・1280px) |
| SC-003 | T002、T005 |
| SC-004 | T001、T004、T009 |
