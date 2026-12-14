# API Contract: ノートのページ(027 の追加分)

023 の `specs/023-feed-notebook-flip/contracts/api.md` の `GET /api/v1/users/:handle/notebook` に、クエリ `start` と応答の `latestDate` を加える。それ以外(認証、`:handle` の解決、閲覧条件、`date`・`before`・`after`・`limit` の読み方、エラー、`Cache-Control: no-store`、読み取り専用の `repeatable read` のトランザクション)は変えない。

`GET /api/v1/feed/notebooks` は変えない(表紙の一覧の範囲・並び・項目は 023 のまま。FR-009)。

## GET /api/v1/users/:handle/notebook(変更)

### クエリ(追加分)

| 名前 | 型 | 既定 | 検証 |
|---|---|---|---|
| `start` | 文字列 | なし | `oldest` だけ(`z.literal('oldest')`)。それ以外は 422(`field: 'start'`, `code: 'invalid'`) |

- 読み始めの指定 `date`・`before`・`after`・`start` は同時に1つまで。2つ以上、または同じキーの複数指定(`start` を含む)は 422(`field: 'query'`, `code: 'invalid'`)。検証は今と同じく所有者の判定(404)より先に行う。

### 読み方(追加分)

| 指定 | `items`(常に日付の古い順) |
|---|---|
| `start=oldest` | 最も古い日記から最大 `limit` 件 |

- `start=oldest` の `hasOlder` は常に `false`。`hasNewer` は、返した最後の日記より新しい閲覧できる日記があるか。`items` が空なら `false`。

### 応答 200(すべての読み方)

```json
{
  "items": [ /* ListedDiary(既存) */ ],
  "hasOlder": false,
  "hasNewer": true,
  "latestDate": "2026-01-05"
}
```

- `latestDate`: 閲覧者が閲覧できる(既存の `viewableOwnerCondition` を満たす)その人の日記のうち、最新の `diary_date`。閲覧できる日記が0件なら `null`。`items` と同じトランザクションで、同じ `where` を使って読む。
  - 他人のノート: 公開の日記だけが対象(非公開の日記の日付は含めない)。
  - 本人のノート: 本人のすべての日記が対象。
- 件数の合計・日付の一覧は、今と同じく返さない(FR-026)。

### 例

| 要求 | 応答(B の日記: 1/1・1/2・1/3 が公開、1/4 が非公開。閲覧者は承認済みのフォロワー) |
|---|---|
| `?start=oldest&limit=2` | `items`: 1/1・1/2、`hasOlder: false`、`hasNewer: true`、`latestDate: "2026-01-03"` |
| `?limit=10` | `items`: 1/1〜1/3、`hasOlder: false`、`hasNewer: false`、`latestDate: "2026-01-03"` |
| `?before=2026-01-01` | `items`: []、`hasOlder: false`、`hasNewer: false`、`latestDate: "2026-01-03"` |
| `?start=oldest&date=2026-01-02` | 422 |
| `?start=newest` | 422 |
| (B の日記が0件) | `{ "items": [], "hasOlder": false, "hasNewer": false, "latestDate": null }` |

### エラー(変更なし。`start` の分を追加)

| 状態 | 条件 |
|---|---|
| 401 | ログインしていない(既存) |
| 404 | 023 のとおり(所有者を閲覧できない、`date` が不正・その日記がない。すべて同じ本文) |
| 422 | `before`・`after`・`limit`・`start` が不正、読み始めの指定が2つ以上、同じキーの複数指定 |

## 共有の型(`packages/shared/src/api.ts`)

```ts
/** 023: ノートのページのまとまり。items は日付の古い順。027: latestDate は表紙のラベル用(閲覧できる日記の最新。0件なら null) */
export type NotebookSlice = { items: ListedDiary[]; hasOlder: boolean; hasNewer: boolean; latestDate: string | null };
```

## 変えないエンドポイント

- `GET /api/v1/feed/notebooks`、`GET /api/v1/users/:handle`(相手の見出し・ノートの表紙のニックネームとプロフィール画像)、プロフィール画像の取得(既存の `avatarPath`)、いいね・コメント・お気に入りの各エンドポイント。
