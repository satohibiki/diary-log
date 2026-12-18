# UI Contract: 表紙の飾りの表示と編集画面(035)

## §1 飾りのある表紙(表示)

### 部品

- `apps/web/src/features/notebook/Covers.tsx` の `FrontCover` に、引数 `decorations: CoverDecoration[]`(必須)を加える。027 の板・リング・ラベルは変えない。
- 飾りの描画は `CoverDecorationLayer`(同じファイル、または `apps/web/src/features/cover/CoverDecorationLayer.tsx`)の1箇所で行い、表示(一覧・ノート・めくりの写し)と編集画面で同じものを使う(憲章 VII)。
- 使う場所: 「みんなの日記」の表紙の一覧(`FeedPage`、`NotebookCover.coverDecorations`)、ノートの表紙(`Notebook`、`NotebookSlice.coverDecorations`)、めくりの写し(`SheetCopy`)、編集画面。

### DOM

```html
<div class="cover-board cover-board--front">
  <div class="cover-decorations" role="group" aria-label="表紙の飾り">   <!-- 飾りが 0 個なら描かない -->
    <span class="cover-decoration" style="--x: 0.5; --y: 0.3; --size: 0.12">2027年の日記</span>
    <span class="cover-decoration cover-decoration--emoji" style="--x: 0.8; --y: 0.15; --size: 0.2">🌸</span>
  </div>
  <div class="cover-board__label"> … 027 のまま … </div>
</div>
```

- `style` は React の `style` の値(カスタムプロパティ)で設定する(CSSOM。research.md §5)。HTML の `style` 属性の文字列を組み立てない。値は数値だけ。
- 飾りの文字は React の文字列の子として描く。`dangerouslySetInnerHTML` を使わない(FR-017)。
- DOM の順番が重なり順(配列の順番)。
- 飾りが 0 個のときは `.cover-decorations` を描かず、027 の表紙と同じ DOM にする(spec Edge Cases)。
- 表示の表紙の中には、リンク・ボタン・フォーカスできる要素を置かない(027 の契約を保つ)。

### CSS

| セレクター | 規則 |
|---|---|
| `.cover-board` | 027 の規則に `container-type: inline-size` を加える |
| `.cover-decorations` | `position: absolute; inset: 0; overflow: hidden; border-radius: inherit; z-index: 1; pointer-events: none`(表示用。編集の板では `.cover-editor .cover-decorations { pointer-events: auto }` で上書きする。§3) |
| `.cover-board::before`(リング) | `z-index: 2` |
| `.cover-board__label` | `z-index: 3`(飾りより常に手前。FR-016) |
| `.cover-decoration` | `position: absolute; left: calc(var(--x) * 100%); top: calc(var(--y) * 100%); transform: translate(-50%, -50%); font-size: calc(var(--size) * 100cqw); line-height: 1.2; white-space: pre; color: var(--cover-decoration-ink); text-shadow: <縁取り>; font-family: <既存の書体>, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"` |
| トークン | `--cover-decoration-ink`(ライト・ダークで同じ固定の色。板 `#4f74a0` との比 ≥ 4.5 を `cover-look.test.ts` で確かめる)、縁取りの色 |
| 動きを減らす設定 | 飾りに `transition`・`animation` を付けない(付けないので、設定による切り替えは不要) |
| 強制カラー | `.cover-decoration { color: CanvasText; text-shadow: none }` |

- 外部の画像・フォントを読み込まない(FR-028)。絵文字は端末のフォント(FR-003a)。
- 名前のラベルと重なっても、ラベルが手前に表示される(spec Edge Cases)。
- 表紙の外にはみ出した部分は `.cover-decorations` の `overflow: hidden` で切る(FR-006、spec Edge Cases)。横スクロールを起こさない(FR-011)。

### 読み上げ(FR-018)

- 表紙の読み上げ用の名前は 027 のまま(一覧のリンクの名前、ノートの `aria-live` の文)。
- 一覧(`FeedPage`)の表紙のリンクに、飾りがあれば `aria-describedby` で「表紙の飾り: 2027年の日記、🌸」の補足を付ける(補足の要素は視覚的に隠す)。
- ノートの表紙では、`.cover-decorations` の `role="group"`・`aria-label="表紙の飾り"` と各飾りの文字を読める。
- めくりの写し(`aria-hidden`・`inert` の枠)の中では読まない(027・028 のまま)。

## §2 「表紙を編集」の入り口(FR-001、FR-002)

- 自分のノート(`Notebook` の `own` が真)で、表紙を表示しているとき(`frontCover(state)` が真)だけ、ページの領域の下に `<a class="notebook__cover-edit" href="/cover/edit">表紙を編集</a>`(縦横 44px 以上)を出す。
- 他の人のノート、裏表紙、日記のページ、「みんなの日記」の一覧には出さない。
- 飾りのある自分の表紙では、同じ場所に「すべての飾りを消す」(`button`)も出す。選ぶと `window.confirm` 相当の確認(「表紙の飾りをすべて消します。元に戻せません。消しますか?」)を出し、確認したら `PUT /me/cover` に `[]` を送り、表紙を 027 の表紙に戻す。確認をやめたら何もしない(US2-3、FR-008)。失敗したら理由を示し、表紙を変えない。

## §3 編集画面 `/cover/edit`(`CoverEditorPage`)

### 構成(上から)

1. 見出し `<h1>表紙を編集</h1>`
2. 下書きの案内(下書きがあるときだけ): 「保存していない表紙の編集があります。」と「復元する」「破棄する」のボタン(US5-2)
3. 編集の板: `FrontCover` と同じ見た目(ラベルを含む)。幅は `min(100%, 24rem)`、縦横比 3:4。`touch-action: none`。表示用の層の `pointer-events: none` を `auto` に上書きし、飾りを `<button type="button" class="cover-decoration" aria-pressed>` で描く(名前: 「テキストの飾り: <文字>」「絵文字の飾り: <文字>」)。選んだ飾りは枠線(`outline`。2px、板の上でコントラスト 3:1 以上)で示す。
4. 操作のボタン(すべて縦横 44px 以上、`aria-label` を持つ。折り返して並べ、360px・拡大200%で横スクロールなし):
   - 追加: 入力欄(`<input type="text" aria-label="飾りの文字">`)、「テキストを追加」「絵文字を追加」
   - 選んだ飾り: 「文字を変更」(テキストのとき)、「上へ」「下へ」「左へ」「右へ」、「大きく」「小さく」、「最前面へ」「最背面へ」、「削除」。何も選んでいないときは `disabled`
   - 「保存」「キャンセル」
5. 知らせ(`role="status"`。失敗は `role="alert"`): 上限、50 文字、絵文字が1つでない、空の飾りを除いた、保存した、保存の失敗・接続の必要

### 操作の契約

| 操作 | 結果 | spec |
|---|---|---|
| 「テキストを追加」(入力欄に文字) | 中央に `size: 0.12` で追加し、選ぶ。入力欄を空にする。入力欄が空・空白だけなら追加しない | US1-2、US3-1、FR-003 |
| 「絵文字を追加」(入力欄に絵文字1つ) | 同上。1つの絵文字でなければ追加せず、「絵文字は1つだけ入れてください。文字はテキストとして追加してください」 | FR-003、FR-003a |
| 飾りのドラッグ(マウス・1本指) | 指(ポインタ)に合わせて即座に動く。中心は板の端で止まる | US1-3、FR-004、FR-006 |
| 2本指のピンチ | 指の間の距離の比で大きさが変わる(0.05〜1) | FR-012 |
| 「大きく」「小さく」・`+`/`=`・`-` | 1.2 倍・1/1.2 倍(0.05〜1 に収める) | US1-4、US3-3 |
| 「上へ」などのボタン・矢印キー | 2% 動く。Shift と一緒なら 10% | US3-2 |
| 「最前面へ」「最背面へ」 | 配列の末尾・先頭へ移す | US2-4、FR-007 |
| 「文字を変更」 | 選んだテキストの飾りの文字を入力欄の文字にする | US2-1、FR-007 |
| 「削除」・Delete・Backspace | 選んだ飾りを除く(確認なし。保存まで確定しないため) | US2-2、US3-4 |
| Tab | 飾りのボタン → 操作のボタンの順にフォーカスが移る。飾りにフォーカスして Enter・Space で選ぶ | US3-1、FR-013 |
| Esc | 選択を外す | FR-013 |
| 21 個目 | 「テキストを追加」「絵文字を追加」が `disabled`、「飾りは 20 個までです」 | FR-009 |
| 51 文字目 | 入力欄・「文字を変更」で受け付けず、「50 文字までです」 | FR-010 |
| UTF-16 の長さが 200 を超える(書記素は 50 以下) | 受け付けず、「文字が長すぎます」 | FR-010、data-model.md §1 |
| 「保存」 | 空白だけのテキストを除き(除いたら知らせる)、`PUT /me/cover`。成功で下書きを消し、「保存しました」を示して `/users/<自分>?cover=front` へ | US1-5、FR-014 |
| 「保存」の失敗 | 「保存できませんでした」。接続がなければ「インターネットに接続してから、もう一度保存してください」。編集中の内容・下書きは残る | US5-3、FR-021 |
| 「キャンセル」 | 下書きを消し、保存せずに `/users/<自分>?cover=front` へ(確認なし) | US1-8 |
| 保存していない変更があるときのアプリ内の移動・タブを閉じる | 確認を出す(`useLeaveGuard`)。「保存」「キャンセル」での移動では出さない | US5-1、FR-014 |
| 下書きの「復元する」/「破棄する」 | 下書きの内容で編集を続ける / 下書きを消して保存済みの表紙で始める | US5-2、FR-022 |

### 読み込み

- 開いたら `GET /me/cover` と下書き(`loadCoverDraft`)を読む。`GET` が失敗したら、編集の板を出さずに失敗を示す(空の表紙で編集を始めない。憲章 VIII)。
- 下書きが不正(検証に失敗)なら、復元せず「保存していない編集を読み込めませんでした」を示し、下書きは消さない。

## §4 ルート

- `apps/web/src/routes.tsx` の `routes`(ログインが必要)に `{ path: '/cover/edit', element: <CoverEditorPage /> }` を加える。
