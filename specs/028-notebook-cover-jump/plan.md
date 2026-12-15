# Implementation Plan: ノートの表紙・裏表紙へ一度にめくるボタン

**Branch**: `028-notebook-cover-jump` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/028-notebook-cover-jump/spec.md`

## Summary

027 のノート(`Notebook.tsx`)の矢印の行に「表紙へ」「裏表紙へ」のボタンを加え、押すと紙が続けてめくれる動きで表紙・裏表紙へ一度に移る。

- **ボタン**: `nav.notebook__controls` を「表紙へ」「前のページ」……「次のページ」「裏表紙へ」の4つにする。記号は縦線付きの山形(`|<`・`>|`)の SVG(`icons.tsx` に `ArrowToStartIcon`・`ArrowToEndIcon`)、名前は `aria-label`、枠・大きさ・使えない状態の見た目は 027 の `.notebook__arrow` をそのまま使う。「表紙へ」は表紙で、「裏表紙へ」は裏表紙で使えない(research.md §5)。
- **位置の決め方**: `notebook-state.ts` に副作用のない `jump(s, 'front' | 'back', reducedMotion)` を加える。027 の位置の読み替え(`index` の `-1` / `items.length` は、その側が `end` なら表紙・裏表紙、そうでなければ仮のページ)をそのまま使い、`index` を一度に端へ移す。表紙・裏表紙が隣なら1枚のめくりと同じにする(FR-008)(research.md §1)。
- **端の側だけを読む**: その側の端がまだ確認できていなければ、仮のページ(読み込み中)に移り、027 で `?cover=front` / `?cover=back` を開くときと同じ要求(`start=oldest&limit=10` / `limit=10`)で**端のまとまりだけ**を読み、読み込んだ範囲を置き換える(`jumpLoaded()`)。途中の日記は読まない。失敗は仮のページの失敗と「再試行」(同じ読み方でやり直す)。**サーバー・API の変更はない**(research.md §2)。
- **ペラペラめくる動き**: 024 の1枚のめくり(400ms、`ease-in-out`、リングの軸で `rotateY`)を4枚、120ms 間隔で続ける(全体 760ms)。途中の3枚は 027 の白紙(`.notebook__leaf--blank`)で、日記の内容を描かない。`Turn` に `blanks` を足し、`turnLayers()` が返る紙の並びを返す。遅れは順番のクラス(`notebook__leaf--order-N`)で付ける(research.md §3)。
- **途中の操作・動きを減らす設定・読み込み中の別の操作**: 1枚のめくりと同じ扱い。読み込み中に別の操作をしたら、読み込みを取り消して応答を捨てる(`jumping` の取り消し)(research.md §4)。
- **フォーカス・読み上げ・URL**: 027 の仕組みを広げるだけ。押したボタンが使えなくなったら「次のページ」/「前のページ」へフォーカスを移し、読み上げ・URL(`?cover=`、`replace`)は 027 のまま(research.md §6)。
- **依存・保存**: 依存の追加なし。DDL・API・保存形式・端末のストレージ・URL の値の変更なし。新しい個人情報なし。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(`useSearchParams`)、Vite 8(Web)。サーバーは変更なし
- 追加: なし(research.md §7)

**Storage**: なし(PostgreSQL・DDL・マイグレーションの変更なし。画面の state だけ)

**Testing**:
- Vitest(Node): `apps/web/tests/notebook-state.test.ts`(`jump`・`jumpLoaded`・`jumpFailed`・`jumpRetry`、`flip` の取り消し、`loaded`/`loadFailed` が `jumping` の側を捨てること、`turnLayers` の `leaves`)
- Vitest(jsdom): `apps/web/tests/notebook.test.tsx`(4つのボタンの並び・名前・使えない状態、押したときの表示・要求・URL・フォーカス・読み上げ、読み込み中・失敗・再試行、読み込み中の別の操作、続けてめくる紙の構成と白紙)
- Playwright(Chromium・Firefox・WebKit・mobile-360): `e2e/notebook-cover-jump.spec.ts`(新規。US1〜US4 の受け入れ条件、動きの時間、360px・拡大200%、途中の日記の要求が出ないこと、端末のストレージ・外部への要求)。既存の `e2e/notebook-covers.spec.ts` と `notebook.test.tsx` のうち、矢印の行にボタンが2つであることを前提にするものは、期待値を置き換える(下の「既存テストの変更」)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web` だけ

**Performance Goals**: ボタンを押してから表紙・裏表紙が表示し終わるまで 1秒以内(読み込みを除く。設計値 760ms、FR-010・SC-002)。読み込みが要るときの要求は1回(10件)だけ

**Constraints**:
- CSP を変えない。外部の資源・通信なし。新しい画像は追加しない(FR-022)
- 途中の紙に日記の内容を描かない。動きのために表示しない日記を読まない(FR-009、SC-006)
- 「前のページ」「次のページ」・1枚のめくり・←/→・スワイプ・表紙・裏表紙の見た目を変えない(FR-023)
- 幅 360px 以上・拡大200%で4つのボタンが1行、横スクロールなし(SC-004)

**Scale/Scope**: Web: 変更 `Notebook.tsx`・`notebook-state.ts`・`icons.tsx`・`styles.css`。テスト: 新規 `e2e/notebook-cover-jump.spec.ts`、変更 `notebook-state.test.ts`・`notebook.test.tsx`・`e2e/notebook-covers.spec.ts`

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 端の側の日記のまとまり(最も古い 10件 / 最新の 10件) | `GET /users/:handle/notebook`(既存の読み方)の応答 → 画面の state と DOM | 027 で `?cover=front` / `?cover=back` を開くときに読むものと同じ範囲・同じ閲覧条件。表示中の範囲を置き換える(増やし続けない)。保存しない |
| 表紙のラベルの情報(ニックネーム、プロフィール画像、`latestDate`) | 027 のまま | 変更なし |
| 表示中の位置(表紙・裏表紙) | URL のクエリ(`cover`、027 のまま)と画面の state | サーバー・端末のストレージに書かない(FR-019、FR-021) |
| 表紙・裏表紙へ移る読み込みの状態(`jumping`、`jumpTokenRef`) | 画面の state・ref(メモリだけ) | 利用者・日記の内容を含まない。保存・送信しない |
| 続けてめくる白紙・記号のアイコン | CSS と SVG(ビルドの成果物) | 利用者・日記の内容と関係しない固定の資源 |

新しく保存・送信するデータはない。新しい個人情報も扱わない(FR-019)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **閲覧できない日記の存在・件数が分かる**(動きの枚数・時間、端への読み込み) | 白紙の数は件数によらず3枚、時間も一定(FR-009、FR-020)。端の読み込みは 027 の既存の読み方(`start=oldest`・最新から)で、同じ閲覧条件(`viewableOwnerCondition`)・同じ検証を通る。サーバーを変えない | 単体テスト(`jump` の `blanks` が件数によらず 3)、E2E(30件と10件で同じ枚数) |
| T2 | **表示しない日記の内容まで読み込む・描く**(データの最小化の違反) | 途中の紙は白紙だけ。端の側の 10件だけを読み、途中を読む要求(`before=`/`after=` の連続)をしない | `notebook.test.tsx`(要求の一覧に `start=oldest` 1回だけ、白紙の中に日記の文字がない)、E2E(SC-006) |
| T3 | **失敗・読み込み中を表紙・裏表紙として見せる**(憲章 VIII) | 表紙・裏表紙は、その側の端が `end`(サーバーの `hasOlder`/`hasNewer` が `false`)のときだけ。読み込み中・失敗は 027 の仮のページ。応答が `hasOlder: true` などを返しても表紙を決め打ちしない | `notebook-state.test.ts`(`jumpLoaded` で `hasOlder: true` なら仮のページ)、`notebook.test.tsx`・E2E(SC-005) |
| T4 | **古い応答・取り消した操作の応答が後から反映される**(別の利用者のノートや、利用者が離れた位置へ移る) | 027 の `generationRef`(画面を離れた・開き直した)に加え、`jumpTokenRef` と状態の `jumping` の両方が一致するときだけ反映する。先読みの応答も `jumping` の側は捨てる | `notebook-state.test.ts`、`notebook.test.tsx`(読み込み中に「次のページ」→ 応答が届いても表紙へ移らない) |
| T5 | URL の値の改ざん | URL に新しい値を加えない。027 の `parseNotebookLocation()` の検証のまま | 既存の `notebook-url.test.ts` |
| T6 | 表示中の位置・ボタンを使ったことが端末・ログ・外部に残る | state・ref はメモリだけ。`localStorage`・`sessionStorage`・IndexedDB・ログに書かない。外部へ通信しない | E2E(端末のストレージが空、同じ配信元以外への要求 0 件) |
| T7 | 動きの写しが読み上げ・フォーカスの対象になる | 024 の枠(`aria-hidden="true"`・`inert`)の中に置く。白紙・写しに操作できる要素を置かない | `notebook.test.tsx`(枠の中にフォーカスできる要素がない) |
| T8 | インラインのスタイルの追加で CSP を緩める必要が出る | 遅れは CSS のクラス(`notebook__leaf--order-N`)で付け、`style` 属性を増やさない。CSP を変えない | レビュー、E2E(CSP の違反 0 件。既存の確認) |
| T9 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。URL・API の入力を増やさない(既存の検証のまま)。CSP を変えない(T8)。依存の追加なし |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・個人情報・端末への保持を増やさない。途中の日記を読まず・描かない(T2)。端の読み込みは範囲を置き換え、読み込んだ日記を増やし続けない |
| III. プライバシー保護 | PASS | 閲覧できる範囲は 027 の既存の読み方のまま(T1)。動きは件数を示さない。外部への通信・ログへの出力なし |
| IV. データの保全と可搬性 | PASS(該当なし) | 保存形式・エクスポート・インポート・入力中の保護を変えない |
| V. TDD | PASS | tasks.md で各実装タスクの前に失敗するテストのタスクを置く。027 の既存テストのうち、矢印の行のボタンが2つであることを前提にするもの(下の「既存テストの変更」)は、本仕様 FR-001 で振る舞いが変わるため、tasks.md に理由を記録して新しい期待値に置き換える(緩めない) |
| VI. KISS・YAGNI | PASS | 027 の位置の読み替え・めくりの枠・1枚の動き・仮のページ・開くときの要求をそのまま使い、新しく足すのは状態の関数4つ、`jumping` と `blanks` の2つの値、ボタン2つ、CSS の遅れだけ。サーバー・API・URL を変えない。キーボードのショートカットなど仕様外の操作を作らない |
| VII. DRY | PASS | 端の読み方は開くときの `openQuery()` を使う。表紙・裏表紙の判定は `frontCover`/`backCover`、1枚の動きは 024 の `@keyframes`、白紙は 027 の `.notebook__leaf--blank`、ボタンの見た目は `.notebook__arrow` を共有する。フォーカスの移動は 027 の処理を一般化する(二重に書かない) |
| VIII. 明示的なエラー処理 | PASS | 読み込みの失敗は仮のページの失敗と「再試行」で示し、表紙・裏表紙として見せない(T3)。404 は 027 の「閲覧できなくなった」の文。応答の検証(`toItems`)は既存のまま失敗にする。取り消した読み込みの応答を捨てるのはエラーの握りつぶしではない(利用者の後の操作を優先する仕様。FR-015) |
| Web プラットフォーム要件 | PASS | ボタンはキーボードで操作でき、縦横 44px 以上、フォーカスを失わない(FR-003、FR-017)。360px・拡大200%で横スクロールなし(SC-004) |
| 開発ワークフロー(ADR) | PASS(ADR 不要) | 実行時依存の追加・保存形式の変更・セキュリティの新しい判断・憲章からの逸脱はない(research.md §8) |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec が計画に任せたこと、計画で決めたこと)

- **紙の枚数**(FR-009 で計画に任せられた): 返る紙は4枚。途中の白紙は3枚(件数によらない)。「表紙へ」は白紙3枚 + 表紙、「裏表紙へ」は今の紙 + 白紙3枚(research.md §3)。
- **間隔・時間・曲線**(FR-010): 1枚 400ms・`ease-in-out`(024 と同じ)を 120ms 間隔で続け、全体 760ms(research.md §3)。
- **記号の形**(FR-002): 縦線付きの山形(`|<`・`>|`)。二重の山形は「速く進む」と読まれやすいため使わない(research.md §5)。
- **端の確認の読み方**: 027 で表紙・裏表紙の URL を開くときと同じ要求で端のまとまりだけを読み、読み込んだ範囲を置き換える。API を変えない(research.md §2)。
- **読み込み中の見せ方**: 027 の仮のページ(「ページを読み込んでいます」・失敗と「再試行」)を使う。続けてめくる動きは押した時点で始め、最後の紙は白紙にして、返り終えると仮のページが見える。読み込みが終わった時点で表紙・裏表紙に変わる(027 の「前」で仮のページに入り、端が確認されて表紙になるときと同じ)(research.md §1、§3)。
- **仮のページから押したとき**: 027 と同じく、仮のページから出る動きは作らない(写す紙がないため)。読み込み中 → 表紙・裏表紙だけ。
- **読み上げの時点**: 027 と同じく、位置が変わったとき(押した時点)に1回だけ読み上げる。動きの終わりを待たない(1枚のめくりと同じ扱い。FR-013 の「1回だけ」を守る)。

## 既存仕様との関係

| 仕様 | 関係 |
|---|---|
| 027 FR-023、contracts/ui.md §3「矢印のボタン」 | 行のボタンを4つにする。「前のページ」は左端ではなく「表紙へ」の右、「次のページ」は右端ではなく「裏表紙へ」の左になる。`justify-content: space-between` を外し、`.notebook__arrow--prev` に `margin-inline-end: auto` |
| 027 FR-015、research.md §4(位置の読み替え) | 変えない。`jump()` は同じ読み替えの上で `index` を一度に端へ移す |
| 027 research.md §5、024 FR-016〜FR-022(1枚のめくり) | 変えない。`Turn` に `blanks`(0 なら今のまま)、`turnLayers()` の戻り値を `leaves` の並びにする |
| 027 FR-017、research.md §6(URL) | 変えない。開くときの `openQuery()` を端の読み込みにも使う |
| 023 FR-011(動きの途中の操作)、FR-010(動きを減らす設定) | 同じ扱いを続けてめくる動きにも当てる |
| 025(自分のノート) | 同じ `Notebook` のため、ボタンが自動的に付く(FR-006) |

## Project Structure

### Documentation (this feature)

```text
specs/028-notebook-cover-jump/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 保存するデータはない。画面の状態の変更
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   └── ui.md            # Phase 1: ボタン・振る舞い・続けてめくる動きの契約(API は 027 のまま)
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
apps/web/
├── src/
│   ├── components/icons.tsx        # 変更: ArrowToStartIcon・ArrowToEndIcon
│   ├── styles.css                  # 変更: .notebook__controls の並び、続けてめくる紙の遅れ(.notebook__leaf--order-N)、白紙の「次」の向き
│   └── features/notebook/
│       ├── notebook-state.ts       # 変更: jumping・blanks・RIFFLE_BLANKS、jump・jumpLoaded・jumpFailed・jumpRetry、flip の取り消し、loaded/loadFailed の jumping、turnLayers の leaves
│       └── Notebook.tsx            # 変更: 「表紙へ」「裏表紙へ」のボタン、端の読み込み(jumpRead)、再試行の分岐、フォーカスの移動の一般化、続けてめくる紙の描画
└── tests/
    ├── notebook-state.test.ts      # 変更
    └── notebook.test.tsx           # 変更(既存の「ボタンが2つ」の期待値の置き換えを含む)

e2e/
├── notebook-cover-jump.spec.ts     # 新規: 028 の受け入れ条件
└── notebook-covers.spec.ts         # 変更: 矢印の行の位置・数の期待値(027 US4-1、US4-5)
```

**Structure Decision**: 既存の npm workspaces の構成のまま。変更は `apps/web` のノートの部品(`features/notebook/`)・アイコン・CSS だけ。サーバー・共有の型・DDL・マイグレーションは変えない。

## 既存テストの変更(憲章 V)

| 既存のテスト | 変える内容 | 理由 |
|---|---|---|
| `apps/web/tests/notebook.test.tsx`「puts the page-flip navigation before the stage with only the previous and next buttons, in that order (US4-1、FR-020)」 | ボタンの名前の並びを `['表紙へ', '前のページ', '次のページ', '裏表紙へ']`、数を 4 にする。nav が stage より前にあることの確認は残す | 028 FR-001 |
| `e2e/notebook-covers.spec.ts`「places a single row of arrows between the header and the page, previous at the left and next at the right (US4-1、FR-022、FR-023)」 | 行の左端は「表紙へ」、右端は「裏表紙へ」。「前のページ」は「表紙へ」の右、「次のページ」は「裏表紙へ」の左。4つが1行で、紙・表紙・裏表紙と交わらないことは残す | 028 FR-001 |
| `e2e/notebook-covers.spec.ts`「shows the same arrows, front cover and back cover in my own notebook from the toolbar (US4-5、FR-024)」 | `.notebook__controls .notebook__arrow` の数を 4 にする | 028 FR-001、FR-006 |

## Complexity Tracking

違反なし。
