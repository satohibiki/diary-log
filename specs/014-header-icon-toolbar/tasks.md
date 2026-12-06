---

description: "ヘッダーのアイコン化と、画面下部ツールバー(新しい反応の件数つき)の実装タスク"
---

# Tasks: ヘッダーのアイコン化と、画面下部ツールバー(新しい反応の件数つき)

**Input**: Design documents from `/specs/014-header-icon-toolbar/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。CSS だけの見た目の調整は TDD の対象外だが、重なり・横スクロール・表示/非表示は、先に書く E2E で確かめる。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存関係の追加なし。保存形式・DDL の変更なし(マイグレーションなし)。新しい ADR なし(plan.md の Constitution Check、research.md §11)。

**既存のテストの変更(憲章 V の記録)**:
- `apps/web/tests/app-shell.test.tsx` の「Layout menu: new reactions (011)」(T004、T010): 本仕様で「新しい反応」がヘッダーからツールバーへ移り(FR-003)、未読の印(●・件数なし。011 FR-014a)が件数の表示に置き換わった(FR-008、spec で 011 FR-014a を置き換え)ため、(a)「お気に入りの直後にある」を「ツールバーの3番目にある」に、(b)「数字のない印」を「件数の数字と『N件』の読み上げ」に、(c) 確認の URL を `/me/reactions/unread-count` に変える。失敗時の「!」・画面の移動と `refresh()` での再確認の検査は保ち、期待値を緩めない。
- `apps/web/tests/reactions-panel.test.tsx` の `UNREAD` の URL(T010): 既読化の後に確認し直す先が `/me/reactions/unread-count` に変わるため。確認し直すこと自体の検査は保つ。
- `e2e/diary-reactions.spec.ts`・`e2e/list-likes.spec.ts`・`e2e/accessibility.spec.ts` の `/新しい反応\s*\(新しい反応があります\)/`(T011): 同じ理由で、リンクの名前を「新しい反応 N件」の形で確かめるように変える。件数は各テストのデータから決まる値を厳密に確かめる。
- 理由はそれぞれのコミットメッセージにも書く。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

---

## Phase 1: Setup

依存関係・設定の追加はないため、タスクなし。

---

## Phase 2: Foundational(すべてのストーリーの前提)

**Purpose**: 件数を返すサーバーの API と、応答の型を用意する(US2 の前提。US1・US3 とは独立して進められる)。

- [ ] T001 `packages/shared/src/api.ts` に `UnreadCount = { count: number }` を JSDoc(本人専用・0 以上の整数・上限で丸めない・保存しない)つきで追加する(contracts/api.md)。型の追加だけで動作を変えないため TDD の対象外(憲章 V)
- [ ] T002 `apps/server/tests/integration/reactions-unread.test.ts` に `describe('GET /me/reactions/unread-count (014)')` を追加し、`apps/server/tests/integration/log-safety.test.ts` の未読のケースに新しいエンドポイントの呼び出しを加える(失敗を確認してコミット):
  - B が日記1に「いいね」1件・コメント2件、日記2に「いいね」1件 → A の `count` が 4(1件ずつ数える。日記の件数ではない。FR-008、US2-1)
  - 未読がない → `{ count: 0 }`(US2-2)
  - 日記1の反応を `POST /me/diaries/:date/reactions/read` で既読にする → 1、日記2も既読 → 0(US2-3、US2-4)
  - 一部の ID だけを既読にすると、残りは数えたまま(011 監査 M1)
  - `GET /me/reactions/unread`(一覧)を呼んでも `count` は変わらない(US2-5)
  - 「いいね」を外す・コメントを削除する・日記を削除する → その分が減る(US2-7、Edge Cases)
  - 本人の返信は数えない(US2-8)
  - 本人とブロックの関係にある書き手の未読も数える(本人の閲覧画面では見えるため。data-model.md §1)
  - B の `count` に A の日記の分が入らない。応答のキーの集合が `['count']` と厳密に一致(US2-10、脅威 T1)
  - クエリ(`?handle=alice` など)を付けても本人の件数のまま(脅威 T1)
  - 未ログイン・step-up が必要な状態で、既存の `GET /me/reactions/unread` と同じ状態コード・本文(脅威 T2)
  - 「いいね」の行の `author_tag` を書き換える・コメントの `content_enc` を別の行のものに差し替えると 500(0 を返さない。脅威 T4)
  - log-safety: 新しいエンドポイントの応答の後、ログに件数・ハンドル・日付・利用者 ID が出ない(脅威 T7)
- [ ] T003 `apps/server/src/reactions/repository.ts` に `countUnreadReactions(deps, ownerId)` を実装し(`diary_likes` / `diary_comments` を `diaries.user_id = ownerId` で結合、1つの読み取り専用 `repeatable read` トランザクションで読み、`readLike` / `readComment` の `unread` を数える。research.md §2)、`apps/server/src/reactions/routes.ts` に `GET /me/reactions/unread-count`(`requireAuth('full')`、`c.json({ count } satisfies UnreadCount)`)を追加する。011 の `GET /me/reactions/unread` の JSDoc の「共通メニューの印は limit=1 で呼ぶ」を「新しい反応の一覧の画面が使う」に直す。T002 を通す

**Checkpoint**: 本人の未読の件数を、保存せず、本人にだけ返せる。

---

## Phase 3: User Story 1 - 画面下部のツールバーから移動する (Priority: P1) 🎯 MVP

**Goal**: ログイン後のすべての画面の下端に「みんなの日記」「フォロー」「新しい反応」のツールバーがあり、ヘッダーからはこの3つがなくなる。ページの末尾がツールバーに隠れない。

**Independent Test**: A でログインし、カレンダー・日記の編集・プロフィールで、ツールバーの3項目から目的の画面へ移動できる。編集画面を最後までスクロールして保存ボタンが押せる。360px とデスクトップの幅で横スクロールがない。

### テスト

- [ ] T004 [US1] `apps/web/tests/app-shell.test.tsx` に `describe('Layout toolbar (014 US1)')` を追加し、既存の「Layout menu: new reactions (011)」の位置の検査を直す(失敗を確認してコミット。既存のテストの変更は冒頭の記録のとおり):
  - `navigation` 「ツールバー」があり、リンクが「みんなの日記」(`/feed`)→「フォロー」(`/connections`)→「新しい反応」(`/reactions`)の順に3つだけ(US1-1、US1-2、FR-001、FR-002)
  - `navigation` 「メイン」に、この3つのリンクがない(US1-7、FR-003)
  - ツールバーの各リンクに、`aria-hidden="true"`・`focusable="false"` の `svg` と、ラベルの文字がある。`svg` に `style` 属性がない(CSP。FR-016)
  - `/feed` を開くと「みんなの日記」のリンクに `aria-current="page"` があり、他の2つにない(US1-4、FR-013)
  - DOM の順で、ツールバーが `main` の後ろにある(Tab の順。research.md §9)
  - `appRoutes` を `/login`・`/signup`・`/recovery`・`/privacy` で描くと `navigation` 「ツールバー」がない(US1-8)
- [ ] T005 [P] [US1] `e2e/toolbar.spec.ts` を新規作成し、US1 の E2E を書く(失敗を確認してコミット):
  - A でログイン後、カレンダー・日記の編集・プロフィールの各画面で、ツールバーが画面の下端(ビューポートの下端との差が `env(safe-area-inset-bottom)` を除いて 0)に見え、3項目でそれぞれの画面の見出しが開く(US1-1、US1-2、SC-001)
  - 長いページ(本文を多く入れた日記の編集画面、日記の多いみんなの日記の一覧)を最後までスクロールすると、ツールバーは見えたまま、保存ボタン・「さらに読み込む」の矩形がツールバーの矩形と重ならず、クリックできる(US1-3、FR-005、SC-007)
  - キーボードだけで、Tab でツールバーの3項目に順に移り、フォーカスの outline が見え、Enter で移動できる(US1-5、FR-014)
  - 幅 360px とデスクトップの幅(1280px)で、ツールバーの3項目が1行(同じ `y`)に並び、`document.documentElement.scrollWidth <= clientWidth`。1280px では項目の中心がビューポートの中央に寄る(US1-6、FR-004、FR-015)
  - ルートの文字の大きさを 200% にしても、項目が重ならず横スクロールがない(FR-015)
  - タッチ端末の設定(`hasTouch`・`isMobile`)で日記の本文の入力欄にフォーカスするとツールバーが見えなくなり、フォーカスを外すと戻る。マウスの設定では隠れない(research.md §5)
  - 共有のダイアログを開いている間、ツールバーのリンクはクリックできない(背景が inert)(Edge Cases)
  - ログアウト後のログイン画面・新規登録・復旧・プライバシーの画面にツールバーがない(US1-8、Edge Cases)

### 実装

- [ ] T006 [US1] `apps/web/src/components/icons.tsx` を新規作成し、ツールバー用の `BookIcon`・`PeopleIcon`・`BellIcon` を書く(`viewBox="0 0 24 24"`、`fill="none"`、`stroke="currentColor"`、`strokeWidth={2}`、`aria-hidden="true"`、`focusable="false"`。このリポジトリで描く単純な線画。research.md §7)。`apps/web/src/components/Layout.tsx` で「みんなの日記」「フォロー」「新しい反応」をヘッダーから外し、`<main>` の後ろに `<nav aria-label="ツールバー" className="toolbar">` を置く(contracts/ui.md)。「新しい反応」の印は、この時点では既存の `UnreadMark` をラベルの後ろに置いたままにする。T004 を通す
- [ ] T007 [US1] `apps/web/src/styles.css` と `apps/web/index.html` でツールバーの配置と見た目を整える: `.app` を `min-height: 100dvh` の縦の flex、`.app-main` を `flex: 1`、`.toolbar` を `position: sticky; bottom: 0; z-index: 1`、背景 `--paper`・上端の境界線、項目のリストを `max-width: 30rem` で中央寄せ・`flex: 1` で等間隔、各項目は高さ 56px 以上・幅 44px 以上、アイコン 24px・ラベル `0.75rem`・`overflow-wrap: anywhere`、`[aria-current='page']` は色 + 上端の 3px の線 + 太字、`html { scroll-padding-bottom: 5rem }`、`@media (pointer: coarse)` で `.app:has(:is(input, textarea, select, [contenteditable]):focus) .toolbar { display: none }`、viewport に `viewport-fit=cover` を加え、ツールバーの `padding-bottom: env(safe-area-inset-bottom)` とツールバー・ヘッダー・本文の左右の `max(1rem, env(safe-area-inset-left/right))`(research.md §5、§6)。見た目の調整のため TDD の対象外。T005 を通す

**Checkpoint**: US1 だけで、よく使う3画面に下端から移動でき、末尾の操作が隠れない(MVP)。

---

## Phase 4: User Story 2 - 「新しい反応」に未読の件数が表示され、見ると減る (Priority: P1)

**Goal**: ツールバーの「新しい反応」のベルの右上に未読の件数が出て、閲覧画面で見ると減り、0 で消える。失敗は「!」で示す。

**Independent Test**: B が日記1に「いいね」1件・コメント2件、日記2に「いいね」1件 → A の件数が 4 → 日記1を開いて移動すると 1 → 日記2を開くと消える。

**Depends on**: Phase 2(T003)、US1(T006)

### テスト

- [ ] T008 [P] [US2] `apps/web/tests/unread-badge.test.ts` を新規作成し、`unreadBadge(count)` の表示規則を書く(失敗を確認してコミット): 0 → `null`、1 → `{ visible: '1', spoken: '1件' }`、99 → `'99'`・`'99件'`、100 → `'99+'`・`'99件以上'`、12345 → `'99+'`・`'99件以上'`(FR-010、data-model.md §3)
- [ ] T009 [US2] `apps/web/src/features/reactions/unread.tsx` に純粋な関数 `unreadBadge` を実装して export する(既存の `UnreadMark` はまだ変えない)。T008 を通す
- [ ] T010 [US2] `apps/web/tests/app-shell.test.tsx` の「Layout menu: new reactions (011)」を件数の検査に書き換え(冒頭の記録のとおり)、`apps/web/tests/reactions-panel.test.tsx` の `UNREAD` を `/api/v1/me/reactions/unread-count` に変える(失敗を確認してコミット):
  - `{ count: 3 }` → ツールバーの「新しい反応」のリンクの名前が「新しい反応 3件」、見た目の数字 `3` は `aria-hidden="true"`(US2-1)
  - `{ count: 0 }` → 名前は「新しい反応」だけで、数字・`unread-badge` の要素がない(US2-2)
  - `{ count: 100 }` → 見た目 `99+`、名前「新しい反応 99件以上」(US2-6)
  - 500 → 見た目 `!`、名前「新しい反応 件数を確認できませんでした」。数字がない(US2-9、FR-011)
  - 初回の確認が終わるまでは数字も「!」も出ない(Edge Cases)
  - 成功(3)の後、画面の移動で失敗 → `3` が消えて `!` になる(前回の件数を出し続けない。FR-011)
  - 画面の移動ごと・`refresh()` で1回ずつ確認し直す(既存の検査を保つ。FR-010a)
  - 遅れて届いた古い要求の応答(先に出した要求の応答を後で解決する)で、新しい件数が上書きされない(research.md §3)
  - Web Storage に何も書かない(`localStorage`・`sessionStorage` の長さが 0 のまま。FR-012)
- [ ] T011 [P] [US2] `e2e/toolbar.spec.ts` に US2 の E2E を加え、`e2e/diary-reactions.spec.ts`・`e2e/list-likes.spec.ts`・`e2e/accessibility.spec.ts` の未読の印の検査を件数の検査に直す(失敗を確認してコミット。既存のテストの変更は冒頭の記録のとおり):
  - Independent Test の流れ: 4 → 日記1の閲覧画面 → 別の画面へ移動 → 1 → 日記2の閲覧画面 → 表示が消える(US2-1、US2-3、US2-4、SC-003、SC-004)
  - 新しい反応の一覧を開くだけでは件数が変わらない(US2-5)
  - 見る前に B が「いいね」を外す → A が移動すると減る(US2-7)
  - A の返信は件数に入らない(US2-8)
  - B のツールバーの件数に A の日記の分が入らない(US2-10)
  - `/api/v1/me/reactions/unread-count` を `page.route` で 500 にすると `!` が出る(US2-9)
  - 件数のバッジ・ツールバーのある画面で axe の違反が 0(SC-006)
- [ ] T012 [US2] `apps/web/src/features/reactions/unread.tsx` の `UnreadProvider` を `GET /me/reactions/unread-count` と `UnreadState`(data-model.md §2)に変え、要求の連番で古い応答を捨てる。`UnreadMark` を `UnreadBadge`(contracts/ui.md。見た目の数字は `aria-hidden`、読み上げは `visually-hidden` の「N件」など)に置き換え、`Layout.tsx` の「新しい反応」のラベルの後ろに置く。`styles.css` の `.unread-dot`・`.unread-failed` を `.unread-badge`(ベルの右上に `position: absolute`、`min-width` で「99+」まで収まる、背景 `--accent` と文字色のコントラスト 4.5:1 以上をライト・ダークで確認)に置き換える。T010・T011 を通す
- [ ] T013 [P] [US2] `apps/web/tests/privacy.test.tsx` に、プライバシー画面の「新しい反応」の説明が「画面下部のツールバー」「件数」「あなたにだけ表示」「保存しません」を含み、「メニューの印」を含まないことのテストを加える(失敗を確認してコミット。FR-017)
- [ ] T014 [US2] `apps/web/src/features/legal/PrivacyPage.tsx` の「新しい『いいね』やコメントがあることを、メニューの印と…」の段落を research.md §10・contracts/ui.md のとおりに書き換える(他の段落は変えない)。T013 を通す

**Checkpoint**: US1 + US2 で、要望の中心(ツールバーと件数)が揃う。

---

## Phase 5: User Story 3 - ヘッダーのリンクがアイコンで表示される (Priority: P2)

**Goal**: ヘッダーはロゴと4つのアイコン(書く・カレンダー・お気に入り・プロフィール)だけになり、ホバー・フォーカスで名前が出る。

**Independent Test**: ヘッダーに4つのアイコンとロゴだけが並び、各アイコンで正しい画面が開き、ホバー・キーボードで名前が出て、読み上げで名前が分かる。

**Depends on**: US1(T006。`Layout.tsx`・`icons.tsx` を同じく変更するため)

### テスト

- [ ] T015 [US3] `apps/web/tests/app-shell.test.tsx` に `describe('Layout header icons (014 US3)')` を追加する(失敗を確認してコミット。既存の「has the favorites link right after the calendar」は保つ):
  - ヘッダーにロゴ「絵日記」(`/`)と、`navigation` 「メイン」の中に「書く」(`/diaries/new`)→「カレンダー」(`/calendar`)→「お気に入り」(`/favorites`)→「プロフィール」(`/profile`)の4つだけ(US3-1、US3-2、FR-007)
  - 4つのリンクの名前は `icon-link__name` の文字から来る(`title`・`aria-label` を持たない)。各リンクに `aria-hidden="true"`・`focusable="false"` の `svg` がある(US3-4、FR-007a)
  - リンクにフォーカスして Esc を押すと `data-name-dismissed` が付き、`blur` で外れる。マウスを重ねて Esc → `mouseleave` で外れる(WCAG 1.4.13。research.md §8)
  - `/calendar` で「カレンダー」に `aria-current="page"`(US3-5、FR-013)
- [ ] T016 [P] [US3] `e2e/toolbar.spec.ts` に US3 の E2E を加える(失敗を確認してコミット):
  - 文字のラベルが見えない(`icon-link__name` の矩形が 1px 以下)状態で、ホバーすると名前が見える。Tab でフォーカスしても見える。Esc で見えなくなる(US3-1、US3-3)
  - 「プロフィール」の名前を表示しても横スクロールが出ない(FR-015)
  - 幅 360px で、ロゴと4つのアイコンが1行(同じ `y`)に並び、横スクロールがない(US3-6、SC-002)
  - 各アイコンの矩形が 44×44px 以上
  - カレンダーで、カレンダーのアイコンが `aria-current="page"` で、下線(`border-bottom` または疑似要素)が見える(US3-5)
  - axe の違反が 0。名前のないリンクがない(SC-006)

### 実装

- [ ] T017 [US3] `apps/web/src/components/icons.tsx` に `PenIcon`・`CalendarIcon`・`StarIcon`(010 の星と同じ五角の星)・`PersonIcon` を加え、`apps/web/src/components/Layout.tsx` のヘッダーの4つのリンクを、アイコン + `<span className="icon-link__name">` の形にする。ヘッダーに Esc の `onKeyDown` と、`mouseleave`・`blur` で `data-name-dismissed` を外す処理を加える(contracts/ui.md)。T015 を通す
- [ ] T018 [US3] `apps/web/src/styles.css` にヘッダーのアイコンの見た目を加える: ロゴの右に `margin-inline-start: auto` で寄せる、`.icon-link` は 44×44px・`position: relative`、`.icon-link__name` はふだん `visually-hidden` と同じ方法で隠し、`:hover`・`:focus-visible` で(`[data-name-dismissed]` でないとき)アイコンの下に `inset-inline-end: 0`・`white-space: nowrap` の吹き出しとして表示、`[aria-current='page']` は色 + 3px の下線。狭い幅では `flex-wrap` で折り返す(research.md §6、§8)。見た目の調整のため TDD の対象外。T016 を通す

**Checkpoint**: すべてのストーリーが独立して動く。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T019 quickstart.md の手動の確認(特に 10〜13: ページの末尾、iPhone の Safari・Android の Chrome の実機でのホームバーとソフトウェアキーボード、共有ダイアログ、200%)を行い、結果をこの tasks.md の末尾の「実装結果」に記録する。不具合があれば、再現するテストを先に追加するタスクをここに追記する(憲章 V)
- [ ] T020 `npm run verify`(型検査・lint・テスト・`npm audit`・secretlint)と `npm run test:e2e` がすべて通ることを確かめ、結果を「実装結果」に記録する

---

## 受け入れ条件とタスクの対応

| 受け入れ条件・要件 | タスク |
|--------------------|--------|
| US1-1、US1-2(3項目・アイコンとラベル・移動先) | T004、T005、T006 |
| US1-3(末尾が隠れない) | T005、T007 |
| US1-4(現在の画面) | T004、T005、T007 |
| US1-5(キーボード) | T005 |
| US1-6(360px・デスクトップ・中央寄せ) | T005、T007 |
| US1-7(ヘッダーにない) | T004、T006 |
| US1-8(ログイン前にない) | T004、T005 |
| US2-1〜US2-4(件数・減る・消える) | T002、T003、T010、T011、T012 |
| US2-5(一覧を開くだけでは減らない) | T002、T011 |
| US2-6(99+) | T008、T009、T010 |
| US2-7(外した「いいね」) | T002、T011 |
| US2-8(本人の返信) | T002、T011 |
| US2-9(失敗の印) | T002(500)、T010、T011、T012 |
| US2-10(本人だけ) | T002、T011 |
| US3-1〜US3-6(アイコン・名前・読み上げ・現在の画面・360px) | T015、T016、T017、T018 |
| Edge Cases: 99+ のはみ出し | T008、T012(`min-width`)、T019 |
| Edge Cases: 確認中 | T010 |
| Edge Cases: 非公開・フォロー終了・ブロック・削除・退会 | T002(削除・ブロック)。非公開・フォロー終了は未読の印を変えない 011 の動作のままで、件数はその結果を数えるだけ |
| Edge Cases: 文字拡大 200% | T005、T016、T019 |
| Edge Cases: ソフトウェアキーボード | T005、T007、T019 |
| Edge Cases: ダイアログ | T005、T019 |
| Edge Cases: ログアウト | T005 |
| FR-001〜FR-006 | T004〜T007 |
| FR-007、FR-007a | T015〜T018 |
| FR-008〜FR-012 | T001〜T003、T008〜T012 |
| FR-013〜FR-015 | T004、T005、T007、T015、T016、T018 |
| FR-016 | T004、T006、T017(インライン SVG・`style` 属性なし)、T019 |
| FR-017 | T013、T014 |
| SC-001〜SC-007 | T005、T011、T016、T002(SC-005)、T019 |

## Dependencies & Execution Order

- Phase 2(T001〜T003)と US1(T004〜T007)は独立しており、並行して進められる
- US2 は Phase 2 と US1 の T006 の後(ツールバーの「新しい反応」に件数を置くため)。T008・T009 は US1 と並行できる
- US3 は US1 の T006 の後(`Layout.tsx`・`icons.tsx` を変更するため)。US2 と並行できるが、同じ `Layout.tsx` を触るため、T012 と T017 は順に進める
- Polish は全ストーリーの後

### Parallel Opportunities

- T001〜T003(サーバー)と T004〜T007(画面)は別のファイルで並行できる
- T005(E2E)は T004(単体テスト)と並行できる
- T008(`unread-badge.test.ts`)・T011(E2E)・T013(プライバシーのテスト)は互いに別のファイルで並行できる
- T016(E2E)は T015 と並行できる

## Implementation Strategy

### MVP First

1. Phase 2 と US1 を完了する → ツールバーで3画面に移動でき、末尾が隠れない(件数は従来の印のまま)
2. US2 で件数を加える → 要望の中心が揃う
3. US3 でヘッダーをアイコンにする

### Incremental Delivery

各ストーリーの Checkpoint ごとに `npm run verify` を通してから push する(憲章の品質ゲート)。

## 実装結果

(T019・T020 で記録する)
