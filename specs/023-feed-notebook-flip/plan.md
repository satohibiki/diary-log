# Implementation Plan: みんなの日記を、人ごとのノートとしてページをめくって読む

**Branch**: `023-feed-notebook-flip` | **Date**: 2026-12-12 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/023-feed-notebook-flip/spec.md`

## Summary

みんなの日記(`/feed`)を、全員の日記を混ぜた一覧から、フォロー中の人ごとのノートの表紙の一覧に置き換える。表紙を選ぶと相手のページ(`/users/:handle`)が開き、その人の日記を1ページずつ、ボタン・矢印キー・スワイプでめくって読める。めくるときは紙がめくれる動きを表示し、動きを減らす設定では動きを省く。

- **表紙の取得**: `GET /api/v1/feed/notebooks`(新規)。範囲は既存の `feedOwnerCondition` で、各項目は `{ author, latestDate }` だけ。件数・日付の一覧を返さない。最新の日付は `diary_date` の一意インデックスから人ごとに1行だけ読む(research.md §1・§2)。
- **ページの取得**: `GET /api/v1/users/:handle/notebook`(新規)。指定なし・`date`・`before`・`after` で、日付を境界に最大 `limit` 件(既定 10、最大 50)を古い順に返し、`hasOlder`・`hasNewer` を添える。3650 件あっても1回に読むのは数十行(research.md §3、§5)。
- **既存の取得手段**: `GET /feed?date=`(日付の画面の欄、013)・カレンダーの印・`GET /users/:handle/diaries` は変えない(research.md §4、FR-022)。
- **URL**: `/users/:handle?date=YYYY-MM-DD`。めくるたびに `replace`。ブラウザとサーバーの両方で検証し、不正・閲覧できない・存在しないを同じ 404 と同じ表示にする(research.md §7、FR-016、FR-017)。
- **画面**: `FeedPage` を表紙の一覧に、`UserPage` の一覧を `Notebook`(新規)に置き換える。ページの内容は `DiaryList` から切り出す `DiaryListItem` を共有する(research.md §11)。
- **めくる動き**: CSS の 3D 変形とキーフレーム。出ていくページの DOM をそのまま回転させる。途中の操作で打ち切る。`prefers-reduced-motion` では動かさない。依存の追加なし(research.md §8、§14)。
- **保持**: 読み込んだ日記は部品の state だけ。端末のストレージ・サーバーに位置を保存しない(research.md §5、FR-015、FR-018)。
- **ADR**: ADR-0022(`docs/adr/0022-notebook-pages.md`、計画で作成)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)、Hono、drizzle-orm、Zod 4
- 追加: なし(research.md §14)

**Storage**: PostgreSQL。**DDL・保存形式の変更なし**(マイグレーションなし)。既存の一意インデックス `diaries_user_date_unique (user_id, diary_date)` を使う。端末には何も保存しない

**Testing**:
- Vitest(サーバーの結合): 表紙(範囲・並び・同じ日付・項目のキー・カーソル・検証)、ページ(各読み方・境界・`hasOlder`/`hasNewer`・いいねと件数・404 の同一性・422)、ログ(`date` が出ない)、セキュリティヘッダー(`no-store`)
- Vitest(jsdom): `notebook-state`(状態の移り変わり)、`input`(キーとスワイプの判定)、`Notebook`(ボタン・キー・スワイプ・端・仮のページ・読み上げ・動き・動きを減らす設定・いいね・URL)、`FeedPage`(表紙)、`UserPage`
- Playwright(Chromium、WebKit): 表紙からノート、めくる(ボタン・キー・タッチ)、動きを減らす設定、URL・再読み込み・「戻る」、閲覧できない URL、360px、axe、端末のストレージに日記がない
- 性能: `npm run test:perf`(3650 件の人のノートの各読み方)と `e2e/performance.spec.ts`(SC-002)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: SC-002 — 3650 件の人のノートで、最初のページまで 2 秒以内、めくって隣のページまで(動きを除き)1 秒以内。API の各読み方は 3650 件で 500 ms 以内を目標とする(research.md §13)

**Constraints**:
- 閲覧条件(`viewableOwnerCondition`・`feedOwnerCondition`)を変えない・再定義しない
- CSP を変えない。外部の資源・通信なし(FR-021)
- 日記・表示中の位置を端末のストレージとサーバーに保存しない(FR-015、FR-018)
- 日付の画面の「みんなの日記」の欄とカレンダーの印を変えない(FR-022)
- 各ページの見た目(`.diary-page`、002・008)を変えない

**Scale/Scope**: サーバーのモジュール1つ(`social/notebook.ts`)とエンドポイント2つ、共有の型3つ、Web の部品(`Notebook`、`DiaryListItem`)と純粋なモジュール2つ(`notebook-state.ts`、`input.ts`)、画面2つ(`FeedPage`、`UserPage`)の変更、スタイル、ADR 1件

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 表紙(相手の ID・ニックネーム・プロフィール画像の有無・最新の日記の日付) | 応答、ブラウザのメモリ | 新しく保存しない。範囲は今のみんなの日記の一覧と同じ。件数・日付の一覧を含めない |
| ノートのページ(既存の `ListedDiary`: 日記の内容、書いた人、お気に入り、タグ、いいねの状態、件数) | 応答、ブラウザのメモリ(部品の state) | 既存の一覧と同じ内容。端末のストレージに書かない。画面を離れると捨てる |
| 表示中の位置(相手の ID と日記の日付) | 画面の URL(ブラウザの履歴) | サーバー・端末のストレージに保存しない。今の閲覧画面の URL と同じ性質(ADR-0022「影響」) |
| URL・クエリから入る値(`:handle`・`date`・`before`・`after`・`limit`・`cursor`) | 要求 | 信頼せず検証する |

新しい個人情報は扱わない。保存するデータは増えない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **範囲外の人(承認待ち・未申請・非公開・ブロック(双方向)・退会)の表紙・最新の日付が分かる** | 表紙の対象を既存の `feedOwnerCondition` で SQL の段階で絞る。新しい閲覧判定を書かない(research.md §1) | 結合テスト(各関係で表紙に出ない。応答が「範囲内の人だけの場合」と同じ) |
| T2 | **表紙から件数・日付の一覧・書いた時刻が分かる** | 応答の項目は `author` と `latestDate` だけ。同じ日付の順は `handle` で決め、時刻を使わない(research.md §2) | 結合テスト(項目のキーを厳密に比べる。同じ日付の順が作成の順によらない) |
| T3 | **URL の `date`・`:handle` の書き換えで、閲覧できない日記の内容・日付・存在が分かる** | サーバーで `handleSchema`・`diaryDateSchema` により検証し、閲覧条件を通った日記だけを返す。不正な値・閲覧できない・存在しないは、すべて同じ 404(状態・本文・ヘッダー)。ブラウザでも検証し、理由を区別しない同じ表示にする(research.md §7、ADR-0022) | 結合テスト(承認待ち・非公開・ブロック・存在しない日付・不正な日付 `2026-02-30`・`abc`・`../x`・長い文字列で、本文がバイト単位で同じ)、Web の単体テスト(不正な `date` で要求を送らない、404 の表示が同じ)、E2E(US4-2・US4-3) |
| T4 | 応答時間の差から、閲覧できない日記と存在しない日記を見分ける | 所有者を閲覧できない場合は日記の行を読まない。閲覧できる所有者の日記はすべて閲覧できるため、時間差から新たに分かることはない(ADR-0022「残るリスク」) | 設計(所有者の判定が日記の取得より先であることをコードで確認) |
| T5 | 不正なクエリ(巨大な `limit`、壊れたカーソル、複数の指定、同じキーの重複)による誤動作・負荷 | Zod で検証し 422。`limit` は最大 50。`date`・`before`・`after` は1つまで。同じキーの重複は `queries()` で数えて 422(既存の `/feed` と同じ方法)。1回に読む行は最大 `2 × limit + 3`(research.md §3) | 結合テスト(422 のコード、`limit=51`、壊れたカーソル、重複) |
| T6 | **読み込んだ日記が端末に残る**(Web Storage・IndexedDB・Cache Storage・HTTP キャッシュ・`history.state`) | 部品の state だけに持つ。`history.state` に入れない(URL は日付だけ)。API の応答・画像は既存の `Cache-Control: no-store`(research.md §5) | `security-headers.test.ts`(新しい2つのエンドポイントの `no-store`)、E2E(閲覧後に Storage・IndexedDB・Cache Storage に日記の内容がない) |
| T7 | 閲覧した位置がサーバーに記録される | 位置を保存する API を作らない。ロガーはクエリを除いたパスだけを出す(既存) | `log-safety.test.ts`(`date`・`before`・`after` の値がログにない) |
| T8 | 日記の内容・ニックネームによるスクリプトの実行(XSS) | React の文字列として描画し、`dangerouslySetInnerHTML` を使わない。ページの内容は既存の `DiaryCard` をそのまま使う | Web の単体テスト(`<script>` を含むニックネーム・本文が文字として出る) |
| T9 | 取り消し(非公開・フォロー解除・ブロック・削除・退会)の後も、新しく読み込むページが見える | 要求ごとに閲覧条件を評価し、サーバーにも端末にもキャッシュしない。読み込みの 404 は仮のページで「閲覧できなくなった可能性」を示す(research.md §6、001 FR-036) | 結合テスト(取り消しの直後の `before`/`after`/`date` が 404)、Web の単体テスト、E2E |
| T10 | 外部の資源・通信による日記の内容の流出 | めくる動き・表紙はビルドに含めた CSS とスクリプトだけ。書体・画像は既存のもの。CSP を変えない(FR-021) | 既存の CSP のテスト、E2E(外部への要求がない) |
| T11 | めくれる紙(出ていくページ)が読み上げ・フォーカスの対象に残り、別の日記を操作してしまう | めくれる紙は `aria-hidden` と `inert`。動きの終わりと次の操作で取り除く(research.md §8) | Web の単体テスト(紙の中のボタンにフォーカスできない)、axe |
| T12 | CSRF | 追加するのは `GET` だけで、状態を変えない。いいねは既存の `apiGuard` を通る | 既存のテスト |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。URL・クエリから入る値をサーバーとブラウザで検証する(T3、T5)。閲覧できない日記と存在しない日記を区別できない(T3)。CSP・依存関係を変えない |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・個人情報を増やさない。表紙は件数・日付の一覧を返さない。読み込んだ日記を端末に保持しない(T6)。位置をサーバーに保存しない(T7) |
| III. プライバシー保護 | PASS | 範囲は既存の `feedOwnerCondition`・`viewableOwnerCondition` のままで広げない(T1)。外部送信・トラッキングなし。資源は同じ配信元(T10)。ログに日記の内容・位置を出さない(T7) |
| IV. データの保全と可搬性 | PASS(該当少) | 保存形式・エクスポートを変えない。入力中の内容を扱う画面を変えない |
| V. TDD | PASS | tasks.md で、各実装タスクの前に失敗するテストのタスクを置く。画面の変更に伴う既存テストの変更は、理由を tasks.md に記録し、期待値を緩めない。見た目のみ(CSS の動き・表紙のデザイン)は TDD の対象外 |
| VI. KISS・YAGNI | PASS | 依存・DDL・キャッシュなし。めくる動きは CSS。見開き・しおり・読んだ位置の保存・効果音は作らない。読み込んだ範囲を捨てる仕組みも作らない(research.md §5)。新しいエンドポイントは、既存の一覧では満たせない読み方(新しい側へ読む、人ごとの最新の日付)のためだけ(research.md §1、§3) |
| VII. DRY | PASS | 範囲は `feedOwnerCondition`・`viewableOwnerCondition` の1箇所。項目の組み立ては `toListedItems`、日付の検証は `diaryDateSchema`、ページの内容は `DiaryListItem`(`DiaryList` から切り出して共有)、書き手のアイコンは `AuthorIcon`。カーソルの符号化はノートの表紙用に `cursor.ts` の方式に合わせる |
| VIII. 明示的なエラー処理 | PASS | 読み込みの失敗・404 を、端や「日記がない」として見せない(research.md §6)。件数が整数でない応答は失敗にする(既存と同じ)。表紙の失敗で0冊の文を出さない。フォールバックは spec に定めたもの(動きを減らす設定で動きを省く、FR-010)だけ |
| Web プラットフォーム要件 | PASS | めくる操作はキーボード(←/→)でも行え、表紙はリンク(SC-003)。端と切り替えを読み上げる(FR-009、FR-011a)。360px で横スクロールなし(SC-004)。接続がないときは仮のページで失敗と再試行を示し、表示中のページを消さない(FR-014) |
| 開発ワークフロー(ADR) | PASS | API の新設・404 の同一性・URL の扱い(セキュリティに関わる判断)を ADR-0022 に記録した。実行時依存の追加はないため、依存の ADR は不要。保存形式の変更がないため、既存データの移行の確認は不要(既存データで表紙・ノートが開けることは quickstart.md §2 で確認する) |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec の解釈と、計画で決めたこと)

- **表紙の同じ日付の順**: ID(`handle`)の昇順。書いた時刻を使わない(research.md §2)。
- **表紙のページ分け**: 20 冊ずつ、「もっと見る」(spec に定めがない。今の一覧と同じ操作)。
- **読み込みの単位**: 開くとき 10 件(`date` 指定は前後 10 件ずつ)、端から 3 ページ以内で 20 件を先読み(research.md §5)。
- **読み込み中にめくったとき**(spec の Edge Cases で計画に任せた): 読み込んだ範囲の外の位置に「仮のページ」を出し、読み込み中・失敗・閲覧できなくなったことをその位置に示す。仮のページから同じ向きにはめくれない(「読み込み中はめくれないことを示す」を採る。research.md §6)。
- **URL の形**: `/users/:handle?date=`、履歴は `replace`(research.md §7)。
- **めくる動き**: CSS の 3D 変形、約 400 ms、出ていくページを回転(research.md §8)。具体的な影・速さは実装の見た目の調整に任せる(spec の Assumptions)。
- **矢印キーを受ける範囲**: `body`・ノートの領域・ノートのめくるボタンにフォーカスがあるときだけ(research.md §9)。
- **既存のエンドポイント**: 変えない。画面から使わなくなる `GET /feed`(指定なし)と `GET /users/:handle/diaries` も残す(research.md §4、ADR-0022 決定7)。

## 既存仕様との関係

| 仕様 | 関係 |
|---|---|
| 001 FR-033(みんなの日記の一覧) | 本仕様の FR-001・FR-001a で置き換える。`GET /feed` の API は残す(画面は使わない) |
| 001 FR-034・FR-035(相手のページ・閲覧条件) | 見出しと閲覧できないときの表示は変えない。日記の一覧の部分をノートに置き換える。閲覧条件は変えない |
| 001 FR-036(取り消しの 5 秒以内の反映) | ノートの新しい読み込みに適用する。要求ごとに評価するため満たす |
| 013(日付の画面の欄・カレンダーの印) | 変えない。`FriendsDiaries` は `DiaryList` と `GET /feed?date=` を使い続ける。`DiaryList` の切り出し(`DiaryListItem`)は振る舞いを変えないリファクタリングで、既存のテストで確かめる |
| 002・008(ページの見た目) | `DiaryCard` と `.diary-page` をそのまま使う。めくる動きはページの外側(`.notebook__stage`・`.notebook__leaf`)のスタイルだけ |
| 010・011・012・020・021・022(星・反応・件数・アイコン・タグ) | `DiaryListItem` で今の一覧と同じ表示を保つ |

## Project Structure

### Documentation (this feature)

```text
specs/023-feed-notebook-flip/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 表紙・ページのまとまり・画面の状態
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   ├── api.md           # Phase 1: GET /feed/notebooks、GET /users/:handle/notebook
│   └── ui.md            # Phase 1: 表紙の画面、相手のページ、Notebook
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
packages/shared/
└── src/api.ts                               # NotebookCover・NotebookCoverPage・NotebookSlice を追加

apps/server/
├── src/social/notebook.ts                   # 新規: GET /feed/notebooks、GET /users/:handle/notebook
├── src/social/feed.ts                       # 変更なし(feedOwnerCondition・toListedItems を notebook.ts から使う)
├── src/app.ts                               # notebookRoutes の登録
└── tests/
    ├── integration/notebook-covers.test.ts  # 新規: 表紙の範囲・並び・項目・カーソル・検証
    ├── integration/notebook-pages.test.ts   # 新規: ページの各読み方・境界・404 の同一性・422・取り消し
    ├── integration/log-safety.test.ts       # 追記: ノートの日付がログに出ない
    ├── integration/security-headers.test.ts # 追記: 新しいエンドポイントの no-store
    └── perf/notebook.perf.test.ts           # 新規: 3650 件の計測(npm run test:perf)

apps/web/
├── src/
│   ├── features/notebook/Notebook.tsx       # 新規: ノート(めくる操作・動き・読み込み・URL)
│   ├── features/notebook/notebook-state.ts  # 新規: 状態の移り変わり(純粋な関数)
│   ├── features/notebook/input.ts           # 新規: flipForKey・classifySwipe(純粋な関数)
│   ├── features/social/DiaryListItem.tsx    # 新規: DiaryList から切り出した1件の表示
│   ├── features/social/DiaryList.tsx        # DiaryListItem を使う(振る舞いは変えない)
│   ├── features/social/FeedPage.tsx         # 表紙の一覧
│   ├── features/social/UserPage.tsx         # DiaryList を Notebook に置き換え
│   └── styles.css                           # 表紙・ノート・めくる動き・動きを減らす設定
└── tests/
    ├── notebook-state.test.ts               # 新規
    ├── notebook-input.test.ts               # 新規
    ├── notebook.test.tsx                    # 新規: Notebook と UserPage
    ├── notebook-covers.test.tsx             # 新規: FeedPage の表紙
    └── social.test.tsx                      # FeedPage・UserPage の一覧の前提のテストを移す・直す(tasks.md に理由)

e2e/
├── notebook.spec.ts                         # 新規
├── performance.spec.ts                      # 追記: SC-002
├── accessibility.spec.ts                    # 追記: 表紙の画面とノート
└── social.spec.ts / diary-card-reactions.spec.ts / list-likes.spec.ts / diary-author-icon.spec.ts
                                             # /feed の一覧を前提にした手順を、表紙→ノートに直す(tasks.md に理由)

docs/adr/0022-notebook-pages.md              # 新規(計画で作成済み)
```

**Structure Decision**: 既存の npm workspaces の構成を変えない。新しい API は `apps/server/src/social/notebook.ts` にまとめ、閲覧条件と項目の組み立ては `feed.ts`・`view-policy.ts` の既存の関数を使う。画面は `features/notebook` を新設し、ページの内容は `features/social` の `DiaryListItem` を共有する。

## Complexity Tracking

違反がないため、記載なし。
