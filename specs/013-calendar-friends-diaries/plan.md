# Implementation Plan: カレンダーから「みんなの日記」を見る

**Branch**: `013-calendar-friends-diaries` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/013-calendar-friends-diaries/spec.md`

## Summary

カレンダーで、自分が書いた日をオレンジ、自分は書いていないがフォロー中の人が書いた日を黄色に近いオレンジで示し、日付を選ぶと自分の日記の下に「みんなの日記」(その日のフォロー中の人の日記)を一覧で表示する。

設計の中心は次の4点である(spec.md の申し送りへの回答)。

1. **カレンダーが返すのは、相手を区別しない日付の集合だけ。** 既存の `GET /me/diaries?month=` の応答 `CalendarMonth` に `followingDates: string[]` を加える。値は「その月に、閲覧を許可されたフォロー中の人の日記が1件以上ある日付」を重複なく古い順に並べたものだけで、書いた人・件数・日記の ID を含めない(FR-007、憲章 II)。自分の日記と同じ要求で返すため、どちらかの読み込みに失敗すればカレンダー全体を失敗として表示し、「印のないカレンダー」にならない(FR-017)。
2. **権限の確認は、みんなの日記の一覧(`GET /feed`)と同じ条件を毎回サービス側で行う。** 一覧の対象(`viewableOwnerCondition(viewer)` かつ本人以外)を `social/feed.ts` の `feedOwnerCondition(viewerId)` として1箇所に定義し、`/feed`・日付の絞り込み・カレンダーの `followingDates` のすべてがそれを使う(FR-001、FR-002、憲章 VII)。キャッシュせず要求ごとに求めるため、関係の変化は次の表示で反映される(FR-009、FR-015)。
3. **「みんなの日記」は `GET /feed?date=YYYY-MM-DD` で取得する。** 既存の一覧に日付の絞り込みだけを加え、並び順・ページ分け(20件ずつ、カーソル)・項目の形(012 の `ListedDiary`)をそのまま使う(FR-013、FR-014)。API は `:handle` を受け取らず、常にセッションの本人のフォロー先だけを返すため、他人のフォロー先を取得する経路がそもそも存在しない(FR-005)。
4. **日付の画面は、既存の自分の日記の閲覧画面(`/users/:handle/diaries/:date`)を使う。** URL の `:handle` が本人のときだけ、その下に「みんなの日記」の欄を出す。自分の日記がない(404)日は、日記の位置に「この日の日記を書く」を出す。カレンダーは、自分の日記かみんなの日記がある日はこの画面へ、どちらもない日は今までどおり記入画面へリンクする(FR-010〜FR-012)。

保存形式・テーブル・マイグレーション・依存関係の変更はない(FR-018)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)、Hono、drizzle-orm、Zod 4
- 追加: なし(research.md §8)

**Storage**: PostgreSQL(既存)。**DDL・保存形式の変更なし**。`diaries`・`users`・`follows`・`blocks` を読むだけ。端末には保存しない(画面のメモリのみ)

**Testing**:
- Vitest(サーバーの結合): `followingDates` の範囲(承認待ち・非公開・ブロック双方向・フォロー関係なし・退会・本人を含めない)、重複なし・古い順・月の境界、応答のキーの集合、関係の変化の直後の反映、`/feed?date=` の絞り込み・並び順・ページ分け・不正な日付の 422・未ログインの 401、ログに日付・相手が出ないこと
- Vitest(jsdom): カレンダーの4種類の日付(自分だけ・みんなだけ・両方・どちらもない)の見た目のクラス・印・読み上げ・リンク先、未来の日付、読み込み失敗、凡例。閲覧画面の「みんなの日記」の欄の表示条件(本人だけ)、自分の日記がない日の「この日の日記を書く」、空・失敗の表示、`DiaryList` の続きの読み込み(クエリ付きの `path`)
- Playwright(Chromium、WebKit): 主要な流れ、閲覧できない相手の日記が出ないこと、フォロワーが本人の閲覧画面を開いたときに欄が出ないこと、360px、axe、キーボード操作

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: カレンダーの要求に追加する問い合わせは1回(その月の `DISTINCT diary_date`、最大31行)。「みんなの日記」は既存の一覧の1ページと同じ負荷。SC-005(95%で2秒以内)は既存の一覧と同じ水準で満たせる

**Constraints**:
- CSP・セキュリティヘッダー・`Cache-Control: no-store` を変えない(既存の `apiGuard` のまま)
- 外部への通信・新しいログ項目を加えない(ログの `path` はクエリを除いて記録される既存の仕組みのまま)
- 001 の閲覧の規則・012 の一覧の規則(並び順・ページ分け・`liked`/`canLike`)を変えない

**Scale/Scope**: 005 により許可された端末の少数の利用者。変更するエンドポイントは2つ(`GET /me/diaries?month=`、`GET /feed`)、画面は2つ(カレンダー、自分の日記の閲覧画面)

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 新規/既存 | 扱い |
|--------|-----------|------|
| フォロー中の人の日記の日付 | 既存 | カレンダーの応答で、閲覧を許可された日記の日付だけを、相手を区別せず重複なしの集合として返す(`followingDates`)。保存しない |
| フォロー中の人の日記(本文・画像・天気・スタイル・日付・書き手の概要) | 既存 | `GET /feed?date=` で、みんなの日記の一覧と同じ範囲・同じ形で返す |
| フォロー関係・公開設定・ブロック | 既存 | 閲覧の判定にだけ使う(`viewableOwnerCondition`)。応答に出さない |
| 閲覧・表示の履歴 | なし | 記録しない(FR-018) |

新しい個人情報・保存項目・利用履歴は扱わない(憲章 II)。端末に日付の集合や日記を保存しない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 検証 |
|---|------|------|------|
| T1 | 承認待ち・非公開・ブロック(どちらの向きも)・フォロー関係なし・退会の相手の日記の日付が、カレンダーの印に出る(憲章 III) | `followingDates` は `feedOwnerCondition(viewer)`(= `viewableOwnerCondition` かつ本人以外)を満たす所有者の日記だけから求める。条件は `/feed` と同じ1つの関数(research.md §2) | D(承認待ち)・E(非公開)・F(B をブロック)・F'(B がブロック)・G(関係なし)の日付が含まれない。退会は行の削除(`users` の CASCADE)で消えることを確認 |
| T2 | カレンダーの応答から、誰が・何人が書いたかが分かる(FR-007、憲章 II) | 応答は `YYYY-MM-DD` の文字列の配列だけ。`SELECT DISTINCT diary_date` で重複を除き、古い順に並べる(並びから書き手を推測できない) | 同じ日に2人が書いても1回だけ。応答のキーの集合が `dates`・`favoriteDates`・`followingDates` だけ |
| T3 | 他の利用者のフォロー先の日記・フォロー関係が、その人の日記の閲覧画面で見える(FR-005) | `GET /feed?date=` は `:handle` を受け取らず、常にセッションの本人のフォロー先だけを返す。画面は URL の `:handle` が本人のときだけ欄を出し、要求も送らない | フォロワーが本人の閲覧画面を開いても欄がなく、`/feed` への要求もない(jsdom・E2E) |
| T4 | 閲覧できなくなった後も、カレンダーの印や「みんなの日記」に残る(FR-009、FR-015) | 応答はキャッシュせず(`no-store`)、表示のたびに要求する。一覧の操作(「いいね」・開く)は既存のとおり毎回 `resolveViewableDiary` を通る(012) | 非公開化・フォロー解除・フォロワーからの削除・ブロック・日記の削除の直後の要求で、印と一覧から消える |
| T5 | 不正な `date`・`month` の値による誤動作や SQL の組み立て(憲章 I) | `date` は `diaryDateSchema`、`month` は既存の `monthSchema` で検証し、不正は 422。値は drizzle のパラメーターとしてだけ渡す | `date=2026-13-01`・`date=abc`・`date[]=…` で 422 |
| T6 | ログインしていない人への提供(FR-003) | 既存の `requireAuth('full')` を通す。画面は既存の `RequireAuth` でログイン画面へ | 未ログインで 401、画面はログインへ |
| T7 | ログに他人の日記の日付・フォロー関係が残る(FR-019) | 新しいログを加えない。要求のログの `path` は既存の仕組みでクエリを除く | `log-safety.test.ts` に `/feed?date=` と `/me/diaries?month=` を加え、日付が出ないことを確認 |
| T8 | 読み込みの失敗を「誰も書いていない」「みんなの日記はない」と見せる(憲章 VIII、FR-016、FR-017) | カレンダーは1つの要求で両方を取得し、失敗時は表(グリッド)を出さずエラーを示す。「みんなの日記」は `DiaryList` の既存の動作(失敗時は空の文言を出さずエラーを出す)を使う | 500・切断で、空のカレンダー・「この日のみんなの日記はありません」が出ない |
| T9 | ニックネーム・本文によるスクリプトの実行(憲章 I) | 既存の `DiaryCard`(React のテキストとして描画)をそのまま使う | 既存の方針のまま |
| T10 | 自分の日記がない日(404)の扱いで、他の失敗まで「書く」に見せる(憲章 VIII) | 「この日の日記を書く」に置き換えるのは、本人の画面で、応答が 404 のときだけ。他の失敗はエラーを示す | 本人の 500 でエラーが出て「書く」が出ない。他人の 404 は今までどおりエラー |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|------|------|------|
| I. セキュリティ最優先 | ✅ | 上の「扱うデータ・想定される脅威・対策」。許可はサービス側の `feedOwnerCondition` で毎回判定し、入力は Zod で検証する |
| II. サーバー保存とデータの最小化 | ✅ | 新しい保存項目・個人情報なし。カレンダーには日付の集合だけを返す。端末に保存しない |
| III. プライバシー保護 | ✅ | 閲覧範囲はみんなの日記の一覧と同じで広げない。誰が・何件かを出さない。他人のフォロー先を取得する経路を作らない。外部送信・新しいログなし。プライバシーの説明画面に追記する(research.md §7) |
| IV. データの保全と可搬性 | ✅ | 保存形式・エクスポートを変えない。新しい取り消せない操作なし |
| V. TDD | ✅ | tasks.md で各実装の前にテストのタスクを置く。既存テストの期待値の変更は理由を tasks.md に記録する |
| VI. シンプルさ | ✅ | 新しいエンドポイント・画面・依存・設定項目なし。既存の `GET /me/diaries`・`GET /feed`・閲覧画面・`DiaryList` を拡張する |
| VII. DRY | ✅ | 一覧の対象の条件を `feedOwnerCondition` の1箇所にまとめ、`/feed`・日付の絞り込み・`followingDates` で共有する。日付の状態から見た目・読み上げ・リンク先を決める規則は `calendar/day-state.ts` の1箇所に置く |
| VIII. 明示的なエラー処理 | ✅ | 失敗は表示し、空の結果に見せない。404 を「書く」に置き換えるのは仕様(FR-011)に定めた本人の場合だけ |
| Web プラットフォーム要件 | ✅ | 色以外の印(塗りの形・点線の枠・点)と読み上げ、凡例、文字のコントラスト 4.5:1 以上、キーボード操作、360px で横スクロールなし(research.md §5) |

**ADR**: `docs/adr/0014-calendar-following-dates.md` を作る(Status: 提案)。001 の前提「他のユーザーの日記はカレンダーで扱わない」を改め、閲覧を許可された日記の日付を相手を区別しない集合としてカレンダーに出すという、プライバシーに関わる設計判断であるため(憲章 ADR の「セキュリティに関わる設計判断」)。

**Phase 1 後の再確認**: data-model.md・contracts/ の設計でも違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/013-calendar-friends-diaries/
├── plan.md              # この計画
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # GET /me/diaries?month=・GET /feed の差分
│   └── ui.md            # カレンダー・閲覧画面の差分、色と印
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks

docs/adr/
└── 0014-calendar-following-dates.md   # 新規(Status: 提案)
```

### Source Code (repository root)

```text
packages/shared/src/
└── api.ts                         # CalendarMonth に followingDates を追加

apps/server/src/
├── social/feed.ts                 # feedOwnerCondition・followingDiaryDates を追加、GET /feed に date の絞り込み
└── diaries/routes.ts              # GET /me/diaries?month= の応答に followingDates を加える

apps/server/tests/integration/
├── calendar-following.test.ts     # 新規: followingDates の範囲・形・反映
├── feed-date.test.ts              # 新規: /feed?date= の絞り込み・並び順・ページ分け・検証
└── log-safety.test.ts             # 追加: 新しいクエリがログに出ない

apps/web/src/
├── features/calendar/day-state.ts     # 新規: 日付の状態 → クラス・読み上げ・リンク先(純粋関数)
├── features/calendar/CalendarPage.tsx # followingDates を受け取り、day-state で描画。凡例を追加
├── features/social/FriendsDiaries.tsx # 新規: 「みんなの日記」の欄(DiaryList を使う)
├── features/social/DiaryList.tsx      # path にクエリがあるときの続きの読み込みを直す
├── features/diary/DiaryView.tsx       # 本人の画面で 404 → 「この日の日記を書く」、欄を追加
├── features/legal/PrivacyPage.tsx     # カレンダーの印の説明を追記
└── styles.css                         # カレンダーの色・印・凡例、欄の見出し

apps/web/tests/
├── calendar-day-state.test.ts     # 新規
├── calendar.test.tsx              # 追加・既存の期待値の変更あり(tasks.md に記録)
├── diary-view.test.tsx            # 追加
└── social.test.tsx                # 追加(DiaryList のクエリ付き path)

e2e/
└── calendar-friends.spec.ts       # 新規: 主要な流れ・範囲・360px・axe・キーボード
```

**Structure Decision**: 既存の npm workspaces の構成(`apps/web`、`apps/server`、`packages/shared`)にそのまま追加する。新しいディレクトリ・ルートは作らない。

## Complexity Tracking

> 違反なし。
