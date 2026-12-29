# Implementation Plan: 「いいね」・コメント・日付のみんなの日記のページで、見出しを戻るアイコンの右に置く

**Branch**: `055-back-link-inline-title` | **Date**: 2026-12-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/055-back-link-inline-title/spec.md`

## Summary

Web の部品の構成と CSS だけの変更。サーバー・共有の型・保存形式・依存・ルート・権限の確認は変えない。

- **戻るアイコンと見出しを1つの部品にまとめる**: `apps/web/src/features/diary/BackLink.tsx` に `BackLinkHeading`(`to`・`name`・`heading` を受け取る)を足す。中身は `<div class="back-link-heading">` の中に、既存の `BackLink`(`p.back-link-row`)と `<h1>{heading}</h1>` をこの順で置くだけ。3つのページ(`DiarySubpage` の「いいね」・コメント、`DayFriendsPage` の日記がある日・ない日)の「`BackLink` + `h1`」をこれに置き換える。配置の規則は部品とその CSS の1か所に置く(research.md §1、FR-004、憲章 VII)。
- **CSS のグリッドで横に並べる**: `.back-link-heading` を `display: grid; grid-template-columns: auto minmax(0, 1fr)` にし、左の列に戻るアイコン、右の列に見出しを置く。見出しは右の列の中で折り返し、戻るアイコンの下に回り込まない。既存の `h1 { overflow-wrap: anywhere }` で、360px・文字 200% でも横にはみ出さない(research.md §2、FR-001・FR-003・FR-007)。
- **縦の中心をそろえる**: 戻るアイコンの行(`.back-link-row`)の文字の大きさを h1 と同じにして `min-block-size: 1lh` とし、アイコンを行の中で上下中央に置く。h1 には `padding-block-start: max(0px, (44px - 1lh) / 2)` を付ける。これで h1 の1行目の高さ(`1lh`)が 44px より小さいとき・大きいときのどちらでも、アイコンの中心と見出しの1行目の中心が一致する。スマートフォンの幅の大きさ(1.25rem)は、046 の既存のメディアクエリの規則に `.back-link-heading > .back-link-row` を足して共有する(research.md §3、FR-002・FR-005)。
- **既存のテスト**: 046 の「戻るアイコンは見出しの上」を確かめる E2E(`e2e/simplify-titles.spec.ts` の US3-6)を、本仕様 FR-004 の「同じ行の左端」に置き換える(research.md §5 の E1)。ほかの既存テストは変えずに通す。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(`Link`)、Vite 8
- 追加: なし(research.md §4)

**Storage**: 変更なし(data-model.md)

**Testing**:
- Vitest(jsdom、Web): `apps/web/tests/back-link.test.tsx` に `BackLinkHeading` の構造のテストを足す。`diary-subpage.test.tsx`・`friends-page.test.tsx` に「戻るリンクと見出しが同じ `.back-link-heading` の中にある」テストを足す。既存のテスト(順序・名前・移動先)は変えずに通す
- Playwright: 新規 `e2e/back-link-inline-title.spec.ts`(US1〜US3。360px/1280px での位置、縦の中心、日付のみんなの日記の折り返し、200%、吹き出し・フォーカスの枠、ダーク・強制カラー)。変更 `e2e/simplify-titles.spec.ts` の1件(E1)
- サーバーのテスト: 変更なし(FR-008 の確認として、既存のテストを変えずに通す)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版(`lh` 単位はすべてで使える。research.md §3)。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web` と `e2e/` だけを変える

**Performance Goals**: 要求の数・応答の大きさは変わらない(要素が `div` 1つ増えるだけ)

**Constraints**:
- CSP を変えない。`style` 属性・インラインのスクリプトを増やさない(配置は `styles.css` のクラスだけで決める)
- 戻るアイコンの形・大きさ(44px × 44px)・色・名前・吹き出し・移動先(`diaryPath(handle, date)`)と、h1 の文言・文字の大きさ・余白の下側は変えない(FR-005)
- DOM の順序は「戻るリンク → h1 → 日記 …」のまま(読み上げ・キーボードの順。FR-006)。h1 は1つ
- 360px 幅・文字 200% で横スクロールなし、戻るアイコンと見出しが重ならない、吹き出しとフォーカスの枠が見出しに隠れない(FR-007)
- 権限の確認・サービスが返す内容・URL を変えない(FR-008)

**Scale/Scope**: 新規 Web 部品 1(`BackLinkHeading`。既存の `BackLink.tsx` に追加)。変更 `DiarySubpage.tsx`・`DayFriendsPage.tsx`・`styles.css`。サーバー・`packages/shared`・ルートの変更なし

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 見出しの文言(「いいね」「コメント」「〇年〇月〇日(〇)のみんなの日記」) | `DiarySubpage` の固定の文言、`formatJapaneseDate(date)`(既存) | 今と同じく React のテキストとして h1 に描く。`BackLinkHeading` には `string` で渡す |
| URL の `:handle`・`:date` | 既存のルート | 戻るアイコンの移動先を `diaryPath(handle, date)` で組み立てる(今と同じ)。`DayFriendsPage` の本人・日付の形式の確認(042 FR-020・FR-021)は変えない |

新しく保存・送受信するデータ、新しい個人情報はない(憲章 II、FR-008)。画面に表示する内容も変わらず、配置だけが変わる。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **見出しの文字によるスクリプトの実行**(見出しを部品の引数で渡すようになる) | `heading` は `string` 型で受け、React のテキストとして描く。`dangerouslySetInnerHTML`・属性への埋め込みをしない | `back-link.test.tsx`(`<b>` を含む文字列が、要素にならず文字のまま h1 の `textContent` になる) |
| T2 | **閲覧できない日記の存在の手がかりが出る**(戻るアイコン・見出しを、読み込み前やエラーのときに出してしまう) | `DiarySubpage`・`OwnDayFriends` のエラー・読み込み中・`DayFriendsPage` の「見つかりません」の分岐の後でだけ `BackLinkHeading` を描く。分岐の構造を変えない | `diary-subpage.test.tsx`・`friends-page.test.tsx` の既存の 404・他人の URL のテストを変えずに通す |
| T3 | **戻るアイコンの移動先・名前の取り違え**(日記がある日・ない日で名前を逆にする) | `BackLinkHeading` は `to`・`name` をそのまま `BackLink` に渡すだけ。組み立ては今と同じ呼び出し元 | `friends-page.test.tsx`(名前・href)、`diary-subpage.test.tsx`(href) |
| T4 | **吹き出し・フォーカスの枠が見出しの下に隠れ、名前が読めない / 文字 200% で横スクロールが出る**(WCAG 1.4.10・1.4.13・2.4.7) | 吹き出しは既存の `position: absolute; z-index: 2`(位置を持たない h1 より手前)。グリッドの右の列は `minmax(0, 1fr)` と既存の `overflow-wrap: anywhere` で縮む。Esc の消去は既存の `useDismissibleNames` | E2E(吹き出しの中心で `elementFromPoint` が吹き出しを返す、360px・200% で `.back-link-heading` の横スクロールなし・重なりなし) |
| T5 | `style` 属性・外部のスタイルで CSP に触れる | 配置は `styles.css` のクラスだけ。アイコンは既存のインライン SVG | 既存の CSP の E2E・`security-headers` を通す |
| T6 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。権限・通信・CSP・URL を変えない(T1〜T5) |
| II. サーバー保存とデータの最小化 | PASS | 保存・送受信するデータを増やさない。サーバー・DDL・型の変更なし |
| III. プライバシー保護 | PASS | 他人に見える範囲・表示する内容は変えない。外部送信・外部の読み込みなし |
| IV. データの保全と可搬性 | PASS(対象外) | 入力・保存形式に触れない |
| V. テスト駆動開発 | PASS | 部品の構成の変更(`BackLinkHeading` と3つのページの置き換え)は、先に Vitest のテストを足して失敗を確かめてから実装する。配置は見た目の調整(TDD の対象外)だが、先に E2E を書いて失敗を確かめてから CSS を書く。既存テストの変更は E1 の1件だけで、理由(055 FR-004 による 046 FR-011 の置き換え)を research.md §5 とテストのコメントに記録する。期待値は緩めない(「上にある」を「同じ行の左端で、右端が見出しの左端以下・縦が重なる・中心が 1px 以内」に置き換え、位置・大きさが3つのページで同じことの確認は残す) |
| VI. シンプルさ | PASS | 依存・設定・新しいルートを足さない。追加は `div` 1つとグリッドの規則だけ。既存の `BackLink`・`.icon-link`・`30rem` の境目・`1.25rem`・`overflow-wrap: anywhere` を再利用する。固定ヘッダーなどは作らない(Out of Scope) |
| VII. DRY | PASS | 「戻るアイコン + 見出し」の並べ方は `BackLinkHeading` と `.back-link-heading` の1か所で、3つのページ・4か所が共有する(FR-004)。スマートフォンの見出しの大きさ `1.25rem` は、046 の既存の規則のセレクターに足して1か所のまま(research.md §3) |
| VIII. 明示的なエラー処理 | PASS | エラーの表示(`ErrorMessage`)と分岐は変えない |
| Web プラットフォーム要件 | PASS | 360px/200% で横スクロールなし、DOM の順序(読み上げ・キーボード)を変えない、44px、強制カラー・ダークの色を変えない(FR-005〜FR-007) |

**Post-design re-check**(Phase 1 の後): 違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/055-back-link-inline-title/
├── spec.md
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1(データの変更なしの確認)
├── quickstart.md        # Phase 1
├── contracts/
│   └── ui.md            # Phase 1(部品・DOM・配置の約束)
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2(/speckit-tasks)
```

ADR は作らない(技術スタック・依存・保存形式・セキュリティの判断・憲章からの逸脱のいずれもないため)。

### Source Code (repository root)

```text
apps/web/src/
├── features/diary/
│   ├── BackLink.tsx          # 変更: BackLinkHeading を追加(BackLink はそのまま)
│   ├── DiarySubpage.tsx      # 変更: BackLink + h1 を BackLinkHeading に
│   └── DayFriendsPage.tsx    # 変更: 2か所の BackLink + h1 を BackLinkHeading に(文言は変えない)
└── styles.css                # 変更: .back-link-heading のグリッド、行と h1 の縦の中心、046 の SP の規則のセレクター

apps/web/tests/
├── back-link.test.tsx        # 追加: BackLinkHeading の構造・テキストとして描くこと
├── diary-subpage.test.tsx    # 追加: 戻るリンクと h1 が同じ .back-link-heading の中
└── friends-page.test.tsx     # 追加: 同上(日記がある日・ない日)

e2e/
├── back-link-inline-title.spec.ts  # 新規(US1〜US3)
└── simplify-titles.spec.ts         # 変更(E1: US3-6 の「見出しの上」を「同じ行の左端」に)
```

**Structure Decision**: `BackLinkHeading` は `BackLink` と同じく `features/diary/` の2つの画面だけで使うので、同じファイル `BackLink.tsx` に置く(新しいファイル・`components/` への移動は今の仕様に必要ない。憲章 VI)。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反なし。
