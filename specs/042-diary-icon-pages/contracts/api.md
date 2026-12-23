# API の約束: 042-diary-icon-pages

変更は1つのエンドポイントの応答だけ。新しいエンドポイント・入力・ステータスはない。

## `GET /api/v1/users/:handle/diaries/:date`(変更)

- **認証**: `requireAuth('full')`(既存)。
- **判定の順序**(既存のまま): 認証 → `resolveViewableDiary`(`:handle` の形式・`:date` の形式・利用者の存在・閲覧の可否・日記の存在。どれに当たっても同じ 404)→ 件数などの計算 → 応答。
- **200 応答**: `ListedDiary`

```jsonc
{
  "date": "2026-12-23",
  "body": "…",
  "author": { "handle": "alice", "nickname": "アリス", "hasAvatar": true },
  "favorite": false,
  "tags": ["散歩"],
  "style": "picture",
  "weather": "sunny",
  "imageUrl": "/api/v1/users/alice/diaries/2026-12-23/image",
  // 042 で追加(一覧の項目と同じ意味・同じ求め方。ADR-0027)
  "likeCount": 2,
  "commentCount": 3,
  "liked": true,
  "canLike": true
}
```

| 追加のフィールド | 本人が自分の日記を見るとき | 閲覧を許された他人が見るとき |
|---|---|---|
| `likeCount` | すべての「いいね」の数 | ブロックの関係にある書き手を除いた数(`GET …/likes` の `items` の数と一致) |
| `commentCount` | すべてのコメントの数 | ブロックの関係にある書き手を除いた数(`GET …/comments` で読める総数と一致) |
| `liked` | 常に `false` | 閲覧者の「いいね」の有無 |
| `canLike` | 常に `false` | 常に `true` |

- **404**: 今のまま `{ type: 'not-found', title: '見つかりません' }`。件数・存在の手がかりを含めない。
- **含めないもの**: 未読の印・未読の件数・書き手の ID・ブロックで除いた反応の数(ADR-0019 決定1・ADR-0027)。
- **同時点**: 日記の行の取得と件数の計算は、1つの読み取り専用トランザクション(`repeatable read`)で行う。
- **ログ**: 今のまま。本文・件数・ハンドルを書き出さない。

### テストで確かめること

1. 本人: 他人の「いいね」2件・コメント3件(本人のコメント1件を含む)で `likeCount: 2`・`commentCount: 3`・`liked: false`・`canLike: false`。
2. 承認済みのフォロワー: 自分が「いいね」済みなら `liked: true`・`canLike: true`。件数はカード(`GET /feed` の同じ日記の項目)と一致する。
3. ブロックの関係にある書き手の反応は、フォロワーの応答の件数に含まれない。本人の応答には含まれる(ADR-0013 決定6)。
4. 閲覧を許されない利用者(承認待ち・非公開・ブロック)・存在しない日記・形式の不正な `:handle`/`:date` は、どれも同じ 404 で、本文にフィールドを含まない。

## 変えないエンドポイント(各ページが使う)

| エンドポイント | 使うページ | 備考 |
|---|---|---|
| `GET /users/:handle/diaries/:date/likes` | 「いいね」のページ | 011 のまま |
| `PUT /users/:handle/diaries/:date/like` | 各画面の ♡ | 011・020 のまま(応答 `LikeState`) |
| `GET/POST /users/:handle/diaries/:date/comments`、`DELETE …/comments/:id` | コメントのページ | 011 のまま |
| `GET /feed?date=` | みんなの日記のページ | 013 のまま。セッションの本人のフォロー先だけ |
| `POST /me/diaries/:date/reactions/read` | 「いいね」・コメントのページ(本人) | 011 のまま。表示した ID だけを送る |
