# エクスポート形式の改訂: schemaVersion 2

公開仕様 `docs/export-format.md` を、この内容で改訂する(tasks.md で実施)。根拠は research.md §16。

## manifest.json(schemaVersion 2)

```json
{
  "schemaVersion": 2,
  "exportedAt": "2026-12-05T09:00:00.000Z",
  "diaries": [
    { "date": "2026-12-01", "style": "picture", "body": "こうえんで あそびました。", "weather": "sunny", "image": "images/2026-12-01.webp" },
    { "date": "2026-12-02", "style": "text", "body": "きょうは としょかんへ いきました。", "weather": "cloudy" },
    { "date": "2026-12-03", "style": "line", "body": "はれ。さんぽした。", "weather": "sunny" },
    { "date": "2026-12-04", "style": "line", "body": "ねむい いちにち。" }
  ]
}
```

| 項目 | 型 | 説明 |
|---|---|---|
| `schemaVersion` | 数値 | `2` |
| `exportedAt` | 文字列 | 変更なし |
| `diaries[].date` | 文字列 | 変更なし |
| `diaries[].style` | 文字列 | **追加**。`picture`(絵日記)、`text`(テキスト日記)、`line`(1行日記) |
| `diaries[].body` | 文字列 | `picture` / `text` は 1〜400文字、`line` は 1〜50文字で改行(`\n`・`\r`)を含まない(書記素単位) |
| `diaries[].weather` | 文字列 | `picture` / `text` は必須。`line` は任意で、天気がない場合はキー自体を持たない |
| `diaries[].image` | 文字列 | `picture` のときだけ持つ。ZIP 内のパス(`images/<日付>.webp`) |

- ZIP 内の `images/` には、絵日記の画像だけが入る。
- 日付の古い順。プロフィールやフォロー関係を含まないことは変更なし。

## インポート

- `schemaVersion` が `1` または `2` のファイルを取り込める。それ以外は何も取り込まない(従来どおり)。
- **schemaVersion 1**: 各日記を `style: "picture"` として取り込む。項目の規則は従来どおり(画像・天気が必須)。
- **schemaVersion 2**: 各日記を、`style` ごとの規則で検証してから取り込む。次の日記は取り込まず、日付と理由を結果に表示し、残りの日記の取り込みは続ける。

  | 条件 | 表示する理由(例) |
  |---|---|
  | `style` が未知の値 | 「日記のスタイルが不明です」 |
  | `picture` で `image` がない、または ZIP に画像がない | 「画像がありません」 |
  | `text` / `line` で `image` がある | 「このスタイルの日記に画像は含められません」 |
  | `picture` / `text` で `weather` がない | 「天気がありません」 |
  | `line` の `body` に改行がある | 「1行日記の文章に改行があります」 |
  | 文章が空、または上限を超える | 「文章が空か、長すぎます」 |

- `manifest.json` の構造そのもの(`diaries` が配列でない、`date` が不正など)が不正な場合は、従来どおり何も取り込まない。
- 同じ日付の日記が既にある場合は、スタイルにかかわらず上書きせずスキップする(従来どおり)。
- 取り込みは通常の作成と同じ検証(サーバー側を含む)を通す。
