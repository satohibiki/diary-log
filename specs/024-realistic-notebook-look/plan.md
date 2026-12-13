# Implementation Plan: 日記のページを、実物の日記帳(ノート)に近い見た目にする

**Branch**: `024-realistic-notebook-look` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/024-realistic-notebook-look/spec.md`

## Summary

日記のページ(`.diary-page`、002)の外側を、参考画像 `reference/rdesign_3166.png` のリングノートに近い見た目にする。ページの中の構成・書体・罫線・振る舞い・保存内容は変えない。

- **作り方**: **CSS だけ**で作る。React の部品(`DiaryPage.tsx`)と DOM は変えない(research.md §1)。
  - **リングと綴じ穴**: 1組分(リング1個と綴じ穴1個)を描いた小さな **SVG のタイル**(`apps/web/src/assets/notebook-ring.svg`、新規)を、`.diary-page::before` の背景として縦に `background-repeat: no-repeat space` で並べる。ベクター画像なので拡大200%・幅の広い画面でもぼやけない。`space` はタイルの大きさを変えずに数を増減するので、ページが縦に伸び縮みしてもリングは歪まず、途中で切れたリングも出ない(research.md §2、§3)。
  - **紙の四隅と縁**: `.diary-page` の角の丸みを 1.5rem から 0.5rem に小さくし、1px の灰色の縁(`--page-edge`)を付ける(research.md §4)。
  - **紙の重なりと影**: `.diary-page` の `box-shadow` を重ね、右下へ少しずつずれた紙2枚の縁と、その下の影を描く(research.md §5)。
  - **場所の確保**: 綴じ穴の分だけページの左の内側の余白を広げ、リングが紙の左の外側へ出る分と、紙の重なりが右下へ出る分を、ページの外側の余白で確保する。デスクトップでは中の欄(絵・日付・天気・文章)の幅を今と同じに保つ(research.md §6)。
- **配色**: 紙の色・枠線・文字・罫線・テーマ色は変えない。リング・綴じ穴・紙の縁は、ライトとダークのどちらの背景の上でも、また紙の上でもコントラスト比 3:1 以上になる固定の灰色にする(research.md §7)。
- **狭い画面**: 幅 30rem(480px)以下ではリングを小さくする(間隔 2rem → 1.5rem)。リングと紙の縁は省かない(research.md §6)。
- **配信**: SVG はビルドに含め、アプリと同じ配信元の `/assets/` から配る。CSP(`img-src 'self' blob:`)で `data:` URL が拒否されるため、Vite が小さな画像を `data:` URL に埋め込まないよう `build.assetsInlineLimit: 0` にする。CSP は変えない(research.md §8、ADR-0023)。
- **装飾の扱い**: 背景画像と疑似要素だけで描くため、スクリーンリーダーの読み上げ・フォーカスの対象にならない。SVG が読み込めなくても、文章・日付・天気・絵の表示と操作には影響しない(FR-010、FR-011a)。
- **依存・保存**: 追加なし。新しいデータの保存・送信なし。
- **参考画像の記録**: 出典と利用許可を `reference/README.md` に記録する(FR-012、research.md §10)。
- **ページめくり(FR-016〜FR-022。人間の回答 B で追加)**: 023 の「ノートの領域全体を、左右の端を軸に回す」動きを、**紙1枚だけを、左のリング(綴じ穴の中心)を軸に返す**動きに置き換える(research.md §12〜§17)。
  - **2つの層**: 今のページ(`DiaryListItem`。リング・紙の束・いいね・コメントの行を含む)は動かない層のまま。めくる間だけ、今の紙の矩形に合わせて測った **めくりの枠** `.notebook__turn`(`overflow: clip`、`aria-hidden`、`inert`)を重ね、その中に日記の紙1枚の写し(`DiaryCard`。リングと紙の束を写さない)だけを置く(research.md §12)。
  - **次のページ**: 出ていく紙の写しを `rotateY(0)` → `-90deg` で回し、下の次のページを見せる。**前のページ**: 出ていく紙の写しを下に敷き、入ってくる紙の写しを `-90deg` → `0` で回して上に重ねる(023 の「出ていく紙が右へ回る」とは別の動き)。
  - **軸**: `.diary-page` に `--ring-axis`(= `--ring-pitch` × 0.35。SVG の綴じ穴の中心)を加え、めくる紙の `transform-origin` にする(research.md §13)。
  - **リングを動かさない**: 写しには `::before` と `box-shadow` を付けない。ノートの中だけ、動かない層のリングを枠より上の重なり順にする(research.md §14)。
  - **時間など**: 400ms のまま。動きを減らす設定・読み上げ・操作は 023 のまま(research.md §15)。
  - **SC-008**: アニメーションを途中(100・200・300ms)で止めて、枠と紙の大きさ・軸・リング・重なり・横スクロールを測る E2E を加える(research.md §16)。
  - **spec の解釈**: 日付・星・書いた人の見出しとタグは今の DOM では紙の中にあり、紙と一緒に返る。回さないのは紙の外のいいね・コメントの行など(research.md §18。文言の修正を Requirements Analyst に依頼する)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、Vite 8(Web)
- 追加: なし(research.md §9)

**Storage**: なし。DDL・保存形式・端末のストレージの変更なし

**Testing**:
- Vitest(Node): `paper-look.test.ts`(新規) — SVG のタイルの色と、`styles.css` の `--page-edge` の、背景・紙に対するコントラスト比(3:1 以上)。SVG に `<script>`・イベント属性・外部の参照がないこと。`vite.config.ts` が画像を `data:` URL に埋め込まないこと
- Vitest(jsdom): 既存の `diary-page.test.tsx` などをそのまま通す(DOM を変えないことの確認)
- Playwright(Chromium・Firefox・WebKit・mobile-360): `e2e/notebook-look.spec.ts`(新規) — リングの並び(上端から下端まで、間隔、歪まない)、装飾が欄に重ならない、紙の重なり、角の丸み、3つのスタイル、記入・閲覧・ノート・一覧の各画面、表紙に付かない、360px と拡大200%相当で横スクロールなし、文章欄の幅、SVG の読み込み失敗、外部への通信 0 件、`data:` URL でないこと、強制カラー
- 既存の E2E: `diary-page.spec.ts`(l)(罫線と文字の位置、002 SC-001)・(o)(360px)・(p)(紙の色)、`accessibility.spec.ts`(axe、キーボードだけでの記入、ダークモードのコントラスト)、`notebook.spec.ts`(めくる操作。ページめくりの追加で `aria-hidden` の確かめ先だけを変える。tasks.md の記録)、`performance.spec.ts`(SC-006)を変えずに通す
- ページめくり(追加): Vitest(Node)の `notebook-state.test.ts` に `turnLayers()`、Vitest(jsdom)の `notebook.test.tsx` にめくりの枠(枠が1つ、`aria-hidden`・`inert`、中に `article.diary-page` が「次」で1枚・「前」で2枚、いいね・コメントの行を含まない、フォーカスできる要素がない、`animationend` で取り除く)。Playwright の `notebook-look.spec.ts` に SC-008(アニメーションを 100・200・300ms で止めて測る。research.md §16)、US4-6〜US4-9

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。変更は `apps/web` だけ

**Performance Goals**: SC-006(閲覧画面が 2 秒以内に読める)を維持する。追加の通信は SVG 1件(1KB 程度、`immutable` でキャッシュ)だけ

**Constraints**:
- CSP を変えない。外部の資源・通信なし(FR-013)
- ページの中の構成・書体・罫線の位置・入力の操作を変えない(FR-008)
- 紙の色(`rgb(230, 230, 230)`)・文字の色・テーマ色を変えない(FR-006、既存 E2E (p))
- 023 の表紙(`.notebook-cover`)は変えない(FR-009)。めくる操作・読み込み・URL・読み上げ・動きを減らす設定は変えない(FR-022)。めくる動きの形だけを FR-016〜FR-021 のとおりに変える
- 幅 360px 以上・拡大200%で横スクロールなし(FR-011)

**Scale/Scope**: `apps/web/src/styles.css` の `.diary-page` の節の変更、SVG 1件(新規)、`vite.config.ts` の1行、テスト2ファイル(新規)、ADR 1件、`reference/README.md`。ページめくりの追加: `Notebook.tsx` と `notebook-state.ts` の変更、`styles.css` のノートの節、単体テスト2ファイルと `e2e/notebook-look.spec.ts` への追加

## 扱うデータ・想定される脅威・対策(憲章 I)

(ページめくりの追加分は表の T8〜T10)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 装飾(リングの SVG のタイル、CSS) | ビルドの成果物(`/assets/`)、ブラウザのキャッシュ | 日記の内容・利用者と関係しない固定の資源。全員に同じものを配る |
| 日記の内容(既存) | 画面の DOM | 表示の方法は変えない。装飾の生成に使わない(FR-015) |
| 参考画像 `rdesign_3166.png` | リポジトリの `specs/024-realistic-notebook-look/reference/` だけ | 見た目を合わせる手本。ビルド・配信の対象に含めない(FR-012) |

新しく保存・送信するデータはない。新しい個人情報も扱わない(FR-014)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **装飾の読み込みで外部へ通信し、閲覧の事実(いつ日記を開いたか)が外部に伝わる** | SVG はリポジトリに置き、ビルドに含めて同じ配信元の `/assets/` から配る。外部の URL・素材サイトを参照しない。CSP(`img-src 'self' blob:`)を変えない | E2E(記入・閲覧・ノートで、同じ配信元以外への要求が 0 件)、`paper-look.test.ts`(SVG に外部の参照がない) |
| T2 | **SVG に埋め込まれたスクリプト・外部参照の実行**(SVG を直接開いた場合を含む) | SVG は手で書いた静的な図形だけにし、`<script>`・`on*` 属性・`href`/`xlink:href`・`<foreignObject>`・`@import` を含めない。背景画像としての SVG はスクリプトを実行しない。直接開いた場合も、静的配信の応答に付く既存の CSP(`script-src 'self'`、`default-src 'none'`)と `nosniff` が効く | `paper-look.test.ts`(禁止した要素・属性がない) |
| T3 | **CSP 違反による装飾の欠落、または CSP を緩める変更**(Vite が SVG を `data:` URL に埋め込み、`img-src` に `data:` を足したくなる) | `build.assetsInlineLimit: 0` で埋め込みを止め、CSP は変えない(ADR-0023) | `paper-look.test.ts`(設定値)、E2E(本番用ビルドで背景画像の URL が `/assets/…svg` で、`data:` でない) |
| T4 | 装飾が文字・入力欄・操作に重なり、内容を隠す・誤操作を招く(クリックジャッキングに似た見落とし) | 装飾はページの左の余白と外側だけに置き、`pointer-events: none`。中の欄と操作に重ならない | E2E(リングの領域と、絵の枠・日付欄・天気欄・文章欄・操作の矩形が交わらない) |
| T5 | 日記の内容によるスクリプトの実行(XSS) | 表示の方法を変えない(React の文字列として描画)。装飾に日記の内容を使わない | 既存のテスト(001 FR-038) |
| T6 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |
| T7 | 参考画像の権利の侵害 | 参考画像は手本としてだけ使い、配信しない。SVG は手で描き直す。最初の参考資料(ストック素材)は使わない。出典と利用許可を記録する | `reference/README.md`、ビルドの成果物に PNG が含まれないこと(quickstart.md §6) |
| T8 | **めくる紙の写し(日記の内容の2つ目の DOM)が、読み上げ・フォーカス・操作の対象になり、別の日記を操作してしまう** | 枠 `.notebook__turn` に `aria-hidden="true"` と `inert`。写しは `DiaryCard` だけで、いいね・コメントの操作を含めない。`pointer-events: none` | 単体テスト(枠の中にフォーカスできる要素がない、読み上げの対象外)、E2E(動きの途中でめくるボタンが押せる) |
| T9 | めくる紙の写しが端末・サーバーに残る | 写しは部品の描画だけで、状態(`Turn`)は今と同じくメモリだけ。動きの終わりと `LEAF_TIMEOUT_MS` で取り除く。保存・送信の処理を加えない | 既存の E2E(端末のストレージに日記がない、023) |
| T10 | 日記の内容によるスクリプトの実行(写しの描画) | 写しも React の文字列として描く既存の `DiaryCard` を使う。`dangerouslySetInnerHTML` を使わない | 既存のテスト(001 FR-038) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。CSP を変えず、`data:` URL を使わないよう設定する(T3)。SVG は静的な図形だけ(T2)。依存の追加なし |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・個人情報を増やさない。装飾の選択を保存する機能を作らない |
| III. プライバシー保護 | PASS | 装飾は同じ配信元から配る(T1)。外部への通信・トラッキングなし。日記の内容を装飾に使わない |
| IV. データの保全と可搬性 | PASS(該当なし) | 保存形式・エクスポート・入力中の内容の保護を変えない |
| V. TDD | PASS(ページめくりの追加分を含む) | tasks.md で、各実装タスクの前に失敗するテストのタスクを置く。見た目だけの調整(影の濃さ・線の太さの微調整)は TDD の対象外だが、spec の受け入れ条件(並び・重ならない・横スクロールなし・コントラスト・外部通信)は先にテストにする。既存のテストは変えない(変える必要が出た場合は理由を tasks.md に記録し、期待値を緩めない)。ページめくりでは、`turnLayers()` の単体テストと SC-008 の E2E を実装より先に書く。023 の単体テスト・E2E のうち「前のページの紙に出ていく日記が入る」「`.notebook__leaf--prev` が右端を軸に回る」ことを前提にしたものは、FR-018 で振る舞いが変わるため、tasks.md の「既存テストの変更の記録」に理由を書いて期待値を新しい振る舞いに替える(緩めない) |
| VI. KISS・YAGNI | PASS(ページめくりの追加分を含む。依存なし、状態の型 `Turn` を変えない、紙の矩形を測るのはめくり始めの1回だけ) | React の部品・DOM を変えず、CSS と SVG 1件だけで作る。JavaScript でページの高さを測ってリングを数える仕組みを作らない(research.md §1)。装飾の種類の切り替え・動きは作らない |
| VII. DRY | PASS(軸の位置 `--ring-axis` は `.diary-page` のトークンに1つだけ定義し、SVG との対応を `paper-look.test.ts` で確かめる。写しは既存の `DiaryCard` を使う) | リングの間隔・はみ出し・紙の重なりの量は `.diary-page` のカスタムプロパティで1箇所に定義し、余白・疑似要素・影から参照する。紙の色は既存の `--page-paper` を使う。罫線の間隔(`--rule-gap`)とリングの間隔は変更理由が違うため共通化しない |
| VIII. 明示的なエラー処理 | PASS | SVG の読み込みに失敗したときは装飾が表示されないだけで、通知しない。これは spec FR-011a に定めたフォールバックで、通知不要も spec に明記されている |
| Web プラットフォーム要件 | PASS | 360px と拡大200%で横スクロールなし(FR-011)。装飾はフォーカス・読み上げの対象にならない(FR-010)。キーボードでの操作は変えない |
| 開発ワークフロー(ADR) | PASS | Vite の埋め込みの設定は CSP(セキュリティ)に関わるため、装飾の作り方と合わせて ADR-0023 に記録した。実行時依存の追加・保存形式の変更はない |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec の解釈と、計画で決めたこと)

- **リングの作り方**(spec が計画に任せた): CSS の背景に SVG のタイルを `space` で並べる。インラインの SVG(React の部品)・JavaScript での計算・CSS のグラデーションだけで描く案は不採用(research.md §1〜§3)。
- **リングの間隔**(spec が「参考画像の比率に合わせて計画で決める」とした): 2rem(幅 30rem 以下では 1.5rem)。参考画像はノートの幅に対する間隔の比が約 0.07 で、日記のページ(幅 約 36rem、高さ 約 45rem 以上)では 2rem 前後で約20〜25個になり、参考画像の「約20個」に近い(research.md §3)。
- **文章欄の幅の基準**(spec US3-1 が計画に任せた): 幅 1280px では、文章欄の幅を 002 の表示と同じ(差 1px 以内)に保つ。幅 360px では、002 の表示の 85% 以上を保つ。基準値はタスク T001 で今の `main` の表示から測って記録する(research.md §6)。
- **狭い画面での紙の重なり**: 省かずに残す(重なりは 0.375rem と小さく、横スクロールの原因にならないため)。spec は省いてよいとしているが、省く必要がない(research.md §5)。
- **ダークモードの装飾の色**: ライトとダークで同じ固定の灰色にする。紙の色を両方のモードで固定している 002 の考え方に合わせ、SVG を1件で済ませる(research.md §7)。
- **めくる途中の見た目**(Edge Cases): 当初は 023 の動きを変えない計画だった(research.md §11)が、人間の回答 B で FR-016〜FR-022 が加わったため、research.md §12〜§17 の動きに置き換える。§11 は経緯として残す。
- **めくりの枠の位置**(spec が計画に任せた構造): CSS だけでは今の紙の高さに枠を合わせられない(anchor positioning は対象ブラウザで揃っていない)ため、めくり始めに1回だけ `useLayoutEffect` で測る(research.md §12)。
- **出ていく紙が新しい紙より長いとき**(Edge Cases): 枠(= 今の紙の矩形)で下端を切り取る。ノートの領域の高さは変えない(いいね・ボタンが跳ねないように。research.md §12)。
- **隣が仮のページのとき**(Edge Cases): 枠を仮のページの矩形に合わせ、「前」では白紙を回す(research.md §12)。
- **023 の research §8 の置き換え**: 023 の research §8 の動きの設計(ページ全体を回す層、左右の端を軸にする向き)は、本 Feature の research.md §12〜§17 で置き換える。023 の spec は書き換えない。023 の research §8 には置き換え先を示す注記だけを加えた(research.md §17)。
- **「紙の外の要素」の解釈**(要確認): research.md §18。

## 既存仕様との関係

| 仕様 | 関係 |
|---|---|
| 002 FR-013(角の丸い紙と黒い枠線だけ) | 本仕様の FR-001〜FR-006 で置き換える。`.diary-page` の角の丸み・縁・影・余白・疑似要素を変える |
| 002 FR-001〜FR-012、FR-014、SC-001 | 変えない。`.diary-page__sheet` から内側のスタイルは変えない。既存の E2E (l)・(p) を変えずに通す |
| 008(3つのスタイル) | `.diary-page` に付けるため、`.diary-page--line` を含む3つのスタイルに同じく付く |
| 023(表紙・めくる動き) | 表紙(`.notebook-cover`)は変えない。ノートの各ページは `.diary-page` なので自動的に新しい見た目になる。めくる動き(023 research §8、`Notebook.tsx` のめくる紙、`.notebook__stage`・`.notebook__leaf` のスタイル)は FR-016〜FR-021 のとおりに置き換える。めくる操作・読み込み・URL・読み上げ(023 FR-004〜FR-009、FR-011〜FR-017)は変えない |
| 006(共有の画像) | 変えない。共有の画像は `share/render.ts` が canvas に描くもので、`.diary-page` の CSS を使わない |

## Project Structure

### Documentation (this feature)

```text
specs/024-realistic-notebook-look/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 保存するデータはない。見た目の値(デザイントークン)の定義
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   └── ui.md            # Phase 1: .diary-page の見た目の契約、SVG のタイルの契約
├── reference/
│   ├── rdesign_3166.png # 参考画像(配信しない)
│   └── README.md        # 参考画像の出典と利用許可の記録(FR-012)
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)

docs/adr/
└── 0023-ring-notebook-page-decoration.md  # 装飾の作り方と、画像を data: URL に埋め込まない設定
```

### Source Code (repository root)

```text
apps/web/
├── vite.config.ts                 # 変更: build.assetsInlineLimit: 0
├── src/
│   ├── assets/
│   │   └── notebook-ring.svg      # 新規: リング1個と綴じ穴1個のタイル
│   ├── styles.css                 # 変更: .diary-page の節(角・縁・余白・::before・box-shadow・狭い画面、--ring-axis)、ノートの節(.notebook__turn・.notebook__under・.notebook__leaf)
│   ├── components/DiaryPage.tsx   # 変更なし
│   └── features/notebook/
│       ├── Notebook.tsx           # 変更: めくりの枠(測る・写しを置く)
│       └── notebook-state.ts      # 変更: turnLayers() を追加(Turn の型・flip() は変えない)
└── tests/
    ├── paper-look.test.ts         # 新規: コントラスト、SVG の安全性、埋め込みの設定、--ring-axis と SVG の対応
    ├── notebook-state.test.ts     # 変更: turnLayers() のテスト
    └── notebook.test.tsx          # 変更: めくりの枠と写しの構成(前のページの記録した変更を含む)

e2e/
├── notebook-look.spec.ts          # 新規: 見た目の受け入れ条件、ページめくり(SC-008)
└── notebook.spec.ts               # 変更があれば tasks.md に記録(めくる紙の確認)
```

**Structure Decision**: 既存の npm workspaces の構成のまま、`apps/web` のスタイルと資源だけを変える。サーバー・共有パッケージは変えない。

## Complexity Tracking

違反なし。
