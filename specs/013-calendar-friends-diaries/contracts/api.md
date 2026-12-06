# API の約束: カレンダーの印と「みんなの日記」

既存の API からの差分だけを記す。共通の規則(認証 `full`、`Cache-Control: no-store`、`apiGuard`、エラーの形式、ログの `path` からクエリを除くこと)は変えない。

## `GET /api/v1/me/diaries?month=YYYY-MM`(変更)

- 認証・`month` の検証(`monthSchema`、不正は 422)・`dates`・`favoriteDates` は変えない(001 FR-022、010)。
- 応答に `followingDates: string[]` を加える(`CalendarMonth`。data-model.md)。
  - その月(`YYYY-MM-01` 以上、翌月1日未満)の日付のうち、`feedOwnerCondition(閲覧者)` を満たす利用者の日記が1件以上ある日付。
  - 重複なし、古い順。本人の日記がある日も含む(`dates` と重なりうる)。
  - 書いた人・件数・日記の ID・スタイルは**含めない**(FR-007)。
- 応答のキーは `dates`・`favoriteDates`・`followingDates` の3つだけ。
- 2つの読み取りのどちらかが失敗した場合は、既存の 500 の応答(部分的な応答を返さない。FR-017)。

例:

```json
{ "dates": ["2026-12-01", "2026-12-05"], "favoriteDates": ["2026-12-05"], "followingDates": ["2026-12-03", "2026-12-05"] }
```

## `GET /api/v1/feed`(変更)

- クエリ `date`(任意、`YYYY-MM-DD`、`diaryDateSchema`)を加える。
  - 指定したとき: その日付の日記だけを返す。範囲(`feedOwnerCondition`)・並び順(`diary_date DESC, id DESC`)・`limit`(既定20、1〜50)・`cursor`・項目の形(`ListedDiary`、`liked`・`canLike`)は指定しないときと同じ(FR-013、FR-014)。
  - 指定しないとき: 今までどおり(001 FR-033、012)。
  - 不正な値(形式違い・存在しない日付・配列): 422(`{ field: 'date', code: 'invalid' }` の形の既存の検証エラー)。
- `:handle` を受け取るパラメーターはない。常にセッションの本人のフォロー先だけを返す(FR-005)。
- 未ログイン: 401(既存)。

例: `GET /api/v1/feed?date=2026-12-05&limit=20`

```json
{
  "items": [
    {
      "date": "2026-12-05",
      "body": "…",
      "author": { "handle": "alice", "nickname": "アリス", "hasAvatar": false },
      "favorite": false,
      "style": "text",
      "weather": "sunny",
      "imageUrl": null,
      "liked": false,
      "canLike": true
    }
  ],
  "nextCursor": null
}
```

## 変えないエンドポイント

`GET /users/:handle/diaries`(`date` を受け付けない。未知のクエリは今までどおり無視)、`GET /users/:handle/diaries/:date`、`PUT /users/:handle/diaries/:date/like`(一覧からの「いいね」は 012 のまま)、`GET /me/favorites`、011 の反応の API。
