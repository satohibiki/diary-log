# Data Model: 自分のノートで、今日の日記を保存済みなら「今日の日記を編集」のページを置かない

029 の [data-model.md](../029-my-notebook-today-entry/data-model.md) からの差分だけを書く。書いていないものは 029 のまま。

## 1. 保存するデータ・API の型

変更なし。サーバー・DDL・`packages/shared` の型・エクスポートの形式・API は変えない(FR-010)。

## 2. 端末に一時保持する書きかけ(`apps/web/src/lib/draft-store.ts`、変更なし)

- キー・形式・書く時点・消す時点は 029 のまま。
- 今日のページが扱うのは新規の書きかけ(`loadNewDraft(handle, <今日>)`)だけになる。編集の書きかけ(`loadDraft(handle, <今日>)`)は編集画面だけが扱う。029 のときに今日のページで作られた編集の書きかけは、同じキーなので編集画面でそのまま戻る。消去・移行はしない(FR-008)。

## 3. 画面の状態(`apps/web/src/features/notebook/notebook-state.ts`)

### `NotebookState`

フィールドは変えない(`todayDate`・`todayWritten` は 029 のまま)。`todayWritten` の意味を「保存に成功したが、今日の日記を読み直せていない(今日のページを入力欄のない `saved` にする)」に改める。

### 位置(`index`)の読み替え

| 状態 | `-1` | `0`〜`items.length - 1` | `items.length` | `items.length + 1` |
|---|---|---|---|---|
| 今日のページあり(今日の日記なし、または `todayWritten`) | 表紙 | 日記 | 今日のページ | 裏表紙 |
| 今日のページなし(**今日の日記あり**・他人のノート・新しい側が未確認) | 表紙 | 日記(最後が今日の日記) | 裏表紙(新しい側が `end` のとき) | — |

### 関数(副作用なし)

| 関数 | 029 | 031 |
|---|---|---|
| `todayPageIn(items, newerEnd, todayDate)` | なし | **追加**。`todayDate !== null && newerEnd && items.at(-1)?.date !== todayDate` |
| `hasTodayPage(s)` | `todayDate !== null && newer === 'end'` | `todayPageIn(s.items, s.newer === 'end', s.todayDate)` |
| `todayMode(s)` | `'new' \| 'edit' \| 'clock-behind' \| null` | `'new' \| 'saved' \| 'clock-behind' \| null`。今日のページがなければ `null`、`todayWritten` なら `saved`、最後の日記が今日より後なら `clock-behind`、それ以外(0件を含む)は `new` |
| `backIndex(s)` | 変更なし | `items.length + (hasTodayPage(s) ? 1 : 0)`(今日の日記があれば `items.length`) |
| `openIndex(location, items, hasNewer, todayDate)` | 今日のページの有無を別に判定 | `todayPageIn(items, !hasNewer, todayDate)` を使う(下の表) |
| `todaySaved(s, item)` | 置き換え/追加、追加なら裏表紙以降で `index + 1` | 今日のページがない・`item.date !== todayDate` なら `s`。それ以外は最後に加え、**`index` は変えない**。`latestDate` は 029 のまま。`todayWritten` は外す |
| `todayWritten(s)` | `todayWritten: true`(今日のページを編集に) | 同じ値を立てる。結果は `saved`(入力欄なし) |
| `sheetAt`・`positionOf`・`canFlip`・`flip`・`jump`・`jumpLoaded`・`turnLayers` | — | 変更なし(`hasTodayPage`・`backIndex` から導く) |

### 開く位置(`openIndex`。日記 1/1〜1/3、今日 1/5)

| URL の指定 | 1/5 の日記なし | 1/5 の日記あり(1/1〜1/3、1/5) |
|---|---|---|
| 指定なし | 3(今日のページ) | 3(1/5。029 のまま) |
| `page=today` | 3(今日のページ) | **3(1/5 の日記のページ)**。開いた直後に URL を `?date=2026-01-05` へ `replace` |
| `cover=back` | 4(裏表紙) | **4 → 裏表紙**(`items.length = 4`。029 は 5) |
| `cover=front`・`date=…` | 029 のまま | 029 のまま |

### 保存のあとの位置(`todaySaved`。日記 1/1〜1/3、今日 1/5)

| 保存が終わったときの表示 | 029 | 031 |
|---|---|---|
| 今日のページ(`index` 3) | 3 → 4 の今日のページ(編集) | **3 のまま → 1/5 の日記のページ**。次の 4 が裏表紙 |
| 裏表紙(`index` 4) | 5(裏表紙) | **4 のまま → 裏表紙** |
| 日記・表紙 | 変えない | 変えない |

### 状態の移り変わり(例)

```text
開く(1/5 の日記なし): [表紙][1/1][1/2][1/3][今日のページ(new)][裏表紙]   index 3
  └ 保存に成功、読み直し成功: [表紙][1/1][1/2][1/3][1/5][裏表紙]           index 3(1/5)、URL ?date=2026-01-05
  └ 保存に成功、読み直し失敗: [表紙][1/1][1/2][1/3][今日のページ(saved)][裏表紙] index 3
        └ 再試行で読み直し成功: 上の「読み直し成功」と同じ
開く(1/5 の日記あり): [表紙][1/1][1/2][1/3][1/5][裏表紙]                   index 3(1/5)
```

## 4. 部品の中の値(保存しない)

| 部品 | 029 | 031 |
|---|---|---|
| `TodayPage` | `version`・`saveHadFocusRef`・`saved` | 削除。`mode`(`new`・`saved`・`clock-behind`)と `refreshFailed`・`saving` だけ |
| `Notebook` | `todayRefreshFailed`・`todaySaving`・`awayError` | 029 のものに、`todayNotice`(「保存しました」を出す。boolean)と、保存のあとにフォーカスを「次のページ」へ移す印(ref)を加える |
| `DiaryForm` | `focusSaveWhenReady`・`onEdit` | 削除(呼び出し元がない) |

## 5. URL の値(`apps/web/src/features/notebook/notebook-url.ts`)

変更なし。`page=today` の読み書き・検証は 029 のまま(FR-005)。`?page=today` を開いて今日の日記のページを表示したときの書き換えは、`Notebook` の開く効果で行う(research.md §6)。
