# 画面の約束: 日記カードの「いいね」・「コメントを見る」と、閲覧画面の「いいね」ボタン

既存の画面からの差分を記す。文言は日本語で、ここに書いたものを使う。`<日付>` は `formatJapaneseDate(date)`(例: `2026年12月5日(土)`)、`<ニックネーム>` は日記の書き手のニックネーム、`<n>` は件数の数字(区切りなし、省略なし)。

## 読み上げ用の名前(1箇所で組み立てる)

`apps/web/src/features/reactions/CardReactions.tsx` に、どの日記かを表す文字列を作る関数を1つ置く。

- `diaryTarget(diary)` → `<ニックネーム>さんの<日付>の日記`

| 要素 | 見える文字 | 名前(`aria-label` / 読み上げ) |
|------|-----------|------------------------------|
| 日記カードの「いいね」ボタン | `♡`/`♥`(`aria-hidden`)と `<n>` | `いいね <n>件(<diaryTarget>)` |
| 閲覧画面の「いいね」ボタン | `♡`/`♥`(`aria-hidden`)と `<n>` | `いいね <n>件` |
| 自分の日記カードの押せない表示 | `♡`(`aria-hidden`)と `<n>` | 読み上げは「いいね <n>件」(`visually-hidden` の文字で補う。名前を持つ操作要素ではない) |
| 「コメントを見る」リンク | 吹き出し(`aria-hidden`)、`コメントを見る`、`<n>` | `コメントを見る <n>件(<diaryTarget>)` |

- 押下状態は `aria-pressed`(`true` / `false`)で伝える(012 のまま)。
- ニックネームはテキスト・属性としてだけ渡す(`dangerouslySetInnerHTML` を使わない)。

## `LikeButton`(`apps/web/src/features/reactions/LikeButton.tsx`)

- 属性: `handle`、`date`、`liked`、`count: number`(新規)、`target?: string`(新規。`label` を置き換える)、`onChange: (state: LikeState) => void`(引数を `LikeState` に変更)。
- 表示: `<span aria-hidden="true">{liked ? '♥' : '♡'}</span>` と `<n>` だけ。「いいね」の文字は表示しない(FR-001)。
- 名前: `target` があれば `いいね <n>件(<target>)`、なければ `いいね <n>件`。
- 成功の応答 `{ liked, likeCount }` を受けてから `onChange(state)` を呼ぶ。送信中は `disabled`、失敗では表示を変えず `ErrorMessage`(429 の文言は 011 のまま)、終わったらボタンにフォーカスを戻す(011・012 のまま)。
- 件数の表示を自分では持たない(親が `count` を応答の値に置き換える)。

## `LikeCount`(新規: `apps/web/src/features/reactions/LikeCount.tsx`)

- 属性: `count: number`。
- `<span className="like-count"><span aria-hidden="true">♡</span><span className="visually-hidden">いいね</span> <n><span className="visually-hidden">件</span></span>` に当たる構造。`button`・`a`・`tabindex`・`role` を付けない(キーボードの移動の対象にしない。US3-3)。

## `CommentLink`(新規: `apps/web/src/features/reactions/CommentLink.tsx`)

- 属性: `handle`、`date`、`count: number`、`target: string`。
- `<Link to="/users/<handle>/diaries/<date>" aria-label="コメントを見る <n>件(<target>)">` の中に、`<CommentIcon />`(`aria-hidden`)、`コメントを見る`、`<n>` をこの順に置く(FR-006)。移動先と移動の仕方は「この日記を開く」と同じ(FR-005)。

## `CommentIcon`(`apps/web/src/components/icons.tsx` に追加)

- 既存の `Icon`(`aria-hidden="true"`、`focusable="false"`、`stroke="currentColor"`)で描く吹き出しの線画。外部から読み込まない(research.md §6)。

## `CardReactions`(新規: `apps/web/src/features/reactions/CardReactions.tsx`)

日記カードの下に置く1行。`<div className="card-reactions">` の中に、次の順で置く(DOM の順序 = 見た目の順序 = キーボードの順序。FR-008a)。

1. 先頭(左):
   - 項目が `ListedDiary` で `canLike === true` のとき: `LikeButton`(`count={likeCount}`、`target={diaryTarget(diary)}`)。
   - それ以外(本人の日記): `LikeCount`(`count={likeCount}`)。
2. 後(右): `CommentLink`(`count={commentCount}`、`target={diaryTarget(diary)}`)。

- 属性: `diary: CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>>`、`onLikeChange: (state: LikeState) => void`。
- 件数に既定値を使わない(`?? 0` などを書かない。FR-012)。

## `DiaryList`(`apps/web/src/features/social/DiaryList.tsx`)

- `linkToView` を削除する(5つの画面すべてで常に表示するため。research.md §10)。`likes` は残す(応答を `ListedDiaryPage` として扱う)。`likes` が `false` の一覧は `CountedDiaryPage` として扱う。
- 各項目の `DiaryCard` の直後に `CardReactions` を置く。012 の「いいね」ボタンと「この日記を開く」の `<p>` は削除する。
- `onLikeChange` で、その項目の `liked` と `likeCount` を応答の値に置き換える(他の項目・続きのページは変えない)。
- 一覧の読み込みに失敗したときは既存の `ErrorMessage` を出し、件数を 0 として出さない(FR-012)。
- 既読化の API を呼ばない(FR-013)。

## 呼び出し側

| 画面 | 変更 |
|------|------|
| `FeedPage`・`UserPage`・`FriendsDiaries`(カレンダー) | `likes` はそのまま。`linkToView` を外す |
| `FavoritesPage`・`NewReactionsPage` | `linkToView` を外す(`likes` は指定しない) |

## 閲覧画面(`ReactionsPanel`)

- 見出し「いいね」と「いいねした人」の一覧は変えない。
- `LikeButton` に `count` を渡す。`count` は、`GET …/likes` を読み込んだときは `items.length`、操作の成功の後は応答の `likeCount`(その後の再読み込みで再び `items.length`)。`target` は渡さない(FR-016)。
- `onChange(state)` で `liked` を応答の値にし、件数を `state.likeCount` にしてから、既存の再読み込みを行う。
- 本人の閲覧画面では、これまでどおり「いいね」ボタンを出さず、件数の表示も加えない(US4-6)。

## スタイル(`apps/web/src/styles.css`)

- `.card-reactions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin: 0.5rem 0; }`
- `.card-reactions .icon { width: 1.25em; height: 1.25em; vertical-align: middle; }`
- 件数は省略せず、幅 320px で横スクロールを出さない(`overflow-wrap: anywhere`)。CSS の `order` で並び順を変えない。
- `style` 属性を使わない(CSP)。

## プライバシーの説明(`apps/web/src/features/legal/PrivacyPage.tsx`。FR-015)

「いいね」とコメントの節の、一覧に関する段落を次の内容に置き換える。

> みんなの日記の一覧と、ユーザーのページの一覧からも、「いいね」を付けたり外したりできます。一覧の日記には、「いいね」とコメントの件数を表示します。件数は、その日記を読める人(日記を書いた人と、その人の承認済みのフォロワー)にだけ表示し、あなたが閲覧画面で見られる「いいね」とコメントだけを数えます(お互いにブロックしている人どうしの分は数えません)。件数は保存しません。一覧には、「いいね」を付けた人やコメントの文章は表示されません。コメントは、一覧の「コメントを見る」から開く閲覧画面で読み書きします。

- 「この日記を開く」の記述を残さない。

## 変えない画面

共有(006)の画面、カレンダーの印、ツールバー、閲覧画面のコメントの欄。
