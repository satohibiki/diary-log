# Implementation Plan: 「いいね」のアイコンと件数の見た目を整える

**Branch**: `044-like-count-ui` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/044-like-count-ui/spec.md`

## Summary

アイコンの列(`CardReactions`、042 で全画面の共通の部品にした)の「いいね」を、案 C(人間の決定)に作り替える。Web の見た目と部品の構成だけの変更で、サーバー・共有の型・保存形式・依存は変えない。

- **「♥ 件数」**: ハートを新しいインライン SVG `HeartIcon`(`StarIcon` と同じく `filled` で塗りつぶし/線だけ)にし、件数と1つのまとまり `LikeTally` で描く。コメントのリンクと同じ CSS の規則(枠・背景なし、`--accent`、アイコン 1.25em、件数の文字)を共有する(research.md §1、§2)。
- **付けられる日記**: `LikeButton` のボタンの中身を `LikeTally`(ハート + 件数)にする。名前「いいね N件」・`aria-pressed`・付け外しの振る舞いは変えない(research.md §3)。
- **付けられない日記**: 新しい `LikeCount`(操作できない表示)。読み上げは隠し文字「いいね N件」(research.md §4)。
- **「いいねした人」**: `LikeLink` を `LikersLink` に置き換える(見える文字「いいねした人」、名前「いいねした人を見る N件」、件数より小さな文字・下線)。`CardReactions` が「件数が 1 以上、または `current === 'likes'`」のときだけ出す(research.md §5、§6)。
- **エラーの位置**: `LikeButton` の外枠 `.like-button` を `display: contents` にし、エラーは列の最後の1行に出す(research.md §7)。
- **既存テスト**: 件数のリンク・ボタンの見える文字(`♡`/`♥`)・`.like-link__count` に依存する箇所(Web 単体 15 ファイル・E2E 12 ファイル)を、research.md §9 の表(E1〜E8)のとおり置き換える。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(`Link`)、Vite 8
- 追加: なし(research.md §8)

**Storage**: 変更なし(data-model.md)

**Testing**:
- Vitest(jsdom、Web): 新規 `apps/web/tests/likers-link.test.tsx`・`apps/web/tests/like-count.test.tsx`(`HeartIcon`・`LikeTally`・`LikeCount`)。変更 `like-button.test.tsx`・`card-reactions.test.tsx` ほか(research.md §9)。削除 `like-link.test.tsx`(`likers-link.test.tsx` へ確認を移す)
- Playwright: 新規 `e2e/like-count-ui.spec.ts`(US1〜US3、配置・押せる範囲・360px・200%・ダーク・強制カラー)。変更は research.md §9 の E5〜E8
- サーバーのテスト: 変更なし(FR-011・FR-012 の確認として、既存のテストを変えずに通す)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web` だけを変える

**Performance Goals**: 要求の数・応答の大きさは変わらない(描画する要素が1つ増えるだけ)

**Constraints**:
- CSP を変えない。アイコンはリポジトリ内のインライン SVG(`icons.tsx`)。`style` 属性・インラインのスクリプトを増やさない
- 付け外しの振る舞い(011・020: 確認なし、楽観的な更新なし、失敗では表示を変えない、送信中は無効、終わったらフォーカスを戻す)を変えない(FR-003)
- 押せる範囲 44px × 44px 以上で重ならない、360px 幅・文字 200% で横スクロールなし、対比 4.5:1(文字)・3:1(ハート)、強制カラーで見える(FR-008・FR-009)
- 誰が付けられるか、一覧を見られる範囲を変えない(FR-011)。サービスが返す内容を変えない(FR-012)

**Scale/Scope**: 新規 Web 部品 3(`HeartIcon`、`LikeTally`/`LikeCount`、`LikersLink`)。変更 `LikeButton`・`CardReactions`・`styles.css`。削除 `LikeLink`。サーバー・`packages/shared`・ルートの変更なし

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 「いいね」の件数(`likeCount`) | 既存の応答(一覧・`GET /users/:handle/diaries/:date`。020・042) | 表示するだけ。サーバーの値をそのまま出し、既定値を使わない(020 FR-012)。件数で「いいねした人」の出し分けをする |
| 閲覧者が付けているか(`liked`)・付けられるか(`canLike`) | 既存の応答 | ハートの形(塗りつぶし/線だけ)と、ボタンか表示かの出し分けにだけ使う |
| 付け外しの要求 `PUT /users/:handle/diaries/:date/like` | 既存(011) | 変えない。送る値は `{ liked: boolean }` のまま |
| URL `/users/:handle/diaries/:date/likes` | 既存の `diaryPath`(042) | 「いいねした人」のリンク先。`handle`・`date` はサーバーの応答の値から組み立てる(今の `LikeLink` と同じ) |

新しく保存・送受信するデータ、新しい個人情報はない(憲章 II、FR-012)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **付けられない閲覧者(本人・ブロックの関係など)に、付ける操作が出る / 押せてしまう** | ボタンを出す条件は今と同じ `diary.canLike === true` の1か所(`CardReactions`)。付けられない日記の `LikeCount` は `button`・`a` を持たない。実行の権限はサーバーのまま(011) | `like-count.test.tsx`(ボタン・リンクの役割を持たない)、`card-reactions.test.tsx`(`canLike` false・未定義でボタン 0)。サーバーの既存の権限のテストを変えずに通す |
| T2 | **いいねした人の一覧を、見られない人が見られるようになる** | 「いいねした人」は既存の「いいね」のページへのリンクで、ページの権限の確認(042 FR-019・FR-020、サーバーの `resolveViewableDiary`)は変えない。リンクを出す画面は今の件数のリンクと同じ範囲(列が出る画面だけ) | 既存のサーバーの `reactions-access` と E2E(閲覧不可で 404)を変えずに通す |
| T3 | **押し間違い: 一覧へ移るつもりで付け外しする / 付け外しのつもりで移る**(押せる範囲が件数まで広がる) | ボタンとリンクを別の要素にし、見た目(アイコン+数字 / 下線付きの文字)と名前(「いいね N件」/「いいねした人を見る N件」)で分ける。押せる範囲を重ねない(FR-008)。付け外しは今と同じく取り消せる操作 | `card-reactions.test.tsx`(要素と名前)。E2E(2つの範囲が重ならない、件数の部分を押しても URL が変わらない) |
| T4 | **件数の表示の取り違え**(成功の前に件数・リンクが変わり、サーバーと食い違う) | 楽観的な更新をしない今の `LikeButton` をそのまま使う。「いいねした人」の出し分けは、成功の後に親から渡る `likeCount` だけで決める | `card-reactions.test.tsx`(0 → 1 の成功の後にだけリンクが現れる、失敗では変わらない) |
| T5 | アイコンを外部から読み込む / `style` 属性で CSP に触れる | `HeartIcon` は既存の `Icon` で描くインライン SVG。色は `currentColor` | 既存の CSP の E2E・`security-headers` を通す |
| T6 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。権限・通信・CSP を変えない(T1〜T5) |
| II. サーバー保存とデータの最小化 | PASS | 保存・送受信するデータを増やさない。サーバー・DDL・型の変更なし |
| III. プライバシー保護 | PASS | いいねした人の一覧を見られる範囲は変えない(T2)。外部送信・記録なし。アイコンは同じ配信元 |
| IV. データの保全と可搬性 | PASS(対象外) | 入力・保存形式に触れない。付け外しは取り消せる操作で、確認なしは 011 の決定のまま |
| V. テスト駆動開発 | PASS | tasks.md で各実装の前にテストを置く。既存テストの変更は research.md §9(E1〜E8)に理由とともに記録し、各テストのコメントに「044 FR-xxx による仕様変更」と書く。削除するのは `like-link.test.tsx` だけで、その確認(リンク先・名前・`aria-current`)は `likers-link.test.tsx` に移す。期待値の緩和はしない |
| VI. シンプルさ | PASS | 依存・設定・新しいルートを足さない。既存の `Icon`・`.comment-link` の CSS・`.icon-link[aria-current]` の示し方・`useAction` を再利用する。エラーの位置は CSS(`display: contents`)だけで扱い、状態の持ち上げをしない(research.md §7) |
| VII. DRY | PASS | 「ハート + 件数」の描き方は `LikeTally` の1か所で、ボタンと表示が共有する。見た目の規則はコメントのリンクの規則に加える(別の値を持たない)。「いいねした人」を出す条件は `CardReactions` の1か所 |
| VIII. 明示的なエラー処理 | PASS | 付け外しの失敗は今と同じく `ErrorMessage` で示す。位置だけを列の最後の行に移す |
| Web プラットフォーム要件 | PASS | 44px・キーボード・Tab の順(DOM の順 = 見た目の順)・360px/200%・色だけに頼らない(ハートの形)・強制カラー(FR-008・FR-009) |

**Post-design re-check**(Phase 1 の後): 違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/044-like-count-ui/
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
├── components/
│   └── icons.tsx                     # 追加: HeartIcon({ filled })
├── features/reactions/
│   ├── CardReactions.tsx             # 変更: LikeButton | LikeCount、LikersLink の出し分け
│   ├── LikeButton.tsx                # 変更: 中身を LikeTally に。class を追加
│   ├── LikeCount.tsx                 # 新規: LikeTally(ハート+件数)と LikeCount(操作できない表示)
│   ├── LikersLink.tsx                # 新規: 「いいねした人」のリンク
│   └── LikeLink.tsx                  # 削除
└── styles.css                        # 変更: .like-button / .like-tally / .likers-link、エラーの位置

apps/web/tests/
├── likers-link.test.tsx              # 新規(like-link.test.tsx の確認を移す)
├── like-count.test.tsx               # 新規
├── like-link.test.tsx                # 削除
└── (research.md §9 の E1〜E4 のファイル)  # 変更

e2e/
├── like-count-ui.spec.ts             # 新規
└── (research.md §9 の E5〜E8 のファイル)  # 変更
```

**Structure Decision**: 既存の `apps/web/src/features/reactions/` の中で閉じる。列を使う画面(`DiaryWithIcons`・`DiaryListItem`・`Notebook`)は `CardReactions` の props を変えないため変更しない(FR-010)。

## 既存テストの扱い(申し送りの約48か所)

research.md §9 に、ファイルごとの依存の種類と置き換え方を表にした。方針は次の4つ。

1. **件数のリンク「いいねを見る N件」を探す箇所**(約30か所): 一覧へ移る確認は「いいねした人を見る N件」のリンクに、件数を読む確認は `.like-tally__count` に置き換える。0件の日記で件数のリンクを前提にしていた箇所は、「いいねした人」が出ないこと(FR-006)の確認に変える(「いいね」のページを除く)。
2. **ボタンの見える文字 `♡`/`♥` を比べる箇所**(約40か所): 付けているかどうかは `aria-pressed` と、ハートの SVG の `fill`(`none` / `currentColor`)で確かめる。件数は `.like-tally__count` で読む。
3. **付けられない日記の「♡ と件数のリンク」を確かめる箇所**: `LikeCount` の表示(ボタン・リンクの役割がなく、隠し文字「いいね N件」で読み上げられる)の確認に変える。
4. **アイコンの名前の並び(`names` の配列)を比べる箇所**: 先頭の「いいねを見る N件」を、件数が 1 以上なら「いいねした人を見る N件」、0件なら取り除く(FR-006)。

付け外しの振る舞い(送信中の無効・フォーカスの戻り・失敗で変えない・429 の文言)の確認は、名前「いいね N件」で探しているため変えずに通す。上の表にない既存テストが失敗した場合は、実装を止めて research.md §9 に追記してから進める。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反なし。
