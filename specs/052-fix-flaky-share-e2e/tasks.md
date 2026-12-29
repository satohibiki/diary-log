---

description: "共有ダイアログの E2E(FR-020)の不安定さの確認と安定化 の実装タスク"
---

# Tasks: 共有ダイアログの E2E(FR-020 のキーボード操作)が CI で不安定に失敗する原因を確かめ、安定させる

**Input**: Design documents from `/specs/052-fix-flaky-share-e2e/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/repeat-workflow.md, quickstart.md

**Tests**: 測るだけの経路(失敗 0 件)では、動作を変えるコードがないため、新しいテストは書かない(憲章 V の対象外。測定用のワークフローは一時的で main に残らない)。再現して直す経路では、アプリの不具合なら**再現して失敗するテストを先に**書き(T010)、失敗を確かめてから直す(T011)。テストだけのコミットは、通す実装のコミットができるまで push しない(品質ゲート)。

**Organization**: 「(確認のタスク)」はコミットを作らず、実行して区切りを確かめるだけのタスク。「(条件: …)」は、その条件のときだけ行う。1 つのタスクは 1 回のコミットで終わる大きさにする。各コミットで `npm run verify` が通るようにする。

**変えないもの(全タスク共通、FR-002・FR-007・FR-009・SC-005)**: `playwright.config.ts`(`workers`・`retries: 0`・`expect.timeout` 15 秒・`trace`)、`.github/workflows/ci.yml`、`.github/workflows/deploy.yml`、`scripts/tests/workflows.test.ts`、対象テストの手順と期待値。テストの削除・`skip`・`fixme`・`retries`・`waitForTimeout` の追加をしない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別ファイル、依存なし)
- **[Story]**: US1(原因と再現率が分かる)、US2(CI で安定して成功する)

---

## Phase 1: Setup

- [ ] T001 (確認のタスク)フィーチャーブランチを最新にし、`npx playwright test e2e/diary-share.spec.ts --project=chromium --list` で chromium の件数を数える(2026-12-29 時点で 29。research.md §3 の回数の検算に使う)。コードは main(`60637bf`)と同じで、差分が `specs/052-fix-flaky-share-e2e/` だけであることを `git diff origin/main --name-only` で確かめる

---

## Phase 2: Foundational(測定の仕組み。US1・US2 の両方が使う)

- [ ] T002 contracts/repeat-workflow.md の RW1〜RW6 に従い、`.github/workflows/e2e-repeat-052.yml` を作る(`ci.yml` の `e2e` ジョブを写し、matrix `run: [1..6]`、`e2e/diary-share.spec.ts --project=chromium --repeat-each=10`、`persist-credentials: false`、`if: failure()` の `actions/upload-artifact@v7` で `test-results/**/trace.zip` を `retention-days: 3`)。ファイルの先頭に「052 の測定用。main にマージしない。PR の前に削除する」とコメントを書く。コミット: `ci: add temporary workflow to repeat the share dialog e2e (052)`
- [ ] T003 (確認のタスク)quickstart.md Q1 を行う(RW1〜RW6 の目視、`npm run verify`、`.github/` と `playwright.config.ts` の差分が `e2e-repeat-052.yml` だけ)。満たさなければ T002 を直すコミットを足す

**push の区切り**: T003 が通ったら push する(ワークフローが 6 台で動き始める)。

---

## Phase 3: User Story 1 - 不安定な失敗の原因と再現率が分かる (Priority: P1) 🎯 MVP

**Goal**: 今の main の状態での対象テストの再現率と、その判定(解消済み、または原因)を記録する(SC-001)。

**Independent Test**: `measurements.md` に、run の ID・回数 60・失敗件数・判定と根拠があり、data-model.md の検証の規則を満たす。

- [ ] T004 [US1] (確認のタスク)quickstart.md Q2 を行う。run の完了を 1 回の待ちで確かめ、6 台の要約と `scripts/e2e-report.ts` の件数から、対象テストの実行回数(60)と失敗件数、ファイル全体の件数、対象外の失敗(名前と件数だけ。FR-013)を集める。どれかの台が準備で失敗していたら、その run を使わず、ワークフローの再実行ではなく**新しい push**(T002 のファイルのコメントの更新など)で測り直す(RW5)
- [ ] T005 [US1] `specs/052-fix-flaky-share-e2e/measurements.md` を作り、data-model.md §1(再現率の測定の行)を書く。冒頭に「この記録には run の ID・コミット・件数・テストの名前・原因の要約だけを書く」と明記する。失敗 0 件なら §3 は「保存なし」。コミット: `docs: record the repeat run of the share dialog e2e (052)`
- [ ] T006 [US1] (条件: T004 で失敗 0 件)data-model.md §2 の判定「044 の変更で解消した」と根拠(run 49455789268 が 044 より前、`Timeout: 5000ms`、044 の後の CI 46 回で 0 件、本測定で 0 / 60)を `measurements.md` に書く(FR-005)。テスト・アプリは変えない。コミット: `docs: conclude the share dialog e2e flake was fixed by 044 (052)` → **Phase 5 へ進む(Phase 4 は行わない)**
- [ ] T007 [US1] (条件: T004 で失敗 1 件以上)quickstart.md Q3 を行い、トレースから原因(遅れた・失敗した要求、その長さ、ダイアログの状態、044 §11 の 5.0 秒の遅れと同じか)と、トレースの中身の確認(架空のデータだけ、秘密情報 0 件。US1-4・SC-004)を `measurements.md` の §2・§3 に書く。取得したトレースは作業用のディレクトリから消し、コミットしない。コミット: `docs: record the cause of the share dialog e2e flake (052)`
- [ ] T008 [US1] (条件: T007 で原因を特定できない、または原因が開発サーバーの遅れでテストの側に対応がない)分かったこと・分からなかったことを `measurements.md` に書いてコミットし(`docs: record the unresolved share dialog e2e flake (052)`)、Issue で人間に方針を確かめて**止まる**(FR-009、spec の Edge Cases)。待ちの上限・待ち・再試行を足さない

**Checkpoint**: 失敗 0 件なら US1 と US2(SC-002 は本測定が兼ねる)が満たされる。

---

## Phase 4: User Story 2 - 対象テストが CI で安定して成功する (Priority: P2)(条件: T007 で原因を特定できた場合だけ)

**Goal**: 原因を直し、CI の chromium で 60 回中 0 件の失敗にする(SC-002)。テストの確かめる内容は変えない(SC-005)。

**Independent Test**: 直した後の測定で 0 / 60、`git diff origin/main -- e2e/diary-share.spec.ts` で手順と期待値が同じ。

具体的な直し方は T007 の原因で決まる(plan.md「再現した場合の直し方の方針」)。下のタスクは、原因の記録の後に、その内容で具体化してから行う。

- [ ] T009 [US2] (確認のタスク)T007 の原因から、直す場所(テストの待ち方、またはアプリのプレビューの生成)と、同じ待ち方をする箇所(FR-021 のテストなど。憲章 VII)を決め、`measurements.md` §2 の「対応」に予定として書く(T011 のコミットに含める)
- [ ] T010 [US2] (条件: 原因がアプリの不具合)不具合を再現するテストを先に書き、修正の前に失敗することを確かめる(FR-008、US2-4)。置き場所は、不具合の層に合わせて `apps/web/src/` の該当コンポーネントのテスト(Vitest)または `e2e/diary-share.spec.ts`。コミット: `test: reproduce the share preview bug (052)`(T011 まで push しない)
- [ ] T011 [US2] 原因を直す。テストの待ち方なら `e2e/diary-share.spec.ts` の対象テスト(と同じ待ち方の箇所)を、生成の完了・操作できる状態を示す画面の状態を待つ形にする(固定の待ち時間を使わない。FR-007)。アプリの不具合なら `apps/web/src/` の該当箇所を、T010 のテストが通る最小の変更で直す。コミット: `fix: ... (052)`
- [ ] T012 [US2] (確認のタスク)quickstart.md Q5 を行う。push で測定用のワークフローが再び動く(RW1 の `paths`)。対象テストの失敗が 0 / 60、対象テストの手順・期待値が同じ、`skip`・`retries`・`timeout`・`waitForTimeout` の追加なし、`playwright.config.ts` の差分なし
- [ ] T013 [US2] `measurements.md` §1 に「直した後の確認」の行を書き、§2 の「対応」を確定する。コミット: `docs: record the repeat run after the share dialog fix (052)`

---

## Phase 5: Polish & 後始末

- [ ] T014 保存したアーティファクトを削除し(保存がある場合。RW7)、`measurements.md` §3 に削除した日(または 3 日で失効)を書く。保存なしなら記録の変更だけ不要。コミット: `docs: record trace artifact cleanup (052)`(変更がなければコミットしない)
- [ ] T015 `.github/workflows/e2e-repeat-052.yml` を削除する。コミット: `ci: remove the temporary share dialog e2e repeat workflow (052)`
- [ ] T016 (確認のタスク)quickstart.md Q6 を行う。`git diff origin/main --name-only -- .github/` が空、`npm run verify` が通る。PR の通常の `CI`(4 プロジェクトの全件)で、本 Feature の変更による新しい失敗がないこと(US2-5・SC-003)。対象外の既知の不安定なテストの失敗は、名前と件数だけを `measurements.md` に書く(FR-013)

---

## Dependencies & Execution Order

- T001 → T002 → T003 → (push) → T004 → T005 → 分岐
  - 失敗 0 件: T006 → T014 → T015 → T016
  - 失敗あり: T007 → (特定できない: T008 で止まる)/(特定できた: T009 → [T010] → T011 → T012 → T013 → T014 → T015 → T016)
- 並行できるタスクはほぼない(各段が前段の CI の結果に依存する)。T014 と T015 は別ファイルだが、T015 の後にアーティファクトの削除が残らないよう、T014 を先に行う。

## Implementation Strategy

- **MVP**: Phase 1〜3(T001〜T006)。044 で解消していれば、これで Feature は完了する(研究の見込み。research.md §6)。
- 再現した場合だけ Phase 4 を行う。原因が分かるまで直し方を決めない(FR-009)。

## 受け入れ条件との対応

| 受け入れ条件 / 要件 | タスク |
|---|---|
| US1-1(50 回以上の実行、回数・失敗件数・run の ID の記録)、FR-001・FR-002、SC-001 | T002・T003・T004・T005 |
| US1-2(失敗時のトレースで理由と 044 との関係を記録)、FR-003 | T007 |
| US1-3(0 件なら解消と判定し根拠を記録)、FR-005 | T006 |
| US1-4(トレースに架空のデータだけ、秘密情報なし)、FR-010・FR-011・SC-004 | T002(RW3・RW4)・T007・T014 |
| FR-004・FR-012(失敗したテストのトレースだけ、短期間の保存) | T002(RW4)・T014 |
| US2-1(直した後 50 回以上すべて成功)、FR-006・SC-002 | T011・T012・T013(0 件の場合は T004〜T006 が兼ねる) |
| US2-2・US2-3(確かめる内容が同じ、状態を待ち固定の待ち時間なし)、FR-007・SC-005 | T011・T012(0 件の場合はコードを変えないため T016 の差分で確かめる) |
| US2-4(アプリの不具合の再現テストが修正前に失敗)、FR-008 | T010 |
| US2-5(全件で新しい失敗なし)、SC-003 | T016 |
| FR-009(原因不明のまま上限・待ち・再試行を足さない) | 全タスク共通の「変えないもの」・T008 |
| FR-013(対象外の不安定なテストは名前と件数だけ) | T004・T016 |
| Edge Case: 対象外のテストの失敗 | T004・T016 |
| Edge Case: 原因が特定できない / 開発サーバーの遅れが重なった | T008 |
| Edge Case: chromium 以外での失敗 | 測定は chromium だけ。T016 の PR の CI で他のブラウザーに対象テストの失敗があれば、T007 と同じくトレースで確かめる(通常の CI はトレースを保存しないため、必要なら T002 のワークフローの `--project` を足して測る) |
| Edge Case: 同じ待ち方をする別のテスト | T009・T011 |
