---

description: "不安定なテスト（単体・E2E）の原因を切り分けて直す の実装タスク"
---

# Tasks: 不安定なテスト（単体・E2E）の原因を切り分けて直す

**Input**: Design documents from `/specs/033-flaky-test-stabilization/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md（contracts/ はなし）

**Tests**: この Feature の変更はテストそのものである。憲章 V の「不具合を再現して失敗するテストを先に」は、各テストについて、修正の **前** に失敗を再現（または再現できない理由と推定の根拠を記録）するタスク（ゲート）を置くことで満たす（FR-001）。修正のタスクは、必ず対応する再現のタスクの後に置く。T1 は、修正後に「壊したアプリで失敗する」ことも確かめる（FR-006、US1-4）。

**Organization**: Phase 1 で環境と記録の器を用意し、Phase 2 で CI のログから失敗の箇所を確かめる。Phase 3（US1）で T1 を、Phase 4（US2）で T2・T3・T4 を、それぞれ「再現 → 修正 → 手元 30 回の確認」の順で扱う。Phase 5（US3）で全体の確認と CI の 3 回を行う。**T1 を最初に行う**（CI では単体テストが E2E より先に実行されるため。spec US2「確認は T1 の後」）。1 つのタスクは 1 回のコミットで終わる大きさにする（記録だけのタスクも `verification.md` の更新を 1 回コミットする）。

**変更してよいファイル（research §7）**: `apps/web/tests/keep-field-visible.test.tsx`（T1）、`e2e/my-notebook-today.spec.ts`（T2）、`e2e/diary-styles.spec.ts`（T3）、`e2e/toolbar.spec.ts`（T4）、記録の `specs/033-flaky-test-stabilization/verification.md`。後始末の不足が同じ原因で他のテストにも見つかった場合は、そのテストのファイル（記録する）。`e2e/helpers/`・`apps/web/tests/helpers.ts` は、複数のテストで同じ原因を直す場合だけ。**`apps/`・`packages/` の実行時のコード、`playwright.config.ts`、`vitest.config.ts`、`.github/`、`package.json`・`package-lock.json` は変更しない**（FR-005、SC-005）。

**禁止する直し方（FR-003。すべてのタスクに適用）**: `test.skip`・`fixme`・`fail`（vitest の `it.skip`・`it.todo` を含む）、`retries` の変更、制限時間の延長（`test.setTimeout`、`{ timeout }`、`testTimeout`・`hookTimeout`、`findBy*`・`waitFor` の `timeout`）、固定時間の待機の追加や延長（`waitForTimeout`、`setTimeout`・`sleep` による待ち、時間を進めて待つための `vi.advanceTimersByTime`）、プロジェクト（ブラウザー）の除外、期待値の緩和・確かめる対象を減らすこと（回数・文言・閾値の変更、`.first()` への置き換え、axe の `include`・`exclude`・規則の除外）。T3 の既存の `waitForTimeout(800)` を状態を待つ形に置き換えることだけは許す。

**差し戻し・報告の条件**:
- 再現の結果、原因がアプリの不具合（利用者に見える表示・操作・保存の結果の誤り）と分かった場合は、そのテストを直して合わせず、原因と再現の条件を `verification.md` に記録してコミットし、Requirements Analyst へ差し戻す（FR-005、research §0.4）。他のテストの作業は続けてよい。
- 原因がブラウザー・外部の道具（Firefox・axe・jsdom・Vite）の不具合で、テストの書き方で避けられない場合は、「直せない」として原因・再現の条件・関係する版を記録し、人間に報告する（spec Clarifications）。
- research の仮説がすべて否定され、直し方の方針が成り立たない場合は、Solution Architect へ戻す。

**手元の環境**: 開発用 DB（5432）には触れず、quickstart §0 の一時 postgres（55432）を使う。`.env` の変更・調査用の一時的なコード・トレースはコミットしない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる（別のファイルで、未完了のタスクに依存しない）。ただし E2E は `workers: 1` で同じ一時 DB を使うため、実行そのものは順に行う
- **[Story]**: 対応するユーザーストーリー（US1〜US3）

---

## Phase 1: Setup

- [ ] T001 quickstart §0 のとおり一時 postgres を用意し、`specs/033-flaky-test-stabilization/verification.md` を新規作成する。data-model.md の「冒頭: 環境」の項目（実行日・基点のコミット・OS・Node・Playwright の版・Docker イメージ・一時 DB）を書き、T1〜T4 の節の見出しだけを作る。修正前の状態で `npx vitest run --project web apps/web/tests/keep-field-visible.test.tsx` と `npx playwright test e2e/toolbar.spec.ts:592 --project=firefox` が手元で動く（合格する）ことを確かめて記録する。`.env` はコミットしない

---

## Phase 2: Foundational（すべてのストーリーの前提）

- [ ] T002 spec の表の CI の run（49800297871・49764411645・49814202717 の 1 回目・49835538336）のログ（`gh run view <id> --log-failed`）から、各テストの失敗した **行**（T2 は `shows` か `backCover` のどちらか、T3 はタブのクリックか）・失敗のメッセージ・失敗までの時間を確かめ、`verification.md` の各節の「観測された失敗」に書く。T4 の run を、PR #40 の CI の履歴（`gh run list --branch 032-detail-action-icons`）から探し、見つかれば番号を書く（見つからなければ、その旨を書く）。ログからトレース・Cookie などを写さない（FR-007）

**Checkpoint**: 4 件の失敗の箇所が記録され、再現の作業を始められる

---

## Phase 3: User Story 1 - 単体テスト（T1）が毎回同じ結果になる (Priority: P1) 🎯 MVP

**Goal**: `keep-field-visible.test.tsx` の Layout focusin が、実行の順番や負荷に左右されず、毎回同じ結果になる

**Independent Test**: 再現した条件（例: `web` 全体）で、修正後に連続 30 回すべて合格する（quickstart §1）

- [ ] T003 [US1] **再現（ゲート）**: quickstart §1 の 1〜5 の順に、T1 の失敗の条件を探す（どれかで再現したら次に進まない）。あわせて、コミットしない一時的な記録用コードで、`focusIn` を送る直前に (a) `document` に `focusin` の受け手が登録されているか（H1-a）、(b) `field.isConnected`（H1-b）を記録する。結果（条件ごとの実行回数と失敗回数、記録した値）を `verification.md` の T1 の節に書いてコミットする。一時的なコードは戻す（`git diff apps/` が空）
- [ ] T004 [US1] **原因の確定（ゲート）**: T003 で再現しなかった場合は、quickstart §1 の 6（スケジューラーのタスクを遅らせる一時的な変更）で、単独の実行で「呼ばれた回数が 0」になるかを確かめる。T003 の記録と合わせて、原因（H1-a / H1-b / H1-c / その他）と、確定か推定かを `verification.md` に書いてコミットする。原因がアプリの不具合なら、ここで差し戻す（T005 以降に進まない）
- [ ] T005 [US1] **修正**: T004 の原因に対応して `apps/web/tests/keep-field-visible.test.tsx` の Layout focusin のテストを直す（H1-a なら、`findByLabelText` の後、`focusIn` の前に、Testing Library の `act` で React の保留中の処理を流し切る形を第一候補とする。research §1）。期待値（マウント中の 1 回のフォーカスで 1 回、アンマウント後も 1 回のまま）と、送る `focusIn` の回数は変えない（US1-3、FR-004）。T004 の条件（スケジューラーを遅らせた状態を含む）で合格することを確かめ、直し方と、それが原因に対応している理由を `verification.md` に書く。テストと記録を 1 回でコミットする
- [ ] T006 [US1] **壊したアプリで失敗することの確認（FR-006、US1-4）**: コミットしない一時的な変更で、(a) `apps/web/src/components/Layout.tsx` の `useKeepFieldAboveToolbar()` の呼び出しを外す → T1 が失敗する、(b) 同じフックの `removeEventListener` を外す → アンマウント後の確認で失敗する、を確かめ、変更を戻す（`git diff apps/web/src` が空）。結果を `verification.md` に書いてコミットする
- [ ] T007 [US1] **確認（SC-003、US1-2）**: T003 で再現した条件（再現しなかった場合は `web` 全体と `npm run test` 全体の両方）で、修正後のテストを連続 30 回実行し、30/30 合格することを確かめて `verification.md` に書いてコミットする。失敗したら T004 に戻る

**Checkpoint**: T1 が直り、`npm run verify` の単体テストが安定する

---

## Phase 4: User Story 2 - ときどき失敗する E2E（T2〜T4）が毎回同じ結果になる (Priority: P1)

**Goal**: T2〜T4 が、読み込み・描画の速さやブラウザーの状態に左右されず、毎回同じ結果になる

**Independent Test**: 各テストを、失敗した CI と同じプロジェクトで連続 30 回実行し、すべて合格する（quickstart §2・§3）

T2・T3・T4 の各グループは互いに独立しており、どの順でも進められる（ファイルが別。ただし E2E の実行は順に行う）。T3・T4 は同じ Docker の環境を使うため、続けて行うと効率がよい。T3・T4 の再現で共通の原因（前のテストの状態など。research §5）が見つかった場合は、1 か所で直し、記録は両方の節に書く。

### T2（chromium。research §2）

- [ ] T008 [P] [US2] **再現（ゲート）**: quickstart §2 のとおり、`e2e/my-notebook-today.spec.ts:284` を chromium で 30 回、再現しなければファイル全体を 10 回、さらに Docker の chromium で同じことを行う。失敗したらトレースで、「自分の日記」を押した時点の URL・保存の要求の完了の時刻・ノートの読み込みの要求と応答の時刻・見つからなかった要素を確かめる。再現しなかった場合は、コードとトレース（合格した実行のもの）から推定できる原因（H2-a: 保存の完了の前に移っている、など）と根拠を書く。原因（確定か推定か）を `verification.md` の T2 の節に書いてコミットする（US2-1）。アプリの不具合（H2-c）なら差し戻す
- [ ] T009 [US2] **修正**: T008 の原因に対応して `e2e/my-notebook-today.spec.ts` の該当のテストを直す（H2-a なら、「保存する」の後、保存の完了を表す利用者に見える状態（保存後に移る画面の URL・見出し・本文。アプリの現在の振る舞いをコードで確かめて決める）を `expect` で待ってから「自分の日記」を押す）。ノートに新しい本文が出て、古い本文が 0 件で、裏表紙へ進めることの確認は変えない（US2-2、FR-004）。直し方と理由を `verification.md` に書き、テストと記録を 1 回でコミットする
- [ ] T010 [US2] **確認（SC-003、US2-2）**: `npx playwright test e2e/my-notebook-today.spec.ts:284 --project=chromium --repeat-each=30`（T008 で再現した条件があれば、その条件でも）で 30/30 合格することを確かめ、`verification.md` に書いてコミットする

### T3（firefox。research §3）

- [ ] T011 [P] [US2] **再現（ゲート）**: quickstart §3 の Docker の firefox で、`e2e/diary-styles.spec.ts:142` を 30 回 → 再現しなければファイル全体を 10 回 → firefox の全体を 1〜2 回。開発サーバーの出力（`DEBUG=pw:webserver`）も残す。失敗したらトレースの最後の DOM・URL・`/api/v1/me` などの要求から、タブが出ない理由（H3-a〜H3-d）を特定する。原因（確定か推定か）を `verification.md` の T3 の節に書いてコミットする（US2-3）。アプリの不具合なら差し戻し、Firefox・Vite の不具合で避けられないなら記録して人間に報告する
- [ ] T012 [US2] **既存の固定の待機の置き換え**: `e2e/diary-styles.spec.ts` の T3 の `page.waitForTimeout(800)` を、下書きが IndexedDB（`diary-drafts` の `drafts`）に、この日付の新規の下書きのキー（`:new:2026-11-06` で終わる）として書かれたことを `expect.poll` で待つ形に置き換える。IndexedDB のキーを読むコードは、同じテストの後半の既存の読み方とまとめ、同じファイルの中の 1 つの関数にする（憲章 VII）。再読み込みの後にタブと本文が戻ること、保存後に下書きが消えることの確認は変えない（US2-4、FR-004）。置き換えの理由を `verification.md` に書き、テストと記録を 1 回でコミットする
- [ ] T013 [US2] **修正**: T011 の原因に対応して `e2e/diary-styles.spec.ts`（前のテストの状態が原因なら、その状態を残しているテストのファイル）を直す。T012 で原因まで解消した場合は、その根拠（T011 の記録と合う理由）を書いて、このタスクは記録だけのコミットにする。直し方と理由を `verification.md` に書いてコミットする
- [ ] T014 [US2] **確認（SC-003、US2-4）**: Docker の firefox で `e2e/diary-styles.spec.ts:142` を 30 回（T011 で再現した条件があれば、その条件でも）実行し、30/30 合格することを確かめて `verification.md` に書いてコミットする

### T4（firefox。research §4）

- [ ] T015 [P] [US2] **再現（ゲート）**: quickstart §3 の Docker の firefox（`--ipc=host`）で、`e2e/toolbar.spec.ts:592` を 30 回 → `e2e/toolbar.spec.ts` 全体を 30 回 → firefox の全体を 1〜2 回。コミットしない一時的な記録用コードで、各テストの前後のブラウザーのコンテキストの数を記録し、`docker stats` でメモリを記録する。再現したら、`--ipc=host` の有無でも比べる（H4-c）。`Page crashed` の条件と原因（H4-a〜H4-c、確定か推定か）、Firefox と axe の版を `verification.md` の T4 の節に書いてコミットする（US2-5）。一時的なコードは戻す
- [ ] T016 [US2] **修正、または「直せない」の記録**: H4-a（コンテキスト・ページの閉じ忘れ）なら、閉じ忘れているテストを直す（後始末の追加。確かめる内容は変えない）。同じ原因で他のテストのファイルも直す場合は、そのファイルと理由を記録する。H4-b・H4-c で、テストの書き方で避けられない場合は、テストを変えず、「直せない」として原因・再現の条件・版を記録し、人間への報告の内容（SC-002 で T4 が再び落ちた場合の扱いの確認を含む）を書く。axe の対象・規則を減らさない。記録（と修正）を 1 回でコミットする
- [ ] T017 [US2] **確認（SC-003、US2-6）**: Docker の firefox で、`e2e/toolbar.spec.ts:592` を 30 回と、`e2e/toolbar.spec.ts` 全体を 30 回実行し、どちらも全件合格することを確かめて `verification.md` に書いてコミットする。T016 で「直せない」とした場合は、このタスクの結果（失敗の頻度）を記録して、人間の判断を待つ

**Checkpoint**: T2〜T4 が手元で 30 回合格する（または、差し戻し・直せないものとして記録・報告されている）

---

## Phase 5: User Story 3 - CI が連続して成功する (Priority: P1)

**Goal**: 修正を含む PR の同じコミットで、CI の `verify` が 3 回続けて成功する（SC-002）

**Independent Test**: PR の head で CI を 3 回（push の 1 回 + 再実行 2 回）実行し、3 回とも成功する（quickstart §5、research §6）

- [ ] T018 [US3] **全体の確認（SC-004・SC-005）**: quickstart §4 のとおり、`npm run verify` と手元の E2E 全体（全プロジェクト）を実行して合格することを確かめる。`git diff --stat main...HEAD` が research §7 の範囲と `specs/033-flaky-test-stabilization/` だけであること、追加された行に禁止事項がないこと、T3 の `waitForTimeout(800)` が消えていること、`apps/`・`packages/` の実行時のコードに差分がないことを確かめる。結果を `verification.md` の「末尾: 全体の確認」に書いてコミットし、push する（PR はまだ作らない）
- [ ] T019 [US3] **PR の作成**: main 向けの PR を作る（説明に、T1〜T4 の原因と修正の要約、`verification.md` への案内、CI の 3 回の確認の段取りを書く）。この push による CI の実行を 1 回目とする。ここまでが実装の担当で、以降は QA の担当とする
- [x] T020 [US3] **CI の 3 回の確認（QA）**: `gh pr checks <PR> --watch` で 1 回目の結果を確かめ、成功したら `gh run rerun <run-id>` で 2 回目、成功したら 3 回目を実行する（1 回 40〜50 分。1 回ずつ順に）。途中で失敗したら US3-2 に従う: T1〜T4 なら、失敗の内容を記録して該当の Phase に戻す（新しいコミットで 1 回目から数え直す）。T1〜T4 以外なら、テストと失敗の内容を記録して人間に報告し、扱いが決まるまで数えない。8 回目までに 3 回続けて成功しない場合は、作業を止めて人間に相談する（research §6）
- [x] T021 [US3] **CI の結果の記録**: 3 回の run の番号・コミット・結果・時刻を `verification.md` の「CI（SC-002）」に書き、`specs/033-flaky-test-stabilization/` だけを変えるコミットで push する。この push による CI の実行は 3 回に数えない（research §6）。この実行が失敗した場合も US3-2 と同じ扱いにする

**Checkpoint**: SC-000〜SC-005 がすべて満たされ、記録が残っている

---

## Dependencies & Execution Order

### Phase の依存

- Phase 1（T001）→ Phase 2（T002）→ Phase 3（US1）→ Phase 4（US2）→ Phase 5（US3）
- Phase 4 は Phase 3 の後に行う（T1 が直らないと CI で E2E の確認に進めないため。spec US2）。ただし手元の E2E の再現（T008・T011・T015）は T1 と独立なので、担当が別なら Phase 3 と並行してよい
- Phase 5 は、T1〜T4 のすべてが「手元 30 回合格」「差し戻し」「直せない（人間が扱いを決めた）」のどれかになってから始める

### タスクの依存

- T1: T003 → T004 → T005 → T006 → T007
- T2: T008 → T009 → T010
- T3: T011 → T012 → T013 → T014（T012 は T011 の後。置き換えで原因が隠れないよう、再現を先に行う）
- T4: T015 → T016 → T017
- T018 → T019 → T020 → T021

### Parallel Opportunities

- T008（T2）・T011（T3）・T015（T4）は別のファイルで独立している。ただし同じ一時 DB と `workers: 1` を使うため、E2E の **実行** は順に行う。調査（トレースの読み取り・記録）は並行してよい

---

## Implementation Strategy

### MVP（User Story 1 のみ）

1. Phase 1・2 を終える
2. Phase 3（T1）を終える → `npm run verify` の単体テストが安定する
3. この時点で、CI が E2E まで進める状態になる

### 段階的な進め方

1. T1 → T2 → T3 → T4 の順に、それぞれ「再現 → 修正 → 30 回の確認」を終え、そのたびにコミットして push する（PR がないので CI は動かない）
2. 4 件がそろったら、全体の確認（T018）→ PR（T019）→ CI 3 回（T020）→ 記録（T021）

### CI の回数の見積もり（research §6）

- 最短: 3 回（約 2〜2.5 時間）+ 記録のコミットの 1 回
- 1 回の失敗を見込む: 5〜6 回（約 4〜5 時間）
- 上限の目安: 8 回で止めて人間に相談する

---

## 受け入れ条件との対応

| spec | タスク |
|---|---|
| FR-001 | T003・T004、T008、T011、T015 |
| FR-002 | T001・T002 と、各タスクの `verification.md` への記録 |
| FR-003 | 全タスク（冒頭の「禁止する直し方」）、T018 の差分の確認 |
| FR-004 | T005・T009・T012・T013・T016 |
| FR-005 | 冒頭の「変更してよいファイル」「差し戻し・報告の条件」、T018 |
| FR-006 | T006 |
| FR-007 | T002・T015 と各記録（data-model「書かないもの」） |
| FR-008 | 冒頭の「変更してよいファイル」（`.github/` を変えない）、T018 |
| US1-1〜US1-4 | T003・T004 / T007 / T005 / T006 |
| US2-1・US2-2 | T008 / T009・T010 |
| US2-3・US2-4 | T011 / T012〜T014 |
| US2-5・US2-6 | T015 / T016・T017 |
| US2-7 | 冒頭の「差し戻し・報告の条件」、T004・T008・T011・T016 |
| US3-1・US3-2 | T019・T020 / T020・T021 |
| SC-000 | 確認済み（main `748db98`、CI 成功。plan Constitution Check） |
| SC-001 | T004・T008・T011・T015 |
| SC-002 | T019〜T021 |
| SC-003 | T007・T010・T014・T017 |
| SC-004・SC-005 | T018 |
| Edge Cases（共通の原因・他のテスト・Linux・メッセージの値） | Phase 4 の冒頭、T013・T016、quickstart §3、FR-007 の扱い |

## Notes

- 各タスクの終わりに `git status` で、調査用の一時的なコード・`.env`・トレースが残っていないことを確かめてからコミットする
- push は `pre-push` フック（`npm run verify`）を通す。`--no-verify` は使わない
- コミットメッセージは英語の Conventional Commits 形式で、末尾に `(033)` を付ける（例: `test: flush pending effects before focusin in layout test (033)`）
