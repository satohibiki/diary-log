# Export Format Contract: schemaVersion 7(057)

公開仕様 `docs/export-format.md` を、この内容で改訂する(T031)。6 までの節は「以前の形式」として残す。

## 変更点

- `schemaVersion` を `7` にする。
- `diaries[]` に `draft`(真偽)を加える。**すべての日記が必ず持つ**(公開済みは `false`)。
- `draft: true` の日記(下書き)では、次を許す。
  - `body` が空文字(`""`)。上限(`picture`・`text` は 400、`line` は 50。書記素単位)と、`line` の改行の禁止は公開済みと同じ
  - `weather` のキーがない(すべてのスタイル)
  - `style` が `picture` でも `image` のキーがない(画像なし)
  - ただし、画像・空白以外の文章・天気・タグのどれもない下書きは不正
- `draft: false` の日記の規則は 6 と同じ。

```json
{
  "schemaVersion": 7,
  "exportedAt": "2026-12-31T09:00:00.000Z",
  "coverDecorations": [],
  "backCoverDecorations": [],
  "diaries": [
    { "date": "2026-12-01", "style": "picture", "body": "こうえんで あそびました。", "weather": "sunny", "image": "images/2026-12-01.webp", "favorite": true, "tags": ["公園"], "draft": false },
    { "date": "2026-12-30", "style": "picture", "body": "", "favorite": false, "tags": ["旅行"], "draft": true },
    { "date": "2026-12-31", "style": "text", "body": "かきかけ", "favorite": false, "tags": [], "draft": true }
  ]
}
```

| 項目 | 型 | 説明 |
|---|---|---|
| `diaries[].draft` | 真偽 | 下書きなら `true`、公開済みなら `false`。すべての日記が必ず持つ |

下書きにした日時・公開した日時は含みません(保存していません)。

## インポート

- 受け付ける版: 1〜7。
- 1〜6: すべての日記を公開済みとして取り込む(`draft` を見ない。6 までのファイルに `draft` があっても無視する)。
- 7:
  - `draft` が `true` / `false` でない(ない・文字列・数値・`null`)日記は取り込まず、日付と理由「下書きの状態が不正です」を示す。
  - `draft: true` の日記は、下書きの規則(上の「変更点」)で確かめ、満たさなければ取り込まず、日付と理由「下書きの内容が不正です」を示す。
  - 不正な日記があっても、ほかの日記の取り込みは続ける(既存の `favorite`・`tags` と同じ扱い。自動で直さない)。
  - 取り込みは作成の要求(`POST /me/diaries`)に `draft='true'` / `'false'` を加えて送る。サーバーも同じ規則で検証する。
- その日付に既に日記がある場合の扱いは、今と同じ(取り込まずに示す)。
- 版を上げた理由: 6 にだけ対応する古いインポーターが、下書きを公開済みとして取り込まないようにするため(research.md §11)。
