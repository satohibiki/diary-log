# Data Model: 日記のタグ付けと、タグ・本文キーワードによる日記の検索

**Feature**: `022-diary-tags-search` | **Date**: 2026-12-11

DDL の変更はない(マイグレーションファイルを追加しない)。変わるのは、暗号化された内容の JSON の中身と、API・画面・エクスポートの型だけ。

## タグ(日記に従属する値)

| 項目 | 規則 | 根拠 |
|---|---|---|
| 個数 | 1件の日記に 0〜10 個(`TAG_MAX_COUNT = 10`) | FR-002、FR-003 |
| 正規化 | `normalizeTag(raw)` = NFKC → 先頭に続く `#` をすべて除く。大文字・小文字は変えない | FR-004、FR-006、research.md §2 |
| 長さ | 正規化後に 1〜20 書記素(`TAG_MAX_LENGTH = 20`、`graphemeLength`) | FR-004 |
| 文字 | 空白(`\p{White_Space}`)・改行・制御文字(`\p{Cc}`)を含まない。記号・絵文字は可 | FR-004 |
| 同一性 | `tagKey(tag)` = `normalizeTag(tag).toLowerCase()` が等しいものは同じタグ。同じ日記の中で重複しない | FR-006 |
| 表示の表記 | 正規化後の値(大文字・小文字は最初に入力されたとおり) | FR-006 |
| 保存 | `content_enc` の JSON の `tags`(配列の順序は入力順)。平文では保存しない | FR-021、ADR-0020 |
| 削除 | 日記の行と一緒に消える(日記の削除・退会) | FR-024 |

**検証エラーのコード**(`field: 'tags'`):

| コード | 条件 |
|---|---|
| `invalid` | 欄が JSON として読めない、配列でない、文字列以外を含む |
| `too_many` | 11 個以上 |
| `empty` | 正規化後に空(`""`、`"#"`、`"##"` など) |
| `too_long` | 正規化後に 21 書記素以上 |
| `invalid_character` | 空白・改行・制御文字を含む |
| `duplicate` | `tagKey` が重複する |

保持しないもの: 日記から独立したタグの一覧、タグの作成日時・使用回数・付け外しの履歴(spec の Key Entities)。

## `diaries.content_enc` の中身(暗号化された JSON)

```jsonc
// 022 以降に書き込む形式(すべてのキーを必ず持つ。1行日記の天気なしは weather のキーを持たない)
{ "style": "text", "body": "…", "weather": "sunny", "favorite": 0, "tags": ["旅行", "Travel"] }
```

| 形式 | 例 | 読み込みの解釈(`parseStoredJson`) |
|---|---|---|
| 022 以降 | `{ style, body, weather?, favorite, tags }` | そのまま |
| 010〜021 | `{ style, body, weather?, favorite }` | `tags: []` |
| 008〜009 | `{ style, body, weather? }` | `favorite: false`、`tags: []` |
| 008 より前 | `{ body, weather }` | 絵日記、`favorite: false`、`tags: []` |
| 不正 | `tags` が配列でない・文字列以外を含む、`style` なしで `tags` あり | 内容を含まない固定のメッセージの例外 |

- 読み込みでは暗号文を書き換えない。本人の編集・お気に入りの登録/解除で、現在の形式で封印し直す(research.md §3)。
- 読み込みの関数の分担(すべて `apps/server/src/diaries/repository.ts`):
  - `parseStoredJson(deps, row)`: 復号 + `JSON.parse` + 旧形式の解釈 + 型の確認(書記素は数えない)。保存された JSON を解釈する唯一の場所。
  - `readStored(deps, row)`: `parseStoredJson` + `diaryContentSchema` による完全な検証 + スタイルと画像の有無の整合。戻り値 `StoredDiary = { content, favorite, tags }`。
  - `readSearchFields(deps, row)`: `parseStoredJson` の結果から照合用のキー `{ bodyKey, tagKeys }` を作る(research.md §4)。
- `seal(deps, id, entry, favorite, tags)`: `tags` を必ず書き込む。

## 共有の型(`packages/shared`)

### `src/tags.ts`(新規)

- 定数 `TAG_MAX_COUNT`、`TAG_MAX_LENGTH`、`KEYWORD_MAX_COUNT = 10`、`KEYWORD_MAX_LENGTH = 50`
- `normalizeTag(raw: string): string`、`tagKey(tag: string): string`、`matchKey(text: string): string`(NFKC → 小文字。本文・キーワードの照合と候補の絞り込みで使う)
- `splitTagInput(text: string): string[]`、`splitKeywords(text: string): string[]`(NFKC → 空白で区切る → 空を除く)
- `tagSchema`(1つのタグ。入力を正規化した値を出力)、`tagsSchema`(配列、最大 10、重複なし)
- `tagsFormSchema`(multipart の `tags` 欄: JSON の配列の文字列 → `tagsSchema`)
- `searchRequestSchema`(`z.strictObject`):

| 項目 | 型 | 規則 |
|---|---|---|
| `tags` | `string[]` | 0〜10 個、各要素は `tagSchema`、`tagKey` が重複しない。省略は `[]` |
| `keywords` | `string[]` | 0〜10 個、各要素は NFKC 後に空白を含まない 1〜50 書記素。省略は `[]` |
| `cursor` | `string?` | 既存のカーソル(最大 200 文字) |
| `limit` | `number?` | 1〜50、既定 20 |

`tags` と `keywords` がどちらも空なら、`field: 'query'`、`code: 'empty'`。

### `src/api.ts`(変更)

- `Diary` に `tags: string[]` を加える(閲覧を許可された日記1件ごとのタグ。他人の日記でも閲覧できればある)。
- `OwnTags = { tags: string[] }`(`GET /me/tags`)。
- 検索の応答は既存の `ListedDiaryPage`(`{ items: ListedDiary[]; nextCursor: string | null }`)をそのまま使う。

## 照合(サーバー、`apps/server/src/diaries/search.ts`)

- 日記が一致する ⇔ 指定したタグの `tagKey` がすべて日記の `tagKeys` に含まれ、かつ、指定したキーワードの `matchKey` がすべて `matchKey(body)` に部分文字列として含まれる。
- 対象: `viewableOwnerCondition(viewerId)` を満たす所有者の日記(本人 + 閲覧できる承認済みフォロー先)。
- 並び: `diary_date DESC, id DESC`。カーソル: `(date, id)`(既存の `encodeCursor`)。

## 画面の状態(保存しない)

| 状態 | 置き場所 | 扱い |
|---|---|---|
| 記入中のタグ | IndexedDB の書きかけ(`Draft.tags?: string[]`) | 保存前の一時保持(憲章 II の例外)。保存の成功・ログアウトで消える(既存) |
| 本人のタグの一覧(候補用) | 画面のメモリ | `GET /me/tags` の結果。画面を離れると捨てる |
| 検索条件 | 検索画面のメモリ | URL・`history.state`・Web Storage・IndexedDB に入れない(research.md §6) |
| タグを選んだときの受け渡し | モジュール内の変数(1回読み出すと消える) | 検索画面が開いたときに1回だけ読む |
| 検索結果 | 画面のメモリ | 既存の一覧と同じ |

## エクスポート(`manifest.json`)

- `schemaVersion: 4`。各日記に `tags: string[]`(0〜10 個、正規化後の表記)を必ず含める。詳細は contracts/export-format.md。
