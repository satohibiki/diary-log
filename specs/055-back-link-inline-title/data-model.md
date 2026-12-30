# Data Model: 「いいね」・コメント・日付のみんなの日記のページで、見出しを戻るアイコンの右に置く

**Feature**: `055-back-link-inline-title` | **Date**: 2026-12-29

## 変更なし

本機能は Web の部品の構成と CSS だけを変える。次のいずれも変えない(spec FR-008、憲章 II)。

- データベースの表・列・制約・マイグレーション
- `packages/shared` の型・スキーマ(`ListedDiary` など)
- API のエンドポイント・要求・応答・権限の確認
- 端末への保存(なし。今と同じ)

## 表示に使う既存の値

| 値 | 出どころ | 使い方 |
|---|---|---|
| 見出しの文言 | `DiarySubpage` の `TITLES`(「いいね」「コメント」)、`formatJapaneseDate(date)` + 「のみんなの日記」 | `BackLinkHeading` の `heading`(`string`)として渡し、h1 にテキストとして描く |
| 戻るアイコンの名前 | 呼び出し元の固定の文言(「日記に戻る」「この日の画面に戻る」) | `BackLinkHeading` の `name` として `BackLink` に渡す(今と同じ型) |
| 戻るアイコンの移動先 | `diaryPath(handle, date)`(URL の `:handle`・`:date`) | `BackLinkHeading` の `to` として `BackLink` に渡す(今と同じ) |
