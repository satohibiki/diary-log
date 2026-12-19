# Research: 不安定なテスト（単体・E2E）の原因を切り分けて直す

**Feature**: `033-flaky-test-stabilization` | **Date**: 2026-12-18

この文書は、計画の段階で読んだコード（main `748db98` を基点にした `3f3a2b4`）から立てた **仮説** と、仮説を確かめる方法、採る直し方の方針を記録する。原因の確定は実装の段階の再現で行い、結果は `verification.md` に書く（FR-001・FR-002）。ここに書いた仮説は、再現の結果で否定されてよい。

---

## §0 共通の決定

### 0.1 再現の環境

- **Decision**: 単体テスト（T1）は、まず macOS の手元で条件を変えて試し、再現しなければ CI と同じ Linux（`node:26` 系の Docker イメージ、または Playwright 公式イメージ。どちらも Node は `.nvmrc` の版）で試す。E2E の firefox（T3・T4）は、Playwright 公式の Docker イメージ `mcr.microsoft.com/playwright:v<@playwright/test の版>-noble` で再現と確認を行う（026 の quickstart §7 と同じ方法）。chromium の T2 は手元（macOS）で始め、再現しなければ同じ Docker イメージで試す。
- **Rationale**: CI は `ubuntu-latest`。026 で、macOS と Linux でブラウザーの挙動が違うことが分かっている（WebKit）。Firefox も、プロセスの構成・メモリの扱いが OS で違う。
- **Alternatives considered**: CI で調査用の実行を繰り返す → 1 回 40〜50 分かかり、トレースも保存しない（FR-008）ため、原因の特定に使えない。却下。

### 0.2 失敗の観察方法

- **Decision**: 手元の実行のトレース（`trace: 'retain-on-failure'`、`test-results/`）と、コミットしない一時的な記録用コードで観察する。トレース・スクリーンショットはコミットせず、原因の要点だけを `verification.md` に写す。
- **Rationale**: FR-008（CI に保存しない）。トレースにはテスト用のセッションの Cookie が含まれる。
- **Alternatives considered**: CI のアーティファクトとして保存 → spec のスコープ外・FR-008 に反する。却下。

### 0.3 禁止する直し方（FR-003。全タスクに適用）

`test.skip`・`fixme`・`fail`、`retries` の変更、制限時間の延長（`test.setTimeout`、`{ timeout }`、`testTimeout`・`hookTimeout`）、固定時間の待機の追加や延長（`waitForTimeout`、`setTimeout`・`sleep` による待ち、vitest の `vi.advanceTimersByTime` を「時間で待つ」目的で使うことを含む）、プロジェクト（ブラウザー）の除外、期待値の緩和（回数・文言・閾値・確認する対象を減らす、`.first()` への置き換え）。`playwright.config.ts`・`vitest.config.ts`・`.github/` は変更しない。

許す直し方: 「待つべき状態」を明示的に待つ（DOM の状態、要求の完了、IndexedDB の内容など）、テスト同士で共有している状態を切り離す、React の保留中の処理を `act` で流し切る（時間ではなく処理の完了を待つため）。T3 の既存の `waitForTimeout(800)` は、状態を待つ形に置き換えてよい（spec Clarifications）。

### 0.4 アプリの不具合だった場合

- **Decision**: アプリは直さない（FR-005）。原因と再現の条件を `verification.md` に記録してコミットし、Requirements Analyst に差し戻す。他のテストの作業は続けてよい。
- **Rationale**: spec Clarifications・スコープ外。

### 0.5 新しい依存

- **Decision**: 追加しない。調査に使う Docker イメージ（Playwright 公式・Node 公式）は手元の確認だけに使い、リポジトリには加えない。
- **Rationale**: 憲章 VI。026 と同じ扱い。脆弱性の状況の調査は不要（依存を変えないため。`npm audit` は品質ゲートで毎回実行される）。

---

## §1 T1: `keep-field-visible.test.tsx` › Layout focusin

### 観察した事実（コード）

- テストは `RequireAuth`（`signedIn`）の内側に `Layout` を描き、`findByLabelText('タグ')` で入力欄が現れるのを待ってから、`fireEvent.focusIn(field)` を 1 回送り、`scrollIntoView`（差し替え）が 1 回呼ばれることを確かめる。
- `RequireAuth` は `GET /me` の結果を `useEffect` の中の Promise で受け取り、`setStatus` で `ready` にしてから子（`Layout`）を描く。この状態の更新は `act` の外（テストの `findBy*` の待ちの中）で起きる。
- `Layout` は `useEffect`（**passive effect**）で `document` に `focusin` の受け手を登録する（`useKeepFieldAboveToolbar`）。
- `findBy*`（Testing Library の `waitFor`）は、DOM の変化（MutationObserver）または一定間隔の確認で条件を満たした時点で解決する。
- CI の失敗は「呼ばれた回数が 0」。要素は見つかっている（`findByLabelText` は成功している）。

### 仮説（優先順）

| # | 仮説 | 根拠 | 確かめ方 |
|---|---|---|---|
| H1-a | **passive effect が実行される前に `focusIn` を送っている**。`act` の外で起きた描画では、DOM への反映（commit）の後、`useEffect` の実行は React のスケジューラーの別のタスクに回る。`findBy*` は commit の直後（MutationObserver）に解決できるため、負荷が高い CI では、受け手の登録より先に `focusIn` が送られる | 回数が 0（受け手がない場合と一致）。単独では通る（スケジューラーのタスクがすぐ走る）。全体の実行・並列の負荷で起きやすい | (1) 失敗の条件の探索（下の「再現の条件」）。(2) コミットしない一時的な変更で、`findByLabelText` の直後に `document` に受け手が登録されているかを記録する（例: `addEventListener` を包んで登録の時刻を記録）。(3) 決定的に再現させる確認: コミットしない一時的な変更で、スケジューラーのタスクを遅らせる（例: テストの中で `MessageChannel` を一時的に遅らせる）と、単独の実行でも 0 回になることを確かめる |
| H1-b | `findBy*` で得た入力欄が、その後の再描画で別の要素に置き換わり、切り離された要素に `focusIn` を送っている | 切り離された要素のイベントは `document` に届かない | `focusIn` の直前に `field.isConnected` と `document.contains(field)` を記録する |
| H1-c | 同じワーカーで先に実行された別のテストファイルの状態（`HTMLElement.prototype.scrollIntoView` の差し替え・`document` の受け手・`vi.restoreAllMocks` の順序）が残る | vitest の既定はファイルごとに分離（`isolate: true`）なので可能性は低い | `web` プロジェクトの全体を `--sequence.shuffle` で実行し、失敗したときの前のファイルを記録する |

### 再現の条件（この順に試す。どれかで再現したら次に進まない）

1. 単独: `npx vitest run --project web apps/web/tests/keep-field-visible.test.tsx` を 30 回（比較の基準。Issue では 15 回とも合格）。
2. `web` プロジェクトの全体: `npx vitest run --project web` を 30 回。
3. `npm run test`（全プロジェクト。CI の `npm run verify` の中の実行と同じ）を 10 回。
4. CPU の負荷をかけた条件: 3 と同時に、別の端末でテスト全体をもう 1 つ実行する。または `--poolOptions.forks.maxForks` を CI の CPU 数（`ubuntu-latest` は 4）に揃える。
5. CI と同じ Linux（§0.1 の Docker、CPU を `--cpus=4` などで制限）で 2〜4。
6. H1-a の決定的な確認（上の表の (3)）。

再現しない場合でも、6 で H1-a が「起きうる」ことを示せれば、それを根拠に直してよい（spec Clarifications「根拠を説明できる修正だけを行う」）。推定であることを記録する。

### 直し方の方針（H1-a が確かめられた場合）

- **Decision**: `findByLabelText` で入力欄を得た後、`focusIn` を送る前に、React の保留中の処理（passive effect を含む）を流し切る。例: `await act(async () => {})`（Testing Library の `act` を使う）。または、`Layout` が描き終わり、受け手の登録が済んだことを、テストから観測できる状態として待つ。どちらを採るかは、再現の後に、より単純で意図が読める方を選ぶ（憲章 VI）。
- **Rationale**: 時間ではなく「React の処理の完了」を待つため、FR-003 の「固定時間の待機」に当たらない。期待値（1 回、アンマウント後は 1 回のまま）は変えない（FR-004、US1-3）。
- **Alternatives considered**:
  - `Layout` の `useEffect` を `useLayoutEffect` に変える → アプリのコードの変更で、利用者に見える振る舞いは変わらないが、テストの都合でアプリを変えることになる。FR-005 の趣旨（アプリを変えない）に沿わないため採らない。
  - `waitFor(() => expect(scroll).toHaveBeenCalledTimes(1))` で囲む → 受け手が登録される前に送った 1 回の `focusIn` は、待っても呼ばれないため効かない。`focusIn` を送り直す形にすると、確かめる内容（1 回のフォーカスで 1 回）が変わる。却下。
  - `vi.useFakeTimers` で時間を進める → 時間で待つ形になり、FR-003 に当たる。却下。
- **FR-006 の確認（US1-4）**: コミットしない一時的な変更で、(1) `Layout` から `useKeepFieldAboveToolbar()` の呼び出しを外すと失敗する、(2) 解除（`removeEventListener`）を外すとアンマウント後の確認で失敗する、の 2 つを確かめて記録し、変更を戻す。

### H1-b・H1-c が原因だった場合

- H1-b: 置き換えの原因（どの再描画か）を記録し、置き換えが終わった後の要素を得る形にする（例: 置き換えの原因になる状態の完了を待ってから `findBy*` する）。
- H1-c: 共有している状態を、このファイルの `beforeEach`・`afterEach` で確実に戻す（`scrollIntoView` は元の値を保存して戻す）。

---

## §2 T2: `my-notebook-today.spec.ts:284`（chromium）

### 観察した事実（コード）

- 手順: 今日の日記がある利用者でノートを開く → 閲覧画面 → 「編集する」 → 本文を書き換える → 「保存する」を押す → **保存の完了を待たずに** ツールバーの「自分の日記」（`mine`）を押す → ノートに新しい本文が表示されること（`shows` = `toBeVisible`）を確かめる → 古い本文が 0 件 → 「次のページ」で裏表紙。
- CI のメッセージは `toBeVisible` の失敗・`element(s) not found`。どの行（`shows` か `backCover` か）かは、CI のログの行番号で確かめる（実装の最初のタスク）。

### 仮説（優先順）

| # | 仮説 | 根拠 | 確かめ方 |
|---|---|---|---|
| H2-a | **保存の完了の前に「自分の日記」を押している**。保存の要求が終わる前（または保存の後の画面の移動の前）にノートへ移るため、ノートが古い内容を読み込む、または保存後の移動（閲覧画面へ）がノートへの移動を上書きする | `saveButton(page).click()` の後に、保存の完了を表す状態（URL の変化・閲覧画面の表示）を待っていない。031 の他のテスト（diary-styles など）は `toHaveURL` で保存後の移動を待っている | トレースで、`mine` を押した時点の URL・保存の要求（`PUT`/`POST`）の完了の時刻、ノートの読み込みの要求の時刻と応答の内容を比べる。`--repeat-each=30`、再現しなければ負荷（他のテストとの連続実行・`my-notebook-today.spec.ts` 全体）をかける |
| H2-b | ノートの画面の表示（めくりの動き・最新のページへの移動）の途中で確かめている | `reducedMotion: 'reduce'` を指定しているため可能性は低い | トレースで、失敗した時点の DOM（`.notebook__page` の中身）を確かめる |
| H2-c | アプリの不具合（保存後にノートが古い内容を返す・キャッシュ） | H2-a を直しても再現する場合 | 保存の完了を待っても再現するかを確かめる。再現すれば §0.4 |

### 直し方の方針

- **Decision（H2-a の場合）**: 「保存する」を押した後、保存の完了を表す利用者に見える状態（保存後に移る画面の URL、または閲覧画面の見出し・本文）を待ってから「自分の日記」を押す。保存後の移動先は、アプリの現在の振る舞い（031）をコードで確かめてから決める。待つ条件は、満たさなければ失敗する `expect`（既定の制限時間のまま）にする。
- **Rationale**: 利用者も保存が終わってから次の操作をする。確かめる内容（ノートに新しい内容が出て、古い内容が出ない。US3-1・US3-2）は変えない（FR-004、US2-2）。
- **Alternatives considered**: `shows` の制限時間を延ばす → FR-003。却下。

---

## §3 T3: `diary-styles.spec.ts:142`（firefox）

### 観察した事実（コード）

- `beforeEach` で利用者を作ってログインする。テストは `/diaries/new?date=2026-11-06` を開き、最初の操作の「1行日記」タブのクリックで、30 秒（テスト全体の制限時間）を使い切って失敗した。
- `DiaryForm` は、下書きの書き出しの完了（`pendingFlush`）→ 旧形式の下書きの移し替え → 下書きの読み込み（IndexedDB）→ 下書きの日付の一覧、の順に `await` してから `loaded` にする。タブそのものが `loaded` の前に表示されるかは、実装の最初に確かめる。
- E2E は `npm run dev`（Vite の開発サーバー）に対して実行する。
- 既存の `waitForTimeout(800)` は、下書きの保存（入力の 500ms 後、`DRAFT_DELAY_MS`）を待つためのもの。

### 仮説（優先順）

| # | 仮説 | 確かめ方 |
|---|---|---|
| H3-a | 画面が `RequireAuth` の「読み込み中…」・エラー・ログイン画面のまま（`GET /me` が返らない、セッションが無効） | トレースの最後の DOM と URL、`/api/v1/me` の要求と応答 |
| H3-b | Firefox の IndexedDB が開けない・待たされる（前のテストの接続が残る、`blocked`）ため、`DiaryForm` が描けない・タブが描けない | トレースの DOM。コミットしない記録用コードで `indexedDB.open` の `blocked`・`error` の発生を記録する |
| H3-c | Vite の開発サーバーが、依存の最適化（optimize deps）の再実行でページを読み込み直し、操作の対象が消える | 開発サーバーの出力（`new dependencies optimized`・`reloading`）を、Docker の実行のログで確かめる |
| H3-d | 前のテスト（同じファイルの先行のテスト、または firefox の前のファイル）の後始末の不足で、ブラウザーの状態が残る | `diary-styles.spec.ts` 全体を `--repeat-each` で、さらに firefox のプロジェクト全体で実行して、単独と比べる |

再現の条件: Docker（§0.1）の firefox で、(1) 単独 30 回、(2) `diary-styles.spec.ts` 全体を 10 回、(3) 再現しなければ firefox のプロジェクト全体（`--project=firefox`）を 1〜2 回。

### 直し方の方針

- 原因が待ち不足（例: 下書きの読み込みの前に操作している）なら、その状態を待つ。
- **既存の `waitForTimeout(800)` の置き換え（原因と別に行う）**: 下書きが IndexedDB に書き込まれたこと（`diary-drafts` の `drafts` に、この日付の新規の下書きのキーがあること）を `expect.poll` で待つ形に置き換える。理由: 固定時間の待機は、書き込みが 800ms を超える環境で、再読み込みの後に下書きが戻らない失敗を生む。確かめる内容（再読み込みの後にタブと本文が戻る。保存後に下書きが消える。US2-4・US2-5）は変えない。IndexedDB を読むコードは、このテストの後半にある既存の読み方と同じにする（同じファイルの中で関数にまとめる。憲章 VII）。
- 原因がアプリ（下書きの読み込みが終わらない等）なら §0.4。Firefox・Vite の不具合で、テストの書き方で避けられないなら、記録して人間に報告する（spec Clarifications）。
- **Alternatives considered**: テストの制限時間の延長・firefox の除外 → FR-003。却下。

---

## §4 T4: `toolbar.spec.ts:592`（firefox、`Page crashed`）

### 観察した事実

- axe（`@axe-core/playwright` の `AxeBuilder.analyze()`、`expectNoSeriousViolations`）の実行中に、Firefox のページのプロセスが落ちた。単独で 3 回は通った。
- Playwright の設定は `workers: 1`。1 つのワーカーが、firefox のプロジェクトの全テストで同じブラウザーを使い続ける（コンテキストはテストごと）。
- axe は、ページの中に大きなスクリプトを入れて、DOM 全体を調べる。

### 仮説（優先順）

| # | 仮説 | 確かめ方 |
|---|---|---|
| H4-a | 前のテストで作ったコンテキスト・ページの閉じ忘れなどで、ブラウザーのメモリが増え続け、axe の実行で上限を超える | firefox のプロジェクト全体の実行で、各テストの前後のブラウザーのコンテキストの数（`browser.contexts().length`）を、コミットしない記録用コードで記録する。`newContext` を使うテスト（e2e 全体で約 40 か所）の後始末を確かめる。Docker のメモリを CI と同程度（`--memory=16g`、`--shm-size` は Playwright の推奨に従う）にして実行し、`docker stats` でメモリを記録する |
| H4-b | Firefox（Playwright 同梱の版）と axe の組み合わせの不具合 | `toolbar.spec.ts` 全体と、T4 単独を Docker の firefox で 30 回。単独で再現すれば、Firefox の版・axe の版・クラッシュのログ（`--debug` 相当の出力）を記録する |
| H4-c | Docker・CI の共有メモリ（`/dev/shm`）の不足 | Docker の `--ipc=host` の有無で比べる。CI（GitHub の runner）は Docker の中ではないため、`--ipc=host` 付きの結果を CI に近いものとして扱う |

再現の条件: Docker の firefox で、(1) 単独 30 回、(2) `toolbar.spec.ts` 全体を 30 回（US2-6 の確認の条件でもある）、(3) 再現しなければ firefox のプロジェクト全体を 1〜2 回（1 回あたり、CI の全体の約 1/4 = 10〜15 分と見込む）。

### 直し方の方針

- H4-a: 閉じ忘れているテストを特定し、そのテストで作ったコンテキスト・ページを閉じる（後始末の追加。確かめる内容は変えない）。同じ原因で他のテストも不安定なら、spec Edge Cases に従い同じ修正の範囲で直して記録する。
- H4-b・H4-c で、テストの書き方で避けられない場合: **直せないもの** として、原因・再現の条件・関係する版を記録し、人間に報告する（spec Clarifications）。テストは変えない。この場合、SC-002（CI 3 回）で T4 が再び落ちる可能性があるため、US3-2 の扱いを人間に確認する。
- **Alternatives considered**: axe の対象を減らす（`include`・`exclude`・規則の除外）→ 確かめる対象を減らすため FR-003。firefox だけ axe を飛ばす → プロジェクトの除外に当たる。どちらも却下。

---

## §5 4 件に共通する原因の可能性

- T3・T4 はどちらも firefox で、前のテストの状態（H3-d・H4-a）が共通の原因になりうる。T3 と T4 の調査で同じ原因が見つかったら、1 か所で直し、記録は 4 件それぞれに残す（spec Edge Cases）。
- T1 は単体テストで、E2E とは原因を共有しない。

---

## §6 CI の実行回数と順序（SC-002。1 回 40〜50 分）

### 前提

- CI のワークフロー `CI` は、`pull_request` と `main` への `push` だけで実行される。**PR を作る前のフィーチャーブランチへの push では CI は実行されない**。
- `npm run verify`（単体テストを含む）は E2E の前に実行される。T1 が失敗すると、数分で終わり E2E まで進まない。
- `pre-push` フックが `npm run verify` を実行するため、push の前に単体テスト・lint・型検査・`npm audit` は手元で通っている。

### Decision

1. T1〜T4 の再現・修正・手元の 30 回の確認（SC-003）は、すべて手元（macOS と Docker の Linux）で行い、その間は PR を作らない（CI を使わない）。各タスクのコミットは push してよい（PR がないので CI は動かない）。
2. 4 件の作業と `verification.md` の記録（SC-002 の欄を除く）が終わったら、PR を作る（main 向け）。この push による実行を **1 回目** とする。
3. 1 回目が成功したら、同じ実行を再実行して **2 回目**、続けて **3 回目**（`gh run rerun <run-id>`。spec Clarifications で、再実行で数えてよいとしている）。1 回ずつ結果を確かめてから次を始める。
4. 途中で失敗したら、US3-2 に従う: T1〜T4 なら修正に戻り（新しいコミットで 1 回目から数え直す）、それ以外のテストなら記録して人間に報告し、扱いを決めるまで数えない。
5. 3 回の成功の後、SC-002 の結果（run の番号・結果・時刻）を `verification.md` に書く。この記録のコミットは `specs/033-flaky-test-stabilization/` だけを変える（コードを変えない）。この push で PR の CI がもう 1 回走るが、これは SC-002 の 3 回に数えない（3 回は、コードの変更をすべて含む同じコミットで数える）。この実行が失敗した場合も、US3-2 と同じ扱いにする。

### 見積もり

| 場合 | CI の実行回数 | 時間の目安 |
|---|---|---|
| 最短（1 回目から 3 回続けて成功） | 3 回 + 記録のコミットの 1 回 = 4 回 | 3 回で約 2〜2.5 時間（順に実行するため）。記録の分を含めて約 3〜3.5 時間 |
| 1 回失敗して直す（よく起きると見込む） | 5〜6 回 | 約 4〜5 時間 |
| 上限の目安 | 8 回 | 8 回目までに 3 回続けて成功しない場合は、作業を止めて人間に相談する（不安定さが 4 件以外にも広がっている可能性があるため） |

- **Rationale**: 手元の 30 回（SC-003）で頻度の低い失敗を先に潰してから CI に出すことで、CI の失敗による数え直し（1 回あたり 40〜50 分の損失）を減らす。CI を調査に使わない（§0.1）。
- **Alternatives considered**:
  - 修正のたびに PR を出して CI で確かめる → 4 件で少なくとも 4 回余分にかかり、原因の観察もできない。却下。
  - 3 回を並行して実行する → GitHub Actions では同じ実行の再実行は同時にできない。別のコミットを作ると「同じコミットで 3 回」の条件を満たさない。却下。
- **担当**: CI の 3 回の確認は QA の段階で行う（spec Clarifications「QA が `gh pr checks --watch` などで 1 回ずつ結果を確かめる」）。

---

## §7 変更してよいファイル

| 区分 | ファイル |
|---|---|
| テスト | `apps/web/tests/keep-field-visible.test.tsx`（T1）、`e2e/my-notebook-today.spec.ts`（T2）、`e2e/diary-styles.spec.ts`（T3）、`e2e/toolbar.spec.ts`（T4）。H4-a・H3-d で後始末の不足が見つかった場合は、そのテストのファイル |
| 補助 | `e2e/helpers/`・`apps/web/tests/helpers.ts` は、複数のテストで同じ原因を直す場合だけ（憲章 VII） |
| 記録 | `specs/033-flaky-test-stabilization/verification.md`（新規） |
| 変えない | `apps/`・`packages/` の実行時のコード（FR-005）、`playwright.config.ts`、`vitest.config.ts`、`.github/`、`package.json`・`package-lock.json` |
