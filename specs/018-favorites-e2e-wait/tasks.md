---

description: "お気に入りの E2E が一覧の読み込み前に失敗しないよう待ち方を直す の実装タスク"
---

# Tasks: お気に入りの E2E が一覧の読み込み前に失敗しないよう待ち方を直す

**Input**: Design documents from `/specs/018-favorites-e2e-wait/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/favorites-e2e.md, quickstart.md

**Tests**: この Feature の変更はテストそのもの(`e2e/diary-favorites.spec.ts` の US5-1)だけで、アプリの動作を変えるコードはない。憲章 V の「不具合を再現して失敗するテストを先に」は、修正の前に、修正前のテストが失敗する状況を観察・再現して記録すること(T001、T002)で満たす(FR-004、SC-003)。テストの修正(T003)はその後に行う。

**Organization**: Phase 2 で原因を確かめ(ゲート)、Phase 3(US1)でテストを直して webkit で確かめ、Phase 4(US2)で他の環境・他のテストへの影響がないことを確かめる。1つのタスクは1回のコミットで終わる大きさにする。

**変更してよいファイル**: `e2e/diary-favorites.spec.ts` と、記録の `specs/018-favorites-e2e-wait/verification.md` だけ。`apps/`・`packages/`・`playwright.config.ts`・`e2e/helpers/` は変更しない(FR-005、SC-004、research §4)。

**禁止する直し方(FR-003)**: 固定時間の待機(`waitForTimeout` など)、制限時間の延長(`test.setTimeout`、アサーション・操作の `{ timeout }`)、`retries`、`test.skip`・`fixme`・`fail`、プロジェクトの除外、通信を止める・遅らせる `page.route` の常設、期待値の緩和(`toContainText` への変更、件数・順序の確認の省略)。

**差し戻しの条件**: T001・T002 の結果、または修正後の確認(T004〜T006)が research §2 の判断と異なる場合は、テストを直して合わせず、作業を止めて要件定義(Requirements Analyst)へ差し戻す。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1、US2)

---

## Phase 1: Setup

依存関係・設定の追加はない。

---

## Phase 2: Foundational(修正前の原因の確認。ゲート)

**Purpose**: 修正前のテストが、一覧の読み込みの前に読み取ると `[]` で失敗し、読み込み後なら期待どおりの一覧になることを確かめる(FR-004、SC-003)。ここで判断と異なれば以降に進まない。

- [X] T001 修正前の自然な失敗を観察し、`specs/018-favorites-e2e-wait/verification.md` を新規作成して記録する(quickstart §1、research §2-1)。`e2e/` は変更しない:
  - 冒頭に実行日・コミット・Playwright のバージョンを書く(plan「SC-003 の記録方法」)
  - `npx playwright test e2e/diary-favorites.spec.ts -g "US5-1" --project=webkit --repeat-each=15` を実行し、合格・失敗の回数を記録する
  - 失敗したそれぞれについて、エラーの出力と `test-results/**/error-context.md`・トレースで (a) 失敗した行が並び順の確認(`toEqual`、修正前の `e2e/diary-favorites.spec.ts:244`)であること、(b) 受け取った値が `[]` であること、を確かめて記録する(トレースのファイル自体はコミットしない)
  - 失敗が 0 回なら、回数をそのまま記録して T002 に進む(T002 で決定的に確かめる)
  - (a)・(b) と異なる失敗があれば、差し戻しの条件に当たる。記録をコミットして止める
- [X] T002 一覧の読み込みを保留した状態で、修正前の判定が毎回 `[]` で失敗し、修正後の判定が毎回合格することを決定的に確かめ、`verification.md` に記録する(quickstart §2、research §2-2、SC-003、US1-4、US1-5):
  - コミットしない一時的なテスト `e2e/tmp-018-repro.spec.ts` を作る。US5-1 のテストの手順(データの用意・エクスポート・インポート・カレンダーの確認)を `diary-favorites.spec.ts` から写し、インポート先のページで、共通メニューの「お気に入り」を押す**前**に `**/api/v1/me/favorites` の GET を保留する `page.route` を登録する
  - **修正前の版**: 見出しの表示を確かめた後に `allTextContents()` で読み、`toEqual(['ほぞんの さん', 'ほぞんの いち'])` で比べる。保留した通信は `finally` で `route.continue()` する
  - **修正後の版**: `const check = expect(locator).toHaveText(['ほぞんの さん', 'ほぞんの いち']);` でアサーションを開始し、`await expect(locator).toHaveCount(0)` で一覧がまだ空であることを確かめてから `route.continue()` で応答を通し、`await check` する
  - 4つのプロジェクトで `npx playwright test e2e/tmp-018-repro.spec.ts --repeat-each=5` を実行し、修正前の版は 20 回すべて `[]` を受け取って失敗、修正後の版は 20 回すべて合格することを記録する。再現用のテストの要点(route の条件、保留と `route.continue()` の時点)と失敗のメッセージの抜粋も記録する
  - 実行後に `e2e/tmp-018-repro.spec.ts` を削除する(コミットに含めない)
  - 修正前の版が `[]` 以外で失敗する・合格する、または修正後の版が失敗する場合は、差し戻しの条件に当たる。記録をコミットして止める

**Checkpoint**: 原因が spec の「原因の切り分け」と一致し、修正方針(配列の `toHaveText`)がその状況で合格することを確認できた。修正に進んでよい。

---

## Phase 3: User Story 1 - お気に入りの引き継ぎの E2E が webkit で安定して合格する (Priority: P1) 🎯 MVP

**Goal**: US5-1 のテストが、インポート先のお気に入り画面で一覧の件数と順序が揃うまで待ってから判定する。

**Independent Test**: webkit で該当のテストを連続 30 回実行し、すべて合格する。

### Implementation for User Story 1(テストの修正)

- [X] T003 [US1] `e2e/diary-favorites.spec.ts` の `round-trips favorites to another account and shows them on the favorites page and the calendar (US5-1, SC-005)` を直す(contracts/favorites-e2e.md §2、research §3):
  - `expect(await otherPage.locator('article.diary-page .ruled-text').allTextContents()).toEqual(['ほぞんの さん', 'ほぞんの いち']);` を `await expect(otherPage.locator('article.diary-page .ruled-text')).toHaveText(['ほぞんの さん', 'ほぞんの いち']);` に置き換える(FR-001、FR-002、FR-006、US1-2、US1-3)
  - 見出しの確認(直前の行)、`finally` の `other.close()`、テスト名、他のテスト(US2 を含む)は変えない
  - webkit で1回実行して合格することを確かめてからコミットする(例: `test: wait for the favorites list before checking its order (018)`)
- [X] T004 [US1] webkit で連続 30 回(再試行なし)実行し、結果を `verification.md` に記録する(SC-001、US1-1、quickstart §3): `npx playwright test e2e/diary-favorites.spec.ts -g "US5-1" --project=webkit --repeat-each=30`。1回でも失敗したら、失敗の場所と受け取った値を記録し、待ち方の不足か原因の判断の誤りかを切り分ける。原因の判断の誤り(一覧の読み込み後でも期待と違う)なら差し戻しの条件に当たる。待ち方の不足なら FR-003 の範囲で T003 を直して 30 回をやり直す

**Checkpoint**: webkit で安定して合格する(MVP)。

---

## Phase 4: User Story 2 - 他の環境と他のテストに影響しない (Priority: P2)

**Goal**: 修正が他のプロジェクトや同じファイル・E2E 全体の結果を悪くしないことを確かめる。

**Independent Test**: chromium・firefox・mobile-360 で該当のテストを連続 10 回ずつ、同じファイルの全テストを 4 つのプロジェクトで、E2E 全体を1回実行する。

- [X] T005 [US2] chromium・firefox・mobile-360 のそれぞれで該当のテストを連続 10 回(再試行なし)実行し、結果を `verification.md` に記録する(SC-002、US2-1): `npx playwright test e2e/diary-favorites.spec.ts -g "US5-1" --project=chromium --project=firefox --project=mobile-360 --repeat-each=10`
- [X] T006 [US2] `npx playwright test e2e/diary-favorites.spec.ts`(4つのプロジェクト)と `npm run test:e2e`(E2E 全体)を実行し、結果を `verification.md` に記録する(US2-2、US2-3、SC-005)。失敗したテストがあれば、main(修正前)でも同じテストが失敗するかを確かめ、修正による新たな失敗でないことを記録する。修正による新たな失敗なら T003 に戻る

**Checkpoint**: すべての受け入れ条件を確認できた。

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T007 差分と品質ゲートを確かめ、`verification.md` に記録する(SC-004、FR-003、FR-005、憲章「品質ゲート」。quickstart §4):
  - `git diff --stat origin/main...HEAD -- apps packages playwright.config.ts e2e/helpers` が空であること
  - `git diff origin/main...HEAD -- e2e` に `waitForTimeout`・`setTimeout`・`retries`・`test.skip`/`fixme`/`fail`・`page.route`・`timeout:` が含まれないこと、`e2e/tmp-018-repro.spec.ts` が含まれないこと
  - `npm run verify` が成功すること
  - 下の「受け入れ条件の対応」の各行の結果(確認したタスクと合否)を記入する

---

## Dependencies & Execution Order

### Phase Dependencies

- **Foundational(Phase 2)**: T001 → T002(同じ `verification.md` に書くため順に)。**ゲート**: 差し戻しの条件に当たれば Phase 3 以降に進まない
- **US1(Phase 3)**: Phase 2 の後。T003 → T004
- **US2(Phase 4)**: T004 の後。T005 → T006(同じ `verification.md` に書くため順に。実行自体は独立)
- **Polish(Phase 5)**: すべての後

### Parallel Opportunities

- `workers: 1` の設定と、記録のファイルを共有するため、並行して進めるタスクはない。

---

## 受け入れ条件の対応

| 受け入れ条件・成功基準 | タスク |
|---|---|
| US1-1(webkit で連続 30 回合格)、SC-001 | T004 |
| US1-2(一覧の項目の表示を待ってから確かめる)、FR-001 | T003(T002 の修正後の版で、空の一覧で判定しないことを確認) |
| US1-3(2件だけ・「ほぞんの さん」→「ほぞんの いち」を緩めずに確認)、FR-002 | T003 |
| US1-4(読み込み前に読む状況で修正前のテストが毎回 `[]` で失敗)、FR-004、SC-003 | T001、T002 |
| US1-5(読み込みを遅らせた状態で修正後のテストが合格)、SC-003 | T002 |
| US2-1(chromium・firefox・mobile-360 で連続 10 回合格)、SC-002 | T005 |
| US2-2(`diary-favorites.spec.ts` の全テストが4つのプロジェクトで合格) | T006 |
| US2-3(E2E 全体で新たな失敗なし)、SC-005 | T006 |
| FR-003(禁止する直し方を使わない) | T003、T007 |
| FR-005、SC-004(アプリ・設定の変更なし) | T007 |
| FR-006(件数と順序が揃うまで待ってから判定) | T003(配列の `toHaveText`)、T002 |
| Edge Case: 一覧の読み込みの失敗で合格しない、失敗の内容が分かる | T003(制限時間の後に受け取った配列を示して失敗) |
| Edge Case: 一覧が途中まで表示された時点で判定しない | T003(件数の一致まで再判定) |
| Edge Case: 余分な項目があれば失敗する | T003(件数の一致を求める) |
| Edge Case: 途中で失敗してもインポート先のコンテキストを閉じる | T003(既存の `finally` を保つ) |

## Implementation Strategy

1. T001・T002 で原因と修正方針を確かめる(ゲート)。判断と異なれば差し戻して終える
2. T003 でテストを直し、T004 で webkit の安定を確かめる(MVP)
3. T005・T006 で他の環境・他のテストへの影響がないことを確かめる
4. T007 で差分と品質ゲートを確かめ、記録を仕上げる
