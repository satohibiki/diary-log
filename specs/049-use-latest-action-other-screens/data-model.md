# Data Model: ほかの画面でも、遅れて届いた古い読み込みの応答で表示を上書きしない

**Feature**: 049-use-latest-action-other-screens

保存するデータ・API・`packages/shared` の型は変えない(FR-014)。ここでは、画面のメモリの中の「読み込み」(spec Key Entities)を、画面ごとに定める。状態と遷移(通し番号、`pending`、`error`、捨てる条件)は 047 の [data-model.md](../047-fix-stale-calendar-load/data-model.md) のまま。

## 読み込み(画面ごと)

各画面は **1 つの** `useLatestAction` を持ち、下の「同じ `run` を通すもの」をすべてそれで始める。後に始めた読み込みだけが `apply` と `error` に届く。

| 画面(US) | `run` の引数 | 同じ `run` を通すもの | `read` が返す値 | `apply` が変える状態 |
|------------|--------------|------------------------|------------------|----------------------|
| 日記の一覧 `DiaryList`(US1) | `next: string \| null`(続きの位置) | 最初の読み込み、「もっと見る」、`path`・`fetchPage`・`notFound` が変わったときの読み込み | `{ hidden: true }`(`notFound` があり 404)または `{ next, page }`(検証済み) | `hidden`、`items`(`next` があれば連結)、`cursor`、`onPageLoaded` の呼び出し |
| 「いいね」の一覧 `LikesPanel`(US2) | なし | 最初の読み込み、「再読み込み」、「いいね」の切り替えの後の読み直し、`handle`・`date` が変わったときの読み込み | `{ ok: true, list }` または `{ ok: false }` | `likes`、`failed` |
| フォロー・フォロワー `ConnectionsPage`(US3) | なし | 最初の読み込み、各操作(承認・拒否・削除・解除・取り消し・ブロック・ブロックの解除・フォローの申請)の後の読み直し | `{ following, followers, blocks }` | `lists` |
| 検索 `SearchPage`(US4) | — | `DiaryList`(US1)の読み込みに乗る。条件ごとに `DiaryList` が作り直される(`key={query.id}`) | — | `summary`(`onPageLoaded` から)、`pending`(`onPendingChange` から) |
| 利用者のページ `UserPage`(US5) | `handle: string` | `handle` が変わるたびの読み込み | `UserSummary` | `user` |
| みんなの日記 `FeedPage`(US6) | `next: string \| null` | 最初の読み込み、「もっと見る」 | `{ next, page }` | `covers`(`next` があれば連結)、`cursor` |
| セキュリティの設定 `SecuritySettings`(US7) | なし | 最初の読み込み、パスキーの追加・削除の後の読み直し | `Passkey[]` | `passkeys` |

## 規則(どの画面にも共通)

- `read` は `setState` を呼ばない(research.md §5)。状態を変えるのは `apply` だけ。
- `error` は 047 のまま(最後の読み込みの失敗だけ)。「いいね」の一覧は、失敗を値にして `apply` に渡し、`failed` で表す(今と同じ表示)。
- 画面を離れた後(検索では、条件を変えて `DiaryList` が作り直された後)の応答は、`apply` にも `error` にも、`onPageLoaded`・`onPendingChange` にも届かない。
- 送信の操作(「いいね」の切り替え、フォローの操作、パスキーの追加・削除)の状態(`useAction` の `pending`・`error`)は変えない。

## 検索の画面全体の状態(US4)

| 状態 | 変わるとき |
|------|------------|
| `summary` | `start` で `null`(今のまま)。今の一覧の `apply` の `onPageLoaded(page, cursor)` で、`cursor` が `null` なら `page.items.length`、そうでなければ前の件数に足す(今と同じ足し方)。`more` は `page.nextCursor !== null` |
| `pending` | 今の一覧の `load.pending` の変化(`onPendingChange`)。前の条件の一覧からは変わらない |
