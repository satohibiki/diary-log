# Implementation Plan: 閲覧画面の「お気に入り」「編集」「削除」「共有」をアイコンにして横一列に並べる

**Branch**: `032-detail-action-icons` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/032-detail-action-icons/spec.md`

## Summary

自分の日記の閲覧画面(`DiaryView`)の4つの操作を、文字を出さないアイコンの操作にして、星・ペン・ごみ箱・共有の順に左寄せで1行に並べる。振る舞い・名前・役割・表示の条件・データは変えず、見た目と配置だけを変える。

- **列の部品**: `FavoriteToggle.tsx` を `DiaryActions.tsx` に置き換える。`DiaryActions` は 010 のお気に入りの知識(切り替え・送信後のフォーカスの戻し・公開中の注記・失敗の表示)を持ったまま、星のボタンの後ろに `children`(編集・削除・共有)を同じ列で並べ、**注記と失敗を列の下**に置く。注記は今と同じ `aria-describedby` で星のボタンに結び付ける(research.md §1)。
- **アイコン**: 014 の `components/icons.tsx` の線画の枠を使う。`StarIcon` に `filled` を加えて登録済み=塗りつぶし・未登録=線だけにし(色に頼らない)、編集は既存の `PenIcon`、`TrashIcon`・`ShareIcon` を新しく描く(research.md §2)。
- **名前の吹き出しと Esc**: 014 の `.icon-link` / `.icon-link__name` の CSS と、`Layout.tsx` の `useDismissibleNames()` を再利用する。フックは `components/use-dismissible-names.ts` へ移し、イベントの委譲で列の入れ物に付けられる形に改める。閲覧画面では吹き出しを左端にそろえる(research.md §3、§4)。
- **依存・保存・サーバー**: 依存の追加なし。サーバー・API・DDL・共有の型・保存形式・エクスポートの変更なし。新しい個人情報なし。ADR なし(research.md §7)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(`Link`)、Vite 8(Web)。サーバーは変更なし
- 追加: なし(research.md §7)

**Storage**: 変更なし(data-model.md §1)

**Testing**:
- Vitest(jsdom): `apps/web/tests/favorite-toggle.test.tsx`(→ `diary-actions.test.tsx` に改名)、`apps/web/tests/diary-view.test.tsx`、`apps/web/tests/app-shell.test.tsx`(014 の Esc の2件を変えずに通す)
- Playwright(既存と同じブラウザー): 新規 `e2e/diary-actions.spec.ts`。既存 `e2e/diary-favorites.spec.ts`(1行の locator)・`e2e/accessibility.spec.ts`・`e2e/diary.spec.ts`・`e2e/diary-share.spec.ts`・`e2e/my-notebook*.spec.ts`・`e2e/toolbar.spec.ts` を通す

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web` と `e2e/` だけ

**Performance Goals**: 要求の数は変わらない。アイコンはバンドル内の SVG で、追加の読み込みなし

**Constraints**:
- CSP を変えない。外部の資源・通信なし。`style` 属性・インラインのスクリプトを増やさない(FR-016)
- 名前(「お気に入り」「編集する」「削除する」「共有する」)と役割(ボタン・リンク)を変えない(FR-008、FR-010)。既存の E2E の `getByRole(..., { name })` をそのまま通す
- ヘッダー・ツールバーの見た目・振る舞いを変えない(014 のテストを変えずに通す)
- 閲覧画面の他の部分(日記のページ、「いいね」・コメントの欄、みんなの日記、「この日の日記を書く」)を変えない(FR-015)

**Scale/Scope**: 新規 `DiaryActions.tsx`・`use-dismissible-names.ts`・`e2e/diary-actions.spec.ts`。変更 `DiaryView.tsx`・`Layout.tsx`・`icons.tsx`・`styles.css`。削除 `FavoriteToggle.tsx`

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 日記(本人の日記であるかの判定、お気に入りの状態) | `GET /users/:handle/diaries/:date`(既存)→ 画面の state | 今のまま。`diary.author.handle === me.handle` で列を出すかを決め、`favorite` で星の形を決める |
| お気に入りの切り替え | `PUT /me/diaries/:date/favorite`(010、既存) | 今のまま。成功の応答を受けてから表示を変える |
| 日記の削除 | `DELETE /me/diaries/:date`(001、既存) | 今のまま。実行前に確認する |
| 本人の公開設定 | `useMe()`(既存) | 注記を出すかの判定だけに使う |
| 名前の吹き出しを消した状態・ホバー中の要素 | DOM の属性・ref(画面の中だけ) | 保存・送信しない(FR-017) |

新しく保存・送信するデータ・個人情報はない(憲章 II)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **他人の日記に編集・削除・共有・お気に入りの操作が出る**(列の部品化で表示の条件が漏れる) | 列(`DiaryActions` と `children`)は、今と同じ `diary.author.handle === me.handle` のときだけ描く。条件は `DiaryView` の1か所。サーバー側の権限(`/me/...` は本人だけ)は変えない | `diary-view.test.tsx`(他人の日記で4つの名前の要素が0)、`e2e/diary-actions.spec.ts`(B で0。SC-005)、既存 `diary-share.spec.ts:139` |
| T2 | **取り消せない削除の誤操作**(アイコンで小さく・隣接して押し間違える) | 削除前の `window.confirm` を変えない。押せる範囲 44px 以上・間隔 0.5rem で重ならない(FR-006)。ごみ箱は列の3番目で、最もよく使う星と離す | `diary-view.test.tsx`(確認でキャンセルすると `DELETE` を送らない)、E2E(44px・重なりなし)、既存 `diary.spec.ts` |
| T3 | **公開中の注記が見えなくなり、誰に見えるかを知らないまま登録する**(憲章 III) | 注記を消さず、列の下に表示し、`aria-describedby` で星に結び付ける。文言・条件は変えない | `diary-actions.test.tsx`(公開中だけ・結び付き)、`accessibility.spec.ts:87` |
| T4 | **アイコン・フォントを外部から読み込む**(外部への通信、CSP の緩和) | インライン SVG をバンドルに含める。`style` 属性・外部 URL を使わない。CSP を変えない | 既存の CSP・外部要求の E2E、`icons.tsx` のレビュー |
| T5 | **状態が色だけで示され、見分けられない**(お気に入りの状態の誤認) | 塗りつぶし / 線だけの形と `aria-pressed` で示す。強制カラーでも `currentColor` で見える | `diary-actions.test.tsx`(SVG の `fill`・`aria-pressed`)、axe(E2E) |
| T6 | **名前のない操作**(アイコンだけで、読み上げ・キーボードで分からない) | 名前は DOM の文字(`.icon-link__name`)。`title`・`aria-label` に頼らない。フォーカスで吹き出しを出し、Esc で消せる | 単体(名前・Esc)、E2E(吹き出し・Tab の順)、axe |
| T7 | 日記の内容がログ・外部へ出る、スクリプトが動く | 表示する日記の部品(`DiaryCard`)は変えない。ログ出力・外部への通信を加えない | 既存の E2E |
| T8 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。新しい操作・権限・要求・外部から入る値はない。表示の条件(本人だけ)は今のまま1か所(T1)。CSP を変えない(T4) |
| II. サーバー保存とデータの最小化 | PASS | 保存・送信するデータを増やさない。吹き出しの状態は画面の中だけ(FR-017) |
| III. プライバシー保護 | PASS | 他人に見える範囲は変わらない。公開中の注記を残す(T3)。アイコンは同じ配信元(バンドル)から(FR-016) |
| IV. データの保全と可搬性 | PASS | 削除前の確認を変えない。押し間違いを防ぐ大きさ・間隔(T2)。保存形式・エクスポートは変えない |
| V. TDD | PASS | tasks.md で各実装タスクの前に失敗するテストのタスクを置く。見た目の変更で期待値が変わる既存テストは、下の「既存テストの変更」に理由を記録して置き換える(緩めない) |
| VI. KISS・YAGNI | PASS | 操作・振る舞いを変えない。新しい部品は列の部品とフック1つ(既存からの移動)だけ。設定項目・汎用のツールチップ部品は作らない |
| VII. DRY | PASS | 名前の吹き出しの CSS と Esc の処理は 014 のものを1か所で共有(フックは移して両方から使う)。アイコンの枠と星の図形は既存を使い、塗りは引数で切り替える。010 の知識(注記の条件・結び付き・失敗)は `DiaryActions` の1か所。見出しの `FavoriteStar`(意味のある画像)は役割が違うため共通化しない |
| VIII. 明示的なエラー処理 | PASS | お気に入りの失敗は列の下に `role="alert"`、削除の失敗は今の位置で示す。表示を成功に見せない(010 FR-015 のまま) |
| Web プラットフォーム要件 | PASS | 360px・文字 200% で1行・横スクロールなし(research.md §4)。キーボードだけで4つを実行でき、Tab の順 = 見た目の順。名前は読み上げ・フォーカス・ホバーで分かる |
| 開発ワークフロー(ADR) | PASS(ADR 不要) | 依存・保存形式・API の変更、新しいセキュリティの判断、憲章からの逸脱はない |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec が計画に任せたこと、申し送りの論点)

- **注記の配置と `aria-describedby`**: 列の下(`.diary-actions` の中、`.diary-actions__row` の後ろ)に置き、星のボタンの `aria-describedby` で結び付ける。`aria-describedby` は DOM の位置によらず働く。注記を列の部品(`DiaryActions`)の中に置くことで、出す条件・文言・id の生成を 010 のまま1か所に保つ(research.md §1)。
- **アイコンの共通化**: `components/icons.tsx` の `Icon` 枠・`StarIcon`・`PenIcon` を使い、`StarIcon` に `filled` を加える。`TrashIcon`・`ShareIcon` を同じファイルに加える。ヘッダーの見た目は変わらない(research.md §2)。
- **名前の吹き出しと Esc の再利用**: `.icon-link` / `.icon-link__name` の CSS をそのまま使い、`useDismissibleNames()` を `components/use-dismissible-names.ts` へ移して `Layout` と `DiaryActions` から使う。イベントの委譲(`mouseover`・`mouseout`・バブリングする `blur`)に改め、列の入れ物1か所に付ける(research.md §3、§3.1)。
- **吹き出しの位置**: 閲覧画面では左端にそろえる(列が左寄せのため。ヘッダーは右端のまま。research.md §4)。
- **アイコンの絵柄**: ごみ箱(ふた・取っ手・本体・縦線2本)、共有(上が開いた箱と上向きの矢印)。
- **列の間隔**: 0.5rem。押せる範囲は 44px × 44px(014 と同じ)。
- **色**: ヘッダーと同じ `var(--muted)`。登録済みも色を変えず、形で示す。

## Project Structure

### Documentation (this feature)

```text
specs/032-detail-action-icons/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 保存するデータはない。画面の状態
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   └── ui.md            # Phase 1: 部品の約束(API は変更なし)
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
apps/web/
├── src/
│   ├── components/
│   │   ├── icons.tsx                    # 変更: Icon・StarIcon に filled、TrashIcon・ShareIcon を追加
│   │   ├── use-dismissible-names.ts     # 新規: Layout.tsx から移し、イベントの委譲に対応
│   │   └── Layout.tsx                   # 変更: フックの import に置き換え(振る舞いは変えない)
│   ├── features/diary/
│   │   ├── DiaryActions.tsx             # 新規: 操作の列 + お気に入り(FavoriteToggle.tsx を置き換え)
│   │   ├── FavoriteToggle.tsx           # 削除
│   │   └── DiaryView.tsx                # 変更: DiaryActions に編集・削除・共有を children で渡す
│   └── styles.css                       # 変更: .diary-actions・button.icon-link・吹き出しの左端そろえ・強制カラー
└── tests/
    ├── favorite-toggle.test.tsx → diary-actions.test.tsx   # 改名・変更
    ├── diary-view.test.tsx              # 変更(追加)
    └── app-shell.test.tsx               # 変更なし(014 の Esc を通す)

e2e/
├── diary-actions.spec.ts                # 新規
└── diary-favorites.spec.ts              # 変更(1行の locator)
```

**Structure Decision**: 既存の npm workspaces の構成のまま。変更は `apps/web` と `e2e/` だけ。サーバー・共有の型・DDL・マイグレーションは変えない。

## 既存テストの変更(憲章 V)

032 の仕様変更(文字の操作をアイコンの操作にし、列の下に注記を置く)により、次の既存テストは期待値を置き換える。**緩めない**: 名前・役割・状態・注記の結び付き・失敗の表示の確認は残し、見た目の中身(文字の記号 → SVG)と入れ物の class だけを新しいものに置き換える。テストのコメントとコミットメッセージに「032 FR-xxx による仕様変更」と理由を書く。

| # | ファイル・テスト | 変える内容 | 理由(032) |
|---|---|---|---|
| E1 | `apps/web/tests/favorite-toggle.test.tsx`(ファイル全体) | `diary-actions.test.tsx` に改名し、`FavoriteToggle` を `DiaryActions`(`onChange` → `onFavoriteChange`)に置き換える。`FavoriteStar` の組は変えずに残す | 部品の置き換え(research.md §1) |
| E2 | 同「is a toggle button named お気に入り with aria-pressed」 | `textContent` が `☆ お気に入り` / `★ お気に入り` の確認を、名前の文字が `お気に入り`、SVG が `aria-hidden="true"`・`focusable="false"`、`fill` が `none`(未登録)/ `currentColor`(登録済み)、`title`・`aria-label` なしの確認に置き換える。`aria-pressed` と名前の確認は残す | FR-001、FR-008、FR-011 |
| E3 | `e2e/diary-favorites.spec.ts:77`「keeps the display and shows an error when pressed offline」 | 失敗の通知を探す入れ物を `.favorite-toggle` から `.diary-actions` に置き換える(反応の欄の通知と取り違えない意図は同じ) | FR-012(入れ物の変更) |

- `apps/web/tests/diary-view.test.tsx` の既存のテスト(`share.closest('.diary-actions')` で編集・削除の文字を含むことの確認など)は変えずに通す(名前の文字は DOM に残る)。
- `apps/web/tests/app-shell.test.tsx` の 014 の Esc の2件、`e2e/toolbar.spec.ts` のヘッダーの名前の吹き出しのテストは変えずに通す(フックの移動で振る舞いを変えない)。
- 上の一覧にない既存テストが失敗した場合は、実装を止めて plan.md に追記してから進める(緩めない)。

## Complexity Tracking

違反なし。
