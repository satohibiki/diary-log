# UI Contract: 「いいね」・コメント・日付のみんなの日記のページで、見出しを戻るアイコンの右に置く

**Feature**: `055-back-link-inline-title`

本機能の外部との約束は、画面の DOM と見た目の配置だけ。API の約束は変えない。046 contracts/ui.md の C1〜C3 のうち、ここに書いたものだけを置き換える(書いていないものは 046 のまま)。

## C1 戻るアイコン + 見出し(`BackLinkHeading`)

```tsx
<BackLinkHeading to={diaryPath(handle, date)} name="日記に戻る" heading="いいね" />
```

```html
<div class="back-link-heading">
  <p class="back-link-row">
    <a href="/users/:handle/diaries/:date" class="icon-link back-link">
      <svg class="icon" aria-hidden="true" focusable="false">…左向きの山形…</svg>
      <span class="icon-link__name">日記に戻る</span>
    </a>
  </p>
  <h1>いいね</h1>
</div>
```

| 項目 | 約束 |
|---|---|
| 引数 | `to: string`、`name: '日記に戻る' \| 'この日の画面に戻る'`、`heading: string` |
| DOM の順序 | `p.back-link-row`(戻るリンク)→ `h1`。読み上げ・Tab の順は変更前と同じ(FR-006) |
| h1 | 1つ。`textContent` は `heading` そのもの(React のテキスト。HTML として解釈しない) |
| `BackLink` | 046 C3 のまま(役割・名前・見える文字なし・吹き出し・Esc・44px・色・`aria-current` なし) |

## C2 配置(CSS)

| 項目 | 約束 |
|---|---|
| 横の位置 | 戻るアイコンは `.back-link-heading` の左端(内容の左端。3つのページで同じ)。h1 はその右(`column-gap: 0.5rem`)。h1 の左端は3つのページで同じ(FR-001・FR-004) |
| 折り返し | h1 は右の列の中で折り返し、戻るアイコンの下に回り込まない。省略しない(FR-003) |
| 縦の位置 | 戻るアイコンの中心 = h1 の1行目の中心(画面の幅・文字の大きさの設定によらない。1px 以内)(FR-002) |
| h1 の大きさ | 変更なし(PC 2em = 32px、480px 以下 1.25rem = 20px。標準の文字の大きさのとき)(FR-005) |
| 余白 | `.back-link-heading` の上端は変更前の戻るアイコンの行の上端と同じ。h1 の下の余白は変更前と同じ |
| 360px・文字 200% | `.back-link-heading` に横スクロールが出ない。戻るアイコンと h1 の矩形が重ならない。戻るアイコンは 44px × 44px のまま(FR-007) |
| 吹き出し・フォーカスの枠 | 見出しより手前に描かれ、隠れない(FR-007) |

## C3 使う箇所

| ページ | `name` | `heading` |
|---|---|---|
| 「いいね」(`DiarySubpage` `kind="likes"`) | 日記に戻る | いいね |
| コメント(`DiarySubpage` `kind="comments"`) | 日記に戻る | コメント |
| 日付のみんなの日記・日記がある日(`OwnDayFriends`) | 日記に戻る | 〇年〇月〇日(〇)のみんなの日記 |
| 日付のみんなの日記・日記がない日(`OwnDayFriends`) | この日の画面に戻る | 〇年〇月〇日(〇)のみんなの日記 |

読み込み中・エラー・「見つかりません」のときは、今と同じく `BackLinkHeading` を描かない。
