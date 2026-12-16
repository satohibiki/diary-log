---

description: "閲覧画面の「お気に入り」「編集」「削除」「共有」をアイコンにして横一列に並べる の実装タスク"
---

# Tasks: 閲覧画面の「お気に入り」「編集」「削除」「共有」をアイコンにして横一列に並べる

**Input**: Design documents from `/specs/032-detail-action-icons/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。push してよい区切りは下の「push の区切り」だけとする。見た目だけの調整(CSS)は TDD の対象外だが、E2E で配置・大きさを確かめる。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型・import の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存の追加・DDL・API・共有の型・保存形式・マイグレーション・ADR はない(research.md §7)。サーバー(`apps/server`)と共有の型(`packages/shared`)は変更しない。

## 既存テストの変更の記録(憲章 V)

plan.md「既存テストの変更」の各行を、下のタスクで**期待値を新しい見た目に置き換える(削除・無効化・緩和はしない)**。名前・役割・`aria-pressed`・注記の結び付き・失敗の表示の確認は残す。各テストのコメントとコミットメッセージに「032 FR-xxx による仕様変更」と理由を書く。

| plan.md の # | ファイル | 理由(032) | タスク |
|---|---|---|---|
| E1、E2 | `apps/web/tests/favorite-toggle.test.tsx` → `apps/web/tests/diary-actions.test.tsx` | 部品の置き換え、FR-001、FR-008、FR-011 | T005 |
| E3 | `e2e/diary-favorites.spec.ts:77` | FR-012(入れ物の変更) | T007 |

`apps/web/tests/app-shell.test.tsx`・`apps/web/tests/diary-view.test.tsx` の既存のテスト、`e2e/toolbar.spec.ts` は変えずに通す。上の一覧にない既存テストが失敗した場合は、実装を止めて plan.md に追記してから進める。

## push の区切り(品質ゲート)

pre-push フック(`.githooks/pre-push`)は `npm run verify`(vitest を含む)を実行する。E2E は pre-push では動かないため、各区切りの push の前に、その区切りで触れた E2E をローカルで実行して成功を確かめる。

| # | push する時点 | 含むタスク | 確認 |
|---|---|---|---|
| 1 | T004 のあと | T001〜T004 | `npm run verify`。T003・T004 は今のコードで通る回帰テスト。T001 は T002 で通る |
| 2 | T010 のあと | T005〜T010 | `npm run verify`、`npx playwright test e2e/diary-actions.spec.ts e2e/diary-favorites.spec.ts e2e/diary.spec.ts e2e/diary-share.spec.ts e2e/accessibility.spec.ts` |
| 3 | T013 のあと | T011〜T013 | `npm run verify`、`npx playwright test e2e/diary-actions.spec.ts e2e/toolbar.spec.ts` |
| 4 | T015 のあと | T014〜T015 | quickstart.md の全手順 |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(032 の US1〜US3)
- パスはリポジトリのルートからの相対パス
- `apps/web/tests/diary-actions.test.tsx`・`apps/web/tests/diary-view.test.tsx`・`e2e/diary-actions.spec.ts`・`apps/web/src/features/diary/DiaryActions.tsx`・`apps/web/src/styles.css` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定・DDL の追加なし。research.md §7)。

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 名前の吹き出しの Esc の処理を共有できる形にし、変えてはならない振る舞い(US3)を今のコードで先に固定する。

- [x] T001 [P] `apps/web/tests/dismissible-names.test.tsx` を新しく作り、`apps/web/src/components/use-dismissible-names.ts` の `useDismissibleNames()` を、**入れ物に付けたとき**(イベントの委譲。research.md §3.1、contracts/ui.md §4)に確かめる。テスト用に、`<div {...handlers}>` の中に `class="icon-link"` のボタン2つ(中に `<span>`)を描く部品を作る: (1) ボタン A にフォーカスして Esc → A に `data-name-dismissed`、B にはない。フォーカスは A のまま、(2) A からフォーカスが外れると A の属性が消える、(3) B の中の `<span>` にマウスを重ねて Esc → B に属性が付く。B から A へマウスを動かすと B の属性が消える(B の中の `<span>` から B へ動いただけでは消えない)、(4) Esc 以外のキーでは付かない、(5) `.icon-link` でない要素にフォーカスがあるときは何も付けない。モジュールがないため失敗することを確かめる(FR-009、WCAG 1.4.13)
- [x] T002 `apps/web/src/components/Layout.tsx` の `useDismissibleNames()` と `DISMISSED` を `apps/web/src/components/use-dismissible-names.ts` へ移して export し、ハンドラーを `onMouseOver`・`onMouseOut`・`onBlur` のイベントの委譲に改める(`event.target` から `closest('.icon-link')`、`mouseout` は `relatedTarget` がその `.icon-link` の外のときだけ記録を消す)。Esc の受け方(`document` の `keydown`)は今のまま。`Layout` は移したフックを import し、ヘッダーのリンク(または `<ul>`)に付ける。T001 と、`apps/web/tests/app-shell.test.tsx` の 014 の Esc の2件(変えずに)が通ることを確かめる
- [x] T003 [P] `apps/web/tests/diary-view.test.tsx` に組 `DiaryView actions behavior (032 US3)` を加え、**今のコードで通る回帰テスト**として振る舞いを固定する(名前と役割で探す): (1) 自分の日記で `link` 「編集する」の `href` が `/diaries/2026-11-08/edit`、(2) `window.confirm` を `vi.spyOn(...).mockReturnValue(false)` で拒むと、「削除する」を押しても `DELETE /api/v1/me/diaries/2026-11-08` を送らない、確認の文言に「削除すると元に戻せません」を含む、(3) 確認を受け入れると `DELETE` を送り、`/calendar` の画面へ移る(`renderRoutes` に `/calendar` を足す)、`DELETE` の応答を待つ間は「削除する」が `disabled`、(4) `DELETE` が失敗すると `role="alert"` が出て画面に留まる、(5) 「共有する」でダイアログが開き、ダイアログを閉じると「共有する」にフォーカスが戻る、(6) お気に入りを押すと送信中は `disabled` で、その間も「削除する」「共有する」は `disabled` でない。成功のあと `aria-pressed="true"` になりフォーカスが「お気に入り」に戻る。今のコードで通ることを確かめ、コミットメッセージに「032 の変更の前に振る舞いを固定する回帰テスト」と書く(US3-1〜US3-7、FR-014、SC-004)
- [x] T004 [P] `e2e/diary-actions.spec.ts` を新しく作り、組 `US3: behavior stays the same (032)` に**今のコードで通る回帰テスト**を書く(既存の `e2e/helpers` の `signInAs`・seed・`tabTo` を使う): (1) キーボードだけで、`tabTo(page, 'お気に入り', 'button')` → Enter で `aria-pressed="true"`、Space で `"false"`、(2) `tabTo(page, '編集する', 'link')` → Enter で編集画面(`/diaries/<date>/edit`)、(3) 閲覧画面に戻り `tabTo(page, '削除する', 'button')` → Enter で確認(`page.once('dialog', d => d.dismiss())`)、日記が残る。もう一度 Enter で受け入れ(`accept`)、カレンダーへ移り、日記の閲覧画面が 404 になる、(4) `tabTo(page, '共有する', 'button')` → Enter でダイアログ、閉じると「共有する」にフォーカス。今のコードで通ることを確かめる(US3-5〜US3-8、SC-004、SC-006)

**Checkpoint**: push 1。

---

## Phase 3: User Story 1 - 4つの操作がアイコンで横一列に並ぶ (Priority: P1) 🎯 MVP

**Goal**: 自分の日記の閲覧画面で、日記のページの下に星・ペン・ごみ箱・共有のアイコンが左寄せで1行に並び、公開中の注記は列の下に出る

**Independent Test**: A で自分の日記の閲覧画面を 360px 幅とデスクトップ幅で開き、4つが文字なしのアイコンで指定の順に1行に並び、横スクロールがないことを確かめる

### Tests for User Story 1 ⚠️

- [x] T005 [US1] `apps/web/tests/favorite-toggle.test.tsx` を `git mv` で `apps/web/tests/diary-actions.test.tsx` に改め、plan.md E1・E2 のとおり置き換える(コメントに理由): `FavoriteToggle` → `DiaryActions`(`apps/web/src/features/diary/DiaryActions.tsx`、引数 `onChange` → `onFavoriteChange`。contracts/ui.md §1)。加える・置き換える確認: (1) 星のボタンの名前は状態によらず「お気に入り」、`aria-pressed` が `false` / `true`、`title`・`aria-label` がない、`.icon-link__name` の文字が「お気に入り」で、ボタンの `textContent` も「お気に入り」だけ(☆ / ★ の文字がない)、(2) ボタンの中の `svg` が `aria-hidden="true"`・`focusable="false"`、`fill` が未登録で `none`、登録済みで `currentColor`(形で区別。FR-011)、(3) `children` に渡したボタン2つが、`.diary-actions__row` の中で星の後ろに、渡した順で並ぶ、(4) 公開中の注記は `.diary-actions__row` の**外**(後ろ)にあり、星の `aria-describedby` が注記の id。非公開では注記も `aria-describedby` もない(既存の確認は残す)、(5) 切り替えの失敗の `role="alert"` は `.diary-actions__row` の外(後ろ)にあり、星の形・`aria-pressed` は変わらない。送信・`disabled`・キーボード・失敗の既存のテストは引数の名前だけを直して残す。`FavoriteStar` の組は変えない。部品がないため失敗することを確かめる(US1-1、US1-5、US1-6、US2-5、US3-1〜US3-4、FR-001、FR-002、FR-008、FR-011、FR-012)
- [x] T006 [US1] `apps/web/tests/diary-view.test.tsx` に組 `DiaryView actions row (032 US1)` を加える: (1) 自分の絵日記で、`.diary-actions__row` の中のボタン・リンクが順に `button` 「お気に入り」、`link` 「編集する」、`button` 「削除する」、`button` 「共有する」の4つだけ(`within(row).getAllByRole(...)` と DOM の順)、(2) 4つとも class `icon-link` を持ち、中の `svg` が `aria-hidden="true"`・`focusable="false"`、`.icon-link__name` の文字が名前と同じで、`title`・`aria-label` がない、(3) 編集の `link` が `.icon-link`(下線付きの文字リンクの class ではない。FR-004)、(4) 1行日記(`style: 'line'`)と文章の日記でも同じ4つ(US1-8)、(5) 他人の日記(`bobby`)では「お気に入り」「編集する」「削除する」「共有する」の `button`・`link` がどれもなく、`.diary-actions` もない(US1-7、FR-013、SC-005)、(6) 日記の読み込みが 404 の自分の日付では `.diary-actions` がなく「この日の日記を書く」が出る(FR-013、FR-015)。既存の組(`DiaryView share button`・`DiaryView favorite`)は変えずに残す。失敗を確かめる(US1-1、US1-7、US1-8、FR-001〜FR-005、FR-013)
- [x] T007 [US1] `e2e/diary-actions.spec.ts` に組 `US1: one row of icons (032)` を加え、`e2e/diary-favorites.spec.ts:77` を plan.md E3 のとおり置き換える(`.favorite-toggle` → `.diary-actions`、コメントに理由): (1) デスクトップ幅で、4つ(`getByRole` で名前を指定)の中心の y が同じで、x が お気に入り < 編集する < 削除する < 共有する、`お気に入り` の左端が日記のページ(`.diary-page`)の左端とそろう(±2px)、名前の文字が見えない(`.icon-link__name` の幅 ≤ 1px)、(2) 幅 360px で、4つの中心の y が同じ、各 `boundingBox` が 44 × 44 以上、隣どうしが重ならない(右端 ≤ 次の左端)、`.diary-actions__row` の高さ ≤ 60px(SC-002。research.md §5)、横スクロールなし(`expectNoHorizontalScroll`)、(3) 360px でルートの文字を 200%(`document.documentElement.style.fontSize = '200%'`。`toolbar.spec.ts` と同じ方法)にしても (2) と同じ、(4) 公開の A で、注記が `.diary-actions__row` の下(注記の上端 ≥ 列の下端)に見え、非公開では注記がない(US1-5、US1-6)、(5) 1行日記でも 4つが1行(US1-8)、(6) 承認済みフォロワー B で A の日記を開くと4つがどれもない(US1-7、SC-005)、(7) 星を押すと星の `svg` の `fill` が `currentColor` に、もう一度で `none` に変わる(US3-1、US3-2)、(8) 公開・非公開それぞれで axe の重大な違反がない(`expectNoSeriousViolations`。SC-003)。失敗を確かめる(US1-1〜US1-8、FR-005〜FR-007、SC-001、SC-002、SC-005)

### Implementation for User Story 1

- [x] T008 [US1] アイコンと列の部品を実装する: (a) `apps/web/src/components/icons.tsx` の `Icon` に `filled?: boolean`(`fill={filled ? 'currentColor' : 'none'}`)を加え、`StarIcon` を `({ filled = false }: { filled?: boolean })` にする(ヘッダーの `<Icon />` は変わらない)。`TrashIcon`(ふた・取っ手・本体・縦線2本)と `ShareIcon`(上が開いた箱 + 上向きの矢印)を、このリポジトリで新しく描いて加える(`style` 属性なし。research.md §2)、(b) `apps/web/src/features/diary/DiaryActions.tsx` を contracts/ui.md §1 のとおり作る。`FavoriteToggle.tsx` の処理(`useAction`・`pressedRef`・フォーカスの戻し・`useId` の注記・`ErrorMessage`)をそのまま移し、ボタンの中身を `<StarIcon filled={favorite} /><span className="icon-link__name">お気に入り</span>`、class `icon-link` にする。注記の class は `diary-actions__note`、(c) `apps/web/src/features/diary/FavoriteToggle.tsx` を削除する、(d) `apps/web/src/features/diary/DiaryView.tsx` の `<FavoriteToggle>` と `<p className="diary-actions">` を、contracts/ui.md §2 の `<DiaryActions>` と `children`(`PenIcon` の `Link`、`TrashIcon` の削除、`ShareIcon` の共有。`shareButtonRef`・`remove`・`setSharing` は今のまま)に置き換える。表示の条件 `diary?.author.handle === me.handle` は今のまま1か所。T003・T005・T006 が通ることを確かめる(FR-001〜FR-005、FR-008、FR-010〜FR-014、FR-016)
- [x] T009 [US1] `apps/web/src/styles.css` を contracts/ui.md §5 のとおり変える(見た目のみ): `.diary-actions`(縦に積む入れ物、`margin: 0.5rem 0`)、`.diary-actions__row`(`display: flex; flex-wrap: nowrap; gap: 0.5rem; align-items: center; justify-content: flex-start`)、`button.icon-link`(`padding: 0; border-inline: 0; border-radius: 0; background: none`)、`.diary-actions__note`(`margin: 0; font-size: 0.875rem`)、`@media (forced-colors: active) { .icon-link:disabled { color: GrayText; } }`。使われなくなった `.favorite-toggle`・`.favorite-toggle__note`・旧 `.diary-actions` の規則を削除する。ヘッダーの `.icon-link` の見た目が変わらないこと(`e2e/toolbar.spec.ts` の US3 の組)と、T004・T007 が通ることを確かめる(FR-002、FR-005〜FR-007、Edge Cases の強制カラー)
- [x] T010 [US1] 残りの既存の単体・E2E を実行し、plan.md の一覧にない失敗がないことを確かめる: `npm run verify`、`npx playwright test e2e/diary-actions.spec.ts e2e/diary-favorites.spec.ts e2e/diary.spec.ts e2e/diary-share.spec.ts e2e/accessibility.spec.ts e2e/my-notebook.spec.ts e2e/my-notebook-today.spec.ts e2e/diary-tags-search.spec.ts e2e/toolbar.spec.ts`。失敗があれば止めて plan.md に追記する。コードの変更がなければコミットしない(push 2 の確認を兼ねる)

**Checkpoint**: push 2。US1 と、US3 の振る舞いがそろった MVP。

---

## Phase 4: User Story 2 - アイコンの名前が分かる (Priority: P1)

**Goal**: マウスを重ねる・キーボードで選ぶと名前の吹き出しが出て、Esc で消せ、画面からはみ出さない

**Independent Test**: 閲覧画面で各アイコンにマウスを重ねる・Tab で選ぶと名前が出ること、Esc で消せること、360px・200% でも吹き出しが画面に収まることを確かめる

### Tests for User Story 2 ⚠️

- [x] T011 [US2] `apps/web/tests/diary-actions.test.tsx` に組 `DiaryActions names (032 US2)` を加える(`app-shell.test.tsx` の 014 の Esc の2件と同じ書き方): (1) `children` のボタン(「削除する」役)にフォーカスして Esc → そのボタンに `data-name-dismissed`、フォーカスは移らない、フォーカスが外れると消える、(2) `children` のボタン(「共有する」役)の `.icon-link__name` にマウスを重ねて Esc → そのボタンに `data-name-dismissed`、マウスが離れると消える、(3) 星のボタンでも (1) と同じ、(4) `userEvent.tab()` で 星 → `children` の順にフォーカスが移る。`DiaryActions` が列にハンドラーを付けていないため (1)〜(3) が失敗することを確かめる(US2-2、US2-3、FR-009、FR-010)
- [x] T012 [US2] `e2e/diary-actions.spec.ts` に組 `US2: names of the icons (032)` を加える(`toolbar.spec.ts` の `expectNameShown`・`expectNameHidden` と同じ測り方): (1) 4つのそれぞれにマウスを重ねると、その `.icon-link__name` が見え(幅 > 10px)文字が「お気に入り」「編集する」「削除する」「共有する」、吹き出しの上へマウスを動かしても見えたまま、Esc で見えなくなる(US2-1、US2-3)、(2) ヘッダーから `Tab`(WebKit は `Alt+Tab`。`tabTo` と同じ規則)で進めると、本文の中で 星 → ペン → ごみ箱 → 共有 の順にフォーカスが移り、フォーカス中のアイコンの吹き出しが見える。Esc で見えなくなり、`document.activeElement` は同じアイコン(US2-2、US2-3)、(3) 360px 幅で、「お気に入り」と「共有する」にマウスを重ねたとき、吹き出しの左端 ≥ 0 かつ右端 ≤ 360、横スクロールなし。ルートの文字 200% でも同じ(Edge Cases「画面の端」)、(4) 吹き出しを出したまま、隣のアイコンを `click()` できる(US3 の結果になる。Edge Cases「重なり」)、(5) 4つの `getByRole` の名前と役割(`button`×3・`link`×1)、星の `aria-describedby` の先の文が公開中の注記(US2-4、US2-5)。失敗を確かめる(SC-003)

### Implementation for User Story 2

- [x] T013 [US2] `apps/web/src/features/diary/DiaryActions.tsx` で `useDismissibleNames()`(T002)を呼び、返るハンドラーを `.diary-actions__row` に付ける。`apps/web/src/styles.css` に `.diary-actions .icon-link__name { inset-inline-start: 0; inset-inline-end: auto; }`(吹き出しを左端にそろえる。research.md §4)を加える(表示・非表示の規則は既存の `.icon-link__name` を使い、重複させない)。T011・T012 と、`app-shell.test.tsx`・`e2e/toolbar.spec.ts` のヘッダーの吹き出しのテストが通ることを確かめる(FR-009)

**Checkpoint**: push 3。

---

## Phase 5: User Story 3 - 各操作の振る舞いは今のまま (Priority: P1)

**Goal**: アイコンになった後も、お気に入り・編集・削除・共有の振る舞いが今と同じ

**Independent Test**: 各アイコンを押して、001・006・010 の既存の受け入れ条件と同じ結果になることを確かめる

US3 の受け入れ条件は、Phase 2 の回帰テスト(T003・T004)で変更の前に固定し、T005(010 の既存の単体テストの移行)・T007 (7)(星の形)で見た目の変化を確かめる。追加の実装タスクはない。Phase 3 の T008・T009 のあとに T003・T004 が変えずに通ることが、このストーリーの完了の条件である(T010 で確かめる)。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T014 [P] 手で quickstart.md の §3・§4 を行う(VoiceOver などの読み上げ、強制カラーのエミュレーション、変更前との縦の長さの比較(SC-002)、Network に外部のオリジンへの要求がないこと)。気づいたことがあれば、該当するストーリーのテストを足してから直す
- [x] T015 全体の品質ゲートを実行する: `npm run verify`(typecheck・lint・test・audit・secrets)と `npx playwright test`(全件)。すべて成功を確かめてから push 4。`git grep -n "FavoriteToggle\|favorite-toggle"` で、移行の残り(コメント・class 名・import)がないことを確かめる(既存の spec・plan などの文書の中の言及は残してよい)

---

## Dependencies & Execution Order

- **Phase 2**: 最初に行う。T001 → T002。T003・T004 は [P] で T001・T002 と並行できる(別のファイル)
- **US1(Phase 3)**: Phase 2 のあと。T005 → T006 → T007 → T008 → T009 → T010(テスト・実装とも同じファイルを触るため番号順)
- **US2(Phase 4)**: T002・T008 のあと。T011 → T012 → T013
- **US3(Phase 5)**: 実装タスクなし。T003・T004 は Phase 2、確認は T010
- **Polish(Phase 6)**: すべてのあと。T014 は T013 のあとならいつでも

## Parallel Example

```text
# Phase 2: 別のファイルなので並行できる
T001 apps/web/tests/dismissible-names.test.tsx
T003 apps/web/tests/diary-view.test.tsx
T004 e2e/diary-actions.spec.ts
```

US1・US2 の中のタスクは同じファイル(`diary-actions.test.tsx`・`diary-view.test.tsx`・`e2e/diary-actions.spec.ts`・`DiaryActions.tsx`・`styles.css`)を触るため、番号順に1つずつ行う。

## Implementation Strategy

1. Phase 2 で、振る舞いを回帰テストで固定し、Esc の処理を共有できる形にしてから push 1
2. MVP: Phase 3(US1)。4つがアイコンで1行に並び、振る舞いは変わらない(US3 の回帰テストが通る)。push 2。名前は読み上げでは分かり、吹き出しも既存の CSS で出るが、Esc で消す・左端そろえは US2 で入る
3. Phase 4(US2)で、閲覧画面の吹き出しを Esc で消せ、画面からはみ出さないようにして push 3
4. Phase 6 で手の確認と全体の品質ゲートのあと push 4

## 受け入れ条件との対応(spec.md のすべての受け入れ条件・FR・SC)

| spec | タスク |
|---|---|
| US1-1 | T005 (1)(3)、T006 (1)(2)、T007 (1) |
| US1-2 | T007 (2) |
| US1-3 | T007 (3) |
| US1-4 | T007 (2)(3) |
| US1-5 | T005 (4)、T007 (4) |
| US1-6 | T005 (4)、T007 (4) |
| US1-7 | T006 (5)、T007 (6) |
| US1-8 | T006 (4)、T007 (5) |
| US2-1 | T012 (1) |
| US2-2 | T011 (4)、T012 (2) |
| US2-3 | T011 (1)〜(3)、T012 (1)(2) |
| US2-4 | T005 (1)、T006 (2)、T012 (5) |
| US2-5 | T005 (4)、T012 (5) |
| US3-1 | T003 (6)、T004 (1)、T005 (2)、T007 (7) |
| US3-2 | T004 (1)、T007 (7) |
| US3-3 | T003 (6)、T005(既存の送信中・フォーカスのテストを移す) |
| US3-4 | T005 (5)、既存 `e2e/diary-favorites.spec.ts`(T007 で E3 を置き換え) |
| US3-5 | T003 (1)、T004 (2) |
| US3-6 | T003 (2)(3)、T004 (3) |
| US3-7 | T003 (5)、T004 (4) |
| US3-8 | T004 (1)〜(4) |
| Edge Cases(読み込めない・日記がない日) | T006 (6) |
| Edge Cases(削除の送信中・失敗) | T003 (3)(4) |
| Edge Cases(お気に入りの送信中に他を押す) | T003 (6) |
| Edge Cases(共有のダイアログ) | T003 (5)、既存 `e2e/diary-share.spec.ts` |
| Edge Cases(吹き出しが画面の端) | T012 (3) |
| Edge Cases(吹き出しの重なり) | T012 (1)(4) |
| Edge Cases(強制カラー) | T009、T014 |
| FR-001 | T005 (1)、T006 (1)(2)、T007 (1) |
| FR-002 | T005 (2)、T006 (2)、T008 (a)、T009 |
| FR-003 | T006 (2)、T008 (a)、T014 |
| FR-004 | T006 (3) |
| FR-005 | T006 (1)、T007 (1)、T011 (4)、T012 (2) |
| FR-006 | T007 (2)(3) |
| FR-007 | T007 (2)(3)、T012 (3) |
| FR-008 | T005 (1)、T006 (2) |
| FR-009 | T001、T011、T012 (1)〜(4) |
| FR-010 | T004、T006 (1)、T012 (2)(5) |
| FR-011 | T005 (2)、T007 (7) |
| FR-012 | T005 (4)、T007 (4)、T012 (5) |
| FR-013 | T006 (5)(6)、T007 (6) |
| FR-014 | T003、T004 |
| FR-015 | T006 (6)、T010(既存の閲覧画面のテストを変えずに通す) |
| FR-016 | T008 (a)、T014(Network)、既存の CSP の E2E(T015) |
| FR-017 | plan.md(保存・送信の変更なし)、T014 |
| SC-001 | T007 (1)〜(3) |
| SC-002 | T007 (2)、T014 |
| SC-003 | T007 (8)、T012 (5)、既存 `e2e/accessibility.spec.ts`(T010) |
| SC-004 | T003、T004、T010 |
| SC-005 | T006 (5)、T007 (6) |
| SC-006 | T004 |
