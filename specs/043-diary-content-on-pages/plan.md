# Implementation Plan: 「いいね」・コメント・みんなの日記のページに、その日記の内容も表示する

**Branch**: `043-diary-content-on-pages` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/043-diary-content-on-pages/spec.md`

## Summary

042 で作った日記ごとの3つのページ(`/users/:handle/diaries/:date/likes`・`/comments`・`/friends`)に、閲覧画面と同じ日記(`DiaryCard`)を、見出しとアイコンの列の間に表示する。

- **データ**: 各ページは今も `useViewedDiary` で `GET /users/:handle/diaries/:date` の `ListedDiary` を受け取っている。これは閲覧画面と同じ要求・同じ応答で、`DiaryCard` に必要な項目(日付・本文・絵の URL・天気・タグ・書き手・お気に入り)をすべて含む。**サーバー・API の項目・DDL・保存形式の変更はない**(research.md §1)。
- **部品**: 閲覧画面・`DiarySubpage`・`DayFriendsPage` の3か所で別々に書かれている「日記 + アイコンの列」を、新しい `DiaryWithIcons` 1つにまとめ、3か所から使う。日記の見た目は既存の `DiaryCard` だけを使う(憲章 VII。research.md §2)。
- **循環 import の解消**: `DiaryCard` を `DiaryView.tsx` から `features/diary/DiaryCard.tsx` へそのまま移す(`DiaryView.tsx` が `DiarySubpage.tsx` の `useViewedDiary` を import しているため。research.md §3)。
- **見た目**: 列は閲覧画面と同じ `.diary-view__icons` で包み、日記のページの左右の端にそろえる。CSS の追加はない(research.md §4)。
- **042 のテスト**: 期待値を緩めたり消したりするものはない。並びを述べたテスト名・確認に「日記」を加え、`DiaryCard` の import 先を変える(research.md §6、憲章 V の記録)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router、Vite 8(Web)。サーバー(Hono・Drizzle)は変更なし
- 追加: なし

**Storage**: 変更なし(data-model.md)

**Testing**:
- Vitest(jsdom、Web): 新規 `apps/web/tests/diary-with-icons.test.tsx`。変更 `diary-subpage.test.tsx`・`comments-page.test.tsx`・`likes-page.test.tsx`・`friends-page.test.tsx`・`diary-view.test.tsx`(import 先だけ)
- Vitest(サーバー): 変更なし。`GET /users/:handle/diaries/:date` の既存のテスト(042)をそのまま通す
- Playwright: 新規 `e2e/diary-content-on-pages.spec.ts`(US1〜US4、XSS、360px)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 要求の数は変わらない(各ページの日記1件の要求は今もある)。表示する要素が増えるだけ

**Constraints**:
- CSP・配信元を変えない。外部の資源・通信なし。`style` 属性・インラインのスクリプトを増やさない
- `dangerouslySetInnerHTML` を使わない(`DiaryCard` は React のテキストとして描く。既存)
- 新しく保存・送信するデータなし。日記を表示したことを記録しない。未読の扱い(042 FR-018)を変えない
- 042 の見出しの文言・アイコンの列・今のページの示し方・各ページの中身・失敗の表示を変えない
- 360px 幅・文字拡大 200% で横スクロールなし

**Scale/Scope**: 新規 Web 部品 1(`DiaryWithIcons`)、ファイルの移動 1(`DiaryCard`)。変更 `DiaryView`・`DiarySubpage`・`DayFriendsPage`・`DiaryListItem`・`Notebook`(import 先だけ)

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 日記1件(`ListedDiary`: 日付・本文・絵の URL・天気・タグ・書き手のニックネームとアイコンの有無・お気に入り + 件数・`liked`・`canLike`) | `GET /users/:handle/diaries/:date`(**既存。変更なし**) | 閲覧判定(`resolveViewableDiary`)を通った日記だけ返る(042)。今は列だけに使っている値を、`DiaryCard` でも表示する。メモリ(React の state)にだけ持ち、端末に保存しない |
| 書き手のアイコン | `GET /users/:handle/avatar?v=`(021、既存) | `DiaryCard` の `AuthorIcon` が同じ配信元から読む。`avatarVersion` は `useViewedDiary` の値を使う |
| 絵日記の絵 | `ListedDiary.imageUrl`(同じ配信元。既存) | `DiaryCard` が閲覧画面と同じ代替テキスト(`{日付}の絵`)で表示する |
| 「いいね」・コメント・みんなの日記・既読の ID | 042 のまま | 変更なし |
| URL の `:handle`・`:date` | ブラウザーの URL(外部から入る値) | 042 のまま。サーバーで検証し、みんなの日記のページはクライアントでも本人か・日付の形式を確かめてから要求する |

新しい項目・新しい個人情報・新しい保存先はない(憲章 II)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確かめ方 |
|---|---|---|---|
| T1 | 本文・タグ・ニックネームに書かれた HTML・スクリプトが各ページで実行される(XSS) | `DiaryCard`(既存)だけで描く。すべて React のテキストとして出し、`dangerouslySetInnerHTML` を使わない。CSP(インラインスクリプト禁止)を変えない | Vitest: `<script>`・`<img onerror>` を含む本文・タグ・ニックネームで、文字のまま表示され要素が生成されない(T006・T011)。Playwright: 各ページでダイアログ・スクリプトが実行されない(T015) |
| T2 | 閲覧を許されていない人が各ページの URL を直接開いて日記の内容を見る | 変更なし。日記の取得のたびにサーバーで閲覧判定し、許されないときは 404。クライアントは失敗のときに `ErrorMessage` だけを出し、`DiaryWithIcons` を描かない(042)。`/friends` は本人以外なら要求を出さない | Vitest: 404・500 で `.diary-page` と本文が出ない(T013)。Playwright: 非公開・未承認・他人の `/friends`・未ログインで本文が出ない(T015) |
| T3 | 非公開にした・削除した日記の内容が各ページに残る | 変更なし。`useViewedDiary` は `:handle`・`:date` が変わると前の日記を捨て、次の読み込みで 404 になれば `ErrorMessage` だけになる。日記を端末に保存しない | Playwright: 公開→非公開の後に再読み込みで本文が消える(T015) |
| T4 | 必要以上の日記の内容を返す・保持する | サーバーの応答は変えない(閲覧画面と同じ1件)。みんなの日記の一覧(`/feed`)の範囲も変えない | サーバーの既存テストを変えずに通す(T017)。API の差分がないことを PR で確かめる |
| T5 | 外部の資源の読み込み・外部への送信 | `DiaryCard` の絵・アイコンは同じ配信元。新しい通信を加えない | 既存の CSP テスト・e2e を通す(T017) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | ✅ | 上の「扱うデータ・想定される脅威・対策」。表示は既存の `DiaryCard`(テキストのみ)。CSP 変更なし。新しい依存なし |
| II. サーバー保存とデータの最小化 | ✅ | 保存するデータ・API の項目の追加なし。端末に日記を保存しない |
| III. プライバシー保護 | ✅ | 日記を表示するのは、閲覧判定を通った応答があるときだけ(閲覧画面を開ける人だけ)。外部送信・ログ出力なし |
| IV. データの保全と可搬性 | ✅ | コメントの入力中の内容の扱い(011)を変えない。保存形式の変更なし |
| V. テスト駆動開発 | ✅ | tasks.md で各実装の前にテストを置く。042 のテストの変更は追加・名前の更新・import 先だけで、期待値の緩和なし。理由は research.md §6 に記録 |
| VI. シンプルさ | ✅ | サーバー変更なし。新しい部品は既存の重複をまとめる1つだけ。抜粋・折りたたみの規則を作らない。新しい実行時依存なし(ADR 不要) |
| VII. DRY | ✅ | 日記の見た目は `DiaryCard` 1つ。「日記 + 列」の組み立ては `DiaryWithIcons` 1つにまとめ、042 の3か所の重複も解消する |
| VIII. 明示的なエラー処理 | ✅ | 失敗の表示(042)を変えない。日記が読めないのに中身だけを出すことはしない |
| Web プラットフォーム要件 | ✅ | 列の配置は既存の `.diary-view__icons` を使う。360px・200% で横スクロールなしを e2e で確かめる。絵に代替テキスト |

ADR: 技術スタック・保存形式・セキュリティ上の新しい判断・憲章からの逸脱がないため、追加しない。

**Post-design re-check(Phase 1 の後)**: 違反なし。

## Project Structure

### Documentation (this feature)

```text
specs/043-diary-content-on-pages/
├── spec.md
├── plan.md              # このファイル
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── ui.md            # Phase 1(画面の並び・部品の契約)
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/web/src/features/diary/
├── DiaryCard.tsx         # 新規(DiaryView.tsx から DiaryCard をそのまま移す)
├── DiaryWithIcons.tsx    # 新規: DiaryCard + .diary-view__icons の列
├── DiaryView.tsx         # 変更: DiaryWithIcons を使う
├── DiarySubpage.tsx      # 変更: 見出しと中身の間を DiaryWithIcons にする
└── DayFriendsPage.tsx    # 変更: 日記がある日は DiaryWithIcons を使う
apps/web/src/features/social/DiaryListItem.tsx   # 変更: import 先だけ
apps/web/src/features/notebook/Notebook.tsx      # 変更: import 先だけ

apps/web/tests/
├── diary-with-icons.test.tsx   # 新規
├── diary-subpage.test.tsx      # 変更(追加)
├── comments-page.test.tsx      # 変更(追加)
├── likes-page.test.tsx         # 変更(追加)
├── friends-page.test.tsx       # 変更(追加)
└── diary-view.test.tsx         # 変更(import 先だけ)

e2e/diary-content-on-pages.spec.ts   # 新規
```

**Structure Decision**: 既存の `apps/web` の機能別のフォルダー(`features/diary`)に置く。サーバー(`apps/server`)・`packages/shared` は変更しない。

## Complexity Tracking

違反なし。記入なし。
