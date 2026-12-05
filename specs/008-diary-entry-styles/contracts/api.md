# API の変更: 日記スタイル

既存の契約(`specs/001-picture-diary-service/contracts/openapi.yaml`、006 `contracts/api.md`)からの差分だけを記す。認証(`requireAuth('full')`)、レート制限、`no-store`、エラーの形(Problem)は変えない。

## POST /api/v1/me/diaries(作成)

`multipart/form-data`

| 項目 | picture | text | line | 説明 |
|---|---|---|---|---|
| `style` | 必須 | 必須 | 必須 | `picture` / `text` / `line`。**追加** |
| `date` | 必須 | 必須 | 必須 | 変更なし(未来は拒否) |
| `body` | 1〜400 | 1〜400 | 1〜50、改行なし | 書記素で数える |
| `weather` | 必須 | 必須 | 任意 | 省略、または空文字で「なし」 |
| `image` | 必須 | 送ってはならない | 送ってはならない | JPEG / PNG / WebP、10MB まで(変更なし) |

- 201: `Diary`(下記)
- 409 `diary-exists`: スタイルにかかわらず、その日付の日記がある(FR-010)
- 422: 項目ごとのエラー(data-model.md の「検証のエラーコード」)。`text` / `line` で `image` を送った場合は、画像を処理せずに `image` / `not_allowed`
- 413 / 415: 変更なし(画像を送ってよいスタイルのみ該当)

## PUT /api/v1/me/diaries/:date(編集)

| 項目 | 必須 | 説明 |
|---|---|---|
| `style` | 必須 | 変更後のスタイル。**追加** |
| `body` / `weather` | 作成と同じ規則 | 変更後のスタイルの規則で検証する(FR-015) |
| `image` | 条件付き | `picture` へ他のスタイルから変える場合は必須。`picture` のままなら省略で既存の画像を使う(従来どおり)。`text` / `line` では送ってはならない |
| `discardImage` | 条件付き | 保存済みの `picture` を `text` / `line` へ変える場合に `true` が必須。**追加** |

- 200: `Diary`
- 404: 日記がない(変更なし)
- 422: `image` / `required`(`text`・`line` → `picture` で画像なし)、`image` / `not_allowed`、`image` / `discard_required`(`picture` → `text`・`line` で `discardImage=true` なし)、そのほか項目のエラー
- 422 のときは、保存済みの日記(画像を含む)を変えない
- `discardImage=true` で `picture` → `text` / `line` に変えた場合、同じ更新で `image_enc` を `NULL` にする。以後、画像のエンドポイントは 404、エクスポートに画像は含まれない(US5-3)
- `discardImage=true` を、画像の削除を伴わない更新で送っても無視する(エラーにしない。値を保存しない)

## Diary(応答)

```json
{ "date": "2026-12-05", "style": "line", "body": "きょうは はれ。", "weather": null, "imageUrl": null,
  "author": { "handle": "alice", "nickname": "ありす", "hasAvatar": false } }
```

| 項目 | 型 | 説明 |
|---|---|---|
| `style` | `picture` \| `text` \| `line` | **追加**。旧形式の日記は `picture` |
| `weather` | Weather \| null | `line` で天気がないときだけ `null` |
| `imageUrl` | string \| null | `picture` 以外は `null` |

対象: `POST /me/diaries`、`PUT /me/diaries/:date`、`GET /users/:handle/diaries/:date`、`GET /feed`、`GET /users/:handle/diaries`。

## 画像のエンドポイント

- `GET /api/v1/users/:handle/diaries/:date/image`(閲覧用)と `GET /api/v1/me/diaries/:date/image`(006 の共有用)は、日記が `text` / `line`(`image_enc` が `NULL`)の場合、日記がない場合と同じ本文の 404 を返す。

## 変更しないもの

- `GET /api/v1/me/diaries?month=YYYY-MM`(カレンダー): 日付だけを返す。スタイルを含めない(FR-012)。
- `DELETE /api/v1/me/diaries/:date`、退会: 変更なし。
- `GET /api/v1/me/export`: 形式の変更は [export-format.md](./export-format.md)。
