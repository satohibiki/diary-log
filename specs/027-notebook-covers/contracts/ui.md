# UI Contract: 表紙・裏表紙・矢印のボタン

023 の `specs/023-feed-notebook-flip/contracts/ui.md` と 024 の `specs/024-realistic-notebook-look/contracts/ui.md` を前提に、027 で変える部分だけを定める。ここにないこと(ページの中の構成、読み込みと先読み、仮のページの文、めくる操作の種類と向き、スワイプ・キーの判定)は変えない。

## 1. 表紙・裏表紙の部品(`apps/web/src/features/notebook/Covers.tsx`、新規)

### `FrontCover({ owner, latestDate, avatarVersion })`

```text
<div class="cover-board cover-board--front">           … 板(リング・紙の束は CSS)
  <div class="cover-board__label">                    … 名前のラベル(題箋)
    <AuthorIcon author={owner} version={avatarVersion} />   … img alt="" または既定のアイコン
    <span class="cover-board__name">{nickname}さんのノート</span>{' '}
    <span class="cover-board__latest">最新 {formatJapaneseDate(latestDate)}</span>
  </div>
</div>
```

- 表示する情報は、ニックネーム・プロフィール画像・最新の日付だけ(FR-003〜FR-005)。本文・絵・タグ・件数・反応・ID を置かない。
- ニックネームは React の文字列として描く(FR-027)。
- 部品の中にリンク・ボタン・フォーカスできる要素を置かない。
- `.cover-board__name` は2行で省略してよい(`line-clamp`)。DOM の文字は省略しない(読み上げの名前はニックネーム全体。spec Edge Cases)。

### `BackCover()`

```text
<div class="cover-board cover-board--back"></div>
```

- 利用者の情報・日記の内容を置かない(FR-005)。中は空で、板とリングだけ。

### 見た目(CSS、`styles.css`)

| 要素 | 規則 |
|---|---|
| `.cover-board` | 背景 `--cover-board`(`#4f74a0`)に縦のわずかな濃淡、縁 2px `--cover-edge`、角の丸み 0.5rem、`aspect-ratio: 3 / 4`、`position: relative`。リングの値は `.diary-page` と同じ宣言を共有する |
| `.cover-board::before` | `.diary-page::before` と同じリングと綴じ穴(`notebook-ring.svg`、`space` で縦に並べる、左端から `--ring-overhang` 外へ)。`pointer-events: none` |
| `.cover-board--front` | 後ろの紙の束: `.diary-page` と同じ「右下へずれた紙2枚 + 影」の `box-shadow` |
| `.cover-board--back` | 紙の束を描かず、影だけ |
| `.cover-board__label` | 背景 `--cover-label`(`#fffdf3`)、文字 `--cover-ink`(`#222`)、`border: 3px double var(--cover-ink)`、角の丸み 0.25rem、板の幅の 70%(最大 18rem)、板の上から約 1/4 の位置に中央寄せ。`overflow-wrap: anywhere`。リングの領域に重ならない(左の余白を `--ring-inset` 以上取る) |
| ダークモード | 色を変えない(固定の色。research.md §3) |
| 強制カラー(`forced-colors: active`) | 板・ラベルに `CanvasText` の縁を付け、形が分かるようにする |
| 装飾 | ロゴ・商標・柄を描かない(FR-006)。装飾は背景と疑似要素だけで、読み上げ・フォーカスの対象にしない |

## 2. みんなの日記(`/feed`、`FeedPage`、変更)

```text
<ul class="notebook-covers">
  <li>
    <Link class="notebook-cover" to="/users/:handle">
      <FrontCover owner={author} latestDate={latestDate} avatarVersion={…} />
    </Link>
  </li>
</ul>
```

- 一覧の範囲・並び・「もっと見る」・0冊の文・失敗の表示・「フォローの管理」のリンクは 023 のまま(FR-009)。
- リンクの読み上げ用の名前は、ラベルの見えている文字から作られる「〇〇さんのノート 最新 2026年1月5日」(今と同じ。FR-010)。
- 一覧の格子: 各表紙の幅 9.5rem 以上・15rem 以下で、画面幅に応じて列の数を変える。360px で2列、横スクロールなし(FR-008)。拡大200%でも同じ。
- リンクのフォーカス: 板の外側に既存の `:focus-visible` の輪郭。ホバー・フォーカスで影を少し濃くする(今と同じ)。
- 023 の `.notebook-cover` の枠線のカードの見た目(左の太い線、背景 `--paper`)は取り除く。

## 3. ノート(`Notebook`、変更)

### 受け取る値

`Notebook({ owner, notFound, empty })` — `nickname` の代わりに `owner: UserSummary`(`UserPage` が読んだもの)を受け取る。領域の名前は今と同じ「〇〇さんのノート」。

### 構成

```text
<section role="region" aria-label="〇〇さんのノート" class="notebook">
  <nav aria-label="ページをめくる" class="notebook__controls">   … ページの上の外側に1行(FR-023)
    <button class="notebook__arrow notebook__arrow--prev" aria-label="前のページ" data-notebook-flip>
      <ArrowLeftIcon />   … aria-hidden の SVG
    </button>
    <button class="notebook__arrow notebook__arrow--next" aria-label="次のページ" data-notebook-flip>
      <ArrowRightIcon />
    </button>
  </nav>
  <div class="notebook__stage">
    <div class="notebook__page" key="…">  … 日記のページ(DiaryListItem)/ 表紙(FrontCover)/ 裏表紙(BackCover)
    または 仮のページ(今と同じ)
    <div class="notebook__turn" aria-hidden="true" inert>… 024 のめくりの枠(表紙・裏表紙の写しを含む)
  </div>
  <p class="visually-hidden" aria-live="polite">…読み上げ…</p>
</section>
```

- 「最初のページです」「最後のページです」の文字を取り除く(FR-020)。
- `.notebook__page` の `key`: 日記は日付、表紙は `front`、裏表紙は `back`。

### 矢印のボタン(FR-020〜FR-023)

| 項目 | 規則 |
|---|---|
| 位置 | `.notebook__stage` の前。行の左端に「前のページ」、右端に「次のページ」(`justify-content: space-between`)。ページの紙・表紙・裏表紙に重ねない |
| 名前 | `aria-label="前のページ"` / `aria-label="次のページ"`。中の SVG は `aria-hidden="true"`・`focusable="false"` |
| 大きさ | 縦横 2.75rem(44px)以上。360px・拡大200%でも同じ |
| 見た目 | 丸い枠(`border: 2px solid currentColor`)、`currentColor` の山形の矢印。左は左向き、右は右向き |
| 使えない状態 | `disabled` 属性。見た目は枠を点線(`border-style: dashed`)、不透明度 0.4(色だけに頼らない) |
| 使えない条件 | 「前のページ」: `canFlip(state, 'prev')` が false(表紙・古い側の仮のページ)。「次のページ」: `canFlip(state, 'next')` が false(裏表紙・新しい側の仮のページ) |
| フォーカス | 既存の `:focus-visible` の輪郭。押したボタンが使えない状態になったら、反対側のボタンへフォーカスを移す(023 監査 L1 のまま) |
| キー | `data-notebook-flip`(`FLIP_BUTTON_ATTRIBUTE`)を付け、ボタンにフォーカスがあるときも ←/→ でめくれる(今のまま) |

### 表紙・裏表紙の表示(FR-011〜FR-019)

| 位置 | 表示 | 「前のページ」 | 「次のページ」 |
|---|---|---|---|
| 表紙(`frontCover(state)`) | `FrontCover`(`owner`、`state.latestDate`、開いたときの `avatarVersion`) | 使えない | 最初の日記のページへ |
| 最初の日記のページ(古い側が `end`) | 日記 | 表紙へ | 次の日記へ |
| 最後の日記のページ(新しい側が `end`) | 日記 | 前の日記へ | 裏表紙へ |
| 裏表紙(`backCover(state)`) | `BackCover` | 最後の日記のページへ | 使えない |
| 仮のページ | 今と同じ(読み込み中・失敗と再試行・閲覧できない) | 023 のまま | 023 のまま |
| 日記が0件 | 今と同じ `empty`(表紙・裏表紙・ボタンを出さない。FR-019) | — | — |

- 表紙・裏表紙は、その側の端の状態が `end` のときだけ(FR-015)。`more`・`loading`・`failed`・`gone` では仮のページ。
- ボタン・←/→・スワイプのどれでも同じ(023 FR-007、FR-008 のまま)。

### 読み上げ(`aria-live="polite"` の文。FR-018)

| 位置 | 文 |
|---|---|
| 表紙 | `〇〇さんのノートの表紙。最新 2026年1月5日。これより前のページはありません` |
| 日記のページ | `2026年1月2日のページ`(「最初のページです」「最後のページです」を付けない) |
| 裏表紙 | `裏表紙。これより後ろのページはありません` |
| 仮のページ | 今と同じ |

### めくる動き(FR-016、research.md §5)

| めくり | めくりの枠の中 |
|---|---|
| 最初のページ → 表紙 | 下に最初のページの写し(`DiaryCard`)、上に表紙の写しが `notebook-turn-prev`(左から返ってくる) |
| 表紙 → 最初のページ | 表紙の写しが `notebook-turn-next`(左へ返る)。下の動かない層に最初のページ |
| 最後のページ → 裏表紙 | 最後のページの写しが `notebook-turn-next`。下の動かない層に裏表紙 |
| 裏表紙 → 最後のページ | 下に裏表紙の写し、上に最後のページの写しが `notebook-turn-prev` |

- 枠は 024 のまま(めくり始めに今の紙を測る。測る対象に `.notebook__page .cover-board` を加える)。`aria-hidden="true"`・`inert`。写しの表紙・裏表紙はリングと紙の束を描かない。
- 時間 400ms、動きの途中の操作を受け付ける、動きを減らす設定では枠を作らない(024 のまま)。

### URL(FR-017、research.md §6)

| URL | 開く位置 | 要求 |
|---|---|---|
| `/users/:handle` | 最新のページ | `notebook?limit=10` |
| `/users/:handle?date=D` | D のページ | `notebook?date=D&limit=10` |
| `/users/:handle?cover=front` | 表紙 | `notebook?start=oldest&limit=10` |
| `/users/:handle?cover=back` | 裏表紙 | `notebook?limit=10` |
| 不正(`parseNotebookLocation` が `invalid`) | 「このページは開けません。日記がないか、閲覧できません。」と「最新のページを開く」(`/users/:handle`) | 要求しない |

- めくった後、表示中の位置を URL に書く(`replace`)。表紙 → `?cover=front`、裏表紙 → `?cover=back`、日記 → `?date=D`、仮のページ → 書かない。開いただけでは書かない(今と同じ)。
- 「戻る」「進む」・同じ URL を開き直したときは、URL の位置で開き直す(026 の自分の書き込みの判定はそのまま、比べる値を `locationQuery` の文字列にする)。
- 表紙・裏表紙で開いたときの最新の日付は、応答の `latestDate` を使う。

## 4. 相手のページ(`UserPage`、変更)

- `Notebook` に `owner={user}` を渡す(`nickname` を渡さない)。見出し(プロフィール画像・ニックネーム・ID)は変えない。ノートのボタンの行は見出しの直後に来る(FR-023)。

## 5. アイコン(`apps/web/src/components/icons.tsx`、変更)

- `ArrowLeftIcon`・`ArrowRightIcon`: 既存のアイコンと同じ形式(`aria-hidden="true"`、`focusable="false"`、`stroke="currentColor"`、`viewBox="0 0 24 24"`)の山形。

> **029 で変更(自分のノートの今日のページ)**: 自分のノートでは、裏表紙の前に今日のページが入る(「次のページ」で日記の最後の次が今日のページ、その次が裏表紙)。0件の自分のノートの表紙は、最新の日付のない `FrontCover`(`latestDate` を省略できる)を表示する。ほかの表紙・裏表紙の決定は変えていない。本文の決定は書き換えていない。詳細は `specs/029-my-notebook-today-entry/contracts/ui.md`。
