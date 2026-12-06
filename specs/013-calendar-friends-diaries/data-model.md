# Data Model: カレンダーから「みんなの日記」を見る

## 保存するデータ

**変更なし**。テーブル・列・暗号化の方式・マイグレーションを追加・変更しない(FR-018、SC-007、憲章 II)。閲覧・表示の履歴も保存しない。

| エンティティ | 定義元 | 本機能での扱い |
|--------------|--------|----------------|
| `diaries` | 001・008 | `diary_date`(平文)と `user_id` を読む。カレンダーの印には日付だけを使う。「みんなの日記」は既存の一覧と同じ列を読む |
| `users` | 001 | 所有者の公開設定(`visibility`)を閲覧判定に使う。退会で行が消えると対象から外れる |
| `follows` | 001 | `status = 'approved'` だけを閲覧判定に使う(承認待ちは使わない。FR-004) |
| `blocks` | 001 | どちらの向きのブロックも閲覧判定に使う |
| `diary_likes` | 011 | 「みんなの日記」の各項目の `liked` を、012 と同じく閲覧者自身の行だけから求める |

閲覧判定は `viewableOwnerCondition`(`social/view-policy.ts`)、一覧の対象は `feedOwnerCondition`(`social/feed.ts`、本機能で追加)だけで定義する(research.md §2)。

## 応答の型(`packages/shared/src/api.ts`)

```ts
/**
 * GET /me/diaries?month= の応答(010、013)。どれも日付の古い順で重複なし。
 * favoriteDates は dates の部分集合。followingDates は、閲覧を許可されたフォロー中の人の日記がある日付だけで、
 * 書いた人・件数を持たない(013 FR-007)。dates と重なることがある
 */
export type CalendarMonth = { dates: string[]; favoriteDates: string[]; followingDates: string[] };
```

`GET /feed`(日付の絞り込みを含む)の応答は 012 の `ListedDiaryPage` のまま。

## 表示のみの状態(Web、保存しない)

### カレンダーの日付の状態(`features/calendar/day-state.ts`)

入力: `date`・`today`(端末の日付)・`own = dates.has(date)`・`following = followingDates.has(date)`・`favorite = favoriteDates.has(date)`・`handle`(本人)。

| 条件(上から順に判定) | `kind` | リンク先 `to` |
|------------------------|--------|----------------|
| `date > today` | `future` | `null`(印なし。`own`・`following` を無視) |
| `own && following` | `own-and-following` | `/users/<handle>/diaries/<date>` |
| `own` | `own` | `/users/<handle>/diaries/<date>` |
| `following` | `following` | `/users/<handle>/diaries/<date>` |
| それ以外 | `none` | `/diaries/new?date=<date>` |

クラス・読み上げ・印の対応は contracts/ui.md。

### 日付の画面(`DiaryView`)の状態

| 条件 | 自分の日記の位置 | 「みんなの日記」の欄 |
|------|------------------|----------------------|
| `:handle` が本人、日記の取得に成功 | 日記と本人の操作(今までどおり) | 表示 |
| `:handle` が本人、404、`:date` が今日以前 | 「この日の日記を書く」 | 表示 |
| `:handle` が本人、404、`:date` が未来 | エラー(今までどおり) | 表示 |
| `:handle` が本人、404 以外の失敗 | エラー(今までどおり) | 表示(独立して読み込む。FR-017) |
| `:handle` が他人 | 今までどおり | **表示しない・要求しない**(FR-005) |
| `:date` が日付の形式でない | 今までどおり(エラー) | 表示しない |

### 「みんなの日記」の欄の状態(`DiaryList` の既存の動作)

| 状態 | 表示 |
|------|------|
| 読み込み中 | 何も出さない(既存のまま) |
| 0件 | 「この日のみんなの日記はありません。」 |
| 1件以上 | 各日記(`DiaryCard` + 「いいね」+「この日記を開く」)。続きがあれば「もっと見る」 |
| 失敗 | `ErrorMessage`(接続がないときは接続が必要である旨)。0件の文言は出さない(FR-016) |
