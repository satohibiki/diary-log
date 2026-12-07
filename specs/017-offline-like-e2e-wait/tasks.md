---

description: "オフライン「いいね」の E2E が時間切れしないよう待ち方を直す の実装タスク"
---

# Tasks: オフライン「いいね」の E2E が時間切れしないよう待ち方を直す

**Input**: Design documents from `/specs/017-offline-like-e2e-wait/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/offline-like-e2e.md, quickstart.md

**Tests**: この Feature の変更はテストそのもの(`e2e/diary-reactions.spec.ts` の US1-6)だけで、アプリの動作を変えるコードはない。憲章 V の「不具合を再現して失敗するテストを先に」は、修正の前に、修正前のテストが失敗する状況を観察・再現して記録すること(T001、T002)で満たす(FR-004、SC-003)。テストの修正(T003)はその後に行う。

**Organization**: Phase 2 で原因を確かめ(ゲート)、Phase 3(US1)でテストを直して mobile-360 で確かめ、Phase 4(US2)で他の環境・他のテストへの影響がないことを確かめる。1つのタスクは1回のコミットで終わる大きさにする。

**変更してよいファイル**: `e2e/diary-reactions.spec.ts` と、記録の `specs/017-offline-like-e2e-wait/verification.md` だけ。`apps/`・`packages/`・`playwright.config.ts`・`e2e/helpers/` は変更しない(FR-005、SC-004、research §5)。

**禁止する直し方(FR-003)**: 固定時間の待機(`waitForTimeout` など)、制限時間の延長(`test.setTimeout`、アサーション・操作の `{ timeout }`)、`retries`、`test.skip`・`fixme`・`fail`、プロジェクトの除外、通信を止める・遅らせる `page.route` の常設。

**差し戻しの条件**: T001・T002 の結果、または修正後の確認(T004〜T006)が research §2 の判断と異なる場合は、テストを直して合わせず、作業を止めて要件定義(Requirements Analyst)へ差し戻す。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1、US2)

---

## Phase 1: Setup

依存関係・設定の追加はない。

---

## Phase 2: Foundational(修正前の原因の確認。ゲート)

**Purpose**: 修正前のテストが、反応の欄の読み込みの前にオフラインになったときに「いいね」のボタンの `click()` で時間切れになることを確かめる(FR-004、SC-003)。ここで判断と異なれば以降に進まない。

- [X] T001 修正前の自然な失敗を観察し、`specs/017-offline-like-e2e-wait/verification.md` を新規作成して記録する(quickstart §1、research §2-1)。`e2e/` は変更しない:
  - `npx playwright test e2e/diary-reactions.spec.ts -g "US1-6" --project=mobile-360 --repeat-each=10` を実行し、合格・失敗の回数を記録する
  - 失敗したそれぞれについて、`test-results/**/error-context.md` とトレースで (a) 失敗した行が「いいね」のボタンの `click()` で時間切れであること、(b) 反応の欄が「反応を読み込めませんでした」と「再読み込み」で、「いいね」のボタンがないこと、(c) `GET .../likes` または `.../comments` がオフラインの後に失敗していること、を確かめて記録する(トレースのファイル自体はコミットしない)
  - 失敗が 0 回だった場合は、もう一度 `--repeat-each=10` を実行し、それでも 0 回なら回数をそのまま記録して T002 に進む(T002 で決定的に確かめる)
  - (a)〜(c) と異なる失敗があれば、差し戻しの条件に当たる。記録をコミットして止める
- [X] T002 修正前のテストの手順が、反応の欄の読み込みの前にオフラインになると毎回失敗することを、決定的に再現して `verification.md` に記録する(quickstart §2、research §2-2、SC-003):
  - コミットしない一時的なテスト `e2e/tmp-017-repro.spec.ts` を作る。修正前の US1-6 と同じ手順(`world` の作り方も同じ。必要な部分は `diary-reactions.spec.ts` から写す)で、`goto` の前にフォロワーのページで `**/api/v1/users/*/diaries/*/likes` の GET を保留する `page.route` を登録し、`setOffline(true)` の直後に解決する Promise を待ってから `route.abort('internetdisconnected')` する
  - 4つのプロジェクトで `--repeat-each=5` を実行し、20 回すべてが「いいね」のボタンの `click()` での時間切れで失敗し、画面が「反応を読み込めませんでした」であることを記録する。再現用のテストの要点(route の条件と abort の時点)も記録に書く
  - 実行後に `e2e/tmp-017-repro.spec.ts` を削除する(コミットに含めない)
  - 毎回同じ形で失敗しない、または別の形で失敗する場合は、差し戻しの条件に当たる。記録をコミットして止める

**Checkpoint**: 原因が spec の「原因の切り分け」と一致することを確認できた。修正に進んでよい。

---

## Phase 3: User Story 1 - オフライン「いいね」の E2E が mobile-360 で安定して合格する (Priority: P1) 🎯 MVP

**Goal**: US1-6 のテストが、反応の欄の読み込みの後にオフラインにし、押した「いいね」の失敗の通知と、付いていない表示のままであることを確かめる。

**Independent Test**: mobile-360 で該当のテストを連続 30 回実行し、すべて合格する。

### Implementation for User Story 1(テストの修正)

- [ ] T003 [US1] `e2e/diary-reactions.spec.ts` の `keeps the display and shows an error when pressed offline (US1-6)` を直す(contracts/offline-like-e2e.md §2、research §3・§4):
  - 本文の表示の確認(既存)の後、`setOffline(true)` の**前**に、`const like = w.followerPage.getByRole('button', { name: 'いいね', exact: true });` を定義し、`await expect(like).toHaveAttribute('aria-pressed', 'false');` と `await expect(like).toBeEnabled();` を待つ(FR-001、US1-2)
  - 押した後の通知の確認を、画面全体の `getByRole('alert')` から、`w.followerPage.locator('.like-button').filter({ has: like }).getByRole('alert')` に絞り、`toHaveText('インターネットに接続できません。接続を確認してから、もう一度お試しください')` で完全一致を確かめる(FR-002、FR-006、US1-3)
  - 押した後の `aria-pressed="false"` の確認(既存)は残す。`setOffline(false)` と `finally` の `w.close()` も変えない(Edge Cases)
  - 同じロケーターは `like` を使い回す(憲章 VII)。テスト名は変えない
  - mobile-360 で1回実行して合格することを確かめてからコミットする
- [ ] T004 [US1] mobile-360 で連続 30 回(再試行なし)実行し、結果を `verification.md` に記録する(SC-001、US1-1、quickstart §3): `npx playwright test e2e/diary-reactions.spec.ts -g "US1-6" --project=mobile-360 --repeat-each=30`。1回でも失敗したら、失敗の場所と画面の状態を記録し、待ち方の不足か原因の判断の誤りかを切り分ける。原因の判断の誤りなら差し戻しの条件に当たる。待ち方の不足なら FR-003 の範囲で T003 を直して 30 回をやり直す

**Checkpoint**: mobile-360 で安定して合格する(MVP)。

---

## Phase 4: User Story 2 - 他の環境と他のテストに影響しない (Priority: P2)

**Goal**: 修正が他のプロジェクトや同じファイル・E2E 全体の結果を悪くしないことを確かめる。

**Independent Test**: chromium・firefox・webkit で該当のテストを連続 10 回ずつ、同じファイルの全テストを 4 つのプロジェクトで、E2E 全体を1回実行する。

- [ ] T005 [US2] chromium・firefox・webkit のそれぞれで該当のテストを連続 10 回(再試行なし)実行し、結果を `verification.md` に記録する(SC-002、US2-1): `npx playwright test e2e/diary-reactions.spec.ts -g "US1-6" --project=chromium --project=firefox --project=webkit --repeat-each=10`
- [ ] T006 [US2] `npx playwright test e2e/diary-reactions.spec.ts`(4つのプロジェクト)と `npm run test:e2e`(E2E 全体)を実行し、結果を `verification.md` に記録する(US2-2、US2-3、SC-005)。失敗したテストがあれば、main(修正前)でも同じテストが失敗するかを確かめ、修正による新たな失敗でないことを記録する。修正による新たな失敗なら T003 に戻る

**Checkpoint**: すべての受け入れ条件を確認できた。

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T007 差分と品質ゲートを確かめ、`verification.md` に記録する(SC-004、FR-003、FR-005、憲章「品質ゲート」。quickstart §4):
  - `git diff --stat origin/main...HEAD -- apps packages playwright.config.ts e2e/helpers` が空であること
  - `git diff origin/main...HEAD -- e2e` に `waitForTimeout`・`setTimeout`・`retries`・`test.skip`/`fixme`/`fail`・`page.route`・`timeout:` が含まれないこと、`e2e/tmp-017-repro.spec.ts` が含まれないこと
  - `npm run verify` が成功すること
  - spec の受け入れ条件と SC の対応表(下の「受け入れ条件の対応」)の結果を記入する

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
| US1-1(mobile-360 で連続 30 回合格)、SC-001 | T004 |
| US1-2(オフラインの時点で反応の欄の読み込みが終わり、「いいね」のボタンが付いていない状態)、FR-001 | T003 |
| US1-3(エラーの通知と付いていない表示のままを、緩めずに確認)、FR-002 | T003 |
| US1-4(読み込みの前にオフラインで修正前のテストが毎回失敗)、FR-004、SC-003 | T001、T002 |
| US2-1(chromium・firefox・webkit で連続 10 回合格)、SC-002 | T005 |
| US2-2(`diary-reactions.spec.ts` の全テストが4つのプロジェクトで合格) | T006 |
| US2-3(E2E 全体で新たな失敗なし)、SC-005 | T006 |
| FR-003(禁止する直し方を使わない) | T003、T007 |
| FR-005、SC-004(アプリ・設定の変更なし) | T007 |
| FR-006(押した「いいね」の通知だけを確認) | T003 |
| Edge Case: 反応の欄の読み込み自体の失敗をオフラインの「いいね」の失敗と取り違えない | T003(オフラインの前のボタンの待機で失敗する) |
| Edge Case: 別の `role="alert"` で合格しない | T003(`.like-button` に絞り、文言の完全一致) |
| Edge Case: オフラインの状態を後続のテストへ持ち越さない | T003(既存の `finally` の後始末を保つ) |

## Implementation Strategy

1. T001・T002 で原因を確かめる(ゲート)。判断と異なれば差し戻して終える
2. T003 でテストを直し、T004 で mobile-360 の安定を確かめる(MVP)
3. T005・T006 で他の環境・他のテストへの影響がないことを確かめる
4. T007 で差分と品質ゲートを確かめ、記録を仕上げる
