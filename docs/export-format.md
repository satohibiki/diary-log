# エクスポート形式(schemaVersion 3)

プロフィール画面の「すべての絵日記をエクスポート」で取得できる ZIP ファイルの公開仕様です。憲章の原則 IV
に基づき、利用者がいつでも自分のデータを持ち出し、同じ形式から取り込めるようにします。

schemaVersion 3 で、日記ごとのお気に入りの印(`favorite`)を加えました(010)。schemaVersion 2 で、日記の
スタイル(絵日記・テキスト日記・1行日記)を加えました(008)。以前の形式は最後の節に残しています。
schemaVersion 1・2 のファイルも取り込めます。

## ファイル構成

```text
diary-export-YYYYMMDD.zip
├── manifest.json
└── images/
    └── 2026-12-01.webp
```

`images/` には、絵日記の画像だけが入ります。テキスト日記と1行日記は画像を持ちません。

## manifest.json

```json
{
  "schemaVersion": 3,
  "exportedAt": "2026-12-06T09:00:00.000Z",
  "diaries": [
    { "date": "2026-12-01", "style": "picture", "body": "こうえんで あそびました。", "weather": "sunny", "image": "images/2026-12-01.webp", "favorite": true },
    { "date": "2026-12-02", "style": "text", "body": "きょうは としょかんへ いきました。", "weather": "cloudy", "favorite": false },
    { "date": "2026-12-03", "style": "line", "body": "はれ。さんぽした。", "weather": "sunny", "favorite": false },
    { "date": "2026-12-04", "style": "line", "body": "ねむい いちにち。", "favorite": false }
  ]
}
```

| 項目 | 型 | 説明 |
|---|---|---|
| `schemaVersion` | 数値 | 形式のバージョン。現在は `3` |
| `exportedAt` | 文字列 | エクスポートした日時(ISO 8601、UTC) |
| `diaries` | 配列 | 日記。日付の古い順 |
| `diaries[].date` | 文字列 | 日付(`YYYY-MM-DD`) |
| `diaries[].style` | 文字列 | `picture`(絵日記)、`text`(テキスト日記)、`line`(1行日記) |
| `diaries[].body` | 文字列 | 文章(書記素単位)。`picture` と `text` は 1〜400文字。`line` は 1〜50文字で、改行(`\n`・`\r`)を含まない |
| `diaries[].weather` | 文字列 | `sunny`(晴れ)、`cloudy`(くもり)、`rainy`(雨)、`snowy`(雪)。`picture` と `text` は必須。`line` は任意で、天気がない場合はキー自体を持たない(`null` は使わない) |
| `diaries[].image` | 文字列 | `picture` のときだけ持つ。ZIP 内の画像のパス(`images/<日付>.webp`) |
| `diaries[].favorite` | 真偽 | お気に入りなら `true`、そうでなければ `false`。すべての日記が必ず持つ |

お気に入りの登録日時・件数は含みません(保存していません)。

画像は WebP 形式で、位置情報などのメタデータは含みません。プロフィールやフォロー関係は含みません。

## インポート

- 画面上で ZIP を展開し、通常の作成と同じ検証(サーバー側を含む)を通して1件ずつ取り込みます。
- 同じ日付の日記が既にある場合は、スタイルにかかわらず上書きせずスキップし、件数を表示します。
- `schemaVersion` が `1`、`2`、`3` のファイルを取り込めます。それ以外は何も取り込みません。
- `manifest.json` の構造(`diaries` が配列でない、`date` が正しい日付でない、`image` のパスが
  `images/<名前>.webp` の形でない、日記が 20,000 件を超えるなど)が正しくない場合は、何も取り込みません。
- **schemaVersion 1**: 各日記を絵日記(`style: "picture"`)として取り込みます。項目の規則は以前と同じです
  (画像・天気が必須)。
- **schemaVersion 2**: 各日記をスタイルごとの規則で確かめてから取り込みます。すべての日記をお気に入りで
  ない状態で取り込みます。次の日記は取り込まず、日付と理由を結果に表示し、残りの日記の取り込みを続けます。
- **schemaVersion 3**: schemaVersion 2 と同じ確かめに加えて、`favorite` を日記ごとに確かめます。
  `favorite` がない、または `true` / `false` 以外(`"true"`、`1`、`null` を含む)の日記は取り込まず、
  理由「お気に入りの値が正しくありません」を表示して、残りの日記の取り込みを続けます。

  schemaVersion 2 の確かめで取り込まれない日記の理由は次のとおりです。

  | 条件 | 表示する理由 |
  |---|---|
  | `style` が未知の値 | 日記のスタイルが不明です |
  | `picture` で `image` がない、または ZIP に画像がない | 画像がありません |
  | `text` / `line` で `image` がある | このスタイルの日記に画像は含められません |
  | `picture` / `text` で `weather` がない | 天気がありません |
  | `weather` が上の4つ以外の値(`null` を含む) | 天気の値が正しくありません |
  | `line` の `body` に改行がある | 1行日記の文章に改行があります |
  | 文章が空、または上限を超える | 文章が空か、長すぎます |

- お気に入りの印は、日記を作る要求と同じ要求で送ります(別の要求に分けません)。同じ日付の日記が既にあって
  スキップした場合は、既存の日記のお気に入りの状態も変えません。
- 画像は取り込み時に再エンコードされるため、元のファイルとバイト単位では一致しません。

## schemaVersion 2(以前の形式)

010 より前のエクスポートの形式です。`favorite` を持たないほかは、上の schemaVersion 3 と同じです
(`schemaVersion` は `2`)。取り込むと、すべてお気に入りでない日記になります。`favorite` を加えると
`favorite` を知らない古いインポーターがお気に入りを黙って捨ててしまうため、バージョンを `3` に上げました。

## schemaVersion 1(以前の形式)

008 より前のエクスポートの形式です。すべての日記が絵日記で、`style` を持ちません。

```json
{
  "schemaVersion": 1,
  "exportedAt": "2026-11-07T09:00:00.000Z",
  "diaries": [
    {
      "date": "2026-11-01",
      "body": "きょうは こうえんで あそびました。",
      "weather": "sunny",
      "image": "images/2026-11-01.webp"
    }
  ]
}
```

| 項目 | 型 | 説明 |
|---|---|---|
| `schemaVersion` | 数値 | `1` |
| `exportedAt` | 文字列 | エクスポートした日時(ISO 8601、UTC) |
| `diaries[].date` | 文字列 | 日付(`YYYY-MM-DD`) |
| `diaries[].body` | 文字列 | 文章(1〜400文字、書記素単位) |
| `diaries[].weather` | 文字列 | `sunny`、`cloudy`、`rainy`、`snowy` |
| `diaries[].image` | 文字列 | ZIP 内の画像のパス(`images/<日付>.webp`) |

取り込むと、すべて絵日記になります。
