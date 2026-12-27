# Data Model: フォローの画面の一覧の見出しをスマートフォンで小さくする

**Feature**: `048-follow-title-mobile-size`

## 変更なし

本機能は見出しの文字の大きさ(CSS)だけを変える。次のいずれも変えない(FR-006、憲章 II)。

- DDL・テーブル・マイグレーション
- `packages/shared` の型(`FollowList`・`UserSummary`)
- API の要求・応答(`GET /me/following`、`GET /me/followers`、`GET /me/blocks`、各操作の `POST`/`PUT`/`DELETE`)
- ブラウザーに保存するもの(`localStorage`・Cookie など)

## 表示に使う既存のデータ

| 一覧の見出し | データ | 取得元 |
|---|---|---|
| 承認待ちの申請 | `FollowList.pending`(フォロワー側) | `GET /me/followers` |
| フォロワー | `FollowList.approved`(フォロワー側) | `GET /me/followers` |
| フォロー中 | `FollowList.approved`(フォロー側) | `GET /me/following` |
| 申請中 | `FollowList.pending`(フォロー側) | `GET /me/following` |
| ブロック中 | `UserSummary[]` | `GET /me/blocks` |

見出しの文言は部品の中の固定の文字で、データから作らない。
