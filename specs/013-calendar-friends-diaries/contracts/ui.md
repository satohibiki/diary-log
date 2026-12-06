# UI の約束: カレンダーと日付の画面

## カレンダー(`/calendar`、`CalendarPage`)

- 1回の要求 `GET /me/diaries?month=` で `dates`・`favoriteDates`・`followingDates` を受け取る。失敗したときは表(グリッド)を出さず、`ErrorMessage` だけを出す(今までどおり。FR-017)。
- 各日付のセルは `dayState`(data-model.md)の結果で描画する。

| `kind` | 要素とクラス | 中の印(`aria-hidden="true"`) | `aria-label` |
|--------|--------------|-------------------------------|--------------|
| `own` | `<a class="day has-diary">` | お気に入りなら `★`(右上) | `M月D日 絵日記あり`(+ ` お気に入り`) |
| `own-and-following` | `<a class="day has-diary has-following">` | `•`(下中央)、お気に入りなら `★` | `M月D日 絵日記あり みんなの日記あり`(+ ` お気に入り`) |
| `following` | `<a class="day following-only has-following">` | `•`(下中央) | `M月D日 みんなの日記あり` |
| `none` | `<a class="day">` | なし | `M月D日 絵日記を書く` |
| `future` | `<span class="day future">` | なし | `M月D日` |

- お気に入りのときは既存どおり `favorite` クラスを加える。
- 読み上げの文言は半角スペース区切りで、既存の `絵日記あり`・`お気に入り` の語を保つ。誰が書いたか・件数は文言にも入れない(FR-007)。
- カレンダーの下に凡例 `<ul class="calendar-legend">` を置く。各項目は見本(`aria-hidden`)と文字「自分の日記がある日」「みんなの日記だけがある日」「• みんなの日記もある」「★ お気に入り」。

### 色と形(`styles.css`)

| 変数 | ライト | ダーク |
|------|--------|--------|
| `--cal-own` | `#f28c28` | `#f0903c` |
| `--cal-following` | `#ffd166` | `#f5c451` |
| `--cal-on-mark` | `#2b2620` | `#1d1a16` |

- `.has-diary`: 背景 `--cal-own`、文字 `--cal-on-mark`、太字。
- `.following-only`: 背景 `--cal-following`、文字 `--cal-on-mark`、`2px dashed currentColor` の枠(枠の分だけ内側の余白を減らし、セルの大きさを変えない)。
- `.has-following .day__following`: 下中央に絶対配置、`currentColor`。星(`.day__star`)は右上のまま重ならない。
- コントラスト: research.md §5。幅 360px で横スクロールなし。

## 日付の画面(`/users/:handle/diaries/:date`、`DiaryView`)

`isSelf = (:handle === 本人のハンドル)`、`validDate = diaryDateSchema に合う`。

1. 自分の日記の位置
   - 取得に成功: 今までどおり(`DiaryCard`、お気に入り、編集・削除・共有、反応の欄)。
   - `isSelf` かつ 404 かつ `:date <= 今日`: エラーを出さず `<p><Link to="/diaries/new?date=:date">この日の日記を書く</Link></p>`(FR-011)。
   - それ以外の失敗: 今までどおり `ErrorMessage`。
2. 「みんなの日記」の欄(`isSelf && validDate` のときだけ。画面の最後)

```tsx
<section className="friends-diaries" aria-labelledby="friends-diaries-heading">
  <h2 id="friends-diaries-heading">みんなの日記</h2>
  <DiaryList path={`/feed?date=${date}`} likes linkToView empty="この日のみんなの日記はありません。" />
</section>
```

   - 自分の日記の取得と独立に読み込み、失敗しても自分の日記の表示を妨げない(FR-017)。
   - 各日記の見た目・「いいね」・「この日記を開く」の名前は 012 の一覧と同じ(ニックネームと日付を含む)。
   - `isSelf` でないときは、描画もせず `/feed` への要求も送らない(FR-005)。

## `DiaryList` の変更

- `path` にすでにクエリ(`?`)があるとき、続きの読み込みは `&cursor=…` で連結する(今の `?cursor=` の連結では `/feed?date=…?cursor=…` になるため)。既存の呼び出し(クエリなしの `path`)の動作は変えない。

## キーボード・アクセシビリティ

- カレンダーの日付・「この日の日記を書く」・欄の「いいね」・「この日記を開く」・「もっと見る」は、すべて既存のリンク・ボタンで、Tab と Enter/Space で操作できる(FR-020)。
- 見出しの順: 閲覧画面の既存の見出し → `h2` 「みんなの日記」。
- axe で重大な違反がないこと(E2E)。
