# Data Model: 「1枚の画像」の共有に、日記のタグを含める

**Feature**: `040-share-image-tags` | **Date**: 2026-12-21

**保存するデータはない。** サーバーの DDL・保存形式・API の応答・エクスポート形式・書きかけ(IndexedDB)は変えない。マイグレーションはない。ここで扱うのは、共有のたびにブラウザのメモリ上でだけ作り、共有の後に破棄する一時的な値(006 data-model.md の「共有用の内容」)の形である。

## 既存のデータ(読むだけ)

| 名前 | 出どころ | 040 での扱い |
|---|---|---|
| `Diary.tags: string[]`(022) | `GET /users/:handle/diaries/:date`・ノートのページの応答。自分の日記だけを共有できる(006 FR-002) | 「1枚の画像」の入力に写すだけ。変更・保存しない |
| `tagsSchema`・`tagKey`(022、`@diary/shared`) | 共有パッケージ | 描画前の検証(§2)と色の番号(037)に使う |
| `tagColor(tag)`(037、`apps/web/src/lib/tag-color.ts`) | Web | 付箋の色の番号(0〜5) |

## 共有の入力の型(`apps/web/src/features/share/share-content.ts`)

### ShareFields(既存・変えない)

「画像とテキスト」「テキスト」の入力。タグを型で締め出す(022 FR-025、040 FR-008)。

| 項目 | 型 | 備考 |
|---|---|---|
| `date` | `string` | `YYYY-MM-DD` |
| `weather` | `Weather \| null` | 天気のない1行日記は `null`(008) |
| `body` | `string` | |
| `author`・`imageUrl`・`favorite` | `never`(任意) | 渡せない(006 FR-008、010) |
| `tags` | `never`(任意) | **渡せない**(今のまま) |

### PageShareFields(040 で追加)

「1枚の画像」だけの入力。`Omit<ShareFields, 'tags'> & { tags: readonly string[] }`。

| 項目 | 型 | 備考 |
|---|---|---|
| `date`・`weather`・`body` | ShareFields と同じ | |
| `author`・`imageUrl`・`favorite` | `never`(任意) | ShareFields から引き継ぐ |
| `tags` | `readonly string[]` | **必須**。タグのない日記は `[]`。渡し忘れは型検査で落ちる(FR-001) |

- 検証(`assertShareableTags`): `tagsSchema` を満たし、かつ検証後の値が入力と同じ(正規化で変わらない)こと。満たさなければ描画しない(FR-006)。

### ShareSource(040 で追加。`ShareDialog.tsx` の内部)

| 項目 | 型 | 作り方 |
|---|---|---|
| `fields` | `ShareFields` | `fieldsOf(diary)`(今のまま) |
| `pageFields` | `PageShareFields` | `pageFieldsOf(diary)`: `{ date, weather, body, tags }` だけを写す |

形式ごとの `build(source, image)` は、「1枚の画像」だけが `pageFields` を、ほかは `fields` を使う。`Diary` そのものは `build` に渡さない。

## 付箋の配置(`layoutTags` の出力。純粋な値)

`layoutTags(tags, measure)` は、描画の前に付箋の位置と大きさを決める。Canvas に依存しない(`measure` は文字の幅を測る関数)。

### TagNote

| 項目 | 型 | 意味 |
|---|---|---|
| `lines` | `string[]` | 付箋に描く文字の行。通常は `['#' + tag]` の1行。外接の箱が欄の幅を超える場合だけ `wrapText` で複数行。つなぐと必ず `'#' + tag` |
| `color` | `number` | `tagColor(tag)`(0〜5) |
| `rotation` | `number` | 度。並びの位置 `i % 4` で −1.5・1・−0.75・1.5 |
| `width`・`height` | `number` | 傾ける前の付箋の大きさ(論理 px) |
| `box` | `{ x, y, width, height }` | 傾けた後の外接の箱。タグの欄の左上を原点とする |

### TagsLayout

| 項目 | 型 | 意味 |
|---|---|---|
| `notes` | `TagNote[]` | タグの順(日記のタグの順)と同じ |
| `height` | `number` | タグの欄の高さ。タグが0個なら **0**(欄を描かない。FR-004) |

**不変条件**(単体テストで確かめる。SC-002):

- `notes.length === tags.length`。各 `notes[i].lines.join('') === '#' + tags[i]`(省略・切り詰めなし)
- すべての `box` は欄の幅 `TEXT_WIDTH` の中に収まり、`0 ≤ y` かつ `y + height ≤ TagsLayout.height`
- どの2つの `box` も重ならない(横の間隔 16、行の間隔 20 以上)

## PageLayout(既存の `layoutPage` の拡張)

`layoutPage(lineCount, { picture, tagsHeight })`。`tagsHeight` は任意で既定値 0。

- `height` に `tagsHeight` を加える。面積が上限 `MAX_CANVAS_AREA` を超える場合の縮小率 `scale` は、タグの欄を含む全体の高さから今と同じ式で求める(006 T9)。
- `tagsHeight = 0` のとき、すべての値は 040 より前と同じ(SC-003)。

## 色の定数(`apps/web/src/lib/tag-color.ts` に追加)

| 名前 | 値 | 備考 |
|---|---|---|
| `TAG_NOTE_LIGHT_COLORS` | `['#fff1a6', '#ffd5df', '#cfe6fb', '#d6efc7', '#ffdcbc', '#e5dbfa']` | 番号 0〜5 の明るい配色。`styles.css` の `:root` の `--note-0`〜`--note-5` と一致することを単体テストで強制する(research.md §4) |

## ライフサイクル(006 のまま)

共有用の画像(File)は、プレビューの表示から、共有の完了・取り消し・失敗・ダイアログを閉じる・画面のアンマウント(ログアウトを含む)まで、タブのメモリにだけある。Object URL は `discard()` で解放する。タグを含めたかどうかは記録しない(FR-007)。
