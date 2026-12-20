# Contract: API(038 の追加分)

ベースは `/api/v1`。認証・エラーの形(problem+json)は既存のまま。035 contracts/api.md を前提とし、変わる部分だけを書く。

## GET /me/back-cover(新規)

本人の裏表紙の飾りを返す。`requireAuth('full')`。

### 応答 200

```json
{ "decorations": [ { "kind": "emoji", "text": "🌙", "x": 0.7, "y": 0.8, "size": 0.2 } ] }
```

- 飾りがなければ `{ "decorations": [] }`。表紙の飾りは含めない。

### エラー

`GET /me/cover` と同じ(401、保存された暗号文が不正なら 500。500 の本文に飾りの内容を含めない)。

## PUT /me/back-cover(新規)

本人の裏表紙の飾りの集まり全体を置き換える。`requireAuth('full')`。

### 要求

```json
{ "decorations": [ /* 0〜20 個の CoverDecoration */ ] }
```

- 本文の上限 64 KiB、strict な `{ decorations }`、`coverDecorationsSchema` で検証する。`PUT /me/cover` と同じ定義を使う(FR-002)。
- 0 個は裏表紙の飾りの削除(「すべての飾りを消す」)。表紙の飾りは変えない(FR-003)。

### 応答 200

`{ "decorations": [...] }`(保存した値)。

### エラー

`PUT /me/cover` と同じ(422 の `fieldErrors` は欄の名前とコードだけ。`too_large`・`invalid`・`empty`・`too_long`・`invalid_char`・`not_single_emoji`・`out_of_range`・`too_many`)。422 のとき何も保存しない。

### 書き込みの経路がないこと(FR-005)

`PUT`・`POST`・`DELETE /users/:handle/back-cover` は存在しない(404)。他人の裏表紙の飾りを変える経路はない。

## GET /me/cover・PUT /me/cover(変えない)

要求・応答・エラーは 035 のまま。表紙の飾りだけを読み書きし、裏表紙の飾りに触れない(FR-003)。

## GET /users/:handle/notebook(変更)

### 応答 200(すべての読み方)

```json
{
  "items": [ ... ],
  "hasOlder": false,
  "hasNewer": false,
  "latestDate": "2026-12-19",
  "coverDecorations": [ ... ],
  "backCoverDecorations": [ { "kind": "text", "text": "おしまい", "x": 0.5, "y": 0.5, "size": 0.12 } ]
}
```

- `backCoverDecorations` を加える(後方互換の追加)。持ち主の裏表紙の飾り。なければ `[]`。
- 最新・`date`・`before`・`after` のすべての読み方で、`items` と同じトランザクション・同じ閲覧条件で読む。
- 閲覧できない人(未承認・非公開・ブロック・フォロー解除・存在しない利用者)には今と同じ 404。404 は飾りを読む前に返り、状態・本文・長さは裏表紙の飾りの有無で変わらない(FR-018)。
- 保存された裏表紙の暗号文が不正なら、応答全体を失敗にする(飾りのない裏表紙として返さない。憲章 VIII)。

## GET /feed/notebooks(変えない)

`NotebookCover` は `author`・`latestDate`・`coverDecorations` のまま。裏表紙の飾りは読まず、含めない(FR-011)。

## 変えない経路

プロフィール・日記の一覧・検索・カレンダー・共有の応答に、裏表紙の飾りを含めない(plan T2)。

## GET /me/export(変更)

manifest を schemaVersion 6 にし、`backCoverDecorations` を含める([export-format.md](./export-format.md))。

## DELETE /me(変えない)

`cover_decorations` の `ON DELETE CASCADE` により、表紙・裏表紙の両方の行が削除される(FR-016)。
