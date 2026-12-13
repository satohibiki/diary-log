# UI Contract: リングノートのページの見た目

## 対象

- `article.diary-page`(`apps/web/src/components/DiaryPage.tsx`)。DOM・属性・クラス名は変えない。
- これを使うすべての画面に同じ見た目が付く(FR-009): 記入・編集(`DiaryEditor`)、閲覧(`DiaryView`)、ノートの各ページ(`Notebook` → `DiaryListItem`)、日付の画面の「みんなの日記」の欄・お気に入り(`DiaryList`)、検索の結果(`SearchPage`)。3つのスタイル(`diary-page--line` を含む)すべて。
- 対象外: 023 の表紙(`.notebook-cover`)、めくれる紙(`.notebook__leaf`)のスタイル、日記のページ以外の画面。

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
| C12 | 表紙には付かない | `.notebook-cover` の `::before` の背景画像が `none`、角の丸みが今のまま |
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
