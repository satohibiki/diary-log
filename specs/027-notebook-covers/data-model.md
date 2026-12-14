# Data Model: 日記帳(ノート)に表紙と裏表紙を付け、めくる操作を矢印にする

**保存するデータはない。** DDL・マイグレーション・エクスポート/インポートの形式・端末のストレージは変えない(FR-025)。ここでは、API の応答の型、画面の状態(メモリだけ)、URL の値、見た目の値を定義する。

## 1. API の型(`packages/shared/src/api.ts`)

```ts
/** 023: ノートのページのまとまり。items は日付の古い順。
 *  027: latestDate = 閲覧者が閲覧できる、その人の日記のうち最新の日付(表紙のラベル用)。0件なら null */
export type NotebookSlice = { items: ListedDiary[]; hasOlder: boolean; hasNewer: boolean; latestDate: string | null };
```

| フィールド | 型 | 規則 |
|---|---|---|
| `latestDate` | `string \| null`(`YYYY-MM-DD`) | `items` を読んだのと同じトランザクション・同じ閲覧条件で読んだ `max(diary_date)`。`items` が空でも、閲覧できる日記があれば値を持つ(例: `before` で古い側に何もないとき)。閲覧できる日記が0件なら `null` |

`NotebookCover`(`{ author, latestDate }`)・`NotebookCoverPage` は変えない。

**検証(Web)**: `toItems()` と同じ場所で、`latestDate` が `null` か `diaryDateSchema` を満たす文字列であることを確かめ、満たさなければ読み込みの失敗にする(憲章 VIII。空欄や今日の日付で補わない)。

## 2. 表示中の位置(画面の状態、`notebook-state.ts`)

`NotebookState` の構造は 023・024 のまま。`latestDate` だけを加える。

```ts
export type NotebookState = {
  items: NotebookItem[];      // 日付の古い順
  index: number;              // -1 〜 items.length(下の表)
  older: Edge;                // 'more' | 'loading' | 'failed' | 'gone' | 'end'
  newer: Edge;
  turn: Turn | null;
  seq: number;
  latestDate: string | null;  // 027: 最後に受け取った応答の latestDate
};
```

### `index` の意味(research.md §4)

| `index` | 条件 | 表示 | `positionOf()` |
|---|---|---|---|
| `-1` | `older === 'end'` | 表紙 | `{ kind: 'front' }` |
| `-1` | それ以外 | 古い側の仮のページ | `null` |
| `0`〜`items.length - 1` | — | 日記のページ | `{ kind: 'date', date }` |
| `items.length` | `newer === 'end'` | 裏表紙 | `{ kind: 'back' }` |
| `items.length` | それ以外 | 新しい側の仮のページ | `null` |

`items.length === 0` の状態では、部品は表紙・裏表紙を描かず「まだ絵日記がありません」を表示する(FR-019)。

### 関数(すべて副作用なし)

| 関数 | 027 での規則 |
|---|---|
| `openState(items, hasOlder, hasNewer, latestDate, index?)` | `latestDate` を受け取る。`index` の既定は `items.length - 1`(最新のページ)。表紙で開くときは `-1`、裏表紙は `items.length` を渡す |
| `frontCover(s)` | `s.index === -1 && s.older === 'end' && s.items.length > 0` |
| `backCover(s)` | `s.index === s.items.length && s.newer === 'end' && s.items.length > 0` |
| `canFlip(s, 'prev')` | `s.index > -1`(表紙・古い側の仮のページでは false) |
| `canFlip(s, 'next')` | `s.index < s.items.length`(裏表紙・新しい側の仮のページでは false) |
| `flip(s, d, reducedMotion)` | `index` を ±1。動きの紙は下の「めくる紙」 |
| `loaded(s, 'older', added, hasMore, latestDate)` | `items` の前に足す。`index === -1` なら `added.length - 1`(空なら `-1` のまま = 端が確認されれば表紙)、それ以外は `index + added.length`。`latestDate` を更新 |
| `loaded(s, 'newer', added, hasMore, latestDate)` | `items` の後ろに足す。`index` は変えない(仮のページで空なら、そのまま = 端が確認されれば裏表紙)。`latestDate` を更新 |
| `loadFailed`・`retry`・`wantsPrefetch`・`likeChanged`・`turnEnded` | 変えない |
| `positionOf(s)` | 上の表の `positionOf()` |
| `isFirst`・`isLast` | **取り除く**(023 FR-009 の置き換え) |

### めくる紙(024 の `Turn` の型を広げる。research.md §5)

```ts
/** めくる紙・下に敷く紙になれるもの。'blank' は仮のページへ「前」にめくるときの白紙 */
export type Sheet = NotebookItem | 'front' | 'back' | 'blank';
export type Turn = { from: Sheet; direction: Direction; seq: number; leaf: Sheet };
```

| 関数 | 規則 |
|---|---|
| `sheetAt(s, index)` | 日記 / `'front'`(`index === -1` かつ `older === 'end'`)/ `'back'`(`index === items.length` かつ `newer === 'end'`)/ `null`(仮のページ) |
| `flip()` の `turn` | `from = sheetAt(s, s.index)`。`from` が `null` または動きを減らす設定なら `turn: null`。「次」: `leaf = from`。「前」: `leaf = sheetAt(s, 新しい index) ?? 'blank'` |
| `turnLayers(s)` | 「次」: `{ under: null, leaf }`。「前」: `{ under: from, leaf }` |

### 状態の移り変わり(例: 日記3件 1/1・1/2・1/3、両端 `end`)

```text
表紙(-1) ──次──▶ 1/1(0) ──次──▶ 1/2(1) ──次──▶ 1/3(2) ──次──▶ 裏表紙(3)
表紙(-1) ◀──前── 1/1(0) ◀──前── 1/2(1) ◀──前── 1/3(2) ◀──前── 裏表紙(3)
表紙で「前」、裏表紙で「次」: 何もしない(ボタンは disabled)
```

古い側が `more` のとき(例: `?date=` で開いた):

```text
1/1(0) ──前──▶ 仮のページ(-1, loading) ──読み込み: 0件・hasOlder=false──▶ 表紙(-1, end)
                                      ──読み込み: 失敗──▶ 仮のページ(-1, failed)。表紙は出さない(FR-015)
                                      ──読み込み: 5件──▶ 最も新しい追加分のページ(4)
```

## 3. URL の値(`notebook-url.ts`。research.md §6)

```ts
export type NotebookLocation =
  | { kind: 'latest' }
  | { kind: 'date'; date: string }
  | { kind: 'front' }
  | { kind: 'back' }
  | { kind: 'invalid' };
export function parseNotebookLocation(params: URLSearchParams): NotebookLocation;
/** 表示中の位置を URL のクエリにする。仮のページ(null)は null(書かない) */
export function locationQuery(position: Position | null): Record<string, string> | null;
```

| URL のクエリ | 結果 |
|---|---|
| なし(`date`・`cover` 以外のキーは無視) | `latest` |
| `date=2026-01-02` | `date` |
| `cover=front` | `front` |
| `cover=back` | `back` |
| `cover=` 空・`cover=FRONT`・`cover=middle` など | `invalid` |
| `cover=front&cover=back`、`date=…&date=…` | `invalid` |
| `cover=front&date=2026-01-02` | `invalid` |
| `date=2026-13-01` など `diaryDateSchema` を満たさない | `invalid` |

`Position = { kind: 'date'; date } | { kind: 'front' } | { kind: 'back' }`(`positionOf()` の戻り値と同じ型)。
`locationQuery`: `date` → `{ date }`、`front` → `{ cover: 'front' }`、`back` → `{ cover: 'back' }`。
026 の自分の書き込みの記録(`ownWritesRef`)には `new URLSearchParams(locationQuery(...)).toString()` の文字列を入れ、`consumeOwnWrite` は文字列の比較のまま使う。

## 4. 表紙の表示に使う値(保存しない)

| 値 | 出どころ | 使う場所 |
|---|---|---|
| `owner: UserSummary`(`handle`・`nickname`・`hasAvatar`) | 一覧: `NotebookCover.author`。ノート: `UserPage` が読む `GET /users/:handle`(既存) | ラベルのプロフィール画像・「〇〇さんのノート」 |
| `latestDate` | 一覧: `NotebookCover.latestDate`。ノート: `NotebookState.latestDate` | ラベルの「最新 2026年1月5日」 |
| `avatarVersion` | `nextAvatarVersion()`(021)。ノートでは開いたときに1つ採る | `AuthorIcon` の画像の URL |

## 5. 見た目の値(デザイントークン、`styles.css`)

| 名前 | 値 | 定義の場所 | 用途 |
|---|---|---|---|
| `--cover-board` | `#4f74a0` | `.cover-board` | 板の色(ライト・ダーク共通。research.md §3) |
| `--cover-edge` | `#3d5b82` | `.cover-board` | 板の縁(2px) |
| `--cover-label` | `#fffdf3` | `.cover-board` | ラベルの背景 |
| `--cover-ink` | `#222222` | `.cover-board` | ラベルの文字・枠の線 |
| `--ring-pitch`・`--ring-tile-w`・`--ring-overhang`・`--ring-inset`・`--ring-axis`・`--stack-step`・`--stack-depth`・`--page-max`・`--page-paper`・`--page-edge` | 024 のまま | `.diary-page, .cover-board`(セレクターを広げるだけ。定義は1箇所) | リング・紙の束・幅を、ページと表紙で同じにする |
| 縦横比 | `3 / 4` | `.cover-board` | 表紙・裏表紙の形 |
| 矢印のボタンの大きさ | `2.75rem`(44px)以上 | `.notebook__arrow` | FR-021 |

`cover-look.test.ts` で、`styles.css` から上の色を読み、research.md §3 の比を確かめる。
