# Implementation Plan: ノートの裏表紙にも、表紙と同じようにテキスト・絵文字を配置して飾る

**Branch**: `038-back-cover-decorations` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/038-back-cover-decorations/spec.md`

## Summary

035 で作った表紙の飾り(保存・規則・表示の層・編集画面・下書き・エクスポート)を、**面(`side`: `front` / `back`)を引数に取る形に広げて**、裏表紙でも同じ機能を使えるようにする。規則(上限・範囲・絵文字の判定)は 035 の `packages/shared/src/cover.ts` をそのまま使い、裏表紙用の規則を作らない(FR-002、憲章 VII)。

- **保存(ADR-0025)**: 既存のテーブル `cover_decorations` に列 `side`(enum `cover_side`: `front` / `back`)を加え、主キーを `(user_id, side)` にする。既存の行は `side = 'front'` になる。1人につき面ごとに最大1行で、表紙と裏表紙は別の行のため、片方の保存・全消去がもう片方を変えない(FR-003)。AAD は表紙が今のまま `cover.decorations:<user_id>`、裏表紙が `cover.back.decorations:<user_id>`。既存の暗号文は作り直さない(research.md §1)。マイグレーション `0006_back_cover_decorations.sql` とそのテストを伴う(憲章 IV)。
- **API**: 本人の裏表紙は `GET /me/back-cover`・`PUT /me/back-cover`(`/me/cover` と同じ処理を面の引数で共有)。閲覧者には既存の `GET /users/:handle/notebook` の応答に `backCoverDecorations` を加え、表紙の飾りと同じトランザクション・同じ閲覧条件で読む。専用の閲覧の経路を作らない。`GET /feed/notebooks` は変えず、裏表紙の飾りを読まない(FR-009、FR-011、FR-018。research.md §3、§4)。
- **表示**: 027 の `BackCover` に `decorations` を渡し、035 の `CoverDecorationLayer` をそのまま重ねる。板の CSS(`container-type`・`cqw`・`overflow: hidden`)は表紙と共通のため、CSS の追加はほぼない。CSP を変えない(research.md §5)。
- **編集画面**: 035 の `CoverEditorPage` に `side` の引数を加え、新しいルート `/back-cover/edit` で `side="back"` として使う。見出し「裏表紙を編集」、板は `BackCover`、API・下書きのキー・戻り先(`?cover=back`)を面で切り替える。入り口「裏表紙を編集」と「すべての飾りを消す」は、自分のノートの裏表紙の下に置く(research.md §6、contracts/ui.md)。
- **下書き**: 既存の IndexedDB `diary-drafts` / `drafts` に `<user>:back-cover` を加える(表紙は今の `<user>:cover` のまま)。ログアウトの `clearAllDrafts` で両方消える(research.md §7)。
- **エクスポート・インポート**: schemaVersion 6 で manifest の最上位に `backCoverDecorations`(必ず持つ)。インポートは 1〜6 を受け付け、5 は表紙の飾りだけ、6 は表紙と裏表紙を別々に検証・取り込む(research.md §8)。
- **依存**: 追加なし。

## Technical Context

**Language/Version**: TypeScript 6.0(strict、`target: ES2024`)、Node.js 26、CSS

**Primary Dependencies**:
- 既存: React 19、React Router、Vite 8(Web)、Hono・Drizzle ORM・Zod・fflate(サーバー・インポート)
- 追加: なし(research.md §9)

**Storage**: PostgreSQL(既存)。`cover_decorations` に `side` 列と複合主キー(マイグレーション `0006_back_cover_decorations.sql`)。端末は既存の IndexedDB `diary-drafts`(新しいキー `<user>:back-cover` だけ)

**Testing**:
- Vitest(Node): `packages/shared/tests/cover.test.ts`(変更。`COVER_SIDES`・`COVER_API_PATHS`)、`apps/web/tests/import.test.ts`(変更。schemaVersion 6)
- Vitest(サーバーの統合): `back-cover-migration.test.ts`(新規。0005 → 0006 で既存の表紙の飾りを保つ)、`cover-storage.test.ts`(変更。面ごとの行・AAD の分離・面の入れ替えで失敗)、`cover.test.ts`(変更。`/me/back-cover` の GET/PUT・検証・上限・他人への書き込みの経路なし・面の独立)、`cover-visibility.test.ts`(変更。ノートの `backCoverDecorations`、閲覧できない人の 404 が裏表紙の飾りの有無で同一、一覧・その他の経路に含まれない)、既存の `notebook-pages.test.ts`・`notebook-covers.test.ts`・`export.test.ts`・`account-delete.test.ts`・`log-safety.test.ts`・`verify-restore.test.ts`・`schema.test.ts` の変更
- Vitest(jsdom): `covers.test.tsx`(変更。`BackCover` の飾り・読み上げの名前・0 個で 027 と同じ DOM)、`cover-editor.test.tsx`(変更。`side="back"` の見出し・API・下書きのキー・戻り先、表紙の下書きと混ざらない)、`notebook.test.tsx`・`notebook-covers.test.tsx`(変更。裏表紙の入り口・全消去・飾りの受け渡し、他人のノートに入り口なし)、`draft-store.test.ts`(変更。面ごとのキー)、`profile.test.tsx`(変更。裏表紙の取り込み結果)、`privacy.test.tsx`(変更)
- Playwright(Chromium・Firefox・WebKit・mobile-360): `e2e/back-cover-decorations.spec.ts`(新規。US1〜US5、360px・拡大200%、CSP の違反 0 件、外部への要求 0 件、端末のストレージ)、`e2e/accessibility.spec.ts`(変更。裏表紙の編集画面と飾りのある裏表紙を axe の対象に)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 023・027・035 の SC を維持する。追加はノートの応答で主キーによる1行の読み取りと最大1件の復号だけ。表紙の一覧(`/feed/notebooks`)の負荷は変わらない。既存の `apps/server/tests/perf/notebook.perf.test.ts` を変えずに通す

**Constraints**:
- CSP を変えない(`style-src 'self'` のまま)。外部の資源・通信なし(FR-017)
- 027 の裏表紙の板・リング・綴じ穴、表紙の飾り(035)、めくり、URL、表紙の一覧の範囲・並びを変えない(FR-019)
- 幅 360px 以上・拡大200%で横スクロールなし。操作のボタンは縦横 44px 以上(035 FR-011、FR-012)
- 閲覧範囲を広げない(FR-009、FR-018)

**Scale/Scope**: 共有: 変更 `cover.ts`(`COVER_SIDES`・`CoverSide`)・`api.ts`(`COVER_API_PATHS`、`NotebookSlice.backCoverDecorations`)。サーバー: 新規 マイグレーション 0006、変更 `schema.ts`・`cover/repository.ts`・`cover/routes.ts`・`social/notebook.ts`・`diaries/export.ts`・`platform/db/verify-restore.ts`・`scripts/verify-encryption.ts`。Web: 変更 `Covers.tsx`・`Notebook.tsx`・`CoverEditorPage.tsx`・`routes.tsx`・`draft-store.ts`・`import.ts`・`ProfilePage.tsx`・`PrivacyPage.tsx`(CSS は必要な場合だけ)。文書: `docs/export-format.md`、ADR-0025

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 裏表紙の飾り(種類・文字・位置・大きさ・重なり順) | サーバーの `cover_decorations`(`side = 'back'` の行の `content_enc`。暗号文) | 日記データと同じ扱い。AES-256-GCM、AAD に面と持ち主。本人と、ノートを閲覧できるフォロー中の人にだけ返す。エクスポートに含み、退会で消す |
| 面(`side`) | `cover_decorations.side`(平文の列) | 「その人が裏表紙に飾りを持つか」という事実だけが平文になる。表紙の飾りの行の有無(035)と同じ性質で、API には出さない(T13) |
| 裏表紙の飾りの有無 | 行の有無(DB の中だけ) | API では、閲覧できる人にだけ `backCoverDecorations`(空の配列を含む)として返す。閲覧できない人への応答は有無で変わらない |
| 裏表紙の編集中の下書き | 端末の IndexedDB `diary-drafts` / `<user>:back-cover` | 保存前の一時保持(憲章 II の例外)。裏表紙の保存・キャンセル・破棄と、ログアウトで消す。サーバーへ送らない |
| 表示中の裏表紙の飾り | 画面の state と DOM | 保存しない。`localStorage`・`sessionStorage` に書かない |
| エクスポートの `backCoverDecorations` | 利用者が受け取る ZIP | 本人の要求でだけ作る(既存の `GET /me/export`) |

新しい個人情報は扱わない(FR-017)。飾りに作成・更新の日時を付けない(035 と同じ)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **閲覧できない人に裏表紙の飾り(有無・個数・内容)が漏れる**(承認前・非公開・ブロック・フォロー解除・存在しない利用者)(FR-018) | ノートの応答にだけ加え、表紙の飾りと同じく既存の閲覧条件(`viewableOwnerCondition` を含む `where`)を通った所有者についてだけ読む。404 は飾りを読む前に返る。専用の閲覧の経路を作らない | `cover-visibility.test.ts`: 各条件で 404、裏表紙の飾りのある所有者とない所有者の 404 の状態・本文・`content-length` が同一、フォロー解除・ブロック・非公開への変更の直後に見えなくなる(SC-007) |
| T2 | **裏表紙を表示しない経路に裏表紙の飾りが流れる**(表紙の一覧・プロフィール・日記の一覧・検索・共有)(FR-011) | `coversFor` に面を必須の引数として渡し、一覧は `'front'` だけを読む(SQL の条件で裏表紙の行を読まない)。`backCoverDecorations` を写すのは `/users/:handle/notebook` の1箇所だけ | `cover-visibility.test.ts`・`notebook-covers.test.ts`: 裏表紙の飾りの文字が一覧・その他の応答に含まれない、一覧の項目のキーが変わらない |
| T3 | **他人の裏表紙の飾りの作成・変更・削除**(FR-005) | 書き込みは `PUT /me/back-cover` だけで、対象はセッションの本人。`:handle` を受け取る書き込みの経路を作らない | `cover.test.ts`: `PUT/POST/DELETE /users/:handle/back-cover` が 404、他人の飾りが変わらない |
| T4 | **表紙と裏表紙の取り違え・暗号文の入れ替え**(表紙の行の暗号文を裏表紙の行へ写す、他人の行へ写す)(FR-003) | AAD に面を含める(表紙 `cover.decorations:<id>`、裏表紙 `cover.back.decorations:<id>`)。面と AAD の対応は `cover/repository.ts` の1箇所だけで決める | `cover-storage.test.ts`: 表紙の行の `content_enc` を同じ人の裏表紙の行へ写すと読み込みが失敗する。他人の行へ写しても失敗する |
| T5 | **飾りの文字によるスクリプト・マークアップの実行(XSS)**(FR-008) | 035 と同じ `CoverDecorationLayer` で React の文字列として描く。`dangerouslySetInnerHTML` を使わない | `covers.test.tsx`(`BackCover` に `<img src=x onerror=…>` を渡しても要素が作られない)、E2E |
| T6 | **CSS の注入・CSP の緩和** | 035 と同じ(検証済みの数値だけを CSS のカスタムプロパティに CSSOM で設定)。CSP を変えない | `cover.test.ts`(`/me/back-cover` に文字列・`NaN`・範囲外で 422)、E2E(`securitypolicyviolation` 0 件)、`security-headers.test.ts` |
| T7 | **不正・巨大な入力による DoS・保存の破損** | `/me/back-cover` も `bodyLimit` 64 KiB と `coverDecorationsSchema`(表紙と同じ定義)。違反は 422 で何も保存しない | `cover.test.ts` |
| T8 | **インポートのファイルの不正な裏表紙の飾り**(FR-015) | 画面で表紙と同じ `coverDecorationSchema` で1つずつ確かめ、不正な飾りは取り込まず「裏表紙の飾り N 番目」と理由を示す。サーバーも同じ規則で再検証。既存の裏表紙の飾りを上書きしない。表紙の飾り・日記の取り込みは続ける | `import.test.ts` |
| T9 | **裏表紙の飾りの平文が DB・ログ・エラーに残る**(FR-017) | 暗号文だけを保存。422 は欄の名前とコードだけ。復号の失敗のメッセージに内容を含めない | `cover-storage.test.ts`、`log-safety.test.ts`、`npm run verify:encryption` |
| T10 | **端末に裏表紙の飾りが残る・表紙の下書きと混ざる**(FR-006) | 下書きは面ごとの別のキー(`<user>:cover` / `<user>:back-cover`)。各面の保存・キャンセル・破棄でその面のキーだけを消す。ログアウトで両方消す | `draft-store.test.ts`、`cover-editor.test.tsx`、E2E(US5-3・US5-5) |
| T11 | **マイグレーションで既存の表紙の飾りが失われる・読めなくなる**(憲章 IV) | 既存の行に `side = 'front'` を入れてから主キーを替える。表紙の AAD を変えないので暗号文を作り直さない | `back-cover-migration.test.ts`: 0005 の DB に表紙の飾りを入れ、0006 の後に同じ値が `side = 'front'` として読め、裏表紙の行がない |
| T12 | **退会後に裏表紙の飾りが残る**(FR-016) | `ON DELETE CASCADE` は複合主キーにしても変わらない | `account-delete.test.ts` |
| T13 | **平文の `side` 列から「裏表紙を飾っているか」が DB の閲覧で分かる** | 受け入れる。035 の表紙の飾りの行の有無と同じ性質で、内容・個数は暗号文の中。DB への運用者のアクセスは既存の記録の対象(憲章 II)。ADR-0025 に記録 | ADR-0025 |
| T14 | **新しい依存の脆弱性** | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。外部から入る値(API の本文、インポート、下書き)を表紙と同じ共有の規則で検証(T6〜T8)。CSP を変えない。依存の追加なし |
| II. サーバー保存とデータの最小化 | PASS | 裏表紙の飾りもサーバーが正本で内容を暗号化(ADR-0025)。日時の列なし、0 個は行を消す。表紙の一覧に裏表紙の飾りを渡さない(T2)。端末には保存前の下書きだけ。退会で CASCADE |
| III. プライバシー保護 | PASS | 提供は既存の閲覧条件の範囲だけで、閲覧できない人には有無も出さない(T1、T2)。ログ・エラーに内容を出さない。外部への送信・外部の資源なし。プライバシーポリシーの画面に追記 |
| IV. データの保全と可搬性 | PASS | 面ごとの下書きでタブの終了・保存の失敗から守る(FR-006、FR-013)。schemaVersion 6 に加え、1〜5 も取り込める(FR-015)。保存形式の変更(列と主キー)は既存の表紙の飾りを保つマイグレーションとそのテストを伴う(T11)。「すべての飾りを消す」は確認する |
| V. TDD | PASS | tasks.md で各実装タスクの前に失敗するテストのタスクを置く。既存テストの期待値の変更(`NotebookSlice` の `backCoverDecorations`、エクスポートの版 6、インポートの「対応していない版」の例)は、tasks.md の「既存テストの変更の記録」に理由を書いて置き換える |
| VI. KISS・YAGNI | PASS | 新しいテーブル・新しい部品を作らず、035 の仕組みに面の引数を1つ加えるだけ。書き込みは `PUT` 1つ、閲覧は既存の応答への追加。依存なし。表紙からの複製・まとめての編集など仕様外の機能を作らない |
| VII. DRY | PASS | 規則は `cover.ts` の1箇所(FR-002)。面の一覧(`COVER_SIDES`)と API の経路(`COVER_API_PATHS`)は共有の1箇所。封印・解釈・面と AAD の対応は `cover/repository.ts` の1箇所。描画は `CoverDecorationLayer`、編集は `CoverEditorPage`、下書きは既存のストアを面の引数で共有する。裏表紙用の写しを作らない |
| VIII. 明示的なエラー処理 | PASS | 不正な値は 422(補正しない)。保存された暗号文の不正はノートの応答の失敗にし、飾りのない裏表紙として見せない(spec Edge Cases)。保存の失敗・接続なしを示して編集中の内容を残す。マイグレーション後の `side` に既定値を残さず、書き込みのたびに面を明示する(取り違えを既定値で隠さない。research.md §1)。「裏表紙の飾りを含まない」既存のエクスポートは spec が定めた正当な状態(FR-015) |
| Web プラットフォーム要件 | PASS | 035 の編集画面をそのまま使うため、360px・拡大200%・キーボード・44px の要件を引き継ぐ。E2E と axe で裏表紙についても確かめる |
| 開発ワークフロー(ADR) | PASS | 保存形式・データ構造(列・主キー・AAD)とエクスポートの版の変更を ADR-0025 に記録する。採択済みの ADR-0024 は書き換えず、ADR-0025 が決定 1・2・5・6・7・8 の一部を置き換える |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec が計画に任せたこと、計画で決めたこと)

- **保存形式**: 既存のテーブルに `side` 列を加えて主キーを `(user_id, side)` にする。新しいテーブル・1行にまとめる方式は採らない(ADR-0025、research.md §1)。
- **AAD**: 表紙は今のまま、裏表紙は `cover.back.decorations:<user_id>`(research.md §1)。
- **マイグレーション**: 必要(0006)。既存の行は表紙になり、暗号文は変えない。`side` に既定値を残さない。
- **ADR**: 必要(ADR-0025)。保存形式・データ構造の変更と、エクスポートの版の変更のため(憲章 開発ワークフロー)。
- **API**: `GET/PUT /me/back-cover`。閲覧者にはノートの応答の `backCoverDecorations`。表紙の一覧は変えない(research.md §3、§4)。
- **編集画面の作り**: 035 の画面を共用し、`side` の引数で見出し・板・API・下書き・戻り先を切り替える。ルートは `/back-cover/edit`(research.md §6)。
- **入り口の場所**: 自分のノートで裏表紙を表示しているとき、ページの領域の下に「裏表紙を編集」と(飾りがあれば)「すべての飾りを消す」(表紙の入り口と同じ形。contracts/ui.md §2)。
- **エクスポート**: schemaVersion 6、`backCoverDecorations` を必ず含める(research.md §8)。
- **インポートの順番**: 表紙の飾り → 裏表紙の飾り → 日記。裏表紙の飾りの失敗は他を止めない。
- **日記が0件の自分のノート**: 029 FR-006a により、自分のノートは日記が0件でも裏表紙を表示している。spec FR-019(裏表紙を表示する条件を変えない)に従い、**裏表紙を表示している場所ではどこでも**入り口を出す(research.md §6 の注記。spec Edge Cases の「日記が0件のノートでは裏表紙を表示しない」は、他人のノートについての記述として扱う)。

## 既存仕様との関係

| 仕様 | 関係 |
|---|---|
| 027 FR-005(裏表紙に利用者の情報・日記の内容を載せない) | 変えない。飾りは持ち主が裏表紙のために書いたもの(spec)。`BackCover` にラベル・日付を加えない |
| 027 contracts/ui.md(表紙・裏表紙の部品の中にフォーカスできる要素を置かない) | 保つ。「裏表紙を編集」は部品の外。編集画面の飾りのボタンは編集画面だけ |
| 035 ADR-0024 | 決定 1(主キー `user_id`)・2(AAD は表紙のみ)・5〜7(行の扱い・書き込み・閲覧)・8(schemaVersion 5)を ADR-0025 で広げる。ADR-0024 の本文は書き換えない |
| 035 contracts/api.md(`NotebookSlice`) | `backCoverDecorations` を加える(後方互換の追加)。`NotebookCover` は変えない |
| 035 エクスポート(schemaVersion 5) | 6 に上げる。1〜5 も取り込める |
| 035 下書き `<user>:cover` | キーを変えない(既存の下書きを失わない)。裏表紙は `<user>:back-cover` |

## Project Structure

### Documentation (this feature)

```text
specs/038-back-cover-decorations/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: テーブルの変更・面・下書き・API の型・エクスポート
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   ├── api.md           # Phase 1: GET/PUT /me/back-cover、ノートの追加分
│   ├── ui.md            # Phase 1: 飾りのある裏表紙・入り口・編集画面の差分
│   └── export-format.md # Phase 1: schemaVersion 6 の改訂分
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks)
docs/adr/0025-back-cover-decorations.md   # 面の列・主キー・AAD・閲覧・エクスポートの版
```

### Source Code (repository root)

```text
packages/shared/
├── src/cover.ts                      # 変更: COVER_SIDES・CoverSide
├── src/api.ts                        # 変更: COVER_API_PATHS、NotebookSlice.backCoverDecorations
└── tests/cover.test.ts               # 変更

apps/server/
├── drizzle/0006_back_cover_decorations.sql  # 新規(drizzle-kit generate のうえで既定値の扱いを調整)と meta
├── src/platform/db/schema.ts         # 変更: coverSide enum、side 列、複合主キー
├── src/cover/repository.ts           # 変更: 面の引数(sealCover・readCover・loadCover・saveCover・coversFor)、面と AAD の対応
├── src/cover/routes.ts               # 変更: /me/cover と /me/back-cover を面の表から登録
├── src/social/notebook.ts            # 変更: backCoverDecorations(ノートだけ)、一覧は 'front' を明示
├── src/diaries/export.ts             # 変更: schemaVersion 6、backCoverDecorations
├── src/platform/db/verify-restore.ts # 変更: 面ごとの AAD
└── tests/integration/
    ├── back-cover-migration.test.ts  # 新規
    └── (変更) cover / cover-storage / cover-visibility / notebook-pages / notebook-covers / export / account-delete / log-safety / verify-restore / schema

scripts/verify-encryption.ts          # 変更: 面ごとの AAD

apps/web/
├── src/features/notebook/Covers.tsx  # 変更: BackCover の decorations・editing、CoverDecorationLayer の読み上げの名前
├── src/features/notebook/Notebook.tsx# 変更: backCoverDecorations、裏表紙の入り口・全消去
├── src/features/cover/CoverEditorPage.tsx # 変更: side の引数
├── src/features/profile/import.ts    # 変更: schemaVersion 6
├── src/features/profile/ProfilePage.tsx # 変更: 裏表紙の取り込み結果
├── src/features/legal/PrivacyPage.tsx   # 変更: 保存するデータの説明
├── src/lib/draft-store.ts            # 変更: 面の引数
├── src/routes.tsx                    # 変更: /back-cover/edit
└── tests/ (変更) covers / cover-editor / notebook / notebook-covers / draft-store / import / profile / privacy

e2e/
├── back-cover-decorations.spec.ts    # 新規
└── accessibility.spec.ts             # 変更

docs/export-format.md                 # 変更: schemaVersion 6
```

**Structure Decision**: 既存の npm workspaces の構成のまま。新しいディレクトリ・部品を作らず、035 の `cover/`・`features/cover/`・`Covers.tsx` に面の引数を加える。

## Complexity Tracking

違反なし。
