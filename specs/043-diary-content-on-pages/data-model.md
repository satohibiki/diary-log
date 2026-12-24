# Data Model: 「いいね」・コメント・みんなの日記のページに、その日記の内容も表示する

## 保存するデータ

**変更なし**。テーブル・列・インデックス・マイグレーション・暗号化の対象は変わらない(FR-009)。日記を表示したことも記録しない。

## API の応答

**変更なし**(FR-008)。各ページが使うのは、閲覧画面と同じ次の応答だけ。

| 要求 | 応答の型 | 043 での使い方 |
|---|---|---|
| `GET /users/:handle/diaries/:date` | `ListedDiary`(`Diary` + `likeCount`・`commentCount`・`liked`・`canLike`。042) | 今はアイコンの列だけに使っている。043 では同じ値を `DiaryCard` にも渡す |

`DiaryCard` が読む `ListedDiary` の項目(すべて既存):

| 項目 | 表示 | 制約(既存のまま) |
|---|---|---|
| `date` | 見出しの日付(`h2`)・曜日・絵の代替テキスト | `diaryDateSchema` |
| `favorite` | お気に入りの印(`FavoriteStar`) | 既存の応答の値 |
| `author.nickname`・`author.handle`・`author.hasAvatar` | 書き手のアイコンとニックネーム | テキストとして描く |
| `style` | `picture` は絵の枠、`line` は罫線1行 | `'picture' \| 'line' \| 'text'` |
| `imageUrl` | 絵日記の絵(`alt="{日付}の絵"`) | 同じ配信元の URL |
| `weather` | 天気 | null は空欄 |
| `body` | 本文の全文 | テキストとして描く。省略しない |
| `tags` | タグ(`DiaryTags`) | テキストとして描く |

## クライアントの状態

| 状態 | 持ち主 | 変化 |
|---|---|---|
| `diary: ListedDiary \| null` | `useViewedDiary`(既存) | 変更なし。`:handle`・`:date` が変わると null に戻す。端末に保存しない |
| `avatarVersion: number` | `useViewedDiary`(既存) | 変更なし。043 から各ページでも `DiaryCard` に渡す |

新しい状態は加えない(research.md §5)。
