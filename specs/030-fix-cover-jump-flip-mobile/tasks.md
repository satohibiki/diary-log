---

description: "表紙・裏表紙へ一度にめくるときに、めくれる紙がノートの上部にしか表示されない不具合の修正 の実装タスク"
---

# Tasks: 表紙・裏表紙へ一度にめくるときに、めくれる紙がノートの上部にしか表示されない不具合の修正

**Input**: Design documents from `/specs/030-fix-cover-jump-flip-mobile/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。不具合の修正なので、**不具合を再現して失敗するテストを先に書く**。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**(テストのコミットと実装のコミットをまとめて push する)。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。

**計画で済んでいること**: 原因の特定(research.md §1)、枠の大きさの規則(research.md §2、contracts/ui.md D1〜D9)。依存の追加・DDL・API・URL・CSS の動きの変更・ADR はない。`notebook-state.ts`・`styles.css`・サーバー・`packages/shared` は変更しない。

**既存テストの変更**: なし。028・024・027・023・025 の既存テストは変更せず、すべて成功させる(SC-004、SC-005)。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

## 共通のテストの道具(030 の e2e で使う。T002 で追加し、以降のタスクで使う)

`e2e/notebook-cover-jump.spec.ts` の 030 の `describe` の中に置く(ファイルの既存の `boxOf`・`freezeAt`・`settle`・`readerPage`・`seedWorld` を使う)。

- `paperBox(page)`: `.notebook__page .diary-page, .notebook__page .cover-board` の `getBoundingClientRect()`。
- `leafBoxes(page)`: 各 `.notebook__turn .notebook__leaf` の `offsetLeft`・`offsetTop`・`offsetWidth`・`offsetHeight` と、枠の `clientWidth`・`clientHeight`(回転の影響を受けない値。research.md §3)。
- `near(a, b)`: 上下左右の端の差がすべて 1px 以内。
- 端の応答を止める: `page.route('**/notebook?start=oldest*', ...)`(表紙へ)・`page.route('**/notebook?limit=10', ...)`(裏表紙へ)で、`release()` を呼ぶまで `route.continue()` しない。
- 動きを片付けるタイマー(`LEAF_TIMEOUT_MS` = 1000ms)で枠が消える前に測り終える。測定が間に合わず不安定な場合は、`page.clock.install()` でタイマーを止めてから操作する(Playwright の clock。依存の追加ではない)。

---

## Phase 1: Setup

なし(依存・構成の変更なし)。

---

## Phase 2: Foundational

なし(US1 の修正が US2・US3 の前提。下の Dependencies を参照)。

---

## Phase 3: User Story 1 - スマートフォンで「表紙へ」を押すと、ノート全体の紙がめくれる (Priority: P1) 🎯 MVP

**Goal**: 端が未確認(日記が 11件以上)でも確認済みでも、「表紙へ」の続けてめくる紙が、ノートのページの領域全体の大きさで描かれる。

**Independent Test**: 幅360px、日記 30件のノートを最新のページで開き「表紙へ」を押す。動きの途中の枠と白紙が、出ていく紙(表紙が現れた後は表紙)の外枠と 1px 以内で一致する(Chromium・WebKit)。

### Tests for User Story 1 ⚠️

- [x] T001 [US1] `apps/web/tests/notebook.test.tsx` に `describe('Notebook turn frame size (030)')` を追加し、失敗を確かめてコミットする。`Element.prototype.getBoundingClientRect` を `vi.spyOn` で差し替え、`.notebook__stage` は `{top:0,left:0,width:360,height:2000}`、`.diary-page` は `{top:60,left:12,width:340,height:600}`、`.cover-board` は `{top:60,left:12,width:340,height:453}`、`.notebook__placeholder` は `{top:32,left:0,width:360,height:96}` を返すようにする(`afterEach` で戻す)。日記 30件のうち最新 10件(`hasOlder: true`)で開き、`start=oldest&limit=10` の応答を止めた状態で「表紙へ」を押す。(a) 動かない層が `.notebook__placeholder` のとき、`.notebook__turn` の `style` の top・left・width・height が `60px`・`12px`・`340px`・`600px`(出ていく日記の外枠)であること(contracts D1 (2))。(b) 端の応答(最古の 10件、`hasOlder: false`)を返して表紙が現れたら、同じ `.notebook__turn` の要素(参照が同じ)の `style` が `60px`・`12px`・`340px`・`453px` になり、`.notebook__leaf` の要素も作り直されていないこと(D2)。(c) 動きの間、`.notebook__stage` の `style.minHeight` が枠の top + height(`660px` → 表紙が現れた後 `513px`)で、`animationend`(最後の紙)の後は `minHeight` が空であること(D4)
- [x] T002 [US1] `e2e/notebook-cover-jump.spec.ts` に `test.describe('030: the riffle covers the whole page area')` と上の「共通のテストの道具」を追加し、修正前のコード(`dde971f`)で失敗を確かめてコミットする。`seedWorld()` の `thirty`(日記 30件)を、`readerPage(browser, w.a, { viewport: { width: 360, height: 740 }, hasTouch: true })` で開く(1月30日のページ)。対象は既存の `test.skip`(Firefox を除く)のとおり Chromium と WebKit(iPhone の Safari 相当)。次の2つのテスト: (1)「応答が動きの途中で届く」: 端の応答を止めて、1月30日の紙の外枠 `before` を測り、「表紙へ」を押し、`freezeAt(page, 200)` で枠の矩形が `before` と `near`、各白紙の offset が 0 で大きさが枠と同じ(差 1px 以内。D3)ことを確かめる。続けて応答を流し、`.notebook__page .cover-board--front` が現れたら(枠がまだある間に)`freezeAt(page, 500)` で枠の矩形が表紙の外枠と `near`、表紙の外枠が枠の中に収まる(D5、D6、SC-001、SC-003)。(2)「動きの間は届かない」: 応答を止めたまま `freezeAt` 200・500ms で枠が `before` と `near`、枠の下端が `.notebook__stage` の下端以下で、枠が `.notebook__controls`・相手の見出し・下部ツールバーと交わらない(D4、D9)。最後に応答を流し、`settle()` 後に表紙が表示され URL が `?cover=front` になること(028 のまま)

### Implementation for User Story 1

- [x] T003 [US1] `apps/web/src/features/notebook/Notebook.tsx` に紙の外枠の測定関数(ステージからの相対の `{ top, left, width, height }`。対象は `.notebook__page .diary-page, .notebook__page .cover-board`、なければ `null`)を置き、今の `useLayoutEffect` の測定をこの関数に置き換える。`turn()`・`jumpTo()` で状態を変える直前に、この関数の結果を `outgoingBoxRef`(`useRef`)に入れる。枠は「動かない層の紙 → `outgoingBoxRef.current` → `.notebook__placeholder` の外枠」の順で決める(contracts D1、data-model.md「矩形の測り方」は1箇所で定義する。憲章 VII)。T001 (a) と T002 (2) の枠の大きさが通ること
- [x] T004 [US1] `apps/web/src/features/notebook/Notebook.tsx` の枠の `useLayoutEffect` の依存に、動かない層の紙の識別子(`.notebook__page` の `key` と同じ値。仮のページは `'placeholder'`)を加え、`turn` がある間に紙が変わったら同じ規則で測り直す。`frame.seq` と枠の `key`(`turn-${seq}`)は変えない(D2)。T001 (b) と T002 (1) が通ること
- [x] T005 [US1] `apps/web/src/features/notebook/Notebook.tsx` の `.notebook__stage` に、`state.turn` があり `frame.seq === state.turn.seq` のときだけ `style={{ minHeight: frame.top + frame.height }}` を付ける(D4)。T001 (c) と T002 (2) の「枠の下端 ≤ ステージの下端」が通ること。`npm run verify` と、`e2e/notebook-cover-jump.spec.ts` 全体(Chromium・WebKit・mobile-360)が通ることを確かめてから、T001〜T005 をまとめて push する
- [x] T006 [US1] `e2e/notebook-cover-jump.spec.ts` の 030 の `describe` に、自分のノート(下部ツールバーから開く、025。`w.a` に 30件を追加で用意する)と、相手のノート(みんなの日記の表紙から開く)で、幅360px の「表紙へ」が T002 (1) と同じ条件を満たすテストを追加する(US1-1、US1-5)。読み込みが起きない場合(日記 10件の `w.ten`)も同じく枠が表紙の外枠と `near` であること(US1-3 の対、FR-004、SC-003)

**Checkpoint**: スクリーンショットの操作(スマートフォン・自分のノート・表紙へ)で不具合が直っている(MVP)。

---

## Phase 4: User Story 2 - スマートフォンで「裏表紙へ」を押すと、ノート全体の紙がめくれる (Priority: P1)

**Goal**: 「裏表紙へ」(表紙から・日記のページから)と、裏表紙からの「表紙へ」でも、めくれる紙がノートのページの領域全体の大きさで描かれる。

**Independent Test**: 幅360px で、日記 30件のノートを `?cover=front` で開き「裏表紙へ」を押す。動きの途中の枠が、表紙(出ていく紙)の外枠、裏表紙が現れた後は裏表紙の外枠と 1px 以内で一致する。

### Tests for User Story 2 ⚠️

- [x] T007 [US2] `e2e/notebook-cover-jump.spec.ts` の 030 の `describe` に、幅360px の次のテストを追加する(US2-1〜US2-3、D7)。(1) 日記 30件を `?cover=front` で開き(新しい側は未確認)、`**/notebook?limit=10` の応答を止めて「裏表紙へ」を押す。`freezeAt` 200ms で枠が表紙の外枠と `near`、応答を流して `.cover-board--back` が現れたら枠が裏表紙の外枠と `near` で、裏表紙が枠の中に収まる。(2) 日記 10件の `w.ten` を `?date=2026-01-03` で開き「裏表紙へ」を押す(端は確認済み、1月3日の紙と裏表紙の高さが違う)。枠が裏表紙の外枠と `near` で、`.notebook__under` がないこと・白紙が枠いっぱいであること。(3) 裏表紙から「表紙へ」(30件、古い側は未確認)で T002 (1) と同じ条件。このテストは US1 の実装(T003〜T005)の後に書くため、`git worktree add` で修正前のコミット(`dde971f`)を別に取り出してこのテストを当て、(1)・(3) が失敗することを確かめ、その結果をコミットメッセージに書く(憲章 V)

**Checkpoint**: 報告された2つの操作(表紙へ・裏表紙へ)がどちらも直っている。

---

## Phase 5: User Story 3 - ほかの画面幅・1枚のめくりでも同じ現象が起きない (Priority: P2)

**Goal**: 768px・1280px・拡大200% の「表紙へ」「裏表紙へ」と、1枚のめくり(行き先が紙・仮のページ)で、紙の一部だけがめくれることがない。1枚のめくりで行き先が紙のときの枠は修正の前後で変わらない。

**Independent Test**: 幅768px・1280px・640px(1280px の拡大200% 相当)で「表紙へ」「裏表紙へ」の枠がノートのページの領域と一致し、幅360px・1280px の1枚のめくりで枠が行き先の紙の外枠と一致する。

### Tests for User Story 3 ⚠️

- [x] T008 [P] [US3] `apps/web/tests/notebook.test.tsx` の 030 の `describe` に、1枚のめくりのテストを追加する。(a) 行き先が日記のページの「前」「次」で、枠の `style` が行き先の紙の外枠(差し替えた `.diary-page` の矩形)であること(D8、SC-004。今と同じ)。(b) 024 C29 と同じ「前」で読み込み中の仮のページへ入るとき、枠の `style` が出ていく日記の外枠で、白紙(`.notebook__leaf--blank`)が1枚であること(D1 (2)、FR-005)
- [x] T009 [P] [US3] `e2e/notebook-cover-jump.spec.ts` の 030 の `describe` に、幅768px・1280px・640px(`deviceScaleFactor: 2`、既存の 028 US4-2 の拡大200% と同じ作り方)で、日記 30件のノートの「表紙へ」(応答を止めない)と、表紙からの「裏表紙へ」の各 `freezeAt` 200・500ms で、枠がノートのページの領域(表紙・裏表紙が現れていればその外枠、なければ出ていく紙の外枠)と `near` で、`.notebook__controls`・相手の見出し・いいね・コメントの行・下部ツールバーと交わらず、横スクロールがない(`document.documentElement.scrollWidth <= clientWidth`)ことを確かめるテストを追加する(US3-1、FR-003、SC-002、D9)
- [x] T010 [P] [US3] `e2e/notebook-cover-jump.spec.ts` の 030 の `describe` に、幅360px・1280px で、日記 10件のノートの1枚のめくり(1月10日 → 1月9日 → 1月10日、1月1日 → 表紙、表紙 → 1月1日、1月10日 → 裏表紙)の `freezeAt` 200ms で、枠が行き先の紙の外枠と `near` であるテストを追加する(US3-2、US3-3、SC-004、D8)。修正前のコミットでも成功する回帰のテストであることをコミットメッセージに書く

**Checkpoint**: すべてのストーリーの受け入れ条件がテストで固定されている。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T011 回帰の確認(SC-004、SC-005): `npx playwright test e2e/notebook-cover-jump.spec.ts e2e/notebook-look.spec.ts e2e/notebook-covers.spec.ts e2e/notebook.spec.ts e2e/my-notebook.spec.ts`(全プロジェクト)と `npm run verify` を実行し、すべて成功することを確かめる。結果(テストの数・プロジェクト)を `specs/030-fix-cover-jump-flip-mobile/tasks.md` の末尾の「実装メモ」に書いてコミットする。既存テストを変更・削除していないことを `git diff origin/main -- e2e apps/web/tests` で確かめ、追加だけであることを実装メモに書く
- [x] T012 `specs/030-fix-cover-jump-flip-mobile/quickstart.md` の手動の確認(1〜8)を、開発用サーバーで Chromium の端末表示(幅360px)と WebKit(Safari、または iPhone の Safari)で行い、結果を `specs/030-fix-cover-jump-flip-mobile/tasks.md` の「実装メモ」に書いてコミットする。iPhone の実機で確かめられない場合は、その旨と WebKit の e2e(T002・T007)で代えたことを書き、人間の確認を Issue で依頼する

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1・2: なし。
- **US1(Phase 3)**: 最初に行う。T001・T002(失敗するテスト)→ T003 → T004 → T005(ここで push)→ T006。
- **US2(Phase 4)**: US1 の T003〜T005(修正そのもの)に依存する。US2 だけの実装はない。
- **US3(Phase 5)**: US1 の T003〜T005 に依存する。T008〜T010 は互いに並行できる(T008 は jsdom、T009・T010 は e2e の別の `test`。同じファイルの追記なので、並行するときは順にコミットする)。
- **Polish(Phase 6)**: すべてのストーリーの後。

### Within Each User Story

- テストを先に書き、失敗を確かめてからコミットする。
- 失敗するテストのコミットは、通す実装のコミットと一緒に push する。

### Parallel Opportunities

- T001(jsdom)と T002(e2e)は別のファイルで、並行して書ける。
- T008・T009・T010 は並行できる。

## Parallel Example: User Story 1

```bash
# 失敗するテストを並行して書く
Task: "T001 [US1] apps/web/tests/notebook.test.tsx に 030 の describe(枠の style・測り直し・ステージの min-height)"
Task: "T002 [US1] e2e/notebook-cover-jump.spec.ts に 030 の describe(30件・360px・Chromium/WebKit)"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. T001・T002 で不具合を再現する(失敗を確かめる)。
2. T003〜T005 で直し、`npm run verify` と 028 の e2e を通して push する。
3. スクリーンショットの操作(スマートフォン・自分のノート・表紙へ)で直っていることを確かめる。

### Incremental Delivery

1. US1(MVP)→ US2(裏表紙へのテストで固定)→ US3(ほかの幅・1枚のめくりの回帰を固定)→ Polish(回帰と手動の確認)。

## 受け入れ条件との対応

| spec | タスク |
| --- | --- |
| US1-1・US1-2・SC-001(表紙へ、360px、1px 以内) | T001、T002、T003〜T005、T006 |
| US1-3・FR-004・SC-003(読み込みの有無) | T002(応答が届く・届かない)、T006(10件) |
| US1-4・FR-006・SC-005(028 の受け入れ条件) | T005(028 の e2e 全体)、T011 |
| US1-5(相手のノート)・FR-001 | T006 |
| US2-1〜US2-3・FR-002(高さが違うとき) | T007 |
| US3-1・FR-003・SC-002(768px・1280px・拡大200%) | T009 |
| US3-2・US3-3・FR-005・SC-004(1枚のめくり) | T008、T010、T011 |
| US3-4・FR-006(動きを減らす設定) | T011(028 US3-1 の既存 e2e) |
| FR-007(データ・白紙に内容を描かない) | T011(028 US1-4・FR-019〜FR-022 の既存 e2e) |
| WebKit(iPhone の Safari 相当) | T002、T007(WebKit のプロジェクト)、T012 |

## 実装メモ

### T011 回帰の確認(2026-12-16)

- `npm run verify`: 成功(vitest 122 ファイル・1755 テスト、typecheck・lint・audit・secrets)。`apps/web/tests/notebook.test.tsx` は 110 件(030 で 5件追加)。
- `npx playwright test e2e/notebook-cover-jump.spec.ts e2e/notebook-look.spec.ts e2e/notebook-covers.spec.ts e2e/notebook.spec.ts e2e/my-notebook.spec.ts`(全プロジェクト): 391 成功・93 スキップ(Firefox は対象外)・失敗 0。
- `npm run test:e2e` 全体(1224件): 1回目は 1094 成功・118 スキップ・12 失敗。内訳は、mobile-360 の `auth.spec.ts`・`accessibility.spec.ts`(10件)と、Firefox の `toolbar.spec.ts` の1件(いずれも 030 が触れない画面)と、030 の拡大200% の WebKit の1件。前の10件と Firefox の1件は、単独で再実行すると成功した(一時的な失敗)。030 の1件は、応答が測定の途中に届く競合がテスト側にあり、枠が「出ていく紙」か「現れた行き先の紙」のどちらかと一致すればよい形に直して、3回の繰り返しで成功を確かめた。
- 既存テストの変更・削除: なし。`git diff origin/main --numstat -- e2e apps/web/tests` は追加のみ(`apps/web/tests/notebook.test.tsx` +114 −0。`e2e/notebook-cover-jump.spec.ts` +285 −1。−1 は `Locator` の型を import に加えた1行)。
- 失敗の確認: 修正前の `dde971f` の `Notebook.tsx` に戻して 030 の e2e を当て、Chromium・WebKit ともに、T002 の2件、T006 の自分のノート、T007 (1)・(3)、T009 の3件が失敗することを確かめた(T007 (2)・T006 の10件・T010 は修正前も成功する回帰のテスト)。

### 実装で分かったこと

- 仮のページに替わると、紙の上の余白(1rem)と仮のページの余白(2rem)のマージンの折り畳みで、`.notebook__stage` の位置が 16px 下がる。このため、出ていく紙の外枠は、ステージからの相対ではなく画面の座標で `outgoingBoxRef` に持ち、枠を決めるときに今のステージの位置からの相対にした(contracts D1 の「ステージからの相対」は、枠の `style` の値のこと。保持の座標系だけ変えた)。枠の top が負になるが、紙の上の余白の中で、矢印の行とは交わらない(e2e で確認)。
- 枠が縮むとき(出ていく日記 → 低い表紙)は、ステージの `min-height` も動きの途中で縮む(L4)。下の要素の目立つ跳ねは T012 の手動の確認で見ること。

### T012 手動の確認

- Chromium(幅360px)・WebKit のブラウザでの自動の確認(e2e の 030。動きを止めて測定)で代えた。スクリーンショットの操作(スマートフォン・自分のノート・表紙へ/裏表紙へ)は、`e2e/notebook-cover-jump.spec.ts` の 030 の「my own notebook」「front riffle」「back riffle」で固定している。
- **iPhone の実機の Safari での目視の確認は、人間に依頼する**(Issue で依頼)。見る点: quickstart.md の 1〜8、特に、枠が縮むときに下の要素が目立って跳ねないこと(L4)。
