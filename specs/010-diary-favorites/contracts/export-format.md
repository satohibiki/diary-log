# エクスポート形式の変更: schemaVersion 3

公開仕様 `docs/export-format.md` を、この内容で schemaVersion 3 に改訂する(以前の 2・1 の節は残す)。

## manifest.json

```json
{
  "schemaVersion": 3,
  "exportedAt": "2026-12-06T09:00:00.000Z",
  "diaries": [
    { "date": "2026-12-01", "style": "picture", "body": "こうえんで あそびました。", "weather": "sunny", "image": "images/2026-12-01.webp", "favorite": true },
    { "date": "2026-12-02", "style": "text", "body": "きょうは としょかんへ いきました。", "weather": "cloudy", "favorite": false },
    { "date": "2026-12-04", "style": "line", "body": "ねむい いちにち。", "favorite": false }
  ]
}
```

| 項目 | 型 | 説明 |
|---|---|---|
| `schemaVersion` | 数値 | `3` |
| `diaries[].favorite` | 真偽 | **追加**。お気に入りなら `true`、そうでなければ `false`。すべての日記が必ず持つ |

ほかの項目(`date`、`style`、`body`、`weather`、`image`)の規則は schemaVersion 2 と同じ。お気に入りの登録日時・件数は含めない(保存していない)。

## インポート

- `schemaVersion` が `1`、`2`、`3` のファイルを取り込める。それ以外は何も取り込まない。
- **schemaVersion 1・2**: すべての日記をお気に入りでない状態で取り込む(FR-010、US5-2)。
- **schemaVersion 3**: schemaVersion 2 の検証に加えて、`favorite` を日記ごとに確かめる。次の日記は取り込まず、日付と理由を結果に表示し、残りの日記の取り込みを続ける(US5-3)。

  | 条件 | 表示する理由 |
  |---|---|
  | `favorite` がない、または `true` / `false` 以外(`"true"`、`1`、`null` を含む) | お気に入りの値が正しくありません |

- 取り込みは作成 API(`POST /api/v1/me/diaries`)に `favorite`(`true` / `false`)を加えて1件ずつ行う。お気に入りの付与を別の要求に分けない。
- 同じ日付の日記が既にある場合は、上書きせずスキップする(既存)。既存の日記のお気に入りの状態も変えない。

## 理由

`favorite` を schemaVersion 2 に足すと、2 だけに対応する古いインポーターが `favorite` を黙って捨てて取り込むため、バージョンを上げる(research.md §9)。
