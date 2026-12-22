---

description: "「1枚の画像」の共有に、日記のタグを含める の実装タスク"
---

# Tasks: 「1枚の画像」の共有に、日記のタグを含める

**Input**: Design documents from `/specs/040-share-image-tags/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/share-ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテスト(型エラーの `@ts-expect-error` を含む)を含むコミットは、通す実装のコミットができるまで push しない**。push してよい区切りは下の「push の区切り」だけとする。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。実装のタスクでは、型・import の変更とその利用箇所の追従を同じタスクに入れ、各実装コミットで `npm run typecheck` が通るようにする。コミットメッセージは英語の Conventional Commits で、末尾に `(040)` を付ける。

**計画で済んでいること**: 依存の追加・DDL・API・保存形式・エクスポート・マイグレーション・CSP の変更はない。ADR-0026(提案)は作成済みで、採択は人間が判断する。`apps/server` と `packages/shared` は変更しない(`tagsSchema`・`tagKey` は読むだけ)。

## 既存テストの扱い(憲章 V)

既存のテストの期待値は変えない(plan.md「既存テストの扱い」)。次のファイルには、テストを**追加するだけ**にし、既存の `it`・`test` は変えない。

- `apps/web/tests/share-content.test.ts`(`share fields exclude tags` を含む)
- `apps/web/tests/share-dialog.test.tsx`(説明の文言「日付、天気、文章を1枚の画像にまとめます」の確認を含む。テストの日記は `tags: []`)
- `apps/web/tests/sticky-note-look.test.ts`、`apps/web/tests/tag-color.test.ts`、`apps/web/tests/privacy.test.tsx`
- `e2e/diary-share.spec.ts`(既存のテストの日記はタグを持たないため、`__canvasText` の確認はそのまま通る)、`e2e/my-notebook-actions.spec.ts`

テストの補助(`e2e/helpers/share.ts`、`e2e/helpers/seed-session.ts`)は、記録・引数を**追加するだけ**にし、既存の記録(`__shares`・`__canvasText`・`__drawImageCount`)と既存の引数の意味は変えない(T007)。一覧にない既存テストが失敗した場合は、実装を止めて plan.md に理由を追記してから進める。

## push の区切り(品質ゲート)

pre-push フックは `npm run verify`(型・lint・vitest・audit・secrets)を実行する。E2E は pre-push では動かないため、各区切りの push の前に、その区切りで触れた E2E をローカルで実行して成功を確かめる。**テスト DB・E2E は他の Issue の実行と重なることがあるため、空いていることを確かめてから実行する。**

| # | push する時点 | 含むタスク | 確認 |
|---|---|---|---|
| 1 | T002 のあと | T001〜T002 | `npm run verify` |
| 2 | T007 のあと | T003〜T007 | `npm run verify`、`npx playwright test e2e/diary-share.spec.ts`(T007 の補助の変更で既存のテストが変わらず通ること) |
| 3 | T013 のあと | T008〜T013(T011a を含む) | `npm run verify`(T011a の `share-render.test.ts` を含む)、`npx playwright test e2e/diary-share.spec.ts e2e/my-notebook-actions.spec.ts` |
| 4 | T014 のあと | T014 | `npm run verify`、`npx playwright test e2e/diary-share.spec.ts` |
| 5 | T016 のあと | T015〜T016 | `npm run verify`、`npx playwright test e2e/diary-share.spec.ts` |
| 6 | T017 のあと | T017 | quickstart.md の全手順、`npx playwright test`(全件) |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(040 の US1〜US3)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: なし。依存の追加・設定の変更・新しいディレクトリはない(plan.md Technical Context)。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 「1枚の画像」にタグを描くための、型・検証・配置・色の土台と、E2E の記録の補助。すべてのユーザーストーリーの前提。純粋な関数と定数なので、単体テストで先に確かめる。

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの実装(T010 以降)は始めない。

### 付箋の明るい配色(申し送り: CSS との一致の強制)

- [x] T001 [P] 付箋の明るい配色のテストを `apps/web/tests/sticky-note-look.test.ts` に**追加**する(既存の `NOTES` 表と `it` は変えない)。(1) `TAG_NOTE_LIGHT_COLORS`(`apps/web/src/lib/tag-color.ts` から import)の長さが `TAG_COLOR_COUNT` と等しい。(2) `styles.css` の `:root` の `--note-0`〜`--note-5` の**明るい配色の値**(既存の `rootValues(name)` の最初の値)が、番号ごとに `TAG_NOTE_LIGHT_COLORS[n]` と一致する(大文字・小文字を区別しない)。(3) 共有画像の文字の色 `COLORS.ink`(`apps/web/src/features/share/render.ts` から import)と各色のコントラストが 4.5:1 以上(既存の `contrast()` を使う。`#222` は `#222222` に展開して計算する)。`TAG_NOTE_LIGHT_COLORS` と `COLORS` の export がないため失敗することを確かめてコミットする(research.md §4)。
- [x] T002 `apps/web/src/lib/tag-color.ts` に `export const TAG_NOTE_LIGHT_COLORS = ['#fff1a6', '#ffd5df', '#cfe6fb', '#d6efc7', '#ffdcbc', '#e5dbfa'] as const` を加える(番号 0〜5 の順。コメントに「`styles.css` の `:root` の `--note-*` の明るい配色と一致させる。一致は sticky-note-look.test.ts で強制する。共有画像(040)は端末の配色によらずこの色を使う」と書く)。`apps/web/src/features/share/render.ts` の `COLORS` を `export` にする(値は変えない)。T001 が通ることを確かめる(data-model.md「色の定数」)。

### 「1枚の画像」の入力の型と、描画前の検証(FR-001、FR-006、FR-008、T2〜T4、T7)

- [x] T003 [P] 型と検証のテストを `apps/web/tests/share-content.test.ts` に**追加**する(既存の `share fields exclude tags` は変えない)。
  - 型: `PageShareFields` の値(`tags: ['旅行']`)を `buildShareText` に渡すと型エラー(`@ts-expect-error`)。`PageShareFields` から `tags` を省くと型エラー(`@ts-expect-error`)。`PageShareFields` に `author`・`imageUrl`・`favorite` を渡すと型エラー(`@ts-expect-error`)。
  - `assertShareableTags`: `[]`・`['旅行', 'ごはん']`・10 個・各 20 書記素(絵文字・結合文字を含む)・`['🍙おにぎり', 'C++', '<b>太字</b>', '<script>']` は投げない。11 個、21 書記素、`''`、空白を含む(`'a b'`・全角空白)、制御文字を含む(`'a\u0007'`)、`tagKey` の重複(`['Travel', 'travel']`)、正規化で変わる値(`'#旅行'`、全角英数字 `'ｔｒａｖｅｌ'`)は `Error` を投げる。投げた `Error` の `message` に、渡したタグの文字が含まれない(T7)。
  - `PageShareFields`・`assertShareableTags` がないため、型検査と実行の両方で失敗することを確かめてコミットする(research.md §1、§2)。
- [x] T004 `apps/web/src/features/share/share-content.ts` に `export type PageShareFields = Omit<ShareFields, 'tags'> & { tags: readonly string[] }` と `export function assertShareableTags(tags: readonly string[]): void` を加える。検証は `@diary/shared` の `tagsSchema.safeParse` が成功し、かつ出力が入力と要素ごとに同じ(`===`)であること。満たさなければ一定の文言(例: `'共有するタグが正しくありません'`。タグの文字を含めない)の `Error` を投げる。`ShareFields` と `buildShareText` は変えない。コメントに 040 FR-001・FR-006・FR-008 と ADR-0026 を書く。T003 が通ることを確かめる(contracts/share-ui.md §1)。

### 付箋の配置と、ページの高さ(FR-002〜FR-004、SC-002、SC-003、T8)

- [x] T005 配置のテストを `apps/web/tests/share-content.test.ts` に**追加**する。文字の幅は既存のテストと同じく決め打ちの関数(例: 全角 1 文字 = 36、ASCII = 20)を `measure` に渡す。
  - `layoutTags([])` は `{ notes: [], height: 0 }`(FR-004)。
  - `['旅行', 'ごはん']`: `notes` が2つ、`lines` がそれぞれ `['#旅行']`・`['#ごはん']`、`color` が `tagColor(tag)`、`rotation` が `-1.5`・`1`。5 個以上で 5 番目の `rotation` が再び `-1.5`(4 通りの繰り返し)。
  - 10 個・各 20 文字(全角、互いに異なる): `notes.length === 10`、各 `lines.join('') === '#' + tag`、すべての `box` が `0 ≤ x`・`x + width ≤ TEXT_WIDTH`・`0 ≤ y`・`y + height ≤ layout.height` に収まり、どの2つの `box` も重ならない(横の間隔 ≥ `TAG_NOTE` の横の間隔、行の間隔 ≥ `TAG_NOTE` の行の間隔)(SC-002)。
  - 幅の広い文字(`measure` が 1 書記素 = 200 を返す場合など)の 20 書記素のタグ: 付箋の中で複数行に折り返され、`lines.join('') === '#' + tag`、`box` が欄の幅に収まる(文字を切り詰めない。FR-003)。
  - `layoutPage(n)` と `layoutPage(n, { picture: false })` の値が、`tagsHeight: 0` を明示した場合と同じ(SC-003)。`tagsHeight: 500` で `height` がちょうど 500 増える。文章 400 行 + 10 個 × 20 文字のタグの欄の高さで、`pixelWidth * pixelHeight <= MAX_CANVAS_AREA`、`scale < 1`、`ruledLines === 400`(何も省かない。T8)。文章 18 行 + 同じタグでは `scale === 1`(research.md §3)。
  - `layoutTags`・`TAG_NOTE`・`tagsHeight` がないため失敗することを確かめてコミットする。
- [x] T006 `apps/web/src/features/share/share-content.ts` に `export const TAG_NOTE`(文字 36、行の高さ 48、左右の余白 16、上の余白 12(糊の帯 8 を含む)、下の余白 8、横の間隔 16、行の間隔 20、欄の上の余白 24、欄の下の余白 8、糊の帯 8、傾き `[-1.5, 1, -0.75, 1.5]`)と、`export function layoutTags(tags: readonly string[], measure: (text: string) => number): TagsLayout`(型 `TagNote`・`TagsLayout` も export)を加える。各付箋は `'#' + tag` を測り、傾けた後の外接の箱(`w·cosθ + h·sinθ`、`w·sinθ + h·cosθ`)が `TEXT_WIDTH` を超えるなら既存の `wrapText` で付箋の中の文字を折り返して高さを伸ばす。箱を左から右へ並べ、収まらなければ次の行へ送る。行の高さはその行の箱の高さの最大値。`color` は `apps/web/src/lib/tag-color.ts` の `tagColor`。`layoutPage` の第2引数に `tagsHeight?: number`(既定 0)を加え、`height` に足す(縮小率の式は変えない)。既存の呼び出し(`render.ts`)は変えなくてよい(既定値 0)。T005 と既存の `layoutPage` のテストが通ることを確かめる(data-model.md、contracts/share-ui.md §1)。

### E2E の記録の補助(申し送り: `__canvasFills`)

- [x] T007 [P] E2E の補助を拡張する(テストの基盤の変更で、動作の変更ではない)。
  - `e2e/helpers/share.ts`: `window.__canvasFills: string[]` を宣言し、`stubShare` で `[]` に初期化する。`CanvasRenderingContext2D.prototype.fillRect` を既存の `record` と同じ方法で包み、呼ばれたときの `this.fillStyle` を文字列で記録する(`record` の型の引数に `'fillRect'` を加え、`onCall` に `this` を渡せるようにする。既存の `fillText`・`drawImage` の記録の動作は変えない)。
  - `e2e/helpers/seed-session.ts`: `seedDiary` に任意の第5引数 `tags?: string[]` を加え、渡されたときだけ `seedStyledDiary` と同じく `{ ...content, favorite: 0, tags }` で封印する。省略時の保存形式は今のまま。
  - `npx playwright test e2e/diary-share.spec.ts` を実行し、既存のテストが変更なしで通ることを確かめる(contracts/share-ui.md §4)。

**Checkpoint**: 型・検証・配置・色の土台がそろった。push の区切り 2。

---

## Phase 3: User Story 1 - タグの入った1枚の画像で共有する (Priority: P1) 🎯 MVP

**Goal**: タグの付いた自分の日記を「1枚の画像」で共有すると、プレビューと共有先へ渡る画像の両方に、閲覧画面と同じ表記・同じ色の付箋でタグが描かれる。プレビューには「タグも画像に含まれます。」が出る。

**Independent Test**: 「旅行」「ごはん」のタグの絵日記を「1枚の画像」で共有し、Canvas に `#旅行`・`#ごはん` が描かれ、付箋の地が閲覧画面の明るい配色の色で塗られ、注意書きが出ることを確かめる(quickstart.md 手動確認 1〜4)。

### Tests for User Story 1 ⚠️

> **NOTE: 先に書き、失敗することを確かめてからコミットする**

- [x] T008 [P] [US1] ダイアログのテストを `apps/web/tests/share-dialog.test.tsx` に**追加**する(既存の `it` は変えない)。タグ `['旅行', 'ごはん']` の絵日記・テキスト日記・1行日記を用意する。
  - 「1枚の画像」を選ぶと、`renderPageImage` が `expect.objectContaining({ date, weather, body, tags: ['旅行', 'ごはん'] })` で呼ばれる(絵日記は `image` も)。タグのない日記では `tags: []` で呼ばれる(FR-001、FR-004)。呼ばれる値に `author`・`imageUrl`・`favorite` のキーがない(T5)。
  - タグのある日記の「1枚の画像」のプレビューに「タグも画像に含まれます。」があり、既存の注意書き「共有先へ渡した内容は、このサービスから取り消せません。…」より**前**にある。タグのない日記では「タグも画像に含まれます。」がない(FR-011、US1-7)。
  - 説明の文言: タグのある絵日記は「絵、日付、天気、文章、タグを1枚の画像にまとめます」、タグのある画像のない日記は「日付、天気、文章、タグを1枚の画像にまとめます」(research.md §6)。
  - ダイアログに、タグを含める・含めないを選ぶ操作(`checkbox`・`switch` の役割、「タグ」を名前に含むボタン)がない(US1-7)。ダイアログの `textContent` と、すべての要素の属性の値に、タグの文字(「旅行」「ごはん」)が含まれない(T1)。
  - `renderPageImage` が `UserFacingError('共有用の画像を作れませんでした')` で拒否したとき、その文言が表示され、`shareContent` が呼ばれない(FR-006。描画前の検証の失敗の表示)。
  - タグが渡らないため失敗することを確かめてコミットする。
- [x] T009 [P] [US1] E2E を `e2e/diary-share.spec.ts` に**追加**する(新しい `test.describe('040: tags in one image')`。既存の `describe`・`test` は変えない)。`seedDiary(user, DATE, {...}, undefined, ['旅行', 'ごはん'])` と `seedStyledDiary(..., tags)` を使う。
  - 絵日記: 「1枚の画像」のプレビューに「タグも画像に含まれます。」が出る。確定すると `__shares` は1件で `keys` は `['files']`。`__canvasText` に `'#旅行'`・`'#ごはん'` がそれぞれ1回ずつ含まれ、既存の固定の文字列(日付・天気)と文章の行もすべて含まれる(US1-1、US1-2)。
  - 付箋の色: `__canvasFills` に、`TAG_NOTE_LIGHT_COLORS[tagColor('旅行')]` と `TAG_NOTE_LIGHT_COLORS[tagColor('ごはん')]` が含まれる。期待値は `apps/web/src/lib/tag-color.ts` から import して求め、色の値を書き写さない。`page.emulateMedia({ colorScheme: 'dark' })` にしても同じ色が記録される(US1-6、spec Edge Cases)。
  - JPEG の埋め込み情報がなく、`bytes` と `__canvasText` に handle・id・email・`http` が含まれない。共有の前後でストレージのスナップショット(既存の `storageSnapshot`)が変わらない(US1-5、T5、T6)。
  - テキスト日記・1行日記の「1枚の画像」でも `__canvasText` に `'#旅行'`・`'#ごはん'` が含まれ、`__drawImageCount` は 0(US1-4)。
  - キーボードだけで、タグのある日記の「共有する」ボタンへ Tab で移り、Enter でダイアログを開き、「1枚の画像」を選び、プレビューの「共有する」で確定するまでを1回たどる。`__shares` が1件になり、`__canvasText` にタグが含まれる(既存の `can be operated with the keyboard only` と同じ方法。FR-010)。
  - 360px の幅で、タグのある日記のプレビューの状態に横スクロールがなく、axe(WCAG 2.1 AA)の違反がない(既存のテストと同じ方法。FR-010)。
  - タグが描かれないため失敗することを確かめてコミットする。
- [x] T010 [P] [US1] ノートの「共有」アイコンからの E2E を `e2e/my-notebook-actions.spec.ts` に**追加**する(既存の `test` は変えない)。タグの付いた日記のページの「共有」アイコンから「1枚の画像」を選ぶと、プレビューに「タグも画像に含まれます。」が出て、確定すると `__canvasText` に `'#' + タグ` が含まれる(`stubShare` を使う。US1-3)。失敗することを確かめてコミットする。
- [x] T011 [P] [US1] データの取り扱いの説明のテストを `apps/web/tests/privacy.test.tsx` に**追加**する。本文に「「1枚の画像」では、日記のタグも画像に含めます」が含まれ、「文章だけ」が含まれず、「ID、ニックネーム、URL は含めません」も残っている(research.md §7、contracts/share-ui.md §3)。失敗することを確かめてコミットする。
- [x] T011a [P] [US1] `renderPageImage` が描画前に検証することのテストを、新しいファイル `apps/web/tests/share-render.test.ts` に書く(Spec Auditor の H1。憲章 I・V)。`render.ts` は**モックせず**に import する。
  - 準備: jsdom には `document.fonts` がないため、`Object.defineProperty(document, 'fonts', { configurable: true, value: { load: vi.fn().mockResolvedValue([]) } })` で定義し、`vi.spyOn(document, 'createElement')` で Canvas の作成を見張る。後始末で元に戻す。
  - 不正なタグの表(`['#旅行']`、11 個の異なるタグ、`['a\u0007']`、`['ｔｒａｖｅｌ']`、`['Travel', 'travel']`、21 書記素のタグ)ごとに、`renderPageImage({ date: '2026-11-07', weather: 'sunny', body: 'ほんぶん', tags })` が次の3点を満たす。
    1. `UserFacingError` で拒否され、`message` が `'共有用の画像を作れませんでした'` と等しい
    2. `document.fonts.load` が1回も呼ばれず、`document.createElement` が `'canvas'` で1回も呼ばれない(検証が書体の読み込み・Canvas の作成より前にある)
    3. エラーの `message`(と `cause` がある場合はその `message`)に、渡したタグの文字が含まれない
  - 実装前は失敗することを確かめてコミットする(今の `renderPageImage` は `tags` を受け取らず、型検査で落ちる。実行しても、検証がないため `document.fonts.load` と Canvas の作成が呼ばれ、2 が落ちる)。T012 の後に通す。

### Implementation for User Story 1

- [ ] T012 [US1] 「1枚の画像」にタグを描く。`apps/web/src/features/share/render.ts`: `renderPageImage` の入力を `PageShareFields & { image?: Blob }` にし、最初(書体の読み込みより前)に `assertShareableTags(tags)` を呼ぶ(失敗は既存の `failsAsUserFacing` で一定の文言になる)。書体の読み込みの文字列に `#` とタグを加え、`document.fonts.load(font(TAG_NOTE.font), '#' + タグ)` も待つ(research.md §5)。`ctx.font = font(TAG_NOTE.font)` で `layoutTags` を求め、`layoutPage(..., { picture, tagsHeight: tagsLayout.height })` にする。罫線と文章の後、ページの枠線の前に、タグがあれば罫線の欄の下(`bodyTop + ruledLines * lineHeight + TAG_NOTE` の欄の上の余白)に各付箋を描く: `save` → 箱の中心へ `translate` → `rotate` → 影(`rgb(0 0 0 / 0.3)`、y 4、ぼかし 6)を付けて `fillRect` で地を `TAG_NOTE_LIGHT_COLORS[color]` → 影を外し、上端の糊の帯を `rgb(0 0 0 / 0.06)` で `fillRect` → `COLORS.ink` で `lines` を `fillText` → `restore`。ページの紙の高さ(`sheetHeight`)にタグの欄の高さを含める。タグの文字は `fillText`・`measureText` 以外に渡さない(T1)。`apps/web/src/features/share/ShareDialog.tsx`: `pageFieldsOf({ date, weather, body, tags })` と `type ShareSource = { fields: ShareFields; pageFields: PageShareFields }` を加え、`FormatOption.build` の第1引数を `ShareSource` にする。「1枚の画像」の2つの `build` は `source.pageFields`、「画像とテキスト」「テキスト」の `build` は `source.fields` を使う(research.md §1)。T011a のすべて、T008 のうち `renderPageImage` の引数の確認と、T009(注意書きの確認を除く)・T010(同)の描画の確認が通ることを確かめる。
- [ ] T013 [US1] プレビューの注意書き・説明と、データの取り扱いの説明を改める。`apps/web/src/features/share/ShareDialog.tsx`: タグが1つ以上あり、内容が `format === 'page'` のときだけ、既存の注意書きの前に `<p className="share-dialog__notice">タグも画像に含まれます。</p>` を出す。「1枚の画像」の `description` を、タグのある日記では「絵、日付、天気、文章、タグを1枚の画像にまとめます」/「日付、天気、文章、タグを1枚の画像にまとめます」にし、タグのない日記は今の文言のままにする(形式の定数を、タグの有無を受け取る関数か、説明だけを差し替える形にする。タグの文字は DOM に入れない)。`apps/web/src/features/legal/PrivacyPage.tsx`: 「共有」の節の文を「共有する内容は絵、日付、天気、文章です。「1枚の画像」では、日記のタグも画像に含めます。ID、ニックネーム、URL は含めません。」に改める(contracts/share-ui.md §2、§3)。T008〜T011 と、既存の `share-dialog.test.tsx`・`privacy.test.tsx`・`diary-share.spec.ts` が通ることを確かめる。

**Checkpoint**: US1 が単独で動く(MVP)。push の区切り 3。

---

## Phase 4: User Story 2 - タグが多い日記・タグのない日記でも正しい画像になる (Priority: P2)

**Goal**: タグの上限(10 個 × 20 文字)と文章の上限が同時でも、何も省かれず重ならない。タグのない日記は 040 より前と同じ画像。記号・絵文字・マークアップは書いたとおりに描かれる。

**Independent Test**: quickstart.md 手動確認 5〜7。

**TDD について**: 境界の振る舞い(全タグを返す、付箋の中の折り返し、重ならない配置、タグ 0 個で高さ 0、面積の上限での全体の縮小)は、Phase 2 の T003・T005 で失敗するテストを先に書いて実装した(T004・T006)。ここでは、それが実際の描画(Canvas・書体・JPEG)を通しても保たれることを E2E で確かめる。**T014 が失敗した場合は、必ず次の順で直す(Spec Auditor の M2。憲章 V の不具合の修正の手順)**: (1) 原因を再現して失敗する単体テストを `apps/web/tests/share-content.test.ts`(配置・寸法の誤り)または `apps/web/tests/share-render.test.ts`(描画の手順の誤り)に先に足し、失敗を確かめてコミットする。(2) `share-content.ts` または `render.ts` を直し、(1) と T014 が通ることを確かめてコミットする。T014 の期待値を緩めて通してはならない。

### Tests for User Story 2 ⚠️

- [ ] T014 [US2] 境界の E2E を `e2e/diary-share.spec.ts` の `040: tags in one image` に**追加**する。
  - タグ 10 個・各 20 文字(互いに異なる全角の文字列)と、改行のない 400 文字の文章の絵日記: `__canvasText` に 10 個の `'#' + tag` がすべて含まれ(付箋の中で折り返した場合も、つなぐと一致する)、文章の行をつなぐと文章と一致する。JPEG の幅は 1080(縮小なし)(US2-1、SC-002)。
  - 文章 400 行(`'\n'.repeat(399) + 'あ'`)+ 同じ 10 個のタグ: JPEG の面積が 16,777,216 以下、幅が 1080 未満、`__canvasText` に全タグが含まれる(T8)。
  - タグのない日記(`tags: []` で保存したもの)と、タグの項目を持たない日記(`tags` を省略して保存したもの): プレビューに「タグも画像に含まれます。」がなく、`__canvasText` に `#` で始まる文字列がなく、`__canvasFills` に `TAG_NOTE_LIGHT_COLORS` のどの色もない。2つの日記(同じ文章・天気)の JPEG の寸法が互いに等しい。040 より前の寸法と同じであることは、T005 の `layoutPage` の単体テスト(`tagsHeight` 0 で値が変わらない)で確かめる(US2-2、SC-003)。
  - タグ `['🍙おにぎり', 'C++', '<b>太字</b>', '<script>']`: `__canvasText` に `'#🍙おにぎり'`・`'#C++'`・`'#<b>太字</b>'`・`'#<script>'` が書いたとおりに含まれ、ページに `b` 要素・`script` 要素が増えず、ダイアログのテキストにそれらの文字列がない(US2-3、US2-4、SC-006、T1)。
  - 通ることを確かめてコミットする(失敗した場合は上の「TDD について」の手順)。

**Checkpoint**: US2 の境界が実際の描画で保たれる。push の区切り 4。

---

## Phase 5: User Story 3 - タグを含めない形式・範囲は変わらない (Priority: P3)

**Goal**: 「画像とテキスト」「テキスト」の内容と、共有できる範囲が 040 より前と同じ。確定せずに閉じれば何も渡らない。

**Independent Test**: quickstart.md 手動確認 8〜10。

**TDD について**: この US は既存の振る舞いを保つことの確認(回帰テスト)であり、新しい振る舞いを加えない。型による締め出し(`ShareFields` の `tags?: never`)は T003 で先に確かめた。ここでのテストは、実装の後でも通ることを確かめる回帰テストで、失敗した場合は T012・T013 の誤りとして、Phase 4 の「TDD について」と同じ順(原因を再現する単体テストを先に足し、失敗を確かめてから直す)で直す。

### Tests for User Story 3 ⚠️

- [ ] T015 [P] [US3] 回帰の単体テストを `apps/web/tests/share-dialog.test.tsx` に**追加**する。タグ `['ひみつのタグ']` の絵日記の「画像とテキスト」と、テキスト日記の「テキスト」で、`shareContent` に渡る内容の `text` に「ひみつのタグ」が含まれない。「画像とテキスト」の `toJpeg` は画像とファイル名だけで呼ばれる。プレビューに「タグも画像に含まれます。」がなく、ダイアログのテキストに「ひみつのタグ」がない(US3-1、US3-2、FR-008、T3)。通ることを確かめてコミットする。
- [ ] T016 [P] [US3] 回帰の E2E を `e2e/diary-share.spec.ts` の `040: tags in one image` に**追加**する。
  - タグの付いた絵日記の「画像とテキスト」、タグの付いたテキスト日記の「テキスト」: 共有した `text` にタグの文字が含まれず、「画像とテキスト」では `__canvasText` が空(画像は描き直さない)(US3-1、US3-2、SC-004)。
  - タグの付いた日記の「1枚の画像」のプレビューで「やめる」: `__shares` が空で、ストレージのスナップショットが変わらない(US3-4、SC-005)。
  - 承認済みのフォロー先のタグの付いた日記: 「共有する」のボタンがない(既存の `does not offer sharing on a followed user's diary` と同じ方法。US3-3、FR-009)。
  - 通ることを確かめてコミットする。

**Checkpoint**: すべてのユーザーストーリーが動く。push の区切り 5。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T017 仕上げの確認をし、結果を `specs/040-share-image-tags/quickstart.md` の末尾に「確認の記録」として追記する(日付、ブラウザ、結果)。(1) quickstart.md の手動確認 1〜11 を行う。LINE とメールで受け取った画像のタグを読めること(SC-001)と、閲覧画面から端末の共有機能を開くまでの操作が5回以内であること(SC-007)も確かめる。(2) `npx playwright test`(全件)。(3) コードレビューの確認項目: `apps/web/src/features/share/` で、タグを `innerHTML`・SVG・属性・`alt`・ファイル名・`ctx.font`・`console`・`Error` のメッセージに渡していない(T1、T7)。`ShareFields` の `tags?: never` が残っている(T3)。ADR-0010 の条件 1〜6(条件 5 は ADR-0026 の形)を満たす。(4) `npm run verify`。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup(Phase 1)**: なし。
- **Foundational(Phase 2)**: すぐに始められる。T001→T002、T003→T004、T005→T006 は各組の中で順番に。T005 は T004 の型を使うため T004 の後に始める。T007 は独立。
- **US1(Phase 3)**: Phase 2 の完了後。テスト T008〜T011・T011a → 実装 T012 → T013。
- **US2(Phase 4)**: US1 の実装(T012)の後(実際の描画を確かめるため)。
- **US3(Phase 5)**: US1 の実装(T012・T013)の後。US2 とは独立。
- **Polish(Phase 6)**: すべての後。

### Within Each User Story

- テストを書き、失敗を確かめてから実装する(US2・US3 は上の「TDD について」のとおり)。
- 同じファイルを触るタスク(`share-content.test.ts` の T003・T005、`share-content.ts` の T004・T006、`diary-share.spec.ts` の T009・T014・T016、`ShareDialog.tsx` の T012・T013)は並行しない。

### Parallel Opportunities

- T001・T003・T007 は別のファイルで、並行して書ける(T001 と T003 は失敗のコミットのまま、区切りまで push しない)。
- T008・T009・T010・T011・T011a は別のファイルで、並行して書ける。
- T015・T016 は並行して書ける。

## Parallel Example: User Story 1

```bash
# US1 のテストを並行して書く(すべて別のファイル)
Task: "T008 [US1] apps/web/tests/share-dialog.test.tsx にタグの受け渡し・注意書き・説明のテストを追加"
Task: "T009 [US1] e2e/diary-share.spec.ts にタグの描画・色・360px・axe の E2E を追加"
Task: "T010 [US1] e2e/my-notebook-actions.spec.ts にノートの共有アイコンからの E2E を追加"
Task: "T011 [US1] apps/web/tests/privacy.test.tsx に説明の文言のテストを追加"
Task: "T011a [US1] apps/web/tests/share-render.test.ts に描画前の検証のテストを追加"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 2(T001〜T007)を終え、区切り 1・2 で push する。
2. Phase 3(T008〜T013)で、タグの入った1枚の画像を共有できるようにする。区切り 3 で push する。
3. **STOP and VALIDATE**: quickstart.md 手動確認 1〜4 を行う。

### Incremental Delivery

1. US1 → MVP。
2. US2 → 境界の確認(区切り 4)。
3. US3 → 既存の形式・範囲の回帰の確認(区切り 5)。
4. Polish → 全件の E2E と手動確認(区切り 6)。

## 受け入れ条件との対応(spec.md のすべての受け入れ条件・FR・SC・Edge Cases)

| spec | タスク |
|---|---|
| US1-1(プレビューにタグ、まだ共有されない) | T009、T012 |
| US1-2(確定して渡る画像は1件で、タグを含む) | T009、T012 |
| US1-3(ノートの共有アイコンから) | T010、T012 |
| US1-4(テキスト日記・1行日記) | T008、T009、T012 |
| US1-5(ID・ニックネーム・URL などを含まない) | T003(型)、T008、T009 |
| US1-6(付箋の色が閲覧画面の明るい配色と同じ) | T001、T002、T005、T006、T009、T012 |
| US1-7(注意書き、選ぶ操作がない) | T008、T009、T013 |
| US2-1(10 個 × 20 文字、文章も省略しない) | T005、T006、T014 |
| US2-2(タグのない日記は 040 より前と同じ) | T005、T006、T008、T014 |
| US2-3(絵文字・記号) | T003、T014 |
| US2-4(マークアップを解釈しない) | T003、T008、T014 |
| US3-1(「画像とテキスト」にタグなし) | T003(型)、T015、T016 |
| US3-2(「テキスト」にタグなし) | T003(型)、T015、T016 |
| US3-3(フォロー先の日記は共有できない) | T016 |
| US3-4(確定せずに閉じると何も渡らず残らない) | T016 |
| FR-001(常に含める・選ぶ操作なし・3スタイル) | T003、T004、T008、T009、T012 |
| FR-002(付箋風、閲覧画面と同じ表記・色、リンクなし) | T001、T002、T005、T006、T009、T012 |
| FR-003(全タグ、省略・切り詰め・重なりなし、文章も全文) | T005、T006、T014 |
| FR-004(タグのない日記は欄を描かない) | T005、T006、T008、T014 |
| FR-005(本人の明示操作の受け渡しだけ) | T009(外部への要求なし・確定後だけ)、T016、T017 |
| FR-006(文字として描く、描画前の検証、失敗の通知) | T003、T004、T008、T011a、T012、T014 |
| FR-007(保存しない、履歴なし、タグをログに出さない) | T003・T011a(メッセージ)、T009、T016、T017 |
| FR-008(他の2形式にタグを含めない) | T003、T015、T016 |
| FR-009(自分の日記だけ) | T016 |
| FR-010(キーボード、360px で横スクロールなし) | T009(キーボードで確定までたどる、360px、axe)、T017 |
| FR-011(プレビューは渡す画像そのもの、注意書き、閉じれば何も渡さない) | T008、T009、T013、T016 |
| SC-001(LINE・メールで読める) | T017(手動) |
| SC-002(上限の同時で欠け・重なり 0 件) | T005、T014 |
| SC-003(タグのない日記の画像が同じ) | T005、T014 |
| SC-004(他の2形式にタグ 0 件) | T015、T016 |
| SC-005(画像・履歴が残らない) | T009、T016 |
| SC-006(マークアップが解釈・実行されない) | T014 |
| SC-007(操作 5 回以内) | T017(006 の手順を変えない) |
| Edge: 共有の途中で別の端末からタグが変わる(表示中の内容で作る) | T008(`renderPageImage` に渡るのは表示中の `diary` のタグ)、T012 |
| Edge: 022 の条件を満たさないタグ(省かず失敗、タグの文字を出さない) | T003、T004、T008、T011a、T012 |
| Edge: タグと文章の両方が上限(省略しない、面積の上限の扱い) | T005、T014 |
| Edge: 短時間に繰り返す(毎回プレビュー、その時点の全タグ) | 006 の手順のまま(変更なし)。T008(`renderPageImage` に表示中の日記のタグが渡る)、T017 の手動確認 |
| Edge: 暗い配色の端末(明るい配色の付箋で描く) | T009 |
| リスク: 見せたくないタグが渡る(プレビューと注意書き) | T008、T013、PrivacyPage は T011・T013 |
