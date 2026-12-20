---

description: "自分のノートの日記のページに4つの操作のアイコンを置き、「コメントを見る」をアイコンと件数だけにする の実装タスク"
---

# Tasks: 自分のノートの日記のページに「お気に入り」「編集」「削除」「共有」のアイコンを置き、「コメントを見る」をアイコンと件数だけにする

**Input**: Design documents from `/specs/039-notebook-page-actions/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。push してよい区切りは下の「push の区切り」だけとする。見た目だけの調整(CSS)は TDD の対象外だが、先に書いた E2E で配置・大きさを確かめる。

**Organization**: 共通の部品(Phase 2)→ 全一覧のコメントのリンク(Phase 3)→ 自分のノートの4つのアイコン(Phase 4)→ 仕上げ(Phase 5)。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型・import の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存の追加・DDL・API・共有の型・保存形式・マイグレーション・ADR はない(research.md §11)。サーバー(`apps/server`)と共有の型(`packages/shared`)は変更しない。

## 既存テストの変更の記録(憲章 V)

research.md §12 の各行を、下のタスクで**見える文字の期待値だけを「件数だけ」に置き換える(削除・無効化・緩和はしない)**。名前(`aria-label`)・移動先・件数の確認は残す。各テストのコメントとコミットメッセージに「039 FR-022 による仕様変更」と理由を書く。

| research.md の # | ファイル | タスク |
|---|---|---|
| E1 | `apps/web/tests/card-reactions.test.tsx:33-50` | T007 |
| E2 | `apps/web/tests/favorites-page.test.tsx:48` | T007 |
| E3 | `apps/web/tests/new-reactions-page.test.tsx:41` | T007 |
| E4 | `apps/web/tests/social.test.tsx:156, 272, 441` | T007 |
| E5 | `e2e/diary-card-reactions.spec.ts:162, 166, 177, 216, 243` | T008 |

`apps/web/tests/diary-view.test.tsx`(032 の回帰テストを含む)、`e2e/diary-actions.spec.ts`、`e2e/diary-favorites.spec.ts`、`apps/web/tests/privacy.test.tsx` は**変えずに**通す。上の一覧にない既存テストが失敗した場合は、実装を止めて plan.md・research.md §12 に追記してから進める。

## push の区切り(品質ゲート)

pre-push フック(`.githooks/pre-push`)は `npm run verify`(vitest を含む)を実行する。E2E は pre-push では動かないため、各区切りの push の前に、その区切りで触れた E2E をローカルで実行して成功を確かめる。

| # | push する時点 | 含むタスク | 確認 |
|---|---|---|---|
| 1 | T006 のあと | T001〜T006 | `npm run verify`、`npx playwright test e2e/diary-actions.spec.ts e2e/diary-favorites.spec.ts e2e/diary-share.spec.ts e2e/diary.spec.ts` |
| 2 | T009 のあと | T007〜T009 | `npm run verify`、`npx playwright test e2e/diary-card-reactions.spec.ts e2e/list-likes.spec.ts e2e/calendar-friends.spec.ts e2e/diary-reactions.spec.ts e2e/my-notebook.spec.ts e2e/notebook.spec.ts` |
| 3 | T015 のあと | T010〜T015 | `npm run verify`、`npx playwright test e2e/my-notebook-actions.spec.ts e2e/my-notebook.spec.ts e2e/my-notebook-today.spec.ts e2e/notebook.spec.ts e2e/accessibility.spec.ts` |
| 4 | T016 のあと | T016 | quickstart.md の全手順 |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(039 の US1〜US4)
- パスはリポジトリのルートからの相対パス
- `apps/web/tests/notebook.test.tsx`・`e2e/my-notebook-actions.spec.ts`・`apps/web/src/features/notebook/Notebook.tsx`・`apps/web/src/styles.css` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

該当なし(依存・設定・DDL の追加なし。research.md §11)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: ノートの状態の移り変わり、スワイプの除外、閲覧画面と共有する4つの操作の部品を先に作る。閲覧画面の見た目・振る舞いは変えない。

**⚠️ CRITICAL**: Phase 3・4 はこの Phase の完了後に始める。

- [x] T001 [P] [US4] `apps/web/tests/notebook-state.test.ts` に組 `favoriteChanged / diaryRemoved (039)` を加える(data-model.md §2)。`favoriteChanged`: (1) 一致する日付の `favorite` だけが変わり、ほかの日記は同じ参照、(2) 一致しなければ内容が変わらない、(3) `index`・`turn`・`seq` を変えない。`diaryRemoved`: data-model.md §2 の表の**各行**を1件ずつ(`i === -1`、表示中より前を消す → `index - 1`、後ろ → 変えない、表示中で次が読み込み済み → 同じ `index` で次の日記、表示中が最後で `newer: 'more'` → 同じ `index`(仮のページ)、`newer: 'end'` で前がある → `index - 1`、最後の1件で `older: 'more'` → `-1`、0件で両端 `end` かつ `todayDate` あり → 今日のページ(`sheetAt` が `'today'`)、`todayDate` なし → `-1`)。あわせて `turn` が `null` になること、`latestDate` が消した日付なら残りの最後の日付(なければ `null`)になること、今日の日記を消すと `hasTodayPage` が真になること。関数がないため失敗することを確かめる(FR-010、FR-012、FR-015、SC-006)
- [x] T002 [US4] `apps/web/src/features/notebook/notebook-state.ts` に `favoriteChanged(s, date, favorite)` と `diaryRemoved(s, date)` を export する(contracts/ui.md §8、data-model.md §2。JSDoc に 039 と規則の要約)。T001 が通ることを確かめる
- [x] T003 [P] [US4] `apps/web/tests/notebook-input.test.ts` に `startsInDialog` のテストを加える: (1) `<dialog>` の中のボタン・文字の要素 → true、(2) `<dialog>` の外の要素 → false、(3) `null`・`Element` でない対象 → false。関数がないため失敗することを確かめる(research.md §10)
- [x] T004 [US4] `apps/web/src/features/notebook/input.ts` に `startsInDialog(target)` を export し、`apps/web/src/features/notebook/Notebook.tsx` の `onPointerDown` で `startsOnTodayControl` の判定と並べて、真ならスワイプを始めない(`startRef.current = null; return;`)。T003 と既存の `notebook.test.tsx`・`notebook-input.test.ts` が通ることを確かめる
- [x] T005 [P] [US3] [US4] テストを書く: (a) `apps/web/tests/diary-actions.test.tsx` に `target` の組を加える — `target="ありすさんの2026年12月20日(日)の日記"` を渡すと、ボタンの名前が `お気に入り(ありすさんの2026年12月20日(日)の日記)` になり、`.icon-link__name` の文字は「お気に入り」のまま。`target` なしでは名前が「お気に入り」(032 のまま)。(b) 新規 `apps/web/tests/own-diary-actions.test.tsx` で `OwnDiaryActions`(contracts/ui.md §5)を確かめる(`mockFetch`・`signedIn` を使う): (1) 子の順が お気に入り・編集する・削除する・共有する で、`target` ありの名前が「編集する(T)」「削除する(T)」「共有する(T)」、なしは 032 のまま、(2) 編集のリンクの `href` が `/diaries/<date>/edit`、(3) `window.confirm` を拒むと `DELETE` を送らず `onDeleted` を呼ばない。確認の文言が閲覧画面と同じ(`〜の絵日記を削除しますか? 削除すると元に戻せません。`)、(4) 受け入れると `DELETE /api/v1/me/diaries/<date>` を送り、成功の後に `onDeleted` を1回呼ぶ。送信中は「削除する」が `disabled`、(5) `DELETE` が失敗すると `role="alert"` が出て `onDeleted` を呼ばない、(6) お気に入りを押すと成功の応答の後に `onFavoriteChange(true)` を呼ぶ(失敗では呼ばない)、(7) 「共有する」でダイアログが開き、閉じると「共有する」にフォーカスが戻る、(8) `visibility="public"` で注記が出て、お気に入りのボタンの `aria-describedby` が注記を指す。`private` では出ない。部品・prop がないため失敗することを確かめる(FR-008、FR-010〜FR-014、US3-4、US4-1〜US4-9)
- [x] T006 [US3] [US4] `apps/web/src/features/diary/DiaryActions.tsx` に `target?: string` を足し(contracts/ui.md §4)、新規 `apps/web/src/features/diary/OwnDiaryActions.tsx` を作る(contracts/ui.md §5。`DiaryView.tsx` の編集・削除・共有・`ShareDialog`・削除の失敗の表示をそのまま移し、削除の後は `onDeleted`)。`apps/web/src/features/diary/DiaryView.tsx` は `OwnDiaryActions` を使う形に改める(`target` なし、`onDeleted` で `/calendar` へ `replace`。contracts/ui.md §6)。T005 と、**変えていない** `apps/web/tests/diary-view.test.tsx` が通ることを確かめる。コミットメッセージに「032 の閲覧画面の振る舞いは変えない(部品の切り出し)」と書く

**Checkpoint**: push の区切り 1。閲覧画面は 032 のまま動く。

---

## Phase 3: User Story 3(一部)- コメントのリンクを全一覧で吹き出しと件数だけにする (Priority: P1)

**Goal**: 全一覧の「コメントを見る」から見える文字を外し、吹き出しと件数だけにする。名前・移動先・件数は変えず、マウス・キーボードで名前の吹き出しを出す(FR-022〜FR-026、US3-5・US3-6、SC-007)。あわせて `CardReactions` に `actions` の差し込み口を用意する。

**Independent Test**: 任意の一覧(自分・他人のノート、お気に入り、検索、新しい反応、カレンダーのみんなの日記)で、コメントのリンクが吹き出しと件数だけで、名前が「コメントを見る N件(〇〇さんの〇月〇日の日記)」、マウス・Tab で「コメントを見る」の吹き出しが出て Esc で消えることを確かめる。

- [x] T007 [US3] 単体テストを書く: (a) 既存テストの期待値の置き換え E1〜E4(上の表。`textContent` は `.icon-link__name` を除いた見える文字で比べるか、件数の要素の文字で比べる。contracts/ui.md §1)、(b) `apps/web/tests/card-reactions.test.tsx` に追加: (1) リンクに `icon-link` の class があり、`.icon-link__name` の文字が「コメントを見る」、(2) リンクにフォーカスして Esc を押すと、リンクに `data-name-dismissed` が付き、フォーカスは移らない(`useDismissibleNames` が行に付いている)、(3) `actions` を渡すと、行の子の順が「いいね」→ リンク → `actions` の要素、(4) `actions` を渡さないと子は2つだけ。今のコードで (a)・(b)(1)〜(3) が失敗することを確かめる(FR-022〜FR-025、US3-5・US3-6、SC-007)
- [x] T008 [P] [US3] `e2e/diary-card-reactions.spec.ts` の E5 を置き換え、組 `039: icon-only comment link` を加える: (1) 自分のノート・他人のノート・お気に入りの一覧のそれぞれで、リンクの見える文字が件数だけ(`toHaveText('N')`)で、名前が `コメントを見る N件(…)`、(2) マウスを重ねると「コメントを見る」の吹き出しが見え、`page.keyboard.press('Escape')` で消える。Tab で選んでも出る、(3) リンクの `boundingBox` が 44px × 44px 以上、(4) 360px 幅で横スクロールなし。今のコードで失敗することを確かめる(FR-022〜FR-025、SC-007)
- [x] T009 [US3] 実装: `apps/web/src/features/reactions/CommentLink.tsx` を contracts/ui.md §1 のとおりに(`aria-label` は変えない)。`apps/web/src/features/reactions/CardReactions.tsx` で `diaryTarget` を export し、行に `useDismissibleNames()` のハンドラーを付け、`actions?: ReactNode` を `CommentLink` の後ろに描く(contracts/ui.md §2)。`apps/web/src/features/social/DiaryListItem.tsx` に `actions?: ReactNode` を足して渡す(contracts/ui.md §3)。`apps/web/src/styles.css` に `.comment-link` と、その吹き出しを左端にそろえる規則を足す(contracts/ui.md §10)。コメントの文(020 の「吹き出し・『コメントを見る』・件数の順」)を 039 に合わせて直す。`PrivacyPage.tsx` は変えない(research.md §4)。T007・T008 と、`privacy.test.tsx`・`notebook.test.tsx`・`notebook-today.test.tsx`・`diary-view.test.tsx` が通ることを確かめる

**Checkpoint**: push の区切り 2。全一覧のコメントのリンクがアイコンと件数だけになる。ノートにはまだ4つのアイコンはない。

---

## Phase 4: User Story 1・2・4・3(残り)- 自分のノートの日記のページに4つの操作を置く (Priority: P1) 🎯 MVP

**Goal**: 自分のノートの日記のページだけに、コメントのリンクの右へ4つのアイコンを並べ、閲覧画面と同じ振る舞いで操作でき、削除してもノートに留まる。他人のノートには出さない。

**Independent Test**: A の自分のノートで、1月2日のページに「いいね」→ コメントのリンク → 星・ペン・ごみ箱・共有が1行に並び、各操作が閲覧画面と同じ結果になり、削除後に 1月3日のページが出ること。B が A のノートを開くと4つが出ないこと。

### Tests for Phase 4 ⚠️

- [x] T010 [US1] [US2] `apps/web/tests/notebook.test.tsx` に組 `Notebook own page actions (039 US1・US2)` を加える(`UserPage` 経由で描き、`me` は既存のヘルパーで設定する): (1) 自分のノートの日記のページで、`.card-reactions` の子の順が「いいね」の件数 → コメントのリンク → お気に入り・編集する・削除する・共有する(名前は `(〇〇さんの〇月〇日(曜)の日記)` を含む)、(2) 1行日記のページにも出る、(3) 表紙・裏表紙・今日のページには4つの名前の要素が 0、(4) 他人のノート(`own` でない)では4つの名前の要素が 0 で、「いいね」のボタンとコメントのリンクは今のまま、(5) `me.visibility` が `public` なら注記が出て、お気に入りの `aria-describedby` が指す。`private` なら出ない。今のコードで (1)(2)(5) が失敗することを確かめる(FR-001、FR-002、FR-006、FR-008、FR-010、FR-016、US1-1・US1-6〜US1-8、US2-1〜US2-3、SC-003)
- [x] T011 [US4] `apps/web/tests/notebook.test.tsx` に組 `Notebook own page action behavior (039 US4)` を加える(1月1日・2日・3日の自分のノート、`window.confirm` は `vi.spyOn`): (1) 1月2日で星を押す → `PUT /api/v1/me/diaries/2026-01-02/favorite` の成功の後に、星のボタンが `aria-pressed="true"` になり、見出しの表示専用の星(`img` 「お気に入り」)も出る。もう一度で両方戻る。失敗では両方変わらず `role="alert"`、(2) 星の応答を保留したまま「次のページ」でめくり、応答を返す → 1月3日のページの星は変わらず、「前のページ」で戻ると 1月2日が登録済み(FR-015)、(3) ごみ箱で確認を拒む → `DELETE` を送らない、(4) 受け入れる → `DELETE /api/v1/me/diaries/2026-01-02` の成功の後、ノートに留まり 1月3日のページが出て、URL の `date` が `2026-01-03`、フォーカスがノートの領域(`role="region"`)にある、(5) 最新の 1月3日を消す → 1月2日のページ、(6) `DELETE` の失敗 → ページは残り `role="alert"`、(7) 共有 → ダイアログが開き、閉じると共有のボタンにフォーカスが戻る、(8) ペン → 編集画面(`/diaries/2026-01-02/edit`)へ移る。今のコードで失敗することを確かめる(FR-010〜FR-015、US4-1〜US4-9、SC-001、SC-005、SC-006)
- [x] T012 [US1] [US2] [US3] 新規 `e2e/my-notebook-actions.spec.ts` を作り、組 `US1・US2・US3: placement and names (039)` を書く(`e2e/my-notebook.spec.ts` と同じく `seedUser`・`seedTextDiaries`・`seedFollow`・`signInAs`・`tabTo`・AxeBuilder を使う): (1) デスクトップ幅で、「いいね」の件数・コメントのリンク・4つのアイコンの `boundingBox().y` がそろう(1行)、順が左から同じ、(2) 360px 幅でも1行(SC-008)で横スクロールなし、(3) ルートの文字 200% で、4つのアイコンの `y` が互いに同じ(まとまりの途中で折り返さない)で、横スクロールなし、要素が重ならない、(4) 4つのアイコンが各 44px 以上で、隣同士・コメントのリンクと重ならない、(5) マウスを重ねる・Tab で選ぶと名前の吹き出し、Esc で消えてフォーカスは移らない、Tab の順が コメントのリンク → お気に入り → 編集 → 削除 → 共有、(6) 公開中は注記が見える、(7) B が A のノート・みんなの日記を開くと4つが 0、(8) axe で重大な違反 0(ページと 360px)。今のコードで失敗することを確かめる(FR-001〜FR-009、FR-016、US1-1〜US1-6、US2-1〜US2-3、US3-1〜US3-4、SC-002〜SC-004、SC-008)
- [x] T013 [US4] `e2e/my-notebook-actions.spec.ts` に組 `US4: behavior from the notebook (039)` を加える: (1) キーボードだけで、`tabTo` でお気に入り → Enter で `aria-pressed="true"` と見出しの星、Space で戻る、(2) ペン → Enter で編集画面、(3) ノートに戻り、ごみ箱 → Enter で確認を `dismiss` → 日記が残る。もう一度で `accept` → ノートに留まり次の日記のページ、URL の `date` が次の日付、`page.goBack()` で消した日付の画面に戻らない、(4) 最新の日記を消す → 前の日記、(5) 共有 → Enter でダイアログ、閉じると共有のアイコンにフォーカス、(6) 動きを減らさない設定で「次のページ」を押した直後にごみ箱を押して確認を受け入れる → 消えるのは押したときに表示されていた日記だけ。今のコードで失敗することを確かめる(US4-1〜US4-10、FR-015、SC-001、SC-005、SC-006)

### Implementation for Phase 4

- [x] T014 [US1] [US2] [US4] `apps/web/src/features/notebook/Notebook.tsx` に `visibility: Visibility` の prop を足し、`apps/web/src/features/social/UserPage.tsx` から `me.visibility` を渡す。日記のページの `DiaryListItem` に、`own` のときだけ `actions={<OwnDiaryActions diary={sheet} visibility={visibility} target={diaryTarget(sheet)} onFavoriteChange={favoriteFor(sheet.date)} onDeleted={removedFor(sheet.date)} />}` を渡す(contracts/ui.md §7)。`favoriteFor`・`removedFor` は `likeFor` と同じく `useCallback` で、`favoriteChanged`・`diaryRemoved` を `update` で呼ぶ。`removedFor` は `interactedRef.current = true` とし、ノートの領域(`tabIndex={-1}` を足す)へフォーカスを移す。T010・T011 と既存の `notebook.test.tsx`・`notebook-today.test.tsx`・`notebook-covers.test.tsx`・`social.test.tsx` が通ることを確かめる
- [x] T015 [US1] `apps/web/src/styles.css` に contracts/ui.md §10 の `.card-reactions .diary-actions`(`display: contents`)、`.card-reactions .diary-actions__row`(`gap: 0.25rem`)、注記と失敗の `flex-basis: 100%` を足す(見た目の調整。TDD 対象外)。360px で1行に収まらない場合は `.card-reactions` の列の間隔を詰める(research.md §5)。T012・T013 と `e2e/my-notebook.spec.ts`・`e2e/notebook-look.spec.ts`・`e2e/accessibility.spec.ts` が通ることを確かめる

**Checkpoint**: push の区切り 3。すべてのユーザーストーリーが動く。

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T016 quickstart.md の全手順を実行し、`npm run verify` と quickstart.md §1 の E2E をすべて通す。高コントラスト・強制カラー(開発者ツールの `forced-colors: active` のエミュレーション)で、アイコンの線とお気に入りの塗りつぶし・線だけの違い、コメントの吹き出しが見えることを確かめる(spec Edge Cases)。問題があれば該当タスクに戻る。確認の結果を PR の説明に書く

---

## Dependencies & Execution Order

- Phase 2(T001〜T006)→ Phase 3(T007〜T009)→ Phase 4(T010〜T015)→ Phase 5(T016)。
- Phase 2 の中: T001 → T002、T003 → T004、T005 → T006。3組は互いに独立([P])。
- Phase 3: T007・T008 は並行可([P])→ T009。
- Phase 4: T010 → T011(同じファイル)。T012 → T013(同じファイル)。T010〜T013 のあとに T014 → T015。
- Phase 4 は Phase 2(`OwnDiaryActions`、`favoriteChanged`・`diaryRemoved`、`startsInDialog`)と Phase 3(`CardReactions` の `actions`、`diaryTarget` の export)に依存する。

## Parallel Example

```text
# Phase 2 の開始時
T001 notebook-state.test.ts   | T003 notebook-input.test.ts   | T005 diary-actions.test.tsx + own-diary-actions.test.tsx

# Phase 3 の開始時
T007 単体テストの置き換え・追加   | T008 e2e/diary-card-reactions.spec.ts

# Phase 4 のテスト
T010→T011(notebook.test.tsx)    | T012→T013(e2e/my-notebook-actions.spec.ts)
```

## Implementation Strategy

- MVP は Phase 4 の完了まで(要望の中心。US1・US2・US4)。Phase 3 は人間の追加依頼(全一覧)で、Phase 4 のレイアウト(360px で1行)の前提でもあるため先に行う。
- 各 push の区切りで、閲覧画面(032)・全一覧(020)の既存の E2E が通ることを確かめ、回帰を早く見つける。

## 受け入れ条件の対応(spec.md → タスク)

| spec | タスク |
|---|---|
| US1-1(順・文字なし) | T010(1)、T012(1)、T007(b)(3) |
| US1-2(デスクトップで1行) | T012(1)、T015 |
| US1-3(360px・まとまりで折り返し・横スクロールなし) | T012(2)(3)、T015 |
| US1-4(200% で重ならない) | T012(3) |
| US1-5(44px・重ならない) | T012(4) |
| US1-6(公開中の注記) | T005(b)(8)、T010(5)、T012(6) |
| US1-7(1行日記) | T010(2) |
| US1-8(表紙・裏表紙・今日のページに出ない) | T010(3) |
| US2-1〜US2-3(他人のノート・みんなの日記に出ない) | T010(4)、T012(7) |
| US3-1〜US3-3(名前の吹き出し・Tab の順・Esc) | T012(5) |
| US3-4(読み上げの名前・対象の日記・押下状態) | T005(a)(b)(1)、T010(1) |
| US3-5・US3-6(全一覧のコメントのリンク) | T007、T008、T009 |
| US4-1・US4-2(お気に入りと表示専用の星) | T005(b)(6)、T011(1)、T013(1)、T001、T002 |
| US4-3(送信中は押せない・フォーカス・失敗) | T011(1)、032 の `diary-actions.test.tsx`(既存) |
| US4-4(編集画面) | T005(b)(2)、T011(8)、T013(2) |
| US4-5(確認) | T005(b)(3)、T011(3)、T013(3) |
| US4-6・US4-7(削除後に次・前・0件) | T001、T002、T011(4)(5)、T013(3)(4) |
| US4-8(削除の失敗) | T005(b)(5)、T011(6) |
| US4-9(共有のダイアログ・フォーカス) | T005(b)(7)、T011(7)、T013(5)、T003、T004 |
| US4-10(キーボードだけ) | T013 |
| Edge: めくりの途中・送信中のめくり | T001(2)、T011(2)、T013(6) |
| Edge: 削除の送信中 | T005(b)(4) |
| Edge: 別の端末で削除済み | T011(6)(失敗の表示で同じ扱い) |
| Edge: 名前の吹き出しが端にかかる | T008(4)、T012(2)(3)、T009・T015 の CSS |
| Edge: 強制カラー | T016 |
| Edge: 見開き | 該当なし(ノートは1ページずつ描く。research.md §9) |
| FR-017(本人以外が実行できない) | サーバーの既存のテスト(変更なし)。T016 の `npm run verify` |
| FR-018・FR-019(変えないもの) | `diary-view.test.tsx`・`e2e/diary-actions.spec.ts` を変えずに通す(T006)、ノートの既存テスト(T014・T015) |
| FR-020・FR-021(外部・保存なし) | 既存の CSP の E2E(T016)。新しい保存・送信なし(設計) |
| FR-026(閲覧画面のコメントの欄) | `reactions-panel.test.tsx`・`comment-section.test.tsx`・`privacy.test.tsx` を変えずに通す(T009) |
| SC-001〜SC-008 | 上の各行(SC-002・SC-008: T012、SC-003: T010・T012、SC-004: T012(8)、SC-005: T011・T013、SC-006: T011・T013、SC-007: T007・T008) |
