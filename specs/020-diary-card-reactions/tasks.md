---

description: "日記カードの「いいね」とコメントへの導線の表示変更の実装タスク"
---

# Tasks: 日記カードの「いいね」とコメントへの導線の表示変更

**Input**: Design documents from `/specs/020-diary-card-reactions/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。見た目だけの調整(CSS)と文書は TDD の対象外。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各実装のコミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。push はすべての品質ゲート(`npm run verify`)が通る状態でだけ行う。

**計画で済んでいること**: 依存関係の追加なし。保存形式・DDL の変更なし(マイグレーションなし)。ADR-0019 は計画の段階で作成済み(T001)。

## 既存のテストの変更(憲章 V の記録)

本仕様は 012 の「一覧に件数を表示しない」「この日記を開く」と、011 の閲覧画面の「いいね」ボタンの見える文字を置き換える(spec「既存仕様の変更」、FR-001・FR-005・FR-016)。そのため次の既存のテストの期待値を変える。どれも、期待値を緩めず、新しい規則を厳密に確かめるように置き換える。理由は各タスクのコミットメッセージにも書く。

| ファイル | 変更 | 理由 | タスク |
|----------|------|------|--------|
| `apps/server/tests/integration/list-likes.test.ts`・`feed-date.test.ts` の `DIARY_KEYS` | `likeCount`・`commentCount` を加える(厳密な比較は保つ) | FR-003・FR-007 で一覧の項目に件数が加わる | T004 |
| `apps/server/tests/integration/favorite-visibility.test.ts`「returns only the contracted keys: no counts, totals or aggregates (T4)」 | 一覧の項目のキーに `likeCount`・`commentCount` を加える。お気に入りの件数・集計がないことの検査は保つ。テスト名を「no favorite counts, totals or aggregates」に改める | 010 T4 の対象はお気に入りの集計で、反応の件数は本仕様で加わる | T004 |
| `apps/server/tests/integration/likes.test.ts` の `PUT …/like` の応答の `toEqual({ liked })` | `{ liked, likeCount }` に変える | research.md §4(FR-009) | T006 |
| `apps/web/tests/like-button.test.tsx` の名前 `'いいね'`・`label` の検査 | 名前を `いいね <n>件`・`いいね <n>件(<target>)` に、`label` を `target` に変える。見える文字に「いいね」がないことを加える | FR-001・FR-014・FR-016 | T008 |
| `apps/web/tests/reactions-panel.test.tsx` の `getByRole('button', { name: 'いいね' })` | 名前を `いいね <n>件` に変える(見出し「いいね」の検査は変えない) | FR-016 | T008 |
| `apps/web/tests/social.test.tsx` の `likeName`・「この日記を開く」の検査 | `likeName` を `いいね <n>件(…)` に、リンクを「コメントを見る」の名前・見える文字に変える | FR-001・FR-005・FR-006・FR-014 | T008・T012 |
| `apps/web/tests/favorites-page.test.tsx`・`new-reactions-page.test.tsx`・`diary-view.test.tsx` の「この日記を開く」の検査 | 「コメントを見る」のリンク(名前は `コメントを見る <n>件(<ニックネーム>さんの<日付>の日記)`)に変える。一覧のモックの項目に `likeCount`・`commentCount` を加える | FR-005・FR-006・FR-014。どの日記かの説明を全一覧でそろえる(research.md §7) | T012 |
| 一覧の応答をモックしている web のテスト(`social.test.tsx`・`favorites-page.test.tsx`・`new-reactions-page.test.tsx`・`diary-view.test.tsx`・`app-shell.test.tsx`) | モックの項目に `likeCount`・`commentCount` を加える | 契約(contracts/api.md)で必須のキーになる | T008・T012(使う箇所で) |
| `e2e/list-likes.spec.ts` | 「この日記を開く」→「コメントを見る」、閲覧画面のボタン `name: 'いいね', exact: true` → `いいね <n>件` | FR-005・FR-016 | T010・T014 |
| `apps/server/tests/integration/log-safety.test.ts` の日記の日付 | `2026-12-XX` を過去の固定値 `2020-12-XX` に変える(検査する文字列と件数は同じ) | ログの `time` は実行した時刻のため、実行日(UTC)が検査対象の日付と同じだと、漏えいがなくても失敗する。`main` でも同じ。この PR で直すことは人間が決定した(PALH-15) | T032 |
| `e2e/list-likes.spec.ts`「a list like marks new reactions for the owner…」 | 閲覧画面を離れる前に、既読化の応答(204)を待って確かめる(期待値は変えない) | 一覧の表示直後の `goto` は送信中の既読化を中断することがあり、CI の WebKit で未読の印が残った | T033 |
| `e2e/diary-reactions.spec.ts` | 閲覧画面のボタンの名前、新しい反応の一覧の「この日記を開く」→「コメントを見る」 | FR-005・FR-016 | T014・T020 |
| `e2e/calendar-friends.spec.ts`・`e2e/diary-favorites.spec.ts`・`e2e/toolbar.spec.ts` | 「この日記を開く」→「コメントを見る」 | FR-005・FR-008 | T014 |
| `apps/web/tests/reactions-panel.test.tsx`・`like-button.test.tsx`、`e2e/diary-reactions.spec.ts` の「ボタンがないこと」の検査(`name: 'いいね'` の完全一致。監査 M1 (a)) | 正規表現 `/^いいね \d+件/` に変え、名前にかかわらず「いいね」ボタンが1つもないことを確かめる。`like-button.test.tsx` の `target` ありの検査は、`target` のない名前 `/^いいね \d+件$/` のボタンがないことを確かめる | FR-001・FR-016 でボタンの名前に件数が入り、完全一致のままではボタンがあっても通り、何も確かめない検査になる(憲章 V) | T008・T020 |
| `apps/web/tests/social.test.tsx`「shows no counts, writers, comments or read calls on the list」(監査 M1 (b)) | 「件数を出さない」の部分だけを「件数は『いいね』ボタンと『コメントを見る』リンクに数字だけで出し、ほかの場所に件数・人数を出さない」に置き換え、テスト名を改める。書き手・コメントの内容を出さないことと、既読化の API を呼ばないことの検査は残す | 012 FR-004 の「件数を出さない」を FR-001〜FR-007 で置き換える | T012 |
| `e2e/list-likes.spec.ts`・`calendar-friends.spec.ts` の一覧の「いいね」ボタンの名前 `^いいね\(`(監査 M1 (c)。calendar-friends は実装の時に追記)、`apps/web/tests/diary-view.test.tsx` の `/^いいね\(きゃろるさんの/`(同) | 名前を `^いいね \d+件\(…さんの` に変える | FR-014 で一覧のボタンの名前に件数が入る | T008・T010・T014 |
| `apps/web/tests/new-reactions-page.test.tsx` の「件数は表示しない」の検査(`\d+\s*件` がない。実装の時に追記) | 項目ごとの件数が押せない「いいね」の表示と「コメントを見る」リンクにだけ出ることの厳密な検査に置き換える。「いいね」ボタンがないことの検査は残す | FR-004a・FR-006 で新しい反応の一覧にも件数を出す | T012・T015 |
| `apps/web/tests/reactions-panel.test.tsx`「never shows a handle, an email address or a count (US5-4)」(実装の時に追記) | テスト名から「or a count」を外す。検査(ID・メールアドレスを出さない)は変えない | FR-016 で閲覧画面の「いいね」ボタンに件数を出す | T018 |

ここにない既存のテストを変える必要が出た場合は、この表に行を追記してから変える。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US4)

---

## Phase 1: Setup

依存関係・設定の追加はないため、タスクなし。

---

## Phase 2: Foundational(すべてのストーリーの前提)

**Purpose**: 「閲覧者に見える反応」の判定を1箇所にまとめ、4つの一覧の応答に件数を加える。US1〜US3 の画面はこの件数を表示する。

- [x] T001 `docs/adr/0019-reaction-counts-on-diary-cards.md` を作成し、`docs/adr/0013-diary-likes-comments.md`・`docs/adr/0015-unread-reaction-count.md` の Status に「ADR-0019 で一部置き換え」の注記を足す(本文は書き換えない。憲章「ADR」)。Solution Architect が計画の段階で作成済み。文書だけで動作を変えないため TDD の対象外。注: 0018 は未マージの 019 が使用済みのため 0019 とした
- [x] T002 `apps/server/tests/integration/reaction-counts.test.ts` を新規作成し、`countVisibleReactions(deps, diaries, viewerId, db)` のテストを書く(失敗を確認してコミット。research.md §2、data-model.md):
  - (a) 反応のない日記も結果に含まれ、`{ likeCount: 0, commentCount: 0 }`
  - (b) 他の利用者の「いいね」・コメントと、日記の本人のコメント(返信)を数える。未読・既読のどちらも数える
  - (c) 閲覧者が本人でないとき、閲覧者がブロックした利用者・閲覧者をブロックした利用者の反応を除く(両方の向き。脅威 T2)
  - (d) 閲覧者が日記の本人のとき、ブロックの関係にあるフォロワーどうしの反応も含めて総数を数える
  - (e) 書き手の利用者の行が存在しない反応は数えない(テストで `users` の行だけを直接削除して作る)
  - (f) 行の `author_tag` を書き換える・`content_enc` を差し替えると失敗する(`invalidStored`。脅威 T4)
  - (g) 数えた後も、すべての反応の未読の印が変わらない(`readLike`・`readComment` で確かめる。FR-013、脅威 T7)
  - (h) 同じ状態で、閲覧者の `GET …/likes` の `items.length` と、`GET …/comments` を `nextCursor` がなくなるまで読んだ項目の数が、それぞれの件数と一致する(ブロックの関係があるケースを含む。SC-003、脅威 T3)
- [x] T003 `apps/server/src/reactions/visibility.ts` を新規作成し、T002 を通す: `apps/server/src/reactions/routes.ts` の `hiddenWriters` をここへ移し(`hiddenWriters(db, viewerId, ownerId)`)、「見える書き手か」の述語と `countVisibleReactions` を実装する(「いいね」とコメントをそれぞれ `diary_id IN (…)` の1回の問い合わせで読み、`readLike`/`readComment` で復号、`blockedUserIds` と `usersByIds` で除外)。`routes.ts` の `GET …/likes`・`GET …/comments`・アバターは同じ述語を使うように置き換える(動作は変えない。既存の `likes`・`comments`・`reactions-blocks` のテストがそのまま通ること)
- [x] T004 `apps/server/tests/integration/reaction-counts.test.ts` に一覧の応答のテストを追加し、既存のキーの検査を変える(失敗を確認してコミット。contracts/api.md):
  - `GET /api/v1/feed`・`GET /api/v1/feed?date=…`・`GET /api/v1/users/alice/diaries`(B から)の各項目のキーの集合が `Diary` のキー + `liked`・`canLike`・`likeCount`・`commentCount` と厳密に一致する
  - `GET /api/v1/me/favorites`・`GET /api/v1/me/reactions/unread` の各項目のキーの集合が `Diary` のキー + `likeCount`・`commentCount` と厳密に一致する(`liked`・`canLike` を含まない)
  - 値: F の「いいね」1件・F と A のコメント各1件の日記で、B の一覧に `likeCount: 1`・`commentCount: 2`。B と F の間のブロック(両方の向き)で F の分が除かれる。A の自分のユーザーページ・お気に入り・新しい反応の一覧では総数
  - 続きのページ(`cursor`)の項目にも正しい件数がある
  - 非公開・未承認・フォロー解除・ブロックの相手の日記は項目に現れない(件数も出ない。FR-010、脅威 T1)
  - 一覧の日記の反応の行を改ざんすると、一覧が 500 で、件数を省いた応答にならない(脅威 T4・T5)
  - A が `GET /me/reactions/unread` と `GET /users/alice/diaries` を読んだ後も、`GET /me/reactions/unread-count` が変わらない(FR-013)
  - 既存のテストの変更: `list-likes.test.ts`・`feed-date.test.ts` の `DIARY_KEYS` と `favorite-visibility.test.ts` の項目のキーに `likeCount`・`commentCount` を加える(上の表のとおり)
- [x] T005 件数を一覧の応答に加え、T004 を通す:
  - `packages/shared/src/api.ts` に `ReactionCounts`・`CountedDiary`・`CountedDiaryPage` を追加し、`ListedDiary` を `CountedDiary & { liked; canLike }` にする(data-model.md の型と JSDoc のとおり)
  - `apps/server/src/social/feed.ts` の `page` で、既存のトランザクションの中で `likedDiaryIds` と同じ位置で `countVisibleReactions` を呼び、各項目に `likeCount`・`commentCount` を加える
  - `apps/server/src/diaries/own-list.ts` の `pageOwnDiaries` を、走査・`pick`・件数の読み込みを1つの読み取り専用トランザクション(`repeatable read`)で行うようにし、本人を閲覧者として件数を加えた `CountedDiaryPage` を返す(`pick` に実行者を渡す。`favorites.ts`・`reactions/routes.ts` の呼び出しを追従させる)

**Checkpoint**: 4つの一覧が、閲覧画面と一致する件数を返す。画面は変わっていない(余分なキーは無視される)。

---

## Phase 3: User Story 1 - 日記カードで「いいね」の件数を見て付け外しする (Priority: P1) 🎯 MVP

**Goal**: 日記カードの「いいね」ボタンが ♡ / ♥ と件数だけを表示し、操作の成功の応答の件数で表示が変わる。

**Independent Test**: F が A の日記に「いいね」した状態で、B の一覧のボタンが `♡ 1`、押すと `♥ 2`、もう一度で `♡ 1`(spec US1)。

### サーバー(テスト → 実装)

- [x] T006 [US1] `apps/server/tests/integration/reaction-counts.test.ts` に `PUT …/like` の `likeCount` のテストを追加し、`likes.test.ts` の応答の期待値を変える(失敗を確認してコミット): 付けると `{ liked: true, likeCount: 2 }`(F の分を含む)、外すと `{ liked: false, likeCount: 1 }`、同じ状態への操作でも現在の件数、B がブロックした F の「いいね」は `likeCount` に含まれない、拒否(404・409・422・429)の本文・ヘッダーは変わらず件数を含まない(脅威 T11)
- [x] T007 [US1] `packages/shared/src/api.ts` の `LikeState` を `{ liked: boolean; likeCount: number }` にし、`apps/server/src/reactions/routes.ts` の `PUT …/like` で、書き込みの後に `countVisibleReactions` で数えた値を `likeCount` として返す。T006 を通す

### 画面(テスト → 実装)

- [x] T008 [P] [US1] `apps/web/tests/like-button.test.tsx` と `apps/web/tests/social.test.tsx` にテストを追加・変更する(失敗を確認してコミット。contracts/ui.md「LikeButton」):
  - `LikeButton`: 見える文字が記号と件数だけで「いいね」を含まない(`♡ 0` の 0 を含む)。名前は `target` ありで `いいね 3件(<target>)`、なしで `いいね 3件`。成功の応答 `{ liked: true, likeCount: 4 }` を受けてから `onChange` に同じ値が渡る。送信中・404・429・500・切断で記号・`aria-pressed`・件数が変わらずエラーが出る。`<script>` を含む `target` が属性に文字として入る
  - `DiaryList`(一覧): 項目の `likeCount` がボタンに表示され、押すと応答の `likeCount` と `liked` に置き換わる(他の項目・「もっと見る」で読んだ項目は変わらない)。応答の前は変わらない
  - 既存の名前の検査(`'いいね'`、`likeName`)と、`reactions-panel.test.tsx` のボタンの名前を上の表のとおりに変える。一覧のモックに件数を加える
- [x] T009 [US1] `apps/web/src/features/reactions/LikeButton.tsx` を contracts/ui.md のとおりに変える(`count`・`target`・`onChange(state: LikeState)`、見える文字は記号と件数だけ)。呼び出し側を追従させる: `apps/web/src/features/social/DiaryList.tsx` は `count={d.likeCount}`・`target` を渡し、`onChange` で `liked`・`likeCount` を置き換える。`apps/web/src/features/reactions/ReactionsPanel.tsx` は当面 `count={likes.items.length}` を渡し、`onChange` で `liked` を置き換えて既存の再読み込みを行う(応答の件数の反映は T019)。T008 を通す
- [x] T010 [US1] `e2e/diary-card-reactions.spec.ts` を新規作成し、US1 のシナリオを書く(失敗を確認してコミット): B の一覧で `♡ 1` → 押して `♥ 2` → `♡ 1`(US1-1〜3)、0件で `♡ 0`(US1-4)、B と F のブロックで F の分が除かれる(US1-5)、A が非公開にした後の操作でエラーが出て件数が変わらない(US1-6)、ユーザーページとカレンダーの「みんなの日記」で同じ(US1-7)、ボタンの名前に件数と書き手と日付が入り `aria-pressed` が変わる(US1-8)。`e2e/list-likes.spec.ts` の閲覧画面のボタンの名前を上の表のとおりに変える。T009 の後に通ることを確かめる

**Checkpoint**: 一覧の「いいね」ボタンがアイコンと件数だけになり、成功の応答で件数が変わる(MVP)。

---

## Phase 4: User Story 2 - 「コメントを見る」からコメントの件数を見て閲覧画面を開く (Priority: P1)

**Goal**: 「この日記を開く」を、吹き出し・「コメントを見る」・コメントの件数のリンクに置き換え、「いいね」ボタンの右に並べる。

**Independent Test**: F と A がコメントした A の日記で、B の一覧の「いいね」ボタンの右に「吹き出し・コメントを見る・2」のリンクがあり、選ぶと閲覧画面が開く(spec US2)。

- [x] T011 [P] [US2] `apps/web/tests/card-reactions.test.tsx` を新規作成する(失敗を確認してコミット。contracts/ui.md「CommentLink」「CardReactions」):
  - `CommentLink`: 子の順序が吹き出しの SVG(`aria-hidden="true"`、`focusable="false"`)→「コメントを見る」→ 件数。0 件で `0`。`href` が `/users/<handle>/diaries/<date>`。名前が `コメントを見る 2件(<ニックネーム>さんの<日付>の日記)`。`img`・外部の URL を含まない
  - `CardReactions`(`canLike: true` の項目): `.card-reactions` の子が「いいね」ボタン → 「コメントを見る」リンクの順(DOM の順序)で、Tab の順序も同じ
- [x] T012 [US2] `apps/web/tests/social.test.tsx`・`favorites-page.test.tsx`・`new-reactions-page.test.tsx`・`diary-view.test.tsx` の「この日記を開く」の検査を、上の表のとおりに「コメントを見る」の検査に変え、5つの画面(みんなの日記・ユーザーページ・カレンダーの「みんなの日記」・お気に入り・新しい反応)で「この日記を開く」が表示されないことを加える。一覧の読み込みが 500 のとき、日記カード・件数(「0」)が出ずにエラーが出ることを加える(FR-012、脅威 T5)。件数が数値でない項目(欠けている・文字列・`null`)を受け取った場合も、一覧の読み込みの失敗として `ErrorMessage` を出し、カードを出さないことを加える(監査 M2)。モックに件数を加える(失敗を確認してコミット)
- [x] T013 [US2] 実装して T011・T012 を通す: `apps/web/src/components/icons.tsx` に `CommentIcon` を追加(research.md §6)、`apps/web/src/features/reactions/CommentLink.tsx` と `apps/web/src/features/reactions/CardReactions.tsx`(`diaryTarget` を含む)を新規作成、`apps/web/src/features/social/DiaryList.tsx` は `CardReactions` を使い、012 の「いいね」ボタンと「この日記を開く」を削除し、`linkToView` を削除する。呼び出し側(`FeedPage.tsx`・`UserPage.tsx`・`FriendsDiaries.tsx`・`apps/web/src/features/favorites/FavoritesPage.tsx`・`apps/web/src/features/reactions/NewReactionsPage.tsx`)から `linkToView` を外す。`apps/web/src/styles.css` に `.card-reactions` を追加(contracts/ui.md「スタイル」)。本人の日記のカードの先頭は US3 まで空(T016 で `LikeCount` を入れる)
- [x] T014 [US2] E2E を書いて変える(失敗を確認してコミット → T013 の後に通ることを確かめる): `e2e/diary-card-reactions.spec.ts` に US2-1〜8(リンクが「いいね」ボタンと同じ行の右にある(要素の位置の `y` がそろい、`x` が後)、選ぶと閲覧画面、0件、ブロックの除外、「この日記を開く」がない、Tab の順序と Enter、名前、幅 320px で横スクロールなし(`document.documentElement.scrollWidth <= clientWidth`))と axe の検査を追加する。既存の `e2e/list-likes.spec.ts`・`diary-reactions.spec.ts`・`calendar-friends.spec.ts`・`diary-favorites.spec.ts`・`toolbar.spec.ts` の「この日記を開く」を、上の表のとおりに「コメントを見る」に変える

**Checkpoint**: すべての日記カードに「コメントを見る」が「いいね」ボタンの右に表示される。

---

## Phase 5: User Story 3 - 自分の日記のカード (Priority: P2)

**Goal**: 「いいね」ボタンのない自分の日記のカードに、押せない `♡ 件数` を「コメントを見る」の前に表示する。

**Independent Test**: B がコメントと「いいね」をした A の日記で、A のお気に入り・新しい反応の一覧・自分のユーザーページのカードに `♡ 1`(押せない)と `コメントを見る 1` が並ぶ(spec US3)。

- [x] T015 [P] [US3] `apps/web/tests/card-reactions.test.tsx` に追加する(失敗を確認してコミット): `LikeCount` が `button`・`a`・`tabindex`・`role` を持たず、読み上げのテキストが「いいね 3件」(♡ は `aria-hidden`)。`CardReactions` で `canLike: false` の項目と `liked`・`canLike` のない項目(お気に入り・新しい反応)は、先頭に `LikeCount`、後に「コメントを見る」で、「いいね」ボタンがない。新しい反応の一覧を表示しても既読化の API(`/me/diaries/…/reactions/read`)を呼ばない(FR-013)
- [x] T016 [US3] `apps/web/src/features/reactions/LikeCount.tsx` を新規作成し、`CardReactions.tsx` で本人の日記のときに使う。T015 を通す
- [x] T017 [US3] `e2e/diary-card-reactions.spec.ts` に US3-1〜5 を追加する(失敗を確認してコミット → T016 の後に通ることを確かめる): 3つの一覧で `♡ 1` と「コメントを見る 1」、「いいね」ボタンがない、`♡ 1` が Tab で止まらない、新しい反応の一覧を見るだけでは未読の印が消えない

**Checkpoint**: 自分の日記のカードも、同じ並びで件数を表示する。

---

## Phase 6: User Story 4 - 閲覧画面の「いいね」ボタン (Priority: P2)

**Goal**: 閲覧画面の「いいね」ボタンもアイコンと件数だけにし、成功の応答の件数で変える。

**Independent Test**: F が「いいね」した A の日記の閲覧画面で、B のボタンが `♡ 1`、押すと `♥ 2` になり「いいねした人」に B が出る(spec US4)。

- [x] T018 [P] [US4] `apps/web/tests/reactions-panel.test.tsx` にテストを追加する(失敗を確認してコミット): ボタンの見える文字が記号と `items.length` だけで、名前が `いいね 1件`(日記を含まない)。成功の応答 `{ liked: true, likeCount: 2 }` の直後に `♥ 2` になり、その後の再読み込みの `items.length` に合わせる。失敗では記号・件数が変わらない。本人の画面ではボタンも件数の表示も出ない。見出し「いいね」と「いいねした人」の一覧は変わらない
- [x] T019 [US4] `apps/web/src/features/reactions/ReactionsPanel.tsx` で、件数を `GET …/likes` の読み込みでは `items.length`、操作の成功では `state.likeCount` にする(contracts/ui.md「閲覧画面」)。T018 を通す
- [x] T020 [US4] `e2e/diary-card-reactions.spec.ts` に US4-1〜6 を追加し、`e2e/diary-reactions.spec.ts` の閲覧画面のボタンの名前(`name: 'いいね', exact: true`)を上の表のとおりに変える(失敗を確認してコミット → T019 の後に通ることを確かめる): ブロックの関係で件数と「いいねした人」の人数が一致する(US4-4)を含む

**Checkpoint**: すべてのストーリーが動く。

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T021 [P] `apps/web/tests/privacy.test.tsx` にテストを追加する(失敗を確認してコミット): プライバシーの説明に、一覧に件数を表示すること・閲覧画面で見られる分だけを数えること・ブロックの関係の分を数えないこと・「コメントを見る」から開くことが書かれ、「この日記を開く」と「他の人の『いいね』やコメントは表示されません」の記述がない(FR-015)
- [x] T022 `apps/web/src/features/legal/PrivacyPage.tsx` の段落を contracts/ui.md「プライバシーの説明」のとおりに置き換える。T021 を通す
- [x] T023 [P] `apps/server/tests/integration/log-safety.test.ts` に、4つの一覧の取得と `PUT …/like` で、ログに件数・ハンドル・日付が出ないことを加える(FR-011、脅威 T8)。既存の実装で通る見込みの回帰のテストとして置く。通らなかった場合は失敗を確かめてから直すタスクを追加する
- [x] T024 [P] `e2e/diary-card-reactions.spec.ts` に、一覧・閲覧画面の表示中にページが同じ配信元以外へ要求を出さないこと(`page.on('request')` で記録。脅威 T9)を加える。既存の実装で通る見込みの回帰のテスト
- [x] T025 スタイルの確認(見た目だけの調整で TDD の対象外): `mobile-360` と幅 320px で、3桁の件数でも「いいね」と「コメントを見る」が横に並び、横スクロールがないことを目視とスクリーンショットで確かめ、必要なら `apps/web/src/styles.css` の `.card-reactions` を調整する(FR-008b)
- [x] T026 `npm run verify:encryption` と `npm run verify` と `npm run test:e2e`(4 プロジェクト)を通す
- [x] T027 件数の計算の時間を計測する(ADR-0019「影響」、脅威 T12): 50件の日記に反応を合計 5,000 件(「いいね」とコメントを混ぜ、書き手 100 人、うち数人はブロックの関係)作り、`GET /api/v1/feed` を5回計測する(結合テストの中、ローカルの PostgreSQL)。各回の値と件数の合計が正しいことを、`docs/adr/0019-reaction-counts-on-diary-cards.md` の「実装結果」とこの tasks.md の「実装結果」に記録する。見積もりの 500 ms を大きく超える場合は、実装を進めず人間に相談する。計測用のコードは ADR-0015 と同じくコミットしない(手順を「実装結果」に書く)。記録の後に ADR-0019 の Status を「採択」にする
- [x] T028 quickstart.md の手動の確認シナリオを実施し、結果を「実装結果」に記録する(実機の目視は人間のレビューで行う)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Foundational (Phase 2)**: T002 → T003 → T004 → T005。すべてのストーリーの前提
- **US1 (Phase 3)**: T005 の後。T006 → T007(サーバー)と T008 → T009(画面)は並行できる。T010 は T009 の後に通る
- **US2 (Phase 4)**: T009 の後(`CardReactions` が新しい `LikeButton` を使うため)。T011・T012 → T013 → T014
- **US3 (Phase 5)**: T013 の後(`CardReactions` に足すため)
- **US4 (Phase 6)**: T007・T009 の後。US2・US3 とは独立に進められる
- **Polish (Phase 7)**: T021 → T022 はいつでも。T023 は T007 の後。T024・T025 は T013 の後。T026〜T028 はすべての後

### Parallel Opportunities

- T006(サーバー)と T008(画面のテスト)
- T011(新規のテストファイル)と T012(既存のテストの変更)
- US3(T015〜T017)と US4(T018〜T020)
- T021・T023 はほかのストーリーと並行できる

## Parallel Example: User Story 1

```bash
Task: "T006 PUT …/like の likeCount のテスト(apps/server/tests/integration/reaction-counts.test.ts、likes.test.ts)"
Task: "T008 LikeButton と一覧のボタンのテスト(apps/web/tests/like-button.test.tsx、social.test.tsx)"
```

## Implementation Strategy

1. Phase 2 で件数を返すサーバーを作る(画面はまだ変わらない)。
2. US1 で「いいね」ボタンをアイコンと件数にする → MVP として確認できる。
3. US2 で「コメントを見る」に置き換え、日記カードの1行を完成させる(要望の2つ目の柱)。
4. US3・US4 で自分の日記のカードと閲覧画面をそろえる。
5. Polish でプライバシーの説明・回帰のテスト・計測・品質ゲートを終える。

## 受け入れ条件との対応

| spec | タスク |
|------|--------|
| US1-1〜8、FR-001・FR-002・FR-003・FR-004・FR-009・FR-014 | T002〜T010 |
| US2-1〜8、FR-005〜FR-008b、FR-012 | T002〜T005、T011〜T014、T025 |
| US3-1〜5、FR-004a、FR-008a、FR-013 | T004・T005、T015〜T017 |
| US4-1〜6、FR-016 | T006・T007、T018〜T020 |
| FR-010(閲覧を許可された日記だけ) | T004、T006 |
| FR-011(共有・外部・ログに含めない) | T023、T024、既存の共有のテスト |
| FR-015(プライバシーの説明) | T021・T022 |
| SC-001・SC-002 | T010・T012・T014・T020 |
| SC-003 | T002(h)、T004、T020 |
| SC-004 | T004、T006 |
| SC-005 | T008・T018、T010・T020 |
| SC-006 | T014・T025 |
| Edge Cases(自動更新しない、成功時に応答の件数、3桁、非公開化後、退会・削除、共有) | T008・T009(自動更新しない・応答の件数)、T025(3桁)、T010(非公開化)、T002(e)(退会)、既存の共有のテスト |

## 実装結果

### T027 の基準(計測の前に決定。監査 L1、2026-12-09)

`GET /api/v1/feed` を5回計測し、**中央値が 500 ms を超えたら実装を止めて人間に相談する**。超えなければ ADR-0019 に結果を記録して採択する。

結果(2026-12-09): 107.7、94.7、92.7、97.7、101.0 ms、中央値 97.7 ms。基準以内。件数の合計は「いいね」2,485、コメント 2,375 で期待値と一致。手順は ADR-0019「実装結果」。

### T025・T026 品質ゲートと見た目(2026-12-09)

- `npm run verify`: 97 ファイル 1226 件成功、型検査・lint・`npm audit`(0 件)・secretlint に問題なし。`npm run verify:encryption`: 平文なし。
- E2E: Chromium 157 件成功、Firefox 141 件成功(16 件は既存の指定でスキップ)、WebKit 152 件成功(5 件は同)、mobile-360 157 件成功。
  プロジェクトごとに実行した。4173 を別の作業のプレビューが使っていたため、一時的な設定(コミットしない)で 4273 を使った。
  Firefox の最初の実行では、`toolbar.spec.ts` の1件が axe の検査中にページの異常終了で失敗し、変更せずに再実行して成功した。
- 320px の新しい E2E は、Firefox でロールの検査の後に axe を実行すると毎回ページが異常終了したため、axe を先に実行する順にした(検査の内容は同じ)。
- 320px・3桁の件数の画面を Chromium のスクリーンショットで確認し、1行に並び横スクロールがないため、CSS の追加の調整はしていない。

### T028 quickstart の確認シナリオ(2026-12-09)

人の手ではなく、自動テスト(ブラウザーの自動操作を含む)で確認した。

| シナリオ | 確認 |
|---|---|
| 1〜6、8 の並び順・キーボード・320px、9 | `e2e/diary-card-reactions.spec.ts`、既存の E2E |
| 7 | 操作の失敗は E2E。一覧の 500 でカードも「0」も出ないことは web の単体テスト |
| 10 | `apps/web/tests/privacy.test.tsx` |

**未実施**(人間のレビューで確認): スクリーンリーダーでの読み上げ(名前は自動テストで確認)、実機の目視。

### 監査 M2 の扱い

件数が数値でない(欠けている・文字列・`null`)項目を含む応答は、`DiaryList` で一覧の読み込みの失敗にした(「一覧を読み込めませんでした」)。
画面はほかの応答を実行時に検査していないが、件数だけは空欄が「件数がない」ように見えるため、この2項目に限って検査する(FR-012、憲章 VIII)。

## Phase 8: Convergence

- [x] T029 `apps/server/src/reactions/routes.ts` の `GET /me/reactions/unread` の説明の「件数を返さない」を、各項目に反応の件数を返す現在の動作に合わせる per FR-007 / contracts/api.md (partial)

## Phase 9: QA の差し戻し(続けて押したときの読み直し)

- [x] T030 閲覧画面で「いいね」を続けて押し、前の操作の後の `GET …/likes` が遅れて届く(または失敗する)場合の失敗するテストを、`apps/web/tests/reactions-panel.test.tsx` と `e2e/diary-card-reactions.spec.ts` に追加する per SC-005 / FR-009
- [x] T031 `apps/web/src/features/reactions/ReactionsPanel.tsx` で、追い越された読み直しの結果(失敗も)を反映しないようにする per SC-005 / FR-009

読み直しに通し番号を付け、最新の要求の結果だけを反映する(`unread.tsx` と同じ方法)。同じ再読み込みは `main` にもあり、♡/♥ と「いいねした人」の食い違いも同じ修正で直る。既存のテストは変えていない。
- [x] T032 `apps/server/tests/integration/log-safety.test.ts` の日付の検査が、実行日に左右されないようにする(憲章 V、上の表)
- [x] T033 `e2e/list-likes.spec.ts` が、既読化の完了を待ってから閲覧画面を離れるようにする(CI の失敗の修正、上の表)
