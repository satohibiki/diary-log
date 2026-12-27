---

description: "E2E テストの実行時間を短縮する の実装タスク"
---

# Tasks: E2E テストの実行時間を短縮する

**Input**: Design documents from `/specs/045-e2e-test-speedup/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ci-workflow.md, contracts/e2e-runner.md, quickstart.md

**Tests**: 憲章 V により、新しく書くコード（`scripts/e2e-report.ts`、`uniqueHandle` の変更、`ci.yml` の構成）は、先に Vitest のテストを書き、失敗を確かめてから実装する。テストを書いたコミットは、通す実装のコミットができるまで push しない（品質ゲート）。push してよい区切りは、各 Phase の「push の区切り」だけ。排他の fixture（`e2e/helpers/test.ts`）は、先に今の実装で `scripts/e2e-report.ts` が「`lock-held` の注記がない」として失敗することを確かめ（T006）、作った後に、待つ上限のメッセージを psql でロックを持ったまま確かめ（T007）、重なりの確認（T004・T005）と E2E の実際の実行（T010・T011・T014）で通ることを確かめる。

**Organization**: 「（確認のタスク）」はコミットを作らず、実行して区切りを確かめるだけのタスク（失敗したら、直すコミットを足す）。plan.md §1 の順序（干渉の解消 → 並列化 → ジョブ分割 → 計測）に並べる。1 つのタスクは 1 回のコミットで終わる大きさにする。各コミットで `npm run verify` が通るようにする。

**計画で済んでいること**: 依存・GitHub Action の追加なし。アプリ（`apps/`・`packages/`）・DB のスキーマ・ADR の変更なし（plan.md、research.md §8・§9）。

**変えないもの（全タスク共通、FR-003・SC-005）**: テストの削除・`skip`・`fixme`、`retries`、`expect.timeout`（15 秒）、性能の上限の数値、プロジェクトの定義、`deploy.yml`。

## 既存テストの変更の記録（憲章 V）

| ファイル | 変更 | 理由 | タスク |
|---|---|---|---|
| `e2e/*.spec.ts`（32 ファイル） | `test`・`expect` の import を `./helpers/test.ts` に変える | 排他のロックを全テストに通すため（plan.md §3.4）。確かめる内容は変えない | T008 |
| `e2e/performance.spec.ts` | `test.use({ exclusive: 'performance' })` を加える | 性能の測定を、他のテストの負荷がない条件で行う（FR-007） | T009 |
| `e2e/auth.spec.ts` | `test.use({ exclusive: 'ip-rate-limit' })` を加え、`beforeEach` の `resetRateLimits()` を fixture に移す | IP 単位の回数制限の干渉を防ぐ（research.md §3.2）。回数を消す処理は同じで、置き場所だけが変わる | T009 |
| `e2e/accessibility.spec.ts` | パスワードでのログインのテストに `exclusive: 'ip-rate-limit'` を指定する | 同上 | T009 |
| `e2e/helpers/auth.ts` | `uniqueHandle` の乱数を増やす | 同時実行での ID の衝突を防ぐ（research.md §3.3）。ID の形は変わらない | T003 |

各テストのコメントとコミットメッセージに「045 FR-006（または FR-007）」と理由を書く。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)

---

## Phase 1: Setup（短縮前の記録）

**Purpose**: 変更の前でないと取れない、短縮前の値を記録する（FR-010、SC-004）。

- [ ] T001 `specs/045-e2e-test-speedup/measurements.md` を作り、data-model.md §1〜§3 の表を置く。短縮前の CI と件数を書く。CI は、`gh run list --workflow CI --status success` と `gh run view <id> --json jobs` で、2026-12-20〜25 に成功した 10 回の実行の ID・コミット・所要時間（ジョブの `startedAt` から `completedAt`）・E2E の手順の時間を表に書き、中央値が 50.2 分（最小 44.5 分・最大 63.0 分）になることを確かめる（FR-010。spec の「現状」の値の裏付けで、測り直しではない。設計の段階で、この 10 回から中央値 50.2 分が再現できることを確かめてある）。件数（data-model.md §3 の短縮前の値）も書く。手元で `936e01b` の `npm run test:e2e` を 3 回実行し（quickstart.md Q1）、所要時間・件数・端末の論理コア数とメモリーの量を書く。

**push の区切り**: T001 の後。

---

## Phase 2: Foundational（干渉の解消。`workers: 1` のまま）

**Purpose**: 同時実行を始める前に、共有するものの干渉を取り除く（plan.md §3）。この Phase の間は 1 本ずつの実行なので、結果は変わらない。

**⚠️ CRITICAL**: この Phase が終わるまで、Phase 3 以降の並列化・ジョブ分割を始めない。

- [ ] T002 [P] `scripts/tests/e2e-unique-handle.test.ts` に、`uniqueHandle`（`e2e/helpers/auth.ts`）のテストを書く: 偶然に左右されない次の 2 点を確かめる。(a) e2e で使っている最長の接頭辞（6 文字）で作った ID が `^[a-z0-9_]{3,20}$` に合い、時刻の後ろの乱数の部分が 4 文字であること。(b) `Date.now` を固定し、`node:crypto` の乱数の関数の戻り値を `vi.mock` などで固定したとき、同じ値なら同じ ID、違う値なら違う ID になること（乱数が `node:crypto` から作られていることを確かめる）。今の実装（`Math.random`、乱数は 1〜3 文字）で (a)・(b) が失敗することを確かめる。多数の ID を作って重複がないことを確かめるテストは書かない（正しい実装でも一定の確率で失敗するため。research.md §3.3）。
- [ ] T003 `e2e/helpers/auth.ts` の `uniqueHandle` の乱数を、`node:crypto` による 36 進の 4 文字に変え、T002 を通す（contracts/e2e-runner.md R3）。
- [ ] T004 [P] `scripts/tests/e2e-report.test.ts` に、`scripts/e2e-report.ts` のテストを書く（contracts/e2e-runner.md R4）: サンプルの JSON レポートからプロジェクトごとの件数（expected・unexpected・flaky・skipped）と合計が出ること、`GITHUB_STEP_SUMMARY` に件数の表だけを追記すること、`performance` の区間に他のテストの区間が重なると失敗すること、`ip-rate-limit` 同士の重なりで失敗すること、重ならなければ成功すること、`lock-held` の注記がない結果で失敗すること、壊れた JSON で理由を出して失敗すること。エラーのメッセージや標準出力の内容を出力しないことも確かめる。
- [ ] T005 `scripts/e2e-report.ts` を実装し（Node の標準機能だけ）、T004 を通す。
- [ ] T006 （確認のタスク）T007 の前に、今の実装（fixture がない状態）で `npm run test:e2e -- e2e/auth.spec.ts --project=chromium --reporter=list,json` を実行し、そのレポートに `node scripts/e2e-report.ts` を実行して、「`lock-held` の注記がない」として終了コード 1 で失敗することを確かめる（憲章 V。T007 の後の T010 で、同じ確認が通るようになる）。
- [ ] T007 `e2e/helpers/test.ts` を作る（plan.md §3.1〜§3.4、contracts/e2e-runner.md R2、data-model.md §4）: `@playwright/test` の `test` を拡張し、worker ごとの DB の接続（`.env` の `DATABASE_URL`）、テストごとの自動の fixture（共有・排他の advisory lock、取る順は実行のロック → IP のロック、`ip-rate-limit` のときは取った後に `resetRateLimits()`）、待つ上限 60 秒とロックの名前を含むメッセージでの失敗、`lock-held` と `exclusive` の注記（区間は `[ロックを取り終えた時刻, ロックを外す直前の時刻)`。contracts/e2e-runner.md R2）、オプション `exclusive`、ブラウザーの起動を共有ロックの中で行う worker 単位の `browser` の上書き（plan.md §3.1）を持つ。ロックのキーはこのファイルの定数で 1 回だけ定義する。コミットの前に、待つ上限のメッセージを 1 回確かめる: `psql "$DATABASE_URL"` で実行のロックのキーの排他ロック（`select pg_advisory_lock(<キー>)`）を取ったままにし、別の端末で fixture を使うテストを 1 件実行して、60 秒後にロックの名前を含むメッセージで失敗することを確かめる。確かめたら psql を終えてロックを外す。
- [ ] T008 `e2e/` の 32 の spec の `test`・`expect` の import を `./helpers/test.ts` に変え（型の import は `@playwright/test` のまま）、`eslint.config.js` に `e2e/**/*.spec.ts` から `@playwright/test` の値の import を禁止する規則（型の import は許す）を加える。規則が、`@playwright/test` から `test` を import したファイルで lint を失敗させることを確かめてから、全ファイルを直す。
- [ ] T009 排他を指定する: `e2e/performance.spec.ts` に `test.use({ exclusive: 'performance' })`、`e2e/auth.spec.ts` に `test.use({ exclusive: 'ip-rate-limit' })`（`beforeEach` の `resetRateLimits()` を削り、fixture に任せる）、`e2e/accessibility.spec.ts` のパスワードでのログインのテストに `exclusive: 'ip-rate-limit'`（`test.use` を使うために `test.describe` で囲む場合は、テストの名前に describe の名前が加わることを記録に書く。件数は変わらない）。実装の前に、各 spec のテストが送る API を確認し、IP 単位の回数制限のある API（research.md §3.2 の表）を呼ぶテストがほかにあれば、同じ指定を加えて記録に足す。
- [ ] T010 （確認のタスク）`workers: 1` のまま、手元で `npm run test:e2e -- --reporter=list,json` を実行し、`node scripts/e2e-report.ts` で件数が短縮前（data-model.md §3）と一致し、重なりがなく、全件に `lock-held` があることを確かめる（quickstart.md Q2）。

**Checkpoint**: 干渉の対策が入り、1 本ずつの実行の結果は短縮前と同じ。

**push の区切り**: T003 の後（T002・T003 の組）、T005 の後（T004・T005 の組）、T010 の後。

---

## Phase 3: User Story 1 - PR の CI の結果が早く出る (Priority: P1) 🎯 MVP

**Goal**: 同じコードの CI を最大 3 回実行し、1 回以上が成功し、その所要時間が 15 分以下になる（SC-001・SC-003）。E2E が失敗したら CI 全体が失敗する（FR-005）。

**Independent Test**: 短縮後のコードで CI を最大 3 回実行し、成功した実行の所要時間を測る（quickstart.md Q7）。

- [ ] T011 [US1] `playwright.config.ts` を `fullyParallel: true`、`workers: process.env.CI ? 2 : undefined` にする（plan.md §2）。その他の設定は変えない。コメントに 045 の理由を書く。手元で quickstart.md Q3（3 回の連続の実行、`--workers=4`、`--shard=1/2`・`2/2`）と Q4（重なりの確認）を行い、すべて合格してから commit する。新しく失敗したテストは、原因を調べ、テストの直し方を 033 の FR-003・FR-004 に従って別のコミットで直し、`measurements.md` の「新しく起きた失敗」に記録する（FR-008）。原因がアプリの不具合なら、アプリを直さずに記録して止まる。
- [ ] T012 [US1] `scripts/tests/workflows.test.ts` に、`ci.yml` のテストを足す（contracts/ci-workflow.md）: 名前が `CI` で起動の条件が今と同じ（C1）、`permissions: contents: read` だけ（C1）、ジョブが `checks`・`e2e`・`verify` の 3 つ（C2）、`e2e` が `matrix.shard` を持ち `fail-fast: false` で、`--shard` の分母が `matrix.shard` の数と一致する（C2）、`verify` が `needs: [checks, e2e]` と `if: always()` を持ち、両方の結果が `success` でなければ失敗する手順を持つ（C3）、`upload-artifact` を使わない（C4）、各ジョブが鍵を `openssl rand` で生成する（FR-011）、`verify` のジョブが `name:` を持たないか、持つなら値が `verify` である（必須チェックはチェックの名前で照合されるため。main の保護規則の `verify` と一致させる）。今の `ci.yml` で失敗することを確かめる。既存の W8（`runs-on: ubuntu-latest`）はそのまま通ること。
- [ ] T013 [US1] `.github/workflows/ci.yml` を `checks`・`e2e`（4 shard、各 shard で `npm run test:e2e -- --shard=N/4 --reporter=list,json` と `if: always()` の `node scripts/e2e-report.ts`）・`verify`（集約）に分け、T012 を通す（plan.md §4）。共通の環境変数は workflow の `env` に 1 回だけ書き、service container は YAML のアンカーでまとめる（使えない場合は、重複の理由を `ci.yml` に書く）。JSON レポートは git に入らない作業ディレクトリの中に書く（必要なら `.gitignore` に足す）。`verify` の判定の手順を、手元で `needs` の結果を差し替えて確かめる（quickstart.md Q5 の 2）。
- [ ] T014 [US1] （確認のタスク）T013 を push して PR を開き、同じコード（`specs/` 以外に差分がないコミット。spec の Session 2026-12-26）の CI を **最大 3 回** 実行する（再実行を含む。quickstart.md Q7）。判定に使うのは、そのコードで続けて実行した最初の 3 回まで（成功が出た時点で止めてよい）とし、それより後の実行は参考として記録だけする（結果の良い回だけを選ばないため）。各回の実行の ID・試行番号・成否・所要時間・E2E の最長の shard の時間を `measurements.md` に記録する。1 回以上が成功し、その成功した実行の所要時間が 15 分以下なら SC-001・SC-003（US1-1・US2-3）を満たす。成功した実行の各 shard の要約の件数を合計して記録する（US1-2）。失敗した回は判定に使わないが、失敗したテストと、原因の分類（この Feature の変更によるもの／短縮前から起きるもの）を記録する（FR-010）。この Feature の変更による失敗は、判定を満たしても FR-008 に従って直す。直してコードが変わったら、新しいコードで T014 をやり直す。
- [x] T015 [US1] `ci.yml` の shard を 6 にする（`matrix.shard` と分母を同時に変える）。**実施済み**（`3b9eb7e`。4 shard の成功 14.6 分、偏り 8.1〜13.0 分を受けて、当初の条件で実施）。2026-12-26 の spec の変更で当初の発動の条件（中央値 13 分）は根拠を失ったが、6 shard を維持する（理由は plan.md の「実測と台数の判断」）。4 shard に戻さない。6 shard の T014 で、15 分以下で成功した実行がない場合は、目標を下げず、記録を添えて Issue で人間に報告し、作業を止める（spec の Clarifications）。

**Checkpoint**: SC-001・SC-003 を満たす。US1-1〜US1-3 を確かめた。

**push の区切り**: T011 の後、T013 の後（T012・T013 の組）、T014・T015 の記録の後。

---

## T014 の後のコミットの制限（Phase 4〜6 に共通）

- T014（と T015）の計測の後のコミット（T017〜T020）で変えてよいのは、`specs/045-e2e-test-speedup/measurements.md` と `README.md` だけとする。
- `e2e/`・`.github/workflows/ci.yml`・`playwright.config.ts`・`scripts/`・`eslint.config.js` など、それ以外を変えた場合は、計測したコミットと最終のコミットの実行の内容が変わるため、T014 の計測（最大 3 回・件数）をやり直す。T019（手元の計測）も同じ。

## Phase 4: User Story 2 - 確かめる内容と安定性は変わらない (Priority: P1)

**Goal**: テスト・ブラウザー・期待値が減らず、不具合を検出できることを確かめる（SC-002・SC-005）。

**Independent Test**: 短縮の前後で、プロジェクトごとの実行と省略の件数を比べる（quickstart.md Q7・Q9）。

- [ ] T016 [P] [US2] （確認のタスク）手元でアプリの保存の処理を一時的に失敗させ（コミットしない）、`npm run test:e2e -- e2e/diary.spec.ts` で、短縮前と同じテストが失敗することを確かめ、元に戻す（quickstart.md Q6、US2-4）。結果を `measurements.md` に 1 行で記録する。
- [ ] T017 [P] [US2] `measurements.md` に、件数の比較（短縮前・CI の 6 shard の合計・手元の全体）をプロジェクトごとに書く（SC-002、US2-1）。quickstart.md Q9 の差分の確認（`apps/`・`packages/` の変更なし、`skip`・`fixme`・`retries`・上限の数値・プロジェクトの変更なし）の結果を書く（SC-005、US2-2）。

**Checkpoint**: US2-1〜US2-4 を確かめた。

**push の区切り**: T017 の後。

---

## Phase 5: User Story 3 - 手元の E2E も短くなる (Priority: P2)

**Goal**: 同じ端末で、短縮後の中央値が短縮前より短い（SC-004）。手元の実行は 1 つのコマンドのまま（FR-012）。

**⚠️ 未確定（人間に確認中）**: 手元の合格の条件（「3 回ともすべて合格」か、spec `d59774d` の「3 回のうち 1 回以上ですべて合格」か）は、人間の回答を待っている。所要時間の比較（3 回ずつの中央値）はどちらでも変わらない。T019・T020 の合格の判定と quickstart.md Q8 は、回答が出てから直す。それまで手元の合格の判定を書かない。

**Independent Test**: 同じ端末で短縮前と短縮後を 3 回ずつ実行し、中央値を比べる（quickstart.md Q1・Q8）。

- [ ] T018 [P] [US3] `README.md` の E2E の説明に、テストを同時に実行すること、`npm run test:e2e -- --workers=N` で数を変えられること、性能の測定は他のテストを止めて 1 本だけで測ること、認証のテストは 1 本ずつ実行されることを書く（FR-012、US3-2）。
- [ ] T019 [US3] （確認のタスク。合格の条件は未確定（人間に確認中））T001 と同じ端末で、短縮後のコミットの `npm run test:e2e` を 3 回実行し、所要時間・件数・使った worker の数を `measurements.md` に記録する（quickstart.md Q8、US3-1）。中央値が短縮前より短くない場合は、原因（worker の数と端末の性能）を調べて記録し、Phase 3 に戻る。

**Checkpoint**: SC-004 を満たす。

**push の区切り**: T018 の後、T019 の記録の後。

---

## Phase 6: 手元の WindowServer の停止への対策（2026-12-27 追加）

**Purpose**: 手元の同時実行で WindowServer が止まる問題を、trace を手元だけ off にすることで防ぐ（research.md §10、人間の決定（案 a））。

- [ ] T021 `playwright.config.ts` の `use.trace` を `process.env.CI ? 'retain-on-failure' : 'off'` にする。コメントに、045 の理由（手元の WindowServer の停止。research.md §10）と、手元で trace を記録したいときは `--trace=retain-on-failure` を対象を絞って使うことを書く。`README.md` の「E2E の実行(045)」にも、同じことを短く書く。設定の変更なので TDD の対象外（憲章 V）。
- [ ] T022 （確認のタスク）T021 の後のコードで、手元の T019（3 回）をやり直し、`measurements.md` に記録する。3 回とも WindowServer が止まらないこと（`/Library/Logs/DiagnosticReports` に新しい `WindowServer-*.ips` がないこと）も記録する。止まった場合は、そこで止めて報告する。
- [ ] T023 （確認のタスク）T021 は `playwright.config.ts` を変えるため、「T014 の後のコミットの制限」により T014（CI の最大 3 回）を新しいコードでやり直す。CI では `CI` の環境変数があるため trace は `retain-on-failure` のままで、実行の内容は変わらない見込みだが、計測は最終のコードで行う。

**Checkpoint**: 手元の 3 回で WindowServer が止まらない。CI の判定（SC-001・SC-003）と手元の判定（SC-004）を、最終のコードで満たす。

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T020 （T021〜T023 の後に行う）`measurements.md` を仕上げる: 短縮前の中央値と、短縮後の CI の最大 3 回の結果（SC-001・SC-003）、手元の 3 回ずつの中央値、SC-001〜SC-006 の判定（SC-004 の合格の条件は未確定（人間に確認中））、新しく起きた失敗とその直し方（FR-008）。`npm run verify` を実行して通ることを確かめる。

---

## 受け入れ条件とタスクの対応

| 受け入れ条件・成功基準 | タスク |
|---|---|
| US1-1、SC-001、FR-001 | T011・T013・T014・T015 |
| US1-2、SC-002 | T005・T013・T014・T017 |
| US1-3、FR-005 | T012・T013（quickstart.md Q5） |
| US2-1、FR-002 | T010・T017 |
| US2-2、SC-005、FR-003・FR-009 | T017（quickstart.md Q9） |
| US2-3、SC-003 | T014 |
| US2-4 | T016 |
| US3-1、SC-004 | T001・T019 |
| US3-2、FR-012 | T018 |
| FR-004（書き方を変えた理由） | T008・T009（上の「既存テストの変更の記録」） |
| FR-006（順序・同時実行に左右されない） | T002〜T011 |
| FR-007（性能の測定の条件） | T004・T005・T006・T007・T009・T011（Q4）・T013（毎回の CI の確認） |
| FR-008（新しく起きた失敗） | T011・T014 |
| FR-010、SC-006 | T001・T014・T017・T019・T020 |
| FR-011（秘密情報・アーティファクト） | T012・T013 |

## Dependencies & Execution Order

- Phase 1 → Phase 2 → Phase 3 → Phase 4・Phase 5 → Phase 6（T021 → T022・T023）→ Phase 7（T020）。
- Phase 2 の中: T002 → T003、T004 → T005 は、それぞれ組で順に進める。T002 と T004 は別のファイルなので並べて書ける。T006 → T007 → T008 → T009 → T010（T006 には T005 が要る）。T010 には T003・T005・T009 が要る。
- Phase 3: T011 → T012 → T013 → T014 →（必要なら）T015。
- Phase 4・Phase 5: T014 の後。T016・T017・T018 は別のファイル（記録の行は別の節）なので並べて進められる。T019 は T014 の後のコミットで行う。

## Parallel Example

```text
# Phase 2 のテストを並べて書く
T002 scripts/tests/e2e-unique-handle.test.ts
T004 scripts/tests/e2e-report.test.ts

# Phase 4・5 を並べて進める
T016（確認）、T017 measurements.md の件数の節、T018 README.md
```

## Implementation Strategy

- MVP は Phase 3 の終わり（最大 3 回のうち 1 回以上の CI が 15 分以下で成功）。Phase 2 の干渉の解消は、MVP の前提として必ず先に行う。
- ジョブ分割（T013）の前に、1 台での同時実行（T011）を安定させる。失敗の原因を絞りやすくするため。
- 目標に届かない場合は、shard を増やす（T015）以外の手段（テストの削減、retries、上限の変更、一部だけの実行）を使わない。
