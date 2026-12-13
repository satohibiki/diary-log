# Implementation Plan: 下部ツールバーの「自分の日記」から、自分のノートをめくって読む

**Branch**: `025-my-diary-notebook-view` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/025-my-diary-notebook-view/spec.md`

## Summary

下部ツールバー(014)の左端に「自分の日記」を加え、ログイン中の本人のノート(023 の相手のページのノート、024 の見た目)を開く。新しい画面・新しい API は作らず、既存の自分の相手のページ `/users/<自分の ID>` をそのまま「自分のノート」とする。

- **入口の URL**: ツールバーの項目のリンク先を `/users/<me.handle>` にする。`me` は `RequireAuth` がサーバーの `GET /api/v1/me`(セッションから本人を決める)で得たもの。URL やクエリの値からは決めない(FR-007。research.md §1)。
- **現在の画面の表示**: `NavLink` の `end` と `caseSensitive` を付け、パスが `/users/<me.handle>` と完全に一致するときだけ `aria-current="page"` にする。「自分の日記」から開いても、自分の ID の相手のページを直接開いても同じ判定になる。`?date=` は判定に影響しない。他人の相手のページ、自分の日記の閲覧画面(`/users/<me>/diaries/:date`)、`/feed` では示さない(FR-003。research.md §2)。
- **ノートの中身**: 既存の `GET /api/v1/users/:handle/notebook` をそのまま使う。所有者は `eq(users.id, owner.id)` で1人に限られ、閲覧条件 `viewableOwnerCondition` は本人(`users.id = viewerId`)を公開設定にかかわらず含む(FR-006。research.md §3 で確認済み)。サーバーのコードは変えず、本人のノートについての結合テストを足す。
- **日記が0件のとき**: 自分の相手のページでだけ、「まだ絵日記がありません。」に日記の記入画面(`/diaries/new`)へのリンク「絵日記を書く」を添える。0件の表示は、サーバーから空の応答を受け取ったときだけ(既存の `Notebook` の分岐のまま)で、読み込みの失敗では出さない(FR-010。research.md §4)。
- **アイコン**: 新しい `NotebookIcon`(閉じたリングノート。左端にリング)を `icons.tsx` に追加する。「みんなの日記」の `BookIcon`(開いた本)と見分けられる(FR-002。research.md §5)。
- **4項目の配置**: CSS は変えない。幅 360px で1項目約 82px、拡大 200% で約 74px になり、44px 以上を保ち、ラベルは折り返して重ならない(FR-004。research.md §6)。e2e の既存の検査(014)を4項目にして確かめる。
- **依存・保存形式・API**: 追加・変更なし。ADR は不要(research.md §7)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**: 既存の React 19、react-router、Vite(Web)、Hono、drizzle-orm、Zod 4。**追加なし**

**Storage**: PostgreSQL。**DDL・保存形式の変更なし**(マイグレーションなし)。端末には何も保存しない

**Testing**:
- Vitest(サーバーの結合): 本人のノート(非公開でもすべて読める、フォロー中の人の同じ日付の日記が混ざらない)
- Vitest(jsdom): `Layout` のツールバー(4項目の順・リンク先・アイコンとラベル・現在の画面の判定)、`UserPage`(自分のノートの0件の表示と「絵日記を書く」、他人のページの0件の表示は変わらない、失敗では0件を出さない)
- Playwright(Chromium、WebKit): ツールバーから自分のノートを開く・めくる、自分の ID の URL を直接開いても同じ、他人の日記が出ない、0件から記入画面へ、キーボードだけの操作、360px・200% で重ならない、axe

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: SC-002 は 023 のノートと同じ経路・同じ API のため、023 の `npm run test:perf` と `e2e/performance.spec.ts` の結果をそのまま根拠とする(自分のノートの経路は相手のページと同一)

**Constraints**:
- 閲覧条件(`viewableOwnerCondition`・`feedOwnerCondition`)とノートの API を変えない
- 「みんなの日記」の画面、他人の相手のページのノート、024 の見た目を変えない(FR-014、FR-015)
- CSP を変えない。外部の資源・通信なし
- 日記・閲覧位置を端末のストレージとサーバーに保存しない(FR-011、FR-012)

**Scale/Scope**: Web のみの小さな変更 — `Layout.tsx`(項目の追加と現在の画面の判定)、`icons.tsx`(アイコン1つ)、`UserPage.tsx`・`Notebook.tsx`(0件の表示に操作を添える)、プライバシーの画面の説明(ツールバーの記述がある場合のみ)、テスト

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| ログイン中の本人の ID(`me.handle`) | `GET /me` の応答、ブラウザのメモリ(`RequireAuth` の state) | 既存のまま。ツールバーのリンク先を作るのにだけ使う。新しく保存しない |
| 自分のノートのページ(既存の `ListedDiary`: 日記の内容、書いた人、お気に入り、タグ、いいねの状態、件数) | 応答、ブラウザのメモリ(`Notebook` の state) | 023 と同じ。端末のストレージに書かない。画面を離れると捨てる |
| 表示中の位置(自分の ID と日記の日付) | 画面の URL(ブラウザの履歴) | 023 と同じ。サーバー・端末のストレージに保存しない |
| URL から入る値(`:handle`、`date`、`before`、`after`、`limit`) | 要求 | 023 のとおり、ブラウザとサーバーの両方で検証する(変更なし) |

新しい個人情報・新しい保存データはない(憲章 II、FR-011)。

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|---|---|
| T1 | URL・クエリ・リンク先の書き換えで、他人のノートが「自分の日記」として開かれる(FR-007) | 「自分の日記」のリンク先はサーバーのセッションから決まる `me.handle` だけで作る。現在の画面の判定も `me.handle` との完全一致(大文字・小文字を区別)だけで行う。他人の ID を URL に入れても、それは既存の他人の相手のページであり、閲覧条件(承認済みのフォロー・公開・ブロックなし)で守られ、「自分の日記」の項目は現在の画面として示さない |
| T2 | 自分のノートの応答に、フォロー中の人の日記(同じ日付を含む)が混ざる(FR-006、FR-007、SC-005) | API は所有者を `eq(users.id, owner.id)` で1人に絞る(既存)。結合テストで、フォロー中の人が同じ日付に書いていても本人の日記だけが返ることを確かめる |
| T3 | 非公開の本人が自分の日記を読めない、または本人の非公開の日記が他人に見える | `viewableOwnerCondition` の本人の分岐(`users.id = viewerId`)は公開設定を見ない(既存)。他人には公開・承認済みのフォローが必要(既存)。どちらも変えず、本人が非公開でも読める結合テストを足す |
| T4 | 別の利用者がログインし直した後、前の利用者のノートや ID が残る | `me` は `RequireAuth` の state で、ログアウトでログイン画面(`RequireAuth` の外)へ移るとき捨てられ、次のログインで `GET /me` を読み直す。ノートの state は `key={user.handle}` で作り直される(既存)。e2e で、ログインし直した後に新しい利用者のノートが開くことを確かめる |
| T5 | セッション切れで、古いノートが表示され続ける | 既存の API クライアントの 401 の扱いのまま(ログインを求める)。新しい分岐を作らない |
| T6 | 日記の本文・タグ・ニックネームによるスクリプトの実行 | 023・024 と同じ部品(`DiaryListItem`・`DiaryCard`)を使い、文字としてだけ表示する(変更なし)。新しい `dangerouslySetInnerHTML` を作らない |
| T7 | 0件の表示が読み込みの失敗を隠す(憲章 VIII) | 0件の表示は `Notebook` が成功の応答で `items.length === 0` を受け取ったときだけ。失敗は既存の `ErrorMessage` を出す。jsdom のテストで、500 の応答で「絵日記を書く」を出さないことを確かめる |
| T8 | 日記の内容・閲覧位置がログに出る・外部へ送られる | サーバーのコードを変えない。Web に新しい送信・ログ出力を加えない。アイコンは同じ配信元のインライン SVG(既存の `Icon` 部品)で、外部から読み込まない |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | ✅ | 上の脅威と対策の表。所有者はセッションから決め、外から入る値は既存のとおり検証する。CSP・外部資源の変更なし |
| II. サーバー保存とデータの最小化 | ✅ | 新しい保存データ・個人情報なし。端末のストレージに日記を書かない(023 のまま) |
| III. プライバシー保護 | ✅ | 自分のノートは本人の日記だけ。閲覧範囲・閲覧条件を変えない。外部送信・ログ出力なし |
| IV. データの保全と可搬性 | ✅ | 保存形式・エクスポートの変更なし。取り消せない操作を加えない |
| V. TDD | ✅ | tasks.md で、各実装の前にテストのタスクを置く。014 の既存テスト(3項目の順、`[2]` の位置)の期待値は、仕様変更(本仕様 FR-001 が 014 FR-001 を置き換える)のため4項目に更新し、理由をテストのコメントに記録する。期待値の緩和はしない |
| VI. シンプルさ | ✅ | 新しい画面・ルート・API・依存を作らず、既存の相手のページを入口から開くだけ。CSS も変えない |
| VII. DRY | ✅ | ノートは 023 の `Notebook` 1つ。閲覧条件は `viewableOwnerCondition` 1か所。「自分のノートか」の判定は「`handle === me.handle`」で、ツールバー(`NavLink` の一致)と `UserPage`(0件の操作)の2か所に現れるが、どちらも `me.handle` を正として比べるだけで、規則を別々に定義しない |
| VIII. 明示的なエラー処理 | ✅ | 0件の表示は成功の応答のときだけ。失敗は既存の表示。`me` がないときは `useMe()` が例外を投げる(既存) |

**Post-design re-check**: Phase 1 の成果物(data-model.md、contracts/ui.md、quickstart.md)でも違反なし。Complexity Tracking は空。

## 判断の記録(spec の解釈と、計画で決めたこと)

| 論点 | 決定 | 根拠 |
|---|---|---|
| FR-007 持ち主の決め方と URL | 新しいルートを作らず、ツールバーのリンク先を `/users/<me.handle>` にする。`me.handle` はサーバーがセッションから返した値 | spec Clarifications「既存の自分の相手のページのノートと同じものを開く」、憲章 VI・VII。専用ルート(`/me/notebook` など)は同じ画面を2つの URL で持つことになり、位置の保持(`?date=`)・「最新のページを開く」のリンク・現在の画面の判定を二重にする(research.md §1) |
| FR-003 現在の画面 | `NavLink` に `end` と `caseSensitive` を付ける | 自分の ID の相手のページは入口が違っても同じ URL なので、URL の一致だけで両方を満たす。閲覧画面(`/users/<me>/diaries/:date`)はノートではないため `end` で除く。ID は小文字だけ(`handleSchema`)で、`/users/ALICE` はサーバーで 404 になる画面なので、大文字・小文字を区別して「自分の日記」と示さない(research.md §2) |
| FR-010 0件のときの操作 | 自分の相手のページでだけ、0件の文に「絵日記を書く」(`/diaries/new`)のリンクを添える。`Notebook` の `empty` の型を `string` から `ReactNode` にする | 他人の相手のページ(023)の0件の表示を変えない(FR-015)。「書く」はヘッダーの項目の名前と同じ行き先(`/diaries/new`)。ボタンではなくリンクにするのは、画面の移動だから(research.md §4) |
| FR-004 4項目の配置 | CSS は変えない。e2e の 360px・200% の検査を4項目で通す | 1項目の幅は 360px で約 82px、200% で約 74px。どちらも 44px 以上で、ラベルは `overflow-wrap: anywhere` で折り返す(research.md §6) |
| FR-002 アイコン | `NotebookIcon`(閉じたリングノート) | 開いた本の `BookIcon` と輪郭が違う。リングは 024 のリングノートと揃う |
| FR-009 ページの内容・いいね | 変更なし | 023 の `DiaryListItem` が、本人の日記では `canLike: false` を受けていいねの操作を出さない(既存。サーバーのテスト「shows my own notebook without likes」) |
| ノートの見出し・読み上げ名 | 変更なし(「〇〇さんのノート」) | FR-005「自分の ID の相手のページと同じ表示」。自分用の文言を足すと同じ画面で表示が分かれる |
| プライバシーの画面 | ツールバーの項目を列挙している記述がある場合だけ「自分の日記」を加える。閲覧範囲の説明は変えない | 新しいデータ・閲覧範囲はないため、説明の追加は不要。列挙が古くなることだけ防ぐ |

## 既存仕様との関係

| 既存 | 影響 |
|---|---|
| 014 下部ツールバー | 項目を4つにする(`TOOLBAR` の先頭に追加)。014 の jsdom テスト(3項目の順、「新しい反応」が3番目)と e2e の `ITEMS` を4項目に更新する(仕様変更による期待値の更新。緩和ではない) |
| 023 ノート・相手のページ | `UserPage` の0件の表示(自分のときだけ)と `Notebook` の `empty` の型を変える。それ以外の振る舞いは変えない |
| 024 リングノートの見た目 | 変更なし |
| 013・010・022・001 | 変更なし |

## Project Structure

### Documentation (this feature)

```text
specs/025-my-diary-notebook-view/
├── spec.md
├── plan.md              # このファイル
├── research.md          # Phase 0
├── data-model.md        # Phase 1(新しい保存データなし。表示上の概念だけ)
├── quickstart.md        # Phase 1
├── contracts/
│   ├── ui.md            # ツールバーの項目、現在の画面、0件の表示
│   └── api.md           # 使う既存 API(変更なし)と、確かめる性質
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/web/src/
├── components/
│   ├── Layout.tsx           # TOOLBAR の先頭に「自分の日記」。useMe() で to を作り、end・caseSensitive
│   └── icons.tsx            # NotebookIcon を追加
└── features/
    ├── social/UserPage.tsx  # 自分のページのときの empty に「絵日記を書く」
    ├── notebook/Notebook.tsx# empty: string → ReactNode
    └── legal/PrivacyPage.tsx# ツールバーの項目の列挙がある場合だけ更新

apps/web/tests/
├── app-shell.test.tsx       # 014 のツールバーのテストを4項目に。現在の画面の判定。Layout を Me の文脈で描く
├── notebook.test.tsx        # 自分のノートの0件・失敗。UserPage を Me の文脈で描く
└── helpers.ts               # Me の文脈を与えて描く補助(必要なら)

apps/server/tests/integration/
└── notebook-pages.test.ts   # 本人のノート: 非公開でも全件、フォロー中の人の日記が混ざらない

e2e/
├── toolbar.spec.ts          # ITEMS を4項目に(360px・200%・キーボード・axe)
└── my-notebook.spec.ts      # 新規: 025 の受け入れ条件
```

**Structure Decision**: 既存の Web アプリの構成のまま。新しいディレクトリ・モジュールは作らない。

## Complexity Tracking

違反なし。
