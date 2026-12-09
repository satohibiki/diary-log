# API の約束: 日記カードの件数と「いいね」の操作の応答

既存の API からの差分だけを記す。共通の規則(認証 `full`、`Cache-Control: no-store`、`apiGuard`、エラーの形式、要求のログはルートのパターンだけ)は変えない。型は data-model.md。

## 共通: 件数の規則

- `likeCount`・`commentCount` は、その項目の日記について、閲覧者がその日記の閲覧画面で見られる「いいね」・コメントの数(data-model.md「閲覧者に見える行」)。
- 一覧の取得と同じ読み取り専用トランザクション(`repeatable read`)で数える。
- 行の復号・検査に失敗した場合は、一覧全体を既存の 500(`internal`)にする。件数を省いた項目や 0 を返さない。
- 未読の印を読んで条件にしない・変えない。

## `GET /api/v1/feed`(変更。`?date=` を含む)

- クエリ・範囲・並び順・ページ分け・エラーは変えない(001 FR-033、013)。
- 応答: `ListedDiaryPage`。各項目は `Diary` のキー + `liked`・`canLike`(012)+ `likeCount`・`commentCount`。
- 項目に**含めない**もの: 「いいね」した人、コメントの内容、未読の印、ブロックで除いた数。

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
      "canLike": true,
      "likeCount": 2,
      "commentCount": 0
    }
  ],
  "nextCursor": null
}
```

## `GET /api/v1/users/:handle/diaries`(変更)

- 閲覧判定・404 の条件・範囲・並び順・ページ分けは変えない(001 FR-034)。
- 応答: `ListedDiaryPage`(上と同じキー)。
  - 閲覧者が `:handle` 本人のとき: `liked: false`、`canLike: false`。件数は本人に見える数(ブロックの除外なし = 総数)。
  - それ以外: 012 のまま + 件数は閲覧者に見える数。

## `GET /api/v1/me/favorites`・`GET /api/v1/me/reactions/unread`(変更)

- 本人の日記だけを対象にすること、絞り込み・並び順・ページ分けは変えない(010、011)。
- 応答: `CountedDiaryPage`。各項目は `Diary` のキー + `likeCount`・`commentCount`(本人に見える数)。`liked`・`canLike` は含めない。
- `GET /me/reactions/unread` を呼んでも、未読の印は変わらない(FR-013)。

## `PUT /api/v1/users/:handle/diaries/:date/like`(変更: 成功の応答だけ)

- 判定の順序・回数制限・拒否の応答は 011 のまま: 認証 → 回数制限 `like-toggle` → 本文の検証(422) → `resolveViewableDiary`(拒否は存在しない日記と同じ 404) → 本人の日記は 409 → 処理。
- 成功の応答(200): `{ "liked": boolean, "likeCount": number }`。
  - `liked` は要求の値(011 のまま。同じ状態への操作もエラーにしない)。
  - `likeCount` は、書き込みの後に数えた、閲覧者に見える「いいね」の数(他の利用者がその間に行った操作を含む)。
- 拒否の応答(401・404・409・422・429)の本文・ヘッダーは変えず、件数を含めない。

## 変えないエンドポイント

`GET /users/:handle/diaries/:date`、閲覧画面の `GET …/likes`(応答の形を変えない。項目の選び方は `visibility.ts` に移すが結果は同じ)・`GET …/comments`・`POST …/comments`・`DELETE …/comments/:id`、`GET /me/reactions/unread-count`、カレンダー、共有(006)、エクスポート。
