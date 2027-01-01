# Data Model: 「下書き」ラベルの場所(058)

**保存するデータ・API の型・エクスポートの形式に変更はない。**

| 対象 | 変更 |
|---|---|
| `diaries.content_enc` の JSON(`draft: 0 \| 1` を含む) | なし(057 のまま) |
| `Diary` 型(`draft: boolean`) | なし |
| API(`GET /me/drafts`、作成・編集の `draft`) | なし |
| エクスポートの形式(`schemaVersion` 7) | なし |
| 端末の書きかけ(IndexedDB) | なし |

## 画面の表示に使う値

| 値 | 出どころ | 使い方 |
|---|---|---|
| `diary.draft` | 本人への `Diary` の応答(057) | `DiaryCard` の見出しの行に `DraftLabel` を出すかどうか |
| `serverDraft` | `DiaryForm` の状態(057、下書きの続き・下書きの編集のとき真) | `DiaryForm` の年の行に `DraftLabel` を出すかどうか |

どちらも 057 の判定をそのまま使い、本仕様では出す場所だけを変える。
