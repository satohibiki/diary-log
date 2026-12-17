---

description: "vite の critical な脆弱性を修正して main の品質ゲートを通す の実装タスク"
---

# Tasks: vite の critical な脆弱性を修正して main の品質ゲートを通す

**Input**: Design documents from `/specs/034-vite-security-update/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/dependency-change.md, quickstart.md

**Tests**: 新しいテストは追加しない(research.md §5)。修正前に失敗して修正後に成功する検査は、品質ゲートの `npm audit` にあたる。T001 で修正前の失敗を確かめてから、T002 で更新する(テストを実装より先に置く順序)。回帰がないことは、既存のテストを**1 件も変えずに**すべて通して確かめる(SC-004)。

**Organization**: 1 つのタスクは 1 回のコミットで終わる大きさにする。コミットを作るのは T002 だけ。ほかのタスクは確認・push・報告で、ファイルを変えない。

**止まる条件(spec の Edge Cases)**: 次のどれかが起きたら、ソース・テスト・設定・ほかの依存を直して通すことはせず、その時点で作業を止め、Issue で報告する。

- 型検査・lint・テスト・ビルド・E2E のどれかが、vite の更新で失敗する
- `npm audit` で、vite 以外の依存に既知の脆弱性が出る
- ロックファイルの差分が contracts/dependency-change.md §3 の条件を満たさない

## push の区切り(品質ゲート)

`.githooks/pre-push` は `npm run verify`(typecheck → lint → vitest → `npm audit` → secretlint)を実行する。**vite を更新するまでは `npm audit` で必ず失敗する**ため、このブランチは origin にまだない(spec・plan・tasks はローカルにコミットしてある)。

| # | push する時点 | 含むコミット | push の前に必要なこと |
|---|---|---|---|
| 1(最初の push) | T006(T003・T004 のあと) | spec(`cf250be`)、plan・tasks、T002 の vite 更新 | T003 で `npm run verify` が成功し、contracts の差分の条件を満たしている。T004 で E2E が成功している(または T005 の扱い) |

- 順序は必ず **vite 更新(T002) → `npm run verify` の成功(T003) → 最初の push(T006)** とする。
- `--no-verify` などで `pre-push` フックを迂回しない(憲章 I、品質ゲート)。
- push は 1 回にまとめる。T002 より前に push を試さない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(034 の US1・US2)
- パスはリポジトリのルートからの相対パス

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 作業の場所をそろえる。

- [ ] T000 ブランチ `034-vite-security-update` を checkout する。このブランチは origin にないため、`git fetch` では見つからない。ローカルのブランチを使う(別のワークツリーで checkout 済みなら `git checkout --ignore-other-worktrees 034-vite-security-update`)。HEAD に spec のコミット(`cf250be`)と plan・tasks のコミットがあることを確かめる。コミットはしない

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 修正前の状態を確かめ、比べるための基準を記録する。

- [ ] T001 修正前の状態を確かめる(quickstart.md 手順 1): `npm ci` のあと、(1) `npm audit` が critical 1 件(vite `8.3.0 - 8.3.6`、GHSA-p4f5-76q4-ffq7)で**失敗する**こと、(2) `npx vitest run` のテストファイル数・テスト件数を記録する(T003 で比べる。SC-004)。この 2 つを T007 の報告に書く。ファイルは変えず、コミットしない

**Checkpoint**: 修正前に `npm audit` が失敗することを確かめた。

---

## Phase 3: User Story 1 - 開発チームが品質ゲートを通して push できる (Priority: P1) 🎯 MVP

**Goal**: vite を 8.4.4 に更新し、`npm audit` と `npm run verify` が成功し、フックを迂回せずに push できる

**Independent Test**: クリーンな状態から `npm ci` して `npm audit` と `npm run verify` が成功し、`git push` が `pre-push` フックを通る

### Implementation for User Story 1

- [ ] T002 [US1] vite を更新する(research.md §2 の手順。`apps/web/package.json` と `package-lock.json` だけを変える): (1) `npm audit fix`、(2) `apps/web/package.json` の devDependencies の `"vite": "^8.3.6"` を `"vite": "^8.4.4"` に書き換える、(3) `npm install`。**`npm dedupe`・`npm update`・`npm install -w @diary/web vite@...` は使わない**(関係のない依存が上がる、または vite が 2 つになる。research.md §2)。差分が contracts/dependency-change.md §1〜§3 を満たすことを確かめる(`git diff --name-only`、`grep -c '"apps/web/node_modules/' package-lock.json` が 0、版の一覧が §3 と一致、追加・変更した項目が `"dev": true`・`resolved` が `https://registry.npmjs.org/`)。§3 と一致しない場合は §3「一覧と一致しない場合」に従う。満たしたらコミットする(例: `fix: update vite to 8.4.4 for GHSA-p4f5-76q4-ffq7 (034)`。本文に、変わった推移的な依存の一覧を書く)(FR-001、FR-002、FR-006、FR-007、SC-005)
- [ ] T003 [US1] 品質ゲートを確かめる(quickstart.md 手順 2・3): `node_modules` を消してから `npm ci`、(1) `npm ls vite` が `vite@8.4.4` だけ、(2) `npm audit` が `found 0 vulnerabilities`、(3) `npm run verify` が成功、(4) `npx vitest run` の件数が T001 と同じで、すべて成功、(5) `git diff --name-only origin/main...HEAD` が contracts §1 のファイルだけ。どれかが失敗したら、上の「止まる条件」に従う。ファイルは変えず、コミットしない(FR-002〜FR-005、SC-001、SC-002、SC-004、SC-005)

**Checkpoint**: `npm run verify` が成功した。ここまで push しない。

---

## Phase 4: User Story 2 - 利用者から見た日記サービスの挙動が変わらない (Priority: P1)

**Goal**: 依存の更新の前後で、アプリの挙動が変わらないことを確かめる

**Independent Test**: 既存の単体・結合・E2E を、変えずに実行してすべて成功する

### Tests for User Story 2

- [ ] T004 [US2] ビルドと E2E を確かめる(quickstart.md 手順 2 の後半): (1) `npm run build -w @diary/web` が成功、(2) `npm run test:e2e` がすべて成功(Playwright の webServer は `npm run dev` と `vite build` + `vite preview` を使うため、vite 8.4.4 での開発用サーバー・ビルド・プレビューをまとめて確かめられる)。033(PALH-31)の不安定なテストで一時的に失敗した場合は、そのテストだけを再実行し、成功すれば本仕様の不具合とはみなさない。結果(実行件数・再実行の有無)を T007 の報告に書く。ファイルは変えず、コミットしない(US2-1〜US2-3、SC-004)
- [ ] T005 [US2] E2E をローカルで実行できない場合(DB・mailpit・証明書・`.env` がない)の扱い: E2E を飛ばして進めてよいのは、T003 が成功している場合だけとする。T007 の報告に「E2E はローカル未実行。PR の CI(`npm run test:e2e` を含む)で確かめる」と明記し、QA に引き継ぐ。T004 を実行できた場合、このタスクは不要

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T006 最初の push をする(quickstart.md 手順 4): T003 が成功し、T004 が成功(または T005 の扱い)したことを確かめてから、`git push -u origin 034-vite-security-update` を実行する。`--no-verify` は使わない。`pre-push` フックの `npm run verify` が成功して push が完了することを確かめる(SC-003)。続けて、main 向けの PR を作る(本文に、更新した版・変わった推移的な依存の一覧・T001〜T004 の結果を書く)。**PR のマージはしない**(人間の作業)
- [ ] T007 Issue に報告する: T001 の修正前の結果、T002 のコミットと差分の一覧、T003・T004 の結果(E2E を飛ばした場合はその旨)、PR の URL。main へのマージと、マージ後の main の CI(`verify`)の確認は人間が行うことを書く(FR-008、SC-006)

---

## Dependencies & Execution Order

```text
T000 → T001 → T002 → T003 → T004 (または T005) → T006 → T007
```

- すべて順番に行う。並行できるタスクはない(T002 が唯一のコミットで、ほかは T002 の結果を確かめる作業のため)。
- T001 は必ず T002 より前に行う(修正前の失敗と件数の基準を記録するため)。
- T006(push)は、T003 が成功するまで行わない。

## Implementation Strategy

- MVP は US1(T002・T003)。これで品質ゲートが通り、ほかのフィーチャー(033 など)も push できるようになる。
- US2(T004)は同じ変更の回帰確認で、push の前に行う。
- main へのマージと main の CI の確認(FR-008、SC-006)は人間の作業で、QA の合格後に人間へ依頼する。

## 受け入れ条件とタスクの対応

| spec | タスク |
|---|---|
| US1-1(脆弱性 0 件) | T003 (2) |
| US1-2(`npm run verify` 成功) | T003 (3) |
| US1-3(push でフックが成功) | T006 |
| US1-4(main の CI 成功) | T007(人間に依頼。マージ後に人間が確認) |
| US2-1(単体・結合テストを変えずに成功) | T003 (3)(4) |
| US2-2(E2E を変えずに成功) | T004 (2)、T005 |
| US2-3(差分は宣言とロックファイルだけ) | T002、T003 (5) |
| Edge Cases(更新で検査が失敗する) | 「止まる条件」、T003、T004 |
| Edge Cases(別の依存に脆弱性) | 「止まる条件」、T003 (2) |
| Edge Cases(E2E の既知の不安定さ) | T004 (2) |
| Edge Cases(更新先に新しい脆弱性) | T002(contracts §3「一覧と一致しない場合」)、T003 (2) |
| FR-001 | T002 |
| FR-002 | T002、T003(クリーンな `npm ci`、`npm ls vite`) |
| FR-003 | T003 (2) |
| FR-004 | T003 (3) |
| FR-005 | T002、T003 (5) |
| FR-006 | T002(contracts §3) |
| FR-007 | T002(`"dev": true` の確認) |
| FR-008 | T007(人間の作業) |
| SC-001 | T001(修正前)、T003 (2) |
| SC-002 | T003 (3) |
| SC-003 | T006 |
| SC-004 | T001 (2)、T003 (4)、T004 |
| SC-005 | T002、T003 (5) |
| SC-006 | T007(人間の作業) |
