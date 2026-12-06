---

description: "カレンダーから「みんなの日記」を見る の実装タスク"
---

# Tasks: カレンダーから「みんなの日記」を見る

**Input**: Design documents from `/specs/013-calendar-friends-diaries/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存関係の追加なし。保存形式・DDL の変更なし(マイグレーションなし)。ADR-0014(Status: 提案)は計画で作成済み(plan.md の Constitution Check)。

**既存のテストの変更(憲章 V の記録)**:
- `apps/server/tests/integration/calendar.test.ts`(T012): 応答を厳密に比べているケースは、本仕様で `CalendarMonth` に `followingDates` が加わる(FR-007)ため、期待値に `followingDates: []` を加える。他のキーは増やさず、厳密な比較は保つ。
- `apps/web/tests/calendar.test.tsx`(T012): 型で必須になった `followingDates` を模擬の応答に加える(`[]`)。期待値(クラス `has-diary`、読み上げ `絵日記あり`、リンク先)は変えない。
- `apps/web/tests/diary-view.test.tsx`(T006): 本人の画面で `/feed?date=` の要求が加わるため、本人の画面のケースの模擬の `fetch` にその応答を加える。期待値は変えない。
- 上記以外で変更が必要になった場合は、ここに理由を追記する。
- `apps/server/tests/integration/diary-style-migration.test.ts`・`favorite-visibility.test.ts`(`npm run verify` で判明): どちらも `GET /me/diaries?month=` を厳密に比べている。前者の期待値に `followingDates: []` を加えた。後者(010 の「フォロワーに本人のお気に入りの日付を渡さない」)は、フォロワー B のカレンダーに A の日付が `followingDates` として現れるのが本仕様の意図のため、期待値を `followingDates: [お気に入りの日, ふつうの日]` にした。`favoriteDates` は空のままで、お気に入りの日を区別しないことを確かめている(010 FR-013a の趣旨を保つ)。
- `apps/server/tests/integration/log-safety.test.ts`(T019 の実装時に判明): カレンダーの応答を `toEqual` で厳密に比べているケースの期待値に `followingDates: []` を加えた(T012 の既存のテストの変更と同じ理由。他のキー・他の期待値は変えない)。
- `apps/web/tests/diary-editor.test.tsx`(T008 の実装時に判明): 「見えない日記には見つかりません」のケースは本人(`alice`)の過去の日付の 404 を使っていた。FR-011 により、この場合は意図してエラーから「この日の日記を書く」に変わる。ケースの意図(閲覧できない日記は見つからないと示す)は変えず、他人(`bobby`)の画面にして期待値は保った。本人の404の新しい動作は `diary-view.test.tsx`(T006)で確かめている。

**Spec Auditor の指摘への対応(実装時の記録)**:
- Medium-1(T004・T005、脅威 T5): Hono の `c.req.query()` は同じキーが複数あっても1つの値しか返さないため、`GET /feed` で `c.req.queries('date')` の件数が2以上のときは 422(`field: 'date'`)にする。`date[]` は別のキーであり、`strictObject` にせず「未知のクエリとして無視する」既存の動作を保つ(絞り込みなしの一覧が 200 で返る)。contracts/api.md の「不正な値(…配列)」のうち、`date[]` だけは 422 にならない。T004 のテストをこの期待値にした。
- Medium-2(T020): 文言は「誰が書いたかを示さない」と言い切らない(T020 に反映)。
- Low-1(T011): カレンダーの応答の `Cache-Control: no-store` も確かめる。Low-3(T021): 360px の横スクロールは日付の画面も対象にする。

**回帰のテストについて**: US3(T009・T010)と US4(T018)のテストは、Foundational・US1・US2 の設計(`feedOwnerCondition` の共有、`:handle` を受け取らない API、`DiaryList` の既存のエラー表示)により、書いた時点で通る見込みである。範囲と失敗の見せ方を固定する回帰のテストとして置く(実装タスクを伴わない)。通らなかった場合は、失敗を確かめたうえで修正のタスクを追加する。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US4)

---

## Phase 1: Setup

依存関係・設定の追加はないため、タスクなし。

---

## Phase 2: Foundational(すべてのストーリーの前提)

**Purpose**: 「みんなの日記の一覧の対象」の条件を1箇所にまとめ、クエリ付きの一覧を続きまで読めるようにする。

- [x] T001 `apps/server/src/social/feed.ts` に `feedOwnerCondition(viewerId): SQL`(`and(viewableOwnerCondition(viewerId), ne(users.id, viewerId))`)を切り出し、`GET /feed` がそれを使うようにする(research.md §2)。動作を変えないリファクタリングのため、既存の `apps/server/tests/integration/feed.test.ts`・`list-likes.test.ts`・`view-policy.test.ts` が通ることで確かめる(新しいテストは T004・T012 で加える)
- [x] T002 [P] `apps/web/tests/social.test.tsx` に `DiaryList` のテストを追加する(失敗を確認してコミット): `path="/feed?date=2026-12-05"` で `nextCursor` があるとき、「もっと見る」で `/api/v1/feed?date=2026-12-05&cursor=<値>` を要求する。クエリのない `path` では今までどおり `?cursor=`(contracts/ui.md「DiaryList の変更」)
- [x] T003 [P] `apps/web/src/features/social/DiaryList.tsx` で、`path` に `?` があるときは `&cursor=` で連結する。T002 を通す

**Checkpoint**: 一覧の対象の条件が1つの関数になり、日付で絞った一覧を続きまで読める。

---

## Phase 3: User Story 1 - 日付を選んで、その日のみんなの日記を読む (Priority: P1) 🎯 MVP

**Goal**: 自分の日記の閲覧画面(日付の画面)で、自分の日記の下に「みんなの日記」を表示する。自分の日記がない日は「この日の日記を書く」を出す。

**Independent Test**: B が A と C を承認済みでフォローし、3人が同じ日付に書いた状態で、B が `/users/B/diaries/<日付>` を開くと、B の日記の下に A と C の日記が出る。B の日記がない日は「この日の日記を書く」と A・C の日記が出る。

### サーバー(テスト → 実装)

- [x] T004 [US1] `apps/server/tests/integration/feed-date.test.ts` を新規作成する(失敗を確認してコミット):
  - `GET /api/v1/feed?date=D` が、承認済みでフォローしている公開中の A・C の日付 D の日記だけを返し、別の日付の日記・B 本人の日記を含まない(FR-010、FR-013)
  - 並び順が `GET /api/v1/feed`(絞り込みなし)の同じ日付の部分と同じ(FR-014)
  - `limit=1` と `cursor` で続きを取得でき、全ページを合わせると重複・欠落がない(FR-014)
  - 各項目のキーの集合が 012 の `ListedDiary` と厳密に一致し、`liked`・`canLike` が正しい(US1-3)
  - 該当がないときは `{ items: [], nextCursor: null }`(US1-4)
  - `date=2026-13-01`・`date=abc`・`date=2026-02-30`・`date` を2つ指定 → 422(脅威 T5)
  - 未ログイン → 401(FR-003、US3-6)
  - `date` を指定しない `GET /api/v1/feed` の結果が変わらない
  - 応答に `Cache-Control: no-store` が付く
- [x] T005 [US1] `apps/server/src/social/feed.ts` に `feedQuerySchema`(`querySchema.extend({ date: diaryDateSchema.optional() })`)を加え、`GET /feed` で `date` があるときは `eq(diaries.diaryDate, date)` を条件に加える(contracts/api.md、research.md §3)。`/users/:handle/diaries` は変えない。T004 を通す

### 画面(テスト → 実装)

- [x] T006 [US1] `apps/web/tests/diary-view.test.tsx` に日付の画面のテストを追加する(失敗を確認してコミット。既存の模擬の変更は冒頭の記録のとおり):
  - 本人の画面(`/users/<me>/diaries/2026-11-05`)で、自分の日記の後に見出し「みんなの日記」(`h2`)の欄があり、`/api/v1/feed?date=2026-11-05` を要求し、各日記にニックネーム・「いいね」・「この日記を開く」がある(US1-1、FR-013)
  - 「この日記を開く」の `href` が `/users/<相手>/diaries/2026-11-05`(US1-2)
  - 0件のとき「この日のみんなの日記はありません。」(US1-4、FR-016)
  - 本人の画面で自分の日記が 404、日付が今日以前 → エラーを出さず「この日の日記を書く」(`href` が `/diaries/new?date=2026-11-05`)と、その下に欄(US1-5、US1-6、FR-011)
  - 本人の画面で自分の日記が 404、日付が未来 → 「この日の日記を書く」を出さず、今までのエラー
  - 本人の画面で自分の日記が 500 → エラーを出し、「この日の日記を書く」を出さない(脅威 T10)
  - 他人の画面の 404 は今までどおりエラー
- [x] T007 [P] [US1] `apps/web/src/features/social/FriendsDiaries.tsx` を新規作成する: `date` を受け取り、`<section aria-labelledby>` + `h2`「みんなの日記」+ `DiaryList path={`/feed?date=${date}`} likes linkToView empty="この日のみんなの日記はありません。"`(contracts/ui.md)
- [x] T008 [US1] `apps/web/src/features/diary/DiaryView.tsx` を変更する: `isSelf`(URL の `:handle` が本人)かつ `:date` が `diaryDateSchema` に合うとき、画面の最後に `FriendsDiaries` を置く。`isSelf` で日記の取得が 404 かつ `:date <= todayLocal()` のときは、エラーの代わりに「この日の日記を書く」を出す(data-model.md「日付の画面の状態」)。T006 を通す

**Checkpoint**: URL で日付の画面を開けば、自分の日記とみんなの日記を読める(MVP)。カレンダーからの経路は US2 で整える。

---

## Phase 4: User Story 3 - 閲覧を許可されていない日記は、一覧に出ない (Priority: P1)

**Goal**: 「みんなの日記」と日付の画面で、閲覧を許可されていない日記・他人のフォロー先を一切出さない。カレンダーの印の範囲は US2 のテスト(T011)で確かめる。

**Independent Test**: D(承認待ち)・E(非公開)・F(B をブロック)・F'(B がブロック)・G(関係なし)が同じ日付に書いた状態で、B の `GET /feed?date=` に A の日記だけが出る。フォロワー H が B の日付の画面を開いても欄がない。

### Tests for User Story 3(回帰のテスト)

- [x] T009 [US3] `apps/server/tests/integration/feed-date.test.ts` に範囲と反映のテストを追加する:
  - D・E・F・F'・G の日付 D の日記が `GET /feed?date=D` に1件も出ない(FR-001、FR-002、FR-004、US3-2、SC-002)
  - A が退会した直後、A の日記が出ない(US3-4)
  - A の非公開化・B のフォロー解除・A による B のフォロワー削除・A による B のブロック・A の日記の削除のそれぞれの直後の要求で、A の日記が出ない(FR-015、US3-3、US3-4、SC-004)
- [x] T010 [P] [US3] `apps/web/tests/diary-view.test.tsx` に回帰のテストを追加する: 他人(H から見た B)の画面では「みんなの日記」の見出しがなく、`/api/v1/feed` への要求が1回もない(FR-005、US3-5、脅威 T3)

**Checkpoint**: 「みんなの日記」の範囲が、みんなの日記の一覧と同じであることが固定される。

---

## Phase 5: User Story 2 - カレンダーの色で、自分とみんなが書いた日を見分ける (Priority: P2)

**Goal**: カレンダーで4種類の日付を色・形・印・読み上げで区別し、自分の日記かみんなの日記がある日は日付の画面へ、どちらもない日は記入画面へリンクする。

**Independent Test**: B だけ・A だけ・B と A・誰もいない日を用意し、B のカレンダーで見え方・読み上げ・リンク先を確かめる。

### サーバー(テスト → 実装)

- [x] T011 [US2] `apps/server/tests/integration/calendar-following.test.ts` を新規作成する(失敗を確認してコミット):
  - `GET /api/v1/me/diaries?month=M` の `followingDates` が、承認済みでフォローしている公開中の A・C の、その月の日付だけを、重複なく古い順で返す。A と C が同じ日に書いても1回だけ(FR-007、US2-9、脅威 T2)
  - 月の初日・末日を含み、前月・翌月の日付を含まない
  - B 本人だけが書いた日を含まない。B と A の両方が書いた日を含む(US2-1、US2-3)
  - 応答のキーが `dates`・`favoriteDates`・`followingDates` の3つだけで、`followingDates` の各要素が `YYYY-MM-DD` の文字列(書き手・件数を含まない)
  - D・E・F・F'・G の日付を含まない。A の退会後に含まない(FR-001、FR-004、US3-1、SC-002)
  - A の非公開化・B のフォロー解除・A による B のフォロワー削除・ブロック・A の日記の削除の直後の要求で、A だけによる日付が消える(FR-009、US3-3、US3-4、SC-004)
  - 未ログイン → 401
- [x] T012 [US2] `packages/shared/src/api.ts` の `CalendarMonth` に `followingDates: string[]` を加え(data-model.md の JSDoc のとおり)、`apps/server/src/social/feed.ts` に `followingDiaryDates(db, viewerId, first, next)`(`feedOwnerCondition` を使う `SELECT DISTINCT diary_date … ORDER BY diary_date`)を実装し、`apps/server/src/diaries/routes.ts` の `GET /me/diaries` の応答に加える。型の追従として `apps/server/tests/integration/calendar.test.ts` の厳密な期待値と `apps/web/tests/calendar.test.tsx` の模擬の応答に `followingDates: []` を加え(冒頭の記録)、`CalendarPage.tsx` はこの時点では値を使わない。T011 を通す

### 日付の状態の規則(テスト → 実装)

- [x] T013 [P] [US2] `apps/web/tests/calendar-day-state.test.ts` を新規作成する(失敗を確認してコミット): `dayState` の全組み合わせ(`own`・`following`・`favorite` の真偽 × 過去・当日・未来)について、`kind`・`className`・`label`・`to` が data-model.md と contracts/ui.md の表どおり。未来は `own`・`following` にかかわらず印なし・リンクなし(US2-1〜US2-4、US2-6、SC-003)。`label` に書き手・件数が入らない(US2-9)
- [x] T014 [P] [US2] `apps/web/src/features/calendar/day-state.ts` を新規作成し、`dayState` を実装する(research.md §6)。T013 を通す

### カレンダーの画面(テスト → 実装)

- [x] T015 [US2] `apps/web/tests/calendar.test.tsx` にテストを追加する(失敗を確認してコミット):
  - 模擬の応答の `followingDates` に応じて、自分だけ・両方・みんなだけ・どちらもない日のセルが、contracts/ui.md の要素・クラス・`aria-label`・リンク先になる。両方とみんなだけの日に `•` の印(`aria-hidden`)、お気に入りの日に `★`(US2-1〜US2-6)
  - みんなだけの日のリンクが `/users/<me>/diaries/<日付>`、どちらもない日は `/diaries/new?date=<日付>`(FR-011、FR-012、US1-7)
  - 未来の日付に `followingDates` が含まれても印・リンクがない
  - 前後の月へ移ると、その月の応答で同じ規則で示される(US2-7)
  - 凡例(「自分の日記がある日」「みんなの日記だけがある日」「みんなの日記もある」「お気に入り」)がある
- [x] T016 [US2] `apps/web/src/features/calendar/CalendarPage.tsx` で `followingDates` を集合として持ち、`DayCell` を `dayState` の結果の描画に置き換え、凡例 `calendar-legend` を加える(contracts/ui.md)。T015 を通す
- [x] T017 [US2] `apps/web/src/styles.css` に `--cal-own`・`--cal-following`・`--cal-on-mark`(ライト・ダーク)、`.has-diary`・`.following-only`・`.day__following`・`.calendar-legend`・`.friends-diaries` の見た目を加える(research.md §5、contracts/ui.md)。見た目のみの調整のため TDD の対象外(憲章 V)。360px での横スクロールとコントラストは T021 の E2E で確かめる

**Checkpoint**: カレンダーで4種類の日を区別でき、日付を選ぶと日付の画面(または記入画面)が開く。

---

## Phase 6: User Story 4 - 読み込みに失敗したことが分かる (Priority: P3)

**Goal**: カレンダーと「みんなの日記」の読み込みの失敗を、「誰も書いていない」「ない」と見せない。

**Independent Test**: 接続なし・500 で、カレンダーと日付の画面にエラーが出て、空のカレンダーや「ありません」が出ない。

### Tests for User Story 4(回帰のテスト)

- [x] T018 [US4] `apps/web/tests/calendar.test.tsx` と `apps/web/tests/diary-view.test.tsx` に回帰のテストを追加する:
  - カレンダーの要求が 500・接続なし → 表(`table`)がなく、`role="alert"` のエラー(接続なしは `NETWORK_ERROR_TITLE`)が出る(FR-017、US4-2、US4-3、SC-006)
  - 日付の画面で `/feed?date=` だけが 500・接続なし → 自分の日記は表示されたまま、欄にエラーが出て「この日のみんなの日記はありません。」が出ない(FR-016、FR-017、US4-1、US4-3)

**Checkpoint**: 失敗は常に失敗として示される。

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T019 [P] `apps/server/tests/integration/log-safety.test.ts` にテストを追加する: `GET /me/diaries?month=`(`followingDates` あり)と `GET /feed?date=` の要求で、ログに日付・相手のハンドル・ニックネーム・本文が出ない(FR-019、脅威 T7)。既存の仕組みで通る見込みの回帰のテスト
- [x] T020 [P] `apps/web/tests/privacy.test.tsx` に追記の文言のテストを加え(失敗を確認)、`apps/web/src/features/legal/PrivacyPage.tsx` に research.md §7 の説明を追記する。文言の追加とテストを1回のコミットにする(テストを先に書き、失敗を確認してから文言を加える)
- [x] T021 `e2e/calendar-friends.spec.ts` を新規作成する(Chromium・WebKit): quickstart.md のシナリオ 1・4〜7・9 の主要な流れ(カレンダーの4種類の日の見た目と読み上げ → 両方の日を選んで A・C の日記 → 「いいね」と「この日記を開く」 → みんなだけの日に「この日の日記を書く」 → どちらもない日に記入画面 → H が B の画面を開いても欄がない)、範囲外の利用者の日付に印がないこと、幅 360px で横スクロールなし(US2-8、FR-021)、axe で違反なし、キーボードだけで日付の選択から「この日の日記を書く」・欄の「いいね」まで操作できる(FR-020)、白黒表示(CSS `filter: grayscale(1)`)でもクラスと印で4種類が区別される(SC-003)
- [x] T022 `e2e/performance.spec.ts` に「みんなの日記」の表示時間の計測を加える: フォロー先 20 人が同じ日に書いた状態で、日付の画面を開いてから欄の1件目が表示されるまでが 2 秒以内(SC-005)
- [x] T023 quickstart.md の手動の確認(特に 2・3・8・10)を行い、結果と計測値を ADR-0014 の「影響」に追記して Status を「採択」にする提案を Issue に書く(採択は人間の判断)。`npm run verify` を通して push する

---

## Dependencies & Execution Order

- **Phase 2(T001〜T003)** → すべてのストーリーの前提。T001 は T005・T012 の前に必要。T002→T003 は T007 の前に必要
- **US1(T004〜T008)**: T004→T005、T006→T007・T008(T007 は T006 と並行可、T008 は T007 の後)
- **US3(T009・T010)**: T005・T008 の後(回帰のテスト)
- **US2(T011〜T017)**: T001 の後に T011→T012。T013→T014 は T012 と並行可。T015 は T012・T014 の後、T016 は T015 の後、T017 は T016 の後。日付の画面へのリンクの動作確認には US1 が必要
- **US4(T018)**: T008・T016 の後
- **Polish(T019〜T023)**: T019 は T005・T012 の後、T020 はいつでも、T021・T022 はすべてのストーリーの後、T023 は最後

### Parallel Opportunities

- T002・T003 は T001 と並行(サーバーと Web)
- US1 のサーバー(T004・T005)と画面(T006〜T008)は並行
- US2 の T013・T014(Web の純粋関数)は T011・T012(サーバー)と並行
- T019・T020 は互いに並行

```text
# 例: Foundational の後に並行して進める
Task: "T004 [US1] feed-date.test.ts を作成"      (サーバー)
Task: "T006 [US1] diary-view.test.tsx に追加"     (Web)
Task: "T013 [US2] calendar-day-state.test.ts"   (Web、純粋関数)
```

## Implementation Strategy

1. **MVP**: Phase 2 → US1 → US3。URL で日付の画面を開けば、自分の日記とみんなの日記を読め、範囲が固定される(憲章 III を満たさなければ公開できないため US3 を MVP に含める)
2. **カレンダー**: US2 で印と経路を加え、SC-001(1回の操作)を満たす
3. **失敗の表示**: US4
4. **仕上げ**: ログ・プライバシーの説明・E2E・性能・ADR

## 受け入れ条件とタスクの対応

| 受け入れ条件・要件 | タスク |
|--------------------|--------|
| US1-1(日記の下に A・C の日記) | T004、T006、T008、T021 |
| US1-2(この日記を開く) | T006、T021 |
| US1-3(いいね) | T004、T006、T021 |
| US1-4(みんなの日記がない表示) | T004、T006 |
| US1-5・US1-6(この日の日記を書く) | T006、T008、T015、T021 |
| US1-7(どちらもない日は記入画面) | T013、T015、T021 |
| US2-1〜US2-4(色・印・読み上げ) | T011、T013、T015、T017、T021 |
| US2-5(色以外で区別) | T013、T015、T021 |
| US2-6(星マーク) | T013、T015 |
| US2-7(月の移動) | T015 |
| US2-8(360px) | T017、T021 |
| US2-9(誰が・何件か出ない) | T011、T013 |
| US3-1(範囲外の日付に印なし) | T011、T021 |
| US3-2(範囲外の日記を提供しない) | T009 |
| US3-3・US3-4(5秒以内の反映) | T009、T011 |
| US3-5(フォロワーの画面に出ない) | T010、T021 |
| US3-6(未ログイン) | T004、T011 |
| US4-1〜US4-3(失敗の表示) | T018 |
| FR-001〜FR-005 | T001、T004、T005、T009〜T012 |
| FR-006〜FR-009 | T011〜T017 |
| FR-010〜FR-016 | T002〜T009、T015、T016、T018 |
| FR-017 | T012、T018 |
| FR-018(保存なし)・SC-007 | 設計(マイグレーションなし)。T023 で確認 |
| FR-019(ログ) | T019 |
| FR-020(キーボード)・FR-021(画面幅) | T021 |
| SC-001 | T015、T021 |
| SC-002 | T009、T011 |
| SC-003 | T013、T021 |
| SC-004 | T009、T011 |
| SC-005 | T022 |
| SC-006 | T018 |
