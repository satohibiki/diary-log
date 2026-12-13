# Data Model: 日記のページを、実物の日記帳(ノート)に近い見た目にする

## 保存するデータ

**なし。** DB のテーブル・列、API の要求と応答、共有の型(`packages/shared`)、エクスポート・インポートの形式、端末のストレージは変えない(FR-014)。マイグレーションは不要。

## 表示上のまとまり(保存しない)

### 日記のページ(`article.diary-page`、既存)

| 部分 | 変更 | 内容 |
|---|---|---|
| 紙(`.diary-page` の背景・縁・角) | 変更 | 紙の色 `--page-paper` は変えない。角の丸み 0.5rem、縁 1px `--page-edge` |
| 綴じ(`.diary-page::before`) | 新規 | リングと綴じ穴のタイルを縦に `space` で並べる。中身(`content`)は空文字 |
| 紙の重なり(`.diary-page` の `box-shadow`) | 新規 | 右下へずれた紙2枚の縁と、束の影 |
| 見出し(`.diary-page__heading` など)と中の欄(`.diary-page__sheet` 以下) | 変更なし | 002・008・021・022 のとおり |

### 装飾の値(デザイントークン、`.diary-page` のカスタムプロパティ)

値の唯一の定義場所は `apps/web/src/styles.css` の `.diary-page` の規則とする(憲章 VII)。

| プロパティ | 値(既定) | 幅 30rem 以下 | 意味 |
|---|---|---|---|
| `--ring-pitch` | `2rem` | `1.5rem` | リングの間隔(タイルの高さ) |
| `--ring-tile-w` | `calc(var(--ring-pitch) * 1.4)` | 同左 | タイルの幅 |
| `--ring-overhang` | `calc(var(--ring-pitch) * 0.5)` | 同左 | リングが紙の左の外へ出る量 |
| `--ring-inset` | `calc(var(--ring-pitch) * 0.75)` | 同左 | 綴じ穴が紙の内側に入る量 |
| `--stack-step` | `0.1875rem` | 同左 | 重なった紙1枚分のずれ |
| `--stack-depth` | `calc(var(--stack-step) * 2)` | 同左 | 重なり全体のずれ(右下の外側の余白) |
| `--page-max` | `calc(37rem + 2px)` | 同左 | ページの幅の上限(今の 36rem + 左の内側の余白の増分 1rem + 縁の左右 1px ずつ。1280px で文章欄の幅が 002 と同じになる。Auditor M1) |
| `--page-edge` | `#767676` | 同左 | 紙と重なった紙の縁の色 |
| `--ring-axis` | `calc(var(--ring-pitch) * 0.35)` | 同左 | 紙の外枠の左端から綴じ穴の中心までの距離。ページめくりの回る軸(FR-017。SVG の (34 − 20) / 40。research.md §13) |

既存のトークン(`--page-paper`、`--page-ink`、`--page-line`、`--page-rule`、`--rule-gap`、`--rule-offset`)は値を変えない。

### リングのタイル(`apps/web/src/assets/notebook-ring.svg`、新規)

| 項目 | 値 |
|---|---|
| viewBox | `0 0 56 40`(幅 = 間隔 × 1.4、高さ = 間隔) |
| 紙の左端の位置 | x = 20(= `--ring-overhang` に対応) |
| 綴じ穴 | 中心 (34, 20)、半径 5.5、塗り `#3a3a3a` |
| リングの針金 | 綴じ穴から紙の左端の外(x ≈ 4)へ回り込む曲線。外側の線 `#7a7a7a`・太さ 3、内側の光沢 `#d4d4d4`・太さ 1 |
| 含めないもの | `<script>`、`on*` 属性、`href`/`xlink:href`、`<foreignObject>`、`<style>` の `@import`、外部の URL |

## 状態の移り変わり

装飾は静的な見た目だけで、利用者の操作・データによって変わらない。

## めくる紙(ノート、FR-016〜FR-022。保存しない)

### 状態(`notebook-state.ts`)

023 の `Turn = { from: NotebookItem; direction: 'next' | 'prev'; seq: number }` と、`flip()`・`turnEnded()` の移り変わりは変えない。動きを減らす設定では `turn` を作らない(023 のまま)。

枠の中身は、新しい純粋な関数で決める。

```text
turnLayers(state) → { under: NotebookItem | null; leaf: NotebookItem | 'blank' } | null
  state.turn が null            → null(枠を描かない)
  direction = 'next'            → { under: null, leaf: turn.from }
  direction = 'prev'            → { under: turn.from, leaf: state.items[state.index] ?? 'blank' }
                                   (今のページが仮のページなら 'blank')
```

### 表示の層(`.notebook__stage` の中。上ほど手前)

| 層 | 要素 | 中身 | 動き |
|---|---|---|---|
| 4 | `.notebook__page .diary-page::before`(リング、`z-index: 2`) | 今のページのリングと綴じ穴 | 動かない(FR-019) |
| 3 | `.notebook__leaf`(めくる紙) | `DiaryCard` 1枚の写し、または白紙。`::before`・`box-shadow` なし | 「次」0 → -90deg、「前」-90deg → 0。軸 `--ring-axis`、400ms |
| 2 | `.notebook__under`(下の紙。「前」だけ) | 出ていく日記の `DiaryCard` の写し。`min-height: 100%` | 動かない |
| 1 | `.notebook__turn`(めくりの枠、`z-index: 1`、`overflow: clip`、`aria-hidden`、`inert`、`pointer-events: none`) | 層2・3を入れる | 位置・大きさは今の紙(または仮のページ)の外枠と同じ。めくり始めに1回測る |
| 0 | `.notebook__page`(動かない層) | 今のページの `DiaryListItem`(紙、紙の束、いいね・コメントの行) | 動かない。紙の外の要素はめくり始めに新しいページになる(FR-020) |

枠と写しは、動きの終わり(`animationend`)か `LEAF_TIMEOUT_MS`(1000ms)で取り除く(023 のまま)。
