---

description: "日記スタイルの切り替えの実装タスク"
---

# Tasks: 日記スタイルの切り替え(絵日記・テキスト日記・1行日記)

**Input**: Design documents from `/specs/008-diary-entry-styles/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/editor-ui.md, contracts/export-format.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run verify` の型検査が通るよう、型の変更とその利用箇所の追従は同じタスクに入れている。

**計画で済んでいること**: ADR-0011(`docs/adr/0011-diary-entry-styles.md`)は計画の段階で作成済み。依存関係の追加はない。

**既存のテストの変更(憲章 V の記録)**: API の契約の変更(`style` の必須化。contracts/api.md)に合わせ、テストの補助 `apps/server/tests/helpers/diaries.ts` の `diaryForm` が既定で `style: 'picture'` を送るようにする(T005)。既存のテストの期待値は変えない。Web の既存のテストで送信内容を厳密に比べているものがあれば、`style` の項目の追加だけを反映し、理由(契約の変更)をコミットメッセージに書く。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US5)
- パスはリポジトリのルートからの相対パス(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)
- `e2e/diary-styles.spec.ts`、`apps/web/tests/diary-editor.test.tsx` は複数のタスクで追記する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: なし。依存関係の追加と設定の変更はない(plan.md の Technical Context)。ADR-0011 は作成済み。マイグレーションは Phase 2 で、テストとともに追加する。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのユーザーストーリーが使う、スタイルの規則・保存形式(マイグレーションを含む)・応答の型・表示の部品

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない

- [X] T001 [P] スタイルの規則のテストを `packages/shared/tests/schemas.test.ts` に追加し、失敗を確かめる(data-model.md の「スタイル」、research.md §5)。
  - `DIARY_STYLES` が `['picture', 'text', 'line']`。`diaryStyleSchema` は未知の値(`'photo'`、`''`、`undefined`)を拒否する
  - `LINE_BODY_MAX === 50`。`lineBodySchema`: 50書記素(絵文字・結合文字を含む)は通り、51は `too_long`。空白のみは `empty`。`\n`、`\r`、`\r\n` を含むと `line_break`
  - `diaryContentSchema`: `{ style: 'picture' | 'text', body: 1〜400, weather: 必須 }`、`{ style: 'line', body: lineBodySchema, weather: 任意 }`。`text` で `weather` なしは失敗、`line` で `weather` なしは成功し、出力に `weather` のキーを持たない。`text` の401文字は `too_long`(上限は `BODY_MAX` と同じ値。FR-007)
  - `STYLE_RULES`: `picture` は `image: 'required'`・`weather: 'required'`、`text` は `image: 'forbidden'`・`weather: 'required'`、`line` は `image: 'forbidden'`・`weather: 'optional'`。`STYLE_RULES.text.bodyMax === BODY_MAX`、`STYLE_RULES.line.bodyMax === LINE_BODY_MAX`
- [X] T002 `packages/shared/src/schemas.ts` に `DIARY_STYLES`、`diaryStyleSchema`、`type DiaryStyle`、`LINE_BODY_MAX = 50`、`lineBodySchema`、`STYLE_RULES`、`diaryContentSchema` を追加し、`packages/shared/src/index.ts` から公開して T001 を通す。テキスト日記の上限は `BODY_MAX` を参照し、数値を二重に書かない(憲章 VII)
- [X] T003 [P] マイグレーションの結合テストを新しいファイル `apps/server/tests/integration/diary-style-migration.test.ts` と、補助 `apps/server/tests/helpers/migrations.ts` に書き、失敗を確かめる(FR-013、SC-003、research.md §3、憲章 IV)。
  - 補助: `DATABASE_URL` の名前に `_migration` を付けた別のデータベースを作り直し(`global-setup.ts` と同じく名前が `_test` で終わることを確かめる)、`apps/server/drizzle` の `0000`・`0001` と、その2件だけの `meta/_journal.json` を一時フォルダーに写して `migrate()` に渡す関数と、全件を適用する関数
  - `0001` まで適用したデータベースに、既存の暗号化の方法(`aad('diary.content', id)` に `{ body, weather }` の JSON、`aad('diary.image', id)` に WebP)で旧形式の絵日記を2件(うち1件は改行を含む400文字)入れる
  - 全件(`0002` を含む)を適用した後: 行数と `content_enc`・`image_enc` のバイト列が変わっていない。`image_enc` 列が NULL を許す(`information_schema.columns`)
  - そのデータベースでアプリを組み立て、`GET /api/v1/users/:handle/diaries/:date` が元と同じ `body`・`weather` を返し、画像のエンドポイントが元と同じバイト列を返す。`GET /me/diaries?month=` に2件の日付がある(`style: 'picture'` の確認は T005〜T007 で `diary-style-storage.test.ts` とともに追加する)
  - エクスポートと編集での旧形式の確認は、それぞれの実装と同じフェーズで、このファイルに追加する(T031、T043)。途中のコミットで失敗するテストを残さないため
- [X] T004 マイグレーション `apps/server/drizzle/0002_diary_styles.sql`(`ALTER TABLE "diaries" ALTER COLUMN "image_enc" DROP NOT NULL;`)を `npm run db:generate -w @diary/server` で生成し(`meta/0002_snapshot.json`、`meta/_journal.json` を含む)、`apps/server/src/platform/db/schema.ts` の `imageEnc` から `.notNull()` を外す。型の追従として次を同じコミットで行い、T003 のマイグレーションと閲覧の部分を通す。
  - `apps/server/src/diaries/repository.ts` の `readImage` は `imageEnc` が `null` の行で、内容を含まない固定のメッセージの `Error` を投げる(黙って空を返さない。憲章 VIII)
  - `apps/server/src/diaries/routes.ts` の閲覧用と共有用の画像のエンドポイントは、`imageEnc === null` のとき `errors.notFound()`(存在しない場合と同じ 404)
  - `apps/server/src/platform/db/verify-restore.ts` は、`imageEnc` が `null` の行では画像の復号を確かめない(件数の数え方は変えない)
- [X] T005 保存形式の結合テストを新しいファイル `apps/server/tests/integration/diary-style-storage.test.ts` に書き、失敗を確かめる(data-model.md の「content_enc の中身」、research.md §4)。あわせて `apps/server/tests/helpers/diaries.ts` の `diaryForm` に `style`(既定 `'picture'`)を加える(理由は冒頭の「既存のテストの変更」)。
  - リポジトリの関数で `text`(画像 `null`)、`line`(天気なし、画像 `null`)、`picture` を保存し、`readContent` がそれぞれ `{ style, body, weather? }` を返す。`line` の天気なしは `weather` のキーを持たない
  - DB の `content_enc` を復号した JSON が `{"style":"line","body":"..."}` の形(`weather` のキーなし、`null` もなし)。行の平文の列に `style` の値が現れない(FR-016)
  - 旧形式の JSON(`style` なし)と画像を持つ行は `style: 'picture'` で読める
  - 不整合は例外: `style: 'picture'` で `image_enc` が `null`、`style: 'text'` で `image_enc` がある、旧形式で `image_enc` が `null`、未知の `style`、`body` が空。例外のメッセージとログに文章が含まれない
  - `diary-style-migration.test.ts`(T003)の旧形式の日記の応答に `style: 'picture'` と文字列の `imageUrl` があることを追加する
  - `toDiary` の応答: `picture` は `imageUrl` が文字列、`text`・`line` は `imageUrl: null`、天気のない `line` は `weather: null`
  - `text` の日記の画像のエンドポイント(閲覧用 `GET /users/:handle/diaries/:date/image` と共有用 `GET /me/diaries/:date/image`)が 404 で、本文が存在しない日付の 404 と同じ(contracts/api.md。T004 で実装済みのため、このケースは通る)
  - `apps/server/tests/integration/verify-restore.test.ts` に、`text` の日記を含む復元で `failed: 0` のケースを追加する
- [X] T006 [P] 表示の部品のテストを `apps/web/tests/diary-page.test.tsx` と `apps/web/tests/diary-view.test.tsx` に追加し、失敗を確かめる(contracts/editor-ui.md §4、FR-011)。
  - `DiaryPage` に `picture` を渡さないと、絵の枠(`figure`)を描かない。`variant="line"` で `diary-page--line` のクラスが付く
  - `DiaryCard`: `style: 'picture'` は従来どおり(既存のテストを変えない)。`text` は `img` と `figure` がなく、日付欄・天気・罫線の文章がある。`line` は1行の文章と、天気があればアイコンと名前、`weather: null` なら天気の見出しだけで値が空
  - 文章の `<b>x</b>` が要素にならず文字として表示される(FR-017)
  - 画像のない日記(`text`・`line`)の閲覧画面には、US4 の実装(T038)までは「共有する」を表示しない(006 の画像の取得が 404 になるため。T038 で表示に変える)
- [X] T007 応答の型と表示を実装し、T005 と T006 を通す。型の変更が全体に及ぶため1つのコミットにする。
  - `packages/shared/src/api.ts` の `Diary` を data-model.md の判別共用体にする
  - `apps/server/src/diaries/repository.ts`: `DiaryContent` を判別共用体にし、`insertDiary` / `updateDiary` は「`picture` なら画像の `Buffer`、それ以外は `null`」を型で受け取る。`seal` は画像が `null` なら `imageEnc: null`。`readContent` は復号した JSON を `diaryContentSchema` と旧形式のスキーマで検証し、画像の有無との整合を確かめる(research.md §4)。失敗時は固定のメッセージで例外。`toDiary` は `style`・`weather`(なければ `null`)・`imageUrl`(`picture` 以外は `null`)を返す。この時点の作成・編集(`service.ts`)は従来どおり `picture` だけを作る
  - `apps/web/src/lib/styles.ts` を新しく作り、`STYLE_LABELS`(`picture: '絵日記'`、`text: 'テキスト日記'`、`line: '1行日記'`)を置く
  - `apps/web/src/components/DiaryPage.tsx`: `picture` を任意にし、`variant?: 'line'` を受け取る。`apps/web/src/features/diary/DiaryView.tsx` の `DiaryCard` を `diary.style` で分岐する。`ShareDialog` の引数の型は絵日記(`Extract<Diary, { style: 'picture' }>`)に絞り、閲覧画面は絵日記のときだけ「共有する」を表示する
  - `apps/web/src/styles.css`: 絵の枠のないページと、`.diary-page--line`(罫線の最小1行、折り返して全文表示、360px で横スクロールなし)

**Checkpoint**: 既存の絵日記の作成・表示・編集・エクスポートが従来どおり動き、`npm run verify` が通る。旧形式の日記がマイグレーション後に絵日記として読める

---

## Phase 3: User Story 1 - タブでスタイルを選んで今日の日記を書く (Priority: P1) 🎯 MVP

**Goal**: 記入画面の上部のタブで3つのスタイルから選び、選んだスタイルの欄だけで日記を書いて保存し、そのスタイルの見た目で表示される

**Independent Test**: quickstart.md §3 の手順 1、3〜6。自動では `e2e/diary-styles.spec.ts` の US1 のケース

### Tests for User Story 1 ⚠️

- [X] T008 [P] [US1] 作成 API の結合テストを `apps/server/tests/integration/diary-create.test.ts` に追加し、失敗を確かめる(contracts/api.md、FR-005、FR-007〜FR-010、FR-017)。
  - `style: 'text'`・文章・天気・画像なしで 201。応答は `style: 'text'`、`imageUrl: null`。DB の `image_enc` が `NULL`
  - `style: 'line'`・天気なしで 201、`weather: null`。天気が空文字でも同じ
  - `style: 'line'` の50書記素は 201、51は 422(`body` / `too_long`)。改行(`\n`、`\r\n`)は 422(`body` / `line_break`)
  - `style: 'text'` で天気なしは 422(`weather`)。`style: 'picture'` で画像なしは 422(`image` / `required`)(001 と同じ)
  - `style: 'text'` / `'line'` で `image` を送ると 422(`image` / `not_allowed`)で、行が作られない。画像の処理(`processImage`)が呼ばれない(壊れた画像のバイト列を送っても、問題の `type` が `invalid-image` ではなく `validation` で、項目が `image` / `not_allowed` になることで確かめる)(SC-005)
  - `style` なし、または未知の値(`'photo'`)は 422(`style`)
  - 同じ日付に `picture` があるとき `line` で作成すると 409 `diary-exists`(FR-010)
  - `apps/server/tests/integration/log-safety.test.ts` に、`text`・`line` の作成と、検証エラー(改行・超過)の要求で、文章がログに出ないケースを追加する(FR-016)
- [X] T009 [P] [US1] スタイルのタブのテストを新しいファイル `apps/web/tests/style-tabs.test.tsx` に書き、失敗を確かめる(contracts/editor-ui.md §1、research.md §11、FR-006)。
  - `role="tablist"`(名前「日記のスタイル」)の中に、「絵日記」「テキスト日記」「1行日記」の順の `role="tab"`。選ばれているタブだけ `aria-selected="true"` で `tabIndex=0`、ほかは `-1`。各タブの `aria-controls` が渡したパネルの ID
  - → / ← で次 / 前のタブへフォーカスが移り、`onChange` が呼ばれる。端で反対側へ回る。Home / End で最初 / 最後
  - クリックで `onChange` が呼ばれる
- [X] T010 [P] [US1] 記入画面のテストを `apps/web/tests/diary-editor.test.tsx` に追加し、失敗を確かめる(contracts/editor-ui.md §2、data-model.md の「保存時の判定」)。
  - 書きかけのない日付で開くと、3つのタブがあり「絵日記」が選ばれている(US1-1)
  - 「テキスト日記」: 画像の選択欄がなく、日付・天気(4つ)・罫線の文章欄がある(US1-2)。「1行日記」: 画像の選択欄がなく、天気に「なし」を含む5つの選択肢、1行の文章欄(`rows=1`)、「残り 50 文字」(US1-3)
  - 「1行日記」で51文字を入力すると「1文字多い」が示され、保存の要求が送られない。50文字は保存できる(US1-8、US1-13)。`maxlength` 属性がない
  - 「1行日記」の文章欄で Enter を押しても改行が入らず、送信もされない。改行を含む文字列を貼り付けると、改行を除いた文字列が入る(US1-9、Edge Cases)
  - 「テキスト日記」で天気なしは「天気」の不足、文章が空白のみは「文章」の不足が示され、要求は送られない(US1-6、US1-12)。「絵日記」で画像なしは「絵(画像)」の不足(US1-7)
  - 送信内容: 「テキスト日記」は `style=text`・`body`・`weather`・`date` で、`image` を含まない(画像を選んでいた場合も。FR-005)。「1行日記」で天気が「なし」なら `weather` を含まない(US1-11)。「絵日記」は従来の項目に `style=picture`
  - 保存に失敗したとき、選んでいたタブと入力が残る(Edge Cases、001 FR-018)
- [X] T011 [US1] 3スタイルの記入と表示の E2E を新しいファイル `e2e/diary-styles.spec.ts` に書き、失敗を確かめる。
  - 記入画面を開くとタブが3つあり「絵日記」が選ばれている。「テキスト日記」で天気と文章を入れて保存すると、閲覧画面が絵の枠のないページになる(US1-4)。保存の要求(`page.on('request')`)の本文に `name="image"` がない(SC-005)
  - 別の日付で「1行日記」を選び、天気を選ばずに文章を入れて保存すると、閲覧画面で1行日記の見た目になり天気が空欄(US1-5、US1-11)。記入画面を開いてから保存まで、タブの選択と保存以外の操作は文章の入力だけ(SC-001)
  - Tab と矢印キーだけでタブを切り替えられ、選ばれているタブが `aria-selected="true"`(US1-10、SC-007)

### Implementation for User Story 1

- [X] T012 [US1] `apps/server/src/diaries/service.ts` の `createDiaryFromForm` を、`style` と `STYLE_RULES`・`diaryContentSchema` による検証にして T008 を通す。
  - `style` を最初に検証し、不正なら `style` のエラー。`weather` の空文字は未選択として扱う
  - `STYLE_RULES[style].image === 'forbidden'` で `image` が送られていたら、`processImage` を呼ぶ前に `image` / `not_allowed`
  - 内容は `diaryContentSchema` で検証し(`line` は改行と50文字)、`insertDiary` に画像(`picture`)または `null` を渡す
  - エラーは項目名とコードだけで、文章を含めない
- [X] T013 [US1] `apps/web/src/features/diary/StyleTabs.tsx` を新しく作り、タブのスタイルを `apps/web/src/styles.css` に追加して T009 を通す。表示名は `STYLE_LABELS` を使う。360px で3つのタブが横スクロールなしに収まる
- [X] T014 [US1] `apps/web/src/features/diary/DiaryEditor.tsx` に `style` の状態と `StyleTabs` を加え、T010 を通す(research.md §8〜§10)。
  - `style` に応じて `DiaryPage` に渡す欄を変える(`picture` 以外は `picture` を渡さない、`line` は `variant="line"`)。ページを `role="tabpanel"` の要素で包む
  - 1行日記の文章欄は `<textarea rows={1}>`。`beforeinput` で `insertLineBreak` / `insertParagraph` を取り消し、`insertFromPaste` / `insertFromDrop` は改行を除いた文字列を挿入する。罫線の高さの自動調整(`ruledHeight`)は1行日記では最小1行にする
  - 残り文字数は `STYLE_RULES[style].bodyMax` から計算し、超過時は「n 文字多い」。改行がある1行日記は「1行日記では改行を使えません」を `aria-describedby` で示す
  - 天気の「なし」(値 `''`)は `line` のときだけ表示する
  - 保存時の判定と送信内容は data-model.md の「保存時の判定」のとおり(US5 の確認と `discardImage` は T047 で追加)
- [X] T015 [US1] T011 の E2E を通す。通らない場合は `apps/web/src/styles.css` などを直す

**Checkpoint**: 3つのスタイルで新しく書いて保存でき、そのスタイルで表示される(MVP)

---

## Phase 4: User Story 2 - スタイルを切り替えても書いた内容が消えない (Priority: P1)

**Goal**: タブを切り替えても入力が消えず、書きかけにスタイルと全スタイルの入力が残り、保存の成功で消える

**Independent Test**: quickstart.md §3 の手順 2〜3。自動では `e2e/diary-styles.spec.ts` の US2 のケース

### Tests for User Story 2 ⚠️

- [X] T016 [P] [US2] 書きかけのテストを `apps/web/tests/draft-store.test.ts` に追加し、失敗を確かめる(data-model.md の「書きかけ」、research.md §13)。
  - `saveNewDraft` / `loadNewDraft` と `saveDraft` / `loadDraft` で `style` が保たれる。画像のないスタイルを選んでいても `image` が保たれる
  - `style` のない書きかけ(この機能の追加前の値を IndexedDB に直接入れる)は `style: 'picture'` として読める
  - `style` が未知の値の書きかけは、読み込みが失敗(例外)になり、書きかけは消えない
  - スタイルだけを変えた書きかけ(文章・天気・画像が空)は保持しない(`isEmptyDraft` は変えない)
  - `migrateLegacyNewDraft`(003)で移した書きかけも `style: 'picture'` として読める
- [X] T017 [P] [US2] 切り替えの保持のテストを `apps/web/tests/diary-editor.test.tsx` に追加し、失敗を確かめる(FR-004、SC-002)。
  - 「絵日記」で画像・文章・天気を入れ、「テキスト日記」→「1行日記」→「絵日記」と切り替えると、画像のプレビュー・文章・天気がそのまま(US2-1)。切り替えで API の要求が送られない(Edge Cases)
  - 「絵日記」で改行を含む200文字を入れ「1行日記」へ切り替えると、文章欄の値が変わらず、改行の案内と「150文字多い」が示され、保存の要求が送られない(US2-3)
  - 「1行日記」で天気なしの文章を入れ「テキスト日記」に切り替えて保存すると、文章は残り「天気」の不足が示される(US2-6)
  - 「1行日記」で書きかけを保持してから画面を作り直すと、「1行日記」のタブが選ばれた状態で文章が戻る(US2-4、FR-002)
  - 保存に成功すると、その日付の書きかけが消える(`loadNewDraft` が `null`。US2-5)
- [X] T018 [US2] 切り替えの保持の E2E のケースを `e2e/diary-styles.spec.ts` に追加し、失敗を確かめる。
  - 「絵日記」で画像・天気・文章を入れ、全タブを切り替えて戻ると、すべて残っている(US2-1)
  - 「絵日記」で画像を選んでから「テキスト日記」で保存すると、要求に画像がなく、エクスポートにも画像がない(US2-2、SC-005)
  - 「1行日記」で書きかけのまま再読み込みすると、「1行日記」のタブで書きかけが戻る。保存後に IndexedDB の該当キーがない(US2-4、US2-5)
  - ネットワークを切った状態(`context.setOffline(true)`)でもタブを切り替えられ、入力が残る(Edge Cases)

### Implementation for User Story 2

- [X] T019 [US2] `apps/web/src/lib/draft-store.ts` の `Draft` に `style` を加え、読み込み時に `diaryStyleSchema` で検証(なければ `'picture'`、未知の値は例外)して T016 を通す。IndexedDB のバージョンとキーは変えない
- [X] T020 [US2] `apps/web/src/features/diary/DiaryEditor.tsx` で、書きかけの保存・読み込みに `style` を含め、書きかけのスタイルで開くようにして T017 を通す。切り替えでは `body`・`weather`・`image` に触れない
- [X] T021 [US2] T018 の E2E を通す

**Checkpoint**: US1 と US2 で、新しく書く流れ(P1)がすべて動く

---

## Phase 5: User Story 3 - いろいろなスタイルの日記を読み返す (Priority: P2)

**Goal**: カレンダー・一覧・ユーザーページで、各日記が書いたスタイルの見た目で読め、既存の絵日記は今までどおり読める

**Independent Test**: quickstart.md §2 の手順 3、§3。自動では下のテスト

表示の部品(`DiaryCard`)は Phase 2 の T007 で実装済みで、一覧・ユーザーページ・カレンダーは既存の経路を使う。このフェーズのテストは回帰の確認として書き、失敗した場合はその原因を直すタスクを追加する。

### Tests for User Story 3 ⚠️

- [X] T022 [P] [US3] `apps/server/tests/integration/calendar.test.ts` に、同じ月の別々の日付に `picture`・`text`・`line` があるとき、`GET /me/diaries?month=` が3つの日付をすべて返し、スタイルを含めないケースを追加する(US3-1、FR-012)
- [X] T023 [P] [US3] `apps/server/tests/integration/feed.test.ts` に、公開中の利用者の3スタイルの日記が、承認済みのフォロワーの `GET /feed` と `GET /users/:handle/diaries` で `style`・`imageUrl`(`text`・`line` は `null`)・`weather`(天気なしの `line` は `null`)付きで返るケースと、非公開・未承認では従来どおり見えないケースを追加する(US3-5)
- [X] T024 [P] [US3] `apps/web/tests/social.test.tsx` に、一覧(`DiaryList`)が3スタイルの日記をそれぞれの見た目(`text`・`line` は `img` なし)で表示するケースを追加する(US3-5)
- [X] T025 [US3] `e2e/diary-styles.spec.ts` に、3スタイルの日記がある月のカレンダーで3日とも日記がある日として示され、各日付を開くとそのスタイルの見た目(US3-1〜US3-3)、承認済みのフォロワーのみんなの日記の一覧とユーザーページでも同じ見た目(US3-5)、幅 360px で3スタイルの表示画面に横スクロールがない(SC-006)ケースを追加する

### Implementation for User Story 3

- [X] T026 [US3] T022〜T025 を実行し、通ることを確かめる。通らない場合は原因の箇所(`apps/server/src/social/feed.ts`、`apps/web/src/features/calendar/CalendarPage.tsx`、`apps/web/src/styles.css` など)を直して通す

**Checkpoint**: 3スタイルの日記と既存の絵日記を、すべての閲覧画面で読み返せる

---

## Phase 6: User Story 4 - 画像のない日記を共有・エクスポートする (Priority: P3)

**Goal**: テキスト日記・1行日記を 006 の共有で「1枚の画像」「テキスト」として共有でき、3スタイルを含む全データをエクスポート・インポートできる。旧形式のファイルも取り込める

**Independent Test**: quickstart.md §2 の手順 5〜6、§3 の手順 8。自動では下のテスト

### Tests for User Story 4 ⚠️

- [X] T027 [P] [US4] 共有の内容のテストを `apps/web/tests/share-content.test.ts` に追加し、失敗を確かめる(data-model.md の「共有の内容」)。
  - `buildShareText({ date, weather: null, body })` は `2026年12月5日(土)\n\n{body}` のように天気の行を含まない。天気があるときは従来どおり
  - `layoutPage(lineCount, { picture: false })` の高さは、絵の枠の高さ(`PAGE.pictureHeight` と枠の線)を含まない。`picture: true` は従来と同じ値(既存のテストの期待値を変えない)
  - `ShareFields` の型が `author`・`imageUrl` を受け付けないことは従来どおり
- [X] T028 [P] [US4] `apps/web/tests/web-share.test.ts` に、`shareContent({ format: 'text', text })` が `navigator.share` を `{ text }` だけで呼び、`files`・`title`・`url` のキーを含まないケースと、`canShare({ text })` が `false` なら `UnsupportedShareError` のケースを追加し、失敗を確かめる
- [X] T029 [P] [US4] `apps/web/tests/share-dialog.test.tsx` に次を追加し、失敗を確かめる(contracts/editor-ui.md §5、FR-018)。
  - `text`・`line` の日記では、形式が「1枚の画像」と「テキスト」の2つで、「画像とテキスト」がない(US4-1)
  - 「1枚の画像」を選んでも画像のエンドポイント(`apiBlob('/me/diaries/<date>/image')`)を呼ばない。`renderPageImage` に `image` を渡さない
  - 「テキスト」を選ぶと、テキストのプレビューだけが出て画像のプレビューがない。確定で `shareContent` が `{ format: 'text', text }` で呼ばれる。天気のない1行日記のテキストに「天気」の行がない
  - 絵日記の形式と流れは従来どおり(既存のテストを変えない)
- [X] T030 [P] [US4] `apps/web/tests/diary-view.test.tsx` の、画像のない日記で「共有する」を表示しないケース(T006)を、表示するケースに置き換え、失敗を確かめる。変更の理由(US4 の実装により、T006 の暫定の振る舞いを仕様どおりにする)をコミットメッセージに書く(憲章 V)
- [X] T031 [P] [US4] エクスポートの結合テストを `apps/server/tests/integration/export.test.ts` に追加し、失敗を確かめる(contracts/export-format.md)。
  - manifest が `schemaVersion: 2`。各日記に `style`。`picture` だけが `image` を持ち、ZIP の `images/` に画像があるのは絵日記の日付だけ
  - 天気のない1行日記は `weather` のキーを持たない
  - 画像の削除の後(US5)に画像が含まれないことは T048 で確かめる
  - `apps/server/tests/integration/diary-style-migration.test.ts` に、`0002` の適用前に入れた旧形式の絵日記2件が、エクスポートで `style: 'picture'`・元と同じ `body`・`weather`・画像のバイト列で含まれるケースを追加する(SC-003)
- [X] T032 [P] [US4] インポートのテストを `apps/web/tests/import.test.ts` に追加し、失敗を確かめる(contracts/export-format.md の「インポート」、FR-014)。
  - schemaVersion 1 の ZIP: すべて `style=picture` で、画像付きの作成要求になる(US4-4)
  - schemaVersion 2 の ZIP(3スタイル): `text`・`line` の要求に `image` がなく、天気のない `line` に `weather` がない。`picture` は画像付き(US4-3)
  - schemaVersion 2 の不一致の日記(`line` に `image`、`line` の改行、`line` の51文字、`text` の天気なし、`picture` の画像なし、未知の `style`)は要求を送らず、`failed` に日付と contracts/export-format.md の理由が入る。ほかの日記の取り込みは続く(US4-5)
  - schemaVersion 3、`diaries` が配列でないファイルは、従来どおり何も取り込まずにエラー
- [X] T033 [US4] 共有とエクスポート・インポートの E2E のケースを `e2e/diary-styles.spec.ts` に追加し、失敗を確かめる。
  - 自分のテキスト日記の共有で「1枚の画像」と「テキスト」だけが表示される。「1枚の画像」の JPEG に、006 と同じく APP0 と `ICC_PROFILE` の APP2 以外の APPn と COM がない。`navigator.share` のスタブに渡ったテキストに ID・ニックネーム・URL がない(US4-1、US4-2)
  - 3スタイルの日記をエクスポートし、別のアカウントでインポートすると、各日記のスタイル・日付・天気・文章・画像(絵日記のみ)が一致する(US4-3、SC-004)
  - `e2e/fixtures` に置く schemaVersion 1 の ZIP(既存の形式で作ったもの)をインポートすると、すべて絵日記として取り込まれる(US4-4)

### Implementation for User Story 4

- [X] T034 [US4] `apps/web/src/features/share/share-content.ts` の `ShareFields` の `weather` を `Weather | null` にし、`buildShareText` と `layoutPage(lineCount, { picture })` を変更して T027 を通す
- [X] T035 [US4] `apps/web/src/features/share/render.ts` の `renderPageImage` の `image` を任意にし、ない場合は絵の枠を描かず、`layoutPage` に `picture: false` を渡す。天気が `null` なら天気欄の値を描かない(「天気」の見出しは描く)。ニックネーム・ID・URL を描かないことは従来どおり
- [X] T036 [US4] `apps/web/src/features/share/web-share.ts` に形式 `text`(`{ format: 'text'; text: string }`、ファイルなし)を加え、T028 を通す。`navigator.share` の直前に `canShare` を確かめ、前に `await` を置かないことは従来どおり
- [X] T037 [US4] `apps/web/src/features/share/ShareDialog.tsx` の引数を `Diary` 全体に戻し、`diary.style` で形式の一覧を変える。画像のない日記では画像を取得せず、「テキスト」のプレビューはテキストだけにする。T029 を通す
- [X] T038 [US4] `apps/web/src/features/diary/DiaryView.tsx` で、自分の日記ならスタイルにかかわらず「共有する」を表示し、T030 を通す
- [X] T039 [US4] `apps/server/src/diaries/export.ts` を schemaVersion 2 にし、T031 を通す。画像は `picture` のときだけ ZIP に入れ、`readImage` を呼ぶ。1件ずつ読み込んでメモリの使用量を抑える方式は変えない
- [X] T040 [US4] 公開仕様 `docs/export-format.md` を contracts/export-format.md の内容で schemaVersion 2 に改訂する。schemaVersion 1 の形式の説明と、取り込み時に絵日記として扱うことを残す(文書のみ。TDD の対象外)
- [X] T041 [US4] `apps/web/src/features/profile/import.ts` を、schemaVersion 1 と 2 を受け付け、日記ごとに `diaryContentSchema` と `STYLE_RULES` で検証して取り込むように変え、T032 を通す。manifest の構造(配列、`date`、画像のパスの正規表現、件数の上限 20,000)の検証とファイルの大きさの上限は変えない。不一致の理由の文言は contracts/export-format.md のとおり
- [X] T042 [US4] T033 の E2E を通す。schemaVersion 1 の ZIP のフィクスチャを `e2e/fixtures/export-v1.zip` として追加する(画像はテスト用の単色の画像にし、個人の情報を含めない)

**Checkpoint**: 画像のない日記を共有でき、3スタイルの全データを往復でき、旧形式のファイルも取り込める

---

## Phase 7: User Story 5 - 保存済みの日記のスタイルを変える (Priority: P3)

**Goal**: 編集画面でタブを切り替えてスタイルを変えて保存できる。絵日記から画像のないスタイルへ変えるときは、確認のうえ画像を削除する

**Independent Test**: quickstart.md §3 の手順 7。自動では下のテスト

### Tests for User Story 5 ⚠️

- [X] T043 [P] [US5] 編集 API の結合テストを `apps/server/tests/integration/diary-update.test.ts` に追加し、失敗を確かめる(contracts/api.md の PUT、FR-015、FR-015a)。
  - `picture` を `style=text` で、`discardImage` なしで更新すると 422(`image` / `discard_required`)で、保存済みの内容と画像のバイト列が変わらない
  - `discardImage=true` 付きなら 200、`style: 'text'`、`imageUrl: null`。DB の `image_enc` が `NULL`、画像のエンドポイントが 404(US5-3)
  - `style=line` への変更でも同じ。文章に改行がある・51文字なら 422 で何も変わらない(US5-7)
  - `text` / `line` を `style=picture` で画像なしで更新すると 422(`image` / `required`)。画像付きなら 200 で画像が保存される(US5-6)
  - 天気なしの `line` を `style=text` で天気なしで更新すると 422(`weather`)(US5-8)
  - `picture` のまま画像なしで更新すると、従来どおり既存の画像が残る。旧形式の行も同じで、更新後の JSON に `style: 'picture'` が入る
  - `text` / `line` の更新で `image` を送ると 422(`image` / `not_allowed`)
  - `apps/server/tests/integration/log-safety.test.ts` に、スタイルの変更の要求で文章がログに出ないケースを追加する
  - `apps/server/tests/integration/diary-style-migration.test.ts` に、`0002` の適用前に入れた旧形式の絵日記を `PUT`(`style: 'picture'`、画像なし)で文章だけ更新すると、画像のバイト列はそのままで、内容の JSON が `style: 'picture'` 付きになるケースを追加する(FR-013)
- [X] T044 [P] [US5] 編集画面のテストを `apps/web/tests/diary-editor.test.tsx` に追加し、失敗を確かめる(contracts/editor-ui.md §3)。
  - 保存済みの `line` を編集で開くと「1行日記」のタブが選ばれ、ほかのタブにも切り替えられる(US5-1)。編集の書きかけがあれば書きかけのスタイルで開く
  - 保存済みの絵日記で「テキスト日記」にして保存すると、`window.confirm` が「削除」と「元に戻せません」を含む文言で呼ばれる(US5-2)。確定すると `PUT` の本文に `style=text` と `discardImage=true` があり `image` がない(US5-3)
  - `window.confirm` で取り消すと `PUT` が送られず、タブ・文章・天気、保存済みの画像の表示が変わらない(US5-4)
  - 「テキスト日記」に切り替えてから「絵日記」に戻すと、保存済みの画像が表示され、保存時に `window.confirm` が呼ばれない(US5-5)
  - 保存済みの `text` で「絵日記」にして画像なしで保存すると、「絵(画像)」の不足が示され要求が送られない(US5-6)
  - 改行を含む `text` を「1行日記」にすると、文章が変わらず改行の案内が示され保存できない(US5-7)。天気なしの `line` を「テキスト日記」にすると「天気」の不足(US5-8)
- [X] T045 [US5] スタイルの変更の E2E のケースを `e2e/diary-styles.spec.ts` に追加し、失敗を確かめる。
  - 保存済みの絵日記を「テキスト日記」にして保存し、確認ダイアログで取り消すと、閲覧画面の画像が残る。もう一度保存して確定すると、テキスト日記になり、画像の URL が 404、エクスポートに画像がない(US5-2〜US5-4)
  - 1行日記を「絵日記」にして画像を選んで保存すると、絵日記として表示される(US5-6 の正常系)

### Implementation for User Story 5

- [X] T046 [US5] `apps/server/src/diaries/service.ts` の `updateDiaryFromForm` を、変更後のスタイルの規則で検証し、`discardImage` の要否と画像の要否を判定するように変えて T043 を通す。画像の削除は `updateDiary` の同じ `UPDATE` で `image_enc` を `NULL` にする。422 のときは何も書き込まない
- [X] T047 [US5] `apps/web/src/features/diary/DiaryEditor.tsx` の編集で、保存されたスタイル(`savedStyle`)のタブで開き、絵日記から画像のないスタイルへの保存の前に確認し、確定時だけ `discardImage=true` を送るようにして T044 を通す。保存済みの画像の URL(`existingImageUrl`)はタブを切り替えても保持する
- [X] T048 [US5] T045 の E2E を通す。`apps/server/tests/integration/export.test.ts` に、スタイルの変更で画像を削除した日記がエクスポートに画像なしで含まれるケースを追加し、通ることを確かめる(US5-3)

**Checkpoint**: すべてのユーザーストーリーが動く

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: アクセシビリティ、画面幅、暗号化と既存データの最終確認

- [X] T049 [P] `e2e/accessibility.spec.ts` に、記入画面の3つのタブの状態と、3スタイルの表示画面で、`@axe-core/playwright` の WCAG 2.1 AA の違反がないケースを追加し、通ることを確かめる(必要なら `apps/web/src/styles.css` を直す)。WebKit のキーボード操作は既存のテストと同じく `Alt+Tab` を使う(SC-007)
- [X] T050 [P] `e2e/diary-styles.spec.ts` に、幅 360px で3スタイルの記入画面(1行日記の50文字、テキスト日記の400文字)に横スクロールがないケースを追加し、通ることを確かめる(SC-006、Edge Cases「画面の幅より長い1行日記」)
- [X] T051 [P] `e2e/diary-styles.spec.ts` に、文章が `<img src=x onerror=alert(1)>` のテキスト日記・1行日記が、記入画面・表示・共有のテキストで文字としてだけ扱われ、ダイアログ(`alert`)が開かないケースを追加し、通ることを確かめる(FR-017、Edge Cases)
- [X] T052 ADR-0011 に「実装結果」の節を追加し、実装で決定から変わった点(なければ「決定どおり実装した」)を記録する(文書のみ)
- [X] T053 `npm run verify`(型検査、lint、テスト、`npm audit`、secretlint)、`npm run test:e2e`(Chromium と WebKit)、`npm run verify:encryption` を実行し、すべて通ることを確かめる。quickstart.md §2(既存データでの動作確認)と §3 の手動の確認の結果を Issue に記録する

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: なし
- **Foundational (Phase 2)**: すべてのユーザーストーリーの前提
- **US1 (Phase 3)**: Phase 2 の後。MVP
- **US2 (Phase 4)**: US1 の記入画面(T014)の後。T016(書きかけのテスト)は US1 と並行して書ける
- **US3 (Phase 5)**: Phase 2 の後(テストの作成には US1 の作成 API(T012)が要る)。US2 とは独立
- **US4 (Phase 6)**: 共有は Phase 2 の後、作成 API(T012)の後。エクスポート・インポートは T012 の後。US2・US3 とは独立
- **US5 (Phase 7)**: US1(T012、T014)と US2(T020)の後
- **Polish (Phase 8)**: すべてのストーリーの後

### Within Each User Story

- テストを書き、失敗を確かめてから実装する(憲章 V)
- 共有スキーマ → サーバー(サービス)→ Web の部品 → 記入画面・閲覧画面 → E2E の順

### Task Dependencies

| タスク | 依存 |
|---|---|
| T002 | T001 |
| T004 | T003 |
| T007 | T002、T004、T005、T006 |
| T012 | T007、T008 |
| T013 | T009 |
| T014 | T010、T011、T012、T013 |
| T015 | T014 |
| T019 | T016 |
| T020 | T014、T017、T018、T019 |
| T021 | T020 |
| T026 | T012、T014、T022〜T025 |
| T034 | T027 |
| T035 | T034 |
| T036 | T028 |
| T037 | T029、T033、T035、T036 |
| T038 | T030、T037 |
| T039 | T012、T031 |
| T040 | T039 |
| T041 | T032、T033 |
| T042 | T037〜T041 |
| T046 | T012、T043 |
| T047 | T020、T044、T045 |
| T048 | T039、T046、T047 |
| T049〜T053 | すべてのストーリー |

### Parallel Opportunities

- Phase 2: T001(共有)、T003(サーバー)、T006(Web)は並行できる
- US1 のテスト: T008(サーバー)、T009、T010(Web の別ファイル)は並行できる
- US3 のテスト T022〜T024 は互いに並行できる
- US4 のテスト T027〜T032 は互いに別のファイルで並行できる。実装では共有(T034〜T038)とエクスポート・インポート(T039〜T041)を並行できる
- US5 のテスト T043(サーバー)と T044(Web)は並行できる

### Parallel Example: User Story 1

```text
Task: "T008 [US1] 作成 API の結合テスト(apps/server/tests/integration/diary-create.test.ts)"
Task: "T009 [US1] スタイルのタブのテスト(apps/web/tests/style-tabs.test.tsx)"
Task: "T010 [US1] 記入画面のテスト(apps/web/tests/diary-editor.test.tsx)"
```

### Parallel Example: User Story 4

```text
Task: "T027 [US4] 共有の内容のテスト(apps/web/tests/share-content.test.ts)"
Task: "T031 [US4] エクスポートの結合テスト(apps/server/tests/integration/export.test.ts)"
Task: "T032 [US4] インポートのテスト(apps/web/tests/import.test.ts)"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 2(T001〜T007): 既存の絵日記が変わらず動くことを `npm run verify` で確かめる
2. Phase 3(T008〜T015)
3. **止めて確認**: quickstart.md §3 の手順 1、3〜6

US1 だけでは、タブの切り替えで入力が消えうる状態(書きかけにスタイルがない)なので、リリースは US2 まで含める(spec の US2「P1 と同時に必要」)。エクスポート(US4)は憲章 IV で必須のため、リリースまでに満たす(spec の US4)。

### Incremental Delivery

1. Foundational → US1 → US2(P1 の完成)→ US3 → US4 → US5 → Polish
2. 各ストーリーの終わりに `npm run verify` を通す

## 受け入れ条件・要件とタスクの対応

| 仕様 | タスク |
|---|---|
| US1-1、FR-001、FR-002(新規) | T009、T010、T011、T013、T014 |
| US1-2、US1-3、FR-003 | T006、T007、T010、T014 |
| US1-4、US1-5、FR-011 | T006、T007、T011 |
| US1-6、US1-7、US1-12 | T008、T010、T012、T014 |
| US1-8、US1-13、FR-008 | T001、T008、T010、T012、T014 |
| US1-9 | T010、T014 |
| US1-10、FR-006、SC-007 | T009、T011、T013、T049 |
| US1-11、FR-009 | T001、T006、T008、T010、T011 |
| US2-1、FR-004、SC-002 | T017、T018、T020 |
| US2-2、FR-005、SC-005 | T008、T010、T012、T018 |
| US2-3 | T017、T020 |
| US2-4、FR-002(書きかけ) | T016、T017、T018、T019、T020 |
| US2-5 | T017、T018 |
| US2-6 | T017 |
| US3-1、FR-012 | T022、T025 |
| US3-2、US3-3 | T006、T025 |
| US3-4、FR-013、SC-003 | T003、T004、T005、T007、quickstart §2(T053) |
| US3-5 | T023、T024、T025 |
| US4-1、US4-2、FR-018 | T027〜T030、T033〜T038 |
| US4-3、SC-004 | T031、T032、T033、T039、T041 |
| US4-4、FR-014(旧形式) | T003、T032、T033、T041、T042 |
| US4-5、FR-014(不一致) | T001、T032、T041 |
| US5-1、FR-015 | T044、T047 |
| US5-2〜US5-4、FR-015a | T043、T044、T045、T046、T047 |
| US5-5 | T044、T047 |
| US5-6〜US5-8 | T043、T044、T046、T047 |
| FR-007(上限の共有) | T001、T002 |
| FR-010(1日1件) | T008 |
| FR-016(暗号化・ログ) | T005(スタイルが平文に現れないこと)、T008、T043(ログ)。T053 の `verify:encryption` は文章とメールアドレスだけを調べ、スタイルは対象外(監査 L2) |
| FR-017(文字として扱う・サーバーの検証) | T006、T008、T012、T051 |
| SC-001 | T011 |
| SC-006 | T007、T025、T050 |
| Edge Cases: 既存の日付への新規作成 | T008(409)。画面の案内は既存の 001 の動作(変更なし) |
| Edge Cases: 貼り付けの改行 | T010、T014 |
| Edge Cases: 長い1行日記の表示 | T007、T050 |
| Edge Cases: 空白だけの文章 | T001、T010 |
| Edge Cases: 画像を選んでテキスト日記で保存 | T010、T017、T018 |
| Edge Cases: 接続なしでの切り替え | T017、T018 |
| Edge Cases: マークアップ・未知のスタイル | T001、T006、T008、T032、T051 |
| Edge Cases: 保存の失敗 | T010 |
| Requirements Analyst の申し送り: マイグレーションとテスト・ADR | ADR-0011(作成済み)、T003、T004、T052 |
| 申し送り: エクスポート形式の改訂と旧形式の互換 | T031、T032、T039〜T042 |
| 申し送り: 書きかけの保持 | T016〜T021 |
| 申し送り: 006 の共有への影響 | T027〜T030、T033〜T038 |
| 申し送り: スタイルの暗号化 | T005、T007 |

## Notes

- [P] のタスクは、別のファイルで依存がない
- テストの変更が仕様変更による場合は、その理由をコミットメッセージに書く(憲章 V)。この機能で既存のテストを変えるのは、冒頭の「既存のテストの変更」と T030 だけ
- コミットメッセージは英語の Conventional Commits で、末尾に `(008)` を付ける
- 本番へのデプロイ(`private:*`)とマイグレーションの本番適用は人間が行う
