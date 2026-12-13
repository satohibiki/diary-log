# Research: 日記のページを、実物の日記帳(ノート)に近い見た目にする

計画(plan.md)の Technical Context に未確定の項目は残っていない。以下は、spec が計画に任せた事項と、設計上の選択の記録である。

## §1 装飾を描く場所: CSS だけ(DOM を変えない)

- **Decision**: リング・綴じ穴は `.diary-page::before` の背景画像、紙の縁は `.diary-page` の `border`、紙の重なりと影は `.diary-page` の `box-shadow` で描く。`DiaryPage.tsx` と DOM は変えない。
- **Rationale**:
  - 日記のページを表示するすべての画面(記入・編集・閲覧・ノート・日付の画面の欄・お気に入り・検索)は `DiaryPage`(`article.diary-page`)を使っており、`.diary-page` のスタイルを変えるだけで FR-009 の範囲に1箇所で適用できる。023 の表紙は `.notebook-cover` で別のため、自動的に対象外になる。
  - 疑似要素の背景画像・`border`・`box-shadow` はアクセシビリティツリーに現れず、フォーカスも受けない。FR-010 を追加の属性なしで満たす。
  - 背景画像の読み込みに失敗しても、ページの中の文字と操作は影響を受けない(FR-011a)。
  - DOM が変わらないため、既存の単体テスト・E2E のセレクターと、キーボードの順序(US1-4)が変わらない。
- **Alternatives considered**:
  - **React の部品にインラインの `<svg>` を加え、`<pattern>` でリングを並べる**: DOM と各画面のテストに影響し、`aria-hidden` の付け忘れの余地ができる。`<pattern>` は端で切れたリングが出る。不採用。
  - **JavaScript でページの高さを測ってリングの数を決める**: `ResizeObserver` が必要になり、読み込み直後にずれが出る。CSS の `space` で足りる(憲章 VI)。不採用。

## §2 リングの画像の形式: 同じ配信元の SVG のタイル

- **Decision**: リング1個と綴じ穴1個を描いた SVG(`apps/web/src/assets/notebook-ring.svg`、viewBox `0 0 56 40`)を手で書く。CSS から `url('./assets/notebook-ring.svg')` で参照し、Vite がハッシュ付きの `/assets/` のファイルとして出力する。
- **Rationale**:
  - ベクター画像なので、拡大200%・幅 1920px 以上・高密度の画面でもぼやけず、ギザギザにならない(FR-003、US3-3)。
  - 参考画像(PNG)を貼らずに同じ見た目を描き直す(FR-012)。
  - 1KB 程度で、既存の静的配信が `/assets/` に `immutable` のキャッシュを付けるため、SC-006 への影響は小さい。
  - 静的配信の MIME の表(`apps/server/src/platform/static.ts`)に `.svg` → `image/svg+xml` が既にある。
- **Alternatives considered**:
  - **参考画像の PNG を切り出して使う**: 拡大で粗くなり、紙の色が白で既存の配色と合わない(spec の Clarifications)。不採用。
  - **CSS のグラデーション(`radial-gradient`)だけで描く**: 画像の通信は不要になるが、輪の曲線を表しにくく、ブラウザによって縁がギザギザになる。不採用。
  - **`public/` に置いて `/notebook-ring.svg` で参照する**: 埋め込みの設定は不要になるが、ハッシュが付かず、静的配信のキャッシュが `no-cache` になる。変更時の古いキャッシュの扱いも Vite の資源と揃わない。不採用。

## §3 リングの並べ方と間隔

- **Decision**:
  - `::before` を `.diary-page` の上端から下端まで(`top: 0; bottom: 0`)、紙の左端から外へ `--ring-overhang` だけはみ出す位置に置く。
  - 背景は `background: url(...) left top / var(--ring-tile-w) var(--ring-pitch) no-repeat space`(x は繰り返さず、y は `space`)。
  - `--ring-pitch`(タイルの高さ = リングの間隔): 2rem。幅 30rem 以下の画面では 1.5rem。`--ring-tile-w` = `--ring-pitch × 1.4`。
- **Rationale**:
  - `space` は、タイルの大きさを保ったまま、領域に収まるだけの個数を並べ、余りをタイルの間に均等に配る。ページが縦に伸び縮みしても、リングは縦横に歪まず、端で切れたリングも出ない(FR-003、US1-3)。1ページの中の間隔は均等で、ページの長さによる間隔の差はタイル1個分の余りを個数で割った量(最大でも間隔の数%)にとどまる。
  - `round` はタイルを伸び縮みさせるため、リングがわずかに歪む。`repeat` は下端で切れる。どちらも不採用。
  - 間隔の根拠(参考画像の比率): 参考画像はノートの幅 約355px・リングの間隔 約25px(比 約0.07)、高さ約515px に約20個。日記のページは幅 約36〜38rem、絵日記の8行で高さ 約45rem 以上のため、2rem の間隔で約22個以上になり、参考画像の印象(約20個の密度)に近い。幅 30rem 以下では、ページの幅に対してリングが大きくなりすぎないよう 1.5rem にする。
  - 単位を rem にすることで、ブラウザの文字の拡大に合わせてリングも拡大し、文字との比率が保たれる。

## §4 紙の四隅と縁

- **Decision**: `.diary-page` の `border-radius` を 1.5rem → 0.5rem、`border: 1px solid var(--page-edge)`(`--page-edge: #767676`)。紙の色(`--page-paper: #e6e6e6`)と中の枠線(`--page-line: #222`)は変えない。
- **Rationale**: 参考画像の角の丸みはノートの幅の約2%で、今のカード(1.5rem)より小さい(FR-002)。参考画像の紙の縁は細い灰色の線である。中の枠線(`.diary-page__sheet` の黒い 2px)は 002 の配色として残す(FR-006)。

## §5 紙の重なりと影

- **Decision**: `.diary-page` の `box-shadow` を、次の順で重ねる(`--stack-step: 0.1875rem`)。
  1. `step step 0 -1px var(--page-paper)`、`step step 0 0 var(--page-edge)` … 1枚目の紙(紙の色と、その縁)
  2. `2step 2step 0 -1px var(--page-paper)`、`2step 2step 0 0 var(--page-edge)` … 2枚目の紙
  3. `calc(2step + 0.125rem) calc(2step + 0.25rem) 0.375rem rgb(0 0 0 / 0.3)` … 束の下の影
- **Rationale**:
  - 参考画像のように、右下へ少しずつずれた2〜3枚の紙の端と、束の影が見える(FR-004)。ページの角の丸みにも沿う。
  - `box-shadow` はレイアウトに影響せず、スクロールできるはみ出しにもならないため、横スクロールの原因にならない(FR-011)。ただし親の `overflow` で切れないよう、右下に `--stack-depth`(= `2 × --stack-step` = 0.375rem)の外側の余白を確保する(§6)。
  - 重なりは小さいので、狭い画面でも省かない。spec は省いてよいとしているが、省く理由がない。
  - めくれた角は描かない(FR-004、FR-005)。
- **Alternatives considered**: 紙ごとに疑似要素(`::after`)を重ねる案は、`::before` をリングに使うため要素が足りず、DOM の追加が必要になる。不採用。

## §6 場所の確保と、文章欄の幅

- **Decision**:
  - `--ring-overhang` = `--ring-pitch × 0.5`(リングが紙の左の外へ出る量)。`--ring-inset` = `--ring-pitch × 0.75`(綴じ穴が紙の内側に入る量)。
  - `.diary-page` の左の内側の余白: `calc(var(--ring-inset) + 0.5rem)`(今の 1rem → 2rem。幅 30rem 以下では 1.625rem)。上・右・下の内側の余白は今の 1rem のまま。
  - 外側の余白: `margin-left: max(var(--ring-overhang), (100% - var(--page-max)) / 2)`、`margin-right: max(var(--stack-depth), (100% - var(--page-max)) / 2)`、`max-width` は使わない。`--page-max` = 今の 36rem + 左の内側の余白の増分(1rem)+ 縁の左右 1px ずつ(2px)= `calc(37rem + 2px)`。上下の `margin: 1rem` は変えない(紙の重なり 0.375rem より大きい)。
- **Rationale**:
  - 綴じ穴とリングは紙の左の余白とその外側に置き、絵の枠・日付欄・天気欄・文章欄に重ねない(FR-007)。見出し(年・書いた人)も左の余白より内側にあるため重ならない。
  - デスクトップでは、ページの幅の上限を内側の余白の増分だけ広げるので、`.diary-page__sheet` の幅、つまり絵・日付・天気・文章欄の幅は 002 と同じになる。行の折り返しが変わらないため、罫線と文字の位置(002 SC-001)と、記入と閲覧の折り返しの一致(002 の (i))が保たれる。
  - 幅 360px では、左の外側 0.75rem・左の内側の増分 0.625rem・右の外側 0.375rem の合計 約28px だけ文章欄が狭くなる。今の文章欄(実測 268px。T001、chromium・firefox・webkit で同じ)の約90%(240px 見込み) で、基準の 85% 以上を満たす見込み。
  - 023 のノートの `.notebook__stage` は `overflow-x: clip` のため、リングと紙の重なりがはみ出すと切れる。外側の余白で確保することで切れない。
- **基準(spec US3-1 が計画に任せた)**: 文章欄(`.ruled-text`)の幅は、幅 1280px で 002 と同じ(差 1px 以内)、幅 360px で 002 の 85% 以上。002 の値は T001 で `main` の表示から測り、`e2e/notebook-look.spec.ts` の定数として記録する。

## §7 装飾の配色とコントラスト

- **Decision**: ライトとダークで同じ固定の色にする。

| 用途 | 色 | 背景 | コントラスト比(概算) |
|---|---|---|---|
| リングの針金(外側の線、太さ 3) | `#7a7a7a` | 紙 `#e6e6e6` / 背景ライト `#fbf8f1` / 背景ダーク `#1d1a16` | 3.4 / 4.0 / 4.0 |
| リングの光沢(内側の細い線) | `#d4d4d4` | (飾り。外側の線で 3:1 を満たすため対象外) | — |
| 綴じ穴 | `#3a3a3a` | 紙 `#e6e6e6` | 約 8 |
| 紙の縁・重なった紙の縁(`--page-edge`) | `#767676` | 紙 `#e6e6e6` / 背景ライト / 背景ダーク | 3.6 / 4.3 / 3.8 |
| 束の影 | `rgb(0 0 0 / 0.3)` | (飾り。縁の線で紙の重なりが分かるため対象外) | — |

- **Rationale**:
  - FR-006 の「ライトとダークの両方で背景の上で見分けられる(3:1 以上を目安)」を、1つの色で満たす。紙の色を両方のモードで固定している 002 の考え方と同じで、SVG を1件で済ませられる。
  - 文字と背景のコントラスト(4.5:1 以上)は、紙と文字の色を変えないため 002 のまま。既存の axe のテスト(ライト・ダーク)で確かめる。
  - 正確な値は `paper-look.test.ts` で WCAG 2.1 の相対輝度の式から計算して確かめる。実装で色を微調整する場合も、このテストを満たす範囲に限る。
- **強制カラー(ハイコントラスト)**: ブラウザが `box-shadow` を消し、`border` を `CanvasText` にする。背景画像(リング)は残る。文字・入力欄の枠は既存のスタイルのまま見える。特別な指定は加えない(E2E で文字が見えることだけ確かめる)。

## §8 配信と CSP: 画像を `data:` URL に埋め込まない

- **Decision**: `apps/web/vite.config.ts` のビルドの設定に `assetsInlineLimit: 0` を加える。CSP は変えない。
- **Rationale**:
  - Vite は既定で 4KB 未満の資源(SVG を含む)を `data:` URL として CSS に埋め込む。本番の CSP は `img-src 'self' blob:` のため、`data:` の背景画像は拒否され、装飾が表示されない。
  - CSP に `data:` を足すと、日記の内容に紛れた `data:` の画像も読み込めるようになり、守りが弱まる。設定で埋め込みを止めるほうが安全(憲章 I)。
  - 開発サーバー(`vite`)も同じ値(`build.assetsInlineLimit`)で埋め込むかを決める(実装で確認。T006)。そのため設定は開発(`serve`)にも指定し、開発と本番で同じ配り方にする。E2E では、開発サーバーに加えて本番用ビルドを配る `https://localhost:4173`(既存の `performance.spec.ts` と同じ)でも確かめる。
  - `0` は他の小さな資源(書体のファイルなど)も埋め込まなくなるが、`font-src 'self'` の CSP とも合う方向で、振る舞いの悪化はない。
- **記録**: ADR-0023。

## §9 依存

- **Decision**: 追加しない。
- **Rationale**: CSS と手で書いた SVG で足りる。コントラスト比の計算はテストの中の数行の関数で足り、ライブラリは不要(憲章 VI)。脆弱性の状況の調査も不要。

## §10 参考画像の出典と利用許可(FR-012)

- **Decision**: `specs/024-realistic-notebook-look/reference/README.md` に記録する。
  - ファイル: `rdesign_3166.png`(800×600)
  - 提供: 依頼者(人間)が PALH-20 のコメント(2026-12-13)で添付
  - 利用許可: 依頼者が「利用は許可されています」と回答(2026-12-13)。画像を使うかどうかはチームに任された
  - 入手元のサイト名: Issue に記載がない(ファイル名から素材サイトの素材と推測されるが、未確認)
  - 使い方: 見た目を合わせる手本としてだけ使う。ビルド・配信に含めない。SVG は手で描き直し、画像の画素・線をなぞって取り込まない
  - 最初の参考資料(ストック素材サイトのイラスト集のリンクプレビュー)は使わない
- **Rationale**: 入手元のサイト名は記録に残っていないが、配信物に参考画像を含めず、手本として描き直すだけなので、作業は止めない。入手元を記録する必要がある場合は、人間に確認して README に追記する(申し送り)。

## §11 023 のめくる途中の見た目

- **Decision**: 023 のスタイル(`.notebook__stage`、`.notebook__leaf`)は変えない。
- **Rationale**: めくれる紙は `overflow: hidden` だが、リングと紙の重なりは §6 の外側の余白の内側に収まるため、通常は切れない。回転の途中で一部が切れて見えることがあっても、文字は読め、見た目が大きく乱れない(spec の Edge Cases の基準)。めくる動きの変更は spec のスコープ外。

---

# ページめくり(FR-016〜FR-022、SC-008。人間の回答 B で追加)

## §12 めくる層の構造: 「今の紙の位置に重ねた、切り取りの枠」+「紙1枚の写し」

- **Decision**:
  - ノートの各ページ(`.notebook__page` の中の `DiaryListItem`)は今までどおり、**動かない層**として描く。リング(`.diary-page::before`)と紙の束(`.diary-page` の `box-shadow`)は、この動かない層にだけある。
  - めくる間だけ、`.notebook__stage` の中に **めくりの枠** `.notebook__turn`(新規、`aria-hidden`・`inert`)を置く。枠は、今のページの紙(`.notebook__page .diary-page`。隣が仮のページのときは `.notebook__placeholder`)の外枠(縁を含む矩形)と同じ位置・大きさにし、`overflow: clip` で中身を切り取る。位置と大きさは、めくり始めに `useLayoutEffect` で今の紙の `getBoundingClientRect()` を `.notebook__stage` からの相対値として測り、枠のスタイル(`top`・`left`・`width`・`height`)に入れる。描く前に測るため、位置のずれた枠が一瞬見えることはない。
  - 枠の中には、**日記の紙1枚の写し**だけを置く。`DiaryListItem`(いいね・コメントの行を含む)ではなく、`DiaryCard`(= `article.diary-page` 1枚)を描き、写しでは `.notebook__turn .diary-page` で `margin: 0`・`box-shadow: none`・`::before { content: none }` にする(リングと紙の束を写さない。FR-016、FR-019)。写しの幅は枠の幅 = 今の紙の幅なので、文字の折り返しは動かない層と同じになる。
  - 「次のページ」: 枠の中に **めくる紙** `.notebook__leaf`(= 出ていく日記 `turn.from` の写し)を1枚置き、`rotateY(0deg)` → `rotateY(-90deg)` で回す。その下には動かない層の次のページがそのまま見える(FR-018)。
  - 「前のページ」: 枠の中に、下から順に **下の紙** `.notebook__under`(= 出ていく日記 `turn.from` の写し。回さない。`min-height: 100%` で枠いっぱいに紙を敷き、下の新しいページを隠す)と、**めくる紙** `.notebook__leaf`(= 入ってくる日記、つまり今のページの写し)を置き、めくる紙を `rotateY(-90deg)` → `rotateY(0deg)` で回す。動きが終わると枠ごと取り除き、動かない層の今のページ(めくる紙と同じ見た目)が現れる(FR-018)。
  - 隣が仮のページ(読み込み中・失敗、023 FR-014)のとき: 枠は仮のページの矩形に合わせる。「次」では出ていく紙の写しを回す(枠で切り取る)。「前」では、下の紙に出ていく紙の写し、めくる紙に **白紙**(`.notebook__leaf--blank`。紙の色と縁だけ)を使う。仮のページにはリングを描かない(spec の Edge Cases で許容)。
  - 紙の外の要素(`CardReactions` のいいね・コメントの行など)は動かない層にだけあり、めくり始めと同時に新しいページの内容になる(今と同じ。FR-020)。
- **Rationale**:
  - 023 の `.notebook__leaf` は `inset: 0` でノートの領域いっぱいに `DiaryListItem` 全体を置いて回していた(QA の差 1・5)。紙1枚の写しを、紙の矩形で切り取った枠の中で回せば、めくる紙は紙の外に出ない(FR-016、FR-020)。
  - 枠の `overflow: clip` で、遠近法で手前に来た部分の見かけの拡大、真横に近い角度でリングより左へ出る部分、出ていく紙が新しい紙より縦に長い場合の下端が切り取られる。紙は真横(-90deg)で幅 0 に見え、それ以上は回さない(FR-020)。
  - DOM の構成を変えずに済む案(CSS だけで `.notebook__page .diary-page` 自体を回す)は、紙が1枚しかないため「下から次の紙が現れる」「上に重なってくる」を表せない。不採用。
  - 紙の外の要素を写さないため、写しにはボタン・リンクがほぼなく(タグのリンクなど)、それも `inert` でフォーカスできない。
- **Alternatives considered**:
  - **今の紙の矩形を CSS の anchor positioning で合わせる**: 対象ブラウザ(Firefox・Safari の最新安定版)での対応が揃っていない。不採用。
  - **めくる間はノートの領域の高さを、出ていく紙と入ってくる紙の高い方に合わせる**: いいね・コメントの行やめくるボタンが上下に跳ねる。不採用。
  - **`scaleX()` で縮めるだけの2Dの動き**: 枠の外に出ないが、紙が「返る」ように見えにくい(SC-009)。不採用。ただし遠近法による見かけの拡大は枠で切るため、3D の回転でも FR-020 を満たす。

## §13 回る軸: 綴じ穴の中心(`--ring-axis`)

- **Decision**: `.diary-page` のトークンに `--ring-axis: calc(var(--ring-pitch) * 0.35)` を加える(紙の外枠の左端から綴じ穴の中心までの距離。SVG のタイルで紙の左端 x = 20、綴じ穴の中心 x = 34、タイルの高さ 40 = `--ring-pitch` から、(34 − 20) / 40 = 0.35)。めくる紙の `transform-origin` を `var(--ring-axis) 50%` にする。回転の指定は写しの `article.diary-page`(`.notebook__leaf .diary-page`)に付け、`--ring-pitch` が狭い画面で 1.5rem に変わっても同じ式で追従させる。
- **Rationale**: 「次」「前」とも、軸は左のリングの線(FR-017)。値は SVG の図形と一緒に決まる知識なので、間隔と同じ場所に1つだけ定義する(憲章 VII)。`paper-look.test.ts` に、SVG の綴じ穴の中心と紙の左端から求めた比が `--ring-axis` の係数(0.35)と一致することを加え、どちらかだけを変えたときに気付けるようにする。
- **向き**: CSS の `rotateY` は、負の角度で右側が手前(見る人の側)に来る。「次」は 0 → -90deg(右端が手前に持ち上がり、左へ返って真横で見えなくなる)、「前」は -90deg → 0(真横から手前を通って、今の紙の上に重なる)。023 の「前は右端を軸に +100deg」は使わない(QA の差 3)。
- **遠近法**: 遠近は、めくる紙のキーフレームに `perspective(1600px) rotateY(...)` として書く(1600px は 023 の `.notebook__stage` と同じ値)。変形の関数としての `perspective()` は `transform-origin`(= 軸)を視点の基準にするため、`--ring-axis` を枠の側に持ち出さずに済む(`--ring-axis` は `.diary-page` に定義され、枠からは参照できない)。値の微調整は見た目だけの調整として実装に任せる。`.notebook__stage` の `perspective` は不要になるため外す。

## §14 リングが紙の上に見える重なり順

- **Decision**: `.notebook__turn` に `z-index: 1`、`.notebook__stage .diary-page::before` に `z-index: 2` を付ける(どちらもノートの中だけ)。`.notebook__stage` は `position: relative` に加えて `isolation: isolate` で重なりの文脈を作り、外(共通のメニュー・ツールバー)の重なり順に影響させない。
- **Rationale**: 写しにはリングがないので、めくる紙が動かない層のリングを覆うと、めくる間リングが消える(FR-019 違反)。リングを枠より上に描けば、リングは綴じ穴を通る針金として紙の上に残る(実物と同じ)。`::before` の `z-index` をノートの外で付けないのは、記入画面などで固定表示の部品(ツールバー)との重なり順を変えないため。

## §15 時間・動きを減らす設定・読み上げ(FR-021、FR-022)

- **Decision**: 動きは 400ms・`ease-in-out`(023 の 400ms を維持)。片付けは今の `onAnimationEnd` と `LEAF_TIMEOUT_MS`(1000ms)のまま。動きを減らす設定では `flip()` が `turn` を作らないため枠を描かない(今と同じ)。CSS の `prefers-reduced-motion` の指定は対象を `.notebook__turn` に替える。枠は `aria-hidden="true"`・`inert`。読み上げ(`aria-live` の文)とボタン・矢印キー・スワイプの処理は変えない。
- **状態**: `notebook-state.ts` の `Turn`(`{ from, direction, seq }`)と `flip()`・`turnEnded()` は変えない。枠の中に何を描くかは、純粋な関数 `turnLayers(state)` を `notebook-state.ts` に加えて決める。返す値は `{ under: NotebookItem | null; leaf: NotebookItem | 'blank' }` で、次 → `{ under: null, leaf: from }`、前 → `{ under: from, leaf: 今のページ ?? 'blank' }`。単体テストで確かめられる形にする(憲章 V)。

## §16 SC-008 の確かめ方(動きを途中で止めて測る E2E)

- **Decision**: `e2e/notebook-look.spec.ts` に US4 の E2E を加える。ボタンを押した直後に、`document.getAnimations()` のうち `.notebook__leaf` の要素のアニメーションを `pause()` し、`currentTime` を 100・200・300ms に設定して、各時点で次を測る。
  1. **大きさ**: めくる紙(`.notebook__leaf .diary-page`)の `offsetWidth` が今の紙の外枠の幅と同じ(差 1px 以内)。枠(`.notebook__turn`)の矩形が今の紙の外枠の矩形と同じ(差 1px 以内)。回転による見かけの変化は `offsetWidth`(変形前の大きさ)を使うことで除く。
  2. **軸**: めくる紙の `getComputedStyle().transformOrigin` の x と、めくる紙の変形前の左端(枠の左端)の和が、動かない層のリングの綴じ穴の中心(紙の外枠の左端 + `--ring-pitch` × 0.35。`--ring-pitch` は `::before` の `backgroundSize` の高さから求める)と、綴じ穴の直径(`--ring-pitch` × 11/40)以内で一致する。さらに `DOMMatrix` で、めくる紙の左上の点を軸の位置に置いたときに、変形の前後で x がずれない(軸の上の点が動かない)ことを確かめる。
  3. **リング**: 動かない層の `.diary-page::before` の矩形・`backgroundImage`・`backgroundSize` が、めくる前に測った値と同じ。めくる紙の写しの `::before` の `content` が `none`。`.notebook__stage .diary-page::before` の `z-index` が `.notebook__turn` より大きい。
  4. **重なり**: 枠の矩形が、ユーザーページの見出し、めくるボタン(`.notebook__controls`)、いいね・コメントの行(`.notebook__page` の中の `CardReactions`)、共通のメニュー・ツールバーのいずれとも交わらない。枠の左端が紙の外枠の左端以上(リングより左に描かない)。
  5. **横スクロール**: `document.documentElement.scrollWidth ≤ clientWidth`。
  - これを「次のページ」「前のページ」それぞれで、幅 360px と 1280px、Playwright の chromium・webkit・firefox のプロジェクトで行う。最後に `play()` して、動きの終わりに枠が取り除かれることを確かめる。
- **Rationale**: アニメーションを止めて測ると、時間に左右されない(不安定にならない)。Web Animations API の `getAnimations()` は CSS のアニメーションも返し、対象ブラウザのすべてで使える。

## §17 023 の research §8 との関係

- 023 の research §8 の「出ていくページの DOM をそのまま回転させる」「次のページは左端を軸に左へ、前のページは右端を軸に右へ」「層はノートの領域全体を覆う」は、本 Feature の §12〜§15 で置き換える。023 の spec(FR-010「紙のページがめくれる様子が分かる動き」など)は書き換えない(矛盾しないため。spec の Clarifications)。023 の research §8 の先頭に、置き換えた先を示す1行の注記を加える(本文は変えない)。
- ADR-0022 の決定6(めくる動きは CSS の 3D 変形とキーフレームで作り、依存を追加しない)は、本 Feature でもそのまま満たす。新しい ADR は不要(依存・保存形式・セキュリティの判断の変更がないため)。

## §18 spec の「紙の外の要素」の解釈(spec に反映済み)

- spec の FR-016 は、紙の外の要素として「書いた人、お気に入りの星、タグ、いいね・コメントの行、閲覧画面を開く操作」を挙げている。しかし今の DOM では、**日付・お気に入りの星・書いた人の見出し(`.diary-page__heading`)とタグ(`DiaryTags`)は紙(`article.diary-page`)の中**にあり、紙の外にあるのは、いいね・コメントの行(`CardReactions`)と、検索の結果の「この日記を開く」だけである(ノートでは後者はない)。
- 見出しとタグを紙の外へ移すと、002・021・022 で決めたページの中の構成が変わり、FR-008(中の構成を変えない)に反する。
- **この計画の解釈**: めくる紙は `article.diary-page` 1枚(紙に書かれた日付・見出し・タグを含む)とし、回さないのは紙の外にある要素(いいね・コメントの行など)とする。FR-020 の「見出し(書いた人・ニックネーム)」は、ノートの外にあるユーザーページの見出し(プロフィール画像・ニックネーム・ID)と解釈する。QA の差 1・5 が問題にしたのは、いいね・コメントの行と、ノートの領域全体を覆う板である。
- spec の文言の修正(FR-016 の列挙から、紙の中にある要素を外す)は Requirements Analyst に依頼する。
