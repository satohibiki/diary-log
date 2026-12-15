# UI Contract: 「表紙へ」「裏表紙へ」のボタンと、続けてめくる動き

027 の `specs/027-notebook-covers/contracts/ui.md`(以下 027 UI)と 024 の `specs/024-realistic-notebook-look/contracts/ui.md` を前提に、028 で変える部分だけを定める。ここにないこと(表紙・裏表紙の部品と見た目、「前のページ」「次のページ」の見た目と振る舞い、1枚のめくりの動き、仮のページの文、URL の形、読み上げの文、キー・スワイプの判定)は変えない。

API の契約は変えない(027 の `contracts/api.md` のまま。research.md §2)。

## 1. 矢印の行(`nav.notebook__controls`、変更)

### 構成

```text
<nav aria-label="ページをめくる" class="notebook__controls">
  <button class="notebook__arrow notebook__arrow--front" aria-label="表紙へ" data-notebook-flip>
    <ArrowToStartIcon />   … aria-hidden の SVG(縦線 + 左向きの山形)
  </button>
  <button class="notebook__arrow notebook__arrow--prev" aria-label="前のページ" data-notebook-flip>   … 027 のまま
    <ArrowLeftIcon />
  </button>
  <button class="notebook__arrow notebook__arrow--next" aria-label="次のページ" data-notebook-flip>   … 027 のまま
    <ArrowRightIcon />
  </button>
  <button class="notebook__arrow notebook__arrow--back" aria-label="裏表紙へ" data-notebook-flip>
    <ArrowToEndIcon />     … aria-hidden の SVG(右向きの山形 + 縦線)
  </button>
</nav>
```

- DOM の順(= Tab の順)は「表紙へ」「前のページ」「次のページ」「裏表紙へ」。
- 日記が0件のノートでは、027 のまま行そのものを描かない(FR-005)。

### 「表紙へ」「裏表紙へ」のボタン(FR-001〜FR-005)

| 項目 | 規則 |
|---|---|
| 位置 | 行の左端に「表紙へ」、その右に「前のページ」。行の右端に「裏表紙へ」、その左に「次のページ」。左の2つと右の2つの間は空ける(`.notebook__arrow--prev { margin-inline-end: auto }`)。ページの紙・表紙・裏表紙に重ねない(027 のまま行は `.notebook__stage` の前) |
| 名前 | `aria-label="表紙へ"` / `aria-label="裏表紙へ"`。中の SVG は `aria-hidden="true"`・`focusable="false"`。見えている文字はない |
| 記号 | `icons.tsx` の `ArrowToStartIcon`(`M6 5v14` の縦線と `M18 5l-7 7 7 7` の山形)・`ArrowToEndIcon`(`M18 5v14` と `M6 5l7 7-7 7`)。既存のアイコンと同じ形式(`viewBox="0 0 24 24"`、`stroke="currentColor"`)。具体的な座標は見た目の調整として変えてよいが、「縦線 + 山形」の形は変えない |
| 大きさ・枠 | `.notebook__arrow` のまま(縦横 2.75rem 以上、丸い枠 `border: 2px solid currentColor`)。360px・拡大200%でも同じ |
| 使えない状態 | `disabled` 属性(読み上げで「使用不可」)。見た目は `.notebook__arrow:disabled` のまま(点線の枠、不透明度 0.4) |
| 使えない条件 | 「表紙へ」: `frontCover(state)`。「裏表紙へ」: `backCover(state)`。それ以外(日記のページ、仮のページ、反対側の表紙・裏表紙)では使える |
| 押したとき | `jump(state, 'front' \| 'back', prefersReducedMotion())`。めくる操作をしたことにする(`interactedRef = true`。URL を書く) |
| フォーカス | 既存の `:focus-visible` の輪郭。押したボタンが使えない状態になったら、「表紙へ」は「次のページ」へ、「裏表紙へ」は「前のページ」へフォーカスを移す(FR-017。027 の「前のページ」「次のページ」の処理を一般化) |
| キー | `data-notebook-flip` を付け、このボタンにフォーカスがあるときも ←/→ で1枚めくれる(023 FR-007。spec Edge Cases)。Enter・Space はボタンの既定の動き |

### 行の CSS(`styles.css`、変更)

| セレクター | 規則 |
|---|---|
| `.notebook__controls` | `display: flex; align-items: center; gap: 0.5rem;`(`justify-content: space-between` を外す)。折り返さない |
| `.notebook__arrow--prev` | `margin-inline-end: auto`(左の2つと右の2つを分ける) |

## 2. 表紙・裏表紙へ移る振る舞い(FR-007〜FR-018)

### 結果の表(日記 1/1〜1/10 のノート)

| 今の表示 | 押すボタン | その側の端 | 結果 | 動き |
|---|---|---|---|---|
| 1/2〜1/10 のページ | 表紙へ | `end` | 表紙 | 続けてめくる(白紙3枚 → 表紙) |
| 1/1 のページ | 表紙へ | `end` | 表紙 | 1枚のめくり(027 の「前のページ」と同じ) |
| 裏表紙 | 表紙へ | `end` | 表紙 | 続けてめくる(下に裏表紙の写し、白紙3枚 → 表紙) |
| 日記のページ・裏表紙 | 表紙へ | `more`・`failed`・`gone` | 古い側の仮のページ(読み込み中) → 読み込み成功で表紙 / 失敗で失敗と「再試行」 | 続けてめくる(白紙4枚)。終わると仮のページ |
| 古い側の仮のページ(失敗など) | 表紙へ | `failed`・`gone`・`more` | 読み込み中 → 表紙 / 失敗 | なし(仮のページから出る動きは作らない。027 のまま) |
| 表紙 | 表紙へ | — | (使えない) | — |
| 1/1〜1/9 のページ | 裏表紙へ | `end` | 裏表紙 | 続けてめくる(今の紙 → 白紙3枚が左へ返る) |
| 1/10 のページ | 裏表紙へ | `end` | 裏表紙 | 1枚のめくり(027 の「次のページ」と同じ) |
| 表紙 | 裏表紙へ | `end` | 裏表紙 | 続けてめくる(表紙 → 白紙3枚が左へ返る) |
| 日記のページ・表紙 | 裏表紙へ | `more`・`failed`・`gone` | 新しい側の仮のページ(読み込み中) → 裏表紙 / 失敗 | 続けてめくる。返り終えると仮のページ |
| 裏表紙 | 裏表紙へ | — | (使えない) | — |

- 表紙・裏表紙は、その側の端が `end`(サーバーが `hasOlder`/`hasNewer` を `false` と返した)のときだけ(027 FR-015、本仕様 FR-014)。
- 読み込みは、表紙へは `notebook?start=oldest&limit=10`、裏表紙へは `notebook?limit=10`(027 の開くときの要求と同じ。`openQuery()` で組み立てる)。途中の日記を読む要求(`before=`・`after=` を続けること)はしない(FR-009、FR-014)。
- 読み込みに成功したら、読み込んだ範囲をその応答で置き換える(027 で `?cover=` を開いたときと同じ状態)。その後の先読み・めくりは 027 のまま。
- 仮のページの「再試行」は、`state.jumping` がその側のときは同じ端の読み込みをやり直す(`before=`/`after=` の先読みではない)。それ以外は 027 のまま。
- 読み込みの間に別のめくる操作(矢印・反対側のボタン・←/→・スワイプ)をしたら、その操作を行い、待っていた応答は捨てる(FR-015)。
- 所有者を閲覧できなくなっていた(404)ときは、027 の仮のページの「閲覧できなくなった可能性があります」の文(FR-015)。

### 続けてめくる動き(FR-007、FR-009〜FR-013。research.md §3)

```text
<div class="notebook__turn notebook__turn--prev notebook__turn--riffle" aria-hidden="true" inert>   … 024 の枠
  <div class="notebook__under">…今の紙の写し(「表紙へ」のときだけ)…</div>
  <div class="notebook__leaf notebook__leaf--prev notebook__leaf--blank notebook__leaf--order-0"></div>
  <div class="notebook__leaf notebook__leaf--prev notebook__leaf--blank notebook__leaf--order-1"></div>
  <div class="notebook__leaf notebook__leaf--prev notebook__leaf--blank notebook__leaf--order-2"></div>
  <div class="notebook__leaf notebook__leaf--prev notebook__leaf--order-3">…表紙の写し(端が未確認なら白紙)…</div>
</div>
```

| 項目 | 規則 |
|---|---|
| 紙の並び | `turnLayers(state).leaves`(返る順)。各紙に返る順のクラス `notebook__leaf--order-0`〜`-3` を付ける |
| 重なりの順 | 「前」(表紙へ): DOM の順 = 返る順(後に返る紙ほど上)。「次」(裏表紙へ): DOM の順 = 返る順の逆(最初に返る今の紙が一番上) |
| 1枚の動き | 024 のまま(`notebook-turn-prev` / `notebook-turn-next`、400ms、`ease-in-out`、軸は `--ring-axis`、白紙は `.notebook__leaf--blank`) |
| 間隔 | `.notebook__leaf--order-1` は `animation-delay: 120ms`、`-2` は 240ms、`-3` は 360ms。白紙の `div` と、日記・表紙・裏表紙の写しの `.diary-page`/`.cover-board` の両方に当てる |
| 待ち時間の形 | 続けてめくる動きの紙は `animation-fill-mode: both`(待ち時間の間も始めの形。「前」は真横で見えない、「次」は重なって見える) |
| 途中の紙 | 白紙だけ。日記の内容・件数を描かない(FR-009) |
| 終わり | 最後に返る紙(`order-3`)の `animationend` で `turnEnded(seq)`。ほかの紙の `animationend` では片付けない。`animationend` が来ないときは今の `LEAF_TIMEOUT_MS`(1000ms)で片付ける |
| 全体の時間 | 760ms(FR-010) |
| 枠 | 024 のまま(めくり始めに動かない層の今の紙・表紙・仮のページを測る、`aria-hidden="true"`・`inert`、はみ出しは切り取る)。矢印の行は枠の外 |
| 動きを減らす設定 | 枠を作らない(`turn: null`)。CSS でも `.notebook__turn` を表示しない(024 のまま) |
| 1枚のめくり | `blanks: 0` のときは、027 のまま紙1枚(`order-0`、遅れなし) |

### 読み上げ(FR-013)

- 027 の `aria-live="polite"` の文のまま。`jump()` で位置が変わったときに1回だけ、表紙・裏表紙(または仮のページの「ページを読み込んでいます」)の文になる。動きの途中の紙は読まない。

### URL(FR-016)

- 027 のまま。表紙・裏表紙を表示したら `?cover=front` / `?cover=back` を `replace` で書く(履歴を増やさない。1枚ずつのめくりと同じ)。仮のページの間は書かない。

## 3. アイコン(`apps/web/src/components/icons.tsx`、変更)

- `ArrowToStartIcon`・`ArrowToEndIcon` を加える(§1 の記号)。既存の `Icon` の部品を使う。

> **029 で変更(自分のノートの今日のページ)**: 自分のノートでは「裏表紙へ」の手前に今日のページがあり、今日のページから「裏表紙へ」は返る紙1枚、日記のページから「裏表紙へ」は今の紙＋白紙3枚で、めくる枠に今日のページの入力欄・文字は入らない。0件の自分のノートにもボタンの行がある(028 FR-005 の自分のノートの部分の置き換え)。他人のノートは変わらない。本文の決定は書き換えていない。詳細は `specs/029-my-notebook-today-entry/contracts/ui.md`。
