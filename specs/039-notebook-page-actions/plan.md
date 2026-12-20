# Implementation Plan: 自分のノートの日記のページに「お気に入り」「編集」「削除」「共有」のアイコンを置き、「コメントを見る」をアイコンと件数だけにする

**Branch**: `039-notebook-page-actions` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/039-notebook-page-actions/spec.md`

## Summary

自分のノート(025)の日記のページの下の行(020 の `CardReactions`)で、コメントのリンクの右隣に、032 の4つの操作のアイコンを置く。あわせて、全一覧のコメントのリンクから見える文字「コメントを見る」を外し、吹き出しと件数だけにする。サーバー・API・保存するデータは変えない。

- **4つの操作の部品**: `DiaryView` の中にある編集・削除・共有(とダイアログ)を `OwnDiaryActions.tsx` に切り出し、閲覧画面とノートで共有する。違い(削除の後の移動先、読み上げ用の対象の日記)は props で受ける(research.md §2、§3)。
- **置き場所**: `CardReactions` に `actions` の差し込み口を足し、`DiaryListItem` が渡す。`Notebook` が `own` のときだけ渡す(本人の日記のページだけ。FR-016。research.md §1)。
- **コメントのリンク**: `CommentLink` を `.icon-link` にして、見える文字は件数だけ、名前は今の `aria-label` のまま、吹き出しと Esc は 032 の仕組み(`useDismissibleNames`)。全一覧に効く(research.md §4)。
- **ノートの状態**: `notebook-state.ts` に `favoriteChanged`(表示専用の星の同期)と `diaryRemoved`(削除の後に次・前のページを出す)を足す。どちらも日付で日記を探し、めくりの途中でも別の日記を変えない(research.md §6、§8、§9)。
- **依存・保存・サーバー**: 依存の追加なし。サーバー・API・DDL・共有の型・保存形式・エクスポートの変更なし。新しい個人情報なし。ADR なし(research.md §11)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(`Link`)、Vite 8(Web)。サーバーは変更なし
- 追加: なし(research.md §11)

**Storage**: 変更なし(data-model.md §1)

**Testing**:
- Vitest(jsdom): 新規 `apps/web/tests/own-diary-actions.test.tsx`。変更 `notebook-state.test.ts`、`notebook-input.test.ts`、`notebook.test.tsx`、`card-reactions.test.tsx`、`diary-actions.test.tsx`、既存テストの期待値の置き換え(research.md §12)。`diary-view.test.tsx`(032 の回帰テスト)は変えずに通す
- Playwright(既存と同じブラウザー): 新規 `e2e/my-notebook-actions.spec.ts`。変更 `e2e/diary-card-reactions.spec.ts`(見える文字)。既存 `e2e/my-notebook.spec.ts`・`e2e/my-notebook-today.spec.ts`・`e2e/notebook.spec.ts`・`e2e/diary-actions.spec.ts`・`e2e/diary-favorites.spec.ts`・`e2e/diary-share.spec.ts`・`e2e/accessibility.spec.ts`・`e2e/list-likes.spec.ts`・`e2e/calendar-friends.spec.ts` を通す

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web` と `e2e/` だけ

**Performance Goals**: 要求の数は変わらない(削除の後も開き直さず、既存の先読みだけ)。アイコンはバンドル内の SVG

**Constraints**:
- CSP を変えない。外部の資源・通信なし。`style` 属性・インラインのスクリプトを増やさない(FR-020)
- 閲覧画面(032)の名前・見た目・振る舞いを変えない(FR-019)。`diary-view.test.tsx`・`e2e/diary-actions.spec.ts` を変えずに通す
- コメントのリンクの名前(`aria-label`)・移動先・件数を変えない(FR-023、FR-025)
- 360px 幅・文字拡大 200% で横スクロールなし。4つのまとまりの途中で折り返さない(FR-004)

**Scale/Scope**: 新規 `OwnDiaryActions.tsx`・`own-diary-actions.test.tsx`・`e2e/my-notebook-actions.spec.ts`。変更 `CommentLink.tsx`・`CardReactions.tsx`・`DiaryListItem.tsx`・`DiaryActions.tsx`・`DiaryView.tsx`・`Notebook.tsx`・`notebook-state.ts`・`input.ts`・`UserPage.tsx`・`styles.css`

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| ノートの日記(`ListedDiary`。`favorite` を含む) | `GET /users/:handle/notebook`(既存)→ ノートの state | 今のまま。`favorite` をお気に入りのアイコンと表示専用の星に使う。成功の応答の後に state だけを書き換える |
| 本人のノートであるか | `UserPage` の `user.handle === me.handle`(既存の `own`) | 4つの操作を描くかの判定に使う(1か所) |
| お気に入りの切り替え | `PUT /me/diaries/:date/favorite`(010、既存) | 今のまま |
| 日記の削除 | `DELETE /me/diaries/:date`(001、既存) | 今のまま。実行前に確認する |
| 本人の公開設定 | `useMe().visibility`(既存)→ `Notebook` の prop | 注記を出すかの判定だけに使う |
| 名前の吹き出しを消した状態・ホバー中の要素 | DOM の属性・ref(画面の中だけ) | 保存・送信しない(FR-021) |

新しく保存・送信するデータ・個人情報はない(憲章 II)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **他人のノート・ほかの一覧に、編集・削除・お気に入りの操作が出る**(共通の部品 `CardReactions` に差し込み口を足すため) | `actions` は省略時に何も描かない。渡すのは `Notebook` の `own` のときだけ(条件は1か所)。ほかの一覧(`DiaryList`、お気に入り・検索・新しい反応、カレンダー)は `actions` を渡さない | `notebook.test.tsx`(他人のノートで4つの名前の要素が0)、`card-reactions.test.tsx`(`actions` なしで何も足さない)、`e2e/my-notebook-actions.spec.ts`(B が A のノートを見て0。SC-003) |
| T2 | **本人以外が操作を実行できる**(表示しないことだけに頼る) | サーバーの `/me/...` は、ログイン中の本人の日記だけを対象にする(既存。変えない)。クライアントは他人の日付で `/me/...` を送っても他人の日記に届かない | 既存のサーバーのテスト(001・010)を変えずに通す(FR-017) |
| T3 | **取り消せない削除の誤操作**(一覧で隣り合うアイコン) | 削除前の `window.confirm` を変えない(部品を共有)。押せる範囲 44px 以上で重ならない(FR-005)。ごみ箱は星・ペンの後ろで、コメントのリンクと離れている | `own-diary-actions.test.tsx`(拒むと `DELETE` を送らない)、E2E(44px・重なりなし) |
| T4 | **別の日記を操作・削除してしまう**(めくりの途中、送信中のめくり) | 対象は props の日付で固定し、位置から求めない。状態の関数は日付で日記を探す。めくりの紙は `inert` で操作を描かない(research.md §9) | `notebook-state.test.ts`(別の日付を変えない)、`notebook.test.tsx`(送信中にめくっても表示中の日記の星を変えない) |
| T5 | **共有のダイアログの操作で裏のページがめくれる** | ダイアログの中で始まったタッチをスワイプにしない(research.md §10) | `notebook-input.test.ts`(`startsInDialog`) |
| T6 | **公開中の注記が見えず、誰に見えるかを知らないまま登録する**(憲章 III) | ノートでも注記を出し、`aria-describedby` で星に結び付ける(部品を共有) | `own-diary-actions.test.tsx`、`notebook.test.tsx`(公開中だけ) |
| T7 | **名前のない操作**(文字を消したコメントのリンク、アイコン) | 名前は `aria-label`(コメントのリンク)・DOM の文字(4つのアイコン)。吹き出しは Esc で消せる | 単体(名前)、E2E(吹き出し・Esc・axe) |
| T8 | アイコン・フォントを外部から読み込む | 既存のインライン SVG を使う。CSP を変えない | 既存の CSP の E2E |
| T9 | 削除した日記の日付が URL・履歴に残り、読み直しで見えてしまう | 削除の後は `replace` で URL を新しい位置に書き換える。開き直しても削除済みはサーバーが返さない(025) | `notebook.test.tsx`(URL の `date`) |
| T10 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。新しい API・権限・外部から入る値はない。表示の条件は1か所(T1)、実行の権限はサーバーのまま(T2)。CSP を変えない |
| II. サーバー保存とデータの最小化 | PASS | 保存・送信するデータを増やさない。状態は画面の中だけ。端末に日記を保持しない |
| III. プライバシー保護 | PASS | 他人に見える範囲は変わらない(他人のノートに操作を出さない)。公開中の注記を出す(T6)。アイコンはバンドルから |
| IV. データの保全と可搬性 | PASS | 削除前の確認を変えない(T3)。保存形式・エクスポートは変えない |
| V. テスト駆動開発 | PASS | tasks.md で各実装の前にテストを置く。既存テストの変更は research.md §12 に理由とともに記録し、期待値の置き換えだけにする |
| VI. シンプルさ | PASS | 新しい操作・設定・依存を作らない。既存の部品(`DiaryActions`・`ShareDialog`・`useDismissibleNames`)と既存の先読みを再利用する。削除後に開き直さない |
| VII. DRY | PASS | 編集・削除・共有を `OwnDiaryActions` に1か所にまとめる。対象の日記の表し方は `diaryTarget()` を1か所で定義して使う |
| VIII. 明示的なエラー処理 | PASS | 失敗はページを残して表示する(FR-012)。楽観的な更新をしない。めくりで消えた部品の失敗の表示は、既存の「いいね」と同じ扱い(spec Edge Cases。research.md §9) |
| Web プラットフォーム要件 | PASS | キーボードだけで操作でき、名前が読み上げで分かり、360px で横スクロールなし(FR-004、FR-008、FR-009) |

**Post-design re-check**(Phase 1 の後): 違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/039-notebook-page-actions/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── ui.md            # Phase 1(部品・状態の関数の約束)
└── tasks.md             # Phase 2(/speckit-tasks)
```

### Source Code (repository root)

```text
apps/web/src/
├── features/
│   ├── diary/
│   │   ├── OwnDiaryActions.tsx      # 新規: 4つの操作(DiaryActions + 編集・削除・共有 + ShareDialog)
│   │   ├── DiaryActions.tsx         # 変更: target(読み上げ用の対象の日記)
│   │   └── DiaryView.tsx            # 変更: OwnDiaryActions を使う(見た目・振る舞いは同じ)
│   ├── reactions/
│   │   ├── CommentLink.tsx          # 変更: 吹き出しと件数だけ。名前の吹き出し
│   │   └── CardReactions.tsx        # 変更: actions の差し込み口、useDismissibleNames、diaryTarget を export
│   ├── social/
│   │   ├── DiaryListItem.tsx        # 変更: actions を CardReactions へ渡す
│   │   └── UserPage.tsx             # 変更: Notebook に visibility を渡す
│   └── notebook/
│       ├── Notebook.tsx             # 変更: own のときに OwnDiaryActions を渡す、削除・お気に入りの反映、フォーカス、スワイプの除外
│       ├── notebook-state.ts        # 変更: favoriteChanged、diaryRemoved
│       └── input.ts                 # 変更: startsInDialog
└── styles.css                       # 変更: .comment-link、.card-reactions の中の .diary-actions

apps/web/tests/
├── own-diary-actions.test.tsx       # 新規
├── notebook-state.test.ts           # 変更(追加)
├── notebook-input.test.ts           # 変更(追加)
├── notebook.test.tsx                # 変更(追加)
├── card-reactions.test.tsx          # 変更(E1 と追加)
├── diary-actions.test.tsx           # 変更(追加: target)
└── favorites-page / new-reactions-page / social .test.tsx  # 変更(E2〜E4)

e2e/
├── my-notebook-actions.spec.ts      # 新規
└── diary-card-reactions.spec.ts     # 変更(E5)
```

**Structure Decision**: 既存の `apps/web` の機能別フォルダーに合わせる。4つの操作は閲覧画面の機能(`features/diary`)に置き、ノートと反応の部品はそれを受け取るだけにする。

## 既存テストの変更

research.md §12 のとおり(E1〜E5。実装中に E6〜E9 を追記: `notebook-today.test.tsx`・`e2e/my-notebook-today.spec.ts`・`e2e/diary-card-reactions.spec.ts` の「編集・削除(ボタン)がない」期待を、039 FR-001 により「4つの操作がある」に置き換え)。見える文字の期待値だけを置き換え、名前・移動先・件数の確認は残す。

## Complexity Tracking

違反なし。
