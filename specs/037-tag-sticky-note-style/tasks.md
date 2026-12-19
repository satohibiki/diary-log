---

description: "タグを色とりどりの紙の付箋風の見た目にし、タグ欄に「+」ボタンを加える の実装タスク"
---

# Tasks: タグを色とりどりの紙の付箋風の見た目にし、タグ欄に「+」ボタンを加える

**Input**: Design documents from `/specs/037-tag-sticky-note-style/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。push してよい区切りは下の「push の区切り」だけとする。見た目だけの調整(CSS)は TDD の対象外だが、配色の値・傾きの上限は単体(T004)で、付箋の4特徴・幅は E2E(T006)で先に確かめる。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型・import の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存の追加・DDL・API・共有の型・保存形式・マイグレーション・ADR はない(research.md §8)。サーバー(`apps/server`)と `packages/shared` は変更しない。`DiaryForm.tsx`・`SearchPage.tsx` も変更しない(`TagInput` の変更だけで両方に効く。contracts/ui.md §3)。

## 既存テストの扱い(憲章 V)

既存のテストの期待値は、下の例外1件を除いて変えない(plan.md「既存テストの扱い」)。`apps/web/tests/tag-input.test.tsx`・`diary-tags.test.tsx`・`diary-editor.test.tsx`・`search-page.test.tsx` にはテストを**追加するだけ**にし、既存の `it` は変えない。`e2e/diary-tags-search.spec.ts` は変えずに通す。`e2e/accessibility.spec.ts` は E1 の1か所だけを直し、ほかは変えずに通す。一覧にない既存テストが失敗した場合は、実装を止めて plan.md に理由を追記してから進める。

| plan.md の # | ファイル | 変更 | 理由 | タスク |
|---|---|---|---|---|
| E1 | `e2e/accessibility.spec.ts` の `writes a diary using only the keyboard` | タグ欄と「保存する」の間に Tab を1回足し、「タグを追加」にフォーカスがあることの確認を足す(既存の確認は残す) | 037 FR-014・US3-1 による仕様変更(「+」がタブの順で入力欄の次に入る) | T011 |

## push の区切り(品質ゲート)

pre-push フックは `npm run verify`(vitest を含む)を実行する。E2E は pre-push では動かないため、各区切りの push の前に、その区切りで触れた E2E をローカルで実行して成功を確かめる。**テスト DB・E2E は PALH-13 などの実行と重なることがあるため、空いていることを確かめてから実行する。**

| # | push する時点 | 含むタスク | 確認 |
|---|---|---|---|
| 1 | T003 のあと | T001〜T003 | `npm run verify`(T003 は既存のテストで通るリファクタリング) |
| 2 | T008 のあと | T004〜T008 | `npm run verify`、`npx playwright test e2e/tag-sticky-notes.spec.ts e2e/diary-tags-search.spec.ts e2e/accessibility.spec.ts` |
| 3 | T012 のあと | T009〜T012 | `npm run verify`、`npx playwright test e2e/tag-sticky-notes.spec.ts e2e/diary-tags-search.spec.ts e2e/diary.spec.ts e2e/accessibility.spec.ts` |
| 4 | T015 のあと | T013〜T015 | quickstart.md の全手順、`npx playwright test`(全件) |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(037 の US1〜US3)
- パスはリポジトリのルートからの相対パス
- `apps/web/src/features/diary/TagInput.tsx`・`apps/web/tests/tag-input.test.tsx`・`apps/web/src/styles.css`・`e2e/tag-sticky-notes.spec.ts` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定・DDL の追加なし。research.md §8)。

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 色の番号の関数と、確定の関数の共通化を先に用意する。

- [x] T001 [P] `apps/web/tests/tag-color.test.ts` を新しく作り、`apps/web/src/lib/tag-color.ts` の `TAG_COLOR_COUNT` と `tagColor()` を確かめる(contracts/ui.md §1): (1) `TAG_COLOR_COUNT` が 6、(2) 期待値 `誕生日`→0、`travel`→1、`読書`→2、`ごはん`→3、`旅行`→4、`散歩`→5(6色すべてが出る。SC-002)、(3) `Travel`・`ｔｒａｖｅｌ`・`#travel`・`##travel` が `travel` と同じ番号(tagKey が等しいタグは同じ色。FR-005)、(4) 同じ入力に 100 回呼んで同じ値、(5) 絵文字・20 文字・`<script>` を含む文字でも `0 ≤ n < 6` の整数(`Number.isInteger`)。モジュールがないため失敗することを確かめる
- [x] T002 `apps/web/src/lib/tag-color.ts` を新しく作り、`TAG_COLOR_COUNT = 6` と `tagColor(tag)` = FNV-1a 32bit(初期値 `0x811c9dc5`、UTF-16 のコード単位ごとに `h ^= code; h = Math.imul(h, 0x01000193) >>> 0`)を `tagKey(tag)`(`@diary/shared`)に適用して `% TAG_COLOR_COUNT` を返す(research.md §2)。ファイルの先頭に、色を保存しないこと(Q1 = A、憲章 II)とタグの文字をログに出さないこと(FR-019)をコメントで書く。T001 が通ることを確かめる
- [x] T003 `apps/web/src/features/diary/TagInput.tsx` に `const commitField = () => commitTokens(splitTagInput(text), value);` を置き、Enter で候補を選んでいないときの分岐と `useImperativeHandle` の `commit()` をこの関数の呼び出しに置き換える(振る舞いは変えないリファクタリング。research.md §6、contracts/ui.md §4)。関数の上に「Enter・+・保存時の確定はこの1か所(037 SC-005)」とコメントを書く。既存の `apps/web/tests/tag-input.test.tsx`・`diary-editor.test.tsx`・`search-page.test.tsx` が変更なしで通ることを確かめる

**Checkpoint**: push の区切り 1。

---

## Phase 3: User Story 1 - タグが色とりどりの紙の付箋に見える (Priority: P1) 🎯 MVP

**Goal**: 記入画面・検索画面のチップと閲覧画面のタグを、同じ付箋の見た目(紙の色の地・角張った四角形・影・わずかな傾き)にする。

**Independent Test**: タグの付いた日記を閲覧画面・記入画面・検索画面で開き、付箋の4特徴と、色が組の中の色であること、同じタグが同じ色であることを確かめる。

### Tests for User Story 1 ⚠️

- [x] T004 [P] [US1] `apps/web/tests/sticky-note-look.test.ts` を新しく作り、`apps/web/tests/cover-look.test.ts` と同じ方法(コメントを除いた `styles.css` を読み、`luminance`・`contrast` を同じ式で計算)で確かめる(contracts/ui.md §5、research.md §3、§4): (1) `--note-0`〜`--note-5` が `:root` に1回ずつ、暗い配色の `:root` に1回ずつ `#rrggbb` で定義され、値が research.md §3 の表と一致、(2) 各色について、明るい配色の `--fg` と暗い配色の `--fg` との比がそれぞれ 4.5 以上(FR-004、SC-003)、(3) `.sticky-note[data-color='N']` の規則がちょうど `TAG_COLOR_COUNT`(`tag-color.ts` から import)個で、N が 0〜5、それぞれ `background-color: var(--note-N)`、(4) `.sticky-note` の規則に `border-radius: 0`・`box-shadow: var(--note-shadow)`・`color: var(--fg)`、(5) `--note-shadow`・`--note-shadow-raised` が明暗の両方に1回ずつ、(6) 傾きの規則 `li:nth-child(4n+k)`(k = 1〜4)が4つあり、`rotate` の値の絶対値がすべて 0 より大きく 2deg 以下(FR-003)、(7) `.tag-chip` の規則に `border-radius: 999px` がない。失敗することを確かめる
- [x] T005 [P] [US1] `apps/web/tests/tag-input.test.tsx` に組 `TagInput sticky notes (037 US1)` を、`apps/web/tests/diary-tags.test.tsx` に組 `DiaryTags sticky notes (037 US1)` を**追加**する(既存の `it` は変えない。contracts/ui.md §2): (1) 各チップ(`li.tag-chip`)/各タグのボタンが `sticky-note` のクラスを持ち、`data-color` が `String(tagColor(tag))`、`style` 属性を持たない、(2) `DiaryTags` で `['旅行']` と `['Travel', '旅行']` を別々に描き、「旅行」の `data-color` が同じ。`Travel` と `travel` の `data-color` が同じ(US1-4、FR-005)、(3) タグ `<img src=x onerror=alert(1)>` を描くと、文字として表示され(`img` 要素がない)、`data-color` が `/^[0-5]$/` に一致(FR-017、plan.md T1)、(4) 閲覧画面の名前「旅行 のタグで検索」と `#` の `aria-hidden`・チップの「タグ「旅行」を外す」は今のまま。失敗することを確かめる
- [x] T006 [US1] `e2e/tag-sticky-notes.spec.ts` を新しく作り、組 `US1: tags look like sticky notes (037)` を書く(既存の `e2e/helpers/seed-session.ts` の `seedUser`・`signInAs` と、タグ付きの日記は既存の `seedStyledDiary(user, date, content, tags)`(`e2e/accessibility.spec.ts` の 360px のタグのテストと同じ使い方)を使う。helpers は変えない): (1) 「旅行」「ごはん」「仕事」の日記の閲覧画面で、3つの付箋(`getByRole('button', { name: /のタグで検索$/ })`)の `getComputedStyle` が、`background-color` が組の6色(明)のいずれか、`border-radius` が `0px`、`box-shadow` が `none` でない、親の `li` の `rotate` が `0deg`・`none` でなく絶対値 2deg 以下(US1-1、FR-002、SC-001)、(2) 記入画面で2つ確定したチップ、検索画面で確定したチップも同じ特徴を持ち、「外す」ボタンが縦横 32px 以上(US1-2、US1-3、FR-008)、(3) 「旅行」の付いた2件の日記の閲覧画面で、「旅行」の付箋の `background-color` が同じ(US1-4)、(4) `page.emulateMedia({ colorScheme: 'dark' })` で閲覧画面・記入画面を開き、`background-color` が組の6色(暗)のいずれかで、`@axe-core/playwright` の `color-contrast` の違反がない(US1-5、SC-003)、(5) 幅 360px で、20 文字のタグ・絵文字のタグを含む 10 個のタグの日記の閲覧画面・記入画面を開き、`document.documentElement.scrollWidth <= clientWidth`、各付箋の文字の要素の矩形が画面内で、隣の付箋の文字の矩形と重ならない(US1-6、FR-003、FR-007、SC-006)、(6) 閲覧画面の付箋にマウスを重ねると `box-shadow` と `text-decoration-line`(`underline`)が変わる(FR-008)。失敗することを確かめる

### Implementation for User Story 1

- [x] T007 [US1] `apps/web/src/features/diary/TagInput.tsx` のチップの `li` に `className="tag-chip sticky-note"` と `data-color={String(tagColor(tag))}` を、`apps/web/src/features/diary/DiaryTags.tsx` のボタンに `className="sticky-note"` と `data-color={String(tagColor(tag))}` を付ける(contracts/ui.md §2)。名前・`#`・`type`・押したときの振る舞いは変えない。ファイル先頭のコメントに 037 の付箋を足す。T005 と、既存の `tag-input.test.tsx`・`diary-tags.test.tsx` が通ることを確かめる
- [x] T008 [US1] `apps/web/src/styles.css` を contracts/ui.md §5 のとおり変える: `:root` と暗い配色の `:root` に `--note-0`〜`--note-5`・`--note-shadow`・`--note-shadow-raised`(research.md §3、§4 の値)、022 のタグの節に `.sticky-note`(糊の帯を含む)・`.sticky-note[data-color='0']`〜`[data-color='5']`・傾きの4規則・`.diary-tags .sticky-note:is(:hover, :focus-visible)`。`.tag-chips, .diary-tags` を `gap: 0.625rem 0.5rem; padding: 0.25rem` に、`.tag-chip` から `border`・`border-radius: 999px`・`background` を、`.diary-tags li` から `color: var(--muted)` を取り除く。詳細度は contracts/ui.md §5「詳細度と順番の注」のとおりにする: `.tag-chip`((0,1,0))と `.sticky-note`((0,1,0))は同じ詳細度のため、`.tag-chip` には並び(`display`・`align-items`・`gap`)だけを残して `padding` を取り除き、チップの右の余白は `.tag-chip.sticky-note { padding-inline-end: 0.125rem }` で書く。閲覧画面の `<button>` には全体の `button`((0,0,1))がかかるが、`.sticky-note` の `border: 0`・`border-radius: 0`・`padding` が勝つので、`.diary-tags .sticky-note` の打ち消しの規則は作らない。付箋の規則で `background` の一括指定は使わない(色は `background-color`、糊の帯は `background-image`)。`transition`・`animation` は付けない。値の根拠を CSS のコメントに書く(コントラストの比、傾き 2° 以下)。T004・T006 が通ることを確かめる

**Checkpoint**: push の区切り 2。US1 だけで、付箋の見た目は完成する(MVP)。

---

## Phase 4: User Story 2 - 「+」ボタンでタグを確定できる (Priority: P1)

**Goal**: 記入画面・検索画面のタグ欄の入力欄の横に「+」を置き、Enter と同じ規則で確定する。サーバーへは保存しない。

**Independent Test**: 記入画面のタグ欄に文字を書いて「+」を押し、付箋が加わり、入力欄が空になり、フォーカスが入力欄に戻ることを確かめる。

### Tests for User Story 2 ⚠️

- [x] T009 [US2] `apps/web/tests/tag-input.test.tsx` に組 `TagInput add button (037 US2, US3)` を**追加**する(contracts/ui.md §3、§4): (1) 名前「タグを追加」の `button` が1つあり、`type="button"`、`disabled` でない、`aria-label`・`title` を持たない、(2) **SC-005 の表のテスト**: 次の各入力について、同じ初期の `value` で「候補を選ばずに Enter」と「+」を別々に行い、`onChange` に渡ったタグ・`role="status"`/`role="alert"` の文・入力欄に残る文字が一致することを `it.each` で確かめる — `旅行`、`旅行 ごはん`、`#カフェ`、既に付いた `旅行`(「「旅行」は既に付いています。同じタグとしてまとめました。」)、21 文字の語(上限超過の文、文字は残る)、10 個付いた状態で `仕事`(「タグは10個までです。」、文字は残る)、`旅行 <21文字> ごはん`(「旅行」だけ加わり、21 文字の語以降が残る)、空、空白だけ(US2-1〜US2-7、FR-010〜FR-012)、(3) 「+」の後、フォーカスが入力欄にある(US2-1、FR-013)、(4) 「旅」と打って候補が開いているときに「+」を押すと、候補が閉じ、「旅」が確定する(候補は選ばれない。US2-8)、(5) 変換中: 入力欄に `compositionstart` → `isComposing: true` の `change`(「りょこう」)→ `compositionend` → `change`(「旅行」)の後に「+」を押すと、「旅行」の1つだけが加わる(Edge Cases、plan.md T7)、(6) `<form onSubmit={spy}>` の中で「+」を押しても `spy` が呼ばれない(plan.md T4)、(7) キーボード: 入力欄で「旅行」と打ち、Tab で「+」へ移り(タブの順が入力欄の次)、Enter で確定。もう一度「ごはん」と打ち、Tab → Space で確定。どちらもフォーカスが入力欄に戻る(US3-1)、(8) 「+」にフォーカスして Esc を押すと、「+」に `data-name-dismissed` が付く(032 の吹き出し。FR-014)、(9) 「+」の結果の文が `role="status"`/`role="alert"` で示される(US3-4)。失敗することを確かめる
- [x] T010 [P] [US2] `apps/web/tests/diary-editor.test.tsx` と `apps/web/tests/search-page.test.tsx` に**追加**する: 記入画面で (1) タグ欄に「旅行」と書いて「+」を押すと、チップが加わり、書きかけ(既存のテストと同じ方法で読む)の `tags` に「旅行」が入り、日記の保存の要求(`POST`/`PUT /api/v1/me/diaries/...`)を送らない(FR-015、plan.md T4、T5)、(2) 保存の 422(`field: tags`)のエラーが出ている状態で「+」を押すと、そのエラーが消える(Edge Cases)、(3) 「+」の後に「保存する」を押すと、送る `tags` に「旅行」が入る。検索画面で (4) 「旅行」と書いて「+」を押すとチップが加わり、`POST /api/v1/search` を送らない。その後に検索ボタンを押すと `tags: ['旅行']` で送る(US2-9)。失敗することを確かめる
- [x] T011 [US2] `e2e/tag-sticky-notes.spec.ts` に組 `US2/US3: add button (037)` を追加する: (1) 記入画面のタグ欄に「旅行 ごはん」と書いて「+」をクリックすると、2つの付箋が加わり、入力欄が空でフォーカスがある。その間に日記の保存の要求(`page.on('request')` で `/api/v1/me/diaries` への `POST`・`PUT`)がない(US2-1、US2-2、FR-015)、(2) そのまま再読み込みすると、書きかけが復元され、2つのタグが残る(憲章 IV)。「保存する」を押して閲覧画面を開くと、2つの付箋がある、(3) 検索画面のタグ欄で「+」を押すと付箋が加わり、検索ボタンで結果が出る(US2-9)、(4) キーボードだけで: `tabTo(page, 'タグを追加', 'button')` → Enter で確定し、フォーカスが入力欄に戻る。「+」にフォーカスがあるとき `outline-style` が `none` でなく、吹き出し「タグを追加」が見える(US3-1〜US3-3)、(5) 幅 360px で、「+」(44px×44px)と入力欄が画面内に収まり、横スクロールがない、(6) 記入画面(タグあり)で axe の重大な違反がない(明・暗)。あわせて、**既存テストの変更 E1**(plan.md「既存テストの扱い」): `e2e/accessibility.spec.ts` の `writes a diary using only the keyboard` で、タグ欄(`combobox`「タグ」)にフォーカスがある確認の後に、Tab(WebKit は既存と同じ `Alt+Tab`)→ `getByRole('button', { name: 'タグを追加' })` にフォーカス、の確認を足し、その後の Tab →「保存する」にフォーカス → Enter で保存、は残す。コメントを「022・037: 文章の次にタグの欄、その次に「タグを追加」、その次が保存ボタン」に改め、コミットメッセージに「037 FR-014・US3-1 による仕様変更(E1)」と書く。新しい組と E1 が、「+」がないため失敗することを確かめる

### Implementation for User Story 2

- [x] T012 [US2] `apps/web/src/components/icons.tsx` に `PlusIcon`(`Icon` の枠、`<path d="M12 5v14M5 12h14" />`)を加え、`apps/web/src/features/diary/TagInput.tsx` で入力欄を `<div className="tag-input__row">` に入れ、その右に「+」ボタン(`type="button"`、`className="icon-link"`、中に `PlusIcon` と `<span className="icon-link__name">タグを追加</span>`、`useDismissibleNames()` のハンドラー)を置く。`onClick` は `commitField()` → `inputRef.current?.focus()`。`onMouseDown` で `preventDefault` しない(理由をコメントに書く: IME の変換を確定させるため。research.md §6)。`apps/web/src/styles.css` に `.tag-input__row`(`display: flex; align-items: center; gap: 0.25rem`)と、行の中の入力欄の `flex: 1; min-width: 0` を加える(既存の `.tag-input input[role='combobox'] { width: 100% }` と矛盾しないようにする)。候補の一覧とメッセージは行の後ろのまま。T009・T010・T011(E1 を含む)と、既存の `tag-input.test.tsx`・`diary-editor.test.tsx`・`search-page.test.tsx` が通ることを確かめる

**Checkpoint**: push の区切り 3。

---

## Phase 5: User Story 3 - キーボードと支援技術で「+」を使える (Priority: P2)

**Goal**: 「+」の名前が分かり、キーボードだけで押せる。

**Independent Test**: キーボードだけで入力欄から「+」へ移って押し、名前「タグを追加」で読み上げられることを確かめる。

US3 の振る舞いは US2 の実装(T012)で満たされ、テストは T009 (7)〜(9)・T011 (4)、(6) に含めた(テストを先に書いて失敗を確かめる順を守るため、US2 のテストのタスクにまとめた)。

- [ ] T013 [US3] スクリーンリーダー(macOS の VoiceOver と Safari、または Windows の NVDA と Chrome/Firefox のどちらか1つ)で quickstart.md の手順 9 を行い、「タグを追加」がボタンとして読まれること(US3-2)と、「+」の結果(加わった・上限など)のメッセージが読まれること(US3-4)を確かめ、結果を `specs/037-tag-sticky-note-style/qa.md`(新規)に記録する。読まれない場合は実装を止めて plan.md に追記する

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T014 quickstart.md の手順 1〜10(特に 8 の IME と 4 のダークモードを Chrome・Safari・Firefox で)を行い、結果を `specs/037-tag-sticky-note-style/qa.md` に追記する。手順 8 の IME の結果(加わった付箋の数と文字)は、ブラウザーごとに分けて書く。不具合を見つけたら、再現する失敗するテストを先に追加してから直す(憲章 V)
- [ ] T015 `npm run verify` と `npx playwright test`(全件。テスト DB・E2E が空いていることを確かめてから)を実行し、すべて成功することを確かめる。`e2e/diary-tags-search.spec.ts` を含む既存のテストが変更なしで通ること、`e2e/accessibility.spec.ts` は E1 の1か所(Tab の順に「タグを追加」が入る)だけを変えて通ること(SC-007)を qa.md に記録する

**Checkpoint**: push の区切り 4。

---

## Dependencies & Execution Order

- **Phase 2**: T001 → T002。T003 は T001・T002 と独立(別のファイル)だが、push の区切り 1 は3つがそろってから。
- **US1(Phase 3)**: T002 に依存(`tagColor`)。T004・T005 は並行できる。T006 は T004・T005 と別のファイル。T007 は T005 の後、T008 は T004・T006・T007 の後。
- **US2(Phase 4)**: T003 に依存(`commitField`)。US1 とは独立に進められるが、`TagInput.tsx`・`styles.css`・`e2e/tag-sticky-notes.spec.ts` を共有するため、US1 の後に進める。T009 → T010(並行可)→ T011 → T012。
- **US3(Phase 5)**: T012 の後。
- **Polish(Phase 6)**: すべての後。

## Parallel Example

```text
# Phase 2
T001(tag-color.test.ts) と T003(TagInput.tsx のリファクタリング)

# US1 のテスト
T004(sticky-note-look.test.ts) と T005(tag-input.test.tsx・diary-tags.test.tsx)

# US2 のテスト
T010(diary-editor.test.tsx・search-page.test.tsx) は T009 と並行できる
```

## Implementation Strategy

- **MVP**: Phase 2 + US1(T001〜T008)。付箋の見た目だけで依頼の前半を満たす。
- **次に**: US2(T009〜T012)で「+」を加える。US3 は US2 の実装で満たされることを T013 で確かめる。
- 各区切りで push し、Spec Lead に報告できる状態を保つ。

## 受け入れ条件との対応(spec.md のすべての受け入れ条件・FR・SC)

| spec | 内容 | タスク |
|---|---|---|
| US1-1 | 閲覧画面の3つのタグが付箋、色は組のいずれか | T005、T006 (1)、T007、T008 |
| US1-2 | 記入画面のチップが同じ見た目、「外す」がある | T005 (1)(4)、T006 (2) |
| US1-3 | 検索画面のチップも付箋 | T006 (2)(`TagInput` を共有) |
| US1-4 | 同じタグは同じ色 | T001 (3)、T005 (2)、T006 (3) |
| US1-5 | ダークモードで色の違いと 4.5:1 | T004 (1)(2)、T006 (4) |
| US1-6 | 360px で長いタグ・絵文字が欠けない | T006 (5) |
| US2-1〜US2-7 | 「+」の確定・分割・#・重複・上限・個数・空 | T009 (2)(3)、T011 (1) |
| US2-8 | 候補が開いていても入力欄の文字を確定 | T009 (4) |
| US2-9 | 検索画面の「+」 | T010 (4)、T011 (3) |
| US3-1 | Tab で「+」へ、Enter/Space で確定、フォーカスが戻る | T009 (7)、T011 (4) |
| US3-2 | 「タグを追加」と読まれる | T009 (1)、T013 |
| US3-3 | フォーカスが見て分かる | T011 (4) |
| US3-4 | 結果が読み上げられる | T009 (9)、T013 |
| Edge: IME | 変換途中の文字を二重に加えない | T009 (5)、T014 |
| Edge: 422 のエラーを消す | | T010 (2) |
| Edge: タグ0個 | 何も描かない(022 の既存テスト) | 既存 `diary-tags.test.tsx` |
| Edge: 10個で重ならない | | T006 (5) |
| Edge: 「外す」2rem 以上 | | T006 (2) |
| Edge: 閲覧の付箋で検索へ移る・ホバー/フォーカスの変化 | | 既存 `diary-tags.test.tsx`、T006 (6) |
| FR-001 | すべての箇所で同じ見た目 | T005、T006 (1)(2)、T007 |
| FR-002 | 4つの特徴 | T004 (4)(6)、T006 (1)、T008 |
| FR-003 | 傾きは数度以内、隠さない | T004 (6)、T006 (5) |
| FR-004 | 明暗で 4.5:1 | T004 (2)、T006 (4) |
| FR-005 | タグの文字から色、同じタグは同じ色、保存しない | T001、T002、T005 (2) |
| FR-006 | 色だけで情報を伝えない | 色は装飾(名前・文字は今のまま)。T005 (4)、T006 (6)(下線) |
| FR-007 | 360px で横スクロールなし | T006 (5)、T011 (5) |
| FR-008 | 閲覧の付箋はボタン、ホバー/フォーカスで変化、「外す」2rem | T005 (4)、T006 (2)(6) |
| FR-009 | 記入・検索画面に「+」 | T009 (1)、T010、T011 |
| FR-010 | Enter と同じ規則、候補を選ばない | T003、T009 (2)(4) |
| FR-011 | 確定できない語はメッセージを示して残す | T009 (2) |
| FR-012 | 空なら何もしない | T009 (2) |
| FR-013 | フォーカスを入力欄へ | T009 (3) |
| FR-014 | 名前「タグを追加」、キーボード、フォーカス | T009 (1)(7)(8)、T011 (4) |
| FR-015 | サーバーへ保存しない、一時保持の対象 | T010 (1)(3)、T011 (1)(2) |
| FR-016 | Enter・空白・保存時の確定を残す | 既存 `tag-input.test.tsx`・`diary-editor.test.tsx`、T003 |
| FR-017 | 文字としてのみ表示 | T005 (3)、既存 `tag-input.test.tsx` の `<script>` |
| FR-018 | 同じ配信元、外部へ接続しない | T012(バンドル内の SVG)、T005 (1)(`style` 属性なし) |
| FR-019 | タグを外部・ログへ出さない | T002(依存なし・ログなし) |
| FR-020 | 閲覧できる人の範囲を変えない | サーバー変更なし。既存 `e2e/diary-tags-search.spec.ts`(T015) |
| FR-021 | 022 の規則・既存の振る舞いを変えない | T003、T015 |
| SC-001 | すべての箇所で4特徴 | T006 (1)(2) |
| SC-002 | 2色以上、全色が出る、同じタグは同じ色 | T001 (2)(3)(4) |
| SC-003 | 明暗で 4.5:1 | T004 (2)、T006 (4) |
| SC-004 | 「+」だけでタグを付けられる | T011 (1) |
| SC-005 | 「+」と Enter の結果が一致 | T009 (2) |
| SC-006 | 360px、10個×20文字 | T006 (5) |
| SC-007 | 022 の受け入れ条件 | T015(既存テストは E1 の1か所を除き変更なし。E1 は T011) |
