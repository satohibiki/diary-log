# Implementation Plan: 「みんなの日記」アイコンを加えて7つにそろえ、「いいね」「コメント」「みんなの日記」を別ページにする

**Branch**: `042-diary-icon-pages` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/042-diary-icon-pages/spec.md`

## Summary

本人の日記のアイコンの列を、自分のノートと閲覧画面の両方で同じ7つ(いいね・コメント・みんなの日記・お気に入り・編集・削除・共有)にする。「いいね」「コメント」「みんなの日記」は日記(日付)ごとの別ページにし、閲覧画面から欄を取り除く。他人の日記は「いいね」とコメントの2つ、自分の日記がない日付は「この日の日記を書く」と「みんなの日記」のアイコンだけにする。

- **URL**: `/users/:handle/diaries/:date/likes`・`/comments`・`/friends`(research.md §1)。
- **列の部品**: 既存の `CardReactions` をすべての画面の列にする。本人の日記の後ろの5つは新しい `OwnDiaryIcons`(`FriendsDiariesLink` + 既存の `OwnDiaryActions`)にまとめ、本人の日記のときだけ渡す。`withTarget`・`current` を加える(research.md §3、§5)。
- **「いいね」**: 新しい `LikeLink`(「いいね」のページへのリンク)。付けられない日記は `♡ N` 全体がリンク、付けられる日記は `♡` のボタン(`LikeButton`)と件数のリンクに分ける。`LikeCount` は削除(research.md §4)。
- **ページ**: 共通の枠 `DiarySubpage`(戻るリンク・見出し・列)に、`LikesPanel` / `CommentsPanel` / `FriendsDiaries` を入れる。`ReactionsPanel` は2つに分けて削除する(research.md §6、§9、§10)。
- **未読**: 既読の処理を `useMarkReactionsRead` に切り出し、各ページで表示した反応の ID だけを送る。閲覧画面は既読の要求を出さない(research.md §6)。
- **サーバー**: `GET /users/:handle/diaries/:date` の応答に `likeCount`・`commentCount`・`liked`・`canLike` を加える(一覧と同じ `toListedItems`)。これ以外のサーバー・DDL・保存形式・依存の変更なし。提供場所の追加を ADR-0027 に記録する(research.md §2)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(データルーター、`Link`)、Vite 8(Web)。Hono・Drizzle(サーバー。変更は1つのルートだけ)
- 追加: なし(research.md §14)

**Storage**: 変更なし(data-model.md §1)

**Testing**:
- Vitest(サーバー、統合): 変更 `GET /users/:handle/diaries/:date` の件数・`liked`・`canLike`(本人・フォロワー・ブロック・閲覧不可で 404)。既存の権限のテストは変えずに通す
- Vitest(jsdom、Web): 新規 `like-link.test.tsx`、`own-diary-icons.test.tsx`、`diary-subpage.test.tsx`、`likes-page.test.tsx`、`comments-page.test.tsx`、`friends-page.test.tsx`、`use-mark-reactions-read.test.tsx`。変更 `diary-view.test.tsx`・`card-reactions.test.tsx`・`notebook.test.tsx` ほか(research.md §15 の E1〜E4)
- Playwright: 新規 `e2e/diary-icon-pages.spec.ts`(US1〜US8)。変更は research.md §15 の E5〜E10

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 閲覧画面の要求は 3 → 1(日記だけ。「いいね」・コメントの一覧は各ページへ移る)。日記1件の件数の計算は ADR-0019 で計測済みの一覧1ページの範囲に収まる(research.md §14)

**Constraints**:
- CSP を変えない。外部の資源・通信なし。アイコンは既存のインライン SVG(`BookIcon`)。`style` 属性・インラインのスクリプトを増やさない(FR-022)
- 新しく保存・送信するデータなし。閲覧履歴・アイコンの操作を記録しない(FR-023)
- 4つの操作(032・039)の名前・見た目・振る舞いを変えない(FR-004)
- 押せる範囲 44px 以上、360px 幅・文字拡大 200% で横スクロールなし、重ならない(FR-005・FR-006)
- 011 の権限・文字数・回数制限・ブロックの規則、013 の範囲を変えない

**Scale/Scope**: 新規 Web 部品 8(`diaryPath`、`LikeLink`、`FriendsDiariesLink`、`OwnDiaryIcons`、`DiarySubpage`、`LikesPanel`、`CommentsPanel`、`useMarkReactionsRead`)とページ 3(`DiaryLikesPage`、`DiaryCommentsPage`、`DayFriendsPage`)。変更 `DiaryView`・`CardReactions`・`LikeButton`・`CommentLink`・`FriendsDiaries`・`Notebook`・`routes.tsx`・`styles.css`・`packages/shared`(型)・`apps/server/src/diaries/routes.ts`。削除 `ReactionsPanel`・`LikeCount`

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 日記1件(`ListedDiary`: 本文・画像の URL・タグ・お気に入り + 件数・`liked`・`canLike`) | `GET /users/:handle/diaries/:date`(**件数などを追加**) | 閲覧判定(`resolveViewableDiary`)を通った日記だけ返す。件数は、同じ閲覧者がカード・各一覧で得られる値と同じ(ADR-0027) |
| 「いいね」の一覧(ニックネーム・アバターの URL・`isMe`) | `GET …/likes`(011、既存) | 「いいね」のページだけで読む。ハンドル・メールアドレスを含まない(011 FR-020) |
| コメント(本文・書き手のニックネーム・`canDelete`) | `GET/POST/DELETE …/comments`(011、既存) | コメントのページだけで読み書きする。本文はテキストとしてだけ描画する(`dangerouslySetInnerHTML` を使わない。既存) |
| その日付のみんなの日記 | `GET /feed?date=`(013、既存) | みんなの日記のページで、本人のときだけ読む。サーバーはセッションの本人のフォロー先だけを返す |
| 既読にする反応の ID | `POST /me/diaries/:date/reactions/read`(011、既存) | 各ページで表示した反応の ID だけを送る |
| URL の `:handle`・`:date` | ブラウザーの URL(外部から入る値) | サーバーで検証(`handleSchema`・`diaryDateSchema`)。みんなの日記のページはクライアントでも `diaryDateSchema` と本人かを確かめてから要求する |
| 入力中のコメント | メモリ(`CommentSection` の state) | 今のまま。端末に保存しない |

新しく保存するデータ・個人情報はない(憲章 II)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **URL を直接開いて、閲覧を許されていない日記の「いいね」・コメント・件数を見る**(ページが別の URL になるため) | 各ページの日記・一覧の取得はすべてサーバーの `resolveViewableDiary` を通る(既存の1か所)。形式の不正・利用者なし・閲覧不可・日記なしを同じ 404 にする。クライアントは 404 で見出し・列・中身を出さない | 既存のサーバーの `reactions-access` を変えずに通す。統合テスト(件数付きの `GET` が閲覧不可で 404、応答に件数を含まない)。E2E US8-2(SC-005) |
| T2 | **他人の「みんなの日記」のページを開いて、その人のフォロー先・フォロー関係を知る** | `GET /feed` は他人を指定する入力を持たず、常にセッションの本人のフォロー先だけを返す(既存)。クライアントは `:handle` が本人でない URL で要求を出さず、存在の有無に関係なく同じ「見つかりません」を出す | `friends-page.test.tsx`(他人の handle で `/feed` を呼ばない、同じ文言)。E2E US8-1 |
| T3 | **件数の追加で、閲覧画面の応答から得られる情報が広がる**(ブロックで除いた反応の数など) | 件数は一覧と同じ `toListedItems`・`countVisibleReactions` で求める(ブロックの関係にある書き手を除く。ADR-0019 決定4)。閲覧判定の後にだけ求める。提供場所の追加を ADR-0027 に記録する | 統合テスト(ブロックの関係にある書き手の反応を数えない、カードの件数と一致) |
| T4 | **閲覧画面を開いただけで未読が消え、気付かない反応が出る**(011 監査 M1 の再発) | 閲覧画面は既読の要求を出さない。各ページは表示した反応の ID だけを送る(`useMarkReactionsRead` の1か所) | `diary-view.test.tsx`(既読の要求 0)、`use-mark-reactions-read.test.tsx`、`likes-page`・`comments-page` のテスト(送る ID)。E2E US5-2・US2-3・US3-3(SC-006) |
| T5 | **他人の日記に本人だけの操作(お気に入り・編集・削除・共有・みんなの日記)が出る** | `OwnDiaryIcons` を渡す条件を「`diary.author.handle === me.handle`」(閲覧画面・各ページ)と「`own`」(ノート)にだけ置く。`CardReactions` は `actions` がなければ何も足さない。実行の権限はサーバーの `/me/...` のまま | `diary-view.test.tsx`・`likes-page`/`comments-page` のテスト(他人の日記で0)。E2E US6-1(SC-007) |
| T6 | **コメントの本文・ニックネームによるスクリプトの実行**(表示場所が変わる) | 既存の `CommentSection`・`Author` をそのまま使い、テキストとしてだけ描画する。見出しのニックネームも React のテキストとして描画する | 既存 E2E `US2-5`(移した後も同じ確認)。`diary-subpage.test.tsx`(マークアップを含むニックネームがテキストで出る) |
| T7 | **「いいね」の付ける操作と一覧への移動の取り違え**(誤って付ける・外す) | ボタンとリンクを別の要素にし、名前を「いいね N件」「いいねを見る N件」に分ける。送信中は無効、成功の後にだけ表示を変える(011 のまま) | `like-link.test.tsx`・`card-reactions.test.tsx`。E2E US6-2・US6-3 |
| T8 | **入力中のコメントがページの移動で失われる**(アイコンで移れるようになる) | `useLeaveGuard` をそのまま使い、入力中の移動に確認を出す(011 のまま) | 既存 E2E `M2` をコメントのページで通す |
| T9 | **削除した日記の URL が履歴に残り、各ページで見えてしまう** | 削除の後は `/calendar` へ `replace`。削除済みはサーバーが 404 を返す | `own-diary-icons.test.tsx`・`likes-page.test.tsx`(削除後の移動) |
| T10 | アイコン・フォントを外部から読み込む | 既存のインライン SVG(`BookIcon`)を使う。CSP を変えない | 既存の CSP の E2E・`security-headers` |
| T11 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |
| T12 | ページの閲覧・アイコンの操作の記録によるプライバシーの低下 | 記録しない。ログ・アナリティクス・送信を足さない | コードレビュー(`log-safety` の既存テストを通す) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。権限の判定はサーバーの既存の1か所(T1・T2)。URL の値はサーバーで検証し、みんなの日記のページはクライアントでも検証(research.md §11)。CSP を変えない。件数の提供場所の追加は ADR-0027 に記録(T3) |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・個人情報を増やさない。DDL・保存形式の変更なし。閲覧履歴を記録しない。端末に日記を保持しない |
| III. プライバシー保護 | PASS | 他人に見える範囲は変わらない(件数はカードと同じ値、いいねした人の一覧は閲覧画面の欄と同じ範囲)。みんなの日記は本人だけ(T2)。外部送信なし。アイコンは同じ配信元 |
| IV. データの保全と可搬性 | PASS | 削除前の確認は変えない(`OwnDiaryActions`・`CommentSection` を共有)。入力中のコメントの保護は変えない(T8)。保存形式・エクスポートは変えない |
| V. テスト駆動開発 | PASS | tasks.md で各実装の前にテストを置く。既存テストの変更は research.md §15(E1〜E12)に理由とともに記録し、同じ確認を新しいページへ移す。削除・無効化・期待値の緩和はしない |
| VI. シンプルさ | PASS | 新しい依存・設定・サーバーのエンドポイントを作らない。既存の部品(`CardReactions`・`OwnDiaryActions`・`CommentSection`・`FriendsDiaries`・`DiaryList`)と既存の CSS(`.icon-link[aria-current]`)を再利用する。みんなの日記の有無を確かめる要求を足さない(research.md §8) |
| VII. DRY | PASS | 列は `CardReactions` の1つ、本人の後ろの5つは `OwnDiaryIcons` の1つ、既読は `useMarkReactionsRead` の1つ、ページの枠は `DiarySubpage` の1つ。件数の数え方はサーバーの既存の1つの関数 |
| VIII. 明示的なエラー処理 | PASS | 各ページの読み込みの失敗は「まだありません」と示さず、失敗と再読み込みを出す(FR-015。`ReactionsPanel` の扱いを移す)。件数の読み直しの失敗も表示する(research.md §7)。既読の失敗は今と同じく表示する |
| Web プラットフォーム要件 | PASS | 7つのアイコン・各ページはキーボードで操作でき、名前と「今のページ」が読み上げで分かり、360px で横スクロールなし(FR-005・FR-006) |

**Post-design re-check**(Phase 1 の後): 違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/042-diary-icon-pages/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # Phase 1(GET /users/:handle/diaries/:date の応答の変更)
│   └── ui.md            # Phase 1(ルート・部品・各画面の約束)
└── tasks.md             # Phase 2(/speckit-tasks)

docs/adr/
└── 0027-reaction-counts-on-diary-view.md   # ADR-0019 決定2の置き換え
```

### Source Code (repository root)

```text
packages/shared/src/
└── api.ts                               # 変更: ListedDiary のコメントに、GET /users/:handle/diaries/:date の応答でもあることを書く(型の形は変えない)

apps/server/src/diaries/
└── routes.ts                            # 変更: GET /users/:handle/diaries/:date が toListedItems で件数などを返す

apps/web/src/
├── routes.tsx                           # 変更: 3つのルートを追加
├── features/
│   ├── diary/
│   │   ├── DiaryView.tsx                # 変更: 列(7 / 2 / みんなの日記だけ)、欄を取り除く
│   │   ├── diary-path.ts                # 新規: 閲覧画面と3つのページの URL を組み立てる(1か所)
│   │   ├── OwnDiaryIcons.tsx            # 新規: FriendsDiariesLink + OwnDiaryActions
│   │   ├── DiarySubpage.tsx             # 新規: 戻るリンク・見出し・列の枠、日記の読み込み(useViewedDiary)
│   │   ├── DiaryLikesPage.tsx           # 新規: /users/:handle/diaries/:date/likes
│   │   ├── DiaryCommentsPage.tsx        # 新規: /users/:handle/diaries/:date/comments
│   │   └── DayFriendsPage.tsx           # 新規: /users/:handle/diaries/:date/friends
│   ├── reactions/
│   │   ├── CardReactions.tsx            # 変更: LikeLink、withTarget、current
│   │   ├── LikeLink.tsx                 # 新規
│   │   ├── LikeButton.tsx               # 変更: 見える内容は記号だけ
│   │   ├── CommentLink.tsx              # 変更: 移動先をコメントのページに、current
│   │   ├── LikesPanel.tsx               # 新規: ReactionsPanel の「いいね」の部分
│   │   ├── CommentsPanel.tsx            # 新規: ReactionsPanel のコメントの部分
│   │   ├── use-mark-reactions-read.ts   # 新規: 既読の処理
│   │   ├── ReactionsPanel.tsx           # 削除
│   │   └── LikeCount.tsx                # 削除
│   ├── social/
│   │   ├── FriendsDiaries.tsx           # 変更: <h2> を外す
│   │   └── FriendsDiariesLink.tsx       # 新規: 「みんなの日記を見る」アイコン
│   ├── notebook/
│   │   └── Notebook.tsx                 # 変更: OwnDiaryIcons を渡す
│   └── legal/
│       └── PrivacyPage.tsx              # 変更: コメント・「いいね」を見る場所の説明(research.md §15 E12)
└── styles.css                           # 変更: 列の 7 要素の折り返し、LikeLink の .icon-link

apps/web/tests/                          # 新規・変更は Technical Context › Testing
apps/server/tests/integration/           # 変更: 日記1件の GET の件数
e2e/
└── diary-icon-pages.spec.ts             # 新規
```

**Structure Decision**: 既存の `apps/web` の機能別フォルダーに合わせる。3つのページは日記の閲覧の一部として `features/diary` に、反応の中身は `features/reactions` に、みんなの日記のリンクは `features/social` に置く。サーバーは既存のルートの応答だけを変える。

## 既存テストの変更

research.md §15 のとおり(E1〜E12)。仕様の変更(FR-001・FR-008〜FR-010・FR-017・FR-018・FR-024・FR-025)により、閲覧画面で行っていた確認を各ページへ移し、移動先・見える内容・アイコンの数の期待値を置き換える。権限・規則・範囲の確認は変えずに残す。実装中に追加の変更が出たら、E13 以降として理由とともに research.md §15 に追記する。

## Complexity Tracking

違反なし。
