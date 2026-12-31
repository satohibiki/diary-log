---

description: "書きかけの絵日記の案内の E2E(diary.spec.ts:81)の原因の確認と安定化 の実装タスク"
---

# Tasks: 書きかけの絵日記の案内の E2E(diary.spec.ts:81)が firefox で不安定に失敗する原因を確かめ、安定させる

**Input**: Design documents from `/specs/054-fix-draft-guide-e2e/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/repeat-workflow.md, contracts/e2e-changes.md, quickstart.md

**Tests**(2026-12-31 改訂): アプリは、US3 で原因が「アプリ側」と判定された場合だけ、FR-018・FR-019 の範囲で変える(それ以外はテストの前提だけをそろえる)。**原因を確かめるテスト(診断用の A・B・C、W1・W2)を、直すタスクより前に置く**(T003・T005 → T017、T029〜T032 → T035)。アプリの不具合を直す場合は、再現して失敗するテストを先に書き(T015・T034)、失敗を確かめてから直す(T016・T035)。テストだけのコミットは、通す実装のコミットができるまで push しない(品質ゲート)。

**Organization**: 「(確認のタスク)」はコミットを作らず、実行して区切りを確かめるだけのタスク。「(条件: …)」は、その条件のときだけ行う。1 つのタスクは 1 回のコミットで終わる大きさにする。各コミットで `npm run verify` が通るようにする。

**変えないもの(全タスク共通、FR-002・FR-006・FR-008・SC-005)**: `playwright.config.ts`(`workers`・`retries: 0`・`expect.timeout` 15 秒・`trace`)、`.github/workflows/ci.yml`、`.github/workflows/deploy.yml`、`scripts/tests/workflows.test.ts`、アプリの書きかけの書き込みのタイミング(029)・書きかけの項目・画面の見た目(アプリは US3 のアプリ側の場合だけ FR-019 の範囲で変える)、`package.json`(依存は `package-lock.json` の `minimatch`・`brace-expansion`・`@isaacs/nonrecursive-glob-match` の 3 つだけを T027 で変える)、対象テストの手順と期待値、`e2e/diary.spec.ts` の `:85` 以外の行。テストの削除・`skip`・`fixme`・`retries`・待ちの上限の変更・固定の待ちの延長をしない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別ファイル、依存なし)
- **[Story]**: US1(不安定な失敗の原因が分かる)、US2(firefox を含めて安定して成功する)

---

## Phase 1: Setup

- [x] T001 (確認のタスク)フィーチャーブランチを最新にし、`npx playwright test e2e/diary.spec.ts --list` でプロジェクトごとの件数を数える(2026-12-29 時点で各 6。research.md §3 の回数の検算に使う)。差分が `specs/054-fix-draft-guide-e2e/` だけで、アプリとテストが main(`40e1503`)と同じであることを `git diff origin/main --name-only` で確かめる

---

## Phase 2: Foundational(原因を確かめる仕組み。US1・US2 の両方が使う)

- [x] T002 contracts/e2e-changes.md D1 に従い、`e2e/helpers/draft.ts` の `expectDraftSaved` の中の IndexedDB を読む処理を `export const hasDraft(page, text)` に切り出し、`expectDraftSaved` を `expect.poll(() => hasDraft(page, text)).toBe(true)` にする(中身は変えない)。`npm run test:e2e -- e2e/diary.spec.ts` が手元で今までどおり成功することを確かめる。コミット: `test: extract hasDraft from expectDraftSaved (054)`
- [x] T003 contracts/e2e-changes.md D2 に従い、一時的な診断用のテスト `e2e/draft-close-054.spec.ts` を作る(`054 A`: 入力の直後に閉じると案内も書きかけもない、`054 B`: 書かれてから閉じると案内が出る、`054 C`: 0.8 秒の時点の書きかけの有無と書かれるまでの時間を `[054-timing]` の 1 行に出す)。先頭に「054 の診断用。main にマージしない。段階 2 の前に削除する」と書く。コミット: `test: add temporary diagnostics for the draft guide e2e (054)`
- [x] T004 contracts/repeat-workflow.md の RW1〜RW6 に従い、`.github/workflows/e2e-repeat-054.yml` を作る(`ci.yml` の `e2e` ジョブを写し、matrix `run: [1..6]`、段階 1 のコマンド `e2e/diary.spec.ts e2e/draft-close-054.spec.ts --project=firefox --repeat-each=10`、`persist-credentials: false`、`if: failure()` の `actions/upload-artifact@v7` で `test-results/**/trace.zip` を `retention-days: 3`)。先頭に「054 の測定用。main にマージしない。PR の前に削除する」と書く。コミット: `ci: add temporary workflow to repeat the draft guide e2e (054)`

---

## Phase 3: User Story 1 - 不安定な失敗の原因が分かる (Priority: P1) 🎯 MVP

**Goal**: FR-001 の再現の結果と、CI の firefox での再現率・0.8 秒の時点の書きかけの有無から、原因を判定して記録する(SC-001)。

**Independent Test**: `measurements.md` に、§1(手元の A・B)、§2(段階 1 の run の ID・回数 60・失敗件数)、§3(`savedAt800` の件数と `savedMs`)、§4(判定と根拠)があり、data-model.md の検証の規則を満たす。

- [x] T005 [US1] (確認のタスク)quickstart.md Q1 を行う。手元で `npm run test:e2e -- e2e/draft-close-054.spec.ts --grep "054 (A|B)"` を 4 プロジェクトで実行し、A・B がすべて成功する(= 閉じると案内が出ない・書かれてから閉じると出る)ことを確かめる
- [x] T006 [US1] `specs/054-fix-draft-guide-e2e/measurements.md` を作り、data-model.md §1(FR-001 の再現)を書く。冒頭に「この記録には run の ID・コミット・件数・テストの名前・真偽値・ミリ秒・原因の要約だけを書く」と明記する。コミット: `docs: record the local reproduction of the draft guide e2e (054)`
- [ ] T007 [US1] (条件: T005 で A が失敗 = 閉じても案内が出た)疑いが否定されたことと分かったことを `measurements.md` §4 に書いてコミットし(`docs: record that the suspected draft guide cause was not reproduced (054)`)、Issue で人間に方針を確かめて**止まる**(FR-008、spec Edge Cases)
- [x] T008 [US1] (確認のタスク)quickstart.md Q2 を行う(RW1〜RW6 の目視、`npm run verify`、`.github/` と `playwright.config.ts` の差分が `e2e-repeat-054.yml` だけ)。満たさなければ T004 を直すコミットを足す。通ったら T002〜T006 のコミットを **push する**(段階 1 が 6 台で動き始める)
- [x] T009 [US1] (確認のタスク)quickstart.md Q3 を行う。run の完了を 1 回の待ちで確かめ、6 台の要約と `scripts/e2e-report.ts` の件数から、対象テストの実行回数(60)・失敗件数・ファイル全体の件数・対象外の失敗(名前と件数だけ。FR-014)を、`[054-timing]` の 60 行から `loadedAtFill=false`・`savedAt800=false` の件数と `savedMs` の最小・中央値・最大を集める。どれかの台が準備で失敗していたら、その run を使わず、**新しい push**(ワークフローのコメントの更新など)で測り直す(RW5)
- [x] T010 [US1] `measurements.md` の §2(段階 1 の行)と §3 を書く。失敗 0 件なら §5 は「保存なし」。コミット: `docs: record the repeat run of the draft guide e2e before the fix (054)`
- [x] T011 [US1] (条件: T009 で対象テストの失敗 1 件以上)quickstart.md Q4 を行い、トレースから `fill` から `page.close` までの時間、2 枚目のタブの案内の有無と `保存する` の状態、遅れた・失敗した要求(044 §11 の 5.0 秒の形か)を確かめ、A と同じ形かを判断する。トレースの中身(架空のデータだけ、秘密情報 0 件。US1-5・SC-004)とあわせて `measurements.md` §4・§5 に書く。取得したトレースは作業用のディレクトリから消し、コミットしない。コミット: `docs: record the trace of the draft guide e2e failure (054)`
- [x] T012 [US1] quickstart.md Q5 を行い、research.md §2 の判定の規則で `measurements.md` §4 の判定と根拠(§1 の結論、§2 の失敗件数、§3 の `savedAt800=false` の件数と `savedMs` の分布、概要 3〜5、045 の `diary.spec:41` の前例)を書く(US1-4)。コミット: `docs: conclude the cause of the draft guide e2e flake (054)`
- [ ] T013 [US1] (条件: T012 で原因を特定できない、または 2 枚目のタブの API の遅れでテストの側に対応がない)分かったこと・分からなかったことを `measurements.md` に書いてコミットし(`docs: record the unresolved draft guide e2e flake (054)`)、Issue で人間に方針を確かめて**止まる**(FR-008)。待ちの上限・待ち・再試行を足さない

**Checkpoint**: 判定が「書き込みが終わる前にタブを閉じた」なら Phase 4 の T017 へ、「アプリの不具合」なら T014 へ進む。

---

## Phase 4: User Story 2 - 対象テストが firefox を含めて安定して成功する (Priority: P1)

**Goal**: 原因に合わせてテストの前提をそろえ、CI の 4 プロジェクトそれぞれで 60 回中 0 件の失敗にする(SC-002)。テストの確かめる内容は変えない(SC-005)。

**Independent Test**: 段階 2 の測定で 4 プロジェクトそれぞれ 0 / 60、`git diff origin/main -- e2e/diary.spec.ts` が `:85` の置き換えとコメントの 1 行だけ。

### アプリの不具合だった場合だけ(条件: T012 の判定が「アプリの不具合」)

- [ ] T014 [US2] (確認のタスク)T012 の原因から、直す場所(`apps/web/src/features/diary/DiaryForm.tsx`・`apps/web/src/lib/draft-store.ts` のどこか)と、テストを置く層(Vitest の該当のテスト、または `e2e/`)を決め、`measurements.md` §4 の「対応」に予定として書く(T016 のコミットに含める)
- [ ] T015 [US2] 不具合を再現するテストを先に書き、修正の前に失敗することを確かめる(FR-007、US2-4)。コミット: `test: reproduce the draft guide bug (054)`(T016 まで push しない)
- [ ] T016 [US2] T015 のテストが通る最小の変更で `apps/web/src/` の該当箇所を直す。案内・記入画面・書き込みの見た目と動作は必要な範囲を超えて変えない。コミット: `fix: ... (054)`

### テストの前提をそろえる(判定が「書き込みが終わる前にタブを閉じた」場合。アプリの不具合の場合も、対象テストの固定の待ちが原因に含まれるなら行う)

- [x] T017 [US2] contracts/e2e-changes.md D3 に従い、`e2e/diary.spec.ts:85` の `await page.waitForTimeout(800);` を `await expectDraftSaved(page, '8かのぶん');` に置き換え、`:45` と同じ形のコメント(045 の待ち方を 054 で当てはめた)を 1 行付ける。他の行を変えない。手元で `npm run test:e2e -- e2e/diary.spec.ts` が 4 プロジェクトで成功することを確かめる。コミット: `fix: wait for the draft to be saved before closing the tab in the draft guide e2e (054)`
- [x] T018 [US2] `e2e/draft-close-054.spec.ts` を削除し、`e2e/helpers/draft.ts` の `hasDraft` の `export` を外す(D1。使う場所が `draft.ts` の中だけになる)。コミット: `test: remove temporary draft guide diagnostics (054)`
- [x] T019 [US2] `.github/workflows/e2e-repeat-054.yml` の E2E の行を段階 2(`e2e/diary.spec.ts --repeat-each=10`、`--project` なし)に変える(RW2)。コミット: `ci: repeat the draft guide e2e on all projects (054)`。T017〜T019 を(アプリを直した場合は T015・T016 も)まとめて **push する**
- [x] T020 [US2] (確認のタスク)quickstart.md Q6 を行う。対象テストの失敗が 4 プロジェクトそれぞれ 0 / 60、`git diff origin/main -- e2e/diary.spec.ts` が `:85` の置き換えとコメントだけ、`skip`・`fixme`・`retries`・`timeout`・`waitForTimeout` の追加なし、`playwright.config.ts` の差分なし。失敗があればトレースで原因を確かめ(Q4)、同じ原因なら直し方を見直し、違う原因なら記録して人間に確かめる(spec Edge Cases)
- [x] T021 [US2] `measurements.md` §2 に段階 2 の行を書き、§4 の「対応」を確定する。コミット: `docs: record the repeat run of the draft guide e2e after the fix (054)`

---

## Phase 6: User Story 4 - 既知の脆弱性がない状態で push できる (Priority: P1)(2026-12-31 追加)

**状況(2026-12-31)**: T001〜T012・T017〜T021 は完了(measurements.md)。T020 で webkit が 1 / 60 失敗し、Phase 7 を足した。`npm audit` の失敗で push できないため、**Phase 6 を最初に行い、その push に、それまでの文書のコミット(spec の改訂 `497f9ca`・plan などの改訂)をまとめて含める**。

**Goal**: `minimatch` の既知の脆弱性を 0 件にし、push の前のチェックを飛ばさずに push できるようにする(SC-007)。

**Independent Test**: `npm audit` が 0 件、`npm run verify` が成功、依存の定義の差分が research.md §11 の 3 つだけ、lint の対象と指摘の件数が更新の前と同じ。

- [x] T026 [US4] (2026-12-31 完了: 人間が案 1 を採用)(確認のタスク・人間の判断)research.md §11 の案 1(`minimatch` と、それが直接使う `brace-expansion`・`@isaacs/nonrecursive-glob-match` の 3 つを更新)を人間が認めたことを Issue で確かめる(FR-021)。認められていなければ、ここで止まる
- [x] T027 [US4] quickstart.md Q8 を行う(contracts D6)。更新の前後の lint の比較、`npm audit fix`(`--force` なし)、`package.json` の差分なし・`package-lock.json` の差分が 3 つだけ、`npm run verify` の成功。`minimatch` 以外の脆弱性が見つかった場合は、直さずに記録して人間に確かめる(FR-022)。コミット: `chore: update minimatch to fix GHSA-p9q2-3w37-w9wr (054)`
- [x] T028 [US4] `measurements.md` §9 を書く(data-model.md §9。PR の CI の行は T025 で埋める)。コミット: `docs: record the minimatch update (054)`。T027・T028 と、それまでの文書のコミットを **push する**(`--no-verify` を使わない。FR-023。ワークフローの `paths` に当たらないため、測定の run は動かない)

---

## Phase 7: User Story 3 - webkit で入力が書きかけとして書かれない原因が分かり、直る (Priority: P1)(2026-12-31 追加)

**Goal**: webkit の失敗の原因を「テスト側」「アプリ側」「特定できない」のどれかに判定して記録し(SC-006)、判定に合わせて直し、4 プロジェクトで 0 / 60 にする(SC-002)。

**Independent Test**: `measurements.md` §7・§8 に段階 3 の記録と判定があり、段階 4 の測定で 4 プロジェクトそれぞれ 0 / 60。アプリ側の場合は、修正の前に失敗し修正の後に成功する再現のテストがある。

- [x] T029 [US3] contracts/e2e-changes.md D4 に従い、`e2e/helpers/draft.ts` の `hasDraft` を一時的に `export` し、一時的な診断用のテスト `e2e/draft-webkit-054.spec.ts`(W1・W2)を作る。手元で `npm run test:e2e -- e2e/draft-webkit-054.spec.ts --project=webkit` が成功し、`[054-webkit]` の行が出ることを確かめる。コミット: `test: add temporary webkit diagnostics for the draft guide e2e (054)`
- [x] T030 [US3] `.github/workflows/e2e-repeat-054.yml` の E2E の行を段階 3 にする(RW8)。コミット: `ci: repeat the webkit draft diagnostics (054)`。T029・T030 を **push する**(段階 3 が 6 台で動く)
- [x] T031 [US3] (確認のタスク)quickstart.md Q9 の 3 を行う。run の完了を **foreground で 1 回だけ**待ち(sleep・再試行で繰り返し確かめない)、data-model.md §7 の件数と、`[054-webkit]` の行と失敗した回の状態を集める。失敗したテストのトレースは Q4 と同じく確かめて削除する。どれかの台が準備で失敗したら、新しい push で測り直す(RW5)
- [x] T032 [US3] `measurements.md` §7・§8 を書き、research.md §9 の表で判定する(FR-016)。仮説は記録で確かめるか否定するまで原因として書かない。コミット: `docs: record the webkit draft diagnostics and the cause (054)`
- [x] T033 [US3] (条件: T032 で「特定できない」、または開発用の画面の構成だけで起きる)分かったこと・分からなかったこと、ブランチに残っているもの(ワークフロー・診断用のテスト・アーティファクト)を `measurements.md` に書いてコミットし、Issue で人間に方針を確かめて**止まる**(FR-016、spec Edge Cases) **失敗が 0 件だった場合**(180 回で起きない確率は約 5 %)は、記録して止まり、人間に次のどれにするかを確かめる: (1) 同じ段階 3 をもう 1 回測る(合わせて 360 回)、(2) 段階 2 の 1 件はまれな事象として記録し、段階 4(4 プロジェクト × 60 回)で 0 件なら SC-002 を満たすとして進める、(3) 範囲から外す。推測で直さない
- [ ] T034 [US3] (条件: T032 で「アプリ側」)再現して修正の前に失敗するテストを先に書く(contracts D5。FR-018、US3-3)。コミット: `test: reproduce the lost draft input on the editor (054)`(T035 まで push しない)
- [ ] T035 [US3] 判定に合わせて直す。アプリ側なら T034 のテストが通る最小の変更で記入画面を直す(FR-019。「読み込みまで入力できない」を選ぶ場合は、先に plan を改訂して監査を受ける)。テスト側なら `expectDraftSaved` の読み方を直す(FR-017)。コミット: `fix: ... (054)`
- [ ] T036 [US3] 診断用のテスト `e2e/draft-webkit-054.spec.ts` を削除し、`hasDraft` の `export` を外す。コミット: `test: remove temporary webkit draft diagnostics (054)`
- [ ] T037 [US3] ワークフローの E2E の行を段階 4 にする(RW8)。コミット: `ci: repeat the draft guide e2e on all projects after the webkit fix (054)`。T034〜T037 をまとめて **push する**
- [ ] T038 [US3] (確認のタスク)quickstart.md Q10 を行う。run の完了を foreground で 1 回だけ待ち、対象テストの失敗が 4 プロジェクトそれぞれ 0 / 60 であることを確かめる。失敗があれば、トレースで原因を確かめる(同じ原因なら直し方を見直し、違う原因なら記録して人間に確かめる)
- [ ] T039 [US3] `measurements.md` に段階 4 の行と §8 の「対応」を書く。コミット: `docs: record the repeat run after the webkit fix (054)`

---

## Phase 8: User Story 3(続き)- 診断の対象を広げる (Priority: P1)(2026-12-31 追加。人間の判断「案 1」)

**状況(2026-12-31)**: T027〜T033 は完了(measurements.md §7〜§9)。段階 3 の 2 回で、判定は「特定できない」(H3 は否定。記録のある失敗は H4 の形の 1 件だけ。記録のない `:42` でも 2 件)。人間の判断で、診断の対象を `diary.spec.ts` のテストにも広げて測る。

**Goal**: 失敗した回の記録を、失敗が起きたテストそのものから取り、research.md §12 の表で判定する(SC-006)。上限の回数までに判定できなければ、止まって人間に確かめる。

**Independent Test**: `measurements.md` §10 に段階 3' の記録と判定がある。`git diff origin/main -- e2e/diary.spec.ts` が、`:85` の置き換えとコメント、import の 1 行だけ。

- [x] T040 [US3] contracts D7 に従い、`e2e/helpers/diag-054.ts` を作る(`recordOpens` を `draft-webkit-054.spec.ts` から移し、`form` と URL の変化の記録を足し、失敗したときだけ行を出す自動の fixture)。`draft-webkit-054.spec.ts` と `diary.spec.ts` の import を変える。手元で quickstart.md Q11 の 1・2 を行う。コミット: `test: record webkit diagnostics on failures of the diary e2e (054)`
- [x] T041 [US3] T040 を **push する**(段階 3' の 1 回目が動く。RW9)。quickstart.md Q11 の 3 を行い(foreground で 1 回だけ待つ)、`measurements.md` §10 を書く。コミット: `docs: record the widened webkit diagnostics run (054)`
- [ ] T042 [US3] (条件: T041 で記録のある失敗が 0 件)ワークフローの先頭のコメントを更新する空でない変更で、新しい push をする(2 回目。上限)。T041 と同じく記録する。コミット: `ci: rerun the widened webkit diagnostics (054)`・`docs: record the second widened webkit diagnostics run (054)`
- [x] T043 [US3] research.md §12 の表で判定し、`measurements.md` §10 に書く。アプリ側で、再現して修正の前に失敗するテストを書けるなら T034 へ進む(T034〜T039 をこの判定で行う。T036 の削除の対象に `diag-054.ts` と `diary.spec.ts` の import の戻しを含める)。コミット: `docs: conclude the widened webkit diagnostics (054)`
- [x] T044 [US3] (条件: 上限(T042)までに記録のある失敗が出ない、判定が「特定できない」、または再現のテストを書けない)分かったことと、ブランチに残っているもの(ワークフロー・`diag-054.ts`・`draft-webkit-054.spec.ts`・`diary.spec.ts` の import・`hasDraft` の `export`)を `measurements.md` に書いてコミットし、Issue で人間に次のどれにするかを確かめて**止まる**: (1) 本件では webkit の原因を扱わず記録して終える(SC-002 は満たせない)、(2) 原因の調査を別の Issue に分ける、(3) そのほか。推測で直さない

---

## Phase 5: Polish & 後始末

- [x] T022 [P] `measurements.md` §6 に、research.md §6 の別のファイルの固定の待ち(名前と件数だけ。FR-014)と、「入力の直後にタブを閉じると書きかけが残らない件(§1 の A。憲章 IV)は、人間の判断(2026-12-30)で起票しない」という判断と日付だけを書く(提案はしない)。コミット: `docs: record out-of-scope findings of the draft guide e2e (054)`
- [x] T023 保存したアーティファクトを削除し(保存がある場合。RW7)、`measurements.md` §5 に削除した日(または 3 日で失効)を書く。保存なしならコミットしない。コミット: `docs: record trace artifact cleanup (054)`
- [x] T024 (2026-12-31 改訂: 診断用の `e2e/helpers/diag-054.ts`・`e2e/draft-webkit-054.spec.ts` が残っていれば削除し、`diary.spec.ts` の import を `./helpers/test.ts` に戻し、`hasDraft` の `export` を外してから)`.github/workflows/e2e-repeat-054.yml` を削除する。コミット: `ci: remove the temporary draft guide e2e repeat workflow (054)`
- [ ] T025 (確認のタスク)quickstart.md Q7 を行う。`git diff origin/main --name-only` が `e2e/diary.spec.ts`・`e2e/helpers/draft.ts`・`package-lock.json`・`specs/054-fix-draft-guide-e2e/` だけ(webkit の原因がアプリ側なら、直した `apps/web/src/` のファイルと再現のテストが加わる)で、`.github/`・`package.json` がない、`npm run verify` が通る。PR を作り(main へのマージは人間が行う)、PR の通常の `CI`(4 プロジェクトの全件)の結果を foreground で 1 回だけ待って、本 Feature の変更による新しい失敗がないこと(US2-5・SC-003)。対象外の失敗は名前と件数だけを `measurements.md` に書く(FR-014)。引き継ぎのコメントで、別のファイルの固定の待ち(research.md §6)だけを、人間に別の Issue として提案する(「入力の直後にタブを閉じる件」は起票しない判断のため、提案しない)

---

## Dependencies & Execution Order

- T001 → T002 → T003 → T005 → T006 →(A が失敗: T007 で止まる)
- T006 → T004 → T008(push)→ T009 → T010 →[T011]→ T012 → 分岐
  - 書き込みの前に閉じた: T017 → T018 → T019(push)→ T020 → T021 → T022 → T023 → T024 → T025
  - アプリの不具合: T014 → T015 → T016 →(必要なら T017)→ T018 → T019(push)→ T020 → …
  - 特定できない: T013 で止まる
- T004 は T002・T003 と別ファイルで並行して書けるが、push は T005・T006(手元の再現)の後にする(A が再現しなければ CI で測る意味がないため)。
- T022 は T012 の後ならいつでもよい [P]。T023 は T024 の前に行う(ワークフローを消した後にアーティファクトの削除が残らないように)。

## Parallel Example

```text
# Phase 2: 別ファイルのため並行して書ける(push は T006 の後)
T003 e2e/draft-close-054.spec.ts
T004 .github/workflows/e2e-repeat-054.yml

# Phase 5
T022 measurements.md §6(T012 の後ならいつでも)
```

- **2026-12-31 の改訂の後の順序**: T026(人間の判断)→ T027 → T028(push。これで初めて push できる)→ T029 → T030(push)→ T031 → T032 → 分岐
  - 特定できない: T033 で止まる
  - アプリ側: T034 → T035 → T036 → T037(push)→ T038 → T039
  - テスト側: T035 → T036 → T037(push)→ T038 → T039
  - その後 T022 → T023 → T024 → T025(PR)
- T026 で案 1 が認められない場合は、Phase 7 も push できないため進めない(人間の判断に従って plan を改訂する)。

## Implementation Strategy

- **MVP**: Phase 1〜3(T001〜T012)。原因の判定と根拠が記録される(SC-001)。
- 続けて Phase 4(T017〜T021)で直し、4 プロジェクトで 0 / 60 を確かめる(SC-002)。各段は前段の CI の結果に依存するため、並行できる作業はほぼない。
- 原因が分からない・疑いが否定された場合は、推測で直さず止まる(T007・T013)。

## 受け入れ条件との対応

| 受け入れ条件 / 要件 | タスク |
|---|---|
| US1-1(書き込みの前に閉じると案内が出ないかの確認と記録)、FR-001 | T002・T003・T005・T006(否定された場合 T007) |
| US1-2(CI の firefox で 50 回以上、回数・失敗件数・run の ID)、FR-002、SC-001 | T004・T008・T009・T010 |
| US1-3(失敗時のトレースで理由と A との関係)、FR-003 | T011 |
| US1-4(A が再現し失敗 0 件なら原因を判定し根拠を記録) | T012 |
| US1-5(トレースに架空のデータだけ、秘密情報なし)、FR-011・FR-012・SC-004 | T004(RW3・RW4)・T011・T023 |
| FR-004・FR-013(失敗したテストのトレースだけ、短期間の保存) | T004(RW4)・T023 |
| US2-1(4 プロジェクトで各 50 回以上すべて成功)、FR-009、SC-002 | T017・T019・T020・T021 |
| US2-2(確かめる内容が同じ)、FR-006、SC-005 | T017・T020 |
| US2-3(固定の待ちでなく、書かれたことを待つ)、FR-005 | T017(既存の `expectDraftSaved`)・T020 |
| US2-4(アプリの不具合の再現テストが修正前に失敗)、FR-007 | T014・T015・T016 |
| US2-5(全件で新しい失敗なし)、FR-010、SC-003 | T025 |
| FR-008(原因不明のまま上限・待ち・再試行を足さない) | 全タスク共通の「変えないもの」・T007・T013 |
| FR-014(対象外の不安定なテスト・別のファイルの固定の待ちは記録だけ) | T009・T022・T025 |
| Edge Case: 対象外のテストの失敗 | T009・T020・T025 |
| Edge Case: 書き込みの前に閉じても案内が出る | T007 |
| Edge Case: タブの終了で入力が端末に残らない(憲章 IV) | T022(人間の判断(2026-12-30)で起票しない。§6 に判断と日付だけを書く。直さない) |
| Edge Case: firefox 以外での失敗 | T020(段階 2 は 4 プロジェクト。同じ原因かをトレースで確かめる) |
| Edge Case: 同じ前提の別のテスト | T017(同じファイルは `:85` だけが対象。research.md §5)・T022(別のファイルは記録) |
| US3-1(webkit で 50 回以上、失敗した回の状態の記録)、FR-015 | T029・T030・T031・T032 |
| US3-2(テスト側・アプリ側・特定できないの判定と根拠)、FR-016、SC-006 | T032(特定できない場合 T033) |
| US3-3・US3-4(アプリ側: 再現するテストが修正の前に失敗・入力が失われない)、FR-018・FR-019 | T034・T035・T038 |
| US3-5(テスト側: 確かめる内容が同じ、書き込みに影響しない)、FR-017 | T035・T038 |
| US3-6(失敗 0 件なら推測で直さない) | T033 |
| US4-1・US4-2(`npm audit` 0 件・`npm run verify` 成功)、FR-020・FR-023、SC-007 | T027・T028 |
| US4-3(依存の定義の差分)、FR-021 | T026(人間の判断)・T027 |
| US4-4(lint の対象・指摘が同じ) | T027 |
| US4-5(E2E 全件で新しい失敗なし) | T025 |
| FR-022(`minimatch` 以外の脆弱性は記録して人間に確かめる) | T027 |
| Edge Case: `minimatch` だけでは更新できない | T026(research.md §11 で該当することを確認済み) |
| Edge Case: 開発用の画面だけで起きる | T032・T033 |
| Edge Case: webkit の修正でほかのテストが失敗する | T038 |
| FR-015(広げた診断。2026-12-31) | T040・T041・T042 |
| FR-016(判定・特定できなければ止まる) | T043・T044 |
| `:42` の同じ形の失敗(FR-014 の但し書き) | T041・T043(判定の材料にし、アプリの修正で直れば記録する) |
| `:101` の形の違う失敗(FR-014) | T041(名前と件数だけ) |
