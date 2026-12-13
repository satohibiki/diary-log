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
- [x] T012 `npm run verify`(型検査・lint・全テスト・audit・secrets)と `npm run test:e2e`(全プロジェクト。`e2e/performance.spec.ts` の SC-006 を含む)を実行し、すべて通ることを確かめる。quickstart.md の §2〜§6 の手動確認(拡大200%・幅 1920px での線のぼやけ、VoiceOver、ハイコントラスト、ビルドに PNG がないこと)を行い、結果を PR の説明に書く。手順と実際が違えば quickstart.md を直す(直すものがなければコミットしない)。`docs: align the quickstart with the notebook look checks (024)`
- [x] T013 PR の説明に、参考画像 `reference/rdesign_3166.png` と、新しいページ(記入画面・閲覧画面・ノート、幅 1280px と 360px、ライトとダーク)のスクリーンショットを並べて添付し、人間に見た目の確認を依頼する(SC-001 の評価の材料。試用者の評価そのものはリリース後に人間が行う)。コードの変更はない。

---

## Phase 7: User Story 4 - リングノートの紙をめくるようにページをめくる (Priority: P2)

**Goal**: ノート(023)でめくるとき、日記の紙1枚だけが左のリング(綴じ穴の中心)を軸に返る。リング・紙の束・いいね・コメントの行は動かない。「前のページ」は入ってくる紙が上に重なる(FR-016〜FR-022、人間の回答 B で追加)

**Independent Test**: 日記が3件ある人のノートで「次のページ」「前のページ」を押し、アニメーションを 100・200・300ms で止めて、contracts/ui.md の C20〜C25 が成り立つ(SC-008)。C18・C19・C26〜C30 も成り立つ

> 設計: research.md §12〜§18、data-model.md「めくる紙」、contracts/ui.md「ページめくりの契約」。023 の research §8 の動き(ページ全体を、左右の端を軸に回す)を置き換える。023 の `Turn` の型・`flip()`・`turnEnded()`・操作・読み込み・URL・読み上げは変えない。
>
> **「前のページ」の振る舞いの変更**: 023 では、出ていく紙(今の日記)が右端を軸に右へ回って消えた。024 では、出ていく紙は下に敷いたまま動かさず(`.notebook__under`)、**入ってくる紙(前の日記)が** `-90deg` → `0` で左から返ってきて上に重なる(`.notebook__leaf--prev`)。めくる紙の中身が「出ていく日記」から「入ってくる日記」に替わるため、023 の単体テスト・E2E のうち、それを前提にしたものを T018 で変更する(下の「既存テストの変更の記録」に書く)。

- [x] T014 [P] [US4] `apps/web/tests/paper-look.test.ts` に、SVG の綴じ穴の中心(`#hole` の `cx`)と紙の左端(x = 20)とタイルの高さ(viewBox の 40)から求めた比 (34 − 20) / 40 = 0.35 が、`styles.css` の `.diary-page` の `--ring-axis` の係数(`calc(var(--ring-pitch) * <係数>)`)と一致するテストを加える。`--ring-axis` がないため失敗することを確認する。`test: check the flip axis matches the ring hole (024)`
- [x] T015 [US4] `apps/web/src/styles.css` の `.diary-page` のトークンに `--ring-axis: calc(var(--ring-pitch) * 0.35);` を加え、コメントに意味(紙の外枠の左端から綴じ穴の中心まで。ページめくりの軸。FR-017)を書く。T014 が通る。`feat: add the ring axis token for page turns (024)`
- [x] T016 [P] [US4] `apps/web/tests/notebook-state.test.ts` に `turnLayers()` のテストを加える(data-model.md「めくる紙」): `turn` が null → null、「次」→ `{ under: null, leaf: from }`、「前」→ `{ under: from, leaf: 今のページ }`、「前」で今のページが仮のページ(index が範囲の外)→ `leaf: 'blank'`、動きの途中でもう1回めくった後は新しい `turn` の値になる。`turnLayers` がないため失敗することを確認する。`test: add turn layer selection for ring-axis page turns (024)`
- [x] T017 [US4] `apps/web/src/features/notebook/notebook-state.ts` に `turnLayers(state)` を加える(純粋な関数。`Turn`・`flip()`・`turnEnded()` は変えない)。T016 が通る。`feat: choose the sheets to draw during a page turn (024)`
- [x] T018 [US4] `apps/web/tests/notebook.test.tsx` に、めくりの枠のテストを加え、023 のテストのうち振る舞いが変わるものを変更する(理由は「既存テストの変更の記録」に書く)。加えるテスト: (a) 「次」で `.notebook__turn` が1つ、`aria-hidden="true"`・`inert`、中に `article.diary-page` が1枚(出ていく日記)で `.notebook__leaf--next` の中にあり、`CardReactions`(いいね・コメントの行)とフォーカスできる要素がない(C18、C19)。(b) 「前」で枠の中に `.notebook__under`(出ていく日記)と `.notebook__leaf--prev`(入ってくる日記)の2枚(C19)。(c) めくる紙の `animationend` で枠ごと取り除く。(d) 動きの途中でもう1回めくると、枠は1つで、中身は新しい `turn` の値(C26)。(e) 動きを減らす設定で枠を描かない(C27)。(f) 隣が仮のページのとき「前」で `.notebook__leaf--blank`(C29)。(g) 枠に `top`・`left`・`width`・`height` のスタイルがある(jsdom では値は 0)。変更するテスト: 「shows one aria-hidden inert leaf …」「flips one more page when pressed during a turn …」「shows no leaf and switches at once …」。さらに `e2e/notebook.spec.ts` の「shows a turning leaf by default and none when motion is reduced」の `aria-hidden` の確かめ先を `.notebook__turn` に替える。(a)〜(g) と変更したテストが失敗することを確認する。`test: describe the single-sheet page turn structure (024)`
- [x] T019 [US4] `apps/web/src/features/notebook/Notebook.tsx` を contracts/ui.md「ページめくりの契約」の構成に変える: `.notebook__stage` に ref を付け、`state.turn` があるとき `turnLayers(state)` で中身を決めて `.notebook__turn`(`key` = `turn.seq`、`aria-hidden`、`inert`)を描き、中に `.notebook__under`(「前」だけ)と `.notebook__leaf`(`DiaryCard` の写し、または白紙)を置く。めくり始めの `useLayoutEffect`(依存は `turn.seq`)で、`.notebook__page .diary-page`(なければ `.notebook__placeholder`)の矩形を `.notebook__stage` からの相対値として測り、枠のスタイルに入れる。`onAnimationEnd` はめくる紙の要素で受け、`LEAF_TIMEOUT_MS` の片付けは今のまま。写しに `DiaryListItem`・`CardReactions` を使わない。めくる操作・読み込み・URL・読み上げの処理は変えない。T018 と、既存の `notebook.test.tsx` の残りのテストが通る。`feat: turn a single diary sheet in a clipped frame over the page (024)`
- [x] T020 [US4] `e2e/notebook-look.spec.ts` に US4 の E2E を書く(research.md §16)。日記が3件ある人のノートを開き、「次のページ」「前のページ」それぞれで、押した直後に `.notebook__leaf .diary-page` の CSS アニメーションを `document.getAnimations()` で取り出して `pause()` し、`currentTime` を 100・200・300ms にして、C20(枠と紙の大きさ)、C21(軸)、C22(角度の向き。行列から求めた `rotateY` の角度が「次」で 0 → -90 に単調に進み、「前」で -90 → 0 に戻る)、C23(リングが動かない・写しにリングがない・重なり順)、C24(見出し・めくるボタン・いいね・コメントの行・共通のメニュー・ツールバーと交わらない、紙の左端より左に出ない)、C25(横スクロールなし)を確かめる。幅 360px と 1280px で行う(プロジェクトは chromium・firefox・webkit・mobile-360)。最後に `play()` して枠が取り除かれる。さらに: C26(動きの途中の「次」でさらに進み、枠は1つ。US4-7)、C27(動きを減らす設定で枠が出ない。US4-8)、C28(右へのスワイプ・左矢印キーで `.notebook__leaf--prev`、左へのスワイプ・右矢印キーで `.notebook__leaf--next`。US4-9)、C30(アニメーションの `duration` が 400ms で 600ms 以下。FR-021)、1行日記と 400 文字の絵日記の間でめくっても C20・C24 が成り立つ(Edge Cases)。C20〜C24・C30 が失敗することを確認する。`test: measure the ring-axis page turn mid-animation (024)`
- [x] T021 [US4] `apps/web/src/styles.css` のノートの節を contracts/ui.md「CSS(実装の目安)」のとおりに変える: 023 の `.notebook__leaf`(`inset: 0`・`transform-origin: left/right center`・`rotateY(±100deg)`)と `.notebook__stage` の `perspective` を取り除き、`.notebook__stage` に `isolation: isolate`、`.notebook__stage .diary-page::before { z-index: 2 }`、`.notebook__turn`(`position: absolute`、`z-index: 1`、`overflow: clip`、`pointer-events: none`)、写しの `.diary-page`(`margin: 0`、`box-shadow: none`、`::before { content: none }`)、`.notebook__under`、`.notebook__leaf`、`.notebook__leaf--blank`、キーフレーム(`perspective(1600px) rotateY(0)` ↔ `rotateY(-90deg)`、400ms `ease-in-out`、`transform-origin: var(--ring-axis) 50%`、`backface-visibility: hidden`)、`prefers-reduced-motion` で `.notebook__turn { display: none }`。023 の節のコメント「ページの見た目(.diary-page)は変えない」を「めくる動きは 024 で、紙1枚をリングを軸に返す形に置き換えた(024 research §12〜§15)」に直す。T020、`e2e/notebook.spec.ts` 全体、`e2e/notebook-look.spec.ts` 全体、`e2e/accessibility.spec.ts` のノートの各テストが通る。`feat: turn notebook pages around the ring axis (024)`

**Checkpoint**: ノートのめくる動きが FR-016〜FR-022 を満たし、SC-008 が自動テストで通る

---

## Phase 8: Polish(ページめくりの追加分)

- [x] T022 quickstart.md に「§7 ページめくり(US4)」の手動確認の手順(「次」「前」・スワイプ・矢印キー、動きを減らす設定、360px、1行日記と長い絵日記の間、仮のページへのめくり)を加え、その手順で確かめる。`npm run verify` と `npm run test:e2e`(全プロジェクト)がすべて通ることを確かめる。`docs: add page turn checks to the quickstart (024)`
- [x] T023 「次のページ」「前のページ」の動きの途中(100・200・300ms で止めた画面、幅 1280px と 360px)のスクリーンショットを `specs/024-realistic-notebook-look/screenshots/turn-*.png` に置き、PR の説明に参考画像と並べて、人間にめくる動きの確認を依頼する(SC-009 の評価の材料。試用者の評価そのものはリリース後に人間が行う)。`docs: add page turn screenshots for review (024)`

---

## Dependencies & Execution Order

- **Phase 1(T001)**: CSS を変える前に必ず行う(基準値が変わってしまうため)。
- **Phase 2(T002〜T004)**: T002 → T003・T004(T003 と T004 は互いに独立)。US1 の前提。
- **Phase 3(US1)**: T005 → T006。T001・T004 の後。
- **Phase 4(US2)**: T007 → T008。T006 の後。
- **Phase 5(US3)**: T009 → T010。T006 の後(US2 とは独立)。
- **Phase 6**: T011 は T006 の後。T012・T013 は最後。
- **Phase 7(US4、追加)**: T014 → T015、T016 → T017 は互いに独立。T018 は T017 の後(`turnLayers` を使うため)、T019 は T018 の後。T020 は T015・T019 の後、T021 は T020 の後。Phase 1〜6 は完了済み(PR #32)。
- **Phase 8**: T022・T023 は T021 の後。

```text
T001 ─┐
T002 ─┼─ T003
      └─ T004 ─┬─ T005 ─ T006 ─┬─ T007 ─ T008 ─┐
               │               ├─ T009 ─ T010 ─┼─ T012 ─ T013
               │               └─ T011 ────────┘
```

```text
(追加) T014 ─ T015 ─────────────┐
       T016 ─ T017 ─ T018 ─ T019 ┴─ T020 ─ T021 ─ T022 ─ T023
```

### Parallel Opportunities

- T001 と T002 は別のファイルで並行できる([P] は T002)。
- T014 と T016 は別のファイルで並行できる。
- T006 の後、US2(T007・T008)・US3(T009・T010)・T011 は並行できる。ただしすべて `e2e/notebook-look.spec.ts` に書くため、同じブランチで並行する場合は `test.describe` の節を分けて衝突を避ける。

## Implementation Strategy

- **MVP**: Phase 1〜3(T001〜T006)。記入画面がリングノートの見た目になり、`.diary-page` を使う他の画面にも同時に付く。
- **次**: Phase 4 で他の画面の見た目を退行テストで固定し、Phase 5 で狭い画面と拡大に対応する。
- **最後**: Phase 6 で配信・通信・性能・全テストを確かめ、PR で人間に見た目を確認してもらう。
- **追加(人間の回答 B)**: Phase 7〜8 で、めくる動きを紙1枚・リング軸に置き換える。PR #32 に追加のコミットとして積み、Phase 1〜6 の成果は変えない。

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
| US4-1(次: 紙1枚がリングを軸に左へ返り、下に次の紙) | T016〜T021(C19・C21・C22) |
| US4-2(前: 前の紙が左から返って上に重なる。右端を軸にしない) | T016〜T021(C19・C22) |
| US4-3(めくる紙は紙1枚の大きさ、紙の外は回らない) | T018(C18)、T020(C20) |
| US4-4(リングが動かない) | T020(C23)、T021 |
| US4-5(見出し・ボタン・いいね・コメント・メニューに重ならない、リングより左に出ない) | T020(C24) |
| US4-6(360px で横スクロールなし) | T020(C25) |
| US4-7(動きの途中の操作) | T018(d)、T020(C26) |
| US4-8(動きを減らす設定) | T018(e)、T020(C27) |
| US4-9(スワイプ・矢印キーの向き) | T020(C28) |
| Edge Cases(長さの違う紙の間・仮のページ・縦のスクロール・動きを減らす設定) | T018(f)、T020、quickstart §7(T022)。縦のスクロールは枠が `.notebook__stage` の中の絶対配置でページと一緒に動くため、quickstart で確認 |
| FR-016 | T018、T019、T020(C18・C20) |
| FR-017 | T014、T015、T020(C21) |
| FR-018 | T016、T017、T020(C19・C22) |
| FR-019 | T020(C23)、T021 |
| FR-020 | T020(C24・C25)、T021(`overflow: clip`) |
| FR-021 | T020(C30) |
| FR-022 | T018(e)、T020(C26〜C28)、既存 `notebook.spec.ts`・`notebook.test.tsx` の操作・読み上げのテスト |
| SC-008 | T020 |
| SC-009 | T023(人間による確認の材料。評価はリリース後) |

## 既存テストの変更の記録

(変更が必要になった場合に、テストの名前・変更の内容・理由をここに書く)

| テスト | 変更 | 理由 |
|---|---|---|
| `apps/web/tests/notebook.test.tsx`「shows one aria-hidden inert leaf while turning …」 | `aria-hidden`・`inert` の確かめ先を `.notebook__turn` に替える。「前」のめくる紙の中身を「出ていく日記(日記3)」から「入ってくる日記(日記2)」に替え、出ていく日記は `.notebook__under` にあることを確かめる。`animationend` で枠ごと消えることを確かめる | 024 FR-016・FR-018(人間の回答 B)で、「前」は入ってくる紙が上に重なる動きになり、読み上げ・フォーカスの対象外にする範囲が枠全体になったため。期待値は緩めない(フォーカスできる要素がないことは枠全体で確かめる) |
| `apps/web/tests/notebook.test.tsx`「flips one more page when pressed during a turn, with a single leaf …」 | 2回目の「前」の後のめくる紙の中身を「日記2」から「日記1」(入ってくる日記)に替え、`.notebook__under` が「日記2」であることを加える | 同上(FR-018) |
| `apps/web/tests/notebook.test.tsx`「shows no leaf and switches at once when motion is reduced」 | `.notebook__turn` も 0 個であることを加える | 枠を新しく加えたため(FR-022) |
| `e2e/notebook.spec.ts`「shows a turning leaf by default and none when motion is reduced」 | `aria-hidden` の確かめ先を `.notebook__turn` に替える | 同上(FR-016・FR-022)。`.notebook__leaf` の数の確認は変えない |
| `e2e/notebook.spec.ts` の補助関数 `shows`(複数のテストが使う) | 文章を探す範囲を、ページ全体から動かない層 `.notebook__page` に狭める。期待(その日の文章が見える)は変えない | 「前」にめくる間は、入ってくる日記の写し(`aria-hidden`)がめくる紙にもあり、同じ文章が2か所に出て strict モードで失敗するため(T021 で判明。FR-018 の帰結)。期待値は緩めず、確かめる対象が動かない層であることをむしろ明確にした |
| `e2e/toolbar.spec.ts`「never covers the last controls of a long page」の最後の確認 | 「22にちめ」を探す範囲を、ページ全体から動かない層 `.notebook__page` に狭める。期待(その日の文章が見える)は変えない | 同上(T021 で判明。「前のページ」を押した直後は、入ってくる日記の写しがめくる紙にもあり、strict モードで失敗するため) |
