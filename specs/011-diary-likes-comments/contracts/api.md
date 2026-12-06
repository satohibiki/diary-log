# API の約束: いいね・コメント

ベースは `/api/v1`。すべて `requireAuth('full')`(未ログインは既存の 401、日記・反応の情報を返さない)。状態変更の要求は既存の `apiGuard`(Origin、Content-Type)を通る。応答はすべて `Cache-Control: no-store`(既存)。

## 共通の規則

### 判定の順序(research.md §2)

1. 認証 → 401
2. 回数制限(書き込みのみ。キーはセッションの利用者 ID)→ 429 `too-many-requests`
3. 本文・クエリの形式の検証 → 422 `validation`(`errors` は `{ field, code }` だけ。値を含めない)
4. **`resolveViewableDiary(viewerId, :handle, :date)`** → 404 `not-found`
5. 対象の反応の存在・削除の権限・ブロック(アバター)→ 404 `not-found`
6. 本人の自分の日記への「いいね」→ 409 `cannot-like-own-diary`
7. 処理

### 404 の同一性(FR-005)

4・5 の拒否はすべて既存の `errors.notFound()` を投げる。状態コード・本文(`{"type":"not-found","title":"見つかりません","status":404}`)・ヘッダーは、次のどれとも区別できない:
存在しない利用者、不正なハンドル・日付、存在しない日付、削除済みの日記、非公開の利用者、未フォロー・承認待ち・フォロー解除後・フォロワー削除後、どちらかの向きのブロック、存在しない・他の日記のコメント、削除の権限がないコメント。

### 閲覧判定に通る人

`viewableOwnerCondition` のとおり: 日記の本人(公開設定にかかわらず)、または「本人が公開」かつ「閲覧者が承認済みフォロワー」かつ「どちらの向きにもブロックがない」人。

---

## GET `/users/:handle/diaries/:date/likes`

その日記の「いいね」の一覧。

- 200 `LikeList`:
  ```json
  { "items": [{ "id": "<uuid>", "author": { "nickname": "B", "avatarUrl": "/api/v1/users/a/diaries/2026-12-01/reactions/<uuid>/avatar", "isMe": false } }],
    "liked": false, "canLike": true }
  ```
- 並び: `seq` の昇順(付けた順)。ページ分けなし(件数は本人のフォロワーの数で上限がある)
- `canLike`: 閲覧者が本人なら `false`。`liked`: 閲覧者自身の「いいね」があれば `true`
- 閲覧者が本人でないとき、閲覧者とどちらかの向きにブロックがある書き手の項目を除く(FR-008c)
- `unread`・件数・日時・ハンドルを含めない

## PUT `/users/:handle/diaries/:date/like`

「いいね」を付ける・外す。冪等。

- 回数制限: `like-toggle` 30 / 60秒
- 本文: `{ "liked": boolean }`(`likeBodySchema`。それ以外は 422 `{ field: "liked", code: "invalid" }`)
- 200 `LikeState`: `{ "liked": true }` — 処理後の状態。同じ状態への操作でも 200
- 409 `cannot-like-own-diary`: 閲覧者が日記の本人
- 付けるとき `unread: 1` で作る。`INSERT … ON CONFLICT (diary_id, author_tag) DO NOTHING`。外すときは行を削除
- 判定の後に日記が削除されていた(外部キー違反)場合は 404

## GET `/users/:handle/diaries/:date/comments?limit&cursor`

その日記のコメントの一覧。

- クエリ: `limit` 1〜50(既定 20)、`cursor`(前のページの `nextCursor`)。不正なら 422 `{ field: "cursor" | "limit", code: "invalid" }`。カーソルが復号できない(形式の不正・他の日記のカーソル・改ざん)場合も 422(同じ本文)— ただし判定の順序 4 の後に行い、閲覧できない日記では 404
- 200 `CommentPage`:
  ```json
  { "items": [{ "id": "<uuid>", "body": "すてき", "author": { "nickname": "B", "avatarUrl": null, "isMe": true }, "canDelete": true }],
    "nextCursor": "<opaque>" }
  ```
- 並び: `seq` の昇順(投稿順、FR-003a)。カーソルは、前のページの最後に表示したコメントの `seq` を、日記の ID に結び付けて暗号化した不透明な値(`seq`・コメントの ID を外に出さない)。そのコメントが削除されても続きから読める。ブロックの関係で見えない書き手のコメントを除いてから `limit` 件にし、カーソルは最後に表示したコメントから作る(除いたことは、件数・カーソル・空のページに現れない)
- `limit + 1` 件を読んで次のページの有無を決め、その後でブロックの関係にある書き手を除く(1ページが `limit` 件より少ないことがある。research.md §8)
- `canDelete`: 書き手が閲覧者、または閲覧者が日記の本人

## POST `/users/:handle/diaries/:date/comments`

コメントを投稿する(フォロワーのコメント、本人の返信)。

- 回数制限: `comment-post` 10 / 60秒、`comment-post-daily` 100 / 86,400秒(両方を消費)
- 本文: `{ "body": string }`(`commentCreateSchema`)。422 の `code`: `empty`、`too_long`、`control_character`、`invalid`(型の違い)
- 201 `Comment`(作成したコメント。`author.isMe: true`、`canDelete: true`)
- 他人のコメントは `unread: 1`、本人の返信は `unread: 0` で作る
- 判定の後に日記が削除されていた場合は 404

## DELETE `/users/:handle/diaries/:date/comments/:commentId`

コメントを削除する。

- 204
- 404: `:commentId` が UUID でない、その日記のコメントでない、書き手でも日記の本人でもない(すべて同じ本文)
- 行を削除する(未読も消える)

## GET `/users/:handle/diaries/:date/reactions/:reactionId/avatar`

反応の書き手のプロフィール画像。

- 200 `image/webp`(既存の `/users/:handle/avatar` と同じ形式・ヘッダー)
- 404: `:reactionId` が UUID でない、その日記の「いいね」・コメントでない、閲覧者が本人でなく書き手とブロックの関係にある、書き手にアバターがない
- `:reactionId` は `diary_likes` と `diary_comments` の両方から探す

## GET `/me/reactions/unread?limit&cursor`

本人専用。他人が付けた未読の「いいね」・コメントがある、本人の日記の一覧。

- `:handle` を受け取らない。セッションの本人の日記だけ
- クエリ: 既存の `querySchema`(`limit` 1〜50、既定 20、`cursor`)
- 200 既存の `DiaryPage`(`Diary` の項目、日記の日付の新しい順、既存の `encodeCursor` / `decodeCursor`)
- 件数を含めない。共通メニューの印は `limit=1` で呼び、`items.length > 0` で判断する

## POST `/me/diaries/:date/reactions/read`

本人専用。画面に表示した反応(ID で指定したもの)を既読にする(FR-014b)。

- 本文: `{ "ids": ["<uuid>", ...] }`(`ids` は表示した「いいね」・コメントの ID。0〜1000件)。それ以外(型の違い・UUID でない値・余分なキー・1001件以上・本文なし)は 422 `{ field: "ids", code: "invalid" }`
- 204。指定した反応が未読でなくても、その日記の反応でなくても 204(冪等。その日記のものでない ID は無視する)
- 404: 不正な日付、本人のその日付の日記がない(既存の本人の日記の 404 と同じ)。判定の順序: 本文の検証(422)→ 日付の検証(404)→ 本人の日記(404)
- 指定した ID のうち `unread: 1` の行だけを `unread: 0` で封印し直す。**指定しなかった反応は未読のまま残る**。日時を記録しない
- 反応した人・他のフォロワーが受け取る応答は何も変わらない(FR-014d)

### 既読にする範囲の決め方(監査 M1、research.md §6)

「その日記の未読をすべて既読にする」方式は採らない。本人の画面が反応を読み込んだ後・投稿欄の「もっと見る」を押す前に付いた反応が、一度も表示されないまま既読になり、共通メニューの印にも出なくなるため(SC-010 に反する)。表示した反応の ID を画面が送り、サーバーはその ID だけを既読にする。

- 検討した他の方式: 応答に「ここまで読んだ」を示す値(seq)を入れる方式。「いいね」とコメントで別の連番を持つこと、連番は全日記で共通のため値から利用の量が分かること、ページ分けで表示していない古いコメントまで既読になることから採らない
- 画面は、「いいね」の一覧とコメントの一覧(「もっと見る」で増えた分を含む)に表示された ID を、まだ送っていないものだけ送る

---

## 既存のエンドポイントの変更

| エンドポイント | 変更 |
|---|---|
| `GET /users/:handle/diaries/:date`、`…/image` | `resolveViewableDiary` を使う(動作・応答は変えない) |
| `DELETE /me` | 同じトランザクションで、他の日記に付けた反応を `author_tag` で削除してから利用者を削除する |
| `DELETE /me/diaries/:date` | 変更なし(FK のカスケードで反応が消える) |
| `GET /me/export` | 変更なし(FR-019) |
| `GET /feed`、`/users/:handle/diaries` | 変更なし(件数を加えない) |

## 要求のログ(すべてのエンドポイント)

`request` のログの `path` を、一致したルートのパターン(例: `/api/v1/users/:handle/diaries/:date/like`)にする。一致しない要求は `unmatched`。`method`・`status`・`durationMs` は既存どおり(research.md §11)。
