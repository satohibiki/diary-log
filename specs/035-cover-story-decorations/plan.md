# Implementation Plan: ノートの表紙に、ストーリーのようにテキスト・絵文字を自由に配置して飾る

**Branch**: `035-cover-story-decorations` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/035-cover-story-decorations/spec.md`

## Summary

027 の表紙(`FrontCover`)の上に、持ち主が置いたテキスト・絵文字の飾り(最大 20 個)を表示し、自分のノートの表紙から開く編集画面で、追加・移動・大きさの変更・重なり順の変更・削除・保存ができるようにする。

- **保存(ADR-0024)**: 新しいテーブル `cover_decorations(user_id PK/FK CASCADE, content_enc, key_version)` に、1人1行で飾りの集まり全体を AES-256-GCM の暗号文として持つ(AAD `cover.decorations:<user_id>`)。位置・大きさも暗号文の中。0 個は行なし。日時の列なし(research.md §1)。
- **値と規則**: 飾りは `{ kind: 'text'|'emoji', text, x, y, size }`。`x`・`y` は中心の位置(板の幅・高さに対する割合 0〜1)、`size` はフォントサイズ(板の幅に対する割合 0.05〜1)。配列の順番が重なり順。テキストは書記素 1〜50 で制御文字なし、絵文字は `\p{RGI_Emoji}` の1書記素。規則は `packages/shared/src/cover.ts` の1箇所で、画面・サーバー・インポートが共有する(research.md §2)。
- **API**: `GET /me/cover`・`PUT /me/cover`(本人だけ。集まり全体の置き換え。後の保存が残る。64 KiB まで)。閲覧者には、既存の `GET /users/:handle/notebook` と `GET /feed/notebooks` の応答に `coverDecorations` を加え、**既存の閲覧条件を通った所有者の飾りだけ**を同じトランザクションで読む。専用の閲覧の経路を作らない。閲覧できない人は今と同じ 404 か一覧に載らず、応答は飾りの有無で変わらない(research.md §3、§4)。
- **表示**: 表紙の板の中の飾りの層に、HTML の要素で描く。位置・大きさは CSS のカスタムプロパティを React の `style`(CSSOM)で設定し、`cqw` で板の幅に合わせる。CSP は変えない。ラベルは常に飾りより手前。はみ出しは切る。絵文字は端末のフォント(research.md §5)。
- **編集画面**: `/cover/edit`。Pointer Events のドラッグ・ピンチ、44px 以上のボタン、キーボード(矢印・Shift・`+`/`-`・Delete・Esc)で全操作。状態は純粋な reducer で扱う(research.md §6、data-model.md §5)。
- **下書き**: 既存の IndexedDB `diary-drafts` / `drafts` に `<user>:cover` で保持し、保存・キャンセル・破棄・ログアウトで消す(research.md §7)。
- **エクスポート・インポート**: schemaVersion 5 で manifest の最上位に `coverDecorations`。インポートは 1〜5 を受け付け、5 の飾りは1つずつ検証して不正なものだけ除き、保存済みの飾りは上書きしない(research.md §8)。
- **依存**: 追加なし。

## Technical Context

**Language/Version**: TypeScript 6.0(strict、`target: ES2024`)、Node.js 26、CSS

**Primary Dependencies**:
- 既存: React 19、React Router、Vite 8(Web)、Hono・Drizzle ORM・Zod・fflate(サーバー・インポート)
- 追加: なし(research.md §9)

**Storage**: PostgreSQL(既存)。新しいテーブル `cover_decorations`(マイグレーション `0005_cover_decorations.sql`)。端末は既存の IndexedDB `diary-drafts`(新しいキー `<user>:cover` だけ)

**Testing**:
- Vitest(Node): `packages/shared/tests/cover.test.ts`(新規。規則・絵文字の判定)、`apps/web/tests/cover-editor-state.test.ts`(新規。reducer)、`apps/web/tests/cover-look.test.ts`(変更。飾りの文字のコントラスト、層の順番)、`apps/web/tests/import.test.ts`(変更。schemaVersion 5)
- Vitest(サーバーの統合): `cover.test.ts`(新規。GET/PUT、検証、上限、同時保存、他人への書き込みの経路なし)、`cover-storage.test.ts`(新規。暗号化・AAD・0 個で行なし・不正な暗号文で失敗)、`cover-visibility.test.ts`(新規。ノート・一覧の `coverDecorations`、承認前・非公開・ブロック・フォロー解除で 404 または一覧外、404 が飾りの有無で同一、表紙以外の経路に含まれない)、`cover-migration.test.ts`(新規。0004 → 0005 で既存データを保つ)、既存の `notebook-pages.test.ts`・`notebook-covers.test.ts`・`export.test.ts`・`account-delete.test.ts`・`log-safety.test.ts`・`verify-restore.test.ts`・`schema.test.ts` の変更
- Vitest(jsdom): `covers.test.tsx`(変更。飾りの描画・XSS・0 個で 027 と同じ DOM)、`cover-editor.test.tsx`(新規。画面の操作・キーボード・下書き・保存の失敗)、`notebook.test.tsx`・`notebook-covers.test.tsx`(変更。入り口と飾りの受け渡し)、`draft-store` の既存テスト(キーの追加)
- Playwright(Chromium・Firefox・WebKit・mobile-360): `e2e/cover-decorations.spec.ts`(新規。US1〜US5、ドラッグ・ピンチ・キーボード、360px・拡大200%、CSP の違反 0 件、外部への要求 0 件、端末のストレージ)、`e2e/accessibility.spec.ts`(変更。編集画面と飾りのある表紙を axe の対象に)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 023・027 の SC(ノート・表紙の一覧の表示)を維持する。追加は、ノートで主キーによる1行の読み取り、一覧で `user_id IN (最大 50)` の1回の読み取りと最大 50 件の復号(各 1 KiB 程度)。既存の `apps/server/tests/perf/notebook.perf.test.ts` を変えずに通す

**Constraints**:
- CSP を変えない(`style-src 'self'` のまま。research.md §5)。外部の資源・通信なし(FR-028)
- 027 の表紙の板・リング・ラベル、裏表紙、めくり、URL、表紙の一覧の範囲・並びを変えない(FR-030)
- 幅 360px 以上・拡大200%で横スクロールなし。操作のボタンは縦横 44px 以上(FR-011、FR-012)
- 閲覧範囲を広げない(FR-019、FR-029)

**Scale/Scope**: 共有: 新規 `cover.ts`、変更 `api.ts`・`index.ts`。サーバー: 新規 `cover/repository.ts`・`cover/routes.ts`・マイグレーション、変更 `schema.ts`・`app.ts`・`social/notebook.ts`・`diaries/export.ts`・`platform/db/verify-restore.ts`・`scripts/verify-encryption.ts`。Web: 新規 `features/cover/CoverEditorPage.tsx`・`cover-editor-state.ts`・`use-cover-gestures.ts`、変更 `Covers.tsx`・`Notebook.tsx`・`FeedPage.tsx`・`routes.tsx`・`draft-store.ts`・`use-leave-guard.ts`・`import.ts`・`ProfilePage.tsx`(インポートの結果)・`PrivacyPage.tsx`・`styles.css`。文書: `docs/export-format.md`、ADR-0024

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 表紙の飾り(種類・文字・位置・大きさ・重なり順) | サーバーの `cover_decorations.content_enc`(暗号文) | 日記データと同じ扱い。AES-256-GCM、AAD に種別と持ち主。本人と、ノートを閲覧できるフォロー中の人にだけ返す。エクスポートに含み、退会で消す |
| 飾りの有無 | `cover_decorations` の行の有無(DB の中だけ) | API では、閲覧できる人にだけ `coverDecorations`(空の配列を含む)として返す。閲覧できない人への応答は飾りの有無で変わらない |
| 編集中の下書き | 端末の IndexedDB `diary-drafts` / `<user>:cover` | 保存前の入力内容の一時保持(憲章 II の例外)。保存・キャンセル・破棄・ログアウトで消す。サーバーへ送らない |
| 表示中の飾り | 画面の state と DOM | 保存しない。`localStorage`・`sessionStorage` に書かない |
| エクスポートの `coverDecorations` | 利用者が受け取る ZIP | 本人の要求でだけ作る(既存の `GET /me/export`) |

新しい個人情報は扱わない(FR-027)。飾りに作成・更新の日時を付けない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **閲覧できない人に飾り(有無・個数・内容)が漏れる**(承認前・非公開・ブロック・フォロー解除・存在しない利用者)(FR-029) | 飾りは既存の2つの応答にだけ加え、それぞれ既存の閲覧条件(`viewableOwnerCondition`・`feedOwnerCondition`)で所有者を絞ったあとで読む。ノートの 404 は飾りを読む前に返る。専用の閲覧の経路を作らない(research.md §4) | `cover-visibility.test.ts`: 各条件で 404・一覧外、飾りのある所有者とない所有者の 404 の状態・本文・`content-length` が同一、フォロー解除・ブロック・非公開への変更の直後に見えなくなる(SC-006) |
| T2 | **表紙を表示しない経路に飾りが流れる**(プロフィール・日記の一覧・検索・共有) | `UserSummary`・`Diary` に加えない。`coverDecorations` を写すのは `notebook.ts` の2箇所だけ | `cover-visibility.test.ts`: 飾りの文字がこれらの応答に含まれない |
| T3 | **他人の飾りの作成・変更・削除**(FR-002) | 書き込みは `PUT /me/cover` だけで、対象はセッションの本人。`:handle` を受け取る書き込みの経路を作らない | `cover.test.ts`: `PUT/POST/DELETE /users/:handle/cover` が 404、他人の飾りが変わらない |
| T4 | **飾りの文字によるスクリプト・マークアップの実行(XSS)**(FR-017) | React の文字列として描く。`dangerouslySetInnerHTML` を使わない。`aria-label`・`aria-describedby` の補足も文字列 | `covers.test.tsx`・`cover-editor.test.tsx`(`<img src=x onerror=…>` などが文字のまま、要素が作られない)、E2E |
| T5 | **CSS の注入・CSP の緩和**(位置・大きさの値) | 値は Zod で有限の数・範囲を確かめ、数値として CSS のカスタムプロパティに入れる。利用者の文字列を CSS に入れない。`style` は CSSOM で設定し、CSP(`style-src 'self'`)を変えない(ADR-0024 決定 9) | `cover.test.ts`(文字列・`NaN`・`Infinity`・範囲外は 422)、E2E(`securitypolicyviolation` が 0 件)、`security-headers.test.ts`(CSP が変わらない) |
| T6 | **不正・巨大な入力による DoS・保存の破損**(結合文字を連ねた長い書記素、21 個以上、未知のキー) | `bodyLimit` 64 KiB、`coverDecorationsSchema`(strict、0〜20 個、書記素 1〜50、UTF-16 の長さ 200 以下、制御文字なし)。違反は 422 で何も保存しない | `cover.test.ts` |
| T7 | **インポートのファイルの不正な飾り**(範囲外・型違い・多すぎ・未知のキー)(FR-024) | 画面で `coverDecorationSchema` で1つずつ確かめ、不正な飾りは取り込まず理由を示す。サーバーも同じ規則で再検証する(二重の検証)。既存の飾りを上書きしない | `import.test.ts`(data-model・contracts/export-format.md の各行)、`cover.test.ts` |
| T8 | **飾りの平文が DB・ログ・エラーに残る**(FR-020、FR-026) | 暗号文だけを保存。422 は欄の名前とコードだけ。復号の失敗のメッセージに内容を含めない | `cover-storage.test.ts`(DB の生の値に平文がない)、`log-safety.test.ts`、`npm run verify:encryption` |
| T9 | **暗号文の入れ替え**(他の利用者の行・他の種別の暗号文を移す) | AAD `cover.decorations:<user_id>` | `cover-storage.test.ts`(行の `content_enc` を他人の行へ写すと読み込みが失敗する) |
| T10 | **端末に飾りが残る**(共用の端末)(FR-022、憲章 II) | 下書きは保存前だけ、`<user>:cover` の1件。保存・キャンセル・破棄・ログアウトで消す。保存済みの飾り(表示用)は端末に書かない | `cover-editor.test.tsx`、E2E(保存・キャンセル後に IndexedDB の `<user>:cover` がない、`localStorage`・`sessionStorage` が空)(US5-4) |
| T11 | **外部の資源の読み込み・外部への送信**(絵文字の画像・フォント)(FR-003a、FR-028) | 端末の絵文字フォントだけ。画像・ウェブフォントを追加しない。アナリティクスなし | E2E(同じ配信元以外への要求が 0 件) |
| T12 | **退会後に飾りが残る**(FR-025) | `ON DELETE CASCADE`(`DELETE /me` の既存のトランザクション) | `account-delete.test.ts` |
| T13 | **暗号文の長さから個数・文字数の目安が分かる** | 受け入れる(日記の本文・タグと同じ性質。ADR-0024 の影響)。DB への運用者のアクセスは既存の記録の対象(憲章 II) | ADR-0024 に記録 |
| T14 | **新しい依存の脆弱性** | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。外部から入る値(API の本文、インポートのファイル、下書き)を共有の規則で検証する(T5〜T7)。CSP を変えない(T5)。依存の追加なし(T14) |
| II. サーバー保存とデータの最小化 | PASS | 飾りはサーバーが正本で、内容を暗号化して保存する(ADR-0024)。日時の列・変更の履歴を持たない。0 個は行を消す。新しい個人情報なし(FR-027)。端末には保存前の下書きだけ(憲章 II の例外の範囲)。退会で CASCADE |
| III. プライバシー保護 | PASS | 提供は既存の閲覧条件の範囲だけで、閲覧できない人には有無も出さない(T1、T2)。ログ・エラーに内容を出さない(T8)。外部への送信・外部の資源なし(T11)。プライバシーポリシーの画面に追記(research.md §12) |
| IV. データの保全と可搬性 | PASS | 下書きでタブの終了・保存の失敗から守る(FR-021、FR-022)。エクスポートに加え、schemaVersion 5 にし、1〜4 も取り込める(FR-023)。保存形式の追加はテーブルの追加だけで、既存のデータを変えないことをマイグレーションのテストで確かめる。「すべての飾りを消す」は確認する(FR-008)。インポートで既存の飾りを上書きしない |
| V. TDD | PASS | tasks.md で各実装タスクの前に失敗するテストのタスクを置く。既存テストの期待値の変更(`NotebookSlice`・`NotebookCover` の `coverDecorations`、エクスポートの版 5)は、tasks.md の「既存テストの変更の記録」に理由を書いて置き換える(緩めない) |
| VI. KISS・YAGNI | PASS | 1人1行の暗号文、配列の順番で重なり順、0 個は行なし、書き込みは `PUT` 1つ、閲覧は既存の応答への追加。依存なし(Pointer Events・`Intl.Segmenter`・`\p{RGI_Emoji}`・`cqw` は標準)。色・書体・回転・Undo などの仕様外の機能を作らない |
| VII. DRY | PASS | 飾りの規則は `packages/shared/src/cover.ts` の1箇所。封印・解釈は `cover/repository.ts` の1箇所。描画は `CoverDecorationLayer` の1箇所で、表示と編集で共有。閲覧条件は既存の述語を使う。下書きは既存のストア |
| VIII. 明示的なエラー処理 | PASS | 不正な値は 422 で何も保存しない(補正しない)。保存された暗号文の不正は応答の失敗にし、飾りのない表紙として見せない。保存の失敗・接続なしを示し、編集中の内容を残す。不正な下書きは復元せず消さずに示す。編集画面の `GET` の失敗で空の表紙から始めない。空白だけのテキストの除外は spec(FR-010)が定めた扱いで、利用者に知らせる |
| Web プラットフォーム要件 | PASS | 360px・拡大200%で横スクロールなし。キーボードとボタンだけで全操作(FR-012、FR-013、WCAG 2.5.1)。44px 以上。コントラストを確かめる |
| 開発ワークフロー(ADR) | PASS | 保存形式・データ構造とセキュリティの判断(閲覧範囲、CSP の下での表示)を ADR-0024 に記録 |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec が計画に任せたこと、計画で決めたこと)

- **保存形式**: 1人1行の暗号文。位置・大きさも暗号化する。日時の列なし。0 個は行なし(ADR-0024、research.md §1)。
- **「大きさ」の意味**: 文字の大きさ(フォントサイズ)の、表紙の板の幅に対する割合。5%〜100%(research.md §2)。
- **重なり順**: 配列の順番。
- **テキストの使えない文字**: 改行に加え、制御文字・`U+2028`・`U+2029`(「改行を含まない1行」の具体化。research.md §2)。
- **閲覧者への提供**: 既存のノート・表紙の一覧の応答に加える。専用の経路なし(research.md §4)。
- **「表紙の読み込みに飾りの取得だけ失敗した場合」(spec Edge Cases)**: 飾りは表紙の応答と同じ応答で届くため、飾りの解釈の失敗は表紙の読み込みの失敗として示す(既存の失敗の表示)。飾りのない表紙として見せない(research.md §10)。
- **編集画面の場所**: 新しいルート `/cover/edit`。入り口は自分のノートの表紙の下の「表紙を編集」。「すべての飾りを消す」も自分の表紙の下に置く(contracts/ui.md §2)。
- **操作の刻み**: 移動 2%(Shift で 10%)、大きさ 1.2 倍、追加時の大きさ 12%(data-model.md §1)。
- **インポートで既存の飾りがあるとき**: 上書きせずに飛ばして知らせる(research.md §8)。
- **書き込みの大きさの上限**: 64 KiB(research.md §3)。
- **1つの飾りの UTF-16 の長さの上限**: 200(Spec Auditor M1。根拠は data-model.md §1)。
- **下書きの書き込みの頻度**: ドラッグ・ピンチは操作の終わりで、ボタン・キー・文字の変更は 300ms 間引いて書く(Spec Auditor L3。data-model.md §3)。

## 既存仕様との関係

| 仕様 | 関係 |
|---|---|
| 027 FR-007、FR-025(全員同じ表紙、デザインの選択を保存しない) | 飾りの部分だけ本仕様で置き換える(spec「既存の仕様との関係」)。板・リング・ラベルは変えない |
| 027 contracts/ui.md(表紙の部品の中にフォーカスできる要素を置かない) | 保つ。「表紙を編集」は表紙の部品の外(ページの領域の下)に置く。編集画面の飾りのボタンは編集画面だけ |
| 027・023 contracts/api.md(`NotebookSlice`・`NotebookCover`) | `coverDecorations` を加える(後方互換の追加) |
| 001・010・022 エクスポート(schemaVersion 4) | 5 に上げる。1〜4 も取り込める |
| 001 FR-017・ADR-0007(書きかけの一時保持) | 同じストアに `<user>:cover` を加える。データベース・バージョンは変えない |
| 011 `useLeaveGuard` | 文言を引数で受け取れるようにして使う。コメントの既存の文言・動作は変えない |

## Project Structure

### Documentation (this feature)

```text
specs/035-cover-story-decorations/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 飾りの値・テーブル・下書き・API の型・編集の状態・エクスポート
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   ├── api.md           # Phase 1: GET/PUT /me/cover、ノート・表紙の一覧の追加分
│   ├── ui.md            # Phase 1: 飾りの表示・入り口・編集画面の契約
│   └── export-format.md # Phase 1: schemaVersion 5 の改訂分
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks)
docs/adr/0024-cover-decorations-storage.md   # 保存形式・閲覧範囲・エクスポート・表示の方式
```

### Source Code (repository root)

```text
packages/shared/
├── src/cover.ts                      # 新規: CoverDecoration の型・定数・Zod の規則・isSingleEmoji・clamp
├── src/api.ts                        # 変更: CoverDecorations、NotebookCover・NotebookSlice の coverDecorations
├── src/index.ts                      # 変更: cover.ts を公開
└── tests/cover.test.ts               # 新規

apps/server/
├── drizzle/0005_cover_decorations.sql  # 新規(drizzle-kit generate)と meta
├── src/platform/db/schema.ts         # 変更: coverDecorations テーブル
├── src/cover/repository.ts           # 新規: sealCover・readCover・loadCover・saveCover・coversFor
├── src/cover/routes.ts               # 新規: GET/PUT /me/cover
├── src/app.ts                        # 変更: coverRoutes の登録
├── src/social/notebook.ts            # 変更: coverDecorations の付加(ノート・表紙の一覧)、一覧の読み取り専用トランザクション
├── src/diaries/export.ts             # 変更: schemaVersion 5、coverDecorations
├── src/platform/db/verify-restore.ts # 変更: 飾りの復号の確認
└── tests/integration/
    ├── cover.test.ts                 # 新規
    ├── cover-storage.test.ts         # 新規
    ├── cover-visibility.test.ts      # 新規
    ├── cover-migration.test.ts       # 新規
    └── (変更) notebook-pages / notebook-covers / export / account-delete / log-safety / verify-restore / schema

scripts/verify-encryption.ts          # 変更: 飾りのテキスト

apps/web/
├── src/features/cover/
│   ├── CoverEditorPage.tsx           # 新規: 編集画面
│   ├── cover-editor-state.ts         # 新規: reducer
│   └── use-cover-gestures.ts         # 新規: ドラッグ・ピンチ(Pointer Events)
├── src/features/notebook/Covers.tsx  # 変更: decorations、CoverDecorationLayer
├── src/features/notebook/Notebook.tsx# 変更: coverDecorations の受け渡し、「表紙を編集」「すべての飾りを消す」
├── src/features/social/FeedPage.tsx  # 変更: coverDecorations、aria-describedby
├── src/features/profile/import.ts    # 変更: schemaVersion 5
├── src/features/profile/ProfilePage.tsx # 変更: インポートの結果に飾りの結果
├── src/features/legal/PrivacyPage.tsx   # 変更: 保存するデータの説明
├── src/lib/draft-store.ts            # 変更: saveCoverDraft・loadCoverDraft・clearCoverDraft
├── src/lib/use-leave-guard.ts        # 変更: 文言を引数で
├── src/routes.tsx                    # 変更: /cover/edit
├── src/styles.css                    # 変更: 飾りの層・飾り・編集画面
└── tests/
    ├── cover-editor-state.test.ts    # 新規
    ├── cover-editor.test.tsx         # 新規
    └── (変更) covers / notebook / notebook-covers / cover-look / import / draft-store に関わるテスト

e2e/
├── cover-decorations.spec.ts         # 新規
└── accessibility.spec.ts             # 変更

docs/export-format.md                 # 変更: schemaVersion 5
```

**Structure Decision**: 既存の npm workspaces の構成のまま。サーバーに飾りの機能のディレクトリ `cover/` を、Web に `features/cover/` を加え、表示の部品は 027 の `Covers.tsx` を広げる。

## Complexity Tracking

違反なし。
