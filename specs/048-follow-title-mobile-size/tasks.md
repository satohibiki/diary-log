---

description: "フォローの画面の一覧の見出しをスマートフォンで小さくする の実装タスク"
---

# Tasks: フォローの画面の一覧の見出しをスマートフォンで小さくする

**Input**: Design documents from `/specs/048-follow-title-mobile-size/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD)により、実装(CSS)の前にテストを置く。見た目だけの調整は TDD の対象外だが、046 と同じく先に E2E を書き、変更前に失敗することを確かめてから CSS を足す。

**Organization**: ユーザーストーリーは US1 の1つだけ。1つのタスクは1回のコミットで終わる大きさにする。「(確認のタスク)」はテストを実行するだけで、コミットを作らない(tasks.md の更新を除く)。

**計画で済んでいること**: 依存の追加・部品の変更・サーバー・`packages/shared`・DDL・保存形式・ADR はない(plan.md、research.md §5)。Setup・Foundational のフェーズは不要。

**始める前に**: 新しい作業ディレクトリでは `npm ci` を実行する。pre-push フック(`.githooks/pre-push`)の `npm run verify` が `tsc` を使うため、依存がないと push できない(plan.md「作業メモ」)。

## 既存テストの変更の記録(憲章 V)

既存テストの変更・削除・期待値の緩和はない(research.md §6)。research.md §6 の表にない既存テストが失敗した場合は、実装を止めて表に追記してから進める。

## push の区切り(品質ゲート)

E2E は pre-push では動かない。T001 の E2E は T003 の CSS までは失敗するので、**T001〜T003 は T003 まで push しない**。各区切りの push の前に、下の E2E をローカルで実行して成功を確かめる。

| 区切り | 最後のタスク | push の前に実行する E2E |
|---|---|---|
| P1 | T003 | `e2e/follow-title-mobile-size.spec.ts`、`e2e/simplify-titles.spec.ts`、`e2e/social.spec.ts` |
| 最終 | T004 | すべての E2E(`npm run test:e2e`) |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1)

---

## Phase 1: User Story 1 - スマートフォンでフォローの画面を開くと、一覧の見出しがページの見出しより大きくない (Priority: P1) 🎯 MVP

**Goal**: 480px 以下でだけ、フォローの画面の5つの一覧の見出し(h2)を `1.125rem`(18px 相当)にする。481px 以上・ほかの画面は変えない(FR-001〜FR-006)。

**Independent Test**: 360px で `/connections` を開き、5つの h2 の計算後の `font-size` が `18px`、h1 が `20px` であること。1280px では h2 が `24px` のままであること。

### Tests for User Story 1 ⚠️

- [ ] T001 [P] [US1] 新規 `e2e/follow-title-mobile-size.spec.ts` を作る(ファイルの先頭に `// 048: フォローの画面の一覧の見出しをスマートフォンで小さくする`)。`e2e/simplify-titles.spec.ts` と同じ helpers(`./helpers/test.ts` の `expect`/`test`、`uniqueHandle`、`seedUser`・`seedFollow`・`signInAs`)と、同じ `fontSizeOf`(`getComputedStyle(el).fontSize`)を使う。シード: 利用者 A と、A を承認済みでフォローする B(`seedFollow(B, A)`)。A でログインし、「フォロワー」に B が1人、ほかの4つは空の状態にする。見出しは `page.getByRole('heading', { level: 2, name })` で5つ(「承認待ちの申請」「フォロワー」「フォロー中」「申請中」「ブロック中」)を取る。`test.describe('US1: the follow list headings on a narrow screen')` に次を書く:
  - (a) 幅 360px と 480px で、5つの h2 がすべて `18px`、h1 が `20px`(US1-1・US1-2、FR-001〜FR-003、SC-001)
  - (b) 幅 481px と 1280px で、5つの h2 がすべて `24px`、h1 が `32px`(US1-3、FR-001、SC-002、Edge Cases の境目)
  - (c) 幅 360px と 1280px で、「フォロワー」の一覧の B の名前のリンク(`.user-list a`)・`.user-list small`・`.user-list button`・空のときの文言(`p.hint`)の `fontSize` がそれぞれ同じ(US1-5、FR-005)
  - (d) 幅 360px で `/profile` の h2「データ」、`/settings/security` の h2、`/privacy` の h2「保存するもの」の `fontSize` が、幅 1280px と同じ(US1-6、SC-004)
  - (e) 幅 360px で、046 の E2E と同じく `networkidle` の後に `document.documentElement.style.fontSize = '200%'` にし、5つの h2 の `fontSize` が `body` より大きく、`document.documentElement.scrollWidth <= document.documentElement.clientWidth`(US1-4、FR-004、SC-003)。横スクロールの確認が 048 の CSS なしでも失敗する場合は、research.md §4 の補足に従い、実装を止めて相談する
  - ローカルで `npx playwright test e2e/follow-title-mobile-size.spec.ts` を実行し、(a) が h2 の `24px` で失敗し、(b)(c)(d)(e) が成功することを確かめてコミットする(`test: add e2e for follow list heading size on mobile (048)`)
- [ ] T002 [P] [US1] `apps/web/tests/social.test.tsx` の `describe('ConnectionsPage')` に、CSS の規則 `.connections h2` が前提とする構造のテストを追加する(contracts/ui.md C2、US1-7): 一覧を読み込んだ後、(1) h2 が `.connections` の中にちょうど5つあり、文言がこの順で「承認待ちの申請」「フォロワー」「フォロー中」「申請中」「ブロック中」、(2) h1「フォロー」が1つで、5つの h2 より前にある(`compareDocumentPosition`)、(3) `getByRole('region', { name: <見出しの文言> })` で5つの `section` が見つかる。既存のテストのモック(同じ `describe` の既存のテストの `api` の応答の作り方)に合わせる。既存のテストは変えない。今の部品で成功することを確かめてコミットする(構造を固定するテストのため、実装の前から成功する。`test: pin connections heading structure (048)`)

### Implementation for User Story 1

- [ ] T003 [US1] `apps/web/src/styles.css` の 046 の `@media (max-width: 30rem) { h1 { font-size: 1.25rem; } }` のブロックの中、`h1` の規則の後に `.connections h2 { font-size: 1.125rem; }` を足す。新しいメディアクエリは書かない(research.md §1)。ブロックの上のコメントに「048: フォローの画面の一覧の見出し(.connections h2)は、日記の見出し(.diary-page__heading h2)と同じ 1.125rem にし、h1 > h2 > 本文 の順を保つ(048 FR-001〜FR-004)。ほかの画面の h2 は変えない」を追記し、046 のコメントの「h2・h3・本文・ボタンは変えない(FR-007)」が 048 のこの規則を除くことがわかるようにする。T001 を通し、push の区切り P1 の E2E と `npm run verify` を実行してから push する(`feat: shrink follow list headings on mobile (048)`) → **P1**

**Checkpoint**: US1 完了。spec.md のすべての受け入れ条件(US1-1〜US1-7)を自動テストで確かめられる。

---

## Phase 2: Polish & Cross-Cutting Concerns

- [ ] T004 (確認のタスク)`npm run verify` と `npm run test:e2e` を実行し、すべて成功することを確かめる。quickstart.md の「手で確かめる手順」1〜8 を 360px・1280px で確かめる。tasks.md の T001〜T004 に印を付けてコミットし、push する(`docs: mark all tasks done (048)`) → **最終**

---

## 受け入れ条件とタスクの対応

| spec | 内容 | タスク |
|---|---|---|
| US1-1 / SC-001 / FR-002 | 360px で「フォロワー」「フォロー中」が 18px、h1(20px)より小さく本文より大きい | T001 (a)、T003 |
| US1-2 / FR-003 | ほかの3つも同じ大きさ | T001 (a)、T003 |
| US1-3 / SC-002 / FR-001 | 481px 以上(1280px)では変わらない。境目 480px / 481px | T001 (b)、T003 |
| US1-4 / SC-003 / FR-004 | 文字 200% で本文より小さくならず、横スクロールなし | T001 (e)、T003(`rem`) |
| US1-5 / FR-005 | h1・名前・ID・ボタン・空のときの文言は変わらない | T001 (a)(c) |
| US1-6 / SC-004 | ほかの画面の h2 は変わらない | T001 (d)、T003(セレクターを `.connections` に限る) |
| US1-7 / FR-005 | h1 の下に5つの h2、各一覧の名前として読み上げる | T002 |
| FR-006 / SC-004 | データ・応答・権限を変えない | T003(CSS だけ)、T004(既存のテスト・サーバーのテストを変えずに通す) |
| Edge Cases(空の一覧・読み込めないとき・ダーク/強制カラー) | 空でも見出しは同じ大きさ / エラーのときは描かない / 色は変えない | T001(4つの空の一覧で確かめる)、T002 の前提(既存の部品の分岐を変えない)、T003(大きさだけ) |

## Dependencies & Execution Order

- T001 と T002 は別のファイルで互いに依存しない([P])。
- T003 は T001 の後(T001 の失敗を T003 で通す)。T002 とは独立。
- T004 はすべての後。

## Parallel Example: User Story 1

```text
T001 e2e/follow-title-mobile-size.spec.ts
T002 apps/web/tests/social.test.tsx
→ T003 apps/web/src/styles.css
→ T004 確認
```

## Implementation Strategy

US1 だけで MVP が完成する。T001〜T003 を1回の push(区切り P1)で出し、T004 で全体を確かめる。
