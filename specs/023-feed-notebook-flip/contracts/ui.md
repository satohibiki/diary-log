# UI Contract: 表紙の画面とノート

## みんなの日記(`/feed`、`FeedPage`、変更)

- 見出し「みんなの日記」は変えない。今の `DiaryList`(全員の日記を混ぜた一覧)を取り除き、表紙の一覧に置き換える(FR-001)。
- `GET /feed/notebooks` の結果を、返った順に `ul` の `li` として並べる(FR-001a)。
- 各表紙は1つのリンク(`<Link to="/users/:handle">`)で、中にプロフィール画像(`AuthorIcon`。画像がなければ既定のアイコン)、ニックネーム、「最新 2026年1月5日」(`formatJapaneseDate`)を表示する。リンクの読み上げ用の名前は「〇〇さんのノート 最新 2026年1月5日」。本文・絵・件数・タグ・反応は表示しない。
- 続きがあるとき「もっと見る」のボタンで次の表紙を読む。
- 表紙が0冊: 「まだ読めるノートがありません。フォローを申請し、承認されると、その人のノートがここに並びます。」と、「フォローの管理」(`/connections`)のリンクを表示する(FR-003a)。
- 読み込みの失敗: `ErrorMessage` を表示し、0冊の文は表示しない(憲章 VIII)。
- 「フォローの管理」のリンクは、今のとおり画面の下にも置く。
- ニックネームは文字として描画する(FR-020)。

## 相手のページ(`/users/:handle`、`UserPage`、変更)

- 見出し(プロフィール画像、ニックネーム、ID)は変えない。その下の `DiaryList` を `Notebook` に置き換える(FR-001b)。
- URL のクエリ `date`(`YYYY-MM-DD`)で開くページを指定する(FR-016)。
  - `date` がない: 最新のページ。
  - `date` がある: 共有の `diaryDateSchema` で検証する。不正なら要求を送らず、「このページは開けません。日記がないか、閲覧できません。」と「最新のページを開く」(`/users/:handle`)のリンクを表示する(FR-017)。
  - `date` で 404: 上と同じ文とリンク。理由を区別しない(FR-017)。
- `date` がなく 404: 今と同じ「フォローの申請が承認されると、この人が公開している絵日記を読めます。」を表示し、ノートを表示しない(FR-001b)。
- 日記が0件: 「まだ絵日記がありません。」(今と同じ)。
- 自分の相手のページも同じノート(本人の日記には、いいねを付けられない。今と同じ)。

## ノート(`Notebook`、新規、`apps/web/src/features/notebook/Notebook.tsx`)

### 構成

```text
<section role="region" aria-label="〇〇さんのノート" class="notebook">
  <div class="notebook__stage">           … ページの領域(touch-action: pan-y、スワイプを受ける)
    <article key=日付 class="notebook__page">  … 表示中のページ(DiaryListItem)
    <article key=日付 class="notebook__leaf notebook__leaf--next|--prev" aria-hidden inert> … めくれる紙(動きの間だけ)
  </div>
  <p class="visually-hidden" aria-live="polite">2026年1月2日のページ。最初のページです</p>
  <nav aria-label="ページをめくる" class="notebook__controls">
    <button>前のページ</button> <span>最初のページです</span>
    <button>次のページ</button> <span>最後のページです</span>
  </nav>
</section>
```

- 一度に表示するのは1ページ。画面の幅によらず見開きにしない(FR-004)。
- ページの内容は `DiaryListItem`(今の一覧の1件と同じ: `DiaryCard` と `CardReactions`。保存されたスタイルの見た目、書いた人、お気に入りの星、タグ、いいねの操作と件数、「コメントを見る」= 閲覧画面へのリンク)(FR-012)。
- ページの中が画面より縦に長いときは、ページを含む画面を縦にスクロールして読む(ページの領域に固定の高さを付けない)。

### 並びと開く位置

- ページは日付の古い順。「前のページ」= 1つ古い日記、「次のページ」= 1つ新しい日記(FR-005)。
- 開いたときは最新のページ、`date` 指定ならそのページ(FR-006)。

### めくる操作(FR-007〜FR-009、FR-011)

| 操作 | 前のページ | 次のページ |
|---|---|---|
| ボタン | 「前のページ」 | 「次のページ」 |
| キーボード | ← | → |
| スワイプ(touch・pen) | 右へ | 左へ |

- キーボード: 修飾キー(Alt・Ctrl・Meta・Shift)付き、変換中(`isComposing`)、`defaultPrevented` は無視する。フォーカスが `body`・ノートの領域・ノートの「前のページ」「次のページ」のボタンにあるときだけめくる。いいねのボタン・リンク・入力欄にフォーカスがあるときはめくらない。
- スワイプ: 横 50 px 以上、かつ横の移動が縦の移動の2倍を超えたときだけ。縦のスクロールはブラウザに任せる(`touch-action: pan-y`)。
- 端: 本当の端(`hasOlder`/`hasNewer` が `false`)では、その向きのボタンを `disabled` にし、「最初のページです」/「最後のページです」を表示して読み上げる。矢印キー・スワイプでも何もしない。
  - ※ 027 で置き換え(`specs/027-notebook-covers/contracts/ui.md`): 端では表紙・裏表紙へめくれ、その先で止まる。「最初のページです」「最後のページです」の文字は取り除かれた。
- 動きの途中のめくる操作は受け付け、さらに1ページ進む(FR-011)。

### めくる動き(FR-010)

- 出ていくページを `.notebook__leaf` にして、約 400 ms で回転させる。「次のページ」は左端を軸に左へ、「前のページ」は右端を軸に右へ。
- めくれる紙は `aria-hidden="true"` と `inert`。
- 動きの途中で次の操作があれば、今の紙をすぐに取り除き、新しい紙で始める。
- `prefers-reduced-motion: reduce` のときは紙を作らず、すぐに切り替える。CSS でも `.notebook__leaf` を表示しない。

### 読み込み(FR-013、FR-014)

- 開くとき: `GET /users/:handle/notebook`(指定なし、または `date`)、`limit=10`。
- 読み込んだ範囲の端から3ページ以内に入ったら、その向きに `before`/`after` で `limit=20` を読む。同じ向きは同時に1つ。
- 読み込んだ範囲の外へめくった(`hasOlder`/`hasNewer` が `true` で、まだ読んでいない)とき、その位置に仮のページを出す。
  - 読み込み中: 「ページを読み込んでいます」
  - 失敗: `ErrorMessage` と「再試行」のボタン(接続がないときは「接続が必要です」を含む既存の文)
  - 404: 「この先のページは読み込めません。閲覧できなくなった可能性があります。」
  - 仮のページから同じ向きにはめくれない(ボタンは使えない状態にし、「読み込み中」などの文を示す)。逆の向きには戻れる。
- 失敗を「最初のページです」「最後のページです」「まだ絵日記がありません」として表示しない(憲章 VIII)。
- 件数(`likeCount`・`commentCount`)が整数でない応答は、`DiaryList` と同じく読み込みの失敗にする(020 FR-012)。
- プロフィール画像の版(`avatarVersion`)は、読み込みの1回ごとに `nextAvatarVersion()` で採る(021)。

### 読み上げ(FR-009、FR-011a)

- `aria-live="polite"` の文で、切り替わるたびに「2026年1月2日のページ」を読み上げ、端では「最初のページです」「最後のページです」を加える。仮のページではその文を読み上げる。
  - ※ 027 で置き換え(`specs/027-notebook-covers/contracts/ui.md`): 端の文は、表紙・裏表紙の文になった。

### いいね(FR-012、US3)

- ページでいいねを付け外ししたら、ノートの状態の該当する日記を書き換える。めくって戻っても変わった状態を表示する。

### URL(FR-016)

- めくるたびに `?date=<表示中の日記の日付>` を `replace` で書き換える(履歴を増やさない)。仮のページへめくったときは書き換えない。
- 閲覧画面から「戻る」で、開いていたページに戻る(US3-3)。

### 保存しないもの(FR-015、FR-018)

- 読み込んだ日記・表示中の位置を、Web Storage・IndexedDB・Cache Storage・`history.state`・Cookie に書かない。サーバーに送るのは、ページの取得の要求だけ。

## スタイル(`apps/web/src/styles.css`)

- 表紙: `.notebook-covers`(グリッド。360px では1列)、`.notebook-cover`(背の帯、縁、影)。
- ノート: `.notebook`、`.notebook__stage`(`position: relative`、`perspective`、`touch-action: pan-y`、`overflow: hidden` は横だけ)、`.notebook__leaf`(`position: absolute; inset: 0`、`backface-visibility: hidden`、`@keyframes notebook-turn-next / notebook-turn-prev`)、`.notebook__controls`。
- `@media (prefers-reduced-motion: reduce) { .notebook__leaf { display: none; } }`
- 360px で横スクロールなし(SC-004)。ページの見た目そのもの(`.diary-page`)は変えない(002・008)。
