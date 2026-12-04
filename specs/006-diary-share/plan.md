# Implementation Plan: 絵日記の共有

**Branch**: `006-diary-share` | **Date**: 2026-12-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-diary-share/spec.md`

## Summary

自分の絵日記の閲覧画面に「共有する」を加え、1件の絵日記を「1枚の画像」または「画像とテキスト」として、端末の共有機能(Web Share API)へ渡せるようにする。

- **作る場所**: 共有用の内容は、ブラウザで Canvas 2D を使って作る。サーバーでは作らず、保存もしない(research.md §2、§7)。
- **1枚の画像**: 閲覧画面のページ(002 `DiaryPage`)と同じ構成を、幅 1080px の縦長の JPEG として描く。文章は省略せず、Klee One で描く(research.md §3)。
- **画像とテキスト**: 保存済みの画像を JPEG に変換したものと、日付・天気・文章のテキスト(research.md §4)。
- **流れ**: 「共有する」→ 形式の選択 → プレビューと注意書き → 確定 → 端末の共有画面。確定まで何も渡さない(FR-010)。
- **サーバー**: 本人の絵日記の画像だけを返す `GET /api/v1/me/diaries/:date/image` を1つ追加する(FR-017、research.md §5)。DB、保存形式、エクスポートは変えない。
- **憲章 III の解釈**: 本人の明示操作による端末の共有機能を通じた共有は、サービスによる送信に当たらない。ADR-0010 に記録する(research.md §1)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router 8、Vite 8(Web)、Hono、drizzle-orm、sharp(サーバー)、`@fontsource/klee-one`(書体)
- 追加: なし。Canvas 2D、`createImageBitmap`、Web Share API、`<dialog>` はブラウザの標準機能(research.md §10)

**Storage**: 変更なし(PostgreSQL。項目の追加、マイグレーションなし)。共有用の内容と共有の履歴は、どこにも保存しない(FR-014、FR-015)

**Testing**:
- Vitest(jsdom): 共有テキスト、折り返し、レイアウトの計算、共有機能の判定と結果の分類、ダイアログの状態遷移
- Vitest(サーバーの結合テスト): 新しいエンドポイントの本人限定、404、401、`no-store`、埋め込み情報なし
- Playwright(Chromium): `navigator.share` をスタブにして、渡された内容、JPEG の埋め込み情報、外部への通信、端末のストレージ、フォロー先での非表示、360px、axe を確かめる
- 手動: 実機の LINE とメールへの受け渡し(SC-002。quickstart.md)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上。ファイルの共有に対応しない環境(主にパソコンの Firefox など)では「この環境では共有できません」を表示する(FR-011)

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 400文字の絵日記で、形式を選んでからプレビューが表示されるまで、一般的なスマートフォンで2秒以内(目安。書体の分割ファイルの読み込みを含む)

**Constraints**:
- CSP を変えない(`img-src 'self' blob:`、`connect-src 'self'`)
- 外部への通信をしない(サーバーからも、ブラウザからも)
- Canvas の面積は約 16,777,216 ピクセル以下(Safari の上限。research.md §3)
- `navigator.share` は確定のボタンのクリックの直後に呼ぶ(transient activation。research.md §6)

**Scale/Scope**: エンドポイント1つの追加、Web の部品1つ(共有ダイアログ)と補助モジュール3つの追加、閲覧画面とデータの取り扱いの説明の変更、ADR 1件

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 絵日記の画像・日付・天気・文章 | サーバー(暗号化して保存。既存)→ ブラウザのメモリ | 共有用の内容の材料。新しく保存しない |
| 共有用の内容(JPEG の `Blob` とテキスト) | ブラウザのタブのメモリ(ダイアログの状態)のみ | 確定で OS の共有機能へ渡す。完了・取り消し・失敗・閉じる・アンマウントで破棄(research.md §7) |
| ID・ニックネーム・プロフィール画像・メールアドレス・URL | — | 共有用の内容に含めない(FR-008) |
| 画像の埋め込み情報(位置情報など) | — | 保存時に除去済み(001 FR-037)。共有用の画像は Canvas で描き直し、書き出した JPEG からブラウザが書き込むセグメント(WebKit の Exif・IPTC など)を `stripJpegMetadata` で取り除く。残すのは APP0(JFIF)と `ICC_PROFILE` の APP2 だけ(FR-009、research.md §3) |
| 共有の履歴 | — | 記録しない(FR-015) |

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | 他人(フォロー先)の絵日記を共有用に取得する(URL の直接指定、API の直接呼び出し) | 共有用の画像は本人限定の `GET /me/diaries/:date/image` からのみ取得する。閲覧画面は本人の絵日記の場合だけ「共有する」を表示する(FR-002、FR-017) | 結合テスト、E2E |
| T2 | 共有用の内容に、アカウントを特定できる情報や埋め込み情報が混入する | 内容は4項目からだけ組み立てる関数に限る。`navigator.share` に `title` と `url` を渡さない。画像は Canvas から JPEG で書き出し、書き出した後に `stripJpegMetadata` で APP0 と `ICC_PROFILE` の APP2 以外の APPn と COM を取り除く。取り除けない場合は共有しない(FR-008、FR-009) | 単体テスト(`stripJpegMetadata`、共有テキストの組み立て)、E2E(chromium・webkit)で JPEG に APP0 と `ICC_PROFILE` の APP2 以外の APPn と COM がないことと、文字列の不在、Canvas に描いた文字列を検査 |
| T3 | 利用者の意図しない共有(自動で共有画面が開く、前回の形式で確認を省く) | 確定のボタンのクリック以外から `navigator.share` を呼ばない。形式や共有先を記憶しない(FR-010、FR-013) | 単体テスト(確定前に呼ばれない)、E2E |
| T4 | 共有用の内容が端末やサーバーに残る | 内容は `Blob` としてメモリにのみ持ち、Object URL を解放する。IndexedDB・localStorage・Cache Storage・下書きに書かない。新しいエンドポイントの応答は `no-store`(FR-014) | E2E でストレージの前後比較、結合テストでヘッダー |
| T5 | サーバーから外部サービスへ送信する経路ができる | サーバーには画像を返すエンドポイントしか追加しない。外部連携やメールの送信は作らない(FR-012) | コードレビュー、E2E で外部オリジンへの要求がないこと |
| T6 | 文章に含まれる HTML やスクリプトのような文字列が実行される | Canvas には `fillText` で文字として描く。プレビューのテキストは React のテキストとして描き、`dangerouslySetInnerHTML` を使わない。共有のテキストは平文(US2-5) | 単体テスト、E2E |
| T7 | 日記の内容がログやエラーメッセージに出る | エラーの文言は固定の文にする。サーバーの新しいエンドポイントは既存のロガーの規則に従い、内容をログに出さない(FR-016) | 既存の log-safety の結合テストに新しいエンドポイントを加える |
| T8 | 共有画面へ渡した後の漏えい(誤送信、共有先での扱い) | サービスの管理外。プレビューで「取り消せない」ことを示し、確定を求める(FR-010、Assumptions) | 単体テスト(注意書きの表示) |
| T9 | 巨大な Canvas によるタブのクラッシュ(改行を多数含む文章) | 面積の上限を超える場合は全体を縮小して描く(research.md §3)。描画の失敗は失敗として通知する | 単体テスト(縮小の計算)、E2E(改行400個) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。CSP を変えない。共有用の画像の取得は本人限定のエンドポイントに限る(T1)。文章は文字として描き、無害化を保つ(T6)。依存関係を追加しない |
| II. サーバー保存とデータの最小化 | PASS | 保存する項目を増やさない。共有用の内容と履歴を、サーバーにも端末のストレージにも保存しない(FR-014、FR-015、research.md §7)。非対応の環境でダウンロードを提供しない(FR-011) |
| III. プライバシー保護 | PASS(解釈を ADR-0010 に記録) | 本人の明示操作による端末の共有機能を通じた共有は、サービスによる外部サービスへの送信に当たらないと解釈する(人間の回答、research.md §1)。サーバーから外部へ送る経路を作らない(FR-012)。自分の絵日記に限る(FR-002)。共有の内容は4項目に限る(FR-008)。トラッキングをしない(FR-015)。データの取り扱いの説明(`PrivacyPage`)に共有のことを追記する |
| IV. データの保全と可搬性 | PASS | 保存形式とエクスポートは変えない。取り消せない操作(共有)の前に、プレビューと確定の操作を設ける(FR-010) |
| V. TDD | PASS | tasks.md で、各実装タスクの前に失敗するテストのタスクを置く。既存のテストは変更しない(閲覧画面のテストにケースを追加するのみ) |
| VI. KISS・YAGNI | PASS | 新しい依存なし。共有用の別画面を作らず、閲覧画面のダイアログにする。文章の JSON の取り直しや禁則処理、デザインの選択は作らない(research.md §5、§3) |
| VII. DRY | PASS | 日付の表記は `formatJapaneseDate` と `formatDiaryDay`、天気は `WEATHER_LABELS` と `WEATHER_ICONS`、最小行数は `MIN_RULED_LINES`、エラーの表示は `ErrorMessage` を再利用する。Canvas の配色は CSS 変数と同じ値だが、変更理由が異なるため共通化しない(理由を research.md §3 とコードのコメントに記録) |
| VIII. 明示的なエラー処理 | PASS | 作成と受け渡しの失敗は利用者に通知し、代わりの内容を共有しない(FR-018)。取り消し(`AbortError`)は仕様で定めた非エラー(FR-019)。書体の読み込みの失敗も失敗として扱う(research.md §3、§9) |
| Web プラットフォーム要件 | PASS | 4ブラウザ(非対応の環境では明示の表示)、360px で横スクロールなし、`<dialog>` でキーボード操作、axe で WCAG 2.1 AA を確認する(FR-020、FR-021) |
| 開発ワークフロー(ADR) | PASS | 憲章 III の解釈と、共有用の内容をブラウザで作り保存しない設計を ADR-0010 に記録する(セキュリティに関わる設計判断) |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## Project Structure

### Documentation (this feature)

```text
specs/006-diary-share/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 共有用の内容(一時的なモデル)と状態遷移
├── quickstart.md        # Phase 1: 動作確認の手順(自動と手動)
├── contracts/
│   ├── api.md           # Phase 1: GET /api/v1/me/diaries/:date/image
│   └── share-ui.md      # Phase 1: 共有ダイアログと、端末の共有機能へ渡す内容の約束
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
apps/server/
├── src/diaries/routes.ts                       # GET /me/diaries/:date/image を追加
└── tests/integration/
    ├── diary-share-image.test.ts               # 新規: 本人限定、404、401、no-store、埋め込み情報なし
    └── log-safety.test.ts                      # 新しいエンドポイントでも内容がログに出ないことを追加

apps/web/
├── src/
│   ├── features/share/
│   │   ├── share-content.ts                    # 新規: 共有テキストの組み立て、折り返し、レイアウトの計算(純粋な関数)
│   │   ├── render.ts                           # 新規: Canvas で「1枚の画像」と JPEG 変換を描く(書体の読み込みを含む)
│   │   ├── web-share.ts                        # 新規: 共有機能の判定と navigator.share の呼び出し、結果の分類
│   │   └── ShareDialog.tsx                     # 新規: 形式の選択、プレビュー、確定、取り消し、破棄
│   ├── features/diary/DiaryView.tsx            # 自分の絵日記のときだけ「共有する」を表示し、ShareDialog を開く
│   ├── features/legal/PrivacyPage.tsx          # 「共有」の節を追加
│   └── styles.css                              # 共有ダイアログとプレビューのスタイル
└── tests/
    ├── share-content.test.ts                   # 新規
    ├── web-share.test.ts                       # 新規
    ├── share-dialog.test.tsx                   # 新規
    ├── diary-view.test.tsx                     # 共有の操作の表示条件を追加
    └── privacy.test.tsx                        # 共有の節を追加

e2e/
└── diary-share.spec.ts                         # 新規

docs/adr/0010-diary-sharing.md                  # 新規: 憲章 III の解釈と共有の設計
```

**Structure Decision**: 既存の npm workspaces の構成を変えない。共有の機能は `apps/web/src/features/share/` にまとめ、閲覧画面からダイアログとして呼ぶ。サーバーの変更は `diaries/routes.ts` のエンドポイント1つに限る。`packages/shared` は変更しない(新しい API の応答は画像のバイナリで、共有の型を必要としない)。

## Complexity Tracking

違反がないため、記載なし。
