# API Contract: 自分のノート

**新しいエンドポイント・変更はない。** 自分のノートは、既存の次の API をそのまま使う。形式・状態コード・検証は 023 の [contracts/api.md](../../023-feed-notebook-flip/contracts/api.md) のとおり。

| 用途 | エンドポイント |
|---|---|
| ログイン中の本人(リンク先の ID) | `GET /api/v1/me` |
| 見出し(ニックネーム・ID・画像) | `GET /api/v1/users/:handle` |
| ノートのページ | `GET /api/v1/users/:handle/notebook`(`limit`、`date`、`before`、`after`) |

## 本機能で結合テストに固定する性質

`:handle` が閲覧者本人の ID のとき:

1. 本人の公開設定が `private` でも 200 で、本人の日記をすべて返す(`hasOlder`・`hasNewer` で全件をたどれる)。
2. 閲覧者が承認済みでフォローしている公開の利用者が同じ日付に日記を書いていても、`items` はすべて本人の日記(`author.handle === 本人`)で、その利用者の日記の内容・日付・存在は含まれない(FR-006、FR-007、SC-005)。
3. 本人の日記の `canLike` は `false`(既存のテストのまま)。
4. 日記が0件の本人には `{ items: [], hasOlder: false, hasNewer: false }` を返す(既存の「returns an empty slice for a viewable user with no diaries」と同じ性質)。
