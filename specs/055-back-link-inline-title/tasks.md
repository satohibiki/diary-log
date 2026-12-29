---

description: "「いいね」・コメント・日付のみんなの日記のページで、見出しを戻るアイコンの右に置く の実装タスク"
---

# Tasks: 「いいね」・コメント・日付のみんなの日記のページで、見出しを戻るアイコンの右に置く

**Input**: Design documents from `/specs/055-back-link-inline-title/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスク(既存テストの置き換えを含む)を置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。push してよい区切りは下の「push の区切り」だけとする。配置(CSS)は見た目の調整で TDD の対象外だが、先に書いた E2E で失敗を確かめてから CSS を書く。

**Organization**: US1(「いいね」・コメント)→ US2(日付のみんなの日記)→ US3(使いやすさが変わらないことの確認)の順。部品 `BackLinkHeading` と CSS は US1 で作り、US2 は `DayFriendsPage` の置き換えだけ。1つのタスクは1回のコミットで終わる大きさにする。「(確認のタスク)」はコミットを作らず、テストを実行して区切りを確かめるだけ。

**計画で済んでいること**: 依存の追加・サーバー・`packages/shared`・DDL・保存形式・マイグレーション・ADR はない(plan.md、research.md §4)。Setup・Foundational のフェーズは不要。

## 既存テストの変更の記録(憲章 V)

research.md §5 の表のとおり、変更するのは次の1件だけ。削除・無効化・期待値の緩和はしない。テストのコメントとコミットメッセージに「055 FR-004 で 046 FR-011 の『見出しの上』を『同じ行の左端』に置き換え」と理由を書く。

| research.md の # | ファイル | タスク |
|---|---|---|
| E1 | `e2e/simplify-titles.spec.ts`「has the same position and size on the three pages, above the heading (US3-6, FR-011)」 | T008 |

上の一覧にない既存テストが失敗した場合は、実装を止めて research.md §5 に E2 以降として追記してから進める。`back-link.test.tsx` の既存のテスト、`diary-subpage.test.tsx`・`friends-page.test.tsx` の DOM 順・名前・href・404 のテスト、046 の h1 の大きさ・44px・吹き出し・200% の E2E、サーバーのテストは**変えずに**通す。

## push の区切り(品質ゲート)

pre-push フック(`.githooks/pre-push`)は `npm run verify`(vitest を含む)を実行する。E2E は pre-push では動かないため、各区切りの push の前に、その区切りで触れた E2E をローカルで実行して成功を確かめる。

| 区切り | 最後のタスク | push の前に実行する E2E |
|---|---|---|
| P2 | T009 | `e2e/back-link-inline-title.spec.ts`(US1・US2)、`e2e/simplify-titles.spec.ts` すべて、`e2e/diary-icon-pages.spec.ts` |
| 最終 | T011 | すべての E2E(`npm run test:e2e`) |

US1 だけを終えた時点(T005)では、「いいね」・コメントは新しい配置、日付のみんなの日記は変更前の配置になり、`simplify-titles.spec.ts` の US3-6 は変更前・変更後のどちらの期待値でも通らない(3つのページの配置がそろうのは T009)。そのため US1 の後には push せず、最初の push は US2 の後の P2 とする。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

---

## Phase 1: User Story 1 - 「いいね」・コメントのページで、見出しが戻るアイコンの右に表示される (Priority: P1) 🎯 MVP

**Goal**: `BackLinkHeading` を作り、「いいね」・コメントのページで見出しを戻るアイコンの右の同じ行に置く。

**Independent Test**: 「いいね」・コメントのページを 360px と 1280px で開き、見出しが戻るアイコンの右の同じ行にあり、縦の中心がそろうことを E2E で確かめる。

### Tests for User Story 1

- [x] T001 [P] [US1] `apps/web/tests/back-link.test.tsx` に `describe('BackLinkHeading')` を足す(contracts/ui.md C1): (a) `div.back-link-heading` の直下に、`p.back-link-row`(中に `a.back-link`、名前 `日記に戻る`、href が `to`)→ `h1` の順で2つだけ子がある、(b) h1 の `textContent` が `heading` と同じで、ページの h1 は1つ、(c) `heading` に `'<b>いいね</b>'` を渡すと h1 の中に `b` 要素がなく、`textContent` が `'<b>いいね</b>'` そのもの(脅威 T1)、(d) `name="この日の画面に戻る"` でも同じ構造。既存の `BackLink` のテストは変えない。`BackLinkHeading` が未定義のため失敗(型検査も失敗)することを確かめてコミットする(push しない)
- [x] T002 [P] [US1] `apps/web/tests/diary-subpage.test.tsx` に、`likes`・`comments` の両方で「戻るリンク(`日記に戻る`)と h1 が同じ `.back-link-heading` の直下の子孫にある(`link.closest('.back-link-heading') === heading.parentElement`)」テストを足す(FR-001・FR-004)。既存の DOM 順・href・404 のテストは変えない。失敗を確かめてコミットする(push しない)
- [x] T003 [P] [US1] 新規 `e2e/back-link-inline-title.spec.ts` を作り、`test.describe('US1: …')` を書く。準備は `e2e/simplify-titles.spec.ts` の `seedWorld` と同じ形(公開の利用者と日記1件、本人でログイン)。research.md §6 の測り方で、`likes`・`comments` のそれぞれ・幅 360px と 1280px のそれぞれについて: (a) `a.back-link` の右端 ≤ h1 の左端、縦の範囲が重なる(US1-1・US1-2・SC-001)、(b) h1 の最初の行の矩形の中心とアイコンの中心の差が 1px 以内(FR-002)、(c) h1 の行の矩形が1つ(1行に収まる。US1-4)、(d) h1 の上端 < アイコンの下端(戻るアイコンだけの行がない。US1-3)で、`.diary-page` は h1 の下端より下にある。実行して (a)(b)(d) が失敗することを確かめてコミットする(push しない)

### Implementation for User Story 1

- [x] T004 [US1] `apps/web/src/features/diary/BackLink.tsx` に `BackLinkHeading({ to, name, heading })` を足す(research.md §1、contracts/ui.md C1。`heading: string`、`<div className="back-link-heading"><BackLink to={to} name={name} /><h1>{heading}</h1></div>`。JSDoc に 055 FR-001・FR-004 を書く)。`apps/web/src/features/diary/DiarySubpage.tsx` の `<BackLink … />` と `<h1>{TITLES[kind]}</h1>` を `<BackLinkHeading to={diaryPath(handle, date)} name="日記に戻る" heading={TITLES[kind]} />` に置き換え、使わなくなった `BackLink` の import を外す。JSDoc の「上から 戻るリンク・見出し」の説明に「戻るリンクと見出しは同じ行(055)」を足す。T001・T002 が通り、`npm run typecheck`・`npm run lint` が通ることを確かめてコミットする
- [x] T005 [US1] `apps/web/src/styles.css` に research.md §3 の 055 の規則(`.back-link-heading` のグリッド、`.back-link-heading > h1` の上の余白 0 と `padding-block-start: max(0px, (44px - 1lh) / 2)`、`.back-link-heading > .back-link-row` の `display: flex; align-items: center; min-block-size: 1lh; font-size: 2em`)を、046 の `@media (max-width: 30rem) { h1 … }` **より前**に足す。046 のメディアクエリの `h1` のセレクターに `.back-link-heading > .back-link-row` を足す。046 の戻るアイコンのコメント「戻るアイコンは見出しの上の左端」を「見出しと同じ行の左端(055 FR-004)」に直す。T003 と、`e2e/simplify-titles.spec.ts` の US3-6 以外が通ることを確かめてコミットする(push しない。P2 まで待つ)

**Checkpoint**: 「いいね」・コメントのページで、見出しが戻るアイコンの右に並ぶ(MVP)。

---

## Phase 2: User Story 2 - 日付のみんなの日記のページで、見出しが戻るアイコンの右に表示される (Priority: P1)

**Goal**: 日付のみんなの日記(日記がある日・ない日)を `BackLinkHeading` に置き換え、3つのページの配置をそろえる。

**Independent Test**: 日記がある日・ない日の日付のみんなの日記を 360px で開き、見出しが戻るアイコンの右で始まり、右の範囲の中で折り返すことを E2E で確かめる。

### Tests for User Story 2

- [x] T006 [P] [US2] `apps/web/tests/friends-page.test.tsx` の `describe('DayFriendsPage back icon (046)')` の隣に、日記がある日(`日記に戻る`)・ない日(`この日の画面に戻る`)の両方で「戻るリンクと h1 が同じ `.back-link-heading` の中にあり、h1 の `textContent` が変更前と同じ『〇年〇月〇日(〇)のみんなの日記』」のテストを足す(FR-004・FR-005)。既存のテストは変えない。失敗を確かめてコミットする(push しない)
- [x] T007 [P] [US2] `e2e/back-link-inline-title.spec.ts` に `test.describe('US2: …')` を足す。日記がある日(`DATE`)と、日記がない日(`2026-11-25`。`simplify-titles.spec.ts` の `pages` と同じ)の `friends` について: (a) 1280px と 360px で `a.back-link` の右端 ≤ h1 の左端、h1 の最初の行とアイコンの縦の中心の差が 1px 以内(US2-1・US2-2、FR-002)、(b) 360px で h1 の行の矩形が2つ以上になり、すべての `left` ≥ アイコンの右端、h1 の `scrollWidth ≤ clientWidth`(折り返しが右の範囲の中で、省略なし。US2-3、FR-003)。さらに 360px と 1280px のそれぞれで、4か所(`comments`・`likes`・`friends`・日記がない日の `friends`)のアイコンの x・幅・高さと h1 の x がすべて同じ(US2-4、SC-002)。失敗を確かめてコミットする(push しない)
- [x] T008 [P] [US2] `e2e/simplify-titles.spec.ts` の「has the same position and size on the three pages, above the heading (US3-6, FR-011)」を research.md §5 E1 のとおり置き換える: 名前を「… in the same row as the heading (US3-6, FR-011, 055 FR-004)」にし、「アイコンの下端 ≤ h1 の上端」を「アイコンの右端 ≤ h1 の左端、かつ縦の範囲が重なる」にする。`boxes` で位置・大きさが3つのページで同じことの確認は残す。テストのコメントに変更の理由を書く。`friends` がまだ変更前の配置のため失敗することを確かめてコミットする(push しない)

### Implementation for User Story 2

- [x] T009 [US2] `apps/web/src/features/diary/DayFriendsPage.tsx` の `heading` を文字列(`` `${formatJapaneseDate(date)}のみんなの日記` ``)にし、日記がない日・ある日の2か所の `<BackLink … />{heading}` を `<BackLinkHeading to={diaryPath(handle, date)} name="この日の画面に戻る" heading={heading} />`・`name="日記に戻る"` に置き換える。使わなくなった `BackLink` の import を外す。T006・T007・T008 と、`e2e/diary-icon-pages.spec.ts` が通ることを確かめてコミットする → **P2 で push**

**Checkpoint**: 3つのページ・4か所で、戻るアイコンと見出しの配置がそろう。

---

## Phase 3: User Story 3 - 配置を変えても、使いやすさは変わらない (Priority: P2)

**Goal**: 200%・読み上げ・キーボード・吹き出し・ダーク・強制カラーで、変更前と同じに使えることを E2E で確かめる。

**Independent Test**: 下の T010 の E2E が通る。

### Tests for User Story 3

- [x] T010 [US3] `e2e/back-link-inline-title.spec.ts` に `test.describe('US3: …')` を足す。4か所(T007 と同じ)について: (a) 360px で `document.documentElement.style.fontSize = '200%'` にした後、`.back-link-heading` の `scrollWidth − clientWidth ≤ 0`、h1 の右端 ≤ 360、アイコンと h1 の矩形が重ならない、アイコンが 44px × 44px 以上(US3-1、FR-007、SC-003)、(b) DOM で `a.back-link` が h1 より前、h1 が1つ(US3-2、FR-006)、(c) `tabTo`(`e2e/helpers/keyboard.ts`)で戻るアイコンを選ぶと `outlineStyle` が `none` でなく、アイコンの中心で `elementFromPoint` がリンク(またはその中)を返す(US3-3)、(d) フォーカス中の `.icon-link__name` が 360px の画面の中にあり、その中心で `elementFromPoint` が吹き出し(またはその中)を返し、Esc で消える(US3-4、FR-007)、(e) `colorScheme: 'dark'` と `forcedColors: 'active'` で、アイコンと h1 の色が背景の色と違う(US3-5)。これらは「変更前と同じ」ことの確認で、T005・T009 の後に通る想定。失敗したものがあれば、`apps/web/src/styles.css` の 055 の規則を直す変更を同じタスクのコミットに含め(仕様は変えない)、research.md §2・§3 に理由を追記する。通ることを確かめてコミットする

---

## Phase 4: Polish & Cross-Cutting Concerns

- [ ] T011 (確認のタスク) `npm run verify`(型検査・lint・Vitest・`npm audit`・secretlint)と `npm run test:e2e` を実行し、すべて成功することを確かめる。サーバーのテストを変えずに通す(FR-008)。quickstart.md の「手で確かめる」の 1〜7 を、可能な範囲で確かめる → **最終の push**

---

## 受け入れ条件との対応

| spec | タスク |
|---|---|
| US1-1・US1-2(同じ行、右側) | T003(a)、T005 |
| US1-3(戻るアイコンだけの行がない、下の順序) | T003(d)、T002、既存 `diary-subpage.test.tsx` の DOM 順 |
| US1-4(360/1280 で1行、文字の大きさ) | T003(c)、既存 `simplify-titles.spec.ts` の h1 の大きさ・1行のテスト |
| US1-5(押す・Enter で閲覧画面) | 既存 `simplify-titles.spec.ts`「goes back to the diary view …」(変えずに通す。T011) |
| US2-1・US2-2(日記がある日・ない日) | T006、T007(a)、T009 |
| US2-3(360px の折り返し、省略なし) | T007(b) |
| US2-4(3つのページで同じ位置) | T007、T008 |
| US3-1(200%・横スクロールなし・重ならない・44px) | T010(a) |
| US3-2(読み上げの順、h1 1つ) | T010(b)、T001(b) |
| US3-3(Tab の順、フォーカスの枠) | T010(c) |
| US3-4(吹き出し、Esc) | T010(d)、既存 `back-link.test.tsx` の Esc |
| US3-5(ダーク・強制カラー) | T010(e) |
| FR-001〜FR-004 | T001〜T009 |
| FR-005(変えないもの) | 既存のテストを変えずに通す(T011)、T006 |
| FR-006・FR-007 | T010 |
| FR-008(データ・権限・URL を変えない) | サーバーの変更なし。既存の 404・他人の URL のテスト(T011) |
| Edge Cases(読み込み中・エラーは表示しない) | 既存 `diary-subpage.test.tsx`・`friends-page.test.tsx` の 404 のテスト(T011) |
| Edge Cases(縦のそろえ方・長い見出し・吹き出し) | T003(b)、T007、T010(d) |
| SC-001〜SC-004 | T003、T007、T010、T011 |

## Dependencies & Execution Order

- **US1(Phase 1)**: T001・T002・T003 は並行可 → T004(T001・T002 を通す)→ T005(T003 を通す)
- **US2(Phase 2)**: US1 の後(`BackLinkHeading` と CSS が必要)。T006・T007・T008 は並行可 → T009
- **US3(Phase 3)**: US2 の後(4か所すべてで確かめるため)
- **Polish**: すべての後

## Parallel Example

```text
# US1 のテストは別ファイルなので同時に書ける
T001 apps/web/tests/back-link.test.tsx
T002 apps/web/tests/diary-subpage.test.tsx
T003 e2e/back-link-inline-title.spec.ts

# US2 のテストも同様
T006 apps/web/tests/friends-page.test.tsx
T007 e2e/back-link-inline-title.spec.ts
T008 e2e/simplify-titles.spec.ts
```

## Implementation Strategy

1. **MVP**: Phase 1(US1)で、要望のスクリーンショットの「いいね」のページとコメントのページが直る(3つのページの配置がそろうまで push しない)。
2. **そろえる**: Phase 2(US2)で日付のみんなの日記を置き換え、3つのページの配置をそろえる(046 FR-011 を 055 FR-004 に置き換えた E1 もここ)。P2 で push。
3. **確認**: Phase 3(US3)と Polish で、使いやすさが変わらないことと品質ゲートを確かめる。
