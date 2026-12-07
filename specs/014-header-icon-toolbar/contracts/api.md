# API Contract: 未読の反応の件数(014)

既存の API の規則(`/api/v1` の下、`apiGuard`、`Cache-Control: no-store`、エラーは Problem Details)に従う。変更するのは次の1つの追加だけで、既存のエンドポイントの契約は変えない。

## GET `/me/reactions/unread-count`(新規)

本人専用。本人の日記に他人が付けた、未読の「いいね」とコメントの件数の合計を返す(spec FR-008、FR-012)。

- 認証: `requireAuth('full')`(既存の `GET /me/reactions/unread` と同じ)。未ログインは 401、本人確認が必要な状態は既存と同じ応答
- クエリ・パラメーター: なし(`:handle` などの対象を受け取らない。クエリが付いていても無視する)
- 200:

  ```json
  { "count": 4 }
  ```

  - 型: `packages/shared/src/api.ts` の `UnreadCount = { count: number }`
  - `count` は 0 以上の整数。上限で丸めない
  - 応答のキーは `count` だけ。日記の日付・内容・反応の ID・書き手を含めない
- 500: 保存されている反応を復号・検証できない(改ざんなど)。0 を返して隠さない(憲章 VIII)
- 数える対象は data-model.md §1 の対応表のとおり
- 回数制限: なし(既存の `GET /me/reactions/unread` と同じ。呼ぶ時機は画面の初回表示・移動・既読化の後だけ)
- ログ: 既存のアクセスログ(ルートのパターン・状態コード)のほかに出力しない。件数をログに出さない

## 既存のエンドポイントとの関係

| エンドポイント | 変更 | 備考 |
|----------------|------|------|
| `GET /me/reactions/unread?limit&cursor` | なし | 新しい反応の一覧の画面だけが使う。共通レイアウトは `limit=1` で呼ばなくなる(011 contracts/api.md の「共通メニューの印は `limit=1` で呼ぶ」は、本機能で `unread-count` に置き換わる) |
| `POST /me/diaries/:date/reactions/read` | なし | 既読にする条件は変えない。画面は成功後に件数を確認し直す |
| `PUT …/like`・`POST …/comments`・`DELETE …/comments/:id` | なし | 未読の印の作り方・削除は 011 のまま |
