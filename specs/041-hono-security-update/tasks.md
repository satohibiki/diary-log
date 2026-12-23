---

description: "hono の脆弱性を修正して main の CI を通す の実装タスク"
---

# Tasks: hono の脆弱性を修正して main の CI を通す

**Input**: Design documents from `/specs/041-hono-security-update/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/dependency-change.md, quickstart.md

**Tests**: 新しいテストは追加しない(research.md §5)。修正前に失敗して修正後に成功する検査は、品質ゲートの `npm audit` にあたる。T001 で修正前の失敗を確かめてから、T002 で更新する(テストを実装より先に置く順序)。回帰がないことは、既存のテストを**1 件も変えずに**すべて通して確かめる(SC-004)。

**Organization**: 1 つのタスクは 1 回のコミットで終わる大きさにする。コミットを作るのは T002 だけ。ほかのタスクは確認・push・報告で、ファイルを変えない。

**止まる条件(spec の Edge Cases)**: 次のどれかが起きたら、ソース・テスト・設定・ほかの依存を直して通すことはせず、その時点で作業を止め、Issue で報告する。

- 型検査・lint・テスト・ビルド・E2E のどれかが、hono の更新で失敗する
- `npm audit` で、hono 以外の依存に既知の脆弱性が出る
- ロックファイルの差分が contracts/dependency-change.md §3 の条件を満たさない(「一覧と一致しない場合」に従う)
- Firefox の `e2e/diary-card-reactions.spec.ts:413` が失敗する(失敗した値とログを記録し、Requirements Analyst に差し戻す)

## push の区切り(品質ゲート)

`.githooks/pre-push` は `npm run verify`(typecheck → lint → vitest → `npm audit` → secretlint)を実行する。**hono を更新するまでは `npm audit` で必ず失敗する**ため、このブランチは origin にまだない(spec・plan・tasks はローカルにコミットしてある)。

| # | push する時点 | 含むコミット | push の前に必要なこと |
|---|---|---|---|
| 1(最初の push) | T005(T003・T004 のあと) | spec(`1c24ebd`)、plan・tasks、T002 の hono 更新 | T003 で `npm run verify` が成功し、contracts の差分の条件を満たしている |

- 順序は必ず **hono 更新(T002) → `npm run verify` の成功(T003) → 最初の push(T005)** とする。
- `--no-verify` などで `pre-push` フックを迂回しない(憲章 I、品質ゲート)。
- push は 1 回にまとめる。T002 より前に push を試さない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(041 の US1・US2)
- パスはリポジトリのルートからの相対パス

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 作業の場所をそろえる。

- [ ] T000 ブランチ `041-hono-security-update` を checkout する。このブランチは origin にないため、`git fetch` では見つからない。ローカルのブランチを使う(別のワークツリーで checkout 済みなら `git checkout --ignore-other-worktrees 041-hono-security-update`)。HEAD に spec のコミット(`1c24ebd`)と plan・tasks のコミットがあることを確かめる。ブランチが見えない場合は、すぐに Spec Lead に報告する。コミットはしない

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 修正前の状態を確かめ、比べるための基準を記録する。

- [ ] T001 修正前の状態を確かめる(quickstart.md 手順 1): `npm ci` のあと、(1) `npm audit` が low 1 件(hono `<4.13.26`、GHSA-fchq-xxfc-3c5m)で**失敗する**こと、(2) `npx vitest run` のテストファイル数・テスト件数を記録する(T003 で比べる。SC-004)。この 2 つを T007 の報告に書く。ファイルは変えず、コミットしない

**Checkpoint**: 修正前に `npm audit` が失敗することを確かめた。

---

## Phase 3: User Story 1 - 開発チームが品質ゲートを通して push できる (Priority: P1) 🎯 MVP

**Goal**: hono を 4.13.26 に更新し、`npm audit` と `npm run verify` が成功し、フックを迂回せずに push できる

**Independent Test**: クリーンな状態から `npm ci` して `npm audit` と `npm run verify` が成功し、`git push` が `pre-push` フックを通る

### Implementation for User Story 1

- [ ] T002 [US1] hono を更新する(research.md §2。`apps/server/package.json` と `package-lock.json` だけを変える): `npm install -w @diary/server hono@4.13.26` を実行する。**`npm audit fix`・`npm update`・`npm dedupe`・`overrides` の追加は使わない**(4.13.28 になる、宣言が古いまま残る、または関係のない依存が変わる。research.md §2)。差分が contracts/dependency-change.md §1〜§3 を満たすことを確かめる(`git diff --name-only`、宣言が `"hono": "^4.13.26"` の 1 行だけ、ロックファイルの差分が §3 の 2 か所だけ、`resolved` と `integrity` が §3 の値と一致、`grep -c '"apps/server/node_modules/' package-lock.json` が 0)。§3 と一致しない場合は §3「一覧と一致しない場合」に従う。満たしたらコミットする(例: `fix: update hono to 4.13.26 for GHSA-fchq-xxfc-3c5m (041)`)(FR-001、FR-002、FR-006、FR-007、SC-005)
- [ ] T003 [US1] 品質ゲートを確かめる(quickstart.md 手順 2・3): `node_modules` を消してから `npm ci`、(1) `npm ls hono` が `hono@4.13.26` だけ、(2) `npm audit` が `found 0 vulnerabilities`、(3) `npm run verify` が成功、(4) `npx vitest run` の件数が T001 と同じで、すべて成功、(5) `git diff --name-only origin/main...HEAD` が contracts §1 のファイルだけ。どれかが失敗したら、上の「止まる条件」に従う。ファイルは変えず、コミットしない(FR-002〜FR-005、US1-1、US1-2、US2-1、US2-2、SC-001、SC-002、SC-004、SC-005)

**Checkpoint**: `npm run verify` が成功した。ここまで push しない。

---

## Phase 4: User Story 2 - 利用者から見た日記サービスの挙動が変わらない (Priority: P1)

**Goal**: 依存の更新の前後で、アプリの挙動が変わらないことを確かめる

**Independent Test**: 既存の単体・結合・E2E を、変えずに実行してすべて成功する

### Tests for User Story 2

- [ ] T004 [US2] E2E をローカルで確かめる(任意。quickstart.md 手順 2 の最後): ローカルに E2E の環境(DB・mailpit・証明書・`.env`)がある場合は、`npm run test:e2e` を実行し、すべて成功することを確かめる。環境がない場合は飛ばしてよい。そのときは T007 の報告に「E2E はローカル未実行。T006 の PR の CI で確かめた」と書く。E2E の全体の合否は、どちらの場合も T006 で判定する。ファイルは変えず、コミットしない(US2-3)

---

## Phase 5: Push と PR の CI(FR-008)

- [ ] T005 [US1] 最初の push をし、PR を作る(quickstart.md 手順 4): T003 が成功したことを確かめてから、`git push -u origin 041-hono-security-update` を実行する。`--no-verify` は使わない。`pre-push` フックの `npm run verify` が成功して push が完了することを確かめる(US1-3、SC-003)。続けて、main 向けの PR を作る(本文に、更新した版、勧告の ID、T001〜T004 の結果、スコープ外の事項を書く)。**PR のマージはしない**(人間の作業)
- [ ] T006 [US1] [US2] PR の CI の結果を確かめる(FR-008 は PR の CI の成功を受け入れ条件にしているため、このタスクでは結果の確認が必要): `gh pr checks <PR 番号> --watch` を**1 回だけ、前面で(ブロックして)**実行し、ジョブ `verify` の結果を得る。確かめること: (1)「Run npm run verify」が成功(US1-4)、(2)「Run npm run test:e2e」が chromium・firefox・webkit・mobile-360 のすべてで成功(US2-3)、(3) Firefox の `e2e/diary-card-reactions.spec.ts:413` が成功。E2E が本仕様と関係のない理由で一時的に失敗した場合(例: mobile-360 の `e2e/diary-share.spec.ts:257`)は、失敗したテストと内容を記録し、hono の更新が原因でないことを確かめたうえで、同じコミットの CI を 1 回だけ再実行して(`gh run rerun <run-id> --failed`)、もう一度前面で結果を確かめる。再実行でも失敗する場合、または Firefox の `:413` が失敗した場合は、上の「止まる条件」に従う。テストを書き換えたり省いたりして通さない。ファイルは変えず、コミットしない(FR-008、SC-004、SC-006)

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T007 Issue に報告する: T001 の修正前の結果、T002 のコミットと差分、T003 の結果、T004 の実行の有無と結果、T005 の PR の URL、T006 の CI の結果(run の ID、再実行の有無、失敗したテストがあればその内容)。次のことも書く。
  - main へのマージと、マージ後の main の CI の確認は人間が行う(FR-008、SC-006)
  - mobile-360 の `e2e/diary-share.spec.ts:257` の不安定な失敗は本 Issue のスコープ外で、人間の判断待ちである(別の Issue を人間に提案する)

---

## Dependencies & Execution Order

```text
T000 → T001 → T002 → T003 → T004(任意) → T005 → T006 → T007
```

- すべて順番に行う。並行できるタスクはない(T002 が唯一のコミットで、ほかは T002 の結果を確かめる作業のため)。
- T001 は必ず T002 より前に行う(修正前の失敗と件数の基準を記録するため)。
- T005(push)は、T003 が成功するまで行わない。
- T006 は T005 の PR がないと実行できない。

## Implementation Strategy

- MVP は US1(T002・T003・T005)。これで品質ゲートが通り、ほかのブランチも push できるようになる。
- US2 は同じ変更の回帰確認である。単体・結合テストは T003、E2E の全体は T006(PR の CI)で確かめる。
- main へのマージと main の CI の確認(FR-008 の後半、SC-006 の後半)は人間の作業で、QA の合格後に人間へ依頼する。

## 受け入れ条件とタスクの対応

| spec | タスク |
|---|---|
| US1-1(脆弱性 0 件) | T003 (2) |
| US1-2(`npm run verify` 成功) | T003 (3) |
| US1-3(push でフックが成功) | T005 |
| US1-4(PR の CI の「Run npm run verify」が成功) | T006 (1) |
| US2-1(単体・結合テストを変えずに成功) | T003 (3)(4) |
| US2-2(差分は宣言とロックファイルだけ) | T002、T003 (5) |
| US2-3(PR の CI の E2E が全体で成功、Firefox `:413` を含む) | T004(任意)、T006 (2)(3) |
| Edge Cases(更新で検査が失敗する) | 「止まる条件」、T003、T006 |
| Edge Cases(別の依存に脆弱性) | 「止まる条件」、T003 (2)、contracts §3 |
| Edge Cases(更新先に新しい脆弱性) | T002(contracts §3「一覧と一致しない場合」)、T003 (2) |
| Edge Cases(関係のない E2E の一時的な失敗) | T006(1 回だけ再実行) |
| Edge Cases(Firefox `:413` が再び失敗) | 「止まる条件」、T006 (3) |
| FR-001 | T002 |
| FR-002 | T002、T003(クリーンな `npm ci`、`npm ls hono`) |
| FR-003 | T003 (2) |
| FR-004 | T003 (3) |
| FR-005 | T002、T003 (5) |
| FR-006 | T002(contracts §3) |
| FR-007 | T002(contracts §3。追加されるパッケージがない) |
| FR-008 | T006(PR の CI)、T007(main のマージと CI は人間に依頼) |
| SC-001 | T001(修正前)、T003 (2) |
| SC-002 | T003 (3) |
| SC-003 | T005 |
| SC-004 | T001 (2)、T003 (4)、T006 |
| SC-005 | T002、T003 (5) |
| SC-006 | T006(PR の CI)、T007(main は人間の作業) |
