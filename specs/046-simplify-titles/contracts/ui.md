# UI Contract: 画面の見出しを簡素にし、スマートフォンでは小さくする

**Feature**: `046-simplify-titles`

本機能の外部との約束は、画面の DOM・名前・見た目だけ。API の約束は変えない。

## C1 「いいね」・コメントのページ(`DiarySubpage`)

上から次の順(042 / 043 FR-003 の順は変えない)。

```html
<p class="back-link-row">
  <a href="/users/:handle/diaries/:date" class="icon-link back-link">
    <svg class="icon" aria-hidden="true" focusable="false">…左向きの山形…</svg>
    <span class="icon-link__name">日記に戻る</span>
  </a>
</p>
<h1>いいね</h1>           <!-- kind="comments" では「コメント」 -->
<!-- 日記(DiaryWithIcons)・アイコンの列・中身は変更なし -->
```

- h1 の `textContent` は、本人・他人の日記のどちらでも、`likes` で `いいね`、`comments` で `コメント` だけ(ニックネーム・日付・かぎかっこを含まない)。
- 読み込み中は「読み込んでいます」だけ、エラーは `ErrorMessage` だけ(戻るアイコン・見出しを出さない)。変更なし。

## C2 日付のみんなの日記のページ(`DayFriendsPage`)

- 自分の日記がある日: C1 と同じ `BackLink`(名前「日記に戻る」)→ `<h1>〇年〇月〇日(〇)のみんなの日記</h1>`(文言は変更なし)→ …
- 自分の日記がない日: `BackLink`(名前「この日の画面に戻る」)→ 同じ h1 → …
- 移動先はどちらも `diaryPath(handle, date)`(変更なし)。

## C3 戻るアイコン(`BackLink`)

| 項目 | 約束 |
|---|---|
| 役割・名前 | `link`。アクセシブルな名前は `name`(「日記に戻る」/「この日の画面に戻る」)だけ |
| 見える文字 | なし。ふだんは名前を見せない(`.icon-link__name`) |
| 名前の表示 | マウスを重ねたとき・キーボードで選んだとき(`:hover`・`:focus-visible`)、アイコンの下に吹き出しで表示。**左端にそろえ**、360px・文字 200% で画面の左右へはみ出さない。Esc で消せる(`data-name-dismissed`) |
| アイコン | 既存の `ArrowLeftIcon`(インライン SVG、`aria-hidden`、`currentColor`)。外部から読み込まない |
| 大きさ | 押せる範囲 44px × 44px 以上(`.icon-link`) |
| 位置 | 見出し(h1)の上、内容の左端。3つのページで同じ |
| 色・状態 | `.icon-link` の既存の規則(`--muted`)。ライト・ダーク・強制カラーで見え、フォーカスの枠が見える |
| `aria-current` | 付けない(今いるページではない) |

## C4 相手のページ(`UserPage`、`/users/:handle`)

```html
<section>
  <!-- ErrorMessage(変更なし) -->
  <h1 class="visually-hidden">{nickname}</h1>
  <!-- Notebook(変更なし) -->
</section>
```

- `header.user-header`・プロフィール画像(`img.avatar`)・「ID: 〇〇」は描かない。
- h1 は1つだけで、画面には表示しない(`.visually-hidden`)が、見出しの一覧・読み上げでは名前 `{nickname}` で見つかる。ニックネームは React のテキスト。
- `/profile` は変更なし。

## C5 スマートフォンの幅の見出しの大きさ(CSS)

| 幅 | `h1` の計算後の `font-size`(標準の文字の大きさ 16px のとき) |
|---|---|
| 480px 以下(`@media (max-width: 30rem)`) | 20px(`1.25rem`)。`.calendar-nav h1` は 20px のまま |
| 481px 以上 | 変更前と同じ(ブラウザー既定の `2em` = 32px。`.calendar-nav h1` は 20px) |

- h1 以外(h2・h3・本文・ボタン・カレンダーの日付・表紙の文字)の大きさは変えない。
- 文字 200% では `1.25rem` も 2 倍になり、本文(`1rem`)より大きいまま。360px 幅で横スクロールなし。
