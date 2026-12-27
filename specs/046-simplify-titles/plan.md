# Implementation Plan: 画面の見出しを簡素にし、スマートフォンでは小さくする

**Branch**: `046-simplify-titles` | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/046-simplify-titles/spec.md`

## Summary

Web の見た目と部品の構成だけの変更。サーバー・共有の型・保存形式・依存・ルートは変えない。

- **「いいね」・コメントの見出し**: `DiarySubpage` の見出しを、`kind` から決まる固定の文言「いいね」「コメント」にする。ニックネーム・日付・本人かどうかで変えない(research.md §1、FR-001〜FR-003)。
- **スマートフォンの見出しの大きさ**: `styles.css` に `@media (max-width: 30rem) { h1 { font-size: 1.25rem; } }` の規則を1つだけ足す。境目は 024 の `30rem`(480px)、大きさはカレンダーの見出し(`.calendar-nav h1`)の `1.25rem` にそろえる。PC の幅・見出し以外は変えない(research.md §2、FR-004〜FR-007)。
- **戻るアイコン**: 新しい共通の部品 `BackLink`(`apps/web/src/features/diary/BackLink.tsx`)を作り、既存の `ArrowLeftIcon` と `.icon-link` / `.icon-link__name` / `useDismissibleNames` の仕組み(014・032・042)で描く。`DiarySubpage` の「日記に戻る」と、`DayFriendsPage` の「日記に戻る」「この日の画面に戻る」の3か所を置き換える。名前の吹き出しは左端にそろえる(research.md §3、§4、FR-008〜FR-012)。
- **相手のページの上部**: `UserPage` の `header.user-header`(プロフィール画像・ニックネーム・「ID: 〇〇」)を取り除き、ニックネームの `h1` を `.visually-hidden` で残す。`.user-header` の CSS を削る(research.md §5、FR-013〜FR-016)。
- **既存テスト**: 見出しの文言・`header.user-header` に依存する箇所(Web 単体 2 ファイル・E2E 4 ファイル)を research.md §7 の表(E1〜E6)のとおり置き換える。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(`Link`)、Vite 8
- 追加: なし(research.md §6)

**Storage**: 変更なし(data-model.md)

**Testing**:
- Vitest(jsdom、Web): 新規 `apps/web/tests/back-link.test.tsx`。変更 `diary-subpage.test.tsx`・`friends-page.test.tsx`・`social.test.tsx`(research.md §7)
- Playwright: 新規 `e2e/simplify-titles.spec.ts`(US1〜US4、360px/1280px の見出しの大きさ、200%、押せる範囲、名前の吹き出し、ダーク・強制カラー)。変更は research.md §7 の E3〜E6
- サーバーのテスト: 変更なし(FR-017 の確認として、既存のテストを変えずに通す)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web` だけを変える

**Performance Goals**: 要求の数・応答の大きさは変わらない(描画する要素が減る)

**Constraints**:
- CSP を変えない。アイコンはリポジトリ内のインライン SVG(`icons.tsx` の既存の `ArrowLeftIcon`)。`style` 属性・インラインのスクリプトを増やさない
- 戻るアイコンの移動先(`diaryPath(handle, date)`)・名前(「日記に戻る」「この日の画面に戻る」)は変えない(FR-008・FR-009)
- 押せる範囲 44px × 44px 以上、360px 幅・文字 200% で横スクロールなし、強制カラーで見える、フォーカスの枠が見える(FR-010・FR-012)
- 見出しの大きさは `rem` で決め、ブラウザーの文字の大きさの設定に従う(FR-006)
- 権限の確認・サービスが返す内容を変えない(FR-017)

**Scale/Scope**: 新規 Web 部品 1(`BackLink`)。変更 `DiarySubpage`・`DayFriendsPage`・`UserPage`・`styles.css`。サーバー・`packages/shared`・ルートの変更なし

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 日記の日付・書いた人のニックネーム・ID・プロフィール画像の有無 | 既存の応答(`GET /users/:handle/diaries/:date`、`GET /users/:handle`。042・023) | 表示するだけ。「いいね」・コメントの見出しには使わなくなる。相手のページでは、ニックネームを画面に表示しない見出しにだけ使い、ID・プロフィール画像は表示しない |
| URL の `:handle`・`:date` | 既存のルート | 戻るアイコンの移動先を `diaryPath(handle, date)` で組み立てる(今と同じ)。`DayFriendsPage` の本人・日付の形式の確認(042 FR-020・FR-021)は変えない |

新しく保存・送受信するデータ、新しい個人情報はない(憲章 II、FR-017)。画面に表示する個人情報(ニックネーム・ID)は減る。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **ニックネームによるスクリプトの実行**(画面に表示しない見出しにニックネームを入れる) | 今と同じく React のテキストとして描く。`dangerouslySetInnerHTML`・属性への埋め込みをしない | `social.test.tsx`(`<b>` を含むニックネームが文字のまま見出しの名前になる) |
| T2 | **閲覧できない日記の存在の手がかりが出る**(戻るアイコン・見出しを、読み込み前やエラーのときに出してしまう) | `DiarySubpage` のエラー・読み込み中の分岐(042)の後でだけ `BackLink` と見出しを描く。構造を変えない | `diary-subpage.test.tsx` の既存の 404 のテスト(見出し・戻るリンクが出ない)を変えずに通す。E2E の既存の 404 のテスト |
| T3 | **戻るアイコンの移動先の取り違え**(別の日記・別の人の画面へ移る) | `BackLink` は `to` を受け取るだけで、組み立ては今と同じ `diaryPath(handle, date)` の呼び出し元に置く | `diary-subpage.test.tsx`・`friends-page.test.tsx`(href) |
| T4 | **名前の吹き出しが画面の外にはみ出し、文字 200% で横スクロールが出る**(使い勝手・WCAG 1.4.10) | 吹き出しを左端にそろえる(`.back-link` で `inset-inline-start: 0`)。Esc で消せる(`useDismissibleNames`、WCAG 1.4.13) | `back-link.test.tsx`(Esc)、E2E(360px・200% で横スクロールなし) |
| T5 | アイコンを外部から読み込む / `style` 属性で CSP に触れる | 既存の `ArrowLeftIcon`(インライン SVG、`currentColor`)を使う | 既存の CSP の E2E・`security-headers` を通す |
| T6 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。権限・通信・CSP・URL を変えない(T1〜T5) |
| II. サーバー保存とデータの最小化 | PASS | 保存・送受信するデータを増やさない。サーバー・DDL・型の変更なし |
| III. プライバシー保護 | PASS | 他人に見える範囲は変えず、画面に出す個人情報は減る。外部送信なし。アイコンは同じ配信元 |
| IV. データの保全と可搬性 | PASS(対象外) | 入力・保存形式に触れない |
| V. テスト駆動開発 | PASS | tasks.md で各実装の前にテストを置く。見出しの大きさは見た目のみの調整(TDD 対象外)だが、E2E で 360px/1280px の計算後の大きさを確かめる。既存テストの変更は research.md §7(E1〜E6)に理由とともに記録し、各テストのコメントに「046 FR-xxx による仕様変更」と書く。期待値の緩和はしない(取り除く `header.user-header` の位置の確認は、「上部に表示されない」確認に置き換える) |
| VI. シンプルさ | PASS | 依存・設定・新しいルートを足さない。既存の `ArrowLeftIcon`・`.icon-link`・`.visually-hidden`・`useDismissibleNames`・`30rem` の境目・`1.25rem` を再利用する。見出しの大きさは要素セレクター1つの規則で、画面ごとの値を持たない |
| VII. DRY | PASS | 戻るアイコンは `BackLink` の1か所で3か所が共有する(FR-011)。スマートフォンの見出しの大きさは1つの規則(FR-005)。`1.25rem` はカレンダーの見出しと同じ値を持つが、カレンダーは PC でも 1.25rem で変更理由が異なるため共通化しない(research.md §2) |
| VIII. 明示的なエラー処理 | PASS | エラーの表示(`ErrorMessage`)は変えない |
| Web プラットフォーム要件 | PASS | 44px・キーボード・読み上げの名前・360px/200%・色だけに頼らない(矢印の形)・強制カラー(FR-006・FR-010・FR-012) |

**Post-design re-check**(Phase 1 の後): 違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/046-simplify-titles/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1(データの変更なしの確認)
├── quickstart.md        # Phase 1
├── contracts/
│   └── ui.md            # Phase 1(部品・DOM・名前・見た目の約束)
└── tasks.md             # Phase 2(/speckit-tasks)
```

ADR は作らない(技術スタック・依存・保存形式・セキュリティの判断・憲章からの逸脱のいずれもないため)。

### Source Code (repository root)

```text
apps/web/src/
├── features/diary/
│   ├── BackLink.tsx          # 新規: 戻るアイコンのリンク(ArrowLeftIcon + 名前)
│   ├── DiarySubpage.tsx      # 変更: 見出しを「いいね」「コメント」に、戻るリンクを BackLink に
│   └── DayFriendsPage.tsx    # 変更: 戻るリンク2か所を BackLink に(見出しの文言は変えない)
├── features/social/
│   └── UserPage.tsx          # 変更: header.user-header を取り除き、h1.visually-hidden を残す
└── styles.css                # 変更: SP の h1 の大きさ、.back-link、.user-header の削除

apps/web/tests/
├── back-link.test.tsx        # 新規
├── diary-subpage.test.tsx    # 変更(E1)
├── friends-page.test.tsx     # 追加のみ(戻るアイコン)
└── social.test.tsx           # 追加(US4)・変更なしの確認

e2e/
├── simplify-titles.spec.ts   # 新規
├── diary-reactions.spec.ts   # 変更(E3)
├── diary-favorites.spec.ts   # 変更(E4)
├── notebook-covers.spec.ts   # 変更(E5)
└── notebook-cover-jump.spec.ts # 変更(E6)
```

**Structure Decision**: `BackLink` は戻る先が日記の閲覧画面で、使うのが `features/diary/` の2つの画面だけなので、`features/diary/` に置く(`components/` に置くほどの汎用性は今の仕様にない。憲章 VI)。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反なし。
