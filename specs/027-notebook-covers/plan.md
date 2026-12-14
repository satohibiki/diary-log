# Implementation Plan: 日記帳(ノート)に表紙と裏表紙を付け、めくる操作を矢印にする

**Branch**: `027-notebook-covers` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/027-notebook-covers/spec.md`

## Summary

023 のノート(`Notebook.tsx`)の両端に**表紙**と**裏表紙**を加え、「みんなの日記」の表紙の一覧を同じ表紙の見た目にし、めくるボタンをページの紙の上の外側の矢印にする。

- **表紙・裏表紙の部品**: `apps/web/src/features/notebook/Covers.tsx`(新規)に `FrontCover`(ラベル付き)と `BackCover`(ラベルなし)を作り、「みんなの日記」の一覧とノートの中の両方で使う(憲章 VII、spec Key Entities「同じ見た目」)(research.md §1)。
- **見た目**: **CSS だけ**で描く。板は固定の「くすんだ青」(`#4f74a0`)の四隅が小さく丸い板、左端のリングと綴じ穴は 024 の SVG のタイル(`notebook-ring.svg`)とリングの値(`--ring-pitch` など)をそのまま使い、表紙の後ろの紙の束は `.diary-page` と同じ `box-shadow` の重なりで描く。ラベルは生成りの長方形に二重の細い線の枠(題箋)。新しい画像・依存は追加しない(research.md §2、§3)。
- **ノートの位置**: 今の状態 `index` の両端(`-1` = 古い側、`items.length` = 新しい側)は「仮のページ」だけを表していた。これを「**その側の端が確認済み(`end`)なら表紙/裏表紙、そうでなければ仮のページ**」と読み替える。これで「最初のページから前 = 表紙」「表紙は端の確認ができたときだけ」(FR-011、FR-015)が状態の型を増やさずに成り立つ(research.md §4)。
- **めくる動き**: 024 の「めくりの枠」と `turnLayers()` を使い、めくる紙(`leaf`)・下に敷く紙(`under`)に表紙・裏表紙も入れられるようにする。最初のページ→表紙は表紙が左から返ってきて重なり、表紙→最初のページは表紙が左へ返る、最後のページ→裏表紙は最後の紙が左へ返る、裏表紙→最後のページは最後の紙が左から返ってくる(FR-016、research.md §5)。
- **URL**: `/users/:handle?cover=front`(表紙)、`/users/:handle?cover=back`(裏表紙)。`date` と同時の指定、`cover` の複数指定、`front`/`back` 以外の値は「このページは開けません」(FR-017、research.md §6)。
- **API(変更)**: `GET /users/:handle/notebook` に、(1) 最も古い側から読む指定 `start=oldest`(`?cover=front` で開くため)と、(2) 応答の `latestDate`(閲覧者が閲覧できる日記のうち最新の日付。表紙のラベル用)を加える。どちらも同じ閲覧条件(`viewableOwnerCondition`)で、閲覧できる範囲を広げない(FR-026、research.md §7)。
- **矢印のボタン**: 今の `nav.notebook__controls` をページの領域(`.notebook__stage`)の**前**へ移し、左端に「前のページ」、右端に「次のページ」の矢印のボタン(縦横 44px 以上、`aria-label`、矢印は `aria-hidden` の SVG)を1行で並べる。「最初のページです」「最後のページです」の文字を取り除く(FR-020〜FR-023、research.md §8)。
- **読み上げ**: 表紙では「〇〇さんのノートの表紙。最新 2026年1月5日。これより前のページはありません」、裏表紙では「裏表紙。これより後ろのページはありません」を、今の `aria-live` の文に出す(FR-018)。
- **依存・保存**: 依存の追加なし。DDL・保存形式・端末のストレージの変更なし。新しい個人情報なし。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(`useSearchParams`)、Vite 8(Web)、Hono・Drizzle ORM・Zod(サーバー)
- 追加: なし(research.md §9)

**Storage**: PostgreSQL(既存)。DDL・マイグレーションの変更なし。`latestDate` は既存の `diaries.diary_date` の `max()` を読むだけ

**Testing**:
- Vitest(Node・サーバーの統合): `apps/server/tests/integration/notebook-pages.test.ts` に `start=oldest`・`latestDate`・指定の重複(422)
- Vitest(Node): `notebook-state.test.ts`(表紙・裏表紙の位置、`canFlip`、`loaded`、`flip`/`turnLayers` の表紙・裏表紙)、`notebook-url.test.ts`(新規。URL の解釈と書き出し)、`cover-look.test.ts`(新規。板・ラベルの色のコントラスト、`styles.css` の値)
- Vitest(jsdom): `notebook.test.tsx`(表紙・裏表紙の表示、矢印のボタン、読み上げ、URL、読み込み中・失敗で表紙を出さない)、`notebook-covers.test.tsx`(みんなの日記の表紙の構成)
- Playwright(Chromium・Firefox・WebKit・mobile-360): `e2e/notebook-covers.spec.ts`(新規。US1〜US4 の受け入れ条件、めくりの動き、360px・拡大200%、ダークモード)。既存の `notebook.spec.ts`・`my-notebook.spec.ts`・`notebook-look.spec.ts`・`accessibility.spec.ts` のうち端・表紙の見た目を確かめるものは、本仕様で振る舞いが変わるため期待値を置き換える(下の「既存テストの変更」)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 023・025 の SC(開いてから最新のページが表示されるまで)を維持する。`latestDate` の追加は、既存の索引(`user_id, diary_date` の一意制約)を使う `max()` 1回で、応答時間への影響は小さい(research.md §7)。既存の `apps/server/tests/perf/notebook.perf.test.ts` を変えずに通す

**Constraints**:
- CSP を変えない。外部の資源・通信なし。新しい画像は追加せず、024 の SVG を再利用する(FR-006)
- ページ(紙)の見た目、めくる操作の種類と向き、読み込みと先読み、開いたときのページを変えない(FR-029)
- 表紙に載せる情報は、ニックネーム・プロフィール画像・最新の日記の日付だけ(FR-003、FR-026)
- 幅 360px 以上・拡大200%で横スクロールなし(FR-008、FR-022)

**Scale/Scope**: Web: 新規 `Covers.tsx`・`notebook-url.ts`、変更 `Notebook.tsx`・`notebook-state.ts`・`FeedPage.tsx`・`UserPage.tsx`・`icons.tsx`・`styles.css`。サーバー: `social/notebook.ts`。共有: `api.ts` の `NotebookSlice`。テスト: 新規3ファイル、既存6ファイルの変更

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 表紙のラベルの情報(ニックネーム、プロフィール画像、最新の日記の日付) | サーバーの応答 → 画面の state と DOM | 既存の表紙(023)・相手の見出しと同じ情報。ニックネームとプロフィール画像は `GET /users/:handle`(既存)、最新の日付は `GET /feed/notebooks`(既存)または `GET /users/:handle/notebook` の `latestDate`(追加)から得る。保存しない |
| `latestDate`(追加) | `GET /users/:handle/notebook` の応答 | 閲覧者が閲覧できる日記(`viewableOwnerCondition`)の最新の日付だけ。日記が0件なら `null`。件数・日付の一覧は返さない |
| 表示中の位置(日付・表紙・裏表紙) | URL のクエリ(`date` / `cover`)と画面の state | 今の `date` と同じ。サーバー・端末のストレージに書かない(FR-025、FR-028) |
| 表紙・裏表紙の装飾(CSS、024 の SVG) | ビルドの成果物(`/assets/`) | 利用者・日記の内容と関係しない固定の資源 |

新しく保存・送信するデータはない。新しい個人情報も扱わない(FR-025)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **閲覧できない日記の存在・日付が `latestDate` や `start=oldest` で漏れる**(非公開の日記、承認前のフォロー、ブロック) | `latestDate` と `start=oldest` の行は、既存の `readSlice` と同じ `where`(`users.id = owner` かつ `viewableOwnerCondition(viewer)`)で読む。所有者の判定(`resolveVisibleUser`・`canViewDiaries`)を通らなければ今と同じ 404。閲覧条件をここで再定義しない(憲章 VII) | 統合テスト(非公開の日記が最新でも `latestDate` は公開の最新、承認前・ブロックは 404、0件は `null`) |
| T2 | **URL の `cover`・`date` の改ざん**(不正な値、複数指定、両方の指定、長い文字列)による想定外の表示・要求 | `parseNotebookLocation()` で `cover` は `front`/`back` の完全一致だけ、`cover`・`date` はそれぞれ1回まで、同時の指定は不可、`date` は `diaryDateSchema`。不正なら API を呼ばず「このページは開けません」。値をそのまま要求に入れない(`start=oldest` は固定の文字列) | `notebook-url.test.ts`、`notebook.test.tsx`(不正な URL で要求 0 件) |
| T3 | **API のクエリの改ざん**(`start` の不正な値、`start` と `date`/`before`/`after` の同時指定) | `start` は `z.literal('oldest')`。読み始めの指定(`date`・`before`・`after`・`start`)は同時に1つまで、各キー1回まで(既存の `assertSinglePointer` に `start` を加える)。満たさなければ 422 | 統合テスト |
| T4 | ニックネームによるスクリプトの実行(XSS) | ラベルは React の文字列として描く。`dangerouslySetInnerHTML` を使わない | `notebook-covers.test.tsx`・`notebook.test.tsx`(マークアップを含むニックネームが文字のまま) |
| T5 | 表紙の情報・閲覧した位置が端末・ログ・外部に残る | state はメモリだけ。`localStorage`・`sessionStorage`・IndexedDB に書かない。ログ・エラーメッセージに出さない。外部へ通信しない | E2E(端末のストレージが空、同じ配信元以外への要求 0 件) |
| T6 | 表紙・裏表紙の装飾が外部の資源を読み込む | CSS と既存の SVG(同じ配信元の `/assets/`)だけ。CSP を変えない | E2E(外部への要求 0 件)、既存の `paper-look.test.ts` |
| T7 | 失敗・読み込み中を「端」(表紙・裏表紙)として見せ、日記がないと誤解させる(憲章 VIII) | 表紙・裏表紙は、その側の端の状態が `end`(サーバーが `hasOlder`/`hasNewer` を `false` と返した)のときだけ。`loading`・`failed`・`gone` は今と同じ仮のページ | `notebook-state.test.ts`、`notebook.test.tsx`、E2E(SC-005) |
| T8 | めくる紙の写し(表紙の写し)が読み上げ・フォーカスの対象になる | 024 と同じ枠(`aria-hidden`・`inert`)の中に置く。写しの表紙にリンク・ボタンを置かない | `notebook.test.tsx`(枠の中にフォーカスできる要素がない) |
| T9 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |
| T10 | 特定の商品のノートの意匠の利用 | ロゴ・商標・特有の柄を使わない。単色の板・既存の手描きのリングだけ | レビュー(contracts/ui.md の見た目の契約) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。URL(`cover`・`date`)と API のクエリ(`start`)を検証する(T2、T3)。CSP を変えない。依存の追加なし |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・個人情報・端末への保持を増やさない。表紙のデザインの選択を作らない(FR-007、FR-025) |
| III. プライバシー保護 | PASS | 表紙の情報は今の表紙・相手の見出しで見られる範囲だけ。`latestDate` は閲覧できる日記に限る(T1)。外部への通信・ログへの出力なし |
| IV. データの保全と可搬性 | PASS(該当なし) | 保存形式・エクスポート・インポート・入力中の保護を変えない |
| V. TDD | PASS | tasks.md で各実装タスクの前に失敗するテストのタスクを置く。023・024・025 の既存テストのうち、端でめくれないこと・表紙にリングがないことを確かめるものは、本仕様(FR-001、FR-011〜FR-014、FR-020)で振る舞いが変わるため、tasks.md の「既存テストの変更の記録」に理由を書いて新しい期待値に置き換える(緩めない) |
| VI. KISS・YAGNI | PASS | 状態の型に新しい位置の種類を足さず、`index` の両端の読み替えで表紙・裏表紙を表す(research.md §4)。表紙は CSS と既存の SVG だけで描き、画像・依存を足さない。表紙のデザインの選択・閉じる操作など仕様外の機能を作らない |
| VII. DRY | PASS | 表紙の見た目は `Covers.tsx` の1箇所で定義し、一覧とノートで使う。リングの値は `.diary-page` の既存の定義を表紙と共有する(定義場所は1つ)。URL の解釈・書き出しは `notebook-url.ts` の1箇所。閲覧条件は既存の `viewableOwnerCondition` を使う |
| VIII. 明示的なエラー処理 | PASS | 読み込み中・失敗は今の仮のページで示し、表紙・裏表紙として見せない(T7)。`latestDate` が応答にない・型が違うときは読み込みの失敗にする(既存の `toItems` の検証と同じ扱い)。表紙のプロフィール画像の失敗は既存の `AuthorIcon` の既定のアイコンへの置き換え(021 FR-009 に定めたフォールバック)、装飾の画像の失敗は表示されないだけ(spec Edge Cases に通知不要と明記) |
| Web プラットフォーム要件 | PASS | 矢印のボタンはキーボードで操作でき、縦横 44px 以上(FR-021)。360px と拡大200%で横スクロールなし。ライト・ダークでコントラストを満たす(FR-007a) |
| 開発ワークフロー(ADR) | PASS(ADR 不要) | 実行時依存の追加・保存形式の変更・セキュリティの新しい判断・憲章からの逸脱はない。API のクエリの追加は 023 の ADR-0022 の設計(同じ閲覧条件・同じ検証)の範囲内(research.md §10) |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec が計画に任せたこと、計画で決めたこと)

- **表紙・裏表紙の色・質感・ラベルの形**(FR-001〜FR-007 で計画に任せられた): 板は固定の `#4f74a0`(くすんだ青)の単色に、わずかな縦の濃淡(CSS のグラデーション)で厚紙の質感を出す。角の丸みは 0.5rem(紙と同じ)、板の縁は 2px の濃い色で紙より厚く見せる。ラベルは生成り(`#fffdf3`)に濃い文字(`#222`)、二重の細い線の枠。ライト・ダークで同じ固定の色(024 で紙の色を固定した考え方に合わせる)。コントラストは research.md §3 の計算と `cover-look.test.ts` で確かめる。
- **表紙の URL の形**(FR-017 で計画に任せられた): `?cover=front` / `?cover=back`(research.md §6)。
- **表紙に表示する最新の日付の出どころ**: ノートの中では、API の応答の `latestDate`(追加)を使う。`?date=` や `?cover=front` で開いたとき、読み込んだ範囲に最新の日記が入っていないことがあるため(research.md §7)。
- **仮のページから端が確認されたとき**: 古い側の仮のページで読み込みが終わり、古い日記がなかった(`hasOlder: false`、0件)ときは、最初の日記のページへ戻さず、その位置の**表紙**を表示する。新しい側も同じく**裏表紙**を表示する。今(023)は隣の日記のページへ戻していたが、利用者は端より外へめくろうとしていたため、そこにある表紙・裏表紙を出すのが自然であり、状態の扱いも単純になる(research.md §4)。023 の単体テストのこの部分は変える(tasks.md に記録)。
- **矢印の記号**: 文字(←・→)ではなく、`icons.tsx` に加える SVG の矢印(山形)。書体によって大きさ・位置が変わらないため(research.md §8)。
- **「みんなの日記」の表紙の大きさ**: 一覧では 1冊の幅を 10〜15rem、縦横比 3:4 にし、画面幅に応じて並ぶ数を変える(360px では2列)。ノートの中の表紙は、ページの紙と同じ幅・同じ外側の余白で、縦横比 3:4(research.md §2)。
- **既存の `.notebook-cover` の見た目**: 023 の枠線のカードの CSS は取り除き、`Covers.tsx` の板の見た目に置き換える。リンクの構成(1冊1つのリンク、読み上げの名前)とクラス名 `.notebook-cover`(リンク)は残す。

## 既存仕様との関係

| 仕様 | 関係 |
|---|---|
| 023 FR-009(端で使えない状態と「最初のページです」「最後のページです」) | 本仕様の FR-011〜FR-014、FR-020 で置き換える。`isFirst`/`isLast` を取り除き、`frontCover`/`backCover` の判定にする |
| 023 FR-001a(表紙の情報) | 変えない。見た目だけを置き換える |
| 023 FR-016、FR-017(URL の `date`、不正な値) | `cover` を同じ扱いで加える。`date` の扱いは変えない |
| 023 contracts/api.md(`GET /users/:handle/notebook`) | `start=oldest` と `latestDate` を加える(後方互換。既存の指定の読み方は変えない) |
| 024 FR-009(023 の表紙の見た目は変えない) | 本仕様 FR-001 で置き換える。`e2e/notebook-look.spec.ts` (C12) の期待値を変える |
| 024 FR-016〜FR-022(めくる動き) | 同じ枠・同じ動き(`notebook-turn-next`/`-prev`、400ms)を表紙・裏表紙にも使う。紙の見た目は変えない |
| 025 FR-005、FR-008、FR-010、FR-014 | 自分のノートは同じ `Notebook` のため、表紙・裏表紙・矢印が自動的に付く。0件の表示・一覧に自分を加えないことは変えない |

## Project Structure

### Documentation (this feature)

```text
specs/027-notebook-covers/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 保存するデータはない。画面の状態・URL・API の型、見た目の値
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   ├── api.md           # Phase 1: GET /users/:handle/notebook の追加分
│   └── ui.md            # Phase 1: 表紙・裏表紙・矢印のボタン・URL・読み上げの契約
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
packages/shared/src/
└── api.ts                          # 変更: NotebookSlice に latestDate: string | null

apps/server/
├── src/social/notebook.ts          # 変更: start=oldest、latestDate、assertSinglePointer に start
└── tests/integration/
    └── notebook-pages.test.ts      # 変更: start=oldest・latestDate・422 のテスト、既存の toEqual に latestDate

apps/web/
├── src/
│   ├── components/icons.tsx        # 変更: ArrowLeftIcon・ArrowRightIcon
│   ├── styles.css                  # 変更: 表紙・裏表紙(.cover-board ほか)、一覧の .notebook-covers、矢印の .notebook__controls・.notebook__arrow、リングの値の共有
│   └── features/
│       ├── notebook/
│       │   ├── Covers.tsx          # 新規: FrontCover・BackCover
│       │   ├── notebook-url.ts     # 新規: URL のクエリ ⇄ 表示中の位置(parseNotebookLocation・locationQuery)
│       │   ├── notebook-state.ts   # 変更: frontCover・backCover・canFlip・loaded・flip・turnLayers・positionOf、latestDate
│       │   └── Notebook.tsx        # 変更: 表紙・裏表紙の表示、矢印のボタンの位置、読み上げ、URL の cover、owner を受け取る
│       └── social/
│           ├── FeedPage.tsx        # 変更: FrontCover で表紙を描く
│           └── UserPage.tsx        # 変更: Notebook に owner(UserSummary)を渡す
└── tests/
    ├── notebook-url.test.ts        # 新規
    ├── cover-look.test.ts          # 新規: 板・ラベル・縁の色のコントラスト
    ├── notebook-state.test.ts      # 変更
    ├── notebook.test.tsx           # 変更
    └── notebook-covers.test.tsx    # 変更: 表紙の構成(板・ラベル)

e2e/
├── notebook-covers.spec.ts         # 新規: 027 の受け入れ条件
├── notebook.spec.ts                # 変更: 端の期待値(023 US2-3・US2-4 ほか)
├── my-notebook.spec.ts             # 変更: 端の期待値(025 US2-2・US2-3、1件のノート)
├── notebook-look.spec.ts           # 変更: (C12) 表紙にリングが付く
└── accessibility.spec.ts           # 変更: 表紙・裏表紙の画面を axe の対象に加える
```

**Structure Decision**: 既存の npm workspaces の構成のまま。ノートの部品(`features/notebook/`)に表紙の部品と URL の解釈を加え、サーバーは既存のノートの API に読み方を1つと応答の値を1つ加える。DDL・マイグレーションはない。

## Complexity Tracking

違反なし。
