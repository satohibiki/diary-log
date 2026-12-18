# API Contract: 表紙の飾り(035)

すべて `/api/v1` の下。認証(`requireAuth('full')`)・Origin の検証・セキュリティヘッダー・`Cache-Control: no-store`・エラーの形(`application/problem+json`)は既存のとおり。`CoverDecoration` の規則は [data-model.md §1](../data-model.md)。

## GET /me/cover(新規)

本人の表紙の飾りを返す。編集画面とインポートが使う。

### 応答 200

```json
{ "decorations": [ { "kind": "text", "text": "2027年の日記", "x": 0.5, "y": 0.3, "size": 0.12 } ] }
```

- 飾りがなければ `{ "decorations": [] }`。
- `:handle` を受け取らない。他の人の飾りを読む経路ではない。

### エラー

| 状態 | 条件 |
|---|---|
| 401 | 未ログイン・`full` でないセッション |
| 500 | 保存された暗号文を解釈できない(内容をログ・応答に含めない) |

## PUT /me/cover(新規)

本人の表紙の飾りの集まり全体を置き換える(FR-014、FR-020)。0 個は行を削除する(「すべての飾りを消す」FR-008)。

### 要求

- `Content-Type: application/json`、本文は最大 64 KiB(`bodyLimit`。超えたら 422 `field: 'decorations'`, `code: 'too_large'`)。

```json
{ "decorations": [ { "kind": "emoji", "text": "🌸", "x": 0.8, "y": 0.15, "size": 0.2 } ] }
```

- 本文は `{ decorations }` だけを持つ strict なオブジェクト。配列の順番が重なり順。

### 応答 200

保存した集まり(要求と同じ値。サーバーは丸め・補正をしない)。

```json
{ "decorations": [ { "kind": "emoji", "text": "🌸", "x": 0.8, "y": 0.15, "size": 0.2 } ] }
```

### エラー

| 状態 | 条件 | `fieldErrors` |
|---|---|---|
| 422 | 本文が JSON でない・オブジェクトでない・`decorations` がない・未知のキー | `[{ field: 'decorations', code: 'invalid' }]` |
| 422 | 21 個以上 | `[{ field: 'decorations', code: 'too_many' }]` |
| 422 | 個々の飾りの違反 | `[{ field: 'decorations.<i>.<key>', code: <data-model.md §1 のコード> }]` |
| 422 | 本文が 64 KiB を超える | `[{ field: 'decorations', code: 'too_large' }]` |
| 401 | 未ログイン | |

- 422 の応答・ログに、飾りの値を含めない(欄の名前とコードだけ。FR-026)。
- 1つでも違反があれば何も保存しない(黙って一部を保存・補正しない。憲章 VIII)。
- 同時の保存は、後の保存が残る(`INSERT … ON CONFLICT (user_id) DO UPDATE`。spec Edge Cases)。

### 書き込みの経路がないこと(FR-002)

`PUT`・`POST`・`DELETE` の `/users/:handle/cover` などの、他の人を対象にする書き込みの経路は作らない。存在しない経路として 404 になることを統合テストで確かめる。

## GET /users/:handle/notebook(変更)

027 の `specs/027-notebook-covers/contracts/api.md` の応答に `coverDecorations` を加える。クエリ・読み方・閲覧条件・エラー・トランザクションは変えない。

### 応答 200(すべての読み方)

```json
{
  "items": [ /* ListedDiary(既存) */ ],
  "hasOlder": false,
  "hasNewer": true,
  "latestDate": "2026-01-05",
  "coverDecorations": [ { "kind": "text", "text": "2027年の日記", "x": 0.5, "y": 0.3, "size": 0.12 } ]
}
```

- `coverDecorations`: 所有者の表紙の飾り。飾りがなければ `[]`。閲覧できる日記が0件でも、所有者を閲覧できれば返す(本人の0件のノートの表紙。029)。
- `items`・`latestDate` と同じ読み取り専用のトランザクションで、`cover_decorations` を `users` と結合し、同じ `where`(`users.id = owner` かつ `viewableOwnerCondition(viewer)`)で読む。
- 閲覧できない(承認前・非公開・ブロック・存在しない)場合は、今と同じ 404。**飾りを読む前に返る**。404 の状態・本文・ヘッダーは、所有者の飾りの有無で変わらない(FR-029、SC-006)。

## GET /feed/notebooks(変更)

023・027 の応答の各表紙に `coverDecorations` を加える。範囲(`feedOwnerCondition`)・並び・カーソル・件数は変えない。

```json
{
  "items": [
    { "author": { "handle": "alice", "nickname": "アリス", "hasAvatar": false }, "latestDate": "2026-12-01", "coverDecorations": [] }
  ],
  "nextCursor": null
}
```

- ページの所有者の ID を得たあと、同じ読み取り専用のトランザクション(`repeatable read`)で、`cover_decorations` を `users` と結合し、`feedOwnerCondition(viewer)` かつ `users.id IN (ページの所有者)` で1回だけ読む。
- 一覧に載らない人(閲覧できない人・本人)の飾りは、応答のどこにも含まれない。

## 変えない経路

`GET /users/:handle`、`GET /users/:handle/diaries`、`GET /feed`、検索、日記の単体、反応、共有、カレンダーは、飾りを含めない(表紙を表示しない経路に流さない)。統合テストで、飾りを保存した利用者のこれらの応答に飾りの文字が含まれないことを確かめる。

## GET /me/export(変更)

manifest を schemaVersion 5 にし、最上位に `coverDecorations` を加える。[contracts/export-format.md](./export-format.md)。

## DELETE /me(変えない)

`users` の削除で `cover_decorations` の行も `ON DELETE CASCADE` で消える(FR-025)。統合テストで、退会後に行が残らないことを確かめる。
