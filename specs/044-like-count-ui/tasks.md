---

description: "「いいね」のアイコンと件数の見た目を整える の実装タスク"
---

# Tasks: 「いいね」のアイコンと件数の見た目を整える

**Input**: Design documents from `/specs/044-like-count-ui/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスク(既存テストの置き換えを含む)を置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。push してよい区切りは下の「push の区切り」だけとする。見た目だけの調整(CSS)は TDD の対象外だが、先に書いた E2E で配置・大きさ・対比を確かめる。

**Organization**: 「(確認のタスク)」はコミットを作らず、テストを実行して区切りを確かめるだけのタスク(失敗したら直すコミットを足す)。共通の部品(Phase 2)の後に、US1(ボタン)→ US2(「いいねした人」と列の組み替え)→ US3(全画面の確認)の順に並べる。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型・import の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存の追加・サーバー・`packages/shared`・DDL・保存形式・マイグレーション・ADR はない(plan.md、research.md §8)。

## 既存テストの変更の記録(憲章 V)

research.md §9 の各行を、下のタスクで変更する。**削除するのは `like-link.test.tsx` だけ**で、その確認は T003・T010 に移す。無効化・期待値の緩和はしない。各テストのコメントとコミットメッセージに「044 FR-xxx による仕様変更」と理由を書く。

| research.md の # | ファイル | タスク |
|---|---|---|
| E1 | `apps/web/tests/like-link.test.tsx` | T003(確認を `likers-link.test.tsx` へ移す)、T014(ファイルの削除) |
| E2 | `apps/web/tests/like-button.test.tsx` | T005 |
| E3 | `apps/web/tests/card-reactions.test.tsx` | T006(ボタンの見える内容)、T010(列の組み替え) |
| E4 | `apps/web/tests/diary-view.test.tsx`・`likes-page.test.tsx`・`social.test.tsx`・`notebook.test.tsx`(ボタンの `♡`/`♥`) | T006 |
| E4 | `apps/web/tests/diary-view.test.tsx`・`diary-subpage.test.tsx`・`diary-with-icons.test.tsx`・`friends-page.test.tsx`・`likes-page.test.tsx`(件数のリンク・名前の並び) | T011 |
| E4 | `apps/web/tests/new-reactions-page.test.tsx`・`notebook.test.tsx`・`social.test.tsx`(件数のリンク・`.like-link__count`) | T012 |
| E5 | `e2e/diary-card-reactions.spec.ts` | T008(ボタンの見える内容)、T016(件数のリンク・付けられない日記) |
| E6 | `e2e/diary-reactions.spec.ts`・`e2e/list-likes.spec.ts` | T008(`.like-button` の範囲)、T016(一覧への移動) |
| E7 | `e2e/diary-icon-pages.spec.ts`・`e2e/my-notebook-actions.spec.ts`・`e2e/diary-content-on-pages.spec.ts`・`e2e/diary-favorites.spec.ts` | T017 |
| E8 | `e2e/accessibility.spec.ts` | T017 |

上の一覧にない既存テストが失敗した場合は、実装を止めて research.md §9 に E9 以降として追記してから進める。サーバーのテストは**変えずに**通す。`favorites-page.test.tsx`・`notebook-covers.test.tsx`・`notebook-today.test.tsx` の「いいねのボタンがない」確認も変えずに通す。

## push の区切り(品質ゲート)

pre-push フック(`.githooks/pre-push`)は `npm run verify`(vitest を含む)を実行する。E2E は pre-push では動かないため、各区切りの push の前に、その区切りで触れた E2E をローカルで実行して成功を確かめる。

| # | push する時点 | 含むタスク | 確認 |
|---|---|---|---|
| 1 | T004 のあと | T001〜T004 | `npm run verify` |
| 2 | T009 のあと | T005〜T009 | `npm run verify`、`npx playwright test e2e/like-count-ui.spec.ts e2e/diary-card-reactions.spec.ts e2e/diary-reactions.spec.ts e2e/list-likes.spec.ts e2e/diary-content-on-pages.spec.ts e2e/notebook.spec.ts` |
| 3 | T019 のあと | T010〜T019 | `npm run verify`、`npm run test:e2e`(すべて) |
| 4 | T023 のあと | T020〜T023 | `npm run verify`、`npm run test:e2e`、quickstart.md の全手順 |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(spec.md の US1〜US3)
- パスはリポジトリのルートからの相対パス
- `apps/web/src/styles.css`・`e2e/like-count-ui.spec.ts`・`apps/web/tests/card-reactions.test.tsx` は複数のタスクで変更する。同じファイルのタスクは並行させない

---

## Phase 1: Setup

なし(依存・設定・ディレクトリの追加はない)。

---

## Phase 2: Foundational(共通の部品)

**Purpose**: ハート、「ハート + 件数」、操作できない表示、「いいねした人」のリンクを、列に組み込む前に単独で作る(contracts/ui.md)。この Phase では既存の画面は変わらない。

- [x] T001 [P] `HeartIcon`・`LikeTally`・`LikeCount` のテストを書き、失敗を確かめる in `apps/web/tests/like-count.test.tsx`: `HeartIcon` は `filled` で `fill="currentColor"`、なしで `fill="none"`、`aria-hidden="true"`・`focusable="false"`(FR-002)/ `LikeTally` の子の順はハート → `.like-tally__count`、件数は省略しない(1234 をそのまま)/ `LikeCount` は `button`・`link` の役割を持たず(`queryByRole` が null)、フォーカスを受けず、見える部分は `aria-hidden`、隠し文字が「いいね 3件」・`target` ありで「いいね 3件(target)」、ハートは線だけ(FR-004)
- [x] T002 `HeartIcon` を加え、`LikeTally`・`LikeCount` を作って T001 を通す in `apps/web/src/components/icons.tsx`、`apps/web/src/features/reactions/LikeCount.tsx`(research.md §1・§4。`Icon` を使い、`style` 属性を使わない)
- [x] T003 [P] `LikersLink` のテストを書き、失敗を確かめる in `apps/web/tests/likers-link.test.tsx`(044 FR-005・FR-007 による仕様変更として `like-link.test.tsx` の確認を移す): リンク先が `/users/alice/diaries/2026-12-05/likes` / 見える文字が「いいねした人」だけ / 名前が「いいねした人を見る 3件」・`target` ありで「いいねした人を見る 3件(target)」/ `current` で `aria-current="page"`、なしで属性なし / class `likers-link` を持ち、`icon-link` を持たない
- [x] T004 `LikersLink` を作って T003 を通す in `apps/web/src/features/reactions/LikersLink.tsx`(research.md §5。既存の `diaryPath` を使う。まだ `CardReactions` からは使わない)

**Checkpoint**: push の区切り 1。

---

## Phase 3: User Story 1 - 「♥ 件数」を押して、いいねを付ける・外す (Priority: P1) 🎯 MVP

**Goal**: 付けられる日記で、ハートと件数を1つのボタンにし、枠・背景をなくしてコメントのリンクと同じ見た目にする。

**Independent Test**: 他人の日記(いいね 1件・コメント 1件)の閲覧画面とみんなの日記のカードで、「♡ 1」の見た目と、件数の部分を押したときに画面が移らず付け外しされることを確かめる。

### Tests for User Story 1

- [x] T005 [US1] `like-button.test.tsx` を置き換え、失敗を確かめる in `apps/web/tests/like-button.test.tsx`(044 FR-002・FR-003 による仕様変更): 見える文字 `♡`/`♥` の比較を、ボタンの中の `svg` の `fill`(付けていない `none` / 付けている `currentColor`)と `.like-tally__count` の件数(0、1234)に置き換える。ボタンが class `icon-link`・`like-button__toggle` を持つ。名前「いいね N件」・`aria-pressed`・送信中の無効・フォーカスの戻り・失敗で変えない・429 の文言の確認は変えない(US1-2〜US1-6)
- [x] T006 [US1] ボタンの見える文字に依存する既存の単体テストを置き換え、失敗を確かめる in `apps/web/tests/card-reactions.test.tsx`、`apps/web/tests/diary-view.test.tsx`、`apps/web/tests/likes-page.test.tsx`、`apps/web/tests/social.test.tsx`、`apps/web/tests/notebook.test.tsx`(044 FR-002 による仕様変更): `textContent` が `♡`/`♥` の比較を、`aria-pressed` とハートの `fill` に、ボタンから読む件数を `.like-tally__count` に置き換える(research.md §9 E3・E4 のうちボタンの部分。件数のリンク「いいねを見る」の部分は T010〜T012 で扱うため、ここでは変えない)
- [x] T007 [US1] 本機能の E2E を新規に作り、US1 の場面を書く in `e2e/like-count-ui.spec.ts`: 他人の日記の閲覧画面とみんなの日記のカードで、「♡ 1」が1つのボタン(名前「いいね 1件」/カードでは対象の日記つき)で、ボタンに枠・背景がない(`border-style`・`background-color` が透明)こと、ハートと件数の色・件数の文字の大きさがコメントのリンクと一致すること(US1-1、SC-002)/ 件数の部分(`.like-tally__count`)を押すと URL が変わらず、成功の後に `aria-pressed="true"`・件数 2(US1-2、SC-003)/ もう一度押して戻る(US1-3)/ ハートの `fill` で状態が区別できる(US1-4)/ 送信を失敗させると表示が変わらずエラーが出る(US1-5)/ ライト・ダークで axe の color-contrast が通る(US1-7)
- [x] T008 [US1] ボタンの見える内容・範囲に依存する既存の E2E を置き換える in `e2e/diary-card-reactions.spec.ts`、`e2e/diary-reactions.spec.ts`(044 FR-002・FR-003 による仕様変更): `toHaveText('♡'/'♥')` を `aria-pressed` と `.like-tally__count` に、`diary-reactions.spec.ts:74` の `.like-button` の範囲を `.like-button__toggle` の範囲に置き換える(research.md §7、§9 E5・E6 のうちボタンの部分)

### Implementation for User Story 1

- [x] T009 [US1] `LikeButton` の中身を `LikeTally` にし、見た目の規則を共有して T005〜T008 を通す in `apps/web/src/features/reactions/LikeButton.tsx`、`apps/web/src/styles.css`(research.md §2・§3・§7、contracts/ui.md): ボタンに class `icon-link like-button__toggle`、中身 `<LikeTally liked count />`。CSS は `.comment-link, .like-link` の規則に `.like-button__toggle` を加える(`button.icon-link` に負けない詳細度で左右の余白をそろえる)、`white-space: nowrap`、`.card-reactions .like-button { display: contents }`、列の中のエラーを `.card-reactions .error { flex-basis: 100%; order: 1 }` にまとめる、`.like-button { margin }`・`.like-button button { min-* }` を整理する。コメント(JSDoc)の「見える文字は記号だけ」を改める

**Checkpoint**: push の区切り 2。付けられる日記のボタンが「♡ N」になり、件数のリンクはまだ隣に残っている(US2 で取り除く)。

---

## Phase 4: User Story 2 - 「いいねした人」から一覧へ移る (Priority: P1)

**Goal**: 件数のリンク(`LikeLink`)を取り除き、「♥ 件数」の右に「いいねした人」のリンクを置く。付けられない日記は `LikeCount` にする。

**Independent Test**: 他人の日記と本人の日記で「いいねした人」から「いいね」のページへ移れること、0件では出ないこと、「いいね」のページでは 0件でも出て今いるページと示されることを確かめる。

### Tests for User Story 2

- [x] T010 [US2] 列の組み替えのテストを書き、件数のリンクの確認を置き換えて失敗を確かめる in `apps/web/tests/card-reactions.test.tsx`(044 FR-003〜FR-008 による仕様変更。research.md §9 E3): 付けられる日記(いいね 1件)で子の順がボタン →「いいねした人を見る 1件(target)」→ コメント(DOM の順 = Tab の順。US3-3)/ 付けられない日記(`canLike` false・未定義)で `LikeCount`(ボタン・件数のリンクなし)と「いいねした人」(US2-3、US3-2)/ 0件でリンクなし、`current='likes'` で 0件でもリンクあり・`aria-current="page"`、`current` が他のときは属性なし(US2-4・US2-5)/ `withTarget={false}` で名前に対象を含めない / 0件の日記で付ける操作が成功し、親が件数 1 を渡すとリンクが現れ、フォーカスはボタンのまま、失敗ではリンクが出ない(Edge Cases)/ 送信中はボタンだけが無効になり、`LikersLink` は押せる(無効にならず、フォーカスを受けられる。Edge Cases、監査 L2)/ 「いいねを見る」の名前のリンクがない(FR-007)
- [x] T011 [P] [US2] 件数のリンク・名前の並びに依存する既存の単体テストを置き換え、失敗を確かめる in `apps/web/tests/diary-view.test.tsx`、`apps/web/tests/diary-subpage.test.tsx`、`apps/web/tests/diary-with-icons.test.tsx`、`apps/web/tests/friends-page.test.tsx`、`apps/web/tests/likes-page.test.tsx`(044 FR-005〜FR-007 による仕様変更。research.md §9 E4): 名前の並びの先頭「いいねを見る N件」を、1件以上なら「いいねした人を見る N件」に、0件なら取り除く(「いいね」のページでは 0件でも「いいねした人を見る 0件」で `aria-current`)。リンク先の確認は「いいねした人」で行う。`.like-link__count` は `.like-tally__count` に置き換える
- [x] T012 [P] [US2] 件数のリンクに依存する残りの既存の単体テストを置き換え、失敗を確かめる in `apps/web/tests/new-reactions-page.test.tsx`、`apps/web/tests/notebook.test.tsx`、`apps/web/tests/social.test.tsx`(044 FR-004〜FR-007 による仕様変更。research.md §9 E4): 付けられない日記の「♡ と件数のリンク」の確認を `LikeCount`(隠し文字「いいね N件(target)」、ボタン・リンクなし)と「いいねした人を見る N件(target)」に、件数を読む `.like-link__count` を `.like-tally__count` に置き換える。新しい反応の一覧から「いいね」のページへ移れること(042 FR-016)は「いいねした人」で確かめる
- [x] T013 [US2] US2 の場面を E2E に書く in `e2e/like-count-ui.spec.ts`: いいね 1件の他人の日記で「♥ 件数」のすぐ右に「いいねした人」があり(ボタンの右端 ≤ リンクの左端、同じ行)、文字が件数より小さく、下線がある(US2-1)/ 押すと「いいね」のページへ移る(US2-2、SC-004)/ 本人の日記でも同じ置き場所・文言で移れる(US2-3)/ 0件の日記では閲覧画面・カード・ノート・コメントとみんなの日記のページで出ない(US2-4)/ 「いいね」のページでは 0件でも出て `aria-current="page"`(US2-5)/ 名前が「いいねした人を見る N件」(US2-6)

### Implementation for User Story 2

- [x] T014 [US2] `CardReactions` を組み替え、`LikeLink` を取り除いて T010〜T013 を通す in `apps/web/src/features/reactions/CardReactions.tsx`、`apps/web/src/styles.css`、`apps/web/src/features/reactions/LikeLink.tsx`(削除)、`apps/web/tests/like-link.test.tsx`(削除。確認は T003 で移し済み)(research.md §5・§6、contracts/ui.md): `canLike === true` で `LikeButton`、それ以外で `LikeCount`。`likeCount > 0 || current === 'likes'` のときだけ `LikersLink`。CSS は `.likers-link` の規則を加え、`.icon-link[aria-current='page']` のセレクターに `.likers-link[aria-current='page']` を加え、`.like-link`・`.like-link__count` の規則を取り除き、コメントのリンクの規則のセレクターに `.like-count` を加える。JSDoc を新しい構成に改める

### E2E の追従 for User Story 2

- [x] T015 (確認のタスク)`npm run verify` を実行し、単体テストがすべて通ることを確かめる
- [x] T016 [P] [US2] 件数のリンク・付けられない日記の表示に依存する既存の E2E を置き換える in `e2e/diary-card-reactions.spec.ts`、`e2e/diary-reactions.spec.ts`、`e2e/list-likes.spec.ts`(044 FR-004〜FR-007 による仕様変更。research.md §9 E5・E6): `listLikes`・`viewLikes` を「いいねした人を見る」に、`likeCountOf` を `.like-tally__count` に、付けられない日記の ♡ のリンクの確認を `LikeCount` の表示に置き換える
- [x] T017 [P] [US2] アイコンの名前・一覧への移動に依存する残りの既存の E2E を置き換える in `e2e/diary-icon-pages.spec.ts`、`e2e/my-notebook-actions.spec.ts`、`e2e/diary-content-on-pages.spec.ts`、`e2e/diary-favorites.spec.ts`、`e2e/accessibility.spec.ts`(044 FR-006・FR-007 による仕様変更。research.md §9 E7・E8): `ICON_NAMES`・`likesLink` を「いいねした人を見る」に。0件の日記で件数のリンクを前提にした確認は、「いいねした人」がない確認と、「いいね」のページでは出る確認に分ける。axe の検査は変えない
- [x] T018 (確認のタスク)`npm run test:e2e` を実行し、すべて通ることを確かめる。research.md §9 にない失敗があれば止めて E9 以降を追記する
- [x] T019 (確認のタスク)`git grep -n -E "LikeLink|like-link|いいねを見る"` で、コード・テストに古い参照が残っていないことを確かめる(spec・過去の specs は除く)

**Checkpoint**: push の区切り 3。案 C の振る舞いがすべての画面で揃う。

---

## Phase 5: User Story 3 - どの画面でも、どの日記でも同じ見た目 (Priority: P2)

**Goal**: 列が出るすべての画面で、「♥ 件数」と「いいねした人」が同じ見た目・同じ並びで、押せる範囲・幅・色の要件を満たすことを確かめる。

**Independent Test**: カード(みんなの日記・お気に入り・検索・新しい反応)、ノート、閲覧画面、各ページで、見た目・並び・Tab の順・押せる範囲が同じであることを E2E で確かめる。

### Tests for User Story 3

- [x] T020 [US3] US3 と見た目の要件の場面を E2E に書く in `e2e/like-count-ui.spec.ts`: 上の各画面で「♥ 件数」と「いいねした人」の計算済みの色・文字の大きさ・並び(DOM の順と左右の位置)が一致する(US3-1、FR-010、SC-002)/ 本人の日記の `LikeCount` がボタン・リンクとして読み上げられず、押しても URL・件数が変わらない(US3-2)/ 他人の日記で Tab がボタン →「いいねした人」→ コメント の順に移る(US3-3、FR-008)/ ボタンとリンクの範囲がそれぞれ 44×44px 以上で重ならない(FR-008)/ 360px 幅・文字 200%(ライト・ダーク)で `scrollWidth <= clientWidth`、件数 1234 の「♥ 件数」が1行に収まる(FR-009、Edge Cases、SC-005)/ 強制カラー(`forcedColors: 'active'`)でハート・件数・リンクが見え、送信中のボタンの色が GrayText(Edge Cases)/ `.icon-link` の既定(幅 44px・色 `--muted`)が `.like-button__toggle`・`.like-count` に残らず、`.comment-link` と同じ規則(`width: auto`・`--accent`)が効いている(計算済みの値で確かめる)/ `.likers-link`(0.8125rem の小さい文字)を含めて、axe の color-contrast がライト・ダークの両方で通る(監査 L3)/ 付け外しの失敗のエラーが列の最後の行に出て、「いいねした人」が「♥ 件数」と同じ行のまま(Edge Cases)

### Implementation for User Story 3

- [x] T021 [US3] T020 を通すための見た目の調整を行う in `apps/web/src/styles.css`(見た目だけの調整のため TDD の対象外。T020 がすでに通る場合は、このタスクはコミットを作らない)

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T022 (確認のタスク)quickstart.md の手で確かめる手順 1〜11 を行い、すべて期待どおりであることを確かめる(SC-001 の判断の材料として、閲覧画面のライト・ダークのスクリーンショットを Issue に添える)
  - 実装者の確認: 自動で確かめられる部分(手順の各場面)は `e2e/like-count-ui.spec.ts` で確認済み。閲覧画面のライト・ダークのスクリーンショットは Issue に添付。実機での目視(quickstart.md の全手順)は人間の確認として残す
- [x] T023 (確認のタスク)`npm run verify` と `npm run test:e2e` を実行し、すべて通ることを確かめる(SC-006)

**Checkpoint**: push の区切り 4。

---

## 受け入れ条件とタスクの対応

| spec | タスク |
|---|---|
| US1-1(見た目) | T007、T009 |
| US1-2・US1-3(押すと付ける・外す、画面は移らない) | T005、T007、T009 |
| US1-4(形で区別) | T001、T005、T007 |
| US1-5(失敗) | T005、T007 |
| US1-6(読み上げ) | T005、T007 |
| US1-7(対比) | T007、T020 |
| US2-1・US2-2(置き場所・移動) | T003、T010、T013 |
| US2-3(本人の日記) | T010、T012、T013 |
| US2-4(0件で出さない) | T010、T011、T013 |
| US2-5(「いいね」のページ) | T010、T011、T013 |
| US2-6(読み上げ) | T003、T013 |
| US3-1(全画面で同じ) | T020 |
| US3-2(本人の日記は操作できない表示) | T001、T010、T020 |
| US3-3(Tab の順) | T010、T020 |
| Edge Cases(桁・0⇔1・送信中・エラーの位置・強制カラー・「いいね」のページ) | T001、T005、T010、T020 |
| FR-001・FR-002 | T001、T007、T009、T020 |
| FR-003 | T005、T007、T009 |
| FR-004 | T001、T010、T012 |
| FR-005・FR-006・FR-007 | T003、T010〜T014、T016、T017、T019 |
| FR-008 | T010、T020 |
| FR-009 | T007、T020 |
| FR-010 | T020 |
| FR-011・FR-012 | T015、T018、T023(サーバーのテストを変えずに通す)、T022 手順 11 |
| SC-001〜SC-006 | T022(SC-001)、T007・T020(SC-002・SC-005)、T007(SC-003)、T013(SC-004)、T023(SC-006) |

## Dependencies & Execution Order

- **Phase 2** → **US1** → **US2** → **US3** → **Polish**。US2 は US1 の `LikeButton`(中身が `LikeTally`)と Phase 2 の `LikeCount`・`LikersLink` に依存する。US3 は US1・US2 の実装を確かめる段階。
- 同じ Phase の中では、テストのタスク → 実装のタスクの順。
- 並行できるもの: T001 と T003(別ファイル)、T011 と T012、T016 と T017。

### Parallel Example

```text
# Phase 2
T001 apps/web/tests/like-count.test.tsx  ‖  T003 apps/web/tests/likers-link.test.tsx

# US2 の既存テストの置き換え
T011(diary-view・diary-subpage・diary-with-icons・friends-page・likes-page)  ‖  T012(new-reactions-page・notebook・social)

# US2 の E2E の追従
T016(diary-card-reactions・diary-reactions・list-likes)  ‖  T017(diary-icon-pages ほか)
```

## Implementation Strategy

1. **MVP(US1 まで)**: Phase 2 → US1。付けられる日記のボタンが「♡ N」になり、枠と離れて見える問題(spec の不自然な点 1〜3)が解ける。この時点では件数のリンクが隣に残るため、リリースはしない。
2. **案 C の完成(US2)**: 件数のリンクを「いいねした人」に置き換え、付けられない日記を `LikeCount` にする。不自然な点 4(件数だけの下線)が解け、案 C の振る舞いが揃う。
3. **仕上げ(US3・Polish)**: 全画面・360px・200%・ダーク・強制カラーで確かめ、必要な見た目の調整を行う。
