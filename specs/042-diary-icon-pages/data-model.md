# Data Model: 042-diary-icon-pages

## §1 保存するデータ

変更なし。テーブル・カラム・保存形式・暗号化・マイグレーション・エクスポートの形式は変えない。閲覧履歴・アイコンの操作は保存しない(FR-023)。

| 既存のエンティティ | 本機能での扱い |
|---|---|
| 日記(`diaries`) | 各ページの対象。属性を加えない |
| 「いいね」(`diary_likes`)・コメント(`diary_comments`)・未読の印(011) | 表示する場所と、未読を消すきっかけ(どのページで表示したか)だけが変わる。未読の値の意味・既読にする API は変えない |
| フォロー関係・ブロック(001・013) | みんなの日記の範囲・反応の見える範囲を決める。変えない |

## §2 API の応答(変更は1つ)

### `GET /users/:handle/diaries/:date` → `ListedDiary`(変更)

今の `Diary` に、一覧の項目(012・020)と同じ4つのフィールドを加える。型は既存の `ListedDiary`(`packages/shared/src/api.ts`)をそのまま使う。

| フィールド | 型 | 意味 | 求め方 |
|---|---|---|---|
| (既存)`date`・`body`・`author`・`favorite`・`tags`・`style`・`weather`・`imageUrl` | — | 変えない | — |
| `likeCount` | 0 以上の整数 | 閲覧者に見える「いいね」の数 | `countVisibleReactions`(ブロックの関係にある書き手・存在しない書き手を除く。020・ADR-0019 決定4) |
| `commentCount` | 0 以上の整数 | 閲覧者に見えるコメントの数(本人のコメントを含む) | 同上 |
| `liked` | boolean | 閲覧者自身がこの日記に「いいね」済みか。本人の日記では `false` | `likedDiaryIds` |
| `canLike` | boolean | 閲覧者が日記の本人でないとき `true` | `owner.id !== viewerId` |

- 閲覧判定(`resolveViewableDiary`)を通った後にだけ求める。通らなければ今と同じ 404(本文・件数を含まない)。
- 日記の読み込みと件数は、1つの読み取り専用トランザクション(`repeatable read`)で同じ時点を見る(一覧と同じ。020 research.md §3)。
- 契約の詳細: [contracts/api.md](./contracts/api.md)。

その他の API(`GET …/likes`、`GET/POST/DELETE …/comments`、`PUT …/like`、`GET /feed?date=`、`POST /me/diaries/:date/reactions/read`)は変えない。

## §3 画面の状態(保存しない)

### ページの種類

```ts
/** 今いるページ。アイコンの列の aria-current を決める。閲覧画面・ノート・一覧では undefined */
type DiaryPageKind = 'likes' | 'comments' | 'friends';
```

### ページの URL(1か所で組み立てる)

```ts
/** 閲覧画面と3つのページの URL。部品はこの関数だけで URL を作る(憲章 VII) */
diaryPath(handle, date)              // /users/:handle/diaries/:date
diaryPath(handle, date, 'likes')     // /users/:handle/diaries/:date/likes
diaryPath(handle, date, 'comments')  // /users/:handle/diaries/:date/comments
diaryPath(handle, date, 'friends')   // /users/:handle/diaries/:date/friends(呼ぶ側は本人の handle だけを渡す)
```

`handle`・`date` は URL のパスに入れる前に `encodeURIComponent` で符号化する(どちらもサーバーで検証されるが、パスの区切りを変えさせない)。

### 各ページの状態

| 状態 | 持つ場所 | 内容 | 変わるとき |
|---|---|---|---|
| 日記(`ListedDiary \| null`) | `useViewedDiary`(`DiarySubpage`・`DiaryView`) | 列を描く値 | 読み込み、「いいね」の成功(`LikeState` で `liked`・`likeCount`)、コメントの投稿・削除の後の読み直し |
| 日記の読み込みの結果 | 同上 | 成功 / 404 / その他の失敗 | `:handle`・`:date` が変わったとき(前の日記を残さない) |
| 「いいね」の一覧(`LikeList \| null`)・失敗 | `LikesPanel` | いいねした人 | 読み込み、「いいね」の成功の後の読み直し(追い越された結果は捨てる) |
| コメントの最初のページ(`CommentPage \| null`)・失敗 | `CommentsPanel` | コメント | 読み込み、投稿・削除の後 |
| 表示した反応の ID・送った ID | `useMarkReactionsRead` | 既読にする対象 | 一覧が表示されたとき(本人の日記だけ) |
| 入力中のコメント | `CommentSection`(既存) | 投稿前の本文 | 入力・投稿の成功 |

すべてメモリだけに持ち、端末に保存しない(憲章 II)。

## §4 画面ごとのアイコンの列(FR-001・FR-024・FR-025)

| 画面 | 条件 | 列(この順) |
|---|---|---|
| 自分のノートの日記のページ | `own` | いいね(`LikeLink`)・コメント・みんなの日記・お気に入り・編集・削除・共有 |
| 閲覧画面・「いいね」/コメントのページ(本人の日記) | `diary.author.handle === me.handle` | 同上(`current` のページに `aria-current`) |
| みんなの日記のページ(本人の日記がある日) | `:handle === me.handle` かつ日記あり | 同上(みんなの日記に `aria-current`) |
| 閲覧画面・「いいね」/コメントのページ(他人の日記) | それ以外で閲覧できる | いいね(付けられれば `LikeButton` + `LikeLink`、なければ `LikeLink`)・コメント |
| 閲覧画面・みんなの日記のページ(本人の日記がない日) | `:handle === me.handle`、日記が 404、日付が正しい | (今日以前なら「この日の日記を書く」)+ みんなの日記 |
| 日記のカード(みんなの日記・お気に入り・検索・新しい反応・ユーザーページ) | 一覧の項目 | いいね・コメント(今と同じ。移動先だけ変わる) |
| 読み込めない・閲覧できない | 404 など | なし(「見つかりません」) |
