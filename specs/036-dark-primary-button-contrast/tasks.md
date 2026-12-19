---

description: "ダークテーマの主ボタンの文字コントラストを基準以上にする の実装タスク"
---

# Tasks: ダークテーマの主ボタンの文字コントラストを基準以上にする

**Input**: Design documents from `/specs/036-dark-primary-button-contrast/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V により必須。色の調整は見た目のみだが、本件は不具合の修正のため、**不具合を再現して失敗するテストを先に追加し、失敗を確かめてから** `styles.css` を直す。失敗の内容(テスト名と、実際の比 2.46 など)はコミットメッセージの本文に書く。品質ゲート(pre-push の `npm run verify`)により、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**(T003・T004 は T005 と、T006 は T007 と一緒に push する)。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。US3(ライトを変えない)の検査は、色を変える前の今の値を固定するため、US1 より先に置く。

**既存のテストの変更(憲章 V の記録)**: `apps/web/tests/paper-look.test.ts`・`cover-look.test.ts` の `luminance`・`contrast` を共通の `apps/web/tests/color-contrast.ts` に移す(T001)。**期待値・検査の対象は変えない**(憲章 VII の重複の解消。research.md §4)。ほかの既存テストは変えない。

**計画で済んでいること**: 依存関係の追加・DDL・API・ADR はない(plan.md)。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)
- パスはリポジトリのルートからの相対パス
- `apps/web/tests/accent-contrast.test.ts`、`e2e/accessibility.spec.ts`、`apps/web/src/styles.css` は複数のタスクで追記する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

追加の準備はない。新しい作業ディレクトリでは `npm ci` を実行しておく(pre-push の `verify` に必要)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: コントラスト比の計算を共通にする(3つ目の利用者を足す前に重複を解消する)

- [x] T001 `apps/web/tests/color-contrast.ts` を新規作成し、`paper-look.test.ts` の `luminance`(WCAG 2.1 の相対輝度)・`contrast`・`ruleBody`・`customProperty` と、`styles.css` のライト(`:root`)とダーク(`@media (prefers-color-scheme: dark)` の `:root`)のトークンを読む関数(例: `lightToken(name)`・`darkToken(name)`)を export する。トークンが `#rrggbb` で見つからないときは例外を投げる(黙って既定値を返さない。憲章 VIII)。`apps/web/tests/paper-look.test.ts` と `apps/web/tests/cover-look.test.ts` をこれを使うように直し、**期待値は変えない**。`npm run test` が成功することを確かめる(refactor。動作の変更なし)

**Checkpoint**: 既存のテストがすべて成功し、共通の補助を使える

---

## Phase 3: User Story 3 - ライトテーマの見た目は変わらない (Priority: P1)

**Goal**: 修正の前に、ライトの主ボタンと選択中のタブの今の色を検査で固定し、以降の変更で変わらないことを保証する(FR-005、SC-004)

**Independent Test**: ライトテーマで主ボタンと選択中のタブの文字色・背景色・枠の色が、`rgb(255, 255, 255)`・`rgb(181, 72, 43)`・`rgb(181, 72, 43)` である

- [x] T002 [US3] ライトの値を固定するテストを追加する。(1) 新規の `apps/web/tests/accent-contrast.test.ts` に `describe('ライトテーマの値は変えない(FR-005)')` を作り、ライトの `--accent` が `#b5482b` であること、`button:disabled` の規則が `opacity: 0.6` のままであることを確かめる(ライトの `--on-accent` が `#ffffff` であることは T003 で `--on-accent` を検査するときに加える)。(2) `e2e/accessibility.spec.ts` に `test('036: the light theme keeps the primary button and the selected style tab colors')` を追加し、`page.emulateMedia({ colorScheme: 'light' })` で `/login` の「ログイン」ボタンと、ログイン後の `/diaries/new` の主ボタン「保存する」・選択中のタブ(`aria-selected="true"`)の `getComputedStyle` の `color` が `rgb(255, 255, 255)`、`background-color` と `border-top-color` が `rgb(181, 72, 43)` であることを確かめる。**このテストは修正前も成功する**(変えないことの検査のため。失敗の確認は不要)

**Checkpoint**: ライトの今の値が検査で固定された

---

## Phase 4: User Story 1 - ダークテーマで主ボタンの文字が読める (Priority: P1) 🎯 MVP

**Goal**: ダークテーマで、主ボタンのすべての操作可能な状態の文字と背景のコントラストを 4.5:1 以上にする。アクセント色を使うほかの表示を基準以下にしない(FR-001〜FR-004、FR-006〜FR-008)

**Independent Test**: ダークテーマで `/login`・`/signup`・`/recover`・`/search` の axe(`color-contrast` を含む)の重大な違反が 0 件。主ボタンの通常・ホバー・フォーカス・押下中の比が 4.5:1 以上(7.05:1)

### Tests for User Story 1(先に書き、失敗を確かめる)⚠️

- [x] T003 [P] [US1] `apps/web/tests/accent-contrast.test.ts` に、data-model.md の規則を追加する。(a) `button.primary` の規則が `background: var(--accent)`・`border-color: var(--accent)`・`color: var(--on-accent)` である。(b) C1: ライトとダークで `contrast(--on-accent, --accent) >= 4.5`、かつライトの `--on-accent` が `#ffffff`(C6)。(c) C2: ライトとダークで `contrast(--accent, --bg) >= 3`(フォーカスの枠)。(d) C3: `contrast(--accent, --paper) >= 3`(通常のボタンとの区別)。(e) C4: `contrast(--accent, --bg) >= 4.5` と `contrast(--accent, --paper) >= 4.5`(リンク)。(f) C5: `.unread-badge` の規則が `color: var(--paper)` で、`contrast(--paper, --accent) >= 4.5`。(g) `button.primary:hover`・`button.primary:active` など、主ボタンの色を状態で変える規則がない(今の前提。加えるならこのテストと FR-002 を見直す)。**修正前の `styles.css` で (a)(b) が失敗すること**(`--on-accent` が未定義で例外、`color: #fff`)を確かめ、コミットメッセージに書く
- [ ] T004 [US1] `e2e/helpers/contrast.ts` を新規作成し(`getComputedStyle` の `rgb(...)`/`rgba(...)` を読み、WCAG 2.1 の式でコントラスト比を返す。読めない形式は例外。式が `apps/web/tests/color-contrast.ts` と同じ定義であることを冒頭に書く)、`e2e/accessibility.spec.ts` に次を追加する。(1) `for (const path of ['/login', '/signup', '/recover'])` で `test(\`036: ${path} has no serious violations in dark mode, including color contrast\`)` — `page.emulateMedia({ colorScheme: 'dark' })` の後に開き、既存の `expectNoSeriousViolations` を実行する。(2) ログインした状態で `/search` を同じように調べる test(日記を書く画面は選択中のタブを含むため、US2 の T006 で調べる)。(3) `test('036: the primary button stays readable in every state in dark mode')` — ダークの `/login` で「ログイン」ボタンについて、通常・`hover()`・キーボードのフォーカス(前の欄から `Tab`、WebKit は `Alt+Tab`。既存の書き方に合わせる)・押下中(`page.mouse.down()` の間)のそれぞれで、`color` と `background-color` の比が 4.5 以上であること。フォーカス時は `outline-style` が `solid`、`outline-width` が `3px`、`outline-color` と `body` の `background-color` の比が 3 以上であること。続けて `emulateMedia({ colorScheme: 'light' })` に切り替え、同じボタンの色がライトの値(T002)になること(Edge Case: 開いたまま切り替え)。**修正前に (1)(2)(3) が失敗すること**(`color-contrast` の違反に `button.primary` が出る、比 2.46)を `npx playwright test e2e/accessibility.spec.ts -g "036" --project=chromium` で確かめ、コミットメッセージに書く

### Implementation for User Story 1

- [ ] T005 [US1] `apps/web/src/styles.css` で、`:root` に `--on-accent: #ffffff;`、`@media (prefers-color-scheme: dark)` の `:root` に `--on-accent: #1d1a16;` を追加し(`--accent` の隣。値の根拠のコメントを既存の 013 のコメントと同じ書き方で添える: 「036: アクセント色の上の文字。--accent との対比はライト 5.35:1、ダーク 7.05:1(WCAG 2.1 AA)」)、`button.primary` の `color` を `var(--on-accent)` にする。`--accent` とほかの規則は変えない。T002〜T004 の US1・US3 のテストが成功することを確かめ、T003・T004 と一緒に push する

**Checkpoint**: ダークの主ボタンが 7.05:1 になり、US1 と US3 の検査が成功する

---

## Phase 5: User Story 2 - ダークテーマで選択中のスタイルのタブの文字が読める (Priority: P2)

**Goal**: ダークテーマで、選択中のスタイルのタブの文字と背景のコントラストを 4.5:1 以上にする(FR-009、FR-007)

**Independent Test**: ダークテーマで `/diaries/new` の3つのタブのそれぞれを選んだ状態で axe の重大な違反が 0 件。選択中のタブの比が 4.5:1 以上

### Tests for User Story 2(先に書き、失敗を確かめる)⚠️

- [ ] T006 [US2] テストを追加する。(1) `apps/web/tests/accent-contrast.test.ts` に、`.style-tabs__tab[aria-selected='true']` の規則が `background: var(--accent)`・`border-color: var(--accent)`・`color: var(--on-accent)` であること、`.style-tabs__tab:focus-visible` が `outline: 3px solid var(--fg)` のままで `contrast(--fg, --bg) >= 3`(ライト・ダーク)であることを追加する。(2) `e2e/accessibility.spec.ts` に `test('036: the selected style tab is readable in dark mode')` を追加し、ダークで `/diaries/new` を開き、`絵日記`・`テキスト日記`・`1行日記` のそれぞれを選んで `aria-selected="true"` を待ってから `expectNoSeriousViolations` を実行し、選択中のタブの `color` と `background-color` の比が 4.5 以上、選択していないタブの `background-color` と選択中のタブの `background-color` が異なることを確かめる。この axe は同じ画面の主ボタン「保存する」(`保存する` が有効になるのを待つ)も対象にする。**修正前に (1)(2) が失敗すること**(`color: #fff`、比 2.46)を確かめ、コミットメッセージに書く

### Implementation for User Story 2

- [ ] T007 [US2] `apps/web/src/styles.css` の `.style-tabs__tab[aria-selected='true']` の `color` を `var(--on-accent)` にする。ほかの宣言(枠・背景・太字)は変えない。T006 が成功することを確かめ、T006 と一緒に push する

**Checkpoint**: 選択中のタブもダークで 7.05:1 になり、すべてのストーリーの検査が成功する

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T008 quickstart.md の §1〜§3 を実行して記録する。`npm run verify` と、`npx playwright test e2e/accessibility.spec.ts`(chromium・firefox・webkit・mobile-360 のすべてのプロジェクト)が成功すること、既存のダーク・ライトの検査(023 の表紙とノート、各画面)が修正後も成功すること(US3-3、SC-005)を確かめる。差分に外部の資源(`@import`・外部の `url()`)がないことを確かめる(plan.md T1)。コードの変更がなければコミットは不要。修正が必要なら、そのタスクに戻る

---

## Dependencies & Execution Order

- **Phase 2(T001)** → 以降のすべて(`accent-contrast.test.ts` が共通の補助を使う)
- **US3(T002)** → US1・US2(色を変える前に、ライトの今の値を固定する)
- **US1**: T003 と T004 は別のファイルで並行できる([P] は T003)。どちらも T005 より前
- **US2**: T006 → T007。T005 の後(`--on-accent` を使う)
- **Polish(T008)**: すべての後

```text
T001 → T002 → (T003 ∥ T004) → T005 → T006 → T007 → T008
```

### push のまとまり

| push | コミット | 理由 |
|---|---|---|
| 1 | T001、T002 | すべて成功する |
| 2 | T003、T004、T005 | T003・T004 は失敗するテストのため、T005 と一緒に |
| 3 | T006、T007 | T006 は失敗するテストのため、T007 と一緒に |

## Parallel Example: User Story 1

```text
Task: "T003 [P] [US1] apps/web/tests/accent-contrast.test.ts に主ボタンとトークンの規則を追加"
Task: "T004 [US1] e2e/helpers/contrast.ts と e2e/accessibility.spec.ts にダークの検査を追加"
```

## Implementation Strategy

### MVP First

1. T001(共通の補助)→ T002(ライトの固定)
2. T003・T004(失敗を確かめる)→ T005(主ボタンの修正)
3. **止まって確かめる**: ダークの主ボタンの画面の axe と状態ごとの比が成功し、ライトが変わらない
4. ここまでで Issue の現象(主ボタン 2.45:1)は直る

### Incremental Delivery

5. T006 → T007(選択中のタブ)
6. T008(全体の確認)

## 受け入れ条件とタスクの対応

| 受け入れ条件・要件 | タスク |
|---|---|
| US1-1(ダークの主ボタン 4.5:1 以上)、FR-001、SC-001 | T003 (a)(b)、T004 (3)、T005 |
| US1-2(ダークの axe で主ボタンの違反 0)、FR-006、SC-002 | T004 (1)(2)、T005(日記を書く画面は T006 (2)・T007) |
| US1-3(ホバー・フォーカス・押下中も 4.5:1 以上)、FR-002 | T003 (g)、T004 (3) |
| US1-4(フォーカスの枠 3:1 以上)、FR-003 | T003 (c)、T004 (3) |
| US1-5(通常のボタンと見分けがつく)、FR-007 | T003 (d) |
| US1-6(無効は薄く表示)、FR-004 | T002 (1)(`button:disabled` の `opacity: 0.6`) |
| US2-1(選択中のタブ 4.5:1 以上)、FR-009、SC-003 | T006、T007 |
| US2-2(日記を書く画面の axe で違反 0。同じ画面の主ボタンも含む)、FR-006、SC-002 | T006 (2)、T007 |
| US2-3(選択中と選択していないタブの区別)、FR-007 | T003 (d)、T006 (2) |
| US3-1・US3-2(ライトの色が修正前と同じ)、FR-005、SC-004 | T002、T003 (b)(ライトの `--on-accent` が `#ffffff`)、T004 (3)(切り替え後のライト) |
| US3-3(既存の検査が成功)、SC-005 | T008 |
| FR-008(リンク・フォーカスの枠・未読の件数を基準以下にしない) | T003 (c)(e)(f) |
| Edge Case: 開いたままテーマを切り替える | T004 (3) |
| Edge Case: ダイアログの中の主ボタン | T003 (a)(同じ `button.primary` の規則) |
| Edge Case: 処理中で押せない | T002 (1)(無効の表示) |
| Edge Case: 文字の拡大 | T003 (b)(比は文字の大きさに依らない。3:1 の大きい文字の基準を使わない) |
