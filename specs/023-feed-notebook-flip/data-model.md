# Data Model: みんなの日記を、人ごとのノートとしてページをめくって読む

**保存するデータの変更はない。** DDL・マイグレーション・暗号化された JSON の中身・エクスポートの形式を変えない(FR-019)。ここで定めるのは、既存の行から都度求める表示上のまとまりと、画面の中だけの状態である。

## ノートの表紙(`NotebookCover`、応答のみ)

| 項目 | 型 | 求め方 |
|---|---|---|
| `author` | `UserSummary`(`handle`・`nickname`・`hasAvatar`) | 既存の `summaryOf(users の行)` |
| `latestDate` | `YYYY-MM-DD` | `(select max(diary_date) from diaries where user_id = users.id)` |

- 対象: `users` のうち `feedOwnerCondition(viewerId)` を満たし、`latestDate` が null でない行(FR-001、FR-002)。
- 並び: `latestDate` 降順、`handle` 昇順(research.md §2)。
- カーソル: `base64url("<latestDate>|<handle>")`。復号後に `diaryDateSchema`・`handleSchema` で検証し、満たさなければ 422。
- 件数・日付の一覧・本文・絵・タグ・反応・作成時刻を持たない(FR-001a)。

## ノートのページのまとまり(`NotebookSlice`、応答のみ)

| 項目 | 型 | 内容 |
|---|---|---|
| `items` | `ListedDiary[]` | 日付の古い順。各項目は既存の `toListedItems` で作る(いいねの状態・件数を含む) |
| `hasOlder` | boolean | `items[0]` より古い日記があるか。`items` が空なら `false` |
| `hasNewer` | boolean | `items` の最後より新しい日記があるか。`items` が空なら `false` |

- 対象の行: `diaries.user_id = owner.id` かつ `viewableOwnerCondition(viewerId)`(既存の `/users/:handle/diaries` と同じ条件)。
- 境界: `diary_date` の比較だけ(1人1日1件の一意制約 `diaries_user_date_unique`)。
- 読み方と上限は contracts/api.md。`limit` は 1〜50、既定 10。1回で読む行は最大 `2 × limit + 3`。

### 検証の規則

| 入力 | 規則 | 違反 |
|---|---|---|
| `:handle` | `handleSchema` | 404 |
| `date` | `diaryDateSchema`(実在する日付の `YYYY-MM-DD`) | 404(存在しない日記と同じ) |
| `before`・`after` | `diaryDateSchema` | 422 |
| `limit` | 整数 1〜50 | 422 |
| `date`・`before`・`after` の組み合わせ | 同時に1つまで、各キーは1回まで | 422 |

## 共有の型(`packages/shared/src/api.ts`、追加)

```ts
export type NotebookCover = { author: UserSummary; latestDate: string };
export type NotebookCoverPage = { items: NotebookCover[]; nextCursor: string | null };
export type NotebookSlice = { items: ListedDiary[]; hasOlder: boolean; hasNewer: boolean };
```

## 画面の状態(保存しない。`apps/web/src/features/notebook/notebook-state.ts`)

ノートの部品の state にだけ持ち、画面を離れると捨てる(FR-015、FR-018)。

```ts
type Edge = 'more' | 'loading' | 'failed' | 'gone' | 'end';
// more: まだ読んでいない日記がある / loading: 読み込み中 / failed: 失敗(再試行できる)
// gone: 404(閲覧できなくなった)/ end: 本当の端(hasOlder・hasNewer が false)
type NotebookState = {
  items: NotebookItem[];        // 日付の古い順。NotebookItem = ListedDiary & { avatarVersion: number }
  index: number;                // 表示中の位置。-1 = 古い側の仮のページ、items.length = 新しい側の仮のページ
  older: Edge;
  newer: Edge;
  turn: { from: NotebookItem; direction: 'prev' | 'next'; seq: number } | null; // めくれる紙(動きの間だけ)
};
```

### 状態の移り変わり

| 出来事 | 変化 |
|---|---|
| 開いた(指定なし) | `items` = 応答、`index` = 最後、`older` = `hasOlder ? 'more' : 'end'`、`newer` = `'end'` |
| 開いた(`date`) | `items` = 応答、`index` = その日付の位置、`older`/`newer` = `hasOlder`/`hasNewer` から |
| 前へ(`index > 0`) | `index - 1`。`turn` を作る(動きを減らす設定なら作らない) |
| 前へ(`index === 0`、`older` が `more`/`loading`/`failed`/`gone`) | `index = -1`(仮のページ)。`more` なら読み込みを始める |
| 前へ(`index === 0`、`older === 'end'`) | 何もしない(ボタンは使えない状態) |
| 前へ(`index === -1`) | 何もしない |
| 次へ | 前へと対称(`newer`、`items.length`) |
| 古い側の読み込みの成功 | 応答を `items` の先頭に足し、`index` を足した件数だけずらす(`index === -1` だった場合は、足した最後の項目 = 隣の日記を表示)。`older` = `hasOlder ? 'more' : 'end'` |
| 古い側の読み込みの失敗 | `older = 'failed'`(404 は `'gone'`)。`items` と表示中のページは変えない |
| 再試行 | `older = 'loading'` にして読み直す |
| いいねの変化 | 該当する項目の `liked`・`likeCount` を書き換える |
| 動きの終わり・次のめくる操作 | `turn = null`(次の操作では、新しい `turn` に置き換える) |

- 先読み: `index` が `0 + 3` 以下で `older === 'more'` なら古い側を、`items.length - 1 - 3` 以上で `newer === 'more'` なら新しい側を、`limit=20` で読む。
- 新しい側で、仮のページから読み込みに成功した場合は、足した最初の項目を表示する。
- `index === items.length - 1` かつ `newer === 'end'` のとき「最後のページ」。`index === 0` かつ `older === 'end'` のとき「最初のページ」。それ以外で端を表示しない。

## 表示中の位置(URL のみ)

- `/users/:handle?date=YYYY-MM-DD`。`date` は表示中の日記の日付。サーバーにも端末のストレージにも保存しない(FR-016、FR-018)。
- 履歴は `replace` で書き換え、増やさない(research.md §7)。
