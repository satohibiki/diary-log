# Research: 「いいね」・コメント・日付のみんなの日記のページで、見出しを戻るアイコンの右に置く

**Feature**: `055-back-link-inline-title` | **Date**: 2026-12-29

## 今のコード(確認した事実)

- `apps/web/src/features/diary/BackLink.tsx` の `BackLink` は `<p class="back-link-row"><a class="icon-link back-link">…</a></p>` を描く。使うのは次の3つの呼び出し元(4か所)だけ。
  - `DiarySubpage.tsx`: `<BackLink … name="日記に戻る" />` の次に `<h1>{TITLES[kind]}</h1>`(「いいね」「コメント」)。
  - `DayFriendsPage.tsx` の `OwnDayFriends`: 日記がない日は `name="この日の画面に戻る"`、ある日は `name="日記に戻る"`。どちらも次に `heading`(`<h1>{formatJapaneseDate(date)}のみんなの日記</h1>`)。
- `styles.css`:
  - `.icon-link` は `display: flex; width: 44px; height: 44px; position: relative`。名前の吹き出し(`.icon-link__name`)は `position: absolute; top: 100%; z-index: 2`。`.back-link` は吹き出しを左端にそろえる。
  - `.back-link-row { margin: 0 }`。h1 は UA の `font-size: 2em; margin-block: 0.67em`、全体の `line-height: 1.6`(`:root`)、`h1 { overflow-wrap: anywhere }`、046 の `@media (max-width: 30rem) { h1 { font-size: 1.25rem } }`。
- 1行目の高さ(`1lh` = 文字の大きさ × 1.6): PC 32px → 51.2px、スマートフォン 20px → 32px、スマートフォン・文字 200% 40px → 64px。**アイコン(44px)より小さい場合と大きい場合の両方がある**。

## §1 部品の分け方: `BackLinkHeading` を足し、`BackLink` はそのまま使う

- **Decision**: `BackLink.tsx` に `BackLinkHeading({ to, name, heading }: { to: string; name: '日記に戻る' | 'この日の画面に戻る'; heading: string })` を足す。`<div className="back-link-heading"><BackLink to={to} name={name} /><h1>{heading}</h1></div>` を返すだけ。3つのページの「`BackLink` + `h1`」の4か所をこれに置き換える。`DayFriendsPage` の `heading` は JSX から文字列(`` `${formatJapaneseDate(date)}のみんなの日記` ``)に変える。
- **Rationale**:
  - 並べ方(グリッド)には、戻るアイコンと見出しを包む共通の親が必要。親を部品の中に置けば、3つのページ・4か所の配置の規則が1か所になる(FR-004、憲章 VII)。呼び出し元ごとに `div` を書くと、クラス名と順序の知識が4か所に散る。
  - `BackLink` はそのまま残す。046 の `back-link.test.tsx`(名前・吹き出し・Esc・`p.back-link-row`)を変えずに通せ、部品の責務(戻るアイコン)と並べ方(`BackLinkHeading`)が分かれる。
  - 見出しを `string` で受けると、h1 の文言を React のテキストとしてだけ描くことが型で決まる(脅威 T1)。`ReactNode` で受ける必要は今の3つのページにない(憲章 VI)。
  - DOM の順序は「`p.back-link-row` → `h1`」のまま。読み上げ・Tab の順、`compareDocumentPosition` を使う既存のテスト(043 FR-003・046 US3-6 の DOM 順)はそのまま通る(FR-006)。
- **Alternatives considered**:
  - 戻るリンクを h1 の中に入れる: h1 のアクセシブルな名前に「日記に戻る」が混ざり、見出しの一覧・読み上げが変わる(FR-006 違反)。却下。
  - `BackLink` 自体に `heading` を足して h1 も描かせる: 046 の `BackLink` のテストと構造(`p.back-link-row` が部品の外側)を変えることになる。並べ方の責務を別の部品に分けたほうが変更が小さい。却下。
  - `header` 要素で包む: `main` の中の `header` は landmark にならないが、ブラウザー・支援技術の扱いの差を持ち込む必要がない。意味を持たない `div` にする。

## §2 横に並べる方法: CSS グリッド(2列)

- **Decision**:

  ```css
  .back-link-heading {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 0.5rem;
    align-items: start;
  }
  .back-link-heading > h1 {
    margin-block-start: 0;
    /* margin-block-end は UA の 0.67em のまま(日記との間を変えない) */
  }
  ```

- **Rationale**:
  - 右の列(`minmax(0, 1fr)`)の中で h1 が折り返すので、2行目以降が戻るアイコンの下に回り込まない(FR-003)。`minmax(0, …)` と既存の `h1 { overflow-wrap: anywhere }` で、360px・文字 200% でも列が画面より広がらず、横スクロールが出ない(FR-007)。文字の省略(`text-overflow`)はしない。
  - 左の列は `auto`(= `.icon-link` の 44px)。3つのページで戻るアイコンの位置・大きさ・見出しの左端が同じになる(FR-004、SC-002)。
  - `column-gap: 0.5rem`: フォーカスの枠(`outline: 3px` + `outline-offset: 2px` = アイコンの外へ 5px)が見出しの文字にかからない程度の間(FR-007)。かかったとしても、`.icon-link` は `position: relative` のため、位置を持たない h1 より後に描かれ、枠は隠れない。
  - h1 の上の余白を 0 にする: 今は戻るアイコンの行(余白 0)がページの上端にあり、その下に h1 の上の余白があった。同じ行に並べた後も、行の上端は今の戻るアイコンの上端と同じになる。h1 の下の余白は変えず、見出しの下の日記との間を保つ(spec US1-3)。
- **Alternatives considered**:
  - flex(`display: flex`): 同じことはできるが、右側の幅を縮ませるのに `min-width: 0` と `flex: 1` が要る。2列の配置を宣言的に書けるグリッドのほうが読みやすい。
  - 戻るアイコンを `float` にして h1 を `display: flow-root`: 回り込みは防げるが、意図が読み取りにくい。却下。
  - 戻るアイコンを `position: absolute` にして h1 に左の余白: 戻るアイコンが行の高さに入らず、文字 200% で下の要素と重なりうる。却下。

## §3 縦の中心のそろえ方: 行の文字の大きさを h1 と同じにして `1lh` を使う

- **Decision**:

  ```css
  /* PC: h1 の UA の大きさ(2em)と同じにし、行の 1lh を h1 の1行目の高さにそろえる */
  .back-link-heading > .back-link-row {
    display: flex;
    align-items: center;
    min-block-size: 1lh;
    font-size: 2em;
  }
  /* h1 の1行目が 44px より低いときは、上に余白を足してアイコンの中心にそろえる */
  .back-link-heading > h1 {
    padding-block-start: max(0px, (44px - 1lh) / 2);
  }
  /* 046 の既存の規則にセレクターを足す(1.25rem の知識は1か所のまま) */
  @media (max-width: 30rem) {
    h1,
    .back-link-heading > .back-link-row {
      font-size: 1.25rem;
    }
  }
  ```

  055 の規則(`font-size: 2em` を含む)は、`styles.css` の 046 のメディアクエリ(`@media (max-width: 30rem) { h1 … }`)**より前**に書く。同じ詳細度(0,2,0)の `font-size` をメディアクエリ側で上書きするため。

- **Rationale**:
  - 戻るアイコンの行と h1 は同じ親(`.back-link-heading`)を持つので、`2em` は h1 の UA の `2em` と同じ値になり、`line-height`(1.6)も同じく継承する。よって行の `1lh` は h1 の1行目の高さと等しい。
  - 1行目の高さを L とすると、
    - L < 44px(スマートフォン 32px): 行の高さは 44px、アイコンの中心は 22px。h1 は上に (44 − L) / 2 の余白を持ち、1行目の中心は (44 − L) / 2 + L / 2 = 22px。一致する。
    - L ≥ 44px(PC 51.2px、スマートフォン 200% 64px): 行の高さは L、アイコンの中心は L / 2。h1 の余白は 0 で、1行目の中心は L / 2。一致する。
    - 見出しが折り返しても、アイコンは1行目の中心のまま動かない(FR-002、Edge Cases)。
  - 行の `font-size` はアイコン(SVG の `width="24"`・`.icon-link` の 44px)にも、吹き出し(`font-size: 0.75rem`)にも影響しない。
  - `lh` 単位は Chrome 109・Firefox 120・Safari 16.4 以降で使え、憲章の対象(各ブラウザーの最新安定版)を満たす。
  - h1 自体の `font-size` の規則は変えない(FR-005)。046 の E2E(360px で 20px、1280px で 32px)も変えずに通る。
- **Alternatives considered**:
  - `align-items: center`: 見出しが1行のときは正しいが、折り返すとアイコンが見出し全体の中央に来て、1行目からずれる(FR-002 違反)。却下。
  - `align-items: first baseline`: アイコン(SVG だけ)には文字のベースラインがなく、ブラウザーが下端から合成する。中心がそろう保証がない。却下。
  - h1 に負の `margin-block-start: calc((44px - 1lh) / 2)`: L が大きいとき(PC・文字 200%)、h1 が上の要素へはみ出す。却下。
  - h1 の大きさを CSS 変数にして全体で参照: 046 の要素セレクター1つの規則を、本機能のために全画面へ広げることになる。セレクターを1つ足すほうが変更が小さい(憲章 VI)。却下。
  - 固定の px で上の余白を決める: 文字の大きさの設定(200%)と画面の幅で 1行目の高さが変わるため、ずれる。却下。

## §4 依存

- **Decision**: 追加しない。
- **Rationale**: React・CSS グリッド・`lh` 単位(ブラウザーの標準機能)だけで足りる。脆弱性の状況は変わらない(品質ゲートの `npm audit` で確認)。

## §5 既存テストへの影響

| # | ファイル・テスト | 今の確認 | 変更 | 理由 |
|---|---|---|---|---|
| E1 | `e2e/simplify-titles.spec.ts` 「has the same position and size on the three pages, above the heading (US3-6, FR-011)」 | 戻るアイコンの下端 ≤ h1 の上端(見出しの上)。3つのページで x・幅・高さが同じ | 「戻るアイコンの右端 ≤ h1 の左端、縦の範囲が重なる(同じ行)」に置き換え、テスト名から「above the heading」を「in the same row as the heading」に変える。位置・大きさが3つのページで同じことの確認(`boxes`)はそのまま残す。テストのコメントに「055 FR-004 で 046 FR-011 の『見出しの上』を『同じ行の左端』に置き換え」と書く | 仕様変更(055 FR-004)。期待値は緩めない(同じ位置の確認を残し、新しい配置を厳密に確かめる) |
| E2 | `e2e/simplify-titles.spec.ts` 「does not change the text size of the body and the buttons (FR-007, US2-4)」 | `main p, .diary-page p` の最初の要素の `font-size` が 360px と 1280px で同じ | 対象のセレクターを `main p:not(.back-link-row), .diary-page p` にする。比べる対象(本文・ボタン・h2)と期待値(360px と 1280px で同じ)は変えない | 実装で分かった。`p.back-link-row` が `main` の最初の `p` になり、行の `font-size`(h1 と同じ 2em / 1.25rem。§3)が 360px と 1280px で変わる。この行は見える文字を持たない配置の道具で本文ではない。本文の大きさが変わらないことの確認は残る |

次は変えずに通ることを確かめる(影響なし):

- `e2e/simplify-titles.spec.ts` の「keeps the comments heading on one line at 360px」(右の列の幅 360 − 余白 − 44 − 8px に「コメント」20px × 4 文字は収まる)、「fits in 360px with the text at 200%」(`.back-link-row` の `scrollWidth`)、h1 の大きさ(20px / 32px)、44px、吹き出し、ダーク・強制カラー。
- `apps/web/tests/back-link.test.tsx`・`diary-subpage.test.tsx`・`friends-page.test.tsx` の DOM 順・名前・href・404 のテスト(DOM 順を変えないため)。

## §6 確かめ方(E2E の測り方)

- **同じ行**: 戻るアイコン(`a.back-link`)と h1 の `boundingBox()` で、`icon.x + icon.width ≤ h1.x` かつ縦の範囲が重なる。
- **縦の中心**: h1 の最初のテキストの行の矩形(`Range.getClientRects()[0]`。文字の領域は半行送りが上下に等しく入るため、行の中心と一致する)の中心と、アイコンの中心の差が 1px 以内。
- **折り返しが右の列の中**: 360px で日付のみんなの日記の h1 の `getClientRects()` が2つ以上になり、そのすべての `left` が `icon.x + icon.width` 以上。h1 の `scrollWidth ≤ clientWidth`。
- **横スクロールなし(200%)**: `.back-link-heading` の `scrollWidth − clientWidth ≤ 0`、h1 の右端 ≤ 360。戻るアイコンと h1 の矩形が重ならない。
- **吹き出しが隠れない**: 戻るアイコンにフォーカスし、`.icon-link__name` の矩形の中心で `document.elementFromPoint` が吹き出し(またはその中)を返す。

## §7 レビューでの修正: h1 の下の余白(余白の相殺)

- **問題**: h1 を `.back-link-heading` のグリッドの子にすると、h1 の下の余白(0.67em)は次の要素の上の余白と相殺されず、足し算になる(1280px で 21.4px → 37.4px)。§2 の「h1 の下の余白は変えない」に反していた。
- **修正**: h1 の上下の余白を 0 にし、グリッド自身の `margin-block-end` を `calc(0.67 * 2rem)`(スマートフォンは `calc(0.67 * 1.25rem)`)にする。グリッド自身の余白は隣の要素と相殺されるので、変更前と同じ `max(0.67em, 次の要素の上の余白)` になる。
- **確認**: `e2e/back-link-inline-title.spec.ts` に、4か所・360px・1280px で、行の下端から次の要素までの距離が `max(0.67 × h1 の大きさ, 次の要素の上の余白)` になるテストを足した(先に失敗を確かめた)。
