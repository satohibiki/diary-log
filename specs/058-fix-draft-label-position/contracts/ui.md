# UI Contract: 「下書き」ラベルの場所(058)

この文書は、057 `specs/057-diary-drafts/contracts/ui.md` §2 の「置く場所」を置き換える。部品(`DraftLabel`)・文言・見た目・読み上げ・出す条件・対象の画面は 057 §2 のまま。

## 1. 閲覧の見出しの行(`DiaryCard`)

対象: 閲覧画面、自分のノートの日記のページ、自分の日記の一覧(利用者の画面・検索の結果・お気に入り・みんなの日記の一覧・新しい反応)。`diary.draft` のときだけ。

```tsx
<header className="diary-page__heading">
  <h2>{年月日}</h2>
  <FavoriteStar … />
  <p className="diary-page__author">…</p>
  {diary.draft && <DraftLabel />}   {/* 最後の子 */}
</header>
```

- 日付欄(`day`)は日付の文字(`formatDiaryDay`)だけにする。ラベルを入れない。
- 見出しの行のほかの子とその順は変えない(021・010)。
- 公開済みでは `header` の子は今と同じ(`h2`、星、`p`)。

## 2. 記入の年の行(`DiaryForm`)

対象: 記入画面・編集画面・ノートの今日のページ。`serverDraft`(下書きの続き・下書きの編集)のときだけラベルを出す。

```tsx
<div className="diary-page__year-row">
  <p className="diary-page__year">{年}年</p>
  {serverDraft && <DraftLabel />}   {/* 最後の子 */}
</div>
```

- ラベルがないときも `div.diary-page__year-row` で包む。見た目は今と同じ(年の文字の位置、行の下の余白 0.5rem)。
- 日付欄(`day`)にはラベルを入れない(`label`・整形した日付・`input[type=date]` だけ)。

## 3. 配置(CSS)

| 規則 | 値 |
|---|---|
| `.draft-label` | `margin-left: auto`(右端に寄せる)、`align-self: flex-start`(行の上端にそろえる)。ほかは 057 のまま(枠線 2px・文字 0.875rem・太字・`nowrap`・`forced-colors` で `CanvasText` の枠線) |
| `.diary-page__year-row`(新規) | `display: flex; flex-wrap: wrap; align-items: flex-start; gap: 0 1rem; margin: 0 0 0.5rem` |
| `.diary-page__year-row .diary-page__year` | `margin: 0`(行の余白は `.diary-page__year-row` が持つ) |
| `.diary-page__heading` | 変えない(既存の `flex-wrap: wrap`) |
| `.diary-page__day` | 057 で加えた `flex-wrap: wrap`・`row-gap` を取り除く(057 の前の規則に戻す) |

- 幅が足りないとき、ラベルは次の行に折り返し、その行の右端に寄る。ほかの文字と重ならない。横にはみ出さない(FR-003、FR-009)。
- ラベルの有無で、`.diary-page__day`・`.diary-page__weather` の幅と左端は変わらない(FR-004)。

## 4. 読み上げ

- ラベルは行の最後の子のため、記入では「2027年」→「下書き」、閲覧では日付・お気に入り・書いた人 →「下書き」の順に読まれる(FR-008)。`aria-hidden` にしない。

## 5. 変えないもの

- 案内(「書きかけ・下書きの絵日記があります」)のリンクの「(下書き)」。
- ラベルを出す条件(057 FR-016・FR-017)。
- `DiaryPage` の props と構成(絵の枠・日付欄と天気欄の行・文章欄)。
