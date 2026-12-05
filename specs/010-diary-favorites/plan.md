# Implementation Plan: 日記のお気に入り登録・お気に入り一覧・カレンダーの星マーク

**Branch**: `010-diary-favorites` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/010-diary-favorites/spec.md`

## Summary

自分の日記の閲覧画面でお気に入りを登録・解除でき、共通メニューの「お気に入り」画面で一覧でき、カレンダーのお気に入りの日に星マークが付くようにする。公開中の日記を閲覧する承認済みフォロワーには、その日記1件ごとの星マークだけを見せる。

- **保存形式**: お気に入りの印は、暗号化した内容の JSON(`content_enc`)に `favorite: 0 | 1` として入れる。平文の列・別テーブルは作らない。値は固定長(`0` / `1`)にして、暗号文の長さから印を推測できないようにする。`favorite` のない既存の内容は「お気に入りでない」と読む。DB のスキーマ(DDL)は変えない(research.md §1〜§3、ADR-0012)。
- **書き込み**: 登録・解除と編集は、どちらも行ロック(`SELECT … FOR UPDATE`)のトランザクションで「読む → 変える → 同じ行の暗号文をすべて現在の鍵で封印し直す」を行う。編集でお気に入りが消えたり、登録で編集が消えたりする競合を防ぐ(research.md §4)。
- **閲覧可否の一元化**: 印は `Diary` 応答の `favorite` として、日記の内容と同じ読み込み経路(`readStored` → `toDiary`)だけで外に出す。日記を返せる場所は既存の `viewableOwnerCondition` / `canViewDiaries` を通る場所だけなので、印のために別の閲覧判定を書かない(research.md §5、憲章 VII)。
- **API**: `PUT /me/diaries/:date/favorite`(本人のみ、冪等)、`GET /me/favorites`(本人のみ、カーソル)、`GET /me/diaries?month=` に `favoriteDates` を追加、`Diary` に `favorite` を追加、作成に任意の `favorite` を追加(インポート用)(contracts/api.md)。
- **画面**: 閲覧画面の切り替えボタン(`aria-pressed`)と公開中の注意書き、`DiaryCard` の星マーク、お気に入り画面(`DiaryList` を再利用)、カレンダーの星マーク(contracts/ui.md)。
- **エクスポート**: `schemaVersion` 3(各日記に `favorite: boolean`)。インポートは 1・2(すべてお気に入りでない)と 3 を受け付ける(contracts/export-format.md)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)、Hono、drizzle-orm / drizzle-kit、Zod 4、sharp、fflate(サーバー・Web)
- 追加: なし(research.md §12)

**Storage**: PostgreSQL。**DDL の変更なし**(マイグレーションファイルを追加しない)。`diaries.content_enc` の暗号化された JSON に `favorite`(`0` / `1`)を追加する。既存の行は書き換えず、`favorite` のない JSON を `0` として読む(research.md §3)。端末には保存しない

**Testing**:
- Vitest(共有パッケージの単体): `favoriteFormSchema`、`Diary` の型
- Vitest(サーバーの結合): 保存形式(暗号文の長さが印で変わらない、平文に印がない)、既存データ(010 より前・008 より前の JSON)の読み込みと書き込み、登録・解除(冪等、他人・存在しない日記の 404 の同一性)、編集との競合、お気に入り一覧(並び・カーソル・他人の印が入らない)、カレンダー、フィード・ユーザーページ・閲覧での印(承認済み・未承認・ブロック・非公開・未ログイン)、エクスポート、ログ
- Vitest(jsdom): 切り替えボタン、星マーク、お気に入り画面、カレンダー、インポート(v1・v2・v3、不正な値)、共有の内容に印がないこと
- Playwright(Chromium、WebKit): 登録・解除、お気に入り画面、カレンダー、フォロワーの表示、エクスポートとインポート、360px、axe

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 登録・解除の応答は既存の編集と同程度(絵日記では画像の再暗号化を含む)。お気に入り一覧は、1人あたり日記 3,650 件(10年分)でも 1 秒以内に最初のページを返すことを**見積もりとしての目標**とする(research.md §6)。spec の SC ではないため自動テストの合格条件にはせず、T034 の手動確認で計測して ADR-0012 の実装結果に記録する

**Constraints**:
- CSP を変えない。外部への通信をしない
- お気に入りの印を平文で保存しない(FR-012)。暗号文の長さで印が分からないようにする
- 既存の日記の暗号文を、利用者の操作なしに書き換えない(research.md §3)
- 1日1件の一意制約、閲覧条件(`viewableOwnerCondition`)を変えない
- 本人以外に件数・一覧・日付の集約を返すエンドポイントを作らない(FR-013a)

**Scale/Scope**: 共有の型の追加、サーバーの保存形式・登録 API・一覧 API・カレンダー API・エクスポートの変更、Web の部品2つ(`FavoriteToggle`、`FavoriteStar`)と画面1つ(`FavoritesPage`)の追加、閲覧画面・一覧・カレンダー・インポートの変更、公開仕様(`docs/export-format.md`)の改訂、ADR 1件

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| お気に入りの印(日記1件ごとの真偽) | サーバー(`content_enc` の中、暗号化)、ブラウザのメモリ | **新規**。日記データとして暗号化する(FR-012)。平文の列・別テーブル・インデックスを作らない。固定長の `0` / `1` で保存する |
| お気に入りの日付の一覧(カレンダー用) | サーバーの応答(本人のみ)、ブラウザのメモリ | 保存しない。本人の要求のたびに、その月の行を復号して作る |
| 登録・解除の日時、履歴、件数 | — | **保存しない・渡さない**(FR-007、憲章 II)。登録・解除では `updated_at` を更新しない(research.md §4)。`updated_at` は絵日記の `imageUrl` の `?v=` としてフォロワーにも渡るため、更新すると操作の時刻が分かってしまう |
| エクスポートのファイル | 利用者の端末 | 各日記に `favorite` を含む。本人の操作でのみ作る(既存) |
| 共有の内容 | ブラウザのタブのメモリのみ | 印を含めない(006 FR-008。型で禁止する) |

新しい個人情報は扱わない。端末(localStorage・IndexedDB・書きかけ)に印を保存しない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | 印が平文で保存・漏えいする(DB のダンプ、バックアップ、SQL インジェクション) | `content_enc` の JSON に入れて AES-256-GCM で暗号化する。平文の列・別テーブルを作らない(research.md §1) | 結合テスト(行の平文の列に印がない)、`npm run verify:encryption` |
| T2 | **暗号文の長さから印を推測される**(AES-GCM は長さを保つため、`true` / `false` やキーの有無で長さが変わる) | 値を固定長の `0` / `1` にし、書き込みでは必ずキーを持たせる。登録・解除の前後で暗号文の長さが同じになる(research.md §2) | 結合テスト(同じ内容で `0` と `1` の暗号文の長さが等しい) |
| T3 | **応答から登録・解除の時刻を推定される**(絵日記の `imageUrl` は `…/image?v=<updated_at のミリ秒>` で、フォロワーにも渡る。登録・解除で `updated_at` が変わると、本文が同じまま `favorite` と `v` だけが変わり、操作の時刻が分かる。FR-007 に反する) | 登録・解除では `updated_at` を更新しない。内容と画像の平文は変わらないため、画像のキャッシュを無効にする必要もない。`updated_at` を変えるのは編集だけ(research.md §4、ADR-0012 決定5)。**残るリスク**: DB のスナップショットを比べる攻撃者には「`updated_at` が同じまま暗号文だけが変わった行 = 印の切り替え」が分かる。ただし分かるのは切り替えがあったことだけで、向き(登録か解除か)は分からず、時刻もスナップショットの間隔までしか絞れない。アプリの正規の応答から時刻が分かる経路を防ぐことを優先する(監査 H1) | 結合テスト(登録・解除の前後で `updated_at` と、本人・フォロワーに返る `imageUrl` が同じ。`content_enc` は封印し直されて変わる) |
| T4 | **件数からの推測**(フォロワーが相手のお気に入りの数を知る) | 本人以外が呼べる応答(`/feed`、`/users/:handle/diaries`、`/users/:handle/diaries/:date`)に件数・合計を入れない。ページの大きさは日記の件数で決まり、印で変わらない。`/me/favorites` と `favoriteDates` はセッションの本人だけで、`:handle` を受け取らない(research.md §5、§7) | 結合テスト(他人の `/me/*` は存在しない。応答のキーの一覧が契約どおり)、契約(contracts/api.md) |
| T5 | **日付の集約からの推測**(フォロワーが相手のお気に入りの日付の一覧・カレンダーを得る) | 日付の集約(`favoriteDates`)は `/me/diaries?month=` だけに置き、本人の日記だけを返す。相手のカレンダー・お気に入り一覧の API・画面を作らない(FR-013a、スコープ外)。フォロワーが閲覧できる日記を1件ずつ見て自分で数えることは、閲覧を許可された日記の印を見ることと同じであり、許可の範囲内とする(残るリスクとして記録) | 結合テスト、契約 |
| T6 | **エラー応答の違いからの推測**(存在しない日記・閲覧できない日記・お気に入りでない日記で応答が変わる) | 閲覧系は既存どおり、権限なし・存在しない・ブロックで同じ 404(`viewable`)。登録 API は `/me/diaries/:date/favorite` だけで、他人の日記を指定する手段がない。本人の存在しない日付は 404(本文は既存の not-found と同一)。印の値によって状態コード・エラーの種類・ヘッダーを変えない(印は 200 の本文の `favorite` だけで表す)。本文の検証(422)は存在の確認より先に行う(research.md §7) | 結合テスト(他人の日付・存在しない日付・削除済みの日付の応答がバイト単位で同じ、印の有無で状態コード・ヘッダーが同じ) |
| T7 | 閲覧できなくなった後(非公開・フォロー解除・ブロック・退会)も印が見える | 印は日記と同じ要求で、要求のたびに `viewableOwnerCondition` を評価して返す。応答は `Cache-Control: no-store`(既存の `apiGuard`)。サーバーにも端末にもキャッシュしないため、5秒以内の要件を即時に満たす | 結合テスト(切り替え直後の要求で 404 / 一覧から消える) |
| T8 | 未承認・ブロック・未ログインの利用者が印を得る | 既存の `requireAuth('full')` と `viewableOwnerCondition` を変えずに通す。印のための別経路を作らない(research.md §5) | `view-policy.test.ts`・`feed.test.ts` に印の確認を追加 |
| T9 | 他人の日記の印を変える | 登録 API はセッションの本人の日記だけを対象にする(`/me/...`)。画面でも他人の日記に操作を出さない(FR-003a) | 結合テスト、Web の単体テスト |
| T10 | 編集と登録の競合で、編集の内容またはお気に入りが失われる(憲章 IV) | 編集と登録・解除を、同じ行ロックのトランザクションで直列化する(research.md §4) | 結合テスト(並行に投げても両方が反映される) |
| T11 | 改ざんされたインポートファイル(`favorite` が真偽以外) | `schemaVersion` 3 では `favorite` を `boolean` として日記ごとに検証し、不正な日記は取り込まず理由を示す。サーバーの作成 API でも `favorite` を `'true'` / `'false'` 以外は 422 にする(FR-010) | `import.test.ts`、結合テスト |
| T12 | 古いアプリ・古いインポーターが新しいファイルの `favorite` を黙って捨てる | 形式のバージョンを 3 に上げ、古いインポーター(1・2 のみ対応)では読み込まない(research.md §9) | `import.test.ts` |
| T13 | 印・日記の内容がログやエラーメッセージに出る | 検証エラーは項目名とコードだけ。ログには日記の ID だけ(FR-014) | `log-safety.test.ts` に登録・一覧・カレンダーのケースを追加 |
| T14 | 共有(006)の内容に印が混ざる | `ShareFields` に `favorite?: never` を加え、型で混入を防ぐ | `share-content.test.ts` |
| T15 | CSRF による登録・解除 | 既存の `apiGuard`(Origin の検証、受け付ける Content-Type の制限)を通す | 既存の `security-headers.test.ts` に新しいエンドポイントを追加 |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。登録 API の本文とインポートの値を検証する(T11)。CSP・依存関係を変えない。暗号文の長さ・`imageUrl` に含まれる更新時刻・エラー応答の違いという副次的な経路も対策する(T2、T3、T6) |
| II. サーバー保存とデータの最小化 | PASS | 印はサーバーに暗号化して保存する(例外は日付のみのまま)。登録の日時・履歴・件数を保存しない。個人情報を増やさない。日記の削除・退会では行ごと消えるため印も消える(FR-009) |
| III. プライバシー保護 | PASS | 印を本人と、公開中の日記を閲覧する承認済みフォロワーにだけ、その日記1件ごとに提供する(spec の照合のとおり)。閲覧条件は既存の1箇所を使い、広げない。件数・一覧・日付の集約は本人だけ。外部送信なし。共有に含めない。ログに出さない |
| IV. データの保全と可搬性 | PASS | 保存形式(JSON の中身)の変更に、既存データ(010 より前・008 より前)を使ったテストを伴う(research.md §3)。編集と登録の競合で内容を失わない(T10)。エクスポートに印を含め、公開仕様を改訂し、旧形式の取り込みを続ける。登録・解除は取り消せるため確認を挟まない(spec の判断) |
| V. TDD | PASS | tasks.md で、各実装タスクの前に失敗するテストのタスクを置く。契約の変更(`favorite`・`favoriteDates` の追加)に伴う既存テストの期待値の変更は、理由を tasks.md に記録し、期待値を緩めない |
| VI. KISS・YAGNI | PASS | 新しい依存なし。DDL の変更なし。別テーブル・平文の列・インデックスなし。画面は既存の `DiaryList`・`DiaryCard` を再利用し、新しい部品は2つと画面1つ。件数表示・分類・並べ替えは作らない |
| VII. DRY | PASS | 閲覧可否は `viewableOwnerCondition` の1箇所。保存する JSON の解釈(旧形式・`favorite` の既定)は `readStored` の1箇所。封印は `seal` の1箇所。カーソルの符号化は既存の関数を共通の場所に移して再利用する(research.md §6)。星マークの表示は `FavoriteStar` の1箇所 |
| VIII. 明示的なエラー処理 | PASS | `favorite` の不正な値(保存済み・API・インポート)は既定値で補わず失敗にする。`favorite` のない保存済みの内容を「お気に入りでない」と読むのは spec(FR-011)で定義された扱い。登録の失敗は画面に示し、成功したように見せない(楽観的な更新をしない)。一覧の読み込み失敗を空の一覧として示さない |
| Web プラットフォーム要件 | PASS | 切り替えはトグルボタン(`aria-pressed`)でキーボードと読み上げに対応。星マークは記号と読み上げのラベルで、色に頼らない。360px で横スクロールなし。接続がないときは失敗を示し、表示を変えない |
| 開発ワークフロー(ADR) | PASS | 保存形式の決定(印の置き場所、固定長の値、旧形式の解釈、行ロック、エクスポート形式 3)を ADR-0012 に記録する |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## Project Structure

### Documentation (this feature)

```text
specs/010-diary-favorites/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 印、保存形式、応答の型
├── quickstart.md        # Phase 1: 動作確認の手順(既存データでの確認を含む)
├── contracts/
│   ├── api.md           # Phase 1: エンドポイントの追加と差分
│   ├── ui.md            # Phase 1: 切り替えボタン、星マーク、お気に入り画面、カレンダー
│   └── export-format.md # Phase 1: エクスポート形式 schemaVersion 3 とインポート
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
packages/shared/
├── src/schemas.ts                     # favoriteFormSchema(作成のフォームの 'true' / 'false')、favoriteBodySchema(登録の JSON)
├── src/api.ts                         # Diary に favorite、CalendarMonth({ dates, favoriteDates })、FavoriteState
└── tests/schemas.test.ts

apps/server/
├── src/diaries/repository.ts          # 保存する JSON の読み書き(readStored、seal に favorite)、行ロックの読み込み、toDiary に favorite
├── src/diaries/service.ts             # 作成の favorite、編集を行ロックで、setFavorite(新規)
├── src/diaries/routes.ts              # PUT /me/diaries/:date/favorite、GET /me/diaries の favoriteDates
├── src/diaries/favorites.ts           # 新規: GET /me/favorites
├── src/diaries/cursor.ts              # 新規: feed.ts からカーソルとページの問い合わせの検証を移す
├── src/diaries/export.ts              # schemaVersion 3
├── src/social/feed.ts                 # cursor.ts を使う(動作は変えない)
├── src/app.ts                         # favoritesRoutes の登録
└── tests/integration/
    ├── favorite-storage.test.ts       # 新規: 保存形式、暗号文の長さ、既存データ
    ├── favorites.test.ts              # 新規: 登録・解除、一覧、競合、エラー応答の同一性
    ├── favorite-visibility.test.ts    # 新規: フォロワー・未承認・ブロック・非公開・未ログイン
    ├── diary-style-storage.test.ts / calendar.test.ts / diary-create.test.ts / diary-update.test.ts
    ├── export.test.ts / log-safety.test.ts / security-headers.test.ts / account-delete.test.ts

apps/web/
├── src/
│   ├── features/diary/FavoriteToggle.tsx   # 新規: 本人用の切り替えボタンと公開中の注意書き
│   ├── features/diary/FavoriteStar.tsx     # 新規: 表示専用の星マーク
│   ├── features/diary/DiaryView.tsx        # DiaryCard に星、本人の操作に FavoriteToggle
│   ├── features/favorites/FavoritesPage.tsx # 新規: DiaryList を /me/favorites で使う
│   ├── features/social/DiaryList.tsx       # 任意の linkToView(閲覧画面へのリンク。お気に入り画面だけで使う)
│   ├── features/calendar/CalendarPage.tsx  # favoriteDates の星マーク
│   ├── features/profile/import.ts          # schemaVersion 3
│   ├── features/share/share-content.ts     # ShareFields に favorite?: never
│   ├── components/Layout.tsx               # 共通メニューに「お気に入り」
│   ├── routes.tsx                          # /favorites
│   └── styles.css                          # 星マーク、切り替えボタン
└── tests/  favorite-toggle.test.tsx・favorites-page.test.tsx(新規)、diary-view / social / calendar /
            import / share-content / app-shell の各テストに追加

e2e/diary-favorites.spec.ts                 # 新規
e2e/accessibility.spec.ts                   # お気に入り画面、星付きのカレンダーと閲覧画面を追加

docs/adr/0012-diary-favorites.md            # 新規(計画で作成済み)
docs/export-format.md                       # schemaVersion 3 に改訂
```

**Structure Decision**: 既存の npm workspaces の構成を変えない。保存形式と API は `apps/server/src/diaries/` に、閲覧条件は既存の `social/view-policy.ts` をそのまま使う。画面は既存の `features/diary`・`features/calendar`・`features/social`(`DiaryList`)を再利用し、お気に入り画面だけを `features/favorites` に新設する。

## Complexity Tracking

違反がないため、記載なし。
