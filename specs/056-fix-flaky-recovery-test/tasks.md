---

description: "サーバーの結合テスト（recovery.test.ts）の不安定な失敗の再現と、待ち方をそろえる修正 の実装タスク"
---

# Tasks: サーバーの結合テスト（recovery.test.ts）が CI で不安定に失敗する原因を確かめ、待ち方をそろえて直す

**Input**: Design documents from `/specs/056-fix-flaky-recovery-test/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/recovery-mail-wait.md, quickstart.md

**Tests**: 不具合（待ち方の欠陥）を**再現して失敗するテストを先に**書き（T003）、補助の振る舞いのテストも先に書いてから（T005）、補助を作る（T006）。テストだけのコミット（T003・T005）と記録（T004）は、通す実装のコミット（T006）ができるまで push しない（品質ゲート）。

**Organization**: 「（確認のタスク）」はコミットを作らず、実行して区切りを確かめるだけのタスク。「（条件: …）」は、その条件のときだけ行う。1 つのタスクは 1 回のコミットで終わる大きさにする。push する時点のコミットでは `npm run verify` が通るようにする。

**変えないもの（全タスク共通、FR-006・FR-008・FR-013・SC-005・SC-006）**: `apps/server/src/` のすべて、`vitest.config.ts`（`testTimeout` など）、`.github/workflows/`、`lastOtp`、各テストの手順と期待値（状態コード・件数・宛先・件名）、`log-safety.test.ts` のログの出力を待つ 20ms、`account-delete.test.ts` などほかの固定の待ち時間。テストの削除・`skip`・`todo`・`retry` の追加、固定の待ち時間の延長をしない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる（別ファイル、依存なし）
- **[Story]**: US1（原因が再現で確かめられる）、US2（CI で安定して成功する）、US3（アプリの安全な性質が変わらない）

---

## Phase 1: Setup

- [x] T001 （確認のタスク）`git fetch` してフィーチャーブランチを最新にし、`git diff origin/main --name-only` が `specs/056-fix-flaky-recovery-test/` だけであることを確かめる。`docker compose up -d` の後、`npx vitest run --project server-integration apps/server/tests/integration/recovery.test.ts apps/server/tests/integration/log-safety.test.ts` が今のまま成功することを確かめる（修正の前の手元の基準。US1-3 の前提）

---

## Phase 2: Foundational（遅れの条件。US1・US2 の両方が使う）

- [x] T002 `apps/server/tests/helpers/app.ts` の `buildTestContext` に `mailDelayMs?: number`（既定 0）を足す。テスト用の `sendMail` が、`mailDelayMs > 0` なら `node:timers/promises` の `setTimeout(mailDelayMs)` を待ってから、今のとおり `failMail` で失敗するか outbox に入れる（contracts/recovery-mail-wait.md、data-model.md §2）。既定 0 では今と同じ動作で、既存のテストはすべて通る。`AppDeps`・`apps/server/src/` は変えない。コミット: `test: add a mail delay option to the test context (056)`

**push の区切り**: T002 の後、`npm run verify` が通れば push してよい。

---

## Phase 3: User Story 1 - 失敗の原因が再現で確かめられる (Priority: P1) 🎯 MVP

**Goal**: 送信の処理が 20ms より遅れる条件で、修正の前のテストが CI と同じ箇所・エラーで毎回失敗することを確かめ、記録する（FR-001〜FR-003、SC-001 の前半）。

**Independent Test**: quickstart.md Q2 で、遅れありの条件の対象のテストが 10 / 10 回 `ワンタイムパスワードのメールがありません` で失敗し、遅れなしの条件は 10 / 10 回成功する。

- [x] T003 [US1] `apps/server/tests/integration/recovery.test.ts` を、`describe.each([{ name: 'mail sent at once', mailDelayMs: 0 }, { name: 'mail delayed', mailDelayMs: 100 }])` で 2 条件で実行する形にする。`ctx`（`buildTestContext({ now: () => clock, mailDelayMs })`）・`beforeEach`・`requestCode`・`verified()` は `describe` の中に移すか `ctx` を引数で受ける形にする。**`flush`（20ms）は残す**。各 `it` の手順と期待値は 1 行も変えない（FR-006）。quickstart.md Q2 を実行し、遅れありの条件で対象のテストが毎回、1 回目の要求の直後の `lastOtp(ctx.outbox)` で `ワンタイムパスワードのメールがありません` になること、遅れなしの条件がすべて成功することを確かめる。コミット: `test: reproduce the recovery mail race with a delayed mailer (056)`（**push しない**。T006 まで）
- [x] T004 [US1] （条件: T003 で期待どおり再現した）`specs/056-fix-flaky-recovery-test/measurements.md` を作り、data-model.md §3.1（再現）を書く。冒頭に記録の規則（回数・件数・テストの名前・コミット・環境だけ。FR-012）を書く。CI の失敗した試行が「遅れ」と「失敗」のどちらだったかは CI の出力からは分からないままであり、直した後は失敗の場合も補助のエラーで区別できるようになることも書く。コミット: `docs: record the reproduction of the recovery test flake (056)`（push しない）
- [ ] T004b [US1] （条件: T003 で再現しない、または箇所・エラーが CI と違う）`measurements.md` に結果と、ほかの原因（送信の処理の失敗、テストの間の outbox・時刻の共有）を調べた結果を書いてコミットし（`docs: record that the recovery test flake did not reproduce (056)`）、T003 のテストのコミットを含めて push せずに、Issue で人間に方針を確かめて**止まる**（FR-003、plan の「再現できなかった場合の方針」）。待ちを足さない

**Checkpoint**: 推定が「遅れで同じ失敗になる」と確かめられ、記録されている。

---

## Phase 4: User Story 2 - 復旧のテストが CI で安定して成功する (Priority: P1)

**Goal**: 復旧のコードの要求の後に outbox を読むすべての箇所が、送信の処理の完了を共通の補助で待つ（FR-004〜FR-007）。繰り返しても失敗 0 件（FR-009・SC-002）。

**Independent Test**: quickstart.md Q3〜Q5。遅れありの条件でも成功し、失敗・上限の条件では決めた文言のエラーになり、50 回の繰り返しで失敗 0 件。

### Tests for User Story 2（先に書き、失敗を確かめる）

- [x] T005 [US2] `apps/server/tests/integration/recovery-mail-wait.test.ts` を新しく作り、contracts の C1〜C4 を確かめる 4 件を書く（research.md §6）。条件ごとに別の `ctx` を使う: (1) `mailDelayMs: 100` で、補助が返った時点で `lastOtp(ctx.outbox)` が読める（C1）、(2) `failMail: true` で、補助が `復旧のメールの送信に失敗しました` を含むエラーで失敗する（C3）、(3) `mailDelayMs: 1000`・`timeoutMs: 100` で、補助が `100ms 以内に終わりませんでした` を含むエラーで失敗し、1,000ms より前に終わる（C4）、(4) 存在しない ID（`expectMail: false`）と、送信の回数の制限で 429 になる 4 回目の要求で、補助がすぐに返り、outbox の件数が増えない（C2）。(2)(3) のエラーの文言に、宛先のメールアドレスと 8 桁の数字が含まれないことも確かめる（C5）。`apps/server/tests/helpers/recovery.ts` がまだないため、import の失敗で落ちることを確かめる。コミット: `test: specify how the recovery mail wait behaves (056)`（push しない）

### Implementation for User Story 2

- [x] T006 [US2] `apps/server/tests/helpers/recovery.ts` に `requestRecoveryCode(ctx, client, handle, { ip, expectMail, timeoutMs })` を作る（contracts の C1〜C6、research.md §1〜§3。`vi.waitFor` の `interval: 5`、既定の上限 5,000ms を定数で 1 か所に置く。ログは各行を `JSON.parse` して `event === 'recovery-mail-failed'` を数える）。`recovery.test.ts` の `requestCode` を補助の呼び出しに置き換え、`flush` を削除する。`answers the same way whether or not the ID exists` の `'nobody'` の要求だけ `expectMail: false` を渡す。T003 の遅れありの条件と T005 がすべて成功することを確かめる（quickstart.md Q3）。コミット: `fix: wait for the recovery mail instead of a fixed delay (056)`
- [x] T007 [US2] `apps/server/tests/integration/log-safety.test.ts` の `never writes diary content, email addresses, or one-time passwords to logs` で、`ctx.client().post('/api/v1/auth/recovery/start', { handle: 'alice' })` と直後の 20ms 待ちを、`requestRecoveryCode(ctx, ctx.client(), 'alice')` の 1 行にする（FR-005）。同じファイルのほかの 20ms 待ち（ログの出力を待つ箇所）は変えない（FR-013）。テストの期待（ログに秘密が出ない）は変えない（FR-012）。コミット: `test: wait for the recovery mail in the log safety test (056)`

**push の区切り**: T007 の後、`npm run verify` が通れば push する（T003〜T007 がまとめて届く）。

- [x] T008 [US2] [US3] （確認のタスク）quickstart.md Q1・Q4 を行う。変更の範囲がテストの補助・テスト・`specs/056-*/` だけ、`apps/server/src` の差分が空（US3-2・US3-3・SC-006）、`recovery.test.ts` に `setTimeout` がなく `log-safety.test.ts` の復旧の要求の直後に 20ms 待ちがない（US2-4・SC-004）、`expect` の行と手順が変わっていない（US2-3・SC-005）、`skip`・`todo`・`retry` がない。満たさなければ、該当するタスクを直すコミットを足す
- [x] T009 [US2] quickstart.md Q5 を行う（3 ファイル × 50 回、`npm run test` × 3 回。research.md §5）。`measurements.md` §3.2 に、コミット・環境・回数・失敗の件数（期待 0）・対象外の失敗（名前と件数だけ。FR-013）を書く。失敗が 1 件でもあれば完了とせず、原因を調べて記録する（data-model.md の検証の規則）。コミット: `docs: record the repeat runs of the recovery tests (056)`

**Checkpoint**: US2 の受け入れ条件 1〜5 と SC-002・SC-004・SC-005 が満たされる。

---

## Phase 5: Polish & 品質ゲート

- [x] T010 （確認のタスク）quickstart.md Q6 を行う（`npm run verify` の成功。FR-010・SC-003）。push の後、PR の `CI` の run の URL（終わっていれば結果も）を `measurements.md` §3.2 に追記してコミットする（`docs: record the CI run for the recovery test fix (056)`）。CI の終わりを待たない

---

## Dependencies & Execution Order

- T001 → T002 →（push 可）→ T003 → 分岐
  - 再現した: T004 → T005 → T006 → T007 →（push）→ T008 → T009 → T010
  - 再現しない: T004b で止まる
- T005 は T006 の前に必ず行う（テストを先に書く）。T003〜T007 は同じファイル群に触れる・前のタスクに依存するため、並行できるタスクはない。

## Implementation Strategy

- **MVP**: T001〜T004（原因の再現と記録）。これで推定が確かめられる。
- 続けて T005〜T007 で直し、T008〜T010 で確かめる。T006 で `recovery.test.ts` が直れば Issue の症状は解消するが、`log-safety.test.ts` の同じ待ち方（T007）まで直して完了とする（FR-005・憲章 VII）。

## 受け入れ条件との対応

| 受け入れ条件 / 要件 | タスク |
|---|---|
| US1-1（遅れの条件で 1 回目の要求の直後に同じエラーで失敗）、FR-001 | T002・T003 |
| US1-2（毎回失敗する） | T003（quickstart.md Q2 の 10 回） |
| US1-3（遅れない条件では修正の前も成功） | T001・T003 |
| US1-4（再現の手順・結果・推定の確認の記録）、FR-002 | T004（再現しない場合は T004b） |
| FR-003・Edge Case「再現しない」「遅れではなく失敗していた」 | T004b。失敗の場合は T006 の後、補助の C3 のエラーで区別できる（T005 の (2)） |
| US2-1（遅れの条件で直した後は成功） | T003（条件を残す）・T006 |
| US2-2（決めた回数の繰り返しで全成功、記録）、FR-009・SC-002 | T009 |
| US2-3（確かめる内容が同じ）、FR-006・SC-005 | T003・T006・T007・T008 |
| US2-4（すべての箇所が完了を待つ）、FR-004・FR-005・SC-004 | T006・T007・T008 |
| US2-5（失敗を明確に示し、上限の時間内に終わる）、FR-007 | T005・T006 |
| US2-6（`npm run verify`）、FR-010・SC-003 | T010（push の区切りごとにも通す） |
| US3-1（ID の有無で同じ応答） | T006（既存の `answers the same way ...` が両方の条件で成功） |
| US3-2・US3-3（送信を待たずに応答、本番に仕組みを足さない）、FR-008・SC-006 | T002（`AppDeps` を変えない）・T008（`apps/server/src` の差分が空） |
| FR-011（テスト用の架空のデータだけ） | 全タスク（既存のテスト用の利用者・`@example.com` だけを使う） |
| FR-012（記録・エラーに秘密を含めない、ログの検査を変えない） | T004・T005（C5）・T007・T009 |
| FR-013（対象外の固定の待ち時間を変えない、対象外の失敗は名前と件数だけ） | 全タスク共通の「変えないもの」・T007・T009 |
| Edge Case: 1 つのテストで複数回要求する | T006（要求のたびに待つ。`rejects ...`・`drops the oldest ...` が遅れありの条件で成功） |
| Edge Case: 存在しない ID・429 で止まらない | T005 の (4)・T006 |
| Edge Case: 前のテストの送信が次のテストに入る | T006（各要求で完了を待つので、テストの終わりに残る送信がない）・T005（条件ごとに別の `ctx`） |
