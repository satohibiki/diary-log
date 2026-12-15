# Data Model: ノートの表紙・裏表紙へ一度にめくるボタン

**保存するデータはない。** DDL・マイグレーション・API の型(`NotebookSlice`)・エクスポート/インポートの形式・端末のストレージは変えない(FR-019)。URL の値も 027 のまま(`?cover=front` / `?cover=back`)。ここでは、画面の状態(メモリだけ)の変更を定義する。

## 1. API の型

変更なし。027 の `NotebookSlice = { items; hasOlder; hasNewer; latestDate }` と、027 で加えた読み方 `start=oldest` をそのまま使う(research.md §2)。

| 目的 | 要求 | 応答で必ず成り立つこと |
|---|---|---|
| 表紙へ移るために古い側の端を読む | `GET /users/:handle/notebook?start=oldest&limit=10` | `hasOlder === false` |
| 裏表紙へ移るために新しい側の端を読む | `GET /users/:handle/notebook?limit=10` | `hasNewer === false` |

応答の検証は今の `toItems()`(件数・`latestDate` の検証。満たさなければ読み込みの失敗)のまま。状態の端は、応答の `hasOlder`/`hasNewer` から決める(「必ず `false`」を前提に `end` を決め打ちしない。憲章 VIII)。

## 2. 画面の状態(`notebook-state.ts`)

### `NotebookState`(フィールドを1つ加える)

```ts
export type NotebookState = {
  items: NotebookItem[];      // 日付の古い順(027 のまま)
  index: number;              // -1 〜 items.length(027 のまま)
  older: Edge;
  newer: Edge;
  turn: Turn | null;
  seq: number;
  latestDate: string | null;
  /** 028: 表紙・裏表紙へ移るために、その側の端を読んでいる・読めなかった(再試行で同じ読み方をする)。それ以外は null */
  jumping: Side | null;
};
```

`openState()` は `jumping: null` で作る。

### めくる紙(`Turn` に続けて返す白紙の数を加える)

```ts
export type Sheet = NotebookItem | 'front' | 'back' | 'blank';
/** blanks: 続けて返す白紙の数。1枚のめくりは 0、表紙・裏表紙へ一度に移るときは RIFFLE_BLANKS */
export type Turn = { from: Sheet; direction: Direction; seq: number; leaf: Sheet; blanks: number };

/** 028: 続けて返す白紙の数(日記の件数によらない。FR-009) */
export const RIFFLE_BLANKS = 3;
```

### 関数(すべて副作用なし)

| 関数 | 028 での規則 |
|---|---|
| `jump(s, target: 'front' \| 'back', reducedMotion)` | **新規**。下の表 |
| `jumpLoaded(s, side, items, hasOlder, hasNewer, latestDate)` | **新規**。`s.jumping !== side` なら `s` を返す(取り消された読み込みの応答を捨てる)。そうでなければ `items` を置き換え、`index` を `side === 'older' ? -1 : items.length`、`older = edgeOf(hasOlder)`、`newer = edgeOf(hasNewer)`、`latestDate` を更新、`jumping = null`。`turn`・`seq` は変えない(動きの途中に届いても動きを止めない) |
| `jumpFailed(s, side, notFound)` | **新規**。`s.jumping !== side` なら `s`。そうでなければ `[side] = notFound ? 'gone' : 'failed'`(`jumping` は残す。再試行で同じ読み方をする) |
| `jumpRetry(s, side)` | **新規**。`s.jumping !== side` なら `s`。そうでなければ `[side] = 'loading'` |
| `flip(s, d, reducedMotion)` | `jumping` を取り消す(下の「取り消し」)。`turn` に `blanks: 0` を入れる。それ以外は 027 のまま |
| `loaded(s, side, …)` | `s.jumping === side` なら `s` を返す(先読みの応答で、仮のページから隣の日記へ移らないように。research.md §4)。それ以外は 027 のまま |
| `loadFailed(s, side, …)` | `s.jumping === side` なら `s` を返す。それ以外は 027 のまま |
| `turnLayers(s)` | 戻り値を `{ under, leaves: Sheet[] }` にする(`leaves` は返る順)。「次」: `leaves = [leaf, 'blank' × blanks]`。「前」: `leaves = ['blank' × blanks, leaf]`。`under` は 027 のまま(「次」は `null`、「前」は `from`。`from` が `'blank'` なら `null`) |
| `wantsPrefetch(s)` | 変えない(`jumping` の側は `loading`・`failed`・`gone` のため、先読みを求めない) |
| `frontCover`・`backCover`・`canFlip`・`sheetAt`・`positionOf`・`turnEnded`・`retry`・`likeChanged`・`consumeOwnWrite` | 変えない |

#### `jump(s, 'front', reducedMotion)`(`'back'` は左右・`prev`/`next`・`older`/`newer`・`-1`/`items.length` を入れ替える)

| # | 条件 | 結果 |
|---|---|---|
| 1 | `s.items.length === 0` または `frontCover(s)` | `s`(何もしない) |
| 2 | `s.jumping === 'older'` かつ `s.older === 'loading'` | `s`(同じ読み込みを重ねない) |
| 3 | `s.older === 'end'` かつ `s.index === 0` | `flip(s, 'prev', reducedMotion)`(表紙が隣。1枚のめくり。FR-008) |
| 4 | `s.older === 'end'` | 取り消しの後、`index = -1`、`seq + 1`、動き(下)。`jumping = null` |
| 5 | それ以外(`more`・`failed`・`gone`、または取り消し後の `loading`) | 取り消しの後、`index = -1`、`older = 'loading'`、`jumping = 'older'`、`seq + 1`、動き(下) |

- **動き**: `from = sheetAt(s, s.index)`(動き出す前の位置で)。`from` が `null`(仮のページ)または `reducedMotion` なら `turn = null`。そうでなければ `turn = { from, direction: 'prev', seq, leaf: sheetAt(新しい状態, -1) ?? 'blank', blanks: RIFFLE_BLANKS }`(# 4 では `'front'`、# 5 では `'blank'`)。
- `'back'` の動き: `turn = { from, direction: 'next', seq, leaf: from, blanks: RIFFLE_BLANKS }`(返るのは今の紙と白紙。行き先は動かない層に見える)。
- **取り消し**(`flip`・`jump` の先頭で行う): `s.jumping` が `null` でなく、今の操作がその読み込みを続けるもの(# 2)でなければ、`jumping = null` にし、その側が `loading` なら `more` に戻す(先読みが改めて読めるように)。`failed`・`gone` はそのまま。

### 状態の移り変わり(例)

日記 10件(1/1〜1/10)、すべて読み込み済み(両端 `end`)、1/10 のページ(`index 9`):

```text
1/10(9) ──表紙へ──▶ 表紙(-1)            turn: prev, from=1/10, leaf=front, blanks=3
表紙(-1) ──裏表紙へ──▶ 裏表紙(10)         turn: next, from=front, leaf=front, blanks=3
1/1(0)  ──表紙へ──▶ 表紙(-1)            flip と同じ(blanks=0)
1/10(9) ──裏表紙へ──▶ 裏表紙(10)         flip と同じ(blanks=0)
```

日記 30件、最新の 10件(1/21〜1/30)を読み込み済み(`older = 'more'`)、1/30 のページ(`index 9`):

```text
1/30(9) ──表紙へ──▶ 仮のページ(-1, older=loading, jumping=older)   turn: prev, leaf=blank, blanks=3
   ──jumpLoaded(older, [1/1〜1/10], hasOlder=false, hasNewer=true)──▶ 表紙(-1, older=end, newer=more, items=1/1〜1/10)
   ──jumpFailed(older, notFound=false)──▶ 仮のページ(-1, older=failed, jumping=older)。表紙は出さない(FR-015)
        ──再試行: jumpRetry(older) → 同じ要求──▶ 成功すれば表紙
   ──(読み込み中に)次のページ──▶ 1/21(0)。jumping=null、older=more。後から届いた応答は jumpLoaded が捨てる
```

表紙を表示中(`?cover=front` で開いた。`items = 1/1〜1/10`、`newer = 'more'`):

```text
表紙(-1) ──裏表紙へ──▶ 仮のページ(10, newer=loading, jumping=newer)   turn: next, from=front, leaf=front, blanks=3
   ──jumpLoaded(newer, [1/21〜1/30], hasOlder=true, hasNewer=false)──▶ 裏表紙(10, older=more, newer=end, items=1/21〜1/30)
```

## 3. 部品の中の値(`Notebook.tsx`、保存しない)

| 値 | 型 | 規則 |
|---|---|---|
| `pressedRef` | `'prev' \| 'next' \| 'front' \| 'back' \| null` | 直前にボタンで押した操作。押したボタンが使えない状態になったら、`prev`・`front` は「次のページ」へ、`next`・`back` は「前のページ」へフォーカスを移す(FR-017) |
| `jumpTokenRef` | `number` | 表紙・裏表紙へ移る読み込みの通し番号。応答は、番号が今のものと同じときだけ `jumpLoaded`/`jumpFailed` に渡す(古い要求の応答を捨てる。状態の `jumping` の確認と二重に守る) |

## 4. 見た目の値(`styles.css`)

| 名前 | 値 | 用途 |
|---|---|---|
| 1枚の時間 | `400ms`(024 のまま) | 続けて返る紙の1枚ずつ |
| 曲線 | `ease-in-out`(024 のまま) | 同上 |
| 間隔 | `120ms` | `.notebook__leaf--order-1`〜`-3` の `animation-delay`(120ms・240ms・360ms) |
| 全体の時間 | 760ms | 400 + 120 × 3(FR-010 の 1秒以内) |
| 白紙 | `.notebook__leaf--blank`(027 のまま) | 途中の紙 |
| ボタンの大きさ | `.notebook__arrow`(2.75rem 以上、027 のまま) | 「表紙へ」「裏表紙へ」 |
