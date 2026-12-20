# Data Model: 039-notebook-page-actions

## §1 保存するデータ

変更なし。DDL・API・共有の型(`packages/shared`)・保存形式・エクスポートは変えない。新しい個人情報はない(憲章 II)。

使う既存のデータ:

| データ | 型 | 出どころ | 使い方 |
|---|---|---|---|
| ノートの日記 | `NotebookItem = ListedDiary & { avatarVersion }` | `GET /users/:handle/notebook` | `favorite`(真偽)で星の形、`date` で操作の対象、`author.nickname`・`date` で読み上げの対象(`diaryTarget()`) |
| お気に入りの応答 | `FavoriteState = { favorite: boolean }` | `PUT /me/diaries/:date/favorite` | 成功の後に `favoriteChanged` |
| 削除の応答 | 本文なし | `DELETE /me/diaries/:date` | 成功の後に `diaryRemoved` |
| 公開設定 | `Visibility` | `useMe()` | 注記を出すか |

## §2 画面の状態(保存しない)

### `NotebookState`(023。`apps/web/src/features/notebook/notebook-state.ts`)

フィールドは増やさない。次の2つの移り変わりを足す。どちらも副作用のない関数で、単体テストで確かめる。

#### `favoriteChanged(s, date, favorite): NotebookState`

- `items` のうち `date` が一致する日記の `favorite` だけを `favorite` にする。ほかは同じ参照のまま。
- 一致する日記がなければ、内容は変わらない(めくって読み込み範囲の外になった・削除済み)。
- `index`・`turn`・`seq`・端の状態は変えない。

#### `diaryRemoved(s, date): NotebookState`

前提: `i = items.findIndex(d => d.date === date)`。`items'` は `i` を除いた並び。表は**上から順に、最初に当てはまる行**を使う。

| 条件 | `index` | 備考 |
|---|---|---|
| `i === -1` | 変えない(`s` をそのまま返す) | |
| `i < s.index` | `s.index - 1` | 表示中の日記を保つ |
| `i > s.index` | `s.index` | |
| `i === s.index` かつ `i < items'.length` | `i` | 次の日記(新しい側) |
| `i === s.index` かつ `i === items'.length` かつ `newer !== 'end'` | `i` | 新しい側の仮のページ。既存の先読みが次の日記を読む |
| `i === s.index` かつ `newer === 'end'` かつ `i > 0` | `i - 1` | 前の日記 |
| `i === s.index` かつ `newer === 'end'` かつ `i === 0` かつ `items'.length === 0` かつ `older !== 'end'` | `-1` | 古い側の仮のページ。先読みが前の日記を読む |
| 日記が0件になり、両端が `end` | 今日のページがあれば `0`(`items'.length`)、なければ `-1` | 029 の0件の自分のノート |

ほかのフィールド:

- `items` → `items'`
- `turn` → `null`(取り除いた日記をめくりの紙として描かない)
- `latestDate` → 取り除いた日付と同じなら `items'.at(-1)?.date ?? null`、違えばそのまま
- `older`・`newer`・`seq`・`jumping`・`todayDate`・`todayWritten` は変えない

`hasTodayPage` は `items'` から改めて決まる(今日の日記を削除すると、今日のページが現れる。029・031 のまま)。

### 操作の送信中・失敗(`Notebook` が持つ。039 のレビューで改めた)

ノートのページは `key={sheetKey(sheet)}` で作り直されるため、部品の中に持つと、ページをめくると送信中と失敗が消える(削除の2重送信・失敗の見落とし)。そこで、お気に入りと削除の送信中・失敗は `Notebook` が `useActionTracker()` で持ち、キー(`favorite:<日付>`・`delete:<日付>`)で日付に結び付ける。

| 状態 | 型 | 寿命 |
|---|---|---|
| お気に入りの送信中・失敗 | `ActionTracker.state['favorite:<日付>']` | `Notebook` と同じ(めくっても消えない)。成功で消える |
| 削除の送信中・失敗 | `ActionTracker.state['delete:<日付>']` | 同上。同じキーが送信中なら2回目は送らない |
| 共有のダイアログを開いているか | `boolean`(`OwnDiaryActions` の中) | 部品と同じ(めくると閉じる) |

閲覧画面(`tracker` なし)は、今までどおり部品の中の `useAction` で持つ。

### 名前の吹き出しを消した状態

- `data-name-dismissed` 属性(DOM)と、ホバー中の要素の ref(`useDismissibleNames`。既存)。保存・送信しない(FR-021)。
