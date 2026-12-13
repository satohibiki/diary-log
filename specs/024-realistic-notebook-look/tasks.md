---

description: "Task list for 024-realistic-notebook-look"
---

# Tasks: 日記のページを、実物の日記帳(ノート)に近い見た目にする

**Input**: Design documents from `/specs/024-realistic-notebook-look/`

**Prerequisites**: plan.md、spec.md、research.md、data-model.md、contracts/ui.md、quickstart.md

**Tests**: 憲章 V(TDD)に従い、テストのタスクを対応する実装のタスクより前に置く。各テストのタスクでは、テストを書いて**失敗することを確認してから**コミットする(失敗の理由をコミットメッセージの本文に1行で書く)。

**Organization**: ユーザーストーリーごとにまとめる。1つのタスクは1回のコミットで終わる大きさにする。コミットメッセージは英語の Conventional Commits で、末尾に `(024)` を付ける。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1、US2、US3)

## 共通の注意

- React の部品(`apps/web/src/components/DiaryPage.tsx`)と DOM は変えない(research.md §1)。変えたくなったら作業を止め、Solution Architect に差し戻す。
- 既存のテスト(特に `e2e/diary-page.spec.ts` の (l)・(o)・(p)、`e2e/accessibility.spec.ts`、`e2e/notebook.spec.ts`)は変えない。変える必要が出た場合は、理由を本ファイルの「既存テストの変更の記録」に書き、期待値を緩めない(憲章 V)。
- 値(間隔・色・余白)は data-model.md の表のとおり。見た目の微調整で値を変える場合も、`paper-look.test.ts` と contracts/ui.md の C1〜C17 を満たす範囲に限る。
- E2E で疑似要素の矩形を求めるときは、`getComputedStyle(page, '::before')` の `left`・`width`・`top`・`bottom` と、ページの `getBoundingClientRect()` から計算する。

---

## Phase 1: Setup

**Purpose**: 文章欄の幅の基準値(research.md §6、contracts/ui.md C13)を、見た目を変える前に記録する

- [x] T001 今のスタイル(CSS の変更前)で、記入画面の `.ruled-text` の `clientWidth` を幅 360px と幅 1280px で測り、`e2e/notebook-look.spec.ts`(新規)の先頭に定数 `BASELINE_BODY_WIDTH = { 360: <値>, 1280: <値> }` と測った日付・方法のコメントとして記録する。同じファイルに、疑似要素 `::before` の矩形・ページの矩形・欄の矩形を返すヘルパー関数と、既存の `overflowingElements` と同じ方法のはみ出し検出のヘルパーを置く(このタスクではテストはまだ書かない)。research.md §6 の「約270px の見込み」を実測値に書き換える。`test: record baseline body width before the notebook look (024)`

---

## Phase 2: Foundational(すべてのストーリーの前提)

**Purpose**: リングの SVG と、本番用ビルドでそれが `data:` URL にならない設定。テストを先に書く

- [x] T002 [P] `apps/web/tests/paper-look.test.ts`(新規)を書く。(a) `apps/web/src/assets/notebook-ring.svg` が存在し、`<script`・`on…=` の属性・`href`/`xlink:href`・`<foreignObject`・`@import`・`http:`/`https:`/`//` の URL を含まない(plan.md T2)。(b) SVG の針金の外側の線の色と綴じ穴の色を、data-model.md の値として読み取り、WCAG 2.1 の相対輝度の式(テストの中の小さな関数)で、針金と紙 `#e6e6e6`・背景ライト `--bg`・背景ダーク `--bg` のコントラスト比が 3:1 以上、綴じ穴と紙が 3:1 以上であることを確かめる(背景の値は `apps/web/src/styles.css` の `:root` と `prefers-color-scheme: dark` の `--bg` から読む)。(c) `styles.css` の `.diary-page` の `--page-edge` と、紙・背景ライト・背景ダークのコントラスト比が 3:1 以上。(d) `apps/web/vite.config.ts` を `{ command: 'build', mode: 'production' }` で評価した設定の `build.assetsInlineLimit` が `0`。この時点で (a)〜(d) が失敗することを確認する。`test: add contrast and safety checks for the ring decoration (024)`
- [x] T003 `apps/web/vite.config.ts` のビルドの設定に `assetsInlineLimit: 0` を加え、理由(CSP の `img-src` が `data:` を拒否するため。ADR-0023)をコメントで書く。T002 の (d) が通る。`build: stop inlining assets as data URLs for the CSP (024)`
- [x] T004 `apps/web/src/assets/notebook-ring.svg`(新規)を data-model.md の「リングのタイル」のとおり手で書く(viewBox `0 0 56 40`、紙の左端 x = 20、綴じ穴 (34, 20) 半径 5.5 `#3a3a3a`、針金は外側 `#7a7a7a` 太さ 3・内側 `#d4d4d4` 太さ 1 で、綴じ穴から紙の左の外 x ≈ 4 へ回り込む曲線)。参考画像 `specs/024-realistic-notebook-look/reference/rdesign_3166.png` を見ながら形を合わせるが、画素や線をなぞって取り込まない(FR-012)。T002 の (a)・(b) が通る。`feat: add the ring and hole tile for the notebook page (024)`

**Checkpoint**: `npm run test -- --project web` で `paper-look.test.ts` の (a)(b)(d) が通る。(c) は T006 で通る

---

## Phase 3: User Story 1 - 紙のノートに書いているような見た目で日記を書く (Priority: P1) 🎯 MVP

**Goal**: 記入画面のページが、左端のリング綴じ・小さく丸い四隅・右下に重なった紙と影のあるリングノートの1ページに見える。入力・保存・キーボードの操作は変わらない

**Independent Test**: `/diaries/new` で contracts/ui.md の C2〜C7・C9〜C11 が成り立ち、既存の記入と保存のテストが通る

- [x] T005 [US1] `e2e/notebook-look.spec.ts` に US1 のテストを書く(幅 1280px、ライト)。記入画面で: C2(角の丸み 8px、縁 1px)、C3(`::before` の背景画像が同じ配信元の `.svg` で `data:` でない)、C4(`no-repeat space`)、C5(`::before` の高さ = ページの高さ。空の文章と 400 文字の文章の両方。US1-3)、C6(`background-size` が短いページと長いページで同じ)、C7(リングの領域の右端 ≤ 見出しと `.diary-page__sheet` の左端)、C8(リングの左端 ≥ 親の内容の左端、ページの右端 + `--stack-depth` ≤ 親の内容の右端)、C9(`box-shadow` に正のずれの影が3つ以上)、C10(`pointer-events: none`)、C11(`content` が `""`)、C13 の 1280px(文章欄の幅が `BASELINE_BODY_WIDTH[1280]` と差 1px 以内)。さらに、画像・日付・天気・文章を入力して保存できること(US1-2)と、Tab の順序が「絵 → 日付 → 天気 → 文章 → …」の今の順で、装飾にフォーカスが移らないこと(US1-4。既存 `e2e/helpers/keyboard.ts` を使う)。C2〜C11 が失敗することを確認する。`test: add notebook look checks for the editor (024)`
- [x] T006 [US1] `apps/web/src/styles.css` の `.diary-page` の節を contracts/ui.md の「CSS の構成」のとおりに変える: data-model.md のトークン(`--ring-pitch` など)を追加、`position: relative`、外側の余白(`margin-left`/`margin-right` の `max()`、`max-width` を外す)、左の内側の余白 `calc(var(--ring-inset) + 0.5rem)`、`border: 1px solid var(--page-edge)`、`border-radius: 0.5rem`、research.md §5 の `box-shadow`、`.diary-page::before`(背景 `url('./assets/notebook-ring.svg')`、`no-repeat space`、`pointer-events: none`)。002 の節の先頭のコメントに「024 で外側の見た目(リング・縁・重なり)を加えた。FR-013 の置き換え」と書く。紙の色・文字の色・`.diary-page__sheet` から内側は変えない。T005 と T002 の (c)、既存の `e2e/diary-page.spec.ts`(特に (l) 罫線と文字の位置・(p) 紙の色)、`e2e/accessibility.spec.ts`(キーボードだけでの記入、axe)が通る。`feat: draw the ring binding, paper edge and stacked sheets on diary pages (024)`

**Checkpoint**: 記入画面がリングノートの見た目になり、US1 の受け入れ条件がすべて自動テストで通る(MVP)

---

## Phase 4: User Story 2 - 書いた日記を同じ紙のノートの見た目で読む (Priority: P1)

**Goal**: 閲覧画面・ノート(023)の各ページ・日付の画面の欄・お気に入り・検索の結果が、3つのスタイルすべてで同じ見た目になり、023 の表紙とめくる操作は変わらない

**Independent Test**: 各画面で C3〜C5・C7 が成り立ち、`.notebook-cover` に装飾がなく(C12)、既存の `e2e/notebook.spec.ts` が通る

> T006 は `.diary-page` に付くため、US2 はほぼ自動的に満たされる見込み。T007 はその退行を防ぐテストで、書いた時点で通る場合もある。失敗した場合は、原因を直す CSS の変更を **別のコミット(T008)** にし、T007 のコミットでは失敗を確認したことを本文に書く。通った場合は T008 を「不要(T007 で確認済み)」として完了にする。

- [x] T007 [US2] `e2e/notebook-look.spec.ts` に US2 のテストを書く。(1) 本人の閲覧画面で C3〜C5・C7(US2-1)。(2) フォロワーとして相手のノート(`/users/:handle`)を開き、「次のページ」「前のページ」・矢印キーでめくった後の各ページで C3・C5・C7・C8、めくる操作が今までどおり働く(US2-2)。(3) 絵日記・テキスト日記・1行日記をそれぞれ seed して閲覧し、3つとも C3・C5・C7、1行日記の短いページでも `::before` がページからはみ出さない(US2-3、US2-4、Edge Cases)。(4) 日付の画面の「みんなの日記」の欄、お気に入り(`/favorites`)、検索の結果で、`article.diary-page` に C3 が成り立つ(FR-009)。(5) 表紙の一覧(`/feed`)の `.notebook-cover` の `::before` の背景画像が `none` で、角の丸みが今のまま(C12)。(6) この変更の前の形式で保存した日記(既存の seed の方法、`diary-page.spec.ts` の (j) と同じ)も同じ見た目で開ける(US2-3)。`test: check the notebook look on the view, notebook and list screens (024)`
- [x] T008 [US2] T007 で失敗した項目があれば、`apps/web/src/styles.css` を直して通す(例: 一覧の中のページの上下の余白が紙の重なりより小さい、ノートの `.notebook__stage` で切れる)。023 の `.notebook__stage`・`.notebook__leaf`・`.notebook-cover` のスタイルは変えない(plan.md「既存仕様との関係」)。T007 がすべて通っていれば、変更せずに完了にする。`fix: keep the notebook look on list and notebook pages (024)`
  - 完了: T007 がすべて通ったため、変更なし(T007 で確認済み)。

**Checkpoint**: 記入と閲覧の両方で同じ見た目。023 の表紙とめくる操作は変わらない

---

## Phase 5: User Story 3 - どの端末でも読みやすさを保ったまま紙の見た目で読み書きする (Priority: P2)

**Goal**: 幅 360px・拡大200%相当・ダークモード・強制カラー・SVG の読み込み失敗でも、横スクロールなしで読み書きでき、装飾が文字に重ならない

**Independent Test**: contracts/ui.md の C8・C13〜C15・C17 が幅 360px と 640px で成り立つ

- [x] T009 [US3] `e2e/notebook-look.spec.ts` に US3 のテストを書く。(1) 幅 360px(`mobile-360` のプロジェクトでも動くように `setViewportSize`)で、記入画面(400 文字)・閲覧画面・ノートのページに横スクロールがなく(C14、US3-1)、`::before` の `backgroundSize` が `33.6px 24px`(間隔 1.5rem、幅 = 間隔 × 1.4。`--ring-pitch` は `@property` で登録していないため、`getComputedStyle` は書いた値のまま返し、`24px` とは比べられない。Auditor M3)で、リングの領域が表示され(C8)、文章欄の幅が `BASELINE_BODY_WIDTH[360]` の 85% 以上(C13)。(2) 幅 640px(1280px の拡大200%相当)で、記入画面と閲覧画面に横スクロールがなく、C7 が成り立ち、日付・天気・文章が欠けない(US3-3)。(3) ダークモードで C3・C7 が成り立ち、紙の色と文字の色が変わらない(US3-2。コントラスト比は T002 と既存の axe で確かめる)。(4) `page.route('**/*.svg', (r) => r.abort())` の下で記入画面を開き、文章・日付・天気・絵が表示され、入力して保存できる(C15、US3-4、FR-011a)。(5) `emulateMedia({ forcedColors: 'active' })` で、文章・日付・天気・入力欄が表示され、文字を入力できる(C17)。(1) のリングの間隔が失敗することを確認する。`test: check the notebook look on narrow, zoomed and dark screens (024)`
- [x] T010 [US3] `apps/web/src/styles.css` に `@media (max-width: 30rem) { .diary-page { --ring-pitch: 1.5rem; } }` を加え、狭い画面でリングを小さくする(research.md §3、§6)。T009 と、既存の `e2e/diary-page.spec.ts` (o)、`e2e/accessibility.spec.ts` の 360px の各テスト、`e2e/notebook.spec.ts` の 360px のテストが通る。`feat: shrink the rings on narrow screens (024)`

**Checkpoint**: すべてのストーリーが独立に確かめられる

---

## Phase 6: Polish & Cross-Cutting(セキュリティ・プライバシー・性能・記録)

- [x] T011 `e2e/notebook-look.spec.ts` に配信と通信のテストを書く。(1) 記入・保存・閲覧・ノートでめくるまでの間、`page.on('request')` で集めた要求の配信元が `baseURL` の配信元だけ(C16、SC-005、FR-013)。(2) 本番用ビルド(`https://localhost:4173`、`e2e/performance.spec.ts` と同じ)で記入画面を開き、`.diary-page::before` の背景画像が `https://localhost:4173/assets/` の `.svg` で `data:` でなく、その要求が 200・`image/svg+xml` で返る(C3、ADR-0023)。T003・T004・T006 の後なので通る見込み。通らない場合は作業を止めて原因を報告する。`test: check the ring decoration is served from this origin only (024)`
- [ ] T012 `npm run verify`(型検査・lint・全テスト・audit・secrets)と `npm run test:e2e`(全プロジェクト。`e2e/performance.spec.ts` の SC-006 を含む)を実行し、すべて通ることを確かめる。quickstart.md の §2〜§6 の手動確認(拡大200%・幅 1920px での線のぼやけ、VoiceOver、ハイコントラスト、ビルドに PNG がないこと)を行い、結果を PR の説明に書く。手順と実際が違えば quickstart.md を直す(直すものがなければコミットしない)。`docs: align the quickstart with the notebook look checks (024)`
- [ ] T013 PR の説明に、参考画像 `reference/rdesign_3166.png` と、新しいページ(記入画面・閲覧画面・ノート、幅 1280px と 360px、ライトとダーク)のスクリーンショットを並べて添付し、人間に見た目の確認を依頼する(SC-001 の評価の材料。試用者の評価そのものはリリース後に人間が行う)。コードの変更はない。

---

## Dependencies & Execution Order

- **Phase 1(T001)**: CSS を変える前に必ず行う(基準値が変わってしまうため)。
- **Phase 2(T002〜T004)**: T002 → T003・T004(T003 と T004 は互いに独立)。US1 の前提。
- **Phase 3(US1)**: T005 → T006。T001・T004 の後。
- **Phase 4(US2)**: T007 → T008。T006 の後。
- **Phase 5(US3)**: T009 → T010。T006 の後(US2 とは独立)。
- **Phase 6**: T011 は T006 の後。T012・T013 は最後。

```text
T001 ─┐
T002 ─┼─ T003
      └─ T004 ─┬─ T005 ─ T006 ─┬─ T007 ─ T008 ─┐
               │               ├─ T009 ─ T010 ─┼─ T012 ─ T013
               │               └─ T011 ────────┘
```

### Parallel Opportunities

- T001 と T002 は別のファイルで並行できる([P] は T002)。
- T006 の後、US2(T007・T008)・US3(T009・T010)・T011 は並行できる。ただしすべて `e2e/notebook-look.spec.ts` に書くため、同じブランチで並行する場合は `test.describe` の節を分けて衝突を避ける。

## Implementation Strategy

- **MVP**: Phase 1〜3(T001〜T006)。記入画面がリングノートの見た目になり、`.diary-page` を使う他の画面にも同時に付く。
- **次**: Phase 4 で他の画面の見た目を退行テストで固定し、Phase 5 で狭い画面と拡大に対応する。
- **最後**: Phase 6 で配信・通信・性能・全テストを確かめ、PR で人間に見た目を確認してもらう。

## 受け入れ条件とタスクの対応

| spec の項目 | タスク |
|---|---|
| US1-1(リング・縁・重なり、めくれた角などがない) | T005、T006(FR-005 の「加えない」は、T004 の SVG と T006 の CSS に該当の要素がないことで満たし、T013 で人間が確認) |
| US1-2(入力・保存が変わらない) | T005、既存 `e2e/diary.spec.ts`・`diary-page.spec.ts`(T012) |
| US1-3(縦に伸びてもリングが同じ間隔で下端まで) | T005(C5・C6)、T006 |
| US1-4(キーボードのフォーカスが装飾に移らない) | T005、既存 `accessibility.spec.ts` |
| US1-5(装飾が読み上げられない) | T005(C11)、quickstart §4-7(T012) |
| US2-1(閲覧画面が同じ見た目) | T007 |
| US2-2(ノートでめくっても同じ見た目、操作は今まで通り) | T007、既存 `notebook.spec.ts` |
| US2-3(変更前に保存した日記) | T007 |
| US2-4(テキスト日記・1行日記) | T007 |
| US3-1(360px、横スクロールなし、文章欄の幅の基準) | T001、T009、T010 |
| US3-2(ダークモードの見分け、文字 4.5:1) | T002、T009、既存 `accessibility.spec.ts` の axe |
| US3-3(拡大200%・1920px、重ならない、ぼやけない) | T009、T004(ベクター)、quickstart §4-2・§4-3(T012) |
| US3-4(装飾の画像を読み込めない) | T009 |
| Edge Cases(400文字・1行日記・画像の形・めくる途中・動きを減らす設定・遅い読み込み・強制カラー・XSS・印刷) | T005、T007、T009、既存 `diary-page.spec.ts` (f)・`notebook.spec.ts`(動きを減らす設定)。XSS は表示の方法を変えないため既存のテスト。めくる途中・印刷は quickstart の手動確認(T012) |
| FR-001〜FR-004 | T004、T005、T006 |
| FR-005 | T004、T006、T013 |
| FR-006 | T002、T009、既存 `diary-page.spec.ts` (p) |
| FR-007 | T005(C7・C10)、T007、T009 |
| FR-008 | 既存 `diary-page.spec.ts`・`diary-styles.spec.ts`(T012)、T005(C13) |
| FR-009 | T007 |
| FR-010 | T005(C10・C11) |
| FR-011 | T009、T010 |
| FR-011a | T009 |
| FR-012 | `reference/README.md`(計画で作成)、T004、quickstart §6(T012) |
| FR-013 | T003、T011 |
| FR-014 | DOM・API・保存を変えない(plan.md)。T012 の全テスト |
| FR-015 | 表示の方法を変えない。既存のテスト(T012) |
| SC-001 | T013(人間による確認の材料。評価はリリース後) |
| SC-002 | 既存 `diary-page.spec.ts` (l)(T006、T012) |
| SC-003 | T005、T007、T009 |
| SC-004 | 既存 `accessibility.spec.ts` の axe(ライト・ダーク)(T012) |
| SC-005 | T011 |
| SC-006 | 既存 `performance.spec.ts`(T012) |
| SC-007 | T005(C11)、既存 `accessibility.spec.ts` |

## 既存テストの変更の記録

(変更が必要になった場合に、テストの名前・変更の内容・理由をここに書く。現時点ではなし)
