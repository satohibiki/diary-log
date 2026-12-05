# API の変更: お気に入り

既存の契約(`specs/001-picture-diary-service/contracts/openapi.yaml`、006・008 の `contracts/api.md`)からの差分だけを記す。認証(`requireAuth('full')`)、`apiGuard`(Origin の検証、Content-Type の制限)、`Cache-Control: no-store`、エラーの形(Problem)は変えない。

## 共通: `Diary` に `favorite` を追加

`Diary` を返すすべての応答(下表)に `favorite: boolean` を加える。値はその日記がお気に入りかどうか。これ以外のキー(件数、合計など)は加えない。

| エンドポイント | 呼べる人 | 閲覧の判定(既存) |
|---|---|---|
| `POST /api/v1/me/diaries` | 本人 | セッションの本人 |
| `PUT /api/v1/me/diaries/:date` | 本人 | セッションの本人 |
| `GET /api/v1/users/:handle/diaries/:date` | 本人・承認済みフォロワー | `viewable()` → `canViewDiaries` |
| `GET /api/v1/feed` | ログイン中の利用者(他人の日記のみ) | `viewableOwnerCondition` |
| `GET /api/v1/users/:handle/diaries` | 本人・承認済みフォロワー | `canViewDiaries` + `viewableOwnerCondition` |
| `GET /api/v1/me/favorites`(新規) | 本人 | セッションの本人 |

閲覧できない場合の応答(404、401)は既存のまま変えない。印のための別の判定を設けない(research.md §5)。

## PUT /api/v1/me/diaries/:date/favorite(新規)

セッションの本人の日記のお気に入りを登録・解除する。確認なし、冪等。

- 要求: `Content-Type: application/json`

  ```json
  { "favorite": true }
  ```

  `favoriteBodySchema`(`{ favorite: boolean }` のみ。余分なキー・文字列・`null` は不可)。

- 判定の順序(research.md §7):
  1. 本文が不正 → **422**(`errors: [{ field: "favorite", code: "invalid" }]`)
  2. `:date` が `YYYY-MM-DD` でない → **404**(既存の not-found と同じ本文)
  3. 本人のその日付の日記がない(未作成・削除済み)→ **404**(同上)
  4. 行ロックを取り、状態が同じなら書き込まない。違えば内容と画像を封印し直す。`updated_at` は**更新しない**(絵日記の `imageUrl` の `?v=` が変わらない。research.md §4)

- 200:

  ```json
  { "favorite": true }
  ```

  登録済みを登録、未登録を解除した場合も 200 で、結果の状態を返す。

- 他人の日記を指定する手段はない(`:handle` を受け取らない)。
- 状態コード・エラーの種類・ヘッダーは、印の値によって変わらない。
- 401: 未ログイン(既存)。403: Origin が違う(既存)。415: JSON・multipart 以外(既存)。

## GET /api/v1/me/favorites(新規)

セッションの本人のお気に入りの日記を、日記の日付の新しい順に返す。

- クエリ: `limit`(1〜50、既定 20)、`cursor`(前の応答の `nextCursor`)。`/feed` と同じ検証(不正なカーソルは 422 `cursor` / `invalid`)。
- 200: `DiaryPage`

  ```json
  {
    "items": [ { "date": "2026-12-03", "style": "line", "body": "…", "weather": null, "imageUrl": null, "author": { "handle": "alice", "nickname": "ありす", "hasAvatar": false }, "favorite": true } ],
    "nextCursor": null
  }
  ```

  - `items` はすべて `favorite: true`、すべて本人の日記。
  - お気に入りがない場合は `{ "items": [], "nextCursor": null }`(200)。
  - 件数・合計は返さない。
- 他の利用者のお気に入り一覧を取得するエンドポイントは作らない(FR-013a)。

## GET /api/v1/me/diaries?month=YYYY-MM(変更)

- 200: `CalendarMonth`

  ```json
  { "dates": ["2026-11-01", "2026-11-15", "2026-11-30"], "favoriteDates": ["2026-11-15"] }
  ```

  - `favoriteDates` を**追加**。その月の本人のお気に入りの日記の日付(古い順)。`dates` の部分集合。
  - お気に入りがない月は `"favoriteDates": []`。
- 本人だけ。他の利用者のカレンダーのエンドポイントは作らない。

## POST /api/v1/me/diaries(作成、変更)

`multipart/form-data` に任意の項目を**追加**する(インポート用。research.md §9)。

| 項目 | 必須 | 説明 |
|---|---|---|
| `favorite` | 任意 | `true` / `false`。省略は `false`。それ以外の値・ファイルは 422(`favorite` / `invalid`)。ほかの項目のエラーと一緒に返す |

- 201 の `Diary` に `favorite` が入る。
- 409 `diary-exists`(既存の日付)の場合は何も変えない(既存の日記の印も変えない)。

## PUT /api/v1/me/diaries/:date(編集、変更)

- 要求は変えない。`favorite` の項目は読まない(既存どおり、編集で使わない項目は読まない)。編集で印は変わらない(FR-008)。印の変更は `PUT …/favorite` だけで行う。
- 行ロックの中で読み込み・検証・書き込みを行う(research.md §4)。保存済みの印を引き継いで封印する。
- 200 の `Diary` に `favorite`(保存済みの値)が入る。

## DELETE /api/v1/me/diaries/:date、DELETE /api/v1/me(退会)

変更なし。行の削除で印も消える(FR-009)。

## エクスポート GET /api/v1/me/export

`schemaVersion` 3。contracts/export-format.md を参照。

## ログ

新しいエンドポイントでも、印・日記の内容をログやエラーメッセージに出さない。エラーのログには日記の ID だけを含める(FR-014、既存の `logger.errorFrom`)。
