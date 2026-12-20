# Contract: 画面(038 の追加分)

035 contracts/ui.md を前提とし、変わる部分だけを書く。

## §1 飾りのある裏表紙(表示)

### 部品

- `BackCover({ decorations, editing? })`(`apps/web/src/features/notebook/Covers.tsx`)。`decorations` は必須。
- 板の中に 035 の `CoverDecorationLayer` を描く。ラベル・日付は加えない(027 FR-005)。
- `CoverDecorationLayer` に読み上げの名前の引数 `label` を加える。表紙は「表紙の飾り」(035 のまま)、裏表紙は「裏表紙の飾り」。

### DOM

```html
<div class="cover-board cover-board--back">
  <div class="cover-decorations" role="group" aria-label="裏表紙の飾り">
    <span class="cover-decoration" style="--x: 0.5; --y: 0.5; --size: 0.12">おしまい</span>
    <span class="cover-decoration cover-decoration--emoji" style="--x: 0.7; --y: 0.8; --size: 0.2">🌙</span>
  </div>
</div>
```

- 0 個のときは `.cover-decorations` を描かず、027 の裏表紙と同じ DOM(`<div class="cover-board cover-board--back"></div>`)。
- 裏表紙の中にフォーカスできる要素を置かない(027 の契約。編集画面を除く)。
- 文字は React の文字列として描く(FR-008)。

### CSS

- `.cover-board` 共通の規則(`container-type: inline-size`、`.cover-decorations` の `overflow: hidden`・`z-index: 1`、リングの `z-index: 2`)をそのまま使う。裏表紙にはラベルがないため、重なりは「飾り < リング」。
- 位置・大きさ・はみ出し・色・強制カラーは 035 §1 と同じ。追加の CSS は確認で必要が分かった場合だけ。

### 読み上げ(FR-010)

- 裏表紙のページの読み上げ(`aria-live` の「裏表紙。これより後ろのページはありません」)は変えない。
- 飾りは `role="group"`・`aria-label="裏表紙の飾り"` の中の文字として読める。

### 表示する場所(FR-007)

| 場所 | 飾り |
|---|---|
| 自分・相手のノートの裏表紙(動かない層 `.notebook__page`) | `backCoverDecorations` |
| めくりの写し(`SheetCopy` の `'back'`。「次」で最後の日記から裏表紙へ、028 の「裏表紙へ」) | 同じ値 |
| 「みんなの日記」の表紙の一覧 | 裏表紙を表示しない(変えない) |

## §2 「裏表紙を編集」の入り口(FR-001、FR-005)

- 自分のノート(`own`)で、動かない層に裏表紙を表示しているとき(`sheet === 'back'`)、ノートの領域の下に表紙の入り口と同じ形で置く。

```html
<p class="notebook__cover-actions">
  <a class="notebook__cover-edit" href="/back-cover/edit">裏表紙を編集</a>
  <!-- 裏表紙の飾りが1つ以上あるときだけ -->
  <button type="button">すべての飾りを消す</button>
</p>
```

- 「すべての飾りを消す」: `window.confirm('裏表紙の飾りをすべて消します。元に戻せません。消しますか?')`。了承で `PUT /me/back-cover` に `{ decorations: [] }`。成功で裏表紙を飾りのない状態にする。失敗は裏表紙の下に `ErrorMessage` で示し、裏表紙は変えない。表紙の飾りは変えない(US2-2)。
- 表紙を表示しているときは、035 の表紙の入り口だけを出す(裏表紙の入り口は出さない)。
- 他人のノートには出さない(FR-005、US3-1)。
- 裏表紙を表示している場所であれば、日記が0件の自分のノート(029 FR-006a)でも出す(research.md §6)。

## §3 編集画面 `/back-cover/edit`(`CoverEditorPage side="back"`)

035 §3 の画面と同じ構成・操作の契約。面によって次だけが変わる。

| 項目 | 表紙(`side="front"`、`/cover/edit`) | 裏表紙(`side="back"`、`/back-cover/edit`) |
|---|---|---|
| 見出し | `<h1>表紙を編集</h1>` | `<h1>裏表紙を編集</h1>` |
| 編集の板 | `FrontCover`(ラベルを含む) | `BackCover`(ラベルなし) |
| 読み込み・保存 | `GET`・`PUT /me/cover` | `GET`・`PUT /me/back-cover` |
| 下書きのキー | `<user>:cover` | `<user>:back-cover` |
| 下書きの案内 | 「保存していない表紙の編集があります。」 | 「保存していない裏表紙の編集があります。」 |
| 保存・キャンセルの後の移動先 | `/users/<自分>?cover=front` | `/users/<自分>?cover=back` |
| 空の飾りを除いて保存した後のリンク | 「表紙を見る」 | 「裏表紙を見る」 |
| 離れるときの確認 | 「保存していない表紙の編集があります。…」 | 「保存していない裏表紙の編集があります。…」(面の名前だけを替える) |

- 操作・上限・刻み・キーボード・知らせの文言(「飾りは 20 個までです」など)は面によらず同じ(FR-002)。
- 裏表紙の編集画面の保存・キャンセル・破棄は、裏表紙の下書きだけを消す。表紙の下書きは残る(US5-3、US5-5)。
- 編集の板の縦横比・幅は表紙と同じ(3:4、`min(100%, 24rem)`)。

## §4 ルート

`apps/web/src/routes.tsx` の `routes`(ログインが必要)に `{ path: '/back-cover/edit', element: <CoverEditorPage side="back" /> }` を加え、既存の `/cover/edit` は `<CoverEditorPage side="front" />` にする。
