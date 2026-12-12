# API の変更: タグと検索

既存の契約(001 の `contracts/openapi.yaml`、006・008・010・011・012・013・020・021 の `contracts/api.md`)からの差分だけを記す。認証(`requireAuth('full')`)、`apiGuard`(Origin の検証、Content-Type の制限)、`Cache-Control: no-store`、エラーの形(Problem)、ログ(ルートのパターンのみ、クエリ・本文を出さない)は変えない。

## 共通: `Diary` に `tags` を追加

`Diary` を返すすべての応答に `tags: string[]`(0〜10 個、正規化後の表記、保存した順)を加える。写すのは `toDiary` の1箇所だけで、閲覧の判定は既存のまま(research.md §5)。

| エンドポイント | 呼べる人 | 閲覧の判定(既存) |
|---|---|---|
| `POST /api/v1/me/diaries` | 本人 | セッションの本人 |
| `PUT /api/v1/me/diaries/:date` | 本人 | セッションの本人 |
| `GET /api/v1/users/:handle/diaries/:date` | 本人・承認済みフォロワー | `resolveViewableDiary` → `canViewDiaries` |
| `GET /api/v1/feed` | ログイン中の利用者(他人の日記のみ) | `feedOwnerCondition` |
| `GET /api/v1/users/:handle/diaries` | 本人・承認済みフォロワー | `canViewDiaries` + `viewableOwnerCondition` |
| `GET /api/v1/me/favorites`、`GET /api/v1/me/reactions/unread` | 本人 | セッションの本人(`pageOwnDiaries`) |
| `POST /api/v1/search`(新規) | ログイン中の利用者 | `viewableOwnerCondition` |

次の応答にはタグを**加えない**: カレンダー(`GET /me/diaries?month=` の `dates`・`favoriteDates`・`followingDates`)、反応・コメントの一覧、ユーザーの検索・プロフィール、共有。

閲覧できない場合の応答(404、401)は既存のまま変えない。

## POST /api/v1/me/diaries(変更: 任意の欄 `tags`)

- `multipart/form-data` に任意の欄 `tags` を加える。値は JSON の配列の文字列(例: `["旅行","家族"]`)。
- 省略 → タグなし(`[]`)。
- サーバーは各要素を `normalizeTag` で正規化してから `tagsSchema` で検証する。
- 不正 → **422**、`errors` に `{ field: "tags", code }`。コードは data-model.md の「検証エラーのコード」(`invalid`、`too_many`、`empty`、`too_long`、`invalid_character`、`duplicate`)。値はエラーに含めない。
- 201 の `Diary` の `tags` は保存した値(正規化後)。
- インポートも同じ欄で送る(contracts/export-format.md)。

## PUT /api/v1/me/diaries/:date(変更: 任意の欄 `tags`)

- 作成と同じ欄・検証。
- **省略 → 保存済みのタグを変えない**。`[]` → すべて外す(research.md §10)。
- 読み込み・検証・書き込みは既存の行ロック(`withLockedDiary`)の中で行う。判定の順序(404 → 検証 → 画像)は変えない。
- お気に入りの登録・解除(`PUT /me/diaries/:date/favorite`)は、保存済みのタグを変えない。

## POST /api/v1/search(新規)

検索した利用者の日記と、閲覧できる承認済みフォロー先の日記から、条件に一致する日記を日付の新しい順に返す。検索語を URL に載せないため `POST` とする(research.md §6)。

- 要求: `Content-Type: application/json`

  ```json
  { "tags": ["旅行"], "keywords": ["花火", "浴衣"], "limit": 20 }
  ```

  ```json
  { "tags": ["旅行"], "keywords": [], "cursor": "MjAyNi0wOC0xMHwwMTk…" }
  ```

  `searchRequestSchema`(data-model.md)。`z.strictObject` のため未知のキーは 422。

- 判定の順序:
  1. 回数制限(利用者ごとに 1 分あたり 30 回)を超えた → **429**(既存の `too-many-requests`)
  2. 本文が JSON でない・形が不正 → **422**(`field` は `tags`・`keywords`・`cursor`・`limit` のいずれか、`code` は data-model.md のコード、または `invalid`)
  3. `tags` と `keywords` の両方が空 → **422**(`{ field: "query", code: "empty" }`)
  4. `viewableOwnerCondition(viewerId)` を満たす所有者の日記を走査して照合する(research.md §4、§8)

- 200: `ListedDiaryPage`(`/feed` と同じ項目の形)

  ```json
  {
    "items": [
      {
        "date": "2026-09-01", "style": "text", "body": "…", "weather": "sunny", "imageUrl": null,
        "author": { "handle": "bob", "nickname": "ぼぶ", "hasAvatar": true },
        "favorite": false, "tags": ["旅行"],
        "likeCount": 2, "commentCount": 0, "liked": false, "canLike": true
      },
      {
        "date": "2026-08-10", "style": "line", "body": "…", "weather": null, "imageUrl": null,
        "author": { "handle": "alice", "nickname": "ありす", "hasAvatar": false },
        "favorite": true, "tags": ["旅行", "家族"],
        "likeCount": 0, "commentCount": 0, "liked": false, "canLike": false
      }
    ],
    "nextCursor": null
  }
  ```

  - 本人の日記は `liked: false`・`canLike: false`(012 の本人のユーザーページと同じ)。件数(`likeCount`・`commentCount`)は閲覧者に見える反応の件数(020)。
  - 該当がない → `{ "items": [], "nextCursor": null }`。**件数の合計・走査した件数・閲覧できない日記の数は返さない**。
  - 応答のキーは `items` と `nextCursor` だけ。

- エラーの本文・ログに、タグ・キーワード・カーソルの値を含めない(FR-019)。
- 401: 未ログイン(既存)。403: Origin が違う(既存)。415: JSON 以外(既存)。

## GET /api/v1/me/tags(新規)

本人の日記に付いているタグを、重複なく返す(入力候補用。FR-009)。

- クエリ: なし(入力中の文字を送らない。前方一致の絞り込みはブラウザで行う。research.md §6)。
- 200:

  ```json
  { "tags": ["旅行", "家族", "Travel"] }
  ```

  - 本人の日記を日付の新しい順に読み、`tagKey` で重複を除く。表記は最初に見つかった(最も新しい日記の)もの。並びは見つかった順。
  - 他の利用者(承認済みでフォロー中の人を含む)のタグは含めない。`:handle` を受け取らない。
  - 削除した日記にだけ付いていたタグは含まれない(行がないため)。
- 401: 未ログイン(既存)。

## GET /api/v1/me/export(変更)

`schemaVersion: 4`、各日記に `tags`。contracts/export-format.md を参照。
