# Data Model: 画面の見出しを簡素にし、スマートフォンでは小さくする

**Feature**: `046-simplify-titles` | **Date**: 2026-12-27

## 変更なし

本機能は Web の見た目と部品の構成だけを変える。DDL・保存形式・API の応答・`packages/shared` の型は変えない(FR-017)。マイグレーションはない。

## 表示に使う既存の値

| 画面 | 値 | 型 | 使い方(変更後) |
|---|---|---|---|
| 「いいね」・コメントのページ(`DiarySubpage`) | `kind` | `'likes' \| 'comments'` | 見出しの文言(「いいね」/「コメント」)。ニックネーム・日付は見出しに使わない(FR-001・FR-002) |
| 同 | URL の `handle`・`date` | `string` | 戻るアイコンの移動先 `diaryPath(handle, date)`(今と同じ) |
| 同 | `ListedDiary`(日付・`author`) | 既存 | 見出しの下の日記(`DiaryWithIcons`)にだけ使う(変更なし) |
| 日付のみんなの日記(`DayFriendsPage`) | URL の `handle`・`date` | `string` | 見出し(今と同じ)と戻るアイコンの移動先(今と同じ) |
| 相手のページ(`UserPage`) | `UserSummary.nickname` | `string` | 画面に表示しない見出し(`h1.visually-hidden`)の文言。React のテキストとして描く(FR-014) |
| 同 | `UserSummary.handle`・`hasAvatar` | 既存 | 上部には使わなくなる(FR-013)。`Notebook` には今と同じく渡す |

新しく保存・送受信する値はない。
