# Implementation Plan: 「下書き」ラベルを日付欄から出し、ページの上の年の行の右端に置く

**Branch**: `058-fix-draft-label-position` | **Date**: 2027-01-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/058-fix-draft-label-position/spec.md`

## Summary

057 の「下書き」ラベル(`DraftLabel`)を、`DiaryPage` の `day`(日付欄)から `heading`(ページの枠の上の行)に移し、行の右端・上端にそろえる。部品・文言・見た目・出す条件は 057 のまま変えない。

- **原因**: `.diary-page__meta` は `grid-template-columns: auto minmax(0, 1fr)` で、日付欄(`white-space: nowrap`)の幅が中身で決まる。ラベルが日付欄に入ると日付欄が広がり、その分だけ天気欄が狭くなって、天気の見出し・選択肢が収まらなくなる(research.md §1)。
- **閲覧側(`DiaryCard`)**: `<header className="diary-page__heading">` の最後の子にラベルを置く。日付欄は日付の文字だけに戻す。
- **記入側(`DiaryForm`、記入画面・編集画面・今日のページ)**: 見出しを `<div className="diary-page__year-row">` にし、年の `<p className="diary-page__year">` とラベルを並べる。
- **CSS**: `.draft-label` を `margin-left: auto; align-self: flex-start` にして、見出しの行の右端・上端に寄せる。行は `flex-wrap: wrap` で、収まらないときはラベルごと次の行に折り返す(FR-003)。057 で日付欄に加えた `flex-wrap`・`row-gap` の規則は取り除く(research.md §3)。
- **文書**: 058 の `contracts/ui.md` を正とし、057 の spec.md FR-016・SC-003、contracts/ui.md §1・§2、research.md §9、quickstart.md の「日付の横」に、058 で場所を改めた旨の注記を加える。057 の本文は履歴として残す(research.md §5)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**: 既存の React 19、react-router、Vite(Web)。**追加なし**

**Storage**: 変更なし(保存形式・API・DDL に触れない)

**Testing**:
- Vitest(jsdom): `apps/web/tests/draft-label.test.tsx`(`DiaryCard`)、`apps/web/tests/diary-editor.test.tsx`(`DiaryForm`)— ラベルの DOM 上の場所・順・公開済みで出ないこと
- Playwright(Chromium、WebKit): 新しい `e2e/draft-label-position.spec.ts` — 実際の配置(右端・上端・重なり・幅の一致・横スクロール)を 360・768・1280px で確かめる。jsdom はレイアウトを計算しないため、重なりと幅はここで確かめる
- 既存の回帰: `e2e/diary-drafts.spec.ts`、`e2e/diary-page.spec.ts`、`e2e/diary-author-icon.spec.ts`、`e2e/my-notebook-today.spec.ts`、`e2e/accessibility.spec.ts`

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。変更は `apps/web` だけ

**Performance Goals**: 影響なし(要素を1つ移すだけ)

**Constraints**: ページの枠の中(絵の枠・日付欄と天気欄の行・文章欄)の構成を変えない(002)。ラベルのない画面の表示を変えない(FR-010、SC-004)。外部のスタイル・フォントを読み込まない

**Scale/Scope**: Web の 3 ファイル(`DiaryCard.tsx`・`DiaryForm.tsx`・`styles.css`)と `DraftLabel.tsx` のコメント、テスト 3 ファイル、057 の文書への注記

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 下書きかどうか(`diary.draft`、`DiaryForm` の `serverDraft`) | 本人への応答、ブラウザのメモリ | **変更なし**。057 の判定をそのまま使い、表示する場所だけを変える |
| 日記の内容(日付・天気・文章・絵・書いた人) | 既存のとおり | **変更なし**。新しく表示・送信・保存するものはない |

保存するデータ・送受信する内容・外から入る値は増えない。新しい個人情報は扱わない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | 場所の変更に伴って、ラベル(下書きの存在)が本人以外の画面に出る | ラベルを出す条件(`diary.draft` / `serverDraft`)は 057 のまま。他人への応答に下書きは含まれない(057 view-policy のまま)。条件の式に触れない | `draft-label.test.tsx`(公開済みに出ない)、057 の `draft-visibility.test.ts` が引き続き成功 |
| T2 | ラベルを読み上げから外してしまい、支援技術の利用者が下書きを公開済みと取り違える | `aria-hidden` を付けない。DOM の順を見える順(行の中身の後)にする | `draft-label.test.tsx`・`diary-editor.test.tsx`(`aria-hidden` の祖先なし、最後の子) |
| T3 | 日記の内容を無害化せずに表示する(XSS) | 表示する文字は固定の「下書き」と既存の React の描画だけ。`dangerouslySetInnerHTML` を使わない | コードレビュー、既存の lint |
| T4 | 外部のスタイル・フォントを読み込む | CSS は既存の `styles.css` の変更だけ。CSP を変えない | `privacy.test.tsx`(既存) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。ラベルを出す条件・閲覧条件に触れない。CSP・依存関係を変えない |
| II. サーバー保存とデータの最小化 | PASS | 保存形式・保存するデータ・端末の保持を変えない |
| III. プライバシー保護 | PASS | 外部送信・外部のスタイル・ログの出力を増やさない |
| IV. データの保全と可搬性 | PASS | 保存形式・エクスポート・入力の保護に触れない |
| V. TDD | PASS | tasks.md でテスト(T001〜T003)を実装(T004)の前に置き、崩れを再現して失敗することを確かめる。場所を前提にした既存の単体テスト 2 件の期待値を変える理由を tasks.md に記録し、期待値を緩めない(新しい場所を厳密に確かめる) |
| VI. KISS・YAGNI | PASS | 部品・見た目は 057 のまま、置く場所と CSS の 2 行だけを変える。`DiaryPage` に新しい prop・場所の設定を作らない(research.md §2) |
| VII. DRY | PASS | ラベルは `DraftLabel` の1部品のまま。右端に寄せる規則は `.draft-label` の1箇所に置き、閲覧側・記入側の両方の見出しの行で効く。閲覧の見出し(`.diary-page__heading`)と記入の年の行(`.diary-page__year-row`)は中身と変更理由が違うため、クラスを共通化しない(research.md §4) |
| VIII. 明示的なエラー処理 | PASS | エラー処理に触れない |
| Web プラットフォーム要件 | PASS | 360px で横にはみ出さない(折り返す)。読み上げ・強制カラーモードは 057 のまま。キーボード操作に影響しない(ラベルは操作できる要素ではない) |
| 開発ワークフロー(ADR) | PASS | 技術スタック・保存形式・セキュリティの判断がないため ADR は不要 |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec の解釈と、計画で決めたこと)

| 項目 | 決定 | 根拠 |
|---|---|---|
| 057 の文書の改め方 | 058 の `contracts/ui.md` を正とする。057 の本文は書き換えず、「日付の横」とある箇所に「058 で場所を改めた」注記と 058 への参照を加える | 057 は完了した機能の記録で、経緯を残すほうが追える。どちらが正かは注記で一意になる(research.md §5) |
| 記入側の年の行の要素 | `<div className="diary-page__year-row">` に `<p className="diary-page__year">` と `DraftLabel` を入れる。ラベルがないときも同じ要素にする | ラベルの有無で DOM の形を変えない(分岐を増やさない)。見た目はラベルがないとき今と同じ(research.md §4) |
| 右端・上端の寄せ方 | `.draft-label` に `margin-left: auto`・`align-self: flex-start` | flex の行で最も単純。行が折り返したときも、次の行の右端に寄る(FR-003) |
| 日付欄の 057 の規則 | `.diary-page__day` の `flex-wrap: wrap`・`row-gap` を取り除く | ラベルのためだけに加えた規則。残すと 057 の前の日付欄と違う規則が残る(SC-004) |
| 既存の E2E `e2e/diary-drafts.spec.ts` の `.draft-label` | **変えない** | 131 行目・161 行目は `.draft-label` が見えること・枠線があることだけを確かめ、場所を前提にしない。71 行目の `getByText('下書き')` も場所を前提にしない。新しい場所は新しいファイルで確かめる |
| 場所を前提にする既存の単体テスト | `draft-label.test.tsx` の1件目、`diary-editor.test.tsx` の「shows the 下書き label next to the date of a draft」を、新しい場所に合わせて改める | spec の変更(PALH-56 の表示位置)による。理由は tasks.md とコミットメッセージに記録する |
| 天気欄そのものの崩れ | ラベルがないときにも崩れる場合は本件で直さず、別の Issue として人間に報告する | spec の Out of Scope |

## Project Structure

### Documentation (this feature)

```text
specs/058-fix-draft-label-position/
├── spec.md              # 仕様(Requirements Analyst)
├── plan.md              # この文書
├── research.md          # Phase 0
├── data-model.md        # Phase 1(データの変更なし)
├── quickstart.md        # Phase 1(確かめ方)
├── contracts/
│   └── ui.md            # Phase 1(ラベルの場所の UI 契約。057 contracts/ui.md §2 の場所を置き換える)
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2
```

### Source Code (repository root)

```text
apps/web/src/
├── features/diary/
│   ├── DiaryCard.tsx      # ラベルを day から heading の最後へ
│   ├── DiaryForm.tsx      # heading を年の行にし、ラベルを day から移す
│   └── DraftLabel.tsx     # コメントの「日付の横」を改める(部品は変えない)
└── styles.css             # .draft-label の寄せ方、.diary-page__year-row、057 の .diary-page__day の規則の削除

apps/web/tests/
├── draft-label.test.tsx   # DiaryCard の場所(期待値を改める)
└── diary-editor.test.tsx  # DiaryForm の場所(期待値を改める・追加)

e2e/
└── draft-label-position.spec.ts   # 新規。配置・重なり・幅・横スクロール(360・768・1280px)

specs/057-diary-drafts/    # spec.md・contracts/ui.md・research.md・quickstart.md に注記
```

**Structure Decision**: 既存の npm workspaces の構成のまま。変更は `apps/web` と E2E・文書だけで、サーバー・共有パッケージには触れない。

## Complexity Tracking

違反なし。
