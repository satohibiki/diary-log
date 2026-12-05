# Implementation Plan: 日記スタイルの切り替え(絵日記・テキスト日記・1行日記)

**Branch**: `008-diary-entry-styles` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/008-diary-entry-styles/spec.md`

## Summary

記入画面の上部に「絵日記」「テキスト日記」「1行日記」のタブを置き、選んだスタイルで日記を書けるようにする。表示・一覧・共有・エクスポートもスタイルに対応させ、保存済みの日記のスタイルも変えられるようにする。

- **保存形式**: スタイルは暗号化した内容の JSON(`content_enc`)に `style` として入れる。`image_enc` を NULL 可にし、画像のないスタイルでは画像を持たない。既存の行は書き換えず、`style` のない旧形式を絵日記として読む(research.md §1〜§4、ADR-0011)。
- **規則の置き場所**: スタイルごとの規則(画像・天気の要否、文章の上限 400 / 50、改行の可否)を `packages/shared` の1箇所に定義し、サーバー・記入画面・インポートで共有する(research.md §5)。
- **API**: 作成・編集に必須の `style` を追加。画像のないスタイルへの画像の送信は拒否。保存済みの絵日記の画像を消す変更には `discardImage=true` を必須にする(research.md §6、§7、contracts/api.md)。
- **記入画面**: 1組の入力(文章・天気・画像)を全タブで共有し、タブは表示する欄だけを切り替える。書きかけにスタイルを加える(research.md §8〜§13、contracts/editor-ui.md)。
- **共有(006)**: 画像のない日記は「1枚の画像(絵の枠なし)」と「テキスト」(research.md §15)。
- **エクスポート**: `schemaVersion` 2(スタイルを含む)。インポートは 1 と 2 を受け付け、1 は絵日記として取り込む(research.md §16、contracts/export-format.md)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)、Hono、drizzle-orm / drizzle-kit、Zod 4、sharp、fflate(サーバー・Web)
- 追加: なし(research.md §12)

**Storage**: PostgreSQL。`diaries.image_enc` の NOT NULL を外すマイグレーション `0002_diary_styles` を1つ追加。`content_enc` の JSON に `style` を追加(暗号化)。端末の IndexedDB の書きかけの値に `style` を追加(DB のバージョンとキーは変えない)

**Testing**:
- Vitest(共有パッケージの単体): スタイルごとの規則
- Vitest(サーバーの結合): マイグレーション前の既存データを使ったマイグレーションのテスト、作成・編集・閲覧・一覧・画像・エクスポート・ログ、`verify-restore`
- Vitest(jsdom): タブ、記入画面、表示、書きかけ、インポート、共有
- Playwright(Chromium、WebKit): 3スタイルの記入と表示、切り替えの保持、編集でのスタイルの変更、共有、エクスポートとインポート、360px、axe

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: タブの切り替えは通信なしで即時。1行日記は記入画面を開いてから30秒以内に保存できる(SC-001。タブの選択と保存の2操作)

**Constraints**:
- CSP を変えない。外部への通信をしない
- 既存の日記の暗号文を書き換えない(research.md §3)
- スタイルを平文で保存しない(FR-016)
- 1日1件の一意制約を変えない(FR-010)

**Scale/Scope**: マイグレーション1つ、共有スキーマの追加、サーバーの日記の作成・編集・読み込み・エクスポートの変更、Web の部品1つ(`StyleTabs`)の追加、記入画面・表示・共有・インポート・書きかけの変更、公開仕様(`docs/export-format.md`)の改訂、ADR 1件

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| スタイル(`picture` / `text` / `line`) | サーバー(`content_enc` の中、暗号化)、ブラウザのメモリ、書きかけ(IndexedDB) | **新規**。日記データとして暗号化する(FR-016)。平文の列にしない |
| 文章・天気・日付 | 既存と同じ | 1行日記では天気を持たない場合がある。持たない天気は保存しない(キー自体を持たない) |
| 画像 | サーバー(`image_enc`、暗号化) | 絵日記だけが持つ。画像のないスタイルでは送信も保存もしない(FR-005)。スタイルの変更時は確認のうえ DB から削除(FR-015a) |
| 書きかけ(全スタイルの入力、使っていない画像を含む) | 端末の IndexedDB | 憲章 II の「保存前の入力内容の一時保持」。保存成功時とログアウト時に消去(既存) |
| エクスポートのファイル | 利用者の端末 | スタイルを含む。本人の操作でのみ作る(既存) |
| 共有の内容(「テキスト」の形式) | ブラウザのタブのメモリのみ | 日付・天気(ある場合)・文章だけ。保存しない(006・ADR-0010 のとおり) |

新しい個人情報、利用者の設定(前回のスタイルなど)は扱わない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | スタイルが平文で保存・漏えいする | `content_enc` の JSON に入れて AES-256-GCM で暗号化する。平文の列を作らない(research.md §1) | 結合テスト(DB の行に平文の `style` の値がない)、`npm run verify:encryption` |
| T2 | 画像のないスタイルで画像がサーバーに送られ保存される(意図しない画像の保持) | 記入画面は `text` / `line` で `image` を `FormData` に入れない。サーバーは `text` / `line` の `image` を処理せずに 422 で拒否する(FR-005、FR-017) | Web の単体テスト(送信内容)、結合テスト(422、行が作られない)、E2E(要求の本文) |
| T3 | 確認なしの画像の削除(画面の不具合、古い画面、直接の API 呼び出し) | 画面で確認し、サーバーでも `discardImage=true` を必須にする。ないときは何も変えない(research.md §7) | 結合テスト、Web の単体テスト(取り消しで要求なし) |
| T4 | 改ざん・不正なインポートファイル(未知のスタイル、スタイルと項目の不一致、巨大な文章、パスの細工) | 共有スキーマで日記ごとに検証し、不一致は取り込まない。サーバーの作成 API でも同じ規則で再検証する。画像のパスの正規表現・件数の上限・ファイルの大きさの上限は既存のまま(FR-014、FR-017) | `import.test.ts`、結合テスト |
| T5 | DB の内容の不整合(`picture` なのに画像がない等)による誤表示や例外の握りつぶし | 読み込み時にスキーマと画像の有無の整合を検査し、一致しなければ失敗として扱う(research.md §4、憲章 VIII) | 結合テスト |
| T6 | 文章のマークアップ・スクリプトの実行(1行日記・テキスト日記を含む) | 従来どおり React のテキスト、Canvas の `fillText`、共有は平文。`dangerouslySetInnerHTML` を使わない(FR-017) | 単体テスト、E2E |
| T7 | 日記の内容(文章・スタイル)がログやエラーメッセージに出る | 検証エラーは項目名とコードだけ。読み込みの整合エラーは固定の文言で、ログには日記の ID だけ(FR-016) | `log-safety.test.ts` に作成・編集・不整合のケースを追加 |
| T8 | 他人の日記のスタイルの変更・閲覧 | 作成・編集は従来どおりセッションの本人の日記だけ。閲覧は `canViewDiaries` を経由(変更なし)。画像のエンドポイントは画像のない日記で存在しない場合と同じ 404 | 既存の結合テスト + 画像なしの 404 のケース |
| T9 | マイグレーションによる既存データの消失・破損 | DDL は `DROP NOT NULL` だけで、既存の行を書き換えない。マイグレーション前のデータを使った結合テストで、内容・画像・エクスポートが一致することを確かめる(FR-013、SC-003) | `diary-style-migration.test.ts`、quickstart §2 |
| T10 | 書きかけの破損(未知のスタイルの値)で入力が黙って失われる | 読み込みを失敗として表示し、書きかけを消さない(research.md §13) | `draft-store.test.ts` |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。インポートと API の入力をスタイルごとの規則でサーバー・ブラウザの両方で検証する(T2、T4)。CSP・依存関係を変えない |
| II. サーバー保存とデータの最小化 | PASS | スタイルを暗号化して保存する(例外は日付のみのまま)。画像のないスタイルでは画像を保存せず、スタイルの変更時は画像を削除する。天気のない1行日記は天気を保存しない。前回のスタイルなどの設定を保持しない。端末には書きかけだけを一時保持する |
| III. プライバシー保護 | PASS | 公開範囲・閲覧の条件は変えない。外部送信を追加しない。共有の「テキスト」は ADR-0010 の条件(本人の明示操作、端末の共有機能、4項目に限る、履歴なし)の範囲内。ログに内容を出さない |
| IV. データの保全と可搬性 | PASS | 保存形式の変更に、マイグレーションと既存データを使ったテストを伴う(T9)。エクスポートにスタイルを含め、公開仕様を改訂し、旧形式の取り込みを続ける。タブの切り替えで入力を失わず、書きかけに保持する。画像の削除の前に確認する |
| V. TDD | PASS | tasks.md で、各実装タスクの前に失敗するテストのタスクを置く。API の契約の変更(`style` の必須化)に伴うテストの補助の変更は、理由を tasks.md に記録し、期待値を緩めない |
| VI. KISS・YAGNI | PASS | 新しい依存なし。既存の行を書き換えるデータ移行をしない。入力の状態は1組だけ。スタイルの設定の記憶、絞り込み、色分けは作らない。見出しの文言は変えない |
| VII. DRY | PASS | スタイルの規則と上限を `packages/shared` の1箇所に置き、テキスト日記の上限は `BODY_MAX` を参照する。表示は `DiaryCard` の1箇所、ページの構成は `DiaryPage` を再利用する |
| VIII. 明示的なエラー処理 | PASS | `style` の省略を既定値で補わない。旧形式の解釈(`style` なし = 絵日記)は spec で定義された扱い。不整合・未知の値は失敗として扱い、1行日記の改行・超過は書き換えずに示す。天気を自動で補わない |
| Web プラットフォーム要件 | PASS | WAI-ARIA の Tabs パターンでキーボード操作と読み上げに対応(FR-006)。360px で横スクロールなし(SC-006)。接続がなくてもタブを切り替えられ、入力を失わない |
| 開発ワークフロー(ADR) | PASS | 保存形式の決定(スタイルの置き場所、`image_enc` の NULL 可、旧形式の解釈、エクスポート形式 2、画像の削除の明示)を ADR-0011 に記録する |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## Project Structure

### Documentation (this feature)

```text
specs/008-diary-entry-styles/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: スタイル、保存形式、書きかけ、応答の型
├── quickstart.md        # Phase 1: 動作確認の手順(既存データでの確認を含む)
├── contracts/
│   ├── api.md           # Phase 1: 作成・編集・応答・画像のエンドポイントの差分
│   ├── editor-ui.md     # Phase 1: タブ、記入画面、表示、共有ダイアログの約束
│   └── export-format.md # Phase 1: エクスポート形式 schemaVersion 2 とインポート
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
packages/shared/
├── src/schemas.ts                     # DIARY_STYLES、LINE_BODY_MAX、lineBodySchema、STYLE_RULES、diaryContentSchema を追加
├── src/api.ts                         # Diary をスタイルの判別共用体に
└── tests/schemas.test.ts              # スタイルの規則のテストを追加

apps/server/
├── drizzle/0002_diary_styles.sql      # 新規: image_enc の NOT NULL を外す(+ meta/0002_snapshot.json、_journal.json)
├── src/platform/db/schema.ts          # imageEnc を NULL 可に
├── src/platform/db/verify-restore.ts  # image_enc が NULL の行は画像の復号を確かめない
├── src/diaries/repository.ts          # 内容の型・封印・読み込みの検証と整合の検査、toDiary
├── src/diaries/service.ts             # 作成・編集のスタイルごとの検証、discardImage
├── src/diaries/routes.ts              # 画像のない日記の画像は 404
├── src/diaries/export.ts              # schemaVersion 2
└── tests/
    ├── helpers/diaries.ts             # diaryForm に style(既定 picture)を追加
    ├── helpers/migrations.ts          # 新規: 途中のマイグレーションまでを適用する補助
    └── integration/
        ├── diary-style-migration.test.ts  # 新規
        ├── diary-style-storage.test.ts    # 新規
        ├── diary-create.test.ts / diary-update.test.ts / diary-image.test.ts / diary-share-image.test.ts
        ├── export.test.ts / feed.test.ts / calendar.test.ts / log-safety.test.ts / verify-restore.test.ts

apps/web/
├── src/
│   ├── lib/styles.ts                       # 新規: STYLE_LABELS
│   ├── lib/draft-store.ts                  # Draft に style
│   ├── components/DiaryPage.tsx            # picture を任意に、1行日記の修飾子
│   ├── features/diary/StyleTabs.tsx        # 新規: タブ
│   ├── features/diary/DiaryEditor.tsx      # タブ、スタイルごとの欄と検証、送信内容、確認
│   ├── features/diary/DiaryView.tsx       # DiaryCard をスタイルで分岐
│   ├── features/share/share-content.ts     # 天気なし、絵の枠なしのレイアウト
│   ├── features/share/render.ts            # 絵の枠なしのページ
│   ├── features/share/web-share.ts         # 形式 text
│   ├── features/share/ShareDialog.tsx      # スタイルで形式を変える
│   ├── features/profile/import.ts          # schemaVersion 1 / 2
│   └── styles.css                          # タブ、絵の枠なし、1行日記
└── tests/  style-tabs.test.tsx(新規)、diary-editor / diary-page / diary-view / draft-store / import /
            share-content / share-dialog / web-share / social / calendar の各テストに追加

e2e/diary-styles.spec.ts                    # 新規
e2e/accessibility.spec.ts                   # 3スタイルの記入画面と表示を追加

docs/adr/0011-diary-entry-styles.md         # 新規(計画で作成済み)
docs/export-format.md                       # schemaVersion 2 に改訂
```

**Structure Decision**: 既存の npm workspaces の構成を変えない。スタイルの規則は `packages/shared` に、保存形式の変更は `apps/server/src/diaries/` とマイグレーションに、画面の変更は既存の `features/diary`・`features/share`・`features/profile` に置く。新しい部品は `StyleTabs` だけ。

## Complexity Tracking

違反がないため、記載なし。
