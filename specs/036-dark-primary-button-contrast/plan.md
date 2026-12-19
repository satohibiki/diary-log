# Implementation Plan: ダークテーマの主ボタンの文字コントラストを基準以上にする

**Branch**: `036-dark-primary-button-contrast` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/036-dark-primary-button-contrast/spec.md`

## Summary

ダークテーマで、主ボタン(`button.primary`)と選択中のスタイルのタブ(`.style-tabs__tab[aria-selected='true']`)の文字が、アクセント色の背景に対して 2.46:1 しかない。原因は、文字色が `#fff` に固定され、背景のアクセント色だけがテーマで明るく(`#b5482b` → `#f08a68`)なっていること。

- **直し方**: アクセント色(`--accent`)は**変えない**。アクセント色の上に置く文字の色を新しいトークン `--on-accent` にし、ライトは今と同じ `#ffffff`、ダークは `#1d1a16`(ダークの `--bg` と同じ値)にする。ダークの主ボタンは 2.46:1 → **7.05:1**、ライトは 5.35:1 のまま(research.md §1)。
- **影響の範囲**: `--accent` の値を変えないため、リンク・フォーカスの枠・未読の件数・お気に入りの星・ツールバーの選択中の表示など、アクセント色を使うほかの表示の色は一切変わらない(FR-008。research.md §2)。
- **状態**: 主ボタンにはホバー・押下中の専用の見た目がなく、通常時と同じ色。フォーカスの枠は今の `:focus-visible`(アクセント色、`outline-offset: 2px`)のままで、ダークの背景と 7.05:1。無効は今の `opacity: 0.6` のまま(FR-002〜FR-004。research.md §3)。
- **テスト**: (1) Vitest で `styles.css` のトークンと規則を読み、コントラスト比とライトの値の不変を確かめる(品質ゲートで毎回動く)。(2) Playwright でダークテーマの主ボタンのある画面と日記を書く画面に axe(`color-contrast` を含む)を加え、ホバー・フォーカス・押下中の実際の色、ライトの実際の色も確かめる。どちらも**修正前に失敗することを先に確かめる**(憲章 V。research.md §4)。
- **依存・データ・API・ADR**: 追加・変更なし。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)。変更するのは CSS とテストだけ

**Primary Dependencies**:
- 既存: React 19、Vite、Vitest、Playwright、`@axe-core/playwright`
- 追加: なし

**Storage**: 変更なし(DDL・保存形式・マイグレーションなし。端末に何も保存しない)

**Testing**:
- Vitest(node): `apps/web/tests/accent-contrast.test.ts`(新規)— `styles.css` のライト・ダークのトークンと、`button.primary`・選択中のタブの規則を読み、コントラスト比(文字 4.5:1、非テキスト 3:1)とライトの値の不変を確かめる。既存の `paper-look.test.ts`・`cover-look.test.ts` と同じ方式
- Playwright: `e2e/accessibility.spec.ts` に追記 — ダークテーマで `/login`・`/signup`・`/recover`・`/search`・`/diaries/new`(3つのタブそれぞれを選んだ状態)の axe、ダークの主ボタンのホバー・フォーカス・押下中の実際の色のコントラスト比とフォーカスの枠、ライトの主ボタンと選択中のタブの実際の色

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本件は `apps/web` だけ

**Performance Goals**: 該当なし(CSS の値の変更だけ)

**Constraints**:
- ライトテーマの見た目を一切変えない(FR-005、SC-004)
- `--accent` を変えない(FR-008 を満たす最も単純な方法。research.md §2)
- 主ボタンの形・大きさ・文言・配置、タブの並び・動作を変えない(スコープ外)
- 外部のスタイル・フォントを読み込まない。CSP を変えない(憲章 III)

**Scale/Scope**: `apps/web/src/styles.css` の数行(トークン1つの追加と、2つの規則の文字色)、Vitest のテスト1ファイル(新規)と共通の計算の切り出し、E2E の追記

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| なし(色の値だけ) | `apps/web/src/styles.css`(ビルドに含めて同じ配信元から配信) | 新しいデータを作成・保存・送信しない。テーマは今までどおり端末の表示設定(`prefers-color-scheme`)に従い、利用者の選択を保存しない |
| E2E のテスト用の利用者・日記 | 開発用の DB(既存の `seedUser`・`seedDiary`) | 既存のテストの仕組みのまま。本番には触れない |

新しい個人情報・保存データ・通信は増えない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | 外部のスタイル・フォント・画像の読み込みによる、閲覧の事実や内容の外部への流出 | 変更は既存の `styles.css` の色の値だけ。外部の資源・`@import`・`url()` を加えない。CSP を変えない | 差分の確認(レビュー)、既存の CSP のテスト |
| T2 | 色の変更でフォーカスの枠が見えにくくなり、キーボードの利用者が操作を誤る(アクセシビリティの退行) | フォーカスの枠の色(`--accent`)と位置を変えない。枠とダークの背景のコントラスト 7.05:1 を Vitest と E2E で確かめる | `accent-contrast.test.ts`、E2E(フォーカス時の `outline`) |
| T3 | 主ボタンが通常のボタンと見分けられなくなり、取り消せない操作(削除の確認など)を誤って選ぶ | 主ボタンの背景はアクセント色のまま(通常のボタンは `--paper`)。主ボタンの背景と通常のボタンの背景の差 6.43:1 を確かめる | `accent-contrast.test.ts` |
| T4 | 無効の主ボタンが押せるように見え、処理中に二重に送信しようとする | 無効の表示(`opacity: 0.6`、`cursor: not-allowed`)を変えない。二重送信の防止は既存の `disabled` 属性による | 既存のテスト(変更なし) |

セキュリティ上の新しい攻撃面(入力・API・保存・認証)は生じない。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。外部から入る値・CSP・依存関係を変えない |
| II. サーバー保存とデータの最小化 | PASS(該当なし) | 保存するデータ・個人情報を増やさない。テーマの選択も保存しない |
| III. プライバシー保護 | PASS(該当なし) | 外部への送信・外部の資源を加えない。スタイルは同じ配信元から |
| IV. データの保全と可搬性 | PASS(該当なし) | 保存形式・入力中の内容の保護を変えない |
| V. TDD | PASS | 色の調整は見た目のみだが、不具合の修正のため、修正前に失敗するテスト(Vitest のトークンのテストと E2E の axe)を先に追加し、失敗を確かめてから直す(tasks.md T003・T004 → T005、T006 → T007)。既存のテストを削除・緩和しない |
| VI. KISS・YAGNI | PASS | アクセント色を変えず、文字色のトークンを1つ足すだけ。ダークテーマ全体の再設計・ホバーの新しい見た目・テーマの設定は作らない |
| VII. DRY | PASS | 「アクセント色の上の文字色」を `--on-accent` の1箇所で定め、主ボタンと選択中のタブの両方で使う(今は `#fff` が2箇所に重複している)。テストのコントラスト比の計算は `paper-look.test.ts`・`cover-look.test.ts` に重複しているため、`apps/web/tests/color-contrast.ts` に切り出して3つのテストで共有する(tasks.md T001) |
| VIII. 明示的なエラー処理 | PASS(該当なし) | 処理の流れを変えない。テストの補助は、規則やトークンが見つからないときに例外で失敗させ、黙って通さない |
| Web プラットフォーム要件 | PASS | 本件の目的(WCAG 2.1 AA)。フォーカスの枠とキーボード操作を保つ |
| 開発ワークフロー(ADR) | PASS(不要) | 技術スタック・依存・保存形式・セキュリティの判断・憲章からの逸脱のいずれもないため、ADR は作らない |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(計画で決めたこと)

- **アクセント色を変えるか、文字色を変えるか**: 文字色を変える。`--accent` を暗くして白文字のまま 4.5:1 にすると、アクセント色をダークの背景の上の文字・枠として使うリンク・フォーカスの枠・星などのコントラストが下がり、FR-008 を損なう(research.md §1、§2)。
- **ダークの文字色の値**: `#1d1a16`(ダークの `--bg` と同じ値)。7.05:1 で、AAA(7:1)にも届く。`var(--bg)` で参照せず値を書く(ライトは `--bg` と異なる `#ffffff` であり、「背景色」と「アクセントの上の文字色」は変更の理由が異なるため。憲章 VII の「偶然似ているだけ」。research.md §1)。
- **トークンの名前**: `--on-accent`。ライトにも定義し、ライトの値は今と同じ `#ffffff`(FR-005)。
- **未読の件数**: 今の `color: var(--paper)` のまま変えない(ダーク 6.43:1、ライト 5.26:1。014 で定めた値。research.md §2)。`--on-accent` にそろえるとライトの見た目が変わるため、そろえない。
- **選択中のタブのフォーカスの枠**: 今の `outline: 3px solid var(--fg)`、`outline-offset: 2px` のまま。枠はタブの外側(背景 `--bg`)に描かれ、ダーク 13.99:1。
- **ホバー・押下中**: 新しい見た目を加えない(スコープ外)。E2E で、その状態の実際の色が 4.5:1 以上であることを確かめ、将来の退行を検出する(FR-002)。
- **E2E の対象の画面**: 主ボタンのある画面のうち、ログインなしで開ける `/login`・`/signup`・`/recover`、ログイン後の `/search`、日記を書く画面 `/diaries/new`(主ボタンと3つのタブ)。共有・本人確認のダイアログの主ボタンは同じ `button.primary` の規則であり、Vitest の規則のテストで扱う(research.md §4)。

## 既存仕様との関係

| 仕様 | 関係 |
|---|---|
| 008 日記のスタイル | 選択中のタブの文字色だけを `--on-accent` にする。ライトは同じ値。並び・動作・フォーカスの枠は変えない |
| 013 カレンダー、014 未読の件数 | 変えない(`--accent` と `--paper` の値を変えないため) |
| 023 ダークモードのアクセシビリティ検査 | 既存の表紙・ノートの検査は変えない。主ボタンのある画面と日記を書く画面のダークの検査を加える |
| 024・035(`paper-look.test.ts`・`cover-look.test.ts`) | コントラスト比の計算を共通の補助に切り出す。期待値は変えない |

## Project Structure

### Documentation (this feature)

```text
specs/036-dark-primary-button-contrast/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 色の決め方と影響の確認
├── data-model.md        # Phase 1: 色のトークンと使われ方(保存データはない)
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   └── ui.md            # Phase 1: 主ボタン・選択中のタブの色の契約
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
apps/web/
├── src/styles.css                    # --on-accent の追加(ライト・ダーク)、button.primary と選択中のタブの color
└── tests/
    ├── color-contrast.ts             # 新規: WCAG の相対輝度・コントラスト比、styles.css のトークンの読み取り(共通)
    ├── accent-contrast.test.ts       # 新規: 036 のトークンと規則のテスト
    ├── paper-look.test.ts            # 計算を color-contrast.ts から使う(期待値は変えない)
    └── cover-look.test.ts            # 同上

e2e/
├── helpers/contrast.ts               # 新規: 画面の実際の色(rgb)からコントラスト比を計算する
└── accessibility.spec.ts             # 追記: ダークの主ボタンの画面・日記を書く画面の axe、状態ごとの色、ライトの色
```

**Structure Decision**: 既存の構成を変えない。色は `styles.css` の `:root` と `@media (prefers-color-scheme: dark)` のトークンで定める既存の方式に合わせる。

## Complexity Tracking

違反がないため、記載なし。
