# Implementation Plan: みんなの日記一覧・ユーザー別日記一覧での「いいね」と、閲覧画面へのコメント導線

**Branch**: `012-list-likes-comments` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/012-list-likes-comments/spec.md`

## Summary

みんなの日記の一覧(`/feed`)とユーザーページ(`/users/:handle`)の各日記に、「いいね」ボタンと「この日記を開く」リンクを置く。コメントは一覧に置かず、リンクから開く閲覧画面(011)で行う(人間の回答 Q1: B)。

設計の中心は次の3点である(Spec Lead の申し送り)。

1. **「いいね」の操作は 011 の `PUT /users/:handle/diaries/:date/like` をそのまま使う。新しいエンドポイントを作らない。** これにより、
   - 毎回 `resolveViewableDiary`(011 FR-004)を通り、一覧に表示されていることを許可の根拠にしない(FR-005)。拒否は既存の 404 で、存在しない日記と区別できない。
   - 回数制限は同じ `like-toggle`(1人あたり 1分に30回)を同じキー(利用者 ID)で消費するため、一覧と閲覧画面の操作が**自動的に合算**される(011 FR-018、spec の Edge Cases)。
   - 未読の印(011 FR-014)・暗号化・退会時の削除は、同じ `insertLike` / `deleteLike` を通るので閲覧画面と同じ結果になる(FR-006、FR-009、SC-003)。
2. **一覧の応答に、閲覧者本人の状態だけを加える。** `GET /feed` と `GET /users/:handle/diaries` の各項目に `liked`(閲覧者自身が「いいね」済みか)と `canLike`(閲覧者が日記の本人でないか)の2つの真偽値だけを加える。件数・「いいね」した人・コメント・未読は返さない(FR-002、FR-004)。`liked` は、閲覧判定(`viewableOwnerCondition`)を通った同じ一覧の日記についてだけ、閲覧者の `author_tag`(011 の日記ごとの HMAC 仮名)で求める。他の利用者の「いいね」は読まない(research.md §2)。
3. **画面は共通の `DiaryList` に、表示の切り替えを加える。** `FeedPage`・`UserPage` だけが「いいね」と「この日記を開く」を有効にし、お気に入り一覧(010)・新しい反応の一覧(011)は今のまま(FR-010)。「いいね」ボタンは 011 の `LikeButton` を再利用し、どの日記に対する操作かを読み上げで分かる名前を渡せるようにする(FR-011)。

保存形式・テーブル・マイグレーション・依存関係の変更はない。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)、Hono、drizzle-orm、Zod 4
- 追加: なし(research.md §6)

**Storage**: PostgreSQL(既存)。**DDL・保存形式の変更なし**。011 の `diary_likes` を読むだけ(一覧の取得)と、既存の書き込み(`PUT …/like`)を使うだけ。端末には保存しない(状態は画面のメモリのみ)

**Testing**:
- Vitest(サーバーの結合): 一覧の `liked`・`canLike` の値、応答のキーの集合(件数・書き手が含まれない)、他の利用者の「いいね」で `liked` が変わらないこと、本人のユーザーページで `canLike=false`、表示されない日記の状態が出ないこと、続きのページでも正しいこと、改ざんした行で失敗すること、一覧の後の関係の変化で `PUT …/like` が 404 になり存在しない日記と同じ応答であること、一覧と閲覧画面の回数制限の合算
- Vitest(jsdom): `DiaryList` の「いいね」ボタンと「この日記を開く」の表示条件・名前・切り替え・失敗時の表示・「もっと見る」での保持、お気に入り一覧・新しい反応の一覧が変わらないこと
- Playwright(Chromium、WebKit): 一覧で付け外し → 閲覧画面で反映、リンクから閲覧画面でコメント、関係の終了後の拒否、360px、axe、キーボード操作

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 一覧の1ページ(最大50件)あたり、追加の DB 問い合わせは1回、HMAC は最大50回、復号は閲覧者自身の「いいね」の行(最大50行)だけ。既存の一覧の応答時間(数十 ms)を大きく変えない

**Constraints**:
- CSP・セキュリティヘッダー・`Cache-Control: no-store` を変えない(既存の `apiGuard` のまま)
- 外部への通信・新しいログ項目を加えない
- 011 の規則(権限、200文字、削除、暗号化、未読、ブロック、回数制限)を変えない(FR-009)

**Scale/Scope**: 005 により許可された端末の少数の利用者。対象の画面は2つ(`FeedPage`・`UserPage`)、変更するエンドポイントは2つ(`GET /feed`、`GET /users/:handle/diaries`)

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 新規/既存 | 扱い |
|--------|-----------|------|
| 「いいね」(011 `diary_likes`) | 既存 | 一覧の応答で、閲覧者自身の行の有無だけを `liked` として返す。書き込みは既存の `PUT …/like` だけ |
| 閲覧者が本人か(`canLike`) | 既存の情報から導出 | 日記の所有者 ID と閲覧者 ID の比較。保存しない |
| 日記・所有者の概要 | 既存 | 一覧の範囲・並び順・続きの読み込みは変えない(001 FR-033、FR-034) |

新しい個人情報・保存項目・利用履歴(一覧での表示回数など)は扱わない(憲章 II)。端末に「いいね」の状態を保存しない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 検証 |
|---|------|------|------|
| T1 | 一覧の応答から、他の利用者の「いいね」(誰が・何件)が漏れる | 各項目に加えるのは `liked`・`canLike` の真偽値だけ。`liked` は閲覧者の `author_tag` に一致する行だけを読んで求め、他人の行は問い合わせの対象にしない(research.md §2) | 項目のキーの集合を厳密に検査。他のフォロワーが「いいね」しても閲覧者の `liked` が `false` のまま |
| T2 | 一覧に表示されていたことを根拠に、閲覧できなくなった日記へ「いいね」できる(憲章 III) | 操作は既存の `PUT …/like` だけで、毎回 `resolveViewableDiary` を最初に通す。キャッシュしない | 一覧の取得後に非公開化・フォロー解除・フォロワー削除・ブロック・日記の削除 → 応答が存在しない日記と状態コード・本文・ヘッダーで同じ 404 |
| T3 | 閲覧できない日記の `liked` が一覧の応答に現れる | `liked` は、同じトランザクションで `viewableOwnerCondition` を通した一覧の日記 ID についてだけ求める。それ以外の日記 ID を受け取る入力を作らない | 非公開・未承認・ブロックの相手の日記が、項目にも `liked` にも現れない |
| T4 | 一覧の入口が増えたことで、短時間の大量操作の制限を迂回する(011 FR-018) | 新しいエンドポイントを作らず、同じ `like-toggle` の制限(同じ名前・同じキー)を通す | 閲覧画面と一覧の操作を混ぜて 31 回目が 429 |
| T5 | 一覧の表示で未読を既読にしてしまう・未読が一覧に漏れる | 一覧は既読化の API を呼ばない。応答に `unread` を含めない | 一覧を表示しても本人の未読の印が残る(E2E)。応答のキーの検査 |
| T6 | ニックネームを含む読み上げ用の名前によるスクリプトの実行(憲章 I) | React のテキスト・属性としてだけ渡す(`dangerouslySetInnerHTML` を使わない) | 既存の XSS の方針のまま。`<script>` を含むニックネームで属性に文字として入ることを単体テストで確認 |
| T7 | 改ざんされた「いいね」の行で、誤った `liked` を返す | 一致した行を既存の `readLike` で復号し、`author_tag` と中身の利用者 ID の一致を検査する。不一致は既存の `invalidStored()` で失敗(憲章 VIII。011 と同じ) | 行の `author_tag` を書き換えた状態で一覧が 500 |
| T8 | 一覧の操作の失敗を成功のように見せる(憲章 VIII) | `LikeButton` は楽観的な更新をせず、成功の応答を受けてから表示を変える(011 のまま)。失敗は `ErrorMessage` で示し、表示は操作前のまま | 404・429・500・切断で `aria-pressed` が変わらず、エラーが表示される |
| T9 | ログに対象の日記が残る(011 FR-021) | 新しいログを加えない。`PUT …/like` のログは既存どおりルートのパターン | 既存の log-safety のテストがそのまま通る |
| T10 | CSRF による「いいね」 | 既存の `apiGuard`(Origin の検証・Content-Type の制限)をそのまま通る | 既存のテスト |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|------|------|------|
| I. セキュリティ最優先 | ✅ | 上の「扱うデータ・想定される脅威・対策」。操作の許可は既存の `resolveViewableDiary` だけで行い、一覧の表示を根拠にしない |
| II. サーバー保存とデータの最小化 | ✅ | 新しい保存項目・個人情報なし。一覧で返すのは本人の真偽値2つだけ。端末に保存しない |
| III. プライバシー保護 | ✅ | 他人の「いいね」・件数・コメント・未読を一覧に出さない。閲覧できない日記の状態を出さない。外部送信・新しいログなし |
| IV. データの保全と可搬性 | ✅ | 保存形式・エクスポートを変えない。「いいね」は取り消せる操作で確認不要(011 FR-002) |
| V. TDD | ✅ | tasks.md で各実装の前にテストのタスクを置く。既存テストの期待値の変更は理由を tasks.md に記録する |
| VI. シンプルさ | ✅ | 新しいエンドポイント・依存・設定項目なし。既存の `PUT …/like`・`LikeButton`・`DiaryList` を使う |
| VII. DRY | ✅ | 「いいね」の操作・権限・回数制限・保存は 011 の1箇所のまま。閲覧者の `liked` の判定は `reactions/repository.ts` に1つの関数として置き、011 の `GET …/likes` の `liked` と同じ仮名(`authorTag`)で求める |
| VIII. 明示的なエラー処理 | ✅ | 失敗は表示し、成功に見せない。改ざんは失敗にする |
| Web プラットフォーム要件 | ✅ | キーボード操作、読み上げで対象の日記が分かる名前、360px で横スクロールなし |

**ADR**: 新しい ADR は作らない。保存形式・依存・セキュリティ方針の新しい決定はなく、ADR-0013(011)の決定(日記ごとの仮名、閲覧判定、回数制限)をそのまま適用するため。一覧の応答に閲覧者自身の状態を加える判断は research.md §1〜§2 に記録する。

**Phase 1 後の再確認**: data-model.md・contracts/ の設計でも違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/012-list-likes-comments/
├── plan.md              # この計画
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # 一覧の応答の差分
│   └── ui.md            # DiaryList の差分
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
packages/shared/src/
└── api.ts                       # ListedDiary・ListedDiaryPage の型を追加

apps/server/src/
├── reactions/repository.ts      # likedDiaryIds(閲覧者自身の「いいね」がある日記 ID)を追加
└── social/feed.ts               # 一覧の各項目に liked・canLike を加える(同じトランザクションで読む)

apps/server/tests/integration/
└── list-likes.test.ts           # 新規: 一覧の状態・境界・回数制限の合算

apps/web/src/features/
├── reactions/LikeButton.tsx     # 読み上げ用の名前(label)を任意で受け取る
├── social/DiaryList.tsx         # likes を有効にしたとき「いいね」を表示。項目の状態を更新
├── social/FeedPage.tsx          # likes・linkToView を有効にする
└── social/UserPage.tsx          # 同上

apps/web/tests/
├── like-button.test.tsx         # label のテストを追加
└── social.test.tsx              # 一覧の「いいね」・リンクのテストを追加(既存の期待値の変更あり)

e2e/
└── list-likes.spec.ts           # 新規: 主要な流れ・360px・axe・キーボード
```

**Structure Decision**: 既存の npm workspaces の構成(`apps/web`、`apps/server`、`packages/shared`)にそのまま追加する。新しいディレクトリは作らない。

## Complexity Tracking

> 違反なし。
