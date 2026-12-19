# Data Model: タグの付箋風の見た目と「+」ボタン(037)

## §1 保存するデータ

なし。DB の表・列、API の要求・応答、共有の型(`packages/shared`)、書きかけ(022 の一時保持)の形、エクスポート・インポートの形式は変えない。マイグレーションはない(憲章 II、IV)。

## §2 表示上の性質: 付箋の色の番号

| 項目 | 内容 |
|---|---|
| 名前 | 付箋の色の番号(`tagColor(tag)` の戻り値) |
| 型 | 整数 `0 ≤ n < TAG_COLOR_COUNT`(`TAG_COLOR_COUNT = 6`) |
| 求め方 | `fnv1a32(tagKey(tag)) % TAG_COLOR_COUNT`(research.md §2) |
| 規則 | `tagKey(a) === tagKey(b)` なら `tagColor(a) === tagColor(b)`。同じ入力には何度呼んでも同じ値 |
| 保存 | しない。描画のたびに計算し、DOM の `data-color` 属性に出すだけ |
| 番号と色 | 0 黄、1 桃、2 青、3 緑、4 橙、5 紫(値は `styles.css` の `--note-0`〜`--note-5`。research.md §3) |

## §3 画面の状態(`TagInput`)

022 の状態(`text`・`open`・`active`・`message`)を変えない。「+」は新しい状態を持たない。

| 操作 | 状態の変化 |
|---|---|
| 「+」を押す | `commitField()`: `value` に確定した語を加えて `onChange`、`text` を加えられなかった語以降に、`message` を結果に、`open` を false に。その後、入力欄にフォーカス |
| Enter(候補を選んでいない) | 「+」と同じ `commitField()` |
| 保存・検索時の `commit()` | 同じ `commitField()`。結果を返す |
