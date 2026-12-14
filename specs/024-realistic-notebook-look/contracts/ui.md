# UI Contract: リングノートのページの見た目

## 対象

- `article.diary-page`(`apps/web/src/components/DiaryPage.tsx`)。DOM・属性・クラス名は変えない。
- これを使うすべての画面に同じ見た目が付く(FR-009): 記入・編集(`DiaryEditor`)、閲覧(`DiaryView`)、ノートの各ページ(`Notebook` → `DiaryListItem`)、日付の画面の「みんなの日記」の欄・お気に入り(`DiaryList`)、検索の結果(`SearchPage`)。3つのスタイル(`diary-page--line` を含む)すべて。
- 対象外: 023 の表紙(`.notebook-cover`)、日記のページ以外の画面。※ 027 で表紙もリングノートの見た目になった(`specs/027-notebook-covers/contracts/ui.md`)。
- ノートのめくる動き(`Notebook`、`.notebook__turn`・`.notebook__under`・`.notebook__leaf`)は、下の「ページめくりの契約」(FR-016〜FR-022、人間の回答 B で追加)に従う。

## 見た目の契約(テストで確かめる性質)

| # | 性質 | 確かめ方(E2E の目安) |
|---|---|---|
| C1 | 紙の色は `rgb(230, 230, 230)`、文字の色は `rgb(34, 34, 34)`(ライト・ダークとも) | 既存 `diary-page.spec.ts` (p) |
| C2 | 紙の角の丸みは 0.5rem(今の 1.5rem より小さい)。縁は 1px の `--page-edge` | `getComputedStyle(page).borderTopLeftRadius` が `8px`(既定の文字の大きさ)、`borderTopWidth` が `1px` |
| C3 | `::before` の背景画像は同じ配信元の `.svg`。`data:` ではない | `getComputedStyle(page, '::before').backgroundImage` が `url("<同じ配信元>/…svg")`。本番用ビルド(4173)でも同じ |
| C4 | リングは y 方向に `space`、x 方向に繰り返さない | `backgroundRepeat` が `no-repeat space` |
| C5 | リングの領域はページの上端から下端まで | `::before` の高さ = ページの外枠の高さ(差 1px 以内)。400文字の文章・1行日記の両方 |
| C6 | リングの大きさは、ページの高さによらず一定(歪まない) | `backgroundSize` が `--ring-tile-w --ring-pitch` の計算値で、短いページと長いページで同じ |
| C7 | リングの領域は、絵の枠・日付欄・天気欄・文章欄・見出し・ページ上の操作に重ならない | `::before` の矩形(ページの左端 − `--ring-overhang` から幅 `--ring-tile-w`)の右端 ≤ `.diary-page__sheet` と見出しの左端 |
| C8 | リングの領域と紙の重なりは、親の幅の内側に収まる(切れない、横スクロールしない) | リングの左端 ≥ 親の内容の左端、ページの右端 + `--stack-depth` ≤ 親の内容の右端 |
| C9 | 紙の重なりは右下へ2枚と影 | `boxShadow` に、正の x・y のずれを持つ影が3つ以上ある |
| C10 | 装飾はクリックを妨げない | `::before` の `pointerEvents` が `none` |
| C11 | 装飾は読み上げ・フォーカスの対象にならない | `::before` の `content` が `""`。ページの中のフォーカスできる要素の数と順序が変わらない(既存のキーボードのテスト) |
| C12 | 表紙には付かない | `.notebook-cover` の `::before` の背景画像が `none`、角の丸みが今のまま。※ 027 で置き換え(`specs/027-notebook-covers/contracts/ui.md`): 表紙にもリングが付き、角の丸みは紙と同じ 0.5rem になった |
| C13 | 幅 1280px で文章欄の幅が 002 と同じ(差 1px 以内)。幅 360px で 002 の 85% 以上 | `.ruled-text` の `clientWidth` を、T001 で記録した値と比べる |
| C14 | 幅 360px・幅 640px(1280px の拡大200%相当)で横スクロールがない | `document.documentElement.scrollWidth ≤ clientWidth`。既存の `overflowingElements` と同じ方法 |
| C15 | SVG が読み込めなくても、文章・日付・天気・絵が表示され、記入と保存ができる | `page.route('**/*.svg', abort)` の下で記入・保存 |
| C16 | 外部への要求が 0 件 | 記入・閲覧・ノートの間の要求の配信元がすべて同じ |
| C17 | 強制カラーでも文章・日付・天気と入力欄が見える | `emulateMedia({ forcedColors: 'active' })` で各欄が表示され、文字を入力できる |

## CSS の構成(実装の目安)

```text
.diary-page {
  /* 既存のトークン(変えない) */
  --page-paper / --page-ink / --page-line / --page-rule / --rule-gap / --rule-offset
  /* 024 のトークン(data-model.md) */
  --ring-pitch / --ring-tile-w / --ring-overhang / --ring-inset / --stack-step / --stack-depth / --page-max / --page-edge

  position: relative;
  margin-top / margin-bottom: 1rem;                 … 今のまま
  margin-left:  max(var(--ring-overhang), (100% - var(--page-max)) / 2);
  margin-right: max(var(--stack-depth),   (100% - var(--page-max)) / 2);
  padding: 1rem 1rem 1rem calc(var(--ring-inset) + 0.5rem);
  border: 1px solid var(--page-edge);
  border-radius: 0.5rem;
  box-shadow: (research.md §5 の5つ);
  background / color / font-family                  … 今のまま
}
.diary-page::before {
  content: '';
  position: absolute;
  top: -1px; bottom: -1px;                          … 縁(1px)の外側まで。絶対配置の基準は縁の内側のため(Auditor M2、C5)
  left: calc(-1 * var(--ring-overhang) - 1px);      … 縁の 1px を含めた紙の左端に合わせる
  width: var(--ring-tile-w);
  background: url('./assets/notebook-ring.svg') left top / var(--ring-tile-w) var(--ring-pitch) no-repeat space;
  pointer-events: none;
}
@media (max-width: 30rem) {
  .diary-page { --ring-pitch: 1.5rem; }
}
```

## ビルドの契約

- `apps/web/vite.config.ts` のビルドの設定に `assetsInlineLimit: 0`。CSS の `url()` の資源は `/assets/<名前>-<hash>.svg` として出力され、`data:` URL にならない。
- CSP(`apps/server/src/platform/security.ts`)は変えない。

## ページめくりの契約(ノート、FR-016〜FR-022)

### 構成(`Notebook.tsx`)

```text
<div class="notebook__stage">                         … position: relative; isolation: isolate(perspective は外す)
  <div class="notebook__page" key=日付>               … 動かない層: DiaryListItem(紙・リング・紙の束・いいね・コメントの行)
  <div class="notebook__turn notebook__turn--next|--prev"   … めくる間だけ。aria-hidden="true" inert
       style="top/left/width/height = 今の紙(または仮のページ)の外枠"  key=turn.seq>
    <div class="notebook__under">  <article class="diary-page">…出ていく日記…</article> </div>   … 「前」だけ
    <div class="notebook__leaf notebook__leaf--next|--prev[ notebook__leaf--blank]" onAnimationEnd>
      <article class="diary-page">…次: 出ていく日記 / 前: 入ってくる日記…</article>             … 白紙のときは中身なし
    </div>
  </div>
</div>
```

- 写しは `DiaryCard`(`article.diary-page` 1枚)。`DiaryListItem`・`CardReactions` を写さない。
- 枠の位置は、めくり始めの `useLayoutEffect` で、`.notebook__page .diary-page`(なければ `.notebook__placeholder`)の `getBoundingClientRect()` から `.notebook__stage` の `getBoundingClientRect()` を引いて求める。
- 枠の中身は `turnLayers(state)`(data-model.md)で決める。

### CSS(実装の目安)

```text
.notebook__stage .diary-page::before { z-index: 2; }        … ノートの中だけ。リングを枠より上に
.notebook__turn  { position: absolute; z-index: 1; overflow: clip; pointer-events: none; }
.notebook__turn .diary-page { margin: 0; box-shadow: none; }
.notebook__turn .diary-page::before { content: none; }
.notebook__under .diary-page { min-height: 100%; }          … 下の新しい紙を隠す(.notebook__under も height: 100%)
.notebook__leaf  { position: absolute; inset: 0 auto auto 0; width: 100%; }
.notebook__leaf .diary-page { transform-origin: var(--ring-axis) 50%; backface-visibility: hidden;
                              animation: 400ms ease-in-out forwards; }
.notebook__leaf--next .diary-page { animation-name: notebook-turn-next; }   … perspective(1600px) rotateY(0) → rotateY(-90deg)
.notebook__leaf--prev .diary-page { animation-name: notebook-turn-prev; }   … perspective(1600px) rotateY(-90deg) → rotateY(0)
.notebook__leaf--blank            { 紙の色・縁・角の丸みだけの白紙(高さ 100%)。同じキーフレーム。transform-origin は 0.7rem 50% 程度 }
@media (prefers-reduced-motion: reduce) { .notebook__turn { display: none; } }
```

- アニメーションは写しの `article.diary-page` に付ける(`--ring-axis` は `.diary-page` で定義されるため)。`onAnimationEnd` はめくる紙の要素で受ける(子の `animationend` が泡立つ)。

### 契約(テストで確かめる性質)

| # | 性質 | 確かめ方 |
|---|---|---|
| C18 | めくる間、枠は1つで、`aria-hidden="true"`・`inert`。中にフォーカスできる要素・いいね・コメントの行がない | 単体(jsdom)。E2E で `.notebook__turn` の数 |
| C19 | 「次」: 枠の中の紙は1枚(出ていく日記)で `.notebook__leaf--next`。「前」: 下の紙(出ていく日記)とめくる紙(入ってくる日記)の2枚で `.notebook__leaf--prev` | 単体(`turnLayers()` と描画) |
| C20 | 枠の矩形 = 今の紙の外枠の矩形(差 1px 以内)。めくる紙の `offsetWidth` = 今の紙の外枠の幅 | E2E(100・200・300ms。SC-008 (1)) |
| C21 | めくる紙の軸(枠の左端 + `transform-origin` の x)= 今の紙の外枠の左端 + `--ring-pitch` × 0.35(差は綴じ穴の直径 `--ring-pitch` × 11/40 以内) | E2E(SC-008 (2)) |
| C22 | 「次」で回転の角度が時間とともに 0 → -90deg に進み、「前」で -90deg → 0 に戻る(右端が動き、左のリングが軸)。右端を軸にする回転・正の角度がない | E2E(`getComputedStyle().transform` の行列から角度を求める) |
| C23 | 動かない層のリング(`::before`)の矩形・`backgroundImage`・`backgroundSize` がめくる前と同じ。写しの `::before` の `content` が `none`。動かない層の `::before` の `z-index` が枠より大きい | E2E(SC-008 (3)) |
| C24 | 枠の矩形が、ユーザーページの見出し・`.notebook__controls`・いいね・コメントの行・共通のメニュー・ツールバーと交わらない。枠の左端 ≥ 紙の外枠の左端 | E2E(SC-008 (4)) |
| C25 | めくる途中も横スクロールがない(360px・1280px) | E2E(SC-008 (5)、US4-6) |
| C26 | 動きの途中の「次のページ」で、さらに次のページへ進み、枠は1つのまま | E2E・単体(US4-7、023 FR-011) |
| C27 | 動きを減らす設定で枠を描かず、すぐに隣のページを表示する | E2E・単体(US4-8、023 FR-010) |
| C28 | 右へのスワイプ・左矢印キーで「前」の動き、左へのスワイプ・右矢印キーで「次」の動き | E2E(US4-9) |
| C29 | 隣が仮のページのとき、枠は仮のページの矩形で、「前」では白紙が回る | 単体・E2E(Edge Cases) |
| C30 | 1回の動きは 400ms(600ms を超えない) | E2E(`getAnimations()` の `effect.getTiming().duration`。FR-021) |
