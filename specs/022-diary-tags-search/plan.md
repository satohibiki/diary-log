# Implementation Plan: 日記のタグ付けと、タグ・本文キーワードによる日記の検索

**Branch**: `022-diary-tags-search` | **Date**: 2026-12-11 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/022-diary-tags-search/spec.md`

## Summary

自分の日記に 0〜10 個のタグを付け、タグ(正規化後の完全一致)と本文のキーワード(部分一致)で、自分の日記と、承認済みでフォロー中の人の閲覧できる日記を検索できるようにする。タグは本人と、日記を閲覧できる承認済みフォロワーに表示する。

- **保存形式**: タグは暗号化した内容の JSON(`content_enc`)に `tags: string[]` として入れる。平文の列・別テーブル・ブラインドインデックスは作らない。DDL は変えない。`tags` のない既存の JSON は「タグなし」と読む(research.md §1〜§3、ADR-0020)。
- **正規化・検証**: NFKC → 先頭の `#` を除く。同一性は小文字化したキー。規則は `packages/shared/src/tags.ts` の1箇所に置き、ブラウザ・サーバー・インポートで共有する(research.md §2)。
- **検索の方法**: `viewableOwnerCondition` で閲覧できる日記だけを SQL で絞り、新しい順に 500 件ずつ読んで復号・照合する。走査では構造だけを確かめ(書記素を数えない)、応答に含める行だけを完全に検証する。最悪の場合(約 40,000 件・一致 0 件)の見積もりは約 1.3 秒で、計測のタスクで確かめる(research.md §4、ADR-0021)。
- **閲覧範囲の再利用**: 検索の対象は既存の `viewableOwnerCondition`、タグの表示は既存の `toDiary` の1箇所。取り消しは要求ごとの評価で即時に反映する(research.md §5)。
- **検索語の扱い**: `POST /api/v1/search`(本文で条件を送る)。画面の URL は `/search` だけでクエリを使わず、タグの受け渡しはメモリ上で行う。入力候補は本人のタグを一括で取得してブラウザで絞り込む(research.md §6)。
- **API**: `POST /search`(新規)、`GET /me/tags`(新規)、作成・編集に任意の `tags` 欄、`Diary` に `tags`(contracts/api.md)。
- **画面**: 記入画面の `TagInput`(combobox)と注意書き、`DiaryCard` の `DiaryTags`(押すと検索)、検索画面、共通メニューの「検索」(contracts/ui.md)。
- **エクスポート**: `schemaVersion` 4(各日記に `tags`)。インポートは 1〜3(タグなし)と 4 を受け付け、不正なタグの日記は取り込まずに理由を示す(contracts/export-format.md)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)、Hono、drizzle-orm / drizzle-kit、Zod 4、sharp、fflate
- 追加: なし(research.md §13)

**Storage**: PostgreSQL。**DDL の変更なし**(マイグレーションファイルを追加しない)。`diaries.content_enc` の暗号化された JSON に `tags` を追加する。既存の行は書き換えず、`tags` のない JSON を `[]` として読む(research.md §3)。端末には、記入中のタグを既存の書きかけ(IndexedDB)としてだけ保持する

**Testing**:
- Vitest(共有パッケージの単体): `normalizeTag`・`tagKey`・`matchKey`・`splitTagInput`・`splitKeywords`・`tagSchema`・`tagsSchema`・`tagsFormSchema`・`searchRequestSchema`
- Vitest(サーバーの結合): 保存形式(平文にタグがない、既存の形式の読み込み、不正な JSON)、作成・編集・お気に入りでのタグの保持と競合、`Diary` の `tags`、検索(タグ・キーワード・組み合わせ・正規化・並び・カーソル・走査の区切り・閲覧範囲・取り消しの直後・回数制限・エラーの同一性)、入力候補、エクスポート、ログ、退会
- Vitest(jsdom): `TagInput`、`DiaryTags`、記入画面、検索画面、`DiaryList` の `fetchPage`、共通メニュー、書きかけ、インポート(v1〜v4、不正なタグ)、共有の内容にタグがない
- Playwright(Chromium、WebKit): タグ付け、検索、タグからの検索、フォロー中の人の日記、取り消し後、オフライン、キーボード、360px、axe
- 性能(既定のテストとは別に実行): `npm run test:perf`(SC-002)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: SC-002 — 自分 3,650 件 + フォロー中 10 人 × 3,650 件(約 40,000 件)で、検索の応答を 2 秒以内。最悪の場合(一致 0 件)の見積もりは約 1.3 秒(research.md §4)。`npm run test:perf` で計測し、ADR-0021 に記録する。入力候補(`GET /me/tags`)は 3,650 件で 1 秒以内を見積もりの目標とする(010 の実測と同じ程度)

**Constraints**:
- CSP を変えない。外部への通信をしない
- タグ・検索語を平文で保存しない。検索語を保存しない・ログに出さない・URL に載せない(FR-019、FR-021)
- 既存の日記の暗号文を、利用者の操作なしに書き換えない
- 閲覧条件(`viewableOwnerCondition`)・1日1件の一意制約を変えない
- 他人のタグを、日記から切り離した一覧・候補として返さない(FR-009)

**Scale/Scope**: 共有のモジュール1つ(`tags.ts`)と型の追加、サーバーの保存形式・作成・編集・検索 API・候補 API・エクスポートの変更、Web の部品2つ(`TagInput`、`DiaryTags`)と画面1つ(`SearchPage`)の追加、記入画面・`DiaryCard`・`DiaryList`・共通メニュー・書きかけ・インポート・共有の型の変更、公開仕様(`docs/export-format.md`)の改訂、ADR 2件

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| タグ(日記1件ごとに 0〜10 個) | サーバー(`content_enc` の中、暗号化)、応答、ブラウザのメモリ、書きかけ(IndexedDB) | **新規**。本文と同等に機微な内容として扱う(健康・人間関係などを書けるため)。日記データとして暗号化する(FR-021)。平文の列・別テーブル・インデックスを作らない |
| 検索語(タグ・キーワード) | 要求の本文、サーバーのメモリ(要求の処理中だけ)、ブラウザのメモリ | **保存しない**。ログ・エラー・URL・履歴・Web Storage に出さない(FR-019) |
| 本人のタグの一覧(候補用) | 応答(本人のみ)、ブラウザのメモリ | 保存しない。要求のたびに本人の日記を復号して作る |
| 検索結果 | 応答、ブラウザのメモリ | 閲覧を許可された日記だけ。件数の合計は返さない |
| エクスポートのファイル | 利用者の端末 | 各日記に `tags` を含む。本人の操作でのみ作る(既存) |
| 共有の内容 | ブラウザのタブのメモリのみ | タグを含めない(FR-025。型で禁止) |

新しい個人情報は扱わない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | タグが平文で保存・漏えいする(DB のダンプ、バックアップ、SQL インジェクション) | `content_enc` の JSON に入れて AES-256-GCM で暗号化する。平文の列・別テーブル・ブラインドインデックスを作らない(research.md §1) | 結合テスト(行の平文の列・`content_enc` のバイト列にタグの文字列がない)、`npm run verify:encryption` にタグを追加 |
| T2 | **検索で閲覧できない日記の内容・存在が分かる**(非公開・承認待ち・未申請・ブロック・退会・削除) | 対象を `viewableOwnerCondition` で SQL の段階で絞る。検索のための閲覧判定を書かない(research.md §5)。応答は `items` と `nextCursor` だけで、件数の合計・走査件数を返さない | 結合テスト(各関係で 0 件、応答がバイト単位で「該当なし」と同じ) |
| T3 | **応答時間の差から閲覧できない日記の一致が分かる** | 閲覧できない日記は SQL で除かれ、復号・照合されないため、応答時間は閲覧できる日記だけで決まる(research.md §4) | 設計(走査の対象が閲覧条件の後であることをコードとテストで確認) |
| T4 | **検索語がログ・URL・履歴・`Referer`・端末に残る** | `POST` の本文で送る。画面の URL は `/search` だけ。タグの受け渡しはメモリ。`history.state`・Web Storage・IndexedDB に入れない。候補はブラウザで絞り込み、入力中の文字を送らない。ロガーは許可リスト(ルートのパターンのみ)。エラーは項目名とコードだけ(research.md §6) | `log-safety.test.ts`(検索の成功・422・429・失敗で検索語が出ない)、Web の単体テスト(`location`・`history.state`・Storage に検索語がない)、E2E(アドレスバー) |
| T5 | 他人のタグが入力候補・一覧として渡る(相手の関心の集計) | `GET /me/tags` は本人の日記だけ、`:handle` を受け取らない。フォロー中の人のタグは閲覧した日記の上だけに出る(FR-009) | 結合テスト(フォロー中の人のタグが候補にない) |
| T6 | **取り消し後もタグ・結果が見える**(FR-017) | 要求のたびに閲覧条件を評価し、サーバーにも端末にもキャッシュしない。応答は `Cache-Control: no-store`(既存)。表示済みの結果から開くと既存の 404 | 結合テスト(フォロー解除・フォロワーの削除・ブロック・非公開・削除・退会の直後の検索と閲覧) |
| T7 | タグ・検索語によるスクリプトの実行(XSS) | React の文字列として描画し、`dangerouslySetInnerHTML` を使わない。一致箇所の強調表示をしない(HTML を組み立てない)(research.md §8) | Web の単体テスト(`<script>`・`<b>` が文字として出る)、E2E |
| T8 | 不正な入力(巨大な配列・長い文字列・制御文字・不正な JSON) | サーバーで `tagsFormSchema`・`searchRequestSchema` により検証する(上限: タグ 10 個 × 20 文字、キーワード 10 個 × 50 文字、`z.strictObject`)(FR-020) | 共有の単体テスト、結合テスト(422 のコード) |
| T9 | **高コストな検索の繰り返しによる負荷**(1要求で最大約 40,000 件を復号) | 利用者ごとに 1 分あたり 30 回の回数制限。一致が `limit + 1` 件で走査を止める。画像の暗号文を読まない(research.md §4、§12) | 結合テスト(31 回目が 429) |
| T10 | CSRF による検索・タグの変更 | 既存の `apiGuard`(Origin の検証、Content-Type の制限)を通す | `security-headers.test.ts` に `POST /search` を追加 |
| T11 | 改ざんされたインポートファイル(不正なタグ) | 日記ごとに `tagsSchema` で検証し、不正な日記は取り込まず理由を示す。サーバーの作成 API でも同じ検証(FR-022) | `import.test.ts`、結合テスト |
| T12 | 古いインポーター・古い画面がタグを黙って捨てる | 形式のバージョンを 4 に上げる。編集で `tags` を省略したら保存済みのタグを変えない(research.md §9、§10) | `import.test.ts`、結合テスト(`tags` なしの編集でタグが残る) |
| T13 | 日記を返さない応答(カレンダー・反応の一覧・プロフィール・共有)からタグが漏れる | タグを写すのは `toDiary` の1箇所だけ。共有は `ShareFields` に `tags?: never` | 結合テスト(カレンダーの応答にタグがない)、`share-content.test.ts` |
| T14 | 暗号文の長さからタグの情報が分かる | 長さから分かるのは文字数の合計の目安だけで、本文と同じ性質として受け入れる(残るリスク。ADR-0020) | — |
| T15 | 編集・お気に入りの登録/解除の競合でタグが失われる(憲章 IV) | 既存の行ロック(`withLockedDiary`)の中で、保存済みのタグを引き継いで封印し直す | 結合テスト(編集と登録を同時に 20 回、タグが残る) |
| T16 | 削除・退会した日記のタグが残る | タグは日記の行の中にあり、行ごと消える(FR-024) | `account-delete.test.ts`、検索・候補のテスト |
| T17 | 検索の失敗を「0 件」に見せて、利用者が日記を失ったと誤解する | 失敗は 0 件と区別して示し、条件を残す(FR-026、憲章 VIII) | Web の単体テスト、E2E(オフライン) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。外部から入る値(タグ・検索条件・インポート)をサーバーで検証する(T8、T11)。CSP・依存関係を変えない。負荷(T9)・時間差(T3)・URL(T4)という副次的な経路も対策する |
| II. サーバー保存とデータの最小化 | PASS | タグはサーバーに暗号化して保存する(暗号化の例外は日付のみのまま)。検索語・検索履歴・タグの一覧・使用回数を保存しない。個人情報を増やさない。削除・退会で行ごと消える。端末には書きかけのタグだけを既存の例外の範囲で保持し、検索条件は保持しない |
| III. プライバシー保護 | PASS | タグと検索結果は、本人と、本人が公開設定とフォローの承認で許可した閲覧者にだけ提供する(既存の閲覧条件を使い、広げない)。他人のタグの集約を作らない。外部送信なし。ログ・エラーに検索語・タグを出さない。共有に含めない。書く前に見える範囲を示す(FR-016b) |
| IV. データの保全と可搬性 | PASS | 保存形式(JSON の中身)の変更に、既存データ(022 より前・010 より前・008 より前)を使ったテストを伴う。競合・古い画面からの編集でタグを失わない(T12、T15)。エクスポートにタグを含め、公開仕様を改訂し、旧形式の取り込みを続ける。記入中のタグを書きかけで保護する |
| V. TDD | PASS | tasks.md で、各実装タスクの前に失敗するテストのタスクを置く。契約の変更(`tags`・`schemaVersion` 4)に伴う既存テストの期待値の変更は、理由を tasks.md に記録し、期待値を緩めない |
| VI. KISS・YAGNI | PASS | 新しい依存・DDL・インデックス・キャッシュなし。検索は既存の走査の方式を使う。一致箇所の強調・並べ替え・絞り込みの切り替え・タグの管理画面は作らない。部品は2つと画面1つで、一覧は既存の `DiaryList`・`DiaryCard` を再利用する |
| VII. DRY | PASS | 閲覧範囲は `viewableOwnerCondition` の1箇所。タグの規則・正規化・照合の変換は `packages/shared/src/tags.ts` の1箇所。保存された JSON の解釈は `parseStoredJson` の1箇所。タグを応答に出すのは `toDiary` の1箇所。一覧の項目の組み立て(反応の件数・いいねの状態)は feed.ts から関数を切り出して検索と共有する |
| VIII. 明示的なエラー処理 | PASS | 不正なタグ(保存済み・API・インポート)を補わずに失敗にする。サーバーは重複を黙ってまとめない。`tags` のない保存済みの内容を「タグなし」と読むのは spec(FR-023)で定義された扱い。検索の失敗を 0 件として示さない(FR-026) |
| Web プラットフォーム要件 | PASS | タグ欄は combobox のパターンでキーボードと読み上げに対応。件数・該当なし・失敗を読み上げる。360px で横スクロールなし。接続がないときは失敗を示し、条件と入力中のタグを失わない |
| 開発ワークフロー(ADR) | PASS | 保存形式・既存データ・エクスポート形式を ADR-0020、検索の方法と検索語の扱い(セキュリティに関わる判断)を ADR-0021 に記録する。既存データを使った動作確認を quickstart.md §2 に置く |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec の解釈と、計画で決めたこと)

- **インポートで不正なタグの日記の扱い**: 人間の回答 B で確定した(spec の Clarifications「Session 2026-12-11(人間の回答: インポートで条件を満たさないタグ)」、FR-022)。条件を満たさないタグを含む日記は、自動で直さずに取り込まず、日付と理由を示し、残りの日記は取り込む。既存のインポート(008・010)と同じ扱い(research.md §9、contracts/export-format.md、T038・T040)。
- **検索語の上限**: キーワードは 10 個 × 50 書記素まで(spec に定めがないため計画で決定。research.md §7)。
- **回数制限**: 検索は利用者ごとに 1 分あたり 30 回(spec に定めがない。憲章 I による。research.md §12)。
- **一致箇所の強調表示**: 行わない(spec が計画に任せた見た目の調整。research.md §8)。
- **同じ日付の並び**: 日記の ID の降順(既存の一覧と同じ)。
- **候補の表記**: 同じタグの表記が日記によって違う場合(「Travel」と「travel」)、最も新しい日記の表記を候補に出す。

## Project Structure

### Documentation (this feature)

```text
specs/022-diary-tags-search/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: タグ、保存形式、共有の型、照合
├── quickstart.md        # Phase 1: 動作確認の手順(既存データ・性能の確認を含む)
├── contracts/
│   ├── api.md           # Phase 1: POST /search、GET /me/tags、tags 欄、Diary の tags
│   ├── ui.md            # Phase 1: TagInput、DiaryTags、検索画面、共通メニュー
│   └── export-format.md # Phase 1: schemaVersion 4 とインポート
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
packages/shared/
├── src/tags.ts                        # 新規: 正規化・同一性・照合のキー・区切り・tagSchema・tagsSchema・tagsFormSchema・searchRequestSchema
├── src/api.ts                         # Diary に tags、OwnTags
├── src/index.ts                       # tags.ts の公開
└── tests/tags.test.ts                 # 新規

apps/server/
├── src/diaries/repository.ts          # parseStoredJson(新規)、readStored に tags、readSearchFields(新規)、seal・insertDiary・updateDiary に tags、toDiary に tags
├── src/diaries/service.ts             # 作成・編集の tags 欄、setFavorite でタグを引き継ぐ
├── src/diaries/search.ts              # 新規: POST /search(走査・照合・回数制限)
├── src/diaries/tags.ts                # 新規: GET /me/tags
├── src/diaries/export.ts              # schemaVersion 4
├── src/social/feed.ts                 # 一覧の項目の組み立て(反応の件数・いいね)を関数に切り出す(動作は変えない)
├── src/app.ts                         # searchRoutes・tagsRoutes の登録
└── tests/
    ├── integration/tag-storage.test.ts       # 新規: 保存形式、既存データ、作成・編集・お気に入りでの保持、競合
    ├── integration/tag-visibility.test.ts    # 新規: Diary の tags の閲覧範囲(承認済み・未承認・ブロック・非公開・未ログイン)、候補
    ├── integration/search.test.ts            # 新規: 照合・並び・カーソル・走査の区切り・エラー・回数制限
    ├── integration/search-visibility.test.ts # 新規: 閲覧範囲と取り消しの直後(US4)
    ├── integration/export.test.ts / log-safety.test.ts / security-headers.test.ts / account-delete.test.ts / calendar.test.ts / feed.test.ts / diary-create.test.ts / diary-update.test.ts / favorites.test.ts
    └── perf/search.perf.test.ts              # 新規: SC-002 の計測(npm run test:perf)

apps/web/
├── src/
│   ├── features/diary/TagInput.tsx         # 新規: combobox のタグ欄
│   ├── features/diary/DiaryTags.tsx        # 新規: タグの表示(押すと検索)
│   ├── features/diary/DiaryEditor.tsx      # タグ欄、注意書き、tags の送信、書きかけ
│   ├── features/diary/DiaryView.tsx        # DiaryCard に DiaryTags
│   ├── features/search/SearchPage.tsx      # 新規: 検索画面
│   ├── features/search/pending-tag.ts      # 新規: タグの受け渡し(メモリ、1回だけ読む)
│   ├── features/social/DiaryList.tsx       # 任意の fetchPage
│   ├── features/profile/import.ts          # schemaVersion 4
│   ├── features/share/share-content.ts     # ShareFields に tags?: never
│   ├── lib/draft-store.ts                  # Draft に tags
│   ├── lib/own-tags.ts                     # 新規: GET /me/tags の読み込みと前方一致の絞り込み
│   ├── components/Layout.tsx / icons.tsx   # 共通メニューに「検索」
│   ├── routes.tsx                          # /search
│   └── styles.css                          # タグのチップ・タグの表示・検索画面
└── tests/  tag-input.test.tsx・diary-tags.test.tsx・search-page.test.tsx(新規)、diary-editor / diary-view / social /
            app-shell / draft-store / import / share-content の各テストに追加

e2e/diary-tags-search.spec.ts               # 新規
e2e/accessibility.spec.ts                   # 検索画面、タグ付きの記入画面と閲覧画面を追加

scripts/verify-encryption.ts                # タグの平文が DB にないことを確認する
vitest.config.ts / package.json             # server-perf のプロジェクトと npm run test:perf(既定の実行に含めない)

docs/adr/0020-diary-tags-storage.md         # 新規(計画で作成済み)
docs/adr/0021-encrypted-diary-search.md     # 新規(計画で作成済み)
docs/export-format.md                       # schemaVersion 4 に改訂
```

**Structure Decision**: 既存の npm workspaces の構成を変えない。保存形式と API は `apps/server/src/diaries/` に置き、閲覧条件は既存の `social/view-policy.ts` をそのまま使う。画面は既存の `features/diary`・`features/social`(`DiaryList`)を再利用し、検索画面だけを `features/search` に新設する。

## Complexity Tracking

違反がないため、記載なし。
