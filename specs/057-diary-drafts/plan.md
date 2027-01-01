# Implementation Plan: 絵日記の下書き(公開しない保存と、続きからの記入)

**Branch**: `057-diary-drafts` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/057-diary-drafts/spec.md`

## Summary

記入画面・編集画面(下書きのときだけ)・ノートの今日のページに「下書き保存」を加える。下書きはサーバーに暗号化して保存し、本人以外のだれにも見せない。「書く」では下書きの続きから開き、今日以外の日付の下書きは既存の書きかけの案内に合わせて示す。下書きを本人に表示するときは、日付の横に「下書き」ラベルを出す(058 で場所をページの上の行の右端に改めた。場所は `specs/058-fix-draft-label-position/contracts/ui.md` による)。

- **状態の保存**: `content_enc` の JSON に `draft: 0 | 1` を加える。平文の列・別テーブルは作らない。DDL は変えない。`draft` のない既存の JSON はすべて公開済みとして読む(research.md §1・§2、ADR-0030)。
- **本人以外からの除外**: 閲覧条件を2段にし、両方を `apps/server/src/social/view-policy.ts` に置く。第1段は既存の SQL の `viewableOwnerCondition`、第2段は復号後の `isDiaryVisibleTo`(本人以外は公開済みだけ)。本人以外に行・日付・件数・最新の日付を返す経路は、すべて view-policy.ts の走査の関数を通す(research.md §3)。
- **公開済みは戻せない**: `PUT /me/diaries/:date` の `draft='true'` は、保存済みが公開済みなら 409 `diary-published`。画面にも出さない(FR-015a)。
- **API**: 作成・編集に任意の欄 `draft`、`Diary` に `draft`、新しい `GET /me/drafts`(contracts/api.md)。
- **画面**: `DiaryForm` に「下書き保存」と下書きの続きの読み込み、案内の拡張、`DraftLabel`、`OwnDiaryIcons` の共有・反応の非表示、ノートの今日のページの mode `'draft'`(contracts/ui.md)。
- **エクスポート**: `schemaVersion` 7(各日記に `draft`)。インポートは 1〜6 を公開済み、7 の不正な日記は取り込まずに理由を示す(contracts/export-format.md)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)、Hono、drizzle-orm / drizzle-kit、Zod 4、sharp、fflate
- 追加: なし(research.md §12)

**Storage**: PostgreSQL。**DDL の変更なし**(マイグレーションファイルを追加しない)。`diaries.content_enc` の JSON に `draft` を加える。既存の行は書き換えず、読み込み時に公開済みと解釈する。端末には、今と同じく保存前の書きかけ(IndexedDB)だけを置く

**Testing**:
- Vitest(共有パッケージの単体): `draftContentSchema`・`draftFormSchema`、空の下書きの判定
- Vitest(サーバーの結合): 保存形式と移行(`draft-migration`)、作成・更新・公開・戻せない・検証(`draft-save`)、本人以外のすべての経路での除外(`draft-visibility`)、反応の拒否、`GET /me/drafts`、エクスポート、ログ、退会、番人のテスト(`view-policy`)
- Vitest(jsdom): `DiaryForm`(ボタン・続きから開く・書きかけの優先・案内・保存の後)、`DraftLabel`、`DiaryCard`、`OwnDiaryIcons`、`notebook-state` の `todayPageIn`・`todayMode`、`TodayPage`、インポート(v1〜v7)
- Playwright(Chromium、WebKit): 受け入れシナリオ(`e2e/diary-drafts.spec.ts`)、キーボード、360px、axe、オフライン
- 性能: `npm run test:perf`(research.md §4)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 既存の目標を超えない。ノートのページ 500ms 以内・検索 2 秒以内(既存の perf テスト)に、下書きを 1 割含むデータを加えて確かめる。表紙の一覧(フォロー中 10 人 × 3,650 件)とカレンダーの印は 500ms 以内を目標にする。`GET /me/drafts` は 3,650 件で 1 秒以内(010 のお気に入り一覧と同じ見積もり)

**Constraints**:
- 状態を平文で保存しない(憲章 II)。DDL・一意制約・`viewableOwnerCondition` を変えない
- 既存の日記の暗号文を、利用者の操作なしに書き換えない
- 本人以外の応答に、下書きの内容・存在(件数・日付・カーソル・最新の日付)を出さない
- CSP を変えない。外部への通信をしない

**Scale/Scope**: 共有のスキーマ・型の追加、サーバーの保存形式・作成・編集・閲覧条件(7 経路)・反応・`/me/drafts`・エクスポートの変更、Web の部品1つ(`DraftLabel`)の追加と `DiaryForm`・`DiaryCard`・`OwnDiaryIcons`・ノート・インポートの変更、公開仕様の改訂、ADR 1 件

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 状態(下書き / 公開済み) | サーバー(`content_enc` の中、暗号化)、本人への応答、ブラウザのメモリ、エクスポートのファイル | **新規**。絵日記の属性として暗号化する。平文の列・別テーブル・インデックスを作らない。本人以外の応答には `draft: false` の日記しか現れない |
| 下書きの内容(スタイル・天気・絵・文章・タグ) | 公開済みと同じ(暗号化した `content_enc`・`image_enc`) | 既存の項目と同じ扱い。本人にだけ提供する |
| 書きかけ | 端末(IndexedDB) | 変更なし。下書き保存の成功で消す |

新しい個人情報は扱わない。メールアドレス・ログに状態や内容を出さない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | 他人が日付・ハンドルを指定して下書きを読む(閲覧・画像・反応の一覧) | `resolveViewableDiary` が第2段を確かめ、存在しない場合と同じ 404 を返す | `draft-visibility.test.ts`(404 の本文・ヘッダーが存在しない場合と同じ) |
| T2 | フィード・利用者の画面・その日のみんなの日記から、項目・件数・カーソルの位置で下書きの存在が漏れる | `page()` を `scanViewableDiaries` に置き換え、第2段を満たす行だけで `limit`・`nextCursor` を決める | 同上(下書きの有無で応答が同じ) |
| T3 | ノートの表紙の一覧・ノートの `latestDate`・`hasOlder` / `hasNewer` から下書きの日付が漏れる | SQL の `max` をやめ、走査の関数で最新の公開済みの日付を求める | 同上 |
| T4 | カレンダーの「フォロー中の人が投稿している日」から下書きの日付が漏れる | `followingDiaryDates` を走査の関数に置き換える | 同上 |
| T5 | 検索で他人の下書きが一致する、または一致件数・カーソルで漏れる | 走査の中で第2段を適用してから照合する | `draft-visibility.test.ts`・`search-visibility.test.ts` |
| T6 | 下書きに反応を付けて存在を確かめる・通知を起こす | 追加は `resolveReactableDiary`(公開済みだけ)。本人以外には 404 | `draft-visibility.test.ts` |
| T7 | 他人が下書きを作る・変える・公開する・削除する | 書き込みは今と同じくセッションの本人の行だけ(`:handle` を受け取らない)。`withLockedDiary` で本人の行をロック | `draft-save.test.ts` |
| T8 | 公開済みを下書きに戻して、付いた反応を隠す・状態を乱す | `draft='true'` は公開済みに 409、何も書き込まない(FR-015a) | `draft-save.test.ts` |
| T9 | 経路の追加で第2段を通し忘れる(将来の漏れ) | 規則と走査は view-policy.ts の1箇所。`diaries` を読むファイルの一覧を固定する番人のテスト | `view-policy.test.ts` |
| T10 | DB の漏えいで状態が分かる | 状態は暗号文の中で、`0` / `1` の固定長(長さから分からない) | `verify:encryption`、`draft-migration.test.ts`(暗号文の長さが状態で変わらない) |
| T11 | 改ざんされたインポートファイル(不正な `draft`・規則を満たさない下書き) | 日記ごとに検証し、不正な日記は取り込まない。サーバーの作成 API も同じ規則で検証する | `import.test.ts`、`draft-save.test.ts` |
| T12 | 古いインポーター・古い画面が状態を黙って捨て、下書きが公開される | 形式のバージョンを 7 に上げる。編集の `draft` 省略は公開になるため、画面は下書きの続きでは必ず `draft` を送る | `import.test.ts`、`diary-editor.test.tsx` |
| T13 | 下書きの内容をログ・エラーに出す | エラーは項目名とコードだけ。状態の値もログに出さない | `log-safety.test.ts` |
| T14 | 共有で下書きを外部アプリへ送る | 下書きには共有の操作を出さない(FR-007) | `own-diary-icons.test.tsx`、E2E |
| T15 | 保存済みの `draft` が壊れていて、下書きが公開済みとして見える | `0` / `1` 以外は例外にし、公開済みとみなさない(憲章 VIII) | `draft-migration.test.ts` |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。外から届く `draft` の値(フォーム・インポート)を検証する(T11)。存在の漏れ(件数・カーソル・最新の日付・カレンダー)まで対策する(T2〜T5)。CSP・依存関係を変えない |
| II. サーバー保存とデータの最小化 | PASS | 下書きはサーバーを正本とする。状態は暗号化し、暗号化の例外は日付だけのまま(平文の列を退けた理由は ADR-0030)。公開・下書きの日時を保存しない。個人情報を増やさない。削除・退会で行ごと消える。端末には今の書きかけだけ |
| III. プライバシー保護 | PASS | 下書きは本人以外のどの経路にも出さない(第2段の条件)。共有しない。外部送信なし。ログに内容・状態を出さない |
| IV. データの保全と可搬性 | PASS | 保存形式(JSON の中身)の変更に、既存の形式の行を使った移行のテスト(`draft-migration`)を伴う。下書き保存の失敗は通知して入力を残す。エクスポートに状態を含め、公開仕様を改訂し、旧形式の取り込みを続ける。削除の確認は今のまま |
| V. TDD | PASS | tasks.md で各実装タスクの前に失敗するテストのタスクを置く。`Diary` の `draft`・`schemaVersion` 7 に伴う既存テストの期待値の変更は、理由を tasks.md に記録し、期待値を緩めない |
| VI. KISS・YAGNI | PASS | DDL・依存・新しい画面なし。エンドポイントは `GET /me/drafts` の1つだけで、作成・編集は既存の API に欄を足す。予約公開・履歴・下書きの一覧画面は作らない。暗号文の中に状態を置くために走査が増えるが、平文の列は憲章 II に反するため、満たす中で最も単純な方式を選んだ |
| VII. DRY | PASS | 下書きを見せない規則と走査は view-policy.ts の1箇所。保存された JSON の解釈は `parseStoredJson`、応答への写しは `toDiary`、下書きの内容の規則は `draftContentSchema` の1箇所。ラベルは `DraftLabel` の1部品。案内は既存の書きかけの案内を広げる |
| VIII. 明示的なエラー処理 | PASS | 不正な `draft` を補わずに失敗にする。`draft` のない保存済みの内容を公開済みと読むのは spec(FR-023)で定義された扱い。下書き保存の失敗・409 を画面に示す |
| Web プラットフォーム要件 | PASS | ラベルは文字で示し読み上げられる。キーボードだけで下書き保存・公開できる。360px で横にはみ出さない。接続がないときは失敗を示し入力を失わない |
| 開発ワークフロー(ADR) | PASS | 保存形式・閲覧条件(セキュリティに関わる判断)を ADR-0030 に記録した。既存データを使った動作確認を quickstart.md §2 に置く |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec の解釈と、計画で決めたこと)

- **状態の保存の仕方**: 暗号文の中に置く(平文の列にしない)。ADR-0011・0012・0020 が、絵日記の属性を平文の列にする案を憲章 II に反するとして退けている解釈に合わせた。平文の列にすれば実装と性能は単純になるが、憲章 II(NON-NEGOTIABLE)の MAJOR 改定が要るため、この計画の範囲では採らない(research.md §1、ADR-0030)。
- **API の形**: 下書き専用のエンドポイントを作らず、作成・編集に `draft` を足す。公開は編集の `PUT` で `draft` を省略して行う(research.md §5)。
- **公開済みを下書きにする要求**: 409 `diary-published`(状態の衝突であり、入力の誤りではないため)。
- **下書きへの反応**: 本人のコメントも受け付けない(FR-005 は追加そのものを禁じるため)。画面でも下書きにはいいね・コメントのアイコンを出さない。
- **「書く」で下書きを開く方法**: 画面を移さず、記入画面のまま続きを読み込む(research.md §7)。日付は変えられなくする。
- **今日のページ**: 今日の下書きは今日のページに置き換える(同じ日付を2ページ出さない。research.md §8)。
- **案内の文言**: 「書きかけ・下書きの絵日記があります」。下書きの日付に「(下書き)」を添える(contracts/ui.md §1)。
- **書きかけのキー**: 変えない。下書き保存・公開の成功で、その日付の新規・編集の両方のキーを消す(research.md §7)。
- **何も入力がない下書きのエラー**: 422 `{ field: 'content', code: 'empty' }`。

## Project Structure

### Documentation (this feature)

```text
specs/057-diary-drafts/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 状態、保存形式、閲覧の条件、共有の型
├── quickstart.md        # Phase 1: 動作確認の手順(既存データ・性能の確認を含む)
├── contracts/
│   ├── api.md           # Phase 1: draft 欄、Diary の draft、GET /me/drafts、本人以外の経路
│   ├── ui.md            # Phase 1: 下書き保存、続きから開く、案内、DraftLabel、アイコン、ノート
│   └── export-format.md # Phase 1: schemaVersion 7 とインポート
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
packages/shared/
├── src/schemas.ts            # draftContentSchema、draftFormSchema
├── src/api.ts                # Diary の draft(PublishedDiary | DraftDiary)、DraftDates
└── tests/                    # 下書きの規則の単体テスト

apps/server/
├── src/diaries/repository.ts # parseStoredJson・readStored・seal・toDiary に draft
├── src/diaries/service.ts    # 作成・編集の draft、下書きの検証、公開、409
├── src/diaries/routes.ts     # GET /me/drafts
├── src/diaries/search.ts     # 第2段の適用
├── src/diaries/export.ts     # schemaVersion 7
├── src/social/view-policy.ts # isDiaryVisibleTo、readDraft、scanViewableDiaries、resolveReactableDiary
├── src/social/feed.ts        # page・followingDiaryDates を走査に
├── src/social/notebook.ts    # coverPage・rowsWhere・existsWhere・latestDate を走査に
├── src/reactions/routes.ts   # 追加を resolveReactableDiary に
└── tests/integration/        # draft-migration・draft-save・draft-visibility ほか

apps/web/
├── src/features/diary/DiaryForm.tsx       # 下書き保存、続きから開く、案内
├── src/features/diary/DraftLabel.tsx      # 新規
├── src/features/diary/DiaryCard.tsx       # ラベル
├── src/features/diary/OwnDiaryIcons.tsx   # 共有・反応の非表示
├── src/features/notebook/notebook-state.ts、Notebook.tsx、TodayPage.tsx  # mode 'draft'
├── src/features/profile/import.ts         # schemaVersion 7
├── src/lib/draft-store.ts                 # その日付の両方のキーを消す関数
├── src/styles.css                          # .draft-label
└── tests/

e2e/diary-drafts.spec.ts       # 新規
docs/export-format.md          # schemaVersion 7
docs/adr/0030-diary-draft-status.md  # 計画で作成済み
```

**Structure Decision**: 既存の npm workspaces(`apps/web`、`apps/server`、`packages/shared`)の構成のまま、既存のファイルに追加する。新しいファイルは `DraftLabel.tsx`、テスト、E2E だけ。

## Complexity Tracking

違反なし(記入不要)。
