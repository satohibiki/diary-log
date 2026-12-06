---

description: "ヘッダーのアイコン化と、画面下部ツールバー(新しい反応の件数つき)の実装タスク"
---

# Tasks: ヘッダーのアイコン化と、画面下部ツールバー(新しい反応の件数つき)

**Input**: Design documents from `/specs/014-header-icon-toolbar/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。CSS だけの見た目の調整は TDD の対象外だが、重なり・横スクロール・表示/非表示は、先に書く E2E で確かめる。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: 依存関係の追加なし。保存形式・DDL の変更なし(マイグレーションなし)。ADR-0015(本人への未読の反応の件数の提供。ADR-0013 の「残るリスク」の一文を一部置き換え)は計画の段階で作成済み(T001。plan.md の Constitution Check、research.md §11)。

**既存のテストの変更(憲章 V の記録)**:
- `apps/web/tests/app-shell.test.tsx` の「Layout menu: new reactions (011)」(T005、T011): 本仕様で「新しい反応」がヘッダーからツールバーへ移り(FR-003)、未読の印(●・件数なし。011 FR-014a)が件数の表示に置き換わった(FR-008、spec で 011 FR-014a を置き換え)ため、(a)「お気に入りの直後にある」を「ツールバーの3番目にある」に、(b)「数字のない印」を「件数の数字と『N件』の読み上げ」に、(c) 確認の URL を `/me/reactions/unread-count` に変える。失敗時の「!」・画面の移動と `refresh()` での再確認の検査は保ち、期待値を緩めない。
- `apps/web/tests/reactions-panel.test.tsx` の `UNREAD` の URL(T011): 既読化の後に確認し直す先が `/me/reactions/unread-count` に変わるため。確認し直すこと自体の検査は保つ。
- `e2e/diary-reactions.spec.ts`・`e2e/list-likes.spec.ts`・`e2e/accessibility.spec.ts` の `/新しい反応\s*\(新しい反応があります\)/`(T012): 同じ理由で、リンクの名前を「新しい反応 N件」の形で確かめるように変える。件数は各テストのデータから決まる値を厳密に確かめる。
- 理由はそれぞれのコミットメッセージにも書く。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

---

## Phase 1: Setup

依存関係・設定の追加はない。

- [x] T001 `docs/adr/0015-unread-reaction-count.md` を作成し、`docs/adr/0013-diary-likes-comments.md` の Status に「一部を ADR-0015 で置き換え」の注記を足す(ADR-0013 の本文は書き換えない。憲章「ADR」)。Solution Architect が計画の段階で作成済み。文書だけで動作を変えないため TDD の対象外。注: ADR-0014 は 013(`0014-calendar-following-dates.md`)が使用済みのため 0015 とした

---

## Phase 2: Foundational(すべてのストーリーの前提)

**Purpose**: 件数を返すサーバーの API と、応答の型を用意する(US2 の前提。US1・US3 とは独立して進められる)。

- [x] T002 `packages/shared/src/api.ts` に `UnreadCount = { count: number }` を JSDoc(本人専用・0 以上の整数・上限で丸めない・保存しない)つきで追加する(contracts/api.md)。型の追加だけで動作を変えないため TDD の対象外(憲章 V)
- [x] T003 `apps/server/tests/integration/reactions-unread.test.ts` に `describe('GET /me/reactions/unread-count (014)')` を追加し、`apps/server/tests/integration/log-safety.test.ts` の未読のケースに新しいエンドポイントの呼び出しを加える(失敗を確認してコミット):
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
- [x] T004 `apps/server/src/reactions/repository.ts` に `countUnreadReactions(deps, ownerId)` を実装し(`diary_likes` / `diary_comments` を `diaries.user_id = ownerId` で結合、1つの読み取り専用 `repeatable read` トランザクションで読み、`readLike` / `readComment` の `unread` を数える。research.md §2)、`apps/server/src/reactions/routes.ts` に `GET /me/reactions/unread-count`(`requireAuth('full')`、`c.json({ count } satisfies UnreadCount)`)を追加する。011 の `GET /me/reactions/unread` の JSDoc の「共通メニューの印は limit=1 で呼ぶ」を「新しい反応の一覧の画面が使う」に直す。T003 を通す

**Checkpoint**: 本人の未読の件数を、保存せず、本人にだけ返せる。

---

## Phase 3: User Story 1 - 画面下部のツールバーから移動する (Priority: P1) 🎯 MVP

**Goal**: ログイン後のすべての画面の下端に「みんなの日記」「フォロー」「新しい反応」のツールバーがあり、ヘッダーからはこの3つがなくなる。ページの末尾がツールバーに隠れない。

**Independent Test**: A でログインし、カレンダー・日記の編集・プロフィールで、ツールバーの3項目から目的の画面へ移動できる。編集画面を最後までスクロールして保存ボタンが押せる。360px とデスクトップの幅で横スクロールがない。

### テスト

- [x] T005 [US1] `apps/web/tests/app-shell.test.tsx` に `describe('Layout toolbar (014 US1)')` を追加し、既存の「Layout menu: new reactions (011)」の位置の検査を直す(失敗を確認してコミット。既存のテストの変更は冒頭の記録のとおり):
  - `navigation` 「ツールバー」があり、リンクが「みんなの日記」(`/feed`)→「フォロー」(`/connections`)→「新しい反応」(`/reactions`)の順に3つだけ(US1-1、US1-2、FR-001、FR-002)
  - `navigation` 「メイン」に、この3つのリンクがない(US1-7、FR-003)
  - ツールバーの各リンクに、`aria-hidden="true"`・`focusable="false"` の `svg` と、ラベルの文字がある。`svg` に `style` 属性がない(CSP。FR-016)
  - `/feed` を開くと「みんなの日記」のリンクに `aria-current="page"` があり、他の2つにない(US1-4、FR-013)
  - DOM の順で、ツールバーが `main` の後ろにある(Tab の順。research.md §9)
  - `appRoutes` を `/login`・`/signup`・`/recovery`・`/privacy` で描くと `navigation` 「ツールバー」がない(US1-8)
- [x] T006 [P] [US1] `e2e/toolbar.spec.ts` を新規作成し、US1 の E2E を書く(失敗を確認してコミット):
  - A でログイン後、カレンダー・日記の編集・プロフィールの各画面で、ツールバーが画面の下端(ビューポートの下端との差が `env(safe-area-inset-bottom)` を除いて 0)に見え、3項目でそれぞれの画面の見出しが開く(US1-1、US1-2、SC-001)
  - 長いページ(本文を多く入れた日記の編集画面、日記の多いみんなの日記の一覧)を最後までスクロールすると、ツールバーは見えたまま、保存ボタン・「さらに読み込む」の矩形がツールバーの矩形と重ならず、クリックできる(US1-3、FR-005、SC-007)
  - キーボードだけで、Tab でツールバーの3項目に順に移り、フォーカスの outline が見え、Enter で移動できる(US1-5、FR-014)
  - 幅 360px とデスクトップの幅(1280px)で、ツールバーの3項目が1行(同じ `y`)に並び、`document.documentElement.scrollWidth <= clientWidth`。1280px では項目の中心がビューポートの中央に寄る(US1-6、FR-004、FR-015)
  - ルートの文字の大きさを 200% にしても、項目が重ならず横スクロールがない(FR-015)。このとき、ツールバーの上に隠れる位置の要素(日記の編集画面の中ほどのボタンなど)へ Tab で移動すると、その要素の矩形がツールバーの矩形と重ならない位置までスクロールされる(`scroll-padding-bottom` の固定値で足りるか。監査 L2。足りない場合は T008 で値を見直す)
  - カレンダー・日記の編集・プロフィール・お気に入り・新しい反応の各画面で、`main` の幅が `min(48rem, ビューポートの幅)` と一致する(1280px で 768px、360px で 360px)。縦の flex で中身の幅に縮まないこと(監査 M2)
  - タッチ端末の設定(`hasTouch`・`isMobile`)で日記の本文の入力欄にフォーカスするとツールバーが見えなくなり、フォーカスを外すと戻る。チェックボックス・ラジオボタンにフォーカスしても隠れない(監査 L1)。マウスの設定では隠れない(research.md §5)
  - 共有のダイアログを開いている間、ツールバーのリンクはクリックできない(背景が inert)(Edge Cases)
  - ログアウト後のログイン画面・新規登録・復旧・プライバシーの画面にツールバーがない(US1-8、Edge Cases)

### 実装

- [x] T007 [US1] `apps/web/src/components/icons.tsx` を新規作成し、ツールバー用の `BookIcon`・`PeopleIcon`・`BellIcon` を書く(`viewBox="0 0 24 24"`、`fill="none"`、`stroke="currentColor"`、`strokeWidth={2}`、`aria-hidden="true"`、`focusable="false"`。このリポジトリで描く単純な線画。research.md §7)。`apps/web/src/components/Layout.tsx` で「みんなの日記」「フォロー」「新しい反応」をヘッダーから外し、`<main>` の後ろに `<nav aria-label="ツールバー" className="toolbar">` を置く(contracts/ui.md)。「新しい反応」の印は、この時点では既存の `UnreadMark` をラベルの後ろに置いたままにする。T005 を通す
- [x] T008 [US1] `apps/web/src/styles.css` と `apps/web/index.html` でツールバーの配置と見た目を整える: `.app` を `min-height: 100dvh` の縦の flex、`.app-main` を `flex: 1; width: 100%`(既存の `max-width: 48rem; margin: 0 auto` と `box-sizing: border-box` のまま。縦の flex の子要素が中身の幅に縮むのを防ぐ。監査 M2)、`.toolbar` を `position: sticky; bottom: 0; z-index: 1`、背景 `--paper`・上端の境界線、項目のリストを `max-width: 30rem` で中央寄せ・`flex: 1` で等間隔、各項目は高さ 56px 以上・幅 44px 以上、アイコン 24px・ラベル `0.75rem`・`overflow-wrap: anywhere`、`[aria-current='page']` は色 + 上端の 3px の線 + 太字、`html { scroll-padding-bottom: 5rem }`、`@media (pointer: coarse)` で `.app:has(:is(input:not([type=checkbox], [type=radio], [type=file], [type=button], [type=submit], [type=reset], [type=range], [type=color]), textarea, [contenteditable]):focus) .toolbar { display: none }`(ソフトウェアキーボードが開く、文字を入力する欄だけに絞る。チェックボックスなどでツールバーが消えて本文が上下に動くのを避ける。監査 L1。`select` は端末の選択画面で開きキーボードを出さないため対象外)、viewport に `viewport-fit=cover` を加え、ツールバーの `padding-bottom: env(safe-area-inset-bottom)` とツールバー・ヘッダー・本文の左右の `max(1rem, env(safe-area-inset-left/right))`(research.md §5、§6)。見た目の調整のため TDD の対象外。T006 を通す

**Checkpoint**: US1 だけで、よく使う3画面に下端から移動でき、末尾の操作が隠れない(MVP)。

---

## Phase 4: User Story 2 - 「新しい反応」に未読の件数が表示され、見ると減る (Priority: P1)

**Goal**: ツールバーの「新しい反応」のベルの右上に未読の件数が出て、閲覧画面で見ると減り、0 で消える。失敗は「!」で示す。

**Independent Test**: B が日記1に「いいね」1件・コメント2件、日記2に「いいね」1件 → A の件数が 4 → 日記1を開いて移動すると 1 → 日記2を開くと消える。

**Depends on**: Phase 2(T004)、US1(T007)

### テスト

- [x] T009 [P] [US2] `apps/web/tests/unread-badge.test.ts` を新規作成し、`unreadBadge(count)` の表示規則を書く(失敗を確認してコミット): 0 → `null`、1 → `{ visible: '1', spoken: '1件' }`、99 → `'99'`・`'99件'`、100 → `'99+'`・`'99件以上'`、12345 → `'99+'`・`'99件以上'`(FR-010、data-model.md §3)
- [x] T010 [US2] `apps/web/src/features/reactions/unread.tsx` に純粋な関数 `unreadBadge` を実装して export する(既存の `UnreadMark` はまだ変えない)。T009 を通す
- [x] T011 [US2] `apps/web/tests/app-shell.test.tsx` の「Layout menu: new reactions (011)」を件数の検査に書き換え(冒頭の記録のとおり)、`apps/web/tests/reactions-panel.test.tsx` の `UNREAD` を `/api/v1/me/reactions/unread-count` に変える(失敗を確認してコミット):
  - `{ count: 3 }` → ツールバーの「新しい反応」のリンクの名前が「新しい反応 3件」、見た目の数字 `3` は `aria-hidden="true"`(US2-1)
  - `{ count: 0 }` → 名前は「新しい反応」だけで、数字・`unread-badge` の要素がない(US2-2)
  - `{ count: 100 }` → 見た目 `99+`、名前「新しい反応 99件以上」(US2-6)
  - 500 → 見た目 `!`、名前「新しい反応 件数を確認できませんでした」。数字がない(US2-9、FR-011)
  - 初回の確認が終わるまでは数字も「!」も出ない(Edge Cases)
  - 成功(3)の後、画面の移動で失敗 → `3` が消えて `!` になる(前回の件数を出し続けない。FR-011)
  - 画面の移動ごと・`refresh()` で1回ずつ確認し直す(既存の検査を保つ。FR-010a)
  - 遅れて届いた古い要求の応答(先に出した要求の応答を後で解決する)で、新しい件数が上書きされない(research.md §3)
  - Web Storage に何も書かない(`localStorage`・`sessionStorage` の長さが 0 のまま。FR-012)
- [x] T012 [P] [US2] `e2e/toolbar.spec.ts` に US2 の E2E を加え、`e2e/diary-reactions.spec.ts`・`e2e/list-likes.spec.ts`・`e2e/accessibility.spec.ts` の未読の印の検査を件数の検査に直す(失敗を確認してコミット。既存のテストの変更は冒頭の記録のとおり):
  - Independent Test の流れ: 4 → 日記1の閲覧画面 → 別の画面へ移動 → 1 → 日記2の閲覧画面 → 表示が消える(US2-1、US2-3、US2-4、SC-003、SC-004)
  - 新しい反応の一覧を開くだけでは件数が変わらない(US2-5)
  - 見る前に B が「いいね」を外す → A が移動すると減る(US2-7)
  - A の返信は件数に入らない(US2-8)
  - B のツールバーの件数に A の日記の分が入らない(US2-10)
  - `/api/v1/me/reactions/unread-count` を `page.route` で 500 にすると `!` が出る(US2-9)
  - 件数のバッジ・ツールバーのある画面で axe の違反が 0(SC-006)
- [x] T013 [US2] `apps/web/src/features/reactions/unread.tsx` の `UnreadProvider` を `GET /me/reactions/unread-count` と `UnreadState`(data-model.md §2)に変え、要求の連番で古い応答を捨てる。`UnreadMark` を `UnreadBadge`(contracts/ui.md。見た目の数字は `aria-hidden`、読み上げは `visually-hidden` の「N件」など)に置き換え、`Layout.tsx` の「新しい反応」のラベルの後ろに置く。`styles.css` の `.unread-dot`・`.unread-failed` を `.unread-badge`(ベルの右上に `position: absolute`、`min-width` で「99+」まで収まる、背景 `--accent` と文字色のコントラスト 4.5:1 以上をライト・ダークで確認)に置き換える。T011・T012 を通す
- [x] T014 [P] [US2] `apps/web/tests/privacy.test.tsx` に、プライバシー画面の「新しい反応」の説明が「画面下部のツールバー」「件数」「あなたにだけ表示」「保存しません」を含み、「メニューの印」を含まないことのテストを加える(失敗を確認してコミット。FR-017)
- [x] T015 [US2] `apps/web/src/features/legal/PrivacyPage.tsx` の「新しい『いいね』やコメントがあることを、メニューの印と…」の段落を research.md §10・contracts/ui.md のとおりに書き換える(他の段落は変えない)。T014 を通す

**Checkpoint**: US1 + US2 で、要望の中心(ツールバーと件数)が揃う。

---

## Phase 5: User Story 3 - ヘッダーのリンクがアイコンで表示される (Priority: P2)

**Goal**: ヘッダーはロゴと4つのアイコン(書く・カレンダー・お気に入り・プロフィール)だけになり、ホバー・フォーカスで名前が出る。

**Independent Test**: ヘッダーに4つのアイコンとロゴだけが並び、各アイコンで正しい画面が開き、ホバー・キーボードで名前が出て、読み上げで名前が分かる。

**Depends on**: US1(T007。`Layout.tsx`・`icons.tsx` を同じく変更するため)

### テスト

- [x] T016 [US3] `apps/web/tests/app-shell.test.tsx` に `describe('Layout header icons (014 US3)')` を追加する(失敗を確認してコミット。既存の「has the favorites link right after the calendar」は保つ):
  - ヘッダーにロゴ「絵日記」(`/`)と、`navigation` 「メイン」の中に「書く」(`/diaries/new`)→「カレンダー」(`/calendar`)→「お気に入り」(`/favorites`)→「プロフィール」(`/profile`)の4つだけ(US3-1、US3-2、FR-007)
  - 4つのリンクの名前は `icon-link__name` の文字から来る(`title`・`aria-label` を持たない)。各リンクに `aria-hidden="true"`・`focusable="false"` の `svg` がある(US3-4、FR-007a)
  - リンクにフォーカスして Esc を押すと `data-name-dismissed` が付き、`blur` で外れる。マウスを重ねて Esc → `mouseleave` で外れる(WCAG 1.4.13。research.md §8)
  - `/calendar` で「カレンダー」に `aria-current="page"`(US3-5、FR-013)
- [x] T017 [P] [US3] `e2e/toolbar.spec.ts` に US3 の E2E を加える(失敗を確認してコミット):
  - 文字のラベルが見えない(`icon-link__name` の矩形が 1px 以下)状態で、ホバーすると名前が見える。Tab でフォーカスしても見える。Esc で見えなくなる(US3-1、US3-3)
  - 「プロフィール」の名前を表示しても横スクロールが出ない(FR-015)
  - 幅 360px で、ロゴと4つのアイコンが1行(同じ `y`)に並び、横スクロールがない(US3-6、SC-002)
  - 各アイコンの矩形が 44×44px 以上
  - カレンダーで、カレンダーのアイコンが `aria-current="page"` で、下線(`border-bottom` または疑似要素)が見える(US3-5)
  - axe の違反が 0。名前のないリンクがない(SC-006)

### 実装

- [x] T018 [US3] `apps/web/src/components/icons.tsx` に `PenIcon`・`CalendarIcon`・`StarIcon`(010 の星と同じ五角の星)・`PersonIcon` を加え、`apps/web/src/components/Layout.tsx` のヘッダーの4つのリンクを、アイコン + `<span className="icon-link__name">` の形にする。ヘッダーに Esc の `onKeyDown` と、`mouseleave`・`blur` で `data-name-dismissed` を外す処理を加える(contracts/ui.md)。T016 を通す
- [x] T019 [US3] `apps/web/src/styles.css` にヘッダーのアイコンの見た目を加える: ロゴの右に `margin-inline-start: auto` で寄せる、`.icon-link` は 44×44px・`position: relative`、`.icon-link__name` はふだん `visually-hidden` と同じ方法で隠し、`:hover`・`:focus-visible` で(`[data-name-dismissed]` でないとき)アイコンの下に `inset-inline-end: 0`・`white-space: nowrap` の吹き出しとして表示、`[aria-current='page']` は色 + 3px の下線。狭い幅では `flex-wrap` で折り返す(research.md §6、§8)。見た目の調整のため TDD の対象外。T017 を通す

**Checkpoint**: すべてのストーリーが独立して動く。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T020 quickstart.md の手動の確認(特に 10〜13: ページの末尾、iPhone の Safari・Android の Chrome の実機でのホームバーとソフトウェアキーボード、共有ダイアログ、200%)を行い、結果をこの tasks.md の末尾の「実装結果」に記録する。エージェントが実機で確認できない項目は、Playwright のエミュレーションで代えたことと「実機は未実施(人間による確認が必要)」を項目ごとに明記し、省いたことを隠さない(監査 L3)。不具合があれば、再現するテストを先に追加するタスクをここに追記する(憲章 V)
- [x] T021 `npm run verify`(型検査・lint・テスト・`npm audit`・secretlint)と `npm run test:e2e` がすべて通ることを確かめ、結果を「実装結果」に記録する
- [x] T022 件数の確認の時間を計測する(監査 M1、ADR-0015「影響」): 011 の計測(ADR-0013「実装結果」)と同じ方法で、本人の日記に反応 10,000 件(「いいね」とコメントを混ぜ、すべて未読)を作り、`GET /api/v1/me/reactions/unread-count` を5回計測する(結合テストの中、ローカルの PostgreSQL)。各回の値と `count` が 10,000 であることを、`docs/adr/0015-unread-reaction-count.md` の「実装結果」とこの tasks.md の「実装結果」に記録する。見積もりの 500 ms を大きく超える場合は、実装を進めず人間に相談する(新しい ADR での見直しが必要なため)。011(T049)と同じく一時的な計測として行い、通常のテストの実行を遅くする計測用のコードはコミットしない(計測の手順は「実装結果」に書き、再現できるようにする)。Status を「採択」にするのは、計測の結果を記録した後

- [x] T023 (T021 で見つかった不具合)タッチ端末(`pointer: coarse`)で本文を入力した直後に「保存する」を押すと、フォーカスが移った瞬間にツールバーが戻ってタップを奪い、保存されない(mobile-360 の既存の E2E が失敗)。再現する E2E を `e2e/toolbar.spec.ts` に先に追加して失敗を確かめ、`apps/web/src/styles.css` を直す: `display: none` の代わりに `visibility: hidden`(場所を保つため本文が動かない)にし、表示に戻すのを 0.3 秒遅らせる(その間にタップが完了する)

---

## 受け入れ条件とタスクの対応

| 受け入れ条件・要件 | タスク |
|--------------------|--------|
| US1-1、US1-2(3項目・アイコンとラベル・移動先) | T005、T006、T007 |
| US1-3(末尾が隠れない) | T006、T008 |
| US1-4(現在の画面) | T005、T006、T008 |
| US1-5(キーボード) | T006 |
| US1-6(360px・デスクトップ・中央寄せ) | T006、T008 |
| US1-7(ヘッダーにない) | T005、T007 |
| US1-8(ログイン前にない) | T005、T006 |
| US2-1〜US2-4(件数・減る・消える) | T003、T004、T011、T012、T013 |
| US2-5(一覧を開くだけでは減らない) | T003、T012 |
| US2-6(99+) | T009、T010、T011 |
| US2-7(外した「いいね」) | T003、T012 |
| US2-8(本人の返信) | T003、T012 |
| US2-9(失敗の印) | T003(500)、T011、T012、T013 |
| US2-10(本人だけ) | T003、T012 |
| US3-1〜US3-6(アイコン・名前・読み上げ・現在の画面・360px) | T016、T017、T018、T019 |
| Edge Cases: 99+ のはみ出し | T009、T013(`min-width`)、T020 |
| Edge Cases: 確認中 | T011 |
| Edge Cases: 非公開・フォロー終了・ブロック・削除・退会 | T003(削除・ブロック)。非公開・フォロー終了は未読の印を変えない 011 の動作のままで、件数はその結果を数えるだけ |
| Edge Cases: 文字拡大 200% | T006、T017、T020 |
| Edge Cases: ソフトウェアキーボード | T006、T008、T020 |
| Edge Cases: ダイアログ | T006、T020 |
| Edge Cases: ログアウト | T006 |
| FR-001〜FR-006 | T005〜T008 |
| FR-007、FR-007a | T016〜T019 |
| FR-008〜FR-012 | T002〜T004、T009〜T013 |
| FR-013〜FR-015 | T005、T006、T008、T016、T017、T019 |
| FR-016 | T005、T007、T018(インライン SVG・`style` 属性なし)、T020 |
| FR-017 | T014、T015 |
| SC-001〜SC-007 | T006、T012、T017、T003(SC-005)、T020 |
| plan の Performance Goals(反応 10,000 件で 500 ms 以内) | T022 |
| `main` の幅が変わらない(監査 M2) | T006、T008 |

## Dependencies & Execution Order

- Phase 2(T002〜T004)と US1(T005〜T008)は独立しており、並行して進められる
- US2 は Phase 2 と US1 の T007 の後(ツールバーの「新しい反応」に件数を置くため)。T009・T010 は US1 と並行できる
- US3 は US1 の T007 の後(`Layout.tsx`・`icons.tsx` を変更するため)。US2 と並行できるが、同じ `Layout.tsx` を触るため、T013 と T018 は順に進める
- Polish は全ストーリーの後

### Parallel Opportunities

- T002〜T004(サーバー)と T005〜T008(画面)は別のファイルで並行できる
- T006(E2E)は T005(単体テスト)と並行できる
- T009(`unread-badge.test.ts`)・T012(E2E)・T014(プライバシーのテスト)は互いに別のファイルで並行できる
- T017(E2E)は T016 と並行できる

## Implementation Strategy

### MVP First

1. Phase 2 と US1 を完了する → ツールバーで3画面に移動でき、末尾が隠れない(件数は従来の印のまま)
2. US2 で件数を加える → 要望の中心が揃う
3. US3 でヘッダーをアイコンにする

### Incremental Delivery

各ストーリーの Checkpoint ごとに `npm run verify` を通してから push する(憲章の品質ゲート)。

## 実装結果

### T022: 件数の確認の時間(2026-12-07。監査 L6 に従い T004 の直後に計測)

- 反応 10,000 件(「いいね」5,000 件・コメント 5,000 件、日記 28 件、書き手 200 人、すべて未読)で `GET /api/v1/me/reactions/unread-count` を5回: 146, 113, 111, 108, 102 ms。どの回も `count` は 10,000
- 見積もりの 500 ms 以内。ADR-0015 の「実装結果」に記録し、Status を「採択」にした(監査 L5)
- 手順: 一時的な結合テストで `insertLike` / `insertComment` を1つのトランザクションで呼んでデータを作り、`performance.now()` で測る。テストはコミットしていない

### T020: quickstart.md の手動の確認(2026-12-07)

実機と人の目・耳による確認はしていない。Playwright(Chromium・Firefox・WebKit・360px)と、Chromium のスクリーンショット(360px のライト・ダーク、1280px、200%)で代えた。

| quickstart | 代わりに確かめたこと | 実機 |
|------------|----------------------|------|
| 1〜5・7(ツールバー・件数) | `e2e/toolbar.spec.ts`、`e2e/diary-reactions.spec.ts`、結合テスト(応答のキーは `count` だけ) | — |
| 6(確認の失敗) | `page.route` で 500 にして「!」を確認 | — |
| 8(ヘッダー・Esc・スクリーンリーダー) | ホバー・Tab・Esc は E2E。名前はアクセシビリティの名前と axe で確認 | スクリーンリーダーでの読み上げは**実機は未実施(人間による確認が必要)** |
| 9(現在の画面) | `aria-current`、上端の線・下線は E2E とスクリーンショット | 読み上げの「現在のページ」は**実機は未実施(人間による確認が必要)** |
| 10(ページの末尾) | 編集画面の保存ボタンと、一覧の「もっと見る」がツールバーと重ならないことを E2E で確認 | **実機は未実施(人間による確認が必要)** |
| 11(iPhone の Safari のホームバー) | `viewport-fit=cover` と `env(safe-area-inset-bottom)` を指定。エミュレーションでは余白が 0 のため、重ならないことは確認できていない | **実機は未実施(人間による確認が必要)** |
| 11(iPhone・Android のソフトウェアキーボード) | タッチ端末の設定で、入力中は隠れ、離れると戻ることと、入力直後に「保存する」を押せることを E2E で確認。キーボード自体は表示されない | **実機は未実施(人間による確認が必要)** |
| 12(共有ダイアログ) | 開いている間、ツールバーの位置を押してもリンクに届かないことを E2E で確認 | **実機は未実施(人間による確認が必要)** |
| 13(幅・文字拡大 200%) | 360px・1280px と、ルートの文字 200% を E2E で確認。ブラウザーの設定による文字拡大はしていない | **実機は未実施(人間による確認が必要)** |
| 14(ログイン前) | 単体テストと E2E | — |
| 15(外部への通信・CSP) | 本番用ビルドにサーバーと同じ CSP を付けて開き、外部への要求がないこと、アイコン 7 個が表示されることを確認 | — |
| 16(プライバシー画面) | 単体テスト | — |

確認で分かったこと:

- **直した不具合(T023)**: タッチ端末で入力直後に「保存する」を押すと、戻ってきたツールバーがタップを奪っていた
- **WebKit**: ツールバーの裏にあって画面内には入っている複数行の入力欄は、Tab で選んだだけではスクロールしない。入力を始めると入力位置がツールバーの上に出る
- **WebKit**: 読み込み後の文字拡大が `scroll-padding-bottom` の `rem` に反映されないため、値を 5rem から 8rem にした(監査 L2)
- **014 より前からある問題(この変更では直していない)**:
  - 文字 200%・360px で、日記の編集画面(天気の欄)、カレンダー(ボタンが 2px)、プロフィール(長いニックネーム)の本文が横にはみ出す。ヘッダーとツールバーははみ出さない
  - 本番用ビルドにサーバーの CSP を付けると、`font-src`(data: の書体)3件と `script-src`(eval)1件の違反が出る。main の画面コードでも同じ

### T021: 品質ゲート(2026-12-07)

- `npm run verify`: 成功(型検査・lint・テスト 1093 件・`npm audit` 脆弱性 0・secretlint)
- `npm run test:e2e`(4 プロジェクト、576 件): 551 件成功、21 件はスキップ、4 件失敗。失敗した 4 件は、単独の再実行ではすべて成功した
  - 「オフラインで『いいね』」(`diary-reactions.spec.ts`、chromium・mobile-360)の時間切れ: main の画面コードでも起きる(30 回中 6 回。このブランチは 30 回中 10 回)
  - 「お気に入りの往復」(`diary-favorites.spec.ts`、webkit): main の画面コードでも 10 回中 2 回起きる(このブランチも 10 回中 2 回)
  - 「現在の画面の下線と axe」(`toolbar.spec.ts`、firefox): axe の実行中に Firefox のページがクラッシュ(013 でも同じ画面で起きた)。10 回の繰り返しではすべて成功
- 実行の方法: 別の作業が 4173 番ポートを使っていたため、本番用ビルドの配信だけを 4174 番にした一時の設定で実行した(コミットしていない)。データベースは専用のものを使った

