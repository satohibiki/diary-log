# Contract: エクスポート形式 schemaVersion 6(038 の改訂分)

公開仕様 `docs/export-format.md` を、この内容で schemaVersion 6 に改訂する。schemaVersion 5 の節は「以前の形式」として残す。日記(`diaries`)と表紙の飾り(`coverDecorations`)の項目・規則・インポートの扱いは schemaVersion 5 と同じ。

## manifest.json(追加分)

```json
{
  "schemaVersion": 6,
  "exportedAt": "2026-12-20T09:00:00.000Z",
  "coverDecorations": [
    { "kind": "text", "text": "2027年の日記", "x": 0.5, "y": 0.3, "size": 0.12 }
  ],
  "backCoverDecorations": [
    { "kind": "text", "text": "おしまい", "x": 0.5, "y": 0.5, "size": 0.12 },
    { "kind": "emoji", "text": "🌙", "x": 0.7, "y": 0.8, "size": 0.2 }
  ],
  "diaries": [ /* schemaVersion 5 と同じ */ ]
}
```

| 項目 | 型 | 説明 |
|---|---|---|
| `schemaVersion` | 数値 | `6` |
| `backCoverDecorations` | 配列 | ノートの裏表紙の飾り。0〜20 個。必ず持つ(飾りがなければ `[]`)。配列の順番が重なり順(先頭が最も奥、末尾が最も手前) |
| `backCoverDecorations[]` の各項目 | — | `coverDecorations[]` と同じ5つの項目・同じ規則(`kind`・`text`・`x`・`y`・`size`)。`x`・`y`・`size` は裏表紙の幅・高さに対する割合 |

`coverDecorations`(表紙)と `backCoverDecorations`(裏表紙)は別の項目で、取り違えない(SC-008)。

## インポート(追加分)

- `schemaVersion` が `1`〜`6` のファイルを取り込める。それ以外は何も取り込まない(対応していない版の例は `7`)。
- **schemaVersion 1〜4**: 表紙・裏表紙の飾りを取り込まない。保存済みの飾りも変えない。
- **schemaVersion 5**: 表紙の飾りは 035 のとおり。裏表紙の飾りは取り込まず、保存済みの裏表紙の飾りも変えない(FR-015 の「裏表紙の飾りを含まない既存の形式」)。
- **schemaVersion 6**: 表紙の飾り(schemaVersion 5 と同じ扱い)→ 裏表紙の飾り → 日記の順に取り込む。どれかの失敗は、他の取り込みを止めない。

  裏表紙の飾りの扱いは、schemaVersion 5 の表紙の飾りの表(035 contracts/export-format.md)と同じ条件で、表示する理由の「表紙の飾り」を「裏表紙の飾り」に替える。

  | 条件 | 扱い | 表示する理由 |
  |---|---|---|
  | `backCoverDecorations` がない、配列でない | 裏表紙の飾りをすべて取り込まない | 裏表紙の飾りの形式が正しくありません |
  | 21 個以上 | 裏表紙の飾りをすべて取り込まない | 裏表紙の飾りが多すぎます(20 個まで) |
  | 飾りごとの違反(種類・文字・絵文字・位置・大きさ) | その飾りを取り込まない | 表紙の飾りと同じ理由の文言 |

  - 取り込まない飾りは、「裏表紙の飾り N 番目」(1 から数える)と理由を結果に表示する。自動で直さない。
  - 残りの飾りは、順番(重なり順)を保って取り込む。
  - 取り込む飾りが1つ以上あり、すでに裏表紙の飾りを保存している場合は、**上書きせずに**飛ばし、「裏表紙の飾りはすでにあるため取り込みませんでした」と表示する。
  - 裏表紙の飾りは1回の要求(`PUT /api/v1/me/back-cover`)でまとめて保存する。サーバーも同じ規則で再検証する。
