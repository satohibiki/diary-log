# 画面の約束: 一覧の「いいね」と「この日記を開く」

既存の画面からの差分を記す。文言は日本語で、ここに書いたものを使う。

## `DiaryList`(`apps/web/src/features/social/DiaryList.tsx`)

- 新しい属性 `likes?: boolean`(既定 `false`)。
- `likes` が `true` の一覧では、応答を `ListedDiaryPage` として扱い、各項目の `DiaryCard` の下に次を置く。
  1. `item.canLike === true` のとき `LikeButton`
     - `handle={item.author.handle}`、`date={item.date}`、`liked={item.liked}`
     - `label={`いいね(${item.author.nickname}さんの${formatJapaneseDate(item.date)}の日記)`}`
     - `onChange` で、その項目の `liked` を応答の値に置き換える(他の項目・続きのページは変えない。FR-008)。
  2. 「この日記を開く」リンク(`linkToView` と同じ要素)
     - `likes` が `true` の一覧での名前: `この日記を開く(<ニックネーム>さんの<日付>の日記)`。見える文字は「この日記を開く」。
     - `likes` が `false` の一覧(お気に入り・新しい反応)の名前は今のまま `この日記を開く(<日付>)`。
- 一覧には、「いいね」の件数、「いいね」した人、コメントの内容・件数・投稿欄を置かない(FR-002、FR-004)。
- 一覧は既読化の API を呼ばない(FR-006)。
- 360px で横スクロールを出さない(ボタンとリンクは折り返す。FR-012)。

## `LikeButton`(`apps/web/src/features/reactions/LikeButton.tsx`)

- 新しい属性 `label?: string`。指定したときは `aria-label` にする。指定しないときは今のまま(名前は見える文字の「いいね」)。閲覧画面(`ReactionsPanel`)は指定しない。
- それ以外の動作は 011 のまま: `aria-pressed`、記号 `♡`/`♥`(`aria-hidden`)、送信中は `disabled`、成功の応答を受けてから `onChange`、失敗では表示を変えず `ErrorMessage`(429 は「操作が多すぎます。しばらく待ってから再度お試しください」、404 は既存の「見つかりません」系の文言)、終わったらボタンにフォーカスを戻す。

## `FeedPage`・`UserPage`

- `DiaryList` に `likes` と `linkToView` を指定する。
- `UserPage` で本人が自分のページを開いた場合、`canLike` が `false` なので「いいね」は出ず、「この日記を開く」だけが出る(US2-5)。

## 変えない画面

閲覧画面(`ReactionsPanel`・`CommentSection`)、お気に入り一覧、新しい反応の一覧、共有、カレンダー(FR-010)。
