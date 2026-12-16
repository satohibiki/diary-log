# Data Model: 表紙・裏表紙へ一度にめくるときに、めくれる紙がノートの上部にしか表示されない不具合の修正

## 保存するデータ

変更なし。DDL・マイグレーション・API・保存形式・端末のストレージ・URL の値は変えない(spec FR-007)。

## 画面の状態(`Notebook.tsx` の部品の中だけ。保存しない)

| 名前 | 種類 | 内容 | 変更 |
| --- | --- | --- | --- |
| `NotebookState`(`notebook-state.ts`) | React の state | 表示中の位置・端・`turn` など | **変更なし**。`jump()`・`flip()`・`jumpLoaded()` の振る舞いは 028 のまま |
| `frame` | React の state `{ seq, style }` | めくりの枠の位置と大きさ(ステージからの相対の top・left・width・height) | 測る規則を contracts/ui.md D1・D2 に置き換える。`seq` が同じ間も、動かない層の紙が変わったら測り直す |
| 出ていく紙の外枠(例: `outgoingBoxRef`) | `useRef` | めくる操作で状態を変える直前の紙の外枠。D1 (2) で使う | **追加**。日記の内容は持たない(数値の矩形だけ) |
| ステージの最小の高さ | `.notebook__stage` の `style.minHeight` | 動きの間だけ、枠の top + height | **追加**(D4)。動きがなければ付けない |

## 矩形の測り方(1箇所で定義する。憲章 VII)

- 対象: `.notebook__stage` の中の `.notebook__page .diary-page, .notebook__page .cover-board`。なければ `.notebook__placeholder`。
- 値: 対象の `getBoundingClientRect()` − ステージの `getBoundingClientRect()`(top・left)と、対象の width・height。
- 動き始めの測定(D1)・動きの途中の測り直し(D2)・出ていく紙の測定の3か所で、同じ関数を使う。
