# Data Model: 「いいね」のアイコンと件数の見た目を整える

**Feature**: `044-like-count-ui` | **Date**: 2026-12-25

## 変更なし

本機能は Web の見た目と部品の構成だけを変える。DDL・保存形式・API の応答・`packages/shared` の型は変えない(FR-012)。マイグレーションはない。

## 表示に使う既存の値

`CardReactions` が受け取る既存の型 `CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>>` の、次の値だけを使う。

| 値 | 型 | 使い方 |
|---|---|---|
| `likeCount` | `number` | 件数の表示。`> 0` のとき(または「いいね」のページで)「いいねした人」を出す |
| `liked` | `boolean \| undefined` | ハートの形(`true` で塗りつぶし)とボタンの `aria-pressed`。`canLike !== true` のときは使わない |
| `canLike` | `boolean \| undefined` | `true` のときだけボタン(`LikeButton`)。それ以外は表示(`LikeCount`) |
| `author.handle`・`date` | `string` | 付け外しの要求先と「いいねした人」のリンク先(既存の `diaryPath`) |

## 表示の状態

| 条件 | 「♥ 件数」 | 「いいねした人」 |
|---|---|---|
| `canLike === true`、`likeCount > 0` | ボタン(ハートは `liked` に従う) | 出す |
| `canLike === true`、`likeCount === 0` | ボタン(線だけ) | 出さない(「いいね」のページでは出す) |
| `canLike !== true`、`likeCount > 0` | 表示(線だけ) | 出す |
| `canLike !== true`、`likeCount === 0` | 表示(線だけ) | 出さない(「いいね」のページでは出す) |

付け外しの成功の応答(`LikeState`)を受けた親が `likeCount`・`liked` を更新すると、上の表に従って描き直す。送信中・失敗では変えない(011・020)。
