# Data Model: 自分のノートの裏表紙の前に「今日の日記」を書くページを置く

**Feature**: `029-my-notebook-today-entry` | **Spec**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

## 1. 保存するデータ・API の型

**変更なし**。

- DDL・マイグレーション・保存形式・暗号化の対象: 変更なし(FR-021)
- API(`GET /users/:handle/notebook`、`POST /me/diaries`、`PUT /me/diaries/:date`、`GET /users/:handle/diaries/:date`): 変更なし。今日のページは既存の要求だけを使う
- `packages/shared` の型: 変更なし
- エクスポート・インポート・共有(006)の形式: 変更なし

今日のページから保存した日記は、記入画面・編集画面から保存した日記と同じ `diaries` の行になり、区別する列・印を持たない(SC-002)。

## 2. 端末に一時保持する書きかけ(`apps/web/src/lib/draft-store.ts`、変更なし)

| 書きかけ | キー | 今日のページでの使い方 |
|---|---|---|
| 新しく書く書きかけ | `<handle>:new:<日付>` | 今日の日記がまだないとき、`<handle>:new:<todayDate>` を使う。記入画面(「書く」)の今日の書きかけと同じもの |
| 編集の書きかけ | `<handle>:<日付>` | 今日の日記があるとき、`<handle>:<todayDate>` を使う。閲覧画面から開く今日の編集画面の書きかけと同じもの |

- 形式・保存先(IndexedDB `diary-drafts`)・消去の時点(保存の成功時・ログアウト時)は変えない。
- 変えるのは、書く時点だけ(`DiaryForm` の振る舞い。research.md §4、§5)。
  - 利用者が入力を変えるまで書かない(開いただけ・めくって表示しただけでは書かない)。「入力の変更」は、タブ・天気・絵・文章・タグの変更と、記入画面での日付の変更(`changeDate` の成功)
  - 記入画面で日付を変えたときは、変更後の日付の書きかけをその場で書き、成功してから変更前の日付の書きかけを消す(何も入力せずに日付だけ変えても、書きかけを失わない。research.md §4、監査 H1)
  - 部品が外れるとき、未保存の変更があればその場で書く
  - 保存に成功したあとは書かない
  - 保存の要求中に部品が外れたときは、外れるときの書き込みを待ってから、保存の成功で消す(古い書きかけを残さない。research.md §5、監査 M1)

## 3. 画面の状態(`apps/web/src/features/notebook/notebook-state.ts`)

保存しない。ノートの部品の state だけに持つ(023 FR-015、027、028 と同じ)。

### `NotebookState`(フィールドを1つ加える)

| フィールド | 型 | 意味 |
|---|---|---|
| `todayDate`(追加) | `string \| null` | 自分のノートでだけ、開いた時点の端末の今日の日付(`YYYY-MM-DD`)。他人のノートは `null`。開き直すと改めて決める(FR-003、FR-017) |

ほかのフィールド(`items`・`index`・`older`・`newer`・`turn`・`seq`・`latestDate`・`jumping`)の意味は変えない。`index` の取りうる値だけが広がる。

### 位置(`index`)の読み替え

`T = hasTodayPage(s) ? 1 : 0` とする。

| `index` | 表示するもの |
|---|---|
| `-1` | 表紙(古い側が `end`、かつ日記が1件以上か今日のページがある)。そうでなければ仮のページ |
| `0` 〜 `items.length - 1` | 日記のページ(今と同じ) |
| `items.length`(`T = 1` のとき) | **今日のページ** |
| `items.length + T` | 裏表紙(新しい側が `end`、かつ日記が1件以上か今日のページがある)。そうでなければ仮のページ |

### 関数(すべて副作用なし。追加・変更)

| 関数 | 内容 |
|---|---|
| `hasTodayPage(s)`(追加) | `s.todayDate !== null && s.newer === 'end'` |
| `todayMode(s)`(追加) | 今日のページの中身。最後の日記の日付が `todayDate` なら `'edit'`、`todayDate` より後なら `'clock-behind'`(research.md §9)、それ以外(0件を含む)は `'new'`。今日のページがなければ `null` |
| `backIndex(s)`(追加) | `s.items.length + (hasTodayPage(s) ? 1 : 0)` |
| `openIndex(location, items, hasNewer, todayDate)`(追加) | 開いたときの位置。下の「開く位置」の表 |
| `todaySaved(s, item)`(追加) | 保存のあとに読み直した今日の日記を反映する。今日のページがない・`item.date !== todayDate` なら何もしない。最後の日記が今日なら置き換え、そうでなければ最後に加える。`latestDate` を `item.date` 以上に保つ。`index` は下の「保存のあとの位置」のとおり。`turn`・`seq` は変えない |
| `openState(...)`(変更) | 末尾に `todayDate = null` を加える(既存の呼び出しはそのまま) |
| `sheetAt(s, index)`(変更) | 上の表のとおり `'today'` を返す。表紙・裏表紙の条件に「今日のページがある」を加える |
| `positionOf(s)`(変更) | 今日のページは `{ kind: 'today' }` |
| `canFlip(s, 'next')`(変更) | `s.index < backIndex(s)` |
| `jump(s, 'back', …)`(変更) | 行き先を `backIndex(s)` にする。隣の判定(028 FR-008)は `s.index === backIndex(s) - 1`(今日のページから押したとき1枚のめくり)。日記が0件でも今日のページがあれば動く |
| `jumpLoaded(s, 'newer', …)`(変更) | 読み込んだあとの位置を、読み込み後の状態の `backIndex()` にする(新しい側が `end` になって今日のページが現れたら、その次の裏表紙) |
| `turnLayers(s)`(変更) | 戻り値の形は 028 のまま。`'today'` の紙は白紙として描く(下の「めくる紙」) |

`flip`・`loaded`・`loadFailed`・`retry`・`wantsPrefetch`・`likeChanged`・`consumeOwnWrite` は変えない(`canFlip` と `sheetAt` を通じて今日のページを扱う)。

### 開く位置(`openIndex`)

| URL の指定 | 他人のノート(`todayDate = null`) | 自分のノート |
|---|---|---|
| なし(`latest`) | 最後の日記(今と同じ) | 最後の日記が今日なら最後の日記。それ以外(0件を含む)は今日のページ(`items.length`)(FR-019) |
| `page=today` | (要求を送らず「このページは開けません」。部品で判定) | 今日のページ(`items.length`) |
| `cover=back` | `items.length`(今と同じ) | `items.length + 1`(今日のページの次) |
| `cover=front`・`date=…` | 今と同じ | 今と同じ |

`latest`・`page=today`・`cover=back` の要求はどれも最新から `limit=10` で、`hasNewer` は常に `false` になる(今日のページがある)。

### 保存のあとの位置(`todaySaved`。監査 M1 の (a))

保存の要求中に利用者がめくって別のページへ移っていても、表示中のページを変えない。

| 保存したときの表示 | 新しく書いた(日記が1件加わる) | 編集した(置き換え) |
|---|---|---|
| 今日のページ(`index = items.length`) | `index + 1`(新しい今日のページ) | 変えない |
| 裏表紙(`index = items.length + 1`) | `index + 1`(同じ裏表紙) | 変えない |
| 日記のページ・表紙(`index < items.length`) | 変えない | 変えない |

URL の `?page=today` の書き込み(research.md §2)と「保存しました」の表示は、保存したときに今日のページを表示している場合だけ行う。今日のページを離れていた場合は、戻ったときに編集の今日のページが表示される(中身は日記の並びから導くため)。

### めくる紙(`Sheet`)

`Sheet = NotebookItem | 'front' | 'back' | 'blank' | 'today'`

- `'today'` は今日のページから出ていく・今日のページへ入ってくる紙。めくりの枠の中では、027 の白紙と同じく紙の見た目だけを描き、入力欄・入力内容・日付を描かない(research.md §7)。
- 続けてめくる動き(028)の途中の紙は、今と同じく `'blank'`。

### 状態の移り変わり(例: 日記 1/1〜1/3、今日 1/5、1/5 の日記なし)

| 操作 | `items` | `index` | 表示 |
|---|---|---|---|
| 「自分の日記」 | 1/1〜1/3 | 3 | 今日のページ(新規) |
| 前のページ | 同 | 2 | 1/3 |
| 次のページ ×2 | 同 | 4 | 裏表紙 |
| 前のページ | 同 | 3 | 今日のページ(新規。書きかけが戻る) |
| 保存(成功・読み直し成功) | 1/1〜1/3、1/5 | 4 | 今日のページ(編集) |
| 前のページ | 同 | 3 | 1/5 の日記のページ |
| 1/3 から「裏表紙へ」 | 同 | 5 | 裏表紙(ペラペラめくる動き。今日のページを越える) |

日記0件(今日 1/5): `items = []`、開くと `index = 0`(今日のページ)、`-1` は表紙(ラベルに日付なし)、`1` は裏表紙。保存すると `items = [1/5]`、`index = 1`(今日のページ・編集)、裏表紙は `2`。

## 4. 部品の中の値(保存しない)

| 部品 | 値 | 意味 |
|---|---|---|
| `Notebook` | `own: boolean`(引数、追加) | 自分のノートか。`UserPage` が、サービスから得たログイン中の利用者(`useMe()`)の handle と、ページの利用者の handle が同じときだけ `true` にする(025 FR-007) |
| `Notebook` | `todayError` | 保存のあとの読み直しの失敗(今日のページに表示し、「再試行」で読み直す) |
| `Notebook` | `draftError` | 今日のページを離れたあとの書きかけの保存の失敗(ノートの領域に表示する) |
| `TodayPage` | `saved: boolean` | 「保存しました」を表示するか |
| `DiaryForm` | `dirty`(ref) | 利用者が入力を変えたか。書きかけを書く条件 |
| `DiaryForm` | `savedRef`(ref) | 保存に成功したか。外れるときの書きかけの書き込みを止める |
| `DiaryForm` | `flushRef`(ref) | 外れるときの書きかけの書き込みの Promise。保存の成功で書きかけを消す前に待つ(監査 M1) |
| `Notebook` | `saveError` | 今日のページを離れたあとに届いた保存の失敗(ノートの領域に表示する。監査 M1) |

## 5. URL の値(`apps/web/src/features/notebook/notebook-url.ts`)

| 型 | 追加 |
|---|---|
| `NotebookLocation` | `{ kind: 'today' }` |
| `Position` | `{ kind: 'today' }` |

- 読み取り: `page` を `getAll()` で読み、1回だけで値が `today` のときだけ `{ kind: 'today' }`。2回以上・`today` 以外の値(空・大文字・`Today`・`yesterday` など)・`date` または `cover` との同時指定は `{ kind: 'invalid' }`。
- 書き出し: `{ kind: 'today' }` → `{ page: 'today' }`。
- 表示中の位置は URL と画面の中だけにあり、サービスにも端末のストレージにも保存しない(今と同じ)。
