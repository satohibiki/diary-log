# UI の約束: 042-diary-icon-pages

## ルート(`apps/web/src/routes.tsx`)

すべてログインが必要なルート(`RequireAuth` の下)に置く。

| パス | 部品 | 対象 |
|---|---|---|
| `/users/:handle/diaries/:date` | `DiaryView`(変更) | 閲覧画面・日付の画面 |
| `/users/:handle/diaries/:date/likes` | `DiaryLikesPage`(新規) | 「いいね」のページ |
| `/users/:handle/diaries/:date/comments` | `DiaryCommentsPage`(新規) | コメントのページ |
| `/users/:handle/diaries/:date/friends` | `DayFriendsPage`(新規) | その日付のみんなの日記のページ(本人だけ) |

URL は `diaryPath(handle, date, kind?)`(`features/diary/diary-path.ts`)だけで組み立てる(data-model.md §3)。

## アイコンの列

### `CardReactions`(変更、`features/reactions/CardReactions.tsx`)

```ts
CardReactions({
  diary,            // CountedDiary & Partial<{ liked, canLike }>(既存)
  onLikeChange,     // (state: LikeState) => void(既存)
  actions?,         // ReactNode。本人の日記のときだけ <OwnDiaryIcons>(既存の差し込み口)
  withTarget = true,// 042: 名前に対象の日記(diaryTarget)を含めるか。閲覧画面・各ページは false
  current?,         // 042: DiaryPageKind。今いるページ
})
```

- 子の順(DOM・見た目・フォーカス・読み上げ): 「いいね」→ コメント → `actions`。
- 「いいね」:
  - `diary.canLike === true`: `<LikeButton>`(見える内容は ♡/♥ だけ)+ `<LikeLink showSymbol={false}>`(見える内容は件数だけ)。
  - それ以外: `<LikeLink showSymbol>`(見える内容は `♡ N`)。
- コメント: `<CommentLink>`(移動先はコメントのページ)。
- `current === 'likes'` のとき `LikeLink` に、`'comments'` のとき `CommentLink` に `aria-current="page"`。`'friends'` は `actions` の中の `FriendsDiariesLink` が受け取る。
- 名前の吹き出しを Esc で消す `useDismissibleNames` は今のまま列に付ける。

### `LikeLink`(新規、`features/reactions/LikeLink.tsx`)

```ts
LikeLink({ handle, date, count, target?, showSymbol, current })
```

- `<Link to={diaryPath(handle, date, 'likes')} className="icon-link like-link" aria-label=…>`。
- 名前: `いいねを見る N件`、`target` があれば `いいねを見る N件(〇〇さんの…の日記)`。見える文字(件数)を名前に含める(WCAG 2.5.3)。
- 見える内容: `showSymbol` なら `<span aria-hidden="true">♡</span> N`、そうでなければ `N`。マウス・フォーカスで名前の吹き出し(`.icon-link__name`「いいねを見る」)を出す(032 FR-009 と同じ)。
- `current` なら `aria-current="page"`。
- 押せる範囲は縦横 44px 以上(`.icon-link` の規則。件数の桁が増えたら横に伸びる。`min-width: 44px`)。

### `LikeButton`(変更)

- 見える内容を記号(♡ / ♥)だけにする。名前(`いいね N件` / `いいね N件(target)`)・`aria-pressed`・送信中の無効化・失敗の表示・フォーカスの戻しは変えない。
- 押せる範囲は縦横 44px 以上。

### `CommentLink`(変更)

- 移動先を `diaryPath(handle, date, 'comments')` にする。名前・見た目・件数は変えない(039 FR-022〜FR-025)。
- `target` を省略できるようにし(閲覧画面・各ページ)、省略時の名前は `コメントを見る N件`。
- `current` なら `aria-current="page"`。

### `FriendsDiariesLink`(新規、`features/social/FriendsDiariesLink.tsx`)

```ts
FriendsDiariesLink({ handle, date, target?, current })   // handle は常に本人
```

- `<Link to={diaryPath(handle, date, 'friends')} className="icon-link">` + `<BookIcon />` + `<span className="icon-link__name">みんなの日記を見る</span>` + `target` があれば `<span className="visually-hidden">(target)</span>`。
- 件数・未読の印を出さない(FR-003)。
- `current` なら `aria-current="page"`。

### `OwnDiaryIcons`(新規、`features/diary/OwnDiaryIcons.tsx`)

```ts
OwnDiaryIcons({ diary, visibility, target?, current, onFavoriteChange, onDeleted, tracker? })
```

- `<FriendsDiariesLink>` の後ろに既存の `<OwnDiaryActions>`(お気に入り・編集・削除・共有・公開中の注記・共有のダイアログ)を並べる。
- 呼ぶ側は、本人の日記のときだけ描く(閲覧画面・各ページは `diary.author.handle === me.handle`、ノートは `own`)。

### 列の折り返し(`styles.css`)

- 7つは収まる幅では1行。収まらないとき(文字拡大 200% など)は、要素を重ねずに折り返す(039 FR-004 と同じ考え方。`flex-wrap: wrap`)。360px 幅で横スクロールを出さない。
- 新しい色は足さない。今のページの印は既存の `.icon-link[aria-current='page']`(色 + 下線)。

## 画面

### 閲覧画面 `DiaryView`(変更)

`isSelf = :handle === me.handle`、`validDate = diaryDateSchema.safeParse(:date).success`。日記は `useViewedDiary`(`ListedDiary`)。

| 状態 | 表示(上から) |
|---|---|
| 日記あり・本人 | `DiaryCard` → `CardReactions withTarget={false}` + `actions={<OwnDiaryIcons …>}`(7つ・注記) |
| 日記あり・他人 | `DiaryCard` → `CardReactions withTarget={false}`(2つ) |
| `isSelf`・`validDate`・404 | (`:date <= 今日` なら)「この日の日記を書く」→ `FriendsDiariesLink` だけの列(`.card-reactions` と同じ見た目) |
| それ以外の失敗 | `ErrorMessage` だけ |

- 「いいね」の欄・コメントの欄・みんなの日記の欄は出さない(FR-017・FR-024a)。
- 既読の要求を出さない(FR-018)。
- 削除の後は `/calendar` へ `replace`(今のまま)。

### 共通の枠 `DiarySubpage`(新規、`features/diary/DiarySubpage.tsx`)

```ts
DiarySubpage({ kind: DiaryPageKind, children: (ctx: { diary: ListedDiary; reloadDiary: () => Promise<void>; likeChanged: (state: LikeState) => void }) => ReactNode })
```

- `:handle`・`:date` を `useParams` から取り、`useViewedDiary` で日記を読む(みんなの日記のページは下の別の扱い)。
- 上から: 戻るリンク「日記に戻る」(`diaryPath(handle, date)`)→ `<h1>`(research.md §9 の文言)→ 列(`CardReactions withTarget={false} current={kind}`、本人なら `OwnDiaryIcons`)→ 中身。
- 日記の読み込み中は「読み込んでいます」、404 などの失敗は `ErrorMessage` だけ(見出し・列・中身を出さない。spec Edge Cases)。
- 見出しのニックネームは React のテキストとして描く。

### 「いいね」のページ `DiaryLikesPage` → 中身 `LikesPanel`(新規)

- `GET …/likes` を読み、いいねした人の一覧(`<ul aria-label="いいねした人">`)、なければ「まだ「いいね」はありません」。
- 読み込みの失敗: 「反応を読み込めませんでした」と「再読み込み」(FR-015。今の `ReactionsPanel` と同じ文言)。
- 列の ♡ の成功(`onLikeChange`)で、日記の `liked`・`likeCount` を書き換え、一覧を読み直す(追い越された読み直しは捨てる)。
- 本人の日記なら、読み込んだ「いいね」の ID を `useMarkReactionsRead` に渡す。

### コメントのページ `DiaryCommentsPage` → 中身 `CommentsPanel`(新規)

- `GET …/comments` の最初のページを読み、既存の `CommentSection` を描く(一覧・もっと見る・書く欄・文字数・注記・投稿・削除・入力の保持・離れるときの確認)。
- 読み込みの失敗: `LikesPanel` と同じ。
- 投稿・削除の成功の後、コメントを読み直し、日記を読み直して列の件数を更新する(読み直しに失敗したら `ErrorMessage`)。
- 本人の日記なら、`CommentSection` の `onShown` の ID を `useMarkReactionsRead` に渡す。

### みんなの日記のページ `DayFriendsPage`(新規)

- `:handle !== me.handle` または `:date` が `diaryDateSchema` に合わない: 要求を出さず、`ErrorMessage` で「見つかりません」(404 と同じ文言)だけを出す。
- それ以外: 本人の日記を `useViewedDiary` で読む。
  - 日記あり: 戻るリンク「日記に戻る」→ `<h1>{日付}のみんなの日記</h1>` → 7つの列(`current="friends"`)→ `FriendsDiaries`。
  - 404: 戻るリンク「この日の画面に戻る」→ `<h1>` →(`:date <= 今日` なら)「この日の日記を書く」→ `FriendsDiariesLink current` だけの列 → `FriendsDiaries`(FR-025)。
  - その他の失敗: `ErrorMessage` だけ。
- `FriendsDiaries` は `<h2>` を外し、`<section aria-label="みんなの日記">` の中に `DiaryList` を置く(research.md §10)。

### 既読 `useMarkReactionsRead(date, enabled)`(新規、`features/reactions/use-mark-reactions-read.ts`)

```ts
const { report, error } = useMarkReactionsRead(date, enabled);
report(ids: string[]);   // まだ送っていない ID だけを、1000 件ずつ POST /me/diaries/:date/reactions/read へ送る
```

- `enabled` が偽なら何も送らない(他人の日記)。
- 送れなかった ID は送った集合から外し、次の `report` で送り直せる。成功の後に `useUnread().refresh()`。
- 失敗は `error` で返し、ページが「新しい反応の印を更新できませんでした」を表示する(今の文言)。

## ノート `Notebook`(変更)

- `own` のとき、`DiaryListItem` の `actions` に `<OwnDiaryIcons diary target={diaryTarget(sheet)} … tracker>` を渡す(今の `OwnDiaryActions` の代わり)。7つの順は `CardReactions` が決める。
- めくりの紙(`inert`)の扱い・削除・お気に入りの反映は 039 のまま。
