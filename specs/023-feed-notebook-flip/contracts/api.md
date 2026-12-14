# API Contract: ノートの表紙とページ

すべて `/api/v1` の下。ログイン(`requireAuth('full')`)が必要。応答は既存の `apiGuard` により `Cache-Control: no-store`。エラーは既存の Problem(`application/problem+json`)の形。

## GET /api/v1/feed/notebooks(新規)

みんなの日記の表紙の一覧(FR-001、FR-001a、FR-002)。

### クエリ

| 名前 | 型 | 既定 | 検証 |
|---|---|---|---|
| `limit` | 整数 | 20 | 1〜50(既存の `querySchema` と同じ) |
| `cursor` | 文字列 | なし | 200 文字以内。復号した値が `YYYY-MM-DD|<handle>` で、日付は `diaryDateSchema`、ID は `handleSchema` を満たす。満たさなければ 422(`field: 'cursor'`, `code: 'invalid'`) |

未知のクエリは無視する(既存の一覧と同じ)。

### 応答 200

```json
{
  "items": [
    { "author": { "handle": "c_san", "nickname": "C", "hasAvatar": true }, "latestDate": "2026-01-05" },
    { "author": { "handle": "b_san", "nickname": "B", "hasAvatar": false }, "latestDate": "2026-01-03" }
  ],
  "nextCursor": null
}
```

- 対象: `feedOwnerCondition(viewerId)` を満たし(承認済みでフォロー、公開、どちらの向きにもブロックなし、本人以外。退会した利用者は行がない)、日記が1件以上ある利用者。
- `latestDate`: その利用者の日記のうち最新の `diary_date`。
- 並び: `latestDate` の降順、同じ日付は `author.handle` の昇順。
- 各項目のキーは `author` と `latestDate` だけ。件数・日付の一覧・本文・絵・タグ・反応を含めない(FR-001a、FR-002)。
- `nextCursor`: 続きがあるとき、最後の項目の `latestDate|handle` の base64url。なければ `null`。
- 読める表紙がないときは `{ "items": [], "nextCursor": null }`。

### エラー

| 状態 | 条件 |
|---|---|
| 401 | ログインしていない、または段階認証が済んでいない(既存) |
| 422 | `limit`・`cursor` が不正 |

## GET /api/v1/users/:handle/notebook(新規)

> ※ 027 で、クエリ `start=oldest` と応答の `latestDate` を加えた(`specs/027-notebook-covers/contracts/api.md`)。

1人のノートのページ(FR-004〜FR-006、FR-013、FR-016、FR-017)。

### パスとクエリ

| 名前 | 型 | 既定 | 検証 |
|---|---|---|---|
| `:handle` | 文字列 | — | `handleSchema`。満たさない・存在しない・ブロックの関係にある → 404(既存の `resolveVisibleUser`) |
| `date` | `YYYY-MM-DD` | なし | `diaryDateSchema`。**満たさない値は 404**(422 にしない。存在しない日付と区別しない。FR-017) |
| `before` | `YYYY-MM-DD` | なし | `diaryDateSchema`。満たさなければ 422(`field: 'before'`, `code: 'invalid'`) |
| `after` | `YYYY-MM-DD` | なし | `diaryDateSchema`。満たさなければ 422(`field: 'after'`, `code: 'invalid'`) |
| `limit` | 整数 | 10 | 1〜50。満たさなければ 422 |

- `date`・`before`・`after` は同時に1つまで。2つ以上、または同じキーの複数指定は 422(`field: 'query'`, `code: 'invalid'`)。
- 未知のクエリは無視する。

### 読み方

| 指定 | `items`(常に日付の古い順) |
|---|---|
| なし | 最新から `limit` 件 |
| `date=D` | D より古い最大 `limit` 件 + D の日記 + D より新しい最大 `limit` 件。D の日記がなければ 404 |
| `before=D` | D より古い日記のうち、新しい側から最大 `limit` 件(D の日記の有無は問わない) |
| `after=D` | D より新しい日記のうち、古い側から最大 `limit` 件(D の日記の有無は問わない) |

### 応答 200

```json
{
  "items": [ /* ListedDiary(既存の型。liked・canLike・likeCount・commentCount を含む) */ ],
  "hasOlder": true,
  "hasNewer": false
}
```

- `hasOlder`: `items` の最も古い日記より古い、閲覧できる日記があるか。`items` が空なら `false`。
- `hasNewer`: `items` の最も新しい日記より新しい、閲覧できる日記があるか。`items` が空なら `false`。
- 閲覧者本人の日記は `liked: false`・`canLike: false`(既存の `toListedItems`)。
- 日記の行の取得、`hasOlder`/`hasNewer` の判定、いいね・件数は、1つの読み取り専用トランザクション(`repeatable read`)で同じ時点を見る。
- 閲覧できる所有者で日記が0件なら `{ "items": [], "hasOlder": false, "hasNewer": false }`(指定なしのとき)。
- 件数の合計・日付の一覧は返さない。

### エラー

| 状態 | 条件 | 本文 |
|---|---|---|
| 401 | ログインしていない(既存) | 既存 |
| 404 | `:handle` が不正・存在しない・ブロックの関係にある・閲覧できない(承認待ち・未申請・非公開)、`date` が不正・その日付の日記がない | **すべて同じ**(既存の `errors.notFound()`)。状態コード・本文・ヘッダーで理由を区別できない |
| 422 | `before`・`after`・`limit` が不正、指定が2つ以上 | 既存の検証エラー |

## 変えないエンドポイント(FR-022、research.md §4)

- `GET /api/v1/feed`(`date` の指定あり・なし): 変えない。日付の画面の「みんなの日記」の欄は `GET /feed?date=` を使い続ける。
- `GET /api/v1/me/calendar` の `followingDates`(013): 変えない。
- `GET /api/v1/users/:handle/diaries`: 変えない(画面からは使わなくなる)。
- `GET /api/v1/users/:handle`(相手の見出し): 変えない。
- いいね・コメント・お気に入り・タグ・閲覧画面の各エンドポイント: 変えない。

## 共有の型(`packages/shared/src/api.ts`)

```ts
/** 023: みんなの日記の表紙1冊。件数・日付の一覧・本文を持たない */
export type NotebookCover = { author: UserSummary; latestDate: string };
export type NotebookCoverPage = { items: NotebookCover[]; nextCursor: string | null };
/** 023: ノートのページのまとまり。items は日付の古い順 */
export type NotebookSlice = { items: ListedDiary[]; hasOlder: boolean; hasNewer: boolean };
```
