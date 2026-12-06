---

description: "フォロー中メンバーの公開日記への「いいね」・コメントの実装タスク"
---

# Tasks: フォロー中メンバーの公開日記への「いいね」・コメント

**Input**: Design documents from `/specs/011-diary-likes-comments/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。

**計画で済んでいること**: ADR-0013(`docs/adr/0013-diary-likes-comments.md`)は計画の段階で作成済み。依存関係の追加はない。DDL を追加する(マイグレーション `0003`)。

**既存のテストの変更(憲章 V の記録)**: 次の既存テストの期待値を変える。期待値は緩めず、新しい規則を厳密に確かめる。理由はコミットメッセージにも書く。
- 要求のログの `path` を検査している既存テスト(あれば。`apps/server/tests/integration/log-safety.test.ts` など): ログの `path` が一致したルートのパターンになるため(T006。research.md §11)。`apps/server/tests/unit/logger.test.ts` はロガーの単体の動作(クエリ文字列の除去)を確かめるもので、変えない。
  - 実装時の確認(T007・T008): 既存のテストに `path` を検査するものはなかった。なお Hono では、ハンドラーの実行後(`next()` の後、`onError` の中)に `routePath(c)` を呼ぶと実際に処理したルートのパターンになる。具体的なルートに一致しない要求は `/api/v1/*`・`/*` などのワイルドカードのパターンになる(`unmatched` は取得に失敗した場合だけ)。
- `apps/server/tests/integration/verify-restore.test.ts`(T011): `verifyRestore` の結果に `likes`・`comments` の件数が加わるため、既存の期待値(`toEqual`)に `likes: 0, comments: 0` を加え、`formatResult` の期待値を新しい書式(`… 2 users, 4 likes, 5 comments, decrypted: all`)にした。復号できない件数(`failed`)の期待値は変えていない。`docs/operations/` の出力例も合わせた。
- `apps/web/tests/diary-view.test.tsx`・`apps/web/tests/diary-editor.test.tsx`(T024・T025): 画面を描画するルーターを `MemoryRouter` から `createMemoryRouter`(データルーター)に変えた(`apps/web/tests/helpers.ts` の `renderRoutes`)。入力中の移動の確認(監査 M2。`useBlocker`)がデータルーターでだけ働くため、アプリ本体(`apps/web/src/app.tsx`)を `BrowserRouter` から `createBrowserRouter` に変えたことに合わせた。期待値は変えていない。
- `apps/web/tests/reactions-panel.test.tsx`(T025): 反応の欄が「いいね」とコメントの両方を読み込むようになったため、コメントの一覧の応答を加え、通信の順序の期待値に `GET …/comments` を加えた(「いいね」の主題の期待値は変えていない)。

**設計の変更の記録(監査 M1、US6)**: 既読化は「その日記の未読をすべて既読にする」から「画面に表示した反応の ID だけを既読にする」に変えた(`POST …/reactions/read` の本文 `{ ids }`)。理由と検討した案は research.md §6、契約は contracts/api.md に記録した。T037・T039 のテストはこの契約で書いた。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US7)
- パスはリポジトリのルートからの相対パス(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)
- `apps/server/tests/integration/reactions-access.test.ts`、`e2e/diary-reactions.spec.ts` は複数のタスクで追記する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: なし。依存関係・設定の変更はない(plan.md の Technical Context)。ADR-0013 は作成済み。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのユーザーストーリーが使う、入力の規則・テーブル・保存形式・閲覧判定・ログ

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない

- [x] T001 [P] 入力の規則のテストを `packages/shared/tests/schemas.test.ts` に追加し、失敗を確かめる(data-model.md §4、research.md §13)。
  - `commentBodySchema`: 1書記素、200書記素(絵文字・結合文字を含む)、改行を含む文字列は通る。空文字 → `empty`、空白・改行だけ → `empty`、201書記素 → `too_long`、`\u0000`・`\t`・`\u007F` を含む → `control_character`
  - `commentCreateSchema`: `{ body }` は通る。`{}`、`{ body: 1 }`、余分なキー → 失敗
  - `likeBodySchema`: `{ liked: true }`・`{ liked: false }` は通る。`{}`、`{ liked: 'true' }`、`{ liked: 1 }`、余分なキー → 失敗
- [x] T002 `packages/shared/src/schemas.ts` に `COMMENT_MAX`、`commentBodySchema`、`commentCreateSchema`、`likeBodySchema` を追加し、`packages/shared/src/api.ts` に `ReactionAuthor`、`Like`、`LikeList`、`LikeState`、`Comment`、`CommentPage` を追加して(data-model.md §4。`unread`・件数・日時・ハンドルを持たない)、`packages/shared/src/index.ts` から公開する。T001 を通す
- [x] T003 スキーマとマイグレーションのテストを `apps/server/tests/integration/schema.test.ts` に追加し、失敗を確かめる(data-model.md §1、plan.md T8)。
  - `diary_likes`・`diary_comments` の列が data-model.md のとおり(名前・型・NOT NULL)で、**日時型(`timestamp`・`date`)の列が1つもない**。利用者 ID の列がない
  - `diary_likes (diary_id, author_tag)` の一意制約。`diary_id` の外部キーが `ON DELETE CASCADE`
  - 既存のテーブルが変わっていない(既存の DB にマイグレーションを当てても既存の行が残る。`apps/server/tests/helpers/migrations.ts` の方式で、0002 までの DB に日記を入れてから 0003 を当てる)
- [x] T004 `apps/server/src/platform/db/schema.ts` に `diaryLikes`・`diaryComments` を追加し、`npm run db:generate -w @diary/server` で `apps/server/drizzle/0003_diary_reactions.sql` とスナップショットを生成する。生成された SQL を確かめ(既存のテーブルを変えていないこと)、T003 を通す
- [x] T005 [P] 閲覧判定の切り出しのテストを `apps/server/tests/integration/view-policy.test.ts` に追加し、失敗を確かめる(research.md §1)。`resolveViewableDiary(deps, viewerId, handle, date)` が、本人(公開・非公開)・承認済みフォロワーで `{ owner, row }` を返し、承認待ち・未フォロー・非公開・双方向のブロック・不正なハンドル/日付・存在しない利用者/日付で `notFound` を投げる。あわせて `blockedUserIds(db, viewerId)` が両方向のブロックの相手の ID を返す
- [x] T006 `apps/server/src/social/view-policy.ts` に `resolveViewableDiary` と `blockedUserIds` を追加し、`apps/server/src/diaries/routes.ts` の内部関数 `viewable` をこれに置き換える(既存の `GET /users/:handle/diaries/:date`・`…/image` の動作は変えない)。T005 と既存の `view-policy.test.ts`・`diary-image.test.ts` を通す
- [x] T007 [P] 要求のログのテストを `apps/server/tests/integration/log-safety.test.ts` に追加し、失敗を確かめる(research.md §11、plan.md T19)。`GET /api/v1/users/<handle>/diaries/<日付>` の要求のログの `path` が `/api/v1/users/:handle/diaries/:date` で、ログ全体にハンドルと日付の文字列が出ない。どのルートにも一致しない要求の `path` は `unmatched`。既存の `path` の期待値があればパターンに改める(冒頭の記録)
- [x] T008 `apps/server/src/app.ts` の要求のログを、一致したルートのパターンを出すように変える(Hono のバージョンで使える一致したルートの取得方法を確かめて使う)。T007 を通す
- [x] T009 保存形式の結合テストを新しいファイル `apps/server/tests/integration/reactions-storage.test.ts` に書き、失敗を確かめる(data-model.md §2、research.md §4〜§6、plan.md T9・T12・T13)。リポジトリの関数(`insertLike`・`insertComment`・`readLike`・`readComment`)を直接使う。
  - 復号した JSON がいいね `{ userId, unread }`、コメント `{ authorId, body, unread }` で、`unread` が `0` / `1`(数値)でキーが必ずある
  - 同じ内容で `unread` だけが違う2行の `content_enc` の長さが等しい
  - 行の平文の列に利用者 ID・本文の文字列が現れない。`author_tag` が `HMAC("reaction-author", "<日記ID>:<利用者ID>")` で、同じ利用者の別の日記への反応の `author_tag` が異なる
  - 暗号文を別の日記の行・別の反応の行に移すと復号に失敗する(AAD)
  - `unread` が `true`・`2`・欠落、`userId` が UUID でない、`body` が規則外、`author_tag` が復号した ID と合わない場合は、内容を含まない固定のメッセージの例外になる(憲章 VIII)
- [x] T010 新しいファイル `apps/server/src/reactions/repository.ts` に、封印・解釈(`unread` の真偽と `0`/`1` の変換はここだけ)、`authorTag(deps, diaryId, userId)`、挿入・読み込みの関数を実装し、`apps/server/src/platform/db/errors.ts` に `isForeignKeyViolation` を加える。T009 を通す
- [x] T011 [P] 復元の検証のテストを `apps/server/tests/integration/verify-restore.test.ts` に追加し、失敗を確かめる(plan.md T21)。反応のある DB で `verifyRestore` が反応の暗号文も確かめ、壊れた反応の暗号文を `failed` に数える
- [x] T012 `apps/server/src/platform/db/verify-restore.ts` に `diary_likes`・`diary_comments` の復号の確認を加え(件数を結果に含める)、`scripts/verify-encryption.ts` にコメント本文(8文字以上)を確認の対象として加える。T011 を通す

**Checkpoint**: テーブルがあり、反応を暗号化して保存・読み込みでき、閲覧判定が1つの関数にまとまり、ログに対象が出ない

---

## Phase 3: User Story 3 - 閲覧できない日記には操作できない (Priority: P1)

**Goal**: 反応のすべてのエンドポイントが、閲覧判定を最初に通り、拒否を存在しない日記と区別できない応答にする。US1・US2 の前提(spec の Why this priority)のため、エンドポイントの骨組みと権限の行列を先に作る

**Independent Test**: A・B・C・D(非公開)・E(ブロック)と未ログインで、全エンドポイントの拒否が存在しない日記と同じ応答になる(spec US3)

### Tests for User Story 3 ⚠️

- [x] T013 [US3] 権限の行列の結合テストを新しいファイル `apps/server/tests/integration/reactions-access.test.ts` に書き、失敗を確かめる(contracts/api.md の「共通の規則」、plan.md T1〜T3・T5・T7)。対象は `GET …/likes`、`PUT …/like`、`GET …/comments`、`POST …/comments`、`DELETE …/comments/:id`、`GET …/reactions/:id/avatar` のすべて。
  - 拒否される閲覧者: C(未フォロー)、C'(承認待ち)、D の承認済みフォロワー(D は非公開)、E(A が E をブロック)、E'(E' が A をブロック)、B(フォロー解除後)、B(フォロワーから削除された後)— それぞれ 404 で、応答の状態コード・本文・ヘッダー(`date` を除く)が、存在しない日付・存在しない利用者・不正なハンドル・不正な日付・削除済みの日記への応答と同一(US3-1〜3、US3-6、SC-004)
  - 未ログイン → 401 で、日記・反応の情報を含まない(US3-4)
  - 関係の変化の直後(待ちなし): A が非公開にする・B をフォロワーから削除する・B をブロックする、B がフォローを解除する、の直後の B の「いいね」・投稿・取得が 404(US3-5、FR-007、SC-005)
  - 判定の順序: 本文が不正な投稿は、閲覧できる日記でも閲覧できない日記でも同じ 422(存在に依存しない)。回数制限の上限を超えた利用者には、閲覧できない日記でも 429
  - Origin が違う書き込み → 403、許可されない Content-Type → 415(`apps/server/tests/integration/security-headers.test.ts` にも新しいエンドポイントを追加)
- [x] T014 [US3] 新しいファイル `apps/server/src/reactions/routes.ts` に `reactionRoutes` を作り、`apps/server/src/app.ts` に登録する。6つのエンドポイントすべてで `requireAuth('full')` → 回数制限 → 入力の検証 → `resolveViewableDiary` の順に判定し、外部キー違反を 404 に変換する。閲覧判定を通った後の処理は以降のストーリーで実装する(それまでは `errors` に追加しない一時的な 501 を返す。T013 は拒否の経路と判定の順序だけを確かめる)。回数制限は `like-toggle` 30/60秒、`comment-post` 10/60秒と `comment-post-daily` 100/86,400秒(research.md §10)。T013 を通す

**Checkpoint**: 閲覧できない日記には何もできず、何も分からない

---

## Phase 4: User Story 1 - フォロー中の相手の公開日記に「いいね」を付ける (Priority: P1) 🎯 MVP

**Goal**: 承認済みフォロワーが、閲覧画面で確認なしに「いいね」を付け外しでき、本人に見える

**Independent Test**: B が A の日記に「いいね」を付け、A の閲覧画面で B の「いいね」が確認でき、外すと消える(spec US1)

### Tests for User Story 1 ⚠️

- [x] T015 [US1] 「いいね」の結合テストを新しいファイル `apps/server/tests/integration/likes.test.ts` に書き、失敗を確かめる(contracts/api.md の `likes`・`like`、plan.md T6)。
  - B が `PUT …/like` `{ liked: true }` → 200 `{ liked: true }`。B の `GET …/likes` で `liked: true`、`canLike: true`、自分の項目が `isMe: true`(US1-1)。`{ liked: false }` → 消える(US1-2)
  - A の `GET …/likes` に B の項目があり、`author` が `{ nickname, avatarUrl, isMe: false }` だけで、B のハンドル・メールアドレスの文字列が応答にない(US1-3、FR-020、plan.md T15)
  - 別のセッション(別の端末)の B でも `liked: true`(US1-4)
  - 冪等: 付いているのに付ける・付いていないのに外す → 200 で結果の状態。行は1つのまま(FR-002)
  - 同時: 同じ B の `true` と `false` を `Promise.all` で 20 回 → どちらも 200、行は 0 か 1(Edge Cases)
  - 3スタイル(絵日記・テキスト日記・1行日記)の日記に付けられる(US1-7)
  - A(本人)が自分の日記に `PUT …/like` → 409 `cannot-like-own-diary`。A の `GET …/likes` は `canLike: false`(US2-10)
  - 日記の編集・スタイルの変更の後も「いいね」が残る(FR-009)
  - 回数制限: 31 回目の `PUT …/like` が 429(FR-018)。`apps/server/tests/integration/rate-limit.test.ts` にも追加
  - 本文の検証: `{}`、`{ liked: 'true' }` → 422 `liked` / `invalid`
- [x] T016 [US1] `apps/server/src/reactions/routes.ts` と `repository.ts` に `GET …/likes`・`PUT …/like` を実装する(`INSERT … ON CONFLICT DO NOTHING`、外すときは削除、`seq` の昇順、書き手の `ReactionAuthor` は `users` から作りハンドルを含めない、取得は1つのトランザクション)。T015 を通す
- [x] T017 [P] [US1] アバターの結合テストを `apps/server/tests/integration/likes.test.ts` に追加し、失敗を確かめる(contracts/api.md の `avatar`、research.md §9)。B にアバターがあるとき `avatarUrl` が `/api/v1/users/<A>/diaries/<日付>/reactions/<id>/avatar` で、F が取得すると B の画像(`image/webp`)。アバターがない B は `avatarUrl: null` で、URL は 404。他の日記の反応 ID・存在しない ID・UUID でない ID → 404
- [x] T018 [US1] `GET …/reactions/:reactionId/avatar` を実装する(`diary_likes`・`diary_comments` の両方から探す)。T017 を通す
- [x] T019 [P] [US1] 画面の単体テストを新しいファイル `apps/web/tests/like-button.test.tsx` と `apps/web/tests/reactions-panel.test.tsx` に書き、失敗を確かめる(contracts/ui.md の `LikeButton`、「いいね」の一覧)。
  - `canLike` のとき `aria-pressed` のボタン(名前「いいね」)。押すと `PUT …/like` に `{ liked: true }` を送り、送信中は無効、成功の後に `aria-pressed="true"` と一覧の読み込み直し(US1-1、US1-2)
  - 失敗(500、通信の切断、429)では表示が変わらずエラーが出る(US1-6、FR-022)
  - `canLike: false`(本人)ではボタンがない(US2-10)
  - 一覧にニックネームとアバターが出て、`isMe` に「(あなた)」。0件で「まだ「いいね」はありません」。読み込みの失敗で「まだ」と出さずエラー(US5-2、US5-3)
  - キーボード(Tab・Enter・Space)で切り替えられる(US1-5)
- [x] T020 [US1] 新しいファイル `apps/web/src/features/reactions/LikeButton.tsx`・`ReactionsPanel.tsx` を作り(この時点では「いいね」の部分だけ)、`apps/web/src/features/diary/DiaryView.tsx` に置き、`apps/web/src/styles.css` に見た目を加える。T019 を通す
- [x] T021 [US1] E2E を新しいファイル `e2e/diary-reactions.spec.ts` に書く: B が A の日記に「いいね」を付け外しし、A の画面で B のニックネームが見える。キーボードだけで操作できる(US1-1〜5)

**Checkpoint**: MVP。「いいね」を付け外しでき、本人と他のフォロワーに見える

---

## Phase 5: User Story 2 - フォロー中の相手の公開日記にコメントを書く (Priority: P1)

**Goal**: 承認済みフォロワーと本人が、閲覧画面で200文字以内のコメントを投稿でき、投稿順に見える

**Independent Test**: B が A の日記にコメントを投稿し、A の閲覧画面に B のニックネームとともに表示される(spec US2)

### Tests for User Story 2 ⚠️

- [x] T022 [US2] コメントの結合テストを新しいファイル `apps/server/tests/integration/comments.test.ts` に書き、失敗を確かめる(contracts/api.md の `comments`)。
  - B が `POST …/comments` `{ body }` → 201 `Comment`(`isMe: true`、`canDelete: true`)。A の `GET …/comments` に投稿順で出る(US2-1、US2-2)
  - 空・空白だけ → 422 `body` / `empty`、201書記素 → `too_long`、制御文字 → `control_character`(US2-3、US2-4)
  - `<script>alert(1)</script>` がそのまま文字列として保存・返却される(US2-5。表示側は T024)
  - 同じ本文を2回 → 2件(Edge Cases)
  - A(本人)の返信 → 201。B・F の `GET …/comments` に投稿順で出る。A が非公開の間も A は投稿・取得できる(US2-9、Edge Cases)
  - ページ分け: 25件で `limit=20` → 20件と `nextCursor`、続きで5件と `null`。カーソルが不正 → 422、他の日記のコメントの ID を指すカーソル → 422。応答に `seq`・日時がない(FR-017)
  - 回数制限: 11 回目の投稿が 429(1分)。日の上限 100 は時刻を進めて確かめる(FR-018)。`rate-limit.test.ts` にも追加
  - `log-safety.test.ts`: 投稿(成功・422・429)で、ログに本文・ハンドル・日付が出ない(FR-021)
- [x] T023 [US2] `GET …/comments`・`POST …/comments` を `apps/server/src/reactions/routes.ts` と `repository.ts` に実装する(他人は `unread: 1`、本人は `unread: 0`、カーソルはコメントの `id`、取得は1つのトランザクション)。T022 を通す
- [x] T024 [P] [US2] 画面の単体テストを新しいファイル `apps/web/tests/comment-section.test.tsx` に書き、失敗を確かめる(contracts/ui.md の `CommentSection`)。
  - 一覧が投稿順で、ニックネーム・アバター・本文。日時がない。`<script>` を含む本文が文字として表示され、`script` 要素ができない(US2-5)
  - 入力で「あと N 文字」(書記素)。201文字で投稿せず理由を示す。空・空白で「コメントを入力してください」(US2-3、US2-4)
  - 本人以外では注意書き(他のフォロワーにも見える、フォロー終了後は取り消し・削除できない)、本人では「あなたのフォロワーにも表示されます」だけで、`textarea` の `aria-describedby` で結ばれている(US2-8、FR-008b)
  - 投稿の成功で入力が空になり一覧を読み込み直す。失敗(500・切断・429)で入力が残りエラーが出る。自動で再送しない(US2-6)
  - 入力が空でない間は `beforeunload` が登録され、空になると外れる(research.md §12)
  - `nextCursor` があれば「もっと見る」で続きを読む。0件で「まだコメントはありません」
  - キーボードだけで入力・投稿できる(US2-7)
- [x] T025 [US2] 新しいファイル `apps/web/src/features/reactions/CommentSection.tsx` を作り、`ReactionsPanel.tsx` に置き、`apps/web/src/styles.css` に `pre-wrap`・`overflow-wrap: anywhere` などを加える。T024 を通す
- [x] T026 [US2] `e2e/diary-reactions.spec.ts` に追加: B がコメントを投稿し A と F に見える、A が返信し投稿順に並ぶ、A の画面に「いいね」のボタンがない、`<script>` が実行されない、注意書きがある(US2-1、2、5、8、9、10)

**Checkpoint**: 「いいね」とコメントの両方ができる

---

## Phase 6: User Story 4 - コメントを削除する (Priority: P2)

**Goal**: 書き手は自分のコメントを、本人は自分の日記のすべてのコメントを、確認のうえ削除できる

**Independent Test**: B が2件投稿し、B が1件、A が1件を削除して両者の画面から消える(spec US4)

### Tests for User Story 4 ⚠️

- [x] T027 [US4] 削除の結合テストを `apps/server/tests/integration/comments.test.ts` に追加し、失敗を確かめる(contracts/api.md の `DELETE`、plan.md T4)。
  - B が自分のコメントを削除 → 204、行が DB から消える(US4-1)。A が B のコメントを削除 → 204(US4-2)。A が自分の返信を削除 → 204(US4-5)
  - F(書き手でも本人でもない)が B のコメントを削除 → 404 で、存在しない ID・UUID でない ID・他の日記のコメントの ID と同じ応答。コメントは残る(US3-7)
  - B のコメントへの `canDelete` が、B と A では `true`、F では `false`
- [x] T028 [US4] `DELETE …/comments/:commentId` を実装する。T027 を通す
- [x] T029 [P] [US4] `apps/web/tests/comment-section.test.tsx` に削除のテストを追加し、失敗を確かめる: `canDelete` のときだけ「削除」ボタン(名前「<ニックネーム>さんのコメントを削除」)。`window.confirm` で取り消すと要求を送らない(US4-3)。成功で一覧を読み込み直す。失敗で一覧が変わらずエラー(US4-4)
- [x] T030 [US4] `CommentSection.tsx` に削除の操作と確認を加える。T029 を通す
- [x] T031 [US4] `e2e/diary-reactions.spec.ts` に追加: B と A がそれぞれ削除し、両者の画面から消える。確認で取り消すと残る

**Checkpoint**: 誤って投稿したコメント・望まないコメントを取り除ける

---

## Phase 7: User Story 5 - 日記の本人が「いいね」・コメントを確認する (Priority: P2)

**Goal**: 本人と他のフォロワーが反応を確認でき、ブロックの関係にある利用者どうしには互いの反応が見えない(FR-008c、ADR-0013 決定6)

**Independent Test**: B と F が反応し、A の閲覧画面で両方が確認できる。B と F の間にブロックがあれば F に B の反応が見えない(spec US5)

### Tests for User Story 5 ⚠️

- [x] T032 [US5] ブロックの関係の結合テストを新しいファイル `apps/server/tests/integration/reactions-blocks.test.ts` に書き、失敗を確かめる(research.md §8、plan.md T14、SC-013)。
  - B と F が A の日記に「いいね」・コメント。A の `GET …/likes`・`…/comments` に両方がある(US5-1)。F に B の反応が見える(US5-5)
  - F が B をブロック、および B が F をブロックの両方向で: F の `GET …/likes`・`…/comments` に B の項目がない、B の反応のアバターの URL が F には 404、B からも F の反応が見えない。A には両方が見える(US5-6)
  - ブロックの解除の後は再び見える
  - コメントのページ分けで、除かれた項目があっても `nextCursor` で最後まで辿れる
  - 応答に「隠した」ことを示す項目・件数がない
- [x] T033 [US5] `apps/server/src/reactions/routes.ts` の `likes`・`comments`・`avatar` に、閲覧者が本人でないときの `blockedUserIds` による除外を加える。T032 を通す
- [x] T034 [P] [US5] `apps/web/tests/reactions-panel.test.tsx` に追加し、失敗を確かめる: 本人の画面で「いいね」とコメントの両方が出る、どちらかの読み込みの失敗で「反応を読み込めませんでした」と再読み込みが出て「まだ」と出ない(US5-1〜3)。ハンドル・メールアドレスが画面にない(US5-4)
- [x] T035 [US5] `ReactionsPanel.tsx` の読み込みの失敗と再読み込みを仕上げる。T034 を通す
- [x] T036 [US5] `e2e/diary-reactions.spec.ts` に追加: F が B をブロックすると F の画面から B の反応が消え、A には残る(US5-6)

**Checkpoint**: 閲覧できる全員に反応が見え、ブロックの関係にある利用者どうしには見えない

---

## Phase 8: User Story 6 - 新しい「いいね」・コメントに気付く (Priority: P2)

**Goal**: 本人が共通メニューの印と新しい反応の一覧で気付き、開くと既読になる。未読は真偽だけで、本人以外に分からない

**Independent Test**: B が A の日記2件に反応し、印と一覧に2件が出て、開くと消える(spec US6)

### Tests for User Story 6 ⚠️

- [x] T037 [US6] 未読の結合テストを新しいファイル `apps/server/tests/integration/reactions-unread.test.ts` に書き、失敗を確かめる(contracts/api.md の `/me/reactions/unread`・`read`、research.md §6・§7、plan.md T8〜T11、SC-010、SC-011)。
  - B が A の日記 X・Y に反応 → A の `GET /me/reactions/unread` が Y・X(日付の新しい順)の `DiaryPage`。`limit=1` で1件と `nextCursor`(US6-1、US6-2)
  - A の `POST /me/diaries/<X>/reactions/read` → 204。一覧から X が消える。Y も既読にすると空(US6-3)
  - A の返信だけの日記は一覧に出ない(US6-4)
  - 未読の「いいね」を B が外す・未読のコメントが削除される → その日記が一覧から消える(他に未読がなければ。US6-5)
  - 既読化の前後で、B と F の `GET …/likes`・`…/comments` の応答がバイト単位で同じ。応答に `unread` のキーがない(US6-6、FR-014d)
  - 既読化の前後で、反応の行の平文の列が同じで、DB に日時を持つ列・行が増えない(FR-014c)
  - `GET /me/reactions/unread` と `POST …/read` は `:handle` を受け取らず、B のセッションでは A の日記を対象にできない(B の日付で 404)。存在しない日付・不正な日付 → 404(既存の本人の日記の 404 と同じ)
  - 未読がない → `items: []`(US6-8)
  - 既読化と同時に新しいコメントが付いた場合、新しいコメントは未読のまま残る(読んだ行だけを更新)
- [x] T038 [US6] `GET /me/reactions/unread` と `POST /me/diaries/:date/reactions/read` を `apps/server/src/reactions/routes.ts` と `repository.ts` に実装する(既存の `querySchema`・`encodeCursor`・`decodeCursor`・`DiaryPage` を使う)。T037 を通す
- [x] T039 [P] [US6] 画面の単体テストを新しいファイル `apps/web/tests/new-reactions-page.test.tsx` に書き、`apps/web/tests/app-shell.test.tsx`・`reactions-panel.test.tsx` に追加して、失敗を確かめる(contracts/ui.md の共通メニュー・`NewReactionsPage`)。
  - 共通メニューに「新しい反応」(常に)。未読ありで印と読み上げの文字「(新しい反応があります)」、件数の数字がない。未読なしで印なし。確認の失敗で「(新しい反応を確認できませんでした)」(US6-1)
  - 新しい反応の画面: 一覧と「この日記を開く」、空で「新しい「いいね」やコメントはありません」、失敗で空の文言を出さずエラー(US6-2、US6-7、US6-8)
  - 本人の閲覧画面で、反応の読み込みの成功後に `POST /me/diaries/<日付>/reactions/read` を1回送り、印を確認し直す。本人以外では送らない。既読化の失敗でエラーを示す(US6-3)
- [x] T040 [US6] 新しいファイル `apps/web/src/features/reactions/unread.tsx`(`UnreadProvider`)と `NewReactionsPage.tsx` を作り、`apps/web/src/components/Layout.tsx` に「新しい反応」と印を、`apps/web/src/routes.tsx` に `/reactions` を、`ReactionsPanel.tsx` に本人の既読化を加える。T039 を通す
- [x] T041 [US6] `e2e/diary-reactions.spec.ts` に追加: B が A の日記2件に反応 → A に印、一覧に2件、1件を開くと一覧から外れ、両方開くと印が消える。キーボードだけで印から一覧・日記へ移動できる(US6-1〜3、SC-009)

**Checkpoint**: 本人が新しい反応に気付け、既読は本人以外に分からない

---

## Phase 9: User Story 7 - フォロー関係が終わった後の「いいね」・コメント (Priority: P3)

**Goal**: 関係が終わっても反応は残り、書き手は閲覧・取り消し・削除できない。退会では削除する

**Independent Test**: B の反応の後、解除・削除・ブロックのそれぞれで A と F に残り、B は 404(spec US7)

### Tests for User Story 7 ⚠️

- [x] T042 [US7] 関係の終了と退会の結合テストを `apps/server/tests/integration/reactions-access.test.ts` と `apps/server/tests/integration/account-delete.test.ts` に追加し、失敗を確かめる(FR-012、FR-013、plan.md T5・T20、SC-006、SC-012)。
  - B の反応の後、B のフォロー解除・A による削除・A によるブロックのそれぞれで、A と F の `GET …/likes`・`…/comments` に B の反応が残る(US7-1)。B の取得・`PUT …/like`・`DELETE …/comments/:id` は 404(US7-2)。A は B のコメントを削除できる(US7-3)
  - A が B をブロックした後も、F と B の間にブロックがなければ F に B の反応が見える(US7-6)
  - B が再申請し A が承認 → B は自分の「いいね」を `liked: true` と見て外せ、自分のコメントを削除できる(US7-5)
  - B が退会 → B が A の日記に付けた「いいね」・コメントの行が 0 件。A の日記の他の人の反応は残る(US7-4)
  - A が退会 → A の日記の反応がすべて 0 件(カスケード)。A が他の日記に付けた反応も 0 件
  - A が日記を削除 → その日記の反応が 0 件(FR-011)
- [x] T043 [US7] `apps/server/src/profile/routes.ts` の退会の処理に、同じトランザクションで「反応が付いている日記ごとに退会する利用者の `author_tag` を計算して削除する」処理を加える(関数は `apps/server/src/reactions/repository.ts` に置く)。T042 を通す
- [x] T044 [US7] `e2e/diary-reactions.spec.ts` に追加: B がフォローを解除した後、A の画面に B のコメントが残り、B が URL を直接開くと存在しない日記と同じ表示(US7-1、US7-2)

**Checkpoint**: すべてのユーザーストーリーが動く

---

## Phase 10: Polish & Cross-Cutting Concerns

- [ ] T045 [P] エクスポートが変わらないテストを `apps/server/tests/integration/export.test.ts` に追加し、通ることを確かめる: 反応のある日記のエクスポートが、反応のない場合と同じ内容で、コメント本文・反応の書き手の文字列を含まない(FR-019、plan.md T22)。※ 実装の変更は不要の見込み。失敗した場合は `apps/server/src/diaries/export.ts` を直す
- [ ] T046 [P] `apps/server/tests/integration/log-safety.test.ts` に、「いいね」・削除・アバター・未読・既読化の成功と失敗でログにハンドル・日付・本文・利用者 ID が出ないケースを追加し、通ることを確かめる(FR-021、SC-007)
- [ ] T047 [P] `e2e/accessibility.spec.ts` に、反応のある閲覧画面(本人・フォロワー)と新しい反応の画面を追加し、axe の違反がないこと、幅 360px で横スクロールがないことを確かめる(SC-008、SC-009、FR-023)
- [ ] T048 [P] `apps/web/src/features/legal/PrivacyPage.tsx` の説明に、反応の扱い(閲覧できる人に見える、未読は本人だけ、フォロー終了後も残る、退会で削除)を加える(文書のみ。既存のテストがあれば合わせる)
- [ ] T049 quickstart.md の手動の確認(§2〜§4)を行い、反応 10,000 件での `GET /me/reactions/unread?limit=1` の計測と `npm run verify:encryption` の結果を ADR-0013 の「実装結果」に記録する。Status を「採択」にする

---

## Dependencies & Execution Order

- **Phase 2(Foundational)** → すべてのストーリーの前提。T001→T002、T003→T004、T005→T006、T007→T008、T009→T010(T004 の後)、T011→T012(T010 の後)
- **US3(Phase 3)** → US1・US2 の前提(エンドポイントの骨組みと権限の行列)
- **US1(Phase 4)**、**US2(Phase 5)** → US3 の後。US1 と US2 は別のファイルが多いが `routes.ts`・`repository.ts`・`ReactionsPanel.tsx` を共有するため、順に進める
- **US4** → US2 の後。**US5** → US1・US2 の後。**US6** → US1・US2 の後(既読化は `ReactionsPanel` を使う)。**US7** → US1・US2 の後
- **Polish** → すべての後
- 各フェーズの中では、テストのタスク → 実装のタスクの順

## Parallel Example: Phase 2

```text
T001(shared のスキーマのテスト)、T003(スキーマのテスト)、T005(閲覧判定のテスト)、T007(ログのテスト)は別のファイルで並行できる
```

## Parallel Example: User Story 1

```text
T017(アバターのテスト)と T019(画面のテスト)は、T016 の後に並行できる
```

## Implementation Strategy

1. Phase 2 → Phase 3(US3)で、権限の確認を先に完成させる(この機能の前提)
2. Phase 4(US1)で MVP:「いいね」だけでリリースできる状態
3. US2(コメント)→ US4(削除)→ US5(ブロックの関係)→ US6(未読)→ US7(関係の終了・退会)の順に足す
4. 各チェックポイントで `npm run verify` を通す

## 受け入れ条件とタスクの対応

| 受け入れ条件 | タスク |
|---|---|
| US1-1〜4 | T015、T016、T019、T020、T021 |
| US1-5(キーボード・読み上げ) | T019、T021、T047 |
| US1-6(失敗) | T019 |
| US1-7(3スタイル) | T015 |
| US2-1、US2-2 | T022、T023、T024、T026 |
| US2-3、US2-4(空・上限) | T001、T022、T024 |
| US2-5(スクリプト) | T022、T024、T026 |
| US2-6(失敗・入力の保持) | T024 |
| US2-7(キーボード) | T024、T047 |
| US2-8(注意書き) | T024、T026 |
| US2-9(本人の返信) | T022、T026 |
| US2-10(本人は「いいね」不可) | T015、T019、T026 |
| US3-1〜6 | T013、T014 |
| US3-7(他人のコメントの削除) | T027 |
| US4-1、US4-2、US4-5 | T027、T028、T031 |
| US4-3(確認の取り消し) | T029、T031 |
| US4-4(失敗) | T029 |
| US5-1〜3 | T032、T034 |
| US5-4(ID を出さない) | T015、T034 |
| US5-5、US5-6(フォロワー・ブロック) | T032、T036 |
| US5-7(閲覧できない人) | T013 |
| US6-1〜3 | T037、T039、T041 |
| US6-4(本人のコメント) | T037 |
| US6-5(外す・削除で消える) | T037 |
| US6-6(既読を他人に出さない) | T037 |
| US6-7、US6-8(失敗・空) | T037、T039 |
| US7-1〜6 | T042、T043、T044 |
| Edge Cases(同時の付け外し、冪等、同じ本文、編集後も残る、削除後の送信、非公開と再公開、本人の非公開中の返信) | T013、T015、T022、T042 |
| FR-007 / SC-005(5秒以内) | T013 |
| FR-011、FR-012 / SC-006(削除・退会) | T042、T043 |
| FR-014c、FR-016、FR-017 / SC-011(保存の最小化・暗号化) | T003、T009、T037 |
| FR-018(回数制限) | T013、T015、T022 |
| FR-019(エクスポート) | T045 |
| FR-021 / SC-007(ログ) | T007、T022、T046 |
| SC-008(360px) | T047 |
| SC-013(ブロック) | T032 |
