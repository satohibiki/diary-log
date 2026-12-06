# API の約束: 一覧の「いいね」の状態

既存の API からの差分だけを記す。共通の規則(認証 `full`、`Cache-Control: no-store`、`apiGuard`、エラーの形式)は変えない。

## `GET /api/v1/feed`(変更)

- クエリ・範囲・並び順・ページ分け・エラーは変えない(001 FR-033)。
- 応答: `ListedDiaryPage`(`DiaryPage` の各項目に `liked`・`canLike` を加えたもの。data-model.md)。
  - みんなの日記の一覧には本人の日記が出ないため、`canLike` は常に `true`。
  - `liked` は閲覧者自身の「いいね」の有無だけ。
- 項目に**含めない**もの: 「いいね」の件数、「いいね」した人、コメント(内容・件数)、未読の印。

例:

```json
{
  "items": [
    {
      "date": "2026-12-05",
      "body": "…",
      "author": { "handle": "alice", "nickname": "アリス", "hasAvatar": false },
      "favorite": false,
      "style": "line",
      "weather": null,
      "imageUrl": null,
      "liked": true,
      "canLike": true
    }
  ],
  "nextCursor": null
}
```

## `GET /api/v1/users/:handle/diaries`(変更)

- 閲覧判定・404 の条件・範囲・並び順・ページ分けは変えない(001 FR-034)。
- 応答: `ListedDiaryPage`。
  - 閲覧者が `:handle` 本人のとき: すべての項目で `liked: false`、`canLike: false`。
  - それ以外: `canLike: true`、`liked` は閲覧者自身の「いいね」の有無。

## `PUT /api/v1/users/:handle/diaries/:date/like`(変更なし)

一覧からの「いいね」の操作はこのエンドポイントを使う。判定の順序・応答・回数制限は 011 contracts/api.md のまま。

- 認証 → 回数制限 `like-toggle`(利用者ごとに1分に30回。閲覧画面と一覧の操作を合算) → 本文の検証(422) → `resolveViewableDiary`(拒否はすべて存在しない日記と同じ 404) → 本人の日記は 409 → 処理。
- 応答: `{ "liked": boolean }`。

## 変えないエンドポイント

`GET /me/favorites`、`GET /me/reactions/unread`、閲覧画面の `GET …/likes`・`GET …/comments` ほか 011 のすべて、`GET /users/:handle/diaries/:date` の応答の形は変えない(FR-010)。
