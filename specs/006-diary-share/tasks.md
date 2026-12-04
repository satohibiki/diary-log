---

description: "絵日記の共有の実装タスク"
---

# Tasks: 絵日記の共有

**Input**: Design documents from `/specs/006-diary-share/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/share-ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。

**Organization**: ユーザーストーリーごとに分け、それぞれ単独で実装とテストができるようにする。1つのタスクは1回のコミットで終わる大きさにする。

**計画で済んでいること**: ADR-0010(`docs/adr/0010-diary-sharing.md`)は計画の段階で作成済み。依存関係の追加はない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1、US2、US3)
- パスはリポジトリのルートからの相対パス(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)
- `e2e/diary-share.spec.ts`、`apps/web/tests/share-content.test.ts`、`apps/web/tests/share-dialog.test.tsx` は複数のタスクで追記する。同じファイルのタスクは並行させない

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: なし。依存関係の追加、設定の変更、マイグレーションはない(plan.md の Technical Context)。ADR-0010 は作成済み。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: US1 と US2 が共通で使う、本人限定の画像の取得と、端末の共有機能への受け渡し

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない

- [X] T001 [P] `GET /api/v1/me/diaries/:date/image` の結合テストを新しいファイル `apps/server/tests/integration/diary-share-image.test.ts` に書き、失敗を確かめる(contracts/api.md)。確かめる内容は次のとおり。
  - 本人の絵日記: 200、`content-type: image/webp`、`cache-control: no-store`、`x-content-type-options: nosniff`。`makeJpegWithGps()` で保存した画像の応答に Exif がなく、`TestCamera` の文字列を含まない(FR-009)
  - 承認済みのフォロワーが同じ日付で要求しても、本人のその日の絵日記がなければ 404。フォロー先の絵日記は取得できない(FR-002、FR-017)。404 の本文は、存在しない日付の 404 と同じ
  - 不正な日付(`2026-13-01`、`abc`)は 404
  - 削除した絵日記は 404(Edge Cases)
  - 未ログインは 401
  - あわせて `apps/server/tests/integration/log-safety.test.ts` に、このエンドポイントの要求で文章・画像のバイト列・メールアドレスがログに出ないことのケースを追加する(FR-016)
- [X] T002 `GET /me/diaries/:date/image` を `apps/server/src/diaries/routes.ts` に追加し、T001 を通す。
  - `requireAuth('full')`。日付は `diaryDateSchema.safeParse` で検証し、不正なら `errors.notFound()`
  - `findDiary(deps, c.get('session').userId, date)` で本人の絵日記だけを探し、なければ `errors.notFound()`。`:handle` を受け取らない
  - 応答は既存の閲覧用と同じく `readImage(deps, row)` を `image/webp` で返す(DRY)
- [X] T003 [P] 端末の共有機能の判定と受け渡しのテストを新しいファイル `apps/web/tests/web-share.test.ts` に書き、失敗を確かめる(contracts/share-ui.md §2、§4)。`navigator.share` と `navigator.canShare` はテストごとにスタブする。確かめる内容は次のとおり。
  - `canShareFiles()`: `share` か `canShare` がない場合は `false`。`canShare({ files: [JPEG の File] })` が `false` なら `false`、`true` なら `true`
  - `shareContent({ format: 'page', file })` は `navigator.share` を `{ files: [file] }` だけで呼ぶ。`title`、`url`、`text` のキーを含まない(FR-008)
  - `shareContent({ format: 'photo-text', file, text })` は `{ files: [file], text }` で呼ぶ。`title`、`url` を含まない
  - `navigator.share` の解決 → `'shared'`、`DOMException('', 'AbortError')` → `'cancelled'`(FR-019)
  - それ以外の例外(`NotAllowedError`、`TypeError`)→ `UserFacingError`、メッセージは「共有できませんでした」(FR-018)。元の例外のメッセージを含まない
  - 呼ぶ直前の `canShare(引数)` が `false` → `UnsupportedShareError`、メッセージは「この環境では共有できません」。`navigator.share` は呼ばれない(FR-011)
- [X] T004 `apps/web/src/features/share/web-share.ts` を新しく作り、T003 を通す。
  - `ShareFormat = 'page' | 'photo-text'`、`ShareContent = { format; file: File; text?: string }` の型(data-model.md)
  - `canShareFiles()`、`shareContent(content)`、`UnsupportedShareError`(`UserFacingError` を継承)
  - `shareContent` は `async` の前処理を挟まず、`canShare` の確認の直後に `navigator.share` を呼ぶ(transient activation。research.md §6)

**Checkpoint**: 本人限定の画像の取得と共有機能の呼び出しができ、`npm run test` が通る

---

## Phase 3: User Story 1 - 絵日記を1枚の画像として共有する (Priority: P1) 🎯 MVP

**Goal**: 自分の絵日記の閲覧画面から、絵日記のページを1枚の JPEG にまとめ、プレビューと確定を経て端末の共有機能へ渡せる

**Independent Test**: quickstart.md §2.1 の手順 1〜5、§2.3 の手順 1。自動では `e2e/diary-share.spec.ts` の US1 のケース

### Tests for User Story 1 ⚠️

- [X] T005 [P] [US1] 折り返しとレイアウトの計算のテストを新しいファイル `apps/web/tests/share-content.test.ts` に書き、失敗を確かめる(research.md §3)。文字の幅を測る関数は「1文字 = 40」を返すスタブを使う。確かめる内容は次のとおり。
  - `wrapText(text, maxWidth, measure)`: `maxWidth = 952` で、全角23文字ごとに折り返す。`\n` で必ず改行し、連続する `\n` は空行として保つ。文字を落とさない(結果を連結し、折り返しで入れた区切りを除くと元の文字列と一致する)。サロゲートペア(絵文字)を途中で分けない
  - 400文字・改行なしの文章が18行になり、末尾の文字まで含まれる(US1-5)
  - `layoutPage(lineCount)`: 幅 1080。文章欄の行数は `max(MIN_RULED_LINES, lineCount)`(`MIN_RULED_LINES` は `apps/web/src/lib/ruled-lines.ts` から読み込む)。高さ = 外周 40 + 見出し 80 + 枠線 2 + 絵の枠 750 + 日付と天気の欄 112 + 行数 × 64 + 下余白 16 + 枠線 2 + 外周 40(research.md §3 の表の値。8行なら 1,554、18行なら 2,194)
  - 面積が `16_777_216` 以下なら `scale = 1`。改行だけ400行の場合は `scale < 1` で、`幅 × scale` と `高さ × scale` の積が `16_777_216` 以下(FR-006、計画の T9)
- [X] T006 [US1] 共有の E2E のテストを新しいファイル `e2e/diary-share.spec.ts` に書き、失敗を確かめる(quickstart.md §1)。`page.addInitScript` で `navigator.share` を、渡された引数(`File` のバイト列、名前、`type`、`text`、キーの一覧)を `window` に記録するスタブに、`navigator.canShare` を `true` を返すスタブに置き換える。`seedUser`、`seedFollow`、`signInAs`、`seedDiary`(`e2e/helpers/seed-session.ts`)と `e2e/fixtures/photo-with-gps.jpg` を使う。確かめる内容は次のとおり。
  - 自分の絵日記で「共有する」→「1枚の画像」を押すと、プレビューの画像(`alt="共有する画像のプレビュー"`)と注意書き「共有先へ渡した内容は、このサービスから取り消せません」が表示され、この時点で `navigator.share` は呼ばれていない(US1-1、FR-010)
  - 「共有する」(確定)で `navigator.share` が1回呼ばれ、引数のキーは `files` だけ。ファイルは1件、`type` が `image/jpeg`、名前が `diary-YYYY-MM-DD.jpg`(US1-2)
  - JPEG のバイト列に APP1(`0xFFE1`)の Exif セグメントがなく、幅が 1080(SOF の値)。バイト列に ID、ニックネーム、メールアドレス、`http` の文字列を含まない(US1-4、FR-008、FR-009、SC-003)
  - プレビューで「やめる」を押すと、ダイアログが閉じ、`navigator.share` は呼ばれない(US1-6)
  - 承認済みのフォロー先の絵日記の閲覧画面に「共有する」が表示されない(US1-7、FR-002)
  - 共有の操作の間、アプリのオリジン以外への要求が1件もない(`page.on('request')`。FR-012、SC-004)
  - 共有の前後で、`localStorage`、`sessionStorage`、`caches.keys()`、IndexedDB のデータベースの一覧と下書きの件数が変わらない(FR-014、SC-005)
  - (監査 M1)Canvas に描いた文字は画素になり、JPEG のバイト列の検査では見つけられないため、`addInitScript` で `CanvasRenderingContext2D.prototype.fillText` と `drawImage` をラップして呼び出しを記録する。`fillText` に渡した文字列が、日付の見出し、日付欄、「天気」と天気の表記、文章の各行だけで、ニックネーム・ID・メールアドレス・`http` を含まないこと、`drawImage` の呼び出しが絵の1回だけ(プロフィール画像を描いていない)であることを確かめる(US1-4、FR-008、SC-003、ADR-0010 の条件5)
- [X] T007 [P] [US1] 共有ダイアログのテストを新しいファイル `apps/web/tests/share-dialog.test.tsx` に書き、失敗を確かめる。`apps/web/src/features/share/render.ts` は `vi.mock` で `renderPageImage` を固定の JPEG の `File` を返すスタブにし、`web-share.ts` の `canShareFiles` と `shareContent` もスタブにする。`api-client` の `apiBlob` もスタブにする。確かめる内容は次のとおり(contracts/share-ui.md §3、data-model.md の状態遷移)。
  - 開くと見出し「絵日記を共有する」と、ボタン「1枚の画像」が表示される。既定で選ばれた形式はない(FR-013)
  - `canShareFiles()` が `false` のとき、「この環境では共有できません」を表示し、形式のボタン、ダウンロードのリンク(`a[download]`)、`apiBlob` の呼び出しがない(US3-3、FR-011)
  - 「1枚の画像」を押すと、`apiBlob('/me/diaries/<date>/image')` で画像を取得し、作成中は `role="status"` に「共有用の内容を作っています」、完成後にプレビューの画像と注意書き、「ID、ニックネーム、URL は含まれません。」が表示される。`shareContent` はまだ呼ばれていない(FR-010)
  - 「共有する」(確定)を押すと `shareContent` が `{ format: 'page', file }` で1回呼ばれ、`'shared'` で閉じる。エラーは表示されない
  - 「やめる」で閉じると `shareContent` は呼ばれず、`URL.revokeObjectURL` がプレビューの URL で呼ばれる。アンマウントでも呼ばれる(FR-014)
  - 閉じてから開き直すと、形式の選択から始まり、前回のプレビューは表示されない(Edge Cases「繰り返し」)
  - 作成中に閉じた場合、完成した内容はプレビューに出ず、その Object URL は直ちに解放される
  - `localStorage.setItem` と `indexedDB.open` が呼ばれない(FR-014)
- [X] T008 [P] [US1] 閲覧画面のテストを `apps/web/tests/diary-view.test.tsx` に追加し、失敗を確かめる。
  - 自分の絵日記では「共有する」ボタンが「編集する」「削除する」と同じ並びに表示され、押すと共有ダイアログが開く(FR-003)
  - 他の利用者(フォロー先)の絵日記では「共有する」が表示されない(US1-7、FR-002)

### Implementation for User Story 1

- [X] T009 [US1] `wrapText`、`layoutPage` と、レイアウトの定数(幅 1080、外周 40、見出し 80、絵の枠 1000×750、日付と天気の欄 112、行の高さ 64、文字 40px、文章欄の左右の余白 24、下余白 16、面積の上限 `16_777_216`)を新しいファイル `apps/web/src/features/share/share-content.ts` に実装し、T005 を通す。純粋な関数にし、DOM と Canvas に依存しない。書記素の分割は `Intl.Segmenter` を使う
- [X] T010 [US1] `renderPageImage({ date, weather, body, image })` を新しいファイル `apps/web/src/features/share/render.ts` に実装する(contracts/share-ui.md §5、research.md §3)。
  - `document.fonts.load('40px "Klee One"', body)` を待ち、失敗したら `UserFacingError('共有用の画像を作れませんでした')`
  - `createImageBitmap(image)` で解読し、`<canvas>` に、見出し(`formatJapaneseDate`)、ページの枠、絵(4:3 の枠に contain、切り取らない)、日付欄(`formatDiaryDay`)、天気欄(「天気」と `WEATHER_ICONS`・`WEATHER_LABELS`)、点線の罫線と文章(`wrapText` の結果を `fillText`)を描く。`layoutPage` の `scale` を `ctx.scale` に使う
  - 紙 `#e6e6e6`、線 `#222`、罫線 `#666`、文字 `#222`。CSS 変数と同じ値だが共通化しない理由をコメントに書く(research.md §3、憲章 VII)
  - ニックネーム、ID、URL、サービス名を描かない(FR-008)
  - `canvas.toBlob(cb, 'image/jpeg', 0.9)` の結果が `null` なら同じエラー。`File` の名前は `diary-YYYY-MM-DD.jpg`
  - 描画後に `ImageBitmap.close()` を呼び、Canvas を DOM に追加しない
- [X] T011 [US1] 共有ダイアログ `apps/web/src/features/share/ShareDialog.tsx` を新しく作り、ダイアログとプレビューのスタイルを `apps/web/src/styles.css` に追加して、T007 を通す。
  - `<dialog>` と `showModal()`、`aria-labelledby`。Esc と「やめる」で閉じる(FR-020)
  - 状態は data-model.md の `ShareState` に従う。この時点では形式は「1枚の画像」のみ
  - 画像は既存の `apiBlob('/me/diaries/${date}/image')` で取得する。文章・日付・天気は、渡された `Diary` を使う(research.md §5)
  - プレビューは `URL.createObjectURL`。破棄の契機(成功、取り消し、失敗、やめる、選び直し、アンマウント)で `URL.revokeObjectURL` を呼ぶ(FR-014)
  - 確定のボタンの `onClick` では、最初に `shareContent(content)` を呼ぶ(前に `await` を置かない)
  - エラーは既存の `ErrorMessage` で表示する
  - スタイル: 幅 `min(100vw - 2rem, 40rem)`、プレビューの画像 `max-width: 100%`、縦にあふれたらダイアログ内でスクロール(FR-021)
- [X] T012 [US1] `apps/web/src/features/diary/DiaryView.tsx` の `.diary-actions` に「共有する」ボタンを追加し、押したら `ShareDialog` を開く。表示は `diary.author.handle === me.handle` のときだけ。閉じたらフォーカスを「共有する」に戻す。T008 と T006 の US1 のケースを通す

**Checkpoint**: 「1枚の画像」の共有が単独で動き、`npm run test` と `npx playwright test e2e/diary-share.spec.ts` が通る(MVP)

---

## Phase 4: User Story 2 - 添付の画像とテキストのセットで共有する (Priority: P2)

**Goal**: 保存済みの画像を JPEG にしたものと、日付・天気・文章のテキストを、プレビューと確定を経て端末の共有機能へ渡せる

**Independent Test**: quickstart.md §2.1 の手順 6〜7。自動では `e2e/diary-share.spec.ts` の US2 のケース

### Tests for User Story 2 ⚠️

- [X] T013 [P] [US2] 共有テキストのテストを `apps/web/tests/share-content.test.ts` に追加し、失敗を確かめる(data-model.md の「テキストの形式」)。
  - `buildShareText({ date: '2026-11-07', weather: 'sunny', body })` が `2026年11月7日(土)\n天気: 晴れ\n\n{body}` になる(FR-007)
  - `body` の改行(連続する空行を含む)がそのまま残る
  - `<script>alert(1)</script>`、`&amp;`、`#タグ` を含む `body` が、エスケープも削除もされずにそのまま入る(US2-5)
  - 引数の型が日付・天気・文章だけを受け取り、`Diary` の `author` や `imageUrl` を受け取らない(ID、ニックネーム、URL が入る余地がない。FR-008、US2-3)
- [X] T014 [US2] 「画像とテキスト」の E2E のケースを `e2e/diary-share.spec.ts` に追加し、失敗を確かめる。
  - 「画像とテキスト」を選ぶと、画像のプレビューと、日付・天気・文章の全文のテキストのプレビューが表示され、まだ `navigator.share` は呼ばれていない(US2-1)
  - 確定すると、引数のキーは `files` と `text` だけ。ファイルは `image/jpeg`、寸法は保存済みの画像と同じ、Exif の APP1 がない(US2-4、FR-009)
  - `text` が `buildShareText` の形式と一致し、ID、ニックネーム、メールアドレス、`http` を含まない(US2-3)
  - 文章に `<img src=x onerror=alert(1)>` を含む絵日記で、プレビューにその文字列がそのまま表示され、ダイアログが開かない(`page.on('dialog')` が発生しない)。`text` にもそのまま入る(US2-5、計画の T6)
- [X] T015 [P] [US2] 共有ダイアログのテストを `apps/web/tests/share-dialog.test.tsx` に追加し、失敗を確かめる。`render.ts` の `toJpeg` を `vi.mock` でスタブにする。
  - 「画像とテキスト」のボタンがあり、押すとテキストのプレビューが `white-space: pre-wrap` の要素にテキストとして表示される(HTML として解釈されない)
  - 確定で `shareContent` が `{ format: 'photo-text', file, text }` で呼ばれる
  - プレビューの表示中に形式を選び直すと、前の内容の Object URL が解放され、新しい内容が作られる

### Implementation for User Story 2

- [X] T016 [US2] `buildShareText({ date, weather, body })` を `apps/web/src/features/share/share-content.ts` に実装し、T013 を通す。日付は `formatJapaneseDate`、天気は `WEATHER_LABELS` を使う(DRY)
- [X] T017 [US2] `toJpeg(image: Blob, name: string): Promise<File>` を `apps/web/src/features/share/render.ts` に実装する(research.md §4)。`createImageBitmap` で解読し、同じ寸法の `<canvas>` に描いて `image/jpeg`、品質 0.92 で書き出す。`null` や解読の失敗は `UserFacingError('共有用の画像を作れませんでした')`
- [X] T018 [US2] `apps/web/src/features/share/ShareDialog.tsx` に「画像とテキスト」の形式を追加し、T015 と T014 を通す。テキストのプレビューは React のテキストとして描き、`dangerouslySetInnerHTML` を使わない

**Checkpoint**: 「1枚の画像」と「画像とテキスト」がそれぞれ単独で動く

---

## Phase 5: User Story 3 - 共有に失敗したことが分かる (Priority: P3)

**Goal**: 作成や受け渡しの失敗、非対応の環境では失敗を表示し、利用者が自分で取り消した場合はエラーを表示しない

**Independent Test**: quickstart.md §2.1 の手順 8〜9、§2.2。自動では `e2e/diary-share.spec.ts` の US3 のケース

### Tests for User Story 3 ⚠️

- [X] T019 [P] [US3] 失敗と取り消しのテストを `apps/web/tests/share-dialog.test.tsx` に追加し、失敗を確かめる(research.md §9)。
  - `apiBlob` が `ApiError(0, NETWORK_ERROR_TITLE)` を投げる → その文言を `role="alert"` で表示し、プレビューと確定のボタンを出さず、`shareContent` を呼ばない(US3-1)
  - `apiBlob` が 404 の `ApiError`(title「見つかりません」)を投げる → その文言を表示し、共有を中止する(Edge Cases「削除」)
  - `renderPageImage` が `UserFacingError('共有用の画像を作れませんでした')` を投げる → その文言を表示する
  - `shareContent` が `'cancelled'` を返す → ダイアログを閉じ、`role="alert"` を表示しない(US3-2、FR-019)
  - `shareContent` が `UserFacingError('共有できませんでした')` を投げる → その文言を表示し、内容を破棄する(FR-018)
  - `shareContent` が `UnsupportedShareError` を投げる → 「この環境では共有できません」を表示し、ダウンロードなどの代わりの手段を表示しない(FR-011)
  - どのエラーの表示にも、絵日記の文章が含まれない(FR-016)
  - (監査 M2)`apiBlob` が 401 の `ApiError` を投げる → 日記の文章がエラーの表示に出ず、プレビューも確定のボタンも出ない。作成済みの Object URL が revoke される(FR-014、Edge Cases「ログアウト／ログインの期限切れ」)
- [X] T020 [US3] 失敗の E2E のケースを `e2e/diary-share.spec.ts` に追加し、失敗を確かめる。
  - `context.setOffline(true)` の後に「1枚の画像」を選ぶ → 接続できないことが表示され、`navigator.share` は呼ばれない(US3-1)
  - `navigator.share` のスタブが `AbortError` で拒否する → エラーが表示されない(US3-2)
  - `navigator.canShare` を削除したページで「共有する」を押す → 「この環境では共有できません」が表示され、`a[download]` がなく、画像の要求(`/api/v1/me/diaries/*/image`)も発生しない(US3-3)

### Implementation for User Story 3

- [X] T021 [US3] `apps/web/src/features/share/ShareDialog.tsx` のエラーの扱いを、T019 と T020 を通すように仕上げる。取り消し(`'cancelled'`)は非エラーとして閉じ、それ以外の失敗は `ErrorMessage` で表示する。どの失敗でも、作りかけ・作成済みの内容を破棄する。エラーを握りつぶさない(憲章 VIII)

**Checkpoint**: すべてのユーザーストーリーが単独で動き、失敗と取り消しが仕様どおりに表示される

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: アクセシビリティ、極端な入力、データの取り扱いの説明、最終確認

- [X] T022 [P] データの取り扱いの説明のテストを `apps/web/tests/privacy.test.tsx` に追加し、失敗を確かめる。「共有」の見出しがあり、次の内容が書かれている: 共有は自分の絵日記だけで、端末の共有機能を通じて利用者が送り先を選ぶこと、サービスが LINE やメールへ直接送らないこと、共有するのは絵・日付・天気・文章だけであること、共有先へ渡した内容はサービスから取り消せないこと、共有先へ渡した後は端末や共有先のアプリでの扱いがサービスの管理外になること(監査 L5)、共有の履歴を記録しないこと(ADR-0010 の影響)
- [X] T023 `apps/web/src/features/legal/PrivacyPage.tsx` に「共有」の節を追加し、T022 を通す
- [X] T024 アクセシビリティと画面幅の E2E のケースを `e2e/diary-share.spec.ts` に追加し、失敗を確かめてから(必要なら `apps/web/src/styles.css` を直して)通す。
  - キーボードだけ(Tab、Enter、Esc)で、「共有する」→ 形式の選択 → 確定、および Esc で閉じてフォーカスが「共有する」に戻ることができる(FR-020)
  - 幅 360px で、形式の選択とプレビュー(縦長の画像とテキスト)の表示中に `document.documentElement.scrollWidth <= clientWidth`(FR-021)
  - `@axe-core/playwright` で、ダイアログの各状態(選択、プレビュー、エラー)に WCAG 2.1 AA の違反がない
- [X] T025 極端な入力の E2E のケースを `e2e/diary-share.spec.ts` に追加し、通ることを確かめる(計画の T9、Edge Cases)。
  - 文章が改行だけ400個の絵日記で「1枚の画像」を共有でき、JPEG の幅 × 高さが `16_777_216` 以下
  - 縦長(600×1600)と横長(1600×600)の画像の絵日記で、共有でき、エラーにならない
  - 通らない場合は、`share-content.ts` または `render.ts` を直してから通す
- [ ] T026 `npm run verify`(型検査、lint、テスト、`npm audit`、secretlint)と `npm run test:e2e` を実行し、すべて通ることを確かめる。quickstart.md §2 の手動の確認(実機の LINE とメール、パソコンのブラウザ)の結果を Issue に記録する(SC-002)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: なし
- **Foundational (Phase 2)**: すべてのユーザーストーリーの前提
- **US1 (Phase 3)**: Phase 2 の後。MVP
- **US2 (Phase 4)**: Phase 2 の後。`ShareDialog.tsx`(T011)と `render.ts`(T010)に追記するため、実装(T017、T018)は US1 の後に行う。テスト(T013、T015)は US1 と並行して書ける
- **US3 (Phase 5)**: `ShareDialog.tsx` のエラーの扱いを仕上げるため、US1 の後。US2 とは独立
- **Polish (Phase 6)**: T022〜T023 はいつでも可。T024〜T026 はすべてのストーリーの後

### Within Each User Story

- テストを書き、失敗を確かめてから実装する(憲章 V)
- 純粋な関数(`share-content.ts`)→ 描画(`render.ts`)→ ダイアログ(`ShareDialog.tsx`)→ 閲覧画面(`DiaryView.tsx`)の順

### Task Dependencies

| タスク | 依存 |
|---|---|
| T002 | T001 |
| T004 | T003 |
| T009 | T005 |
| T010 | T009、T006(監査 L1: 描画の失敗する E2E を先に書く) |
| T011 | T004、T007、T010 |
| T012 | T008、T011、T006 |
| T016 | T013 |
| T017 | T010、T014(監査 L1: 失敗する E2E を先に書く) |
| T018 | T014、T015、T016、T017 |
| T021 | T019、T020、T012 |
| T023 | T022 |
| T024、T025 | T018、T021 |
| T026 | すべて |

### Parallel Opportunities

- Phase 2: T001(サーバー)と T003(Web)は並行できる
- US1 のテスト: T005、T007、T008 は別のファイルなので並行できる(T006 は E2E のファイルを新しく作るため、ほかの E2E のタスクより先)
- US2 のテスト T013、T015 は US1 の実装と並行して書ける
- T022 はほかのすべてと並行できる

### Parallel Example: User Story 1

```text
Task: "T005 [US1] 折り返しとレイアウトの計算のテスト(apps/web/tests/share-content.test.ts)"
Task: "T007 [US1] 共有ダイアログのテスト(apps/web/tests/share-dialog.test.tsx)"
Task: "T008 [US1] 閲覧画面のテスト(apps/web/tests/diary-view.test.tsx)"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 2(T001〜T004)
2. Phase 3(T005〜T012)
3. **止めて確認**: quickstart.md §2.1 の手順 1〜5 を実機で確かめる

### Incremental Delivery

1. Foundational → US1(1枚の画像)→ US2(画像とテキスト)→ US3(失敗の表示)→ Polish
2. 各ストーリーの終わりに `npm run verify` を通す

## 受け入れ条件・要件とタスクの対応

| 仕様 | タスク |
|---|---|
| US1-1、US1-2、FR-005、FR-010 | T006、T007、T011、T012 |
| US1-3、SC-002 | T006(自動の範囲)、T026(実機の LINE・メール) |
| US1-4、FR-008、FR-009、SC-003 | T001、T003、T006、T010 |
| US1-5、FR-006 | T005、T009、T010、T025 |
| US1-6 | T006、T007 |
| US1-7、FR-002、FR-003、FR-017 | T001、T002、T006、T008、T012 |
| US2-1、FR-007 | T013、T014、T015、T016、T018 |
| US2-2 | T014(自動の範囲)、T026(実機のメール) |
| US2-3 | T013、T014 |
| US2-4 | T014、T017 |
| US2-5 | T013、T014、T015、T018 |
| US3-1、FR-018 | T019、T020、T021 |
| US3-2、FR-019 | T003、T019、T020 |
| US3-3、FR-011 | T003、T007、T019、T020 |
| FR-001、FR-012 | ADR-0010(作成済み)、T006(外部への要求なし)、T002(サーバーは画像を返すだけ) |
| FR-004 | T011(1件の `Diary` だけを受け取る)、T006 |
| FR-013 | T003、T007(既定の形式なし、確定まで呼ばない) |
| FR-014、SC-005 | T001(`no-store`)、T006、T007、T011 |
| FR-015 | T002(記録しない)、T022 |
| FR-016 | T001(log-safety)、T019 |
| FR-020、FR-021 | T011、T024 |
| SC-001(5回以内) | T006(「共有する」→ 形式 → 確定の3回) |
| SC-004 | T006、T007 |
| SC-006 | T019、T020 |
| Edge Cases(削除、ログアウト、縦長・横長、改行、繰り返し、接続なし) | T001、T007、T019、T020、T025 |

## Notes

- [P] のタスクは、別のファイルで依存がない
- テストの変更が仕様変更による場合は、その理由をコミットメッセージに書く(憲章 V)。この機能では既存のテストの期待値を変えない
- コミットメッセージは英語の Conventional Commits で、末尾に `(006)` を付ける

---

## Phase 7: Convergence

**Purpose**: T025 の後、T026 の自動の確認の一部として全 spec の E2E を WebKit(`--project=webkit`)で実行したところ、`diary-share.spec.ts` の US1・US2 の JPEG の検査(APP1 がないこと)とキーボード操作のテストが失敗した。その差分を埋める(`/speckit-converge`)。T026 は、実機の LINE・メールでの確認が残っているため未完了のまま

- [X] T027 [US1] [US2] JPEG から埋め込み情報のセグメントを取り除く純粋な関数 `stripJpegMetadata` のテストを `apps/web/tests/share-content.test.ts` に追加し、失敗を確かめる。WebKit の `canvas.toBlob('image/jpeg')` は、APP1(Exif: 色空間と画素数)と APP13(Photoshop/IPTC)を書き込むため、「Canvas から書き出せば埋め込み情報は入らない」(research.md §3、§4)が Safari では成り立たない(FR-009、SC-003、ADR-0010 の条件5)。確かめる内容: APP1、APP3〜APP15、COM を取り除き、APP0(JFIF)、APP2(ICC の色情報)、画像のデータはそのまま残す。JPEG でないバイト列はエラーにする(APP2 の扱いは T030 で `ICC_PROFILE` に限定)
- [X] T028 [US1] [US2] `stripJpegMetadata` を `apps/web/src/features/share/share-content.ts` に実装し、`render.ts` の JPEG の書き出し(`renderPageImage` と `toJpeg` の両方)で使って T027 を通す。`e2e/diary-share.spec.ts` の JPEG の検査を、APP0・APP2 以外の APPn と COM がないことに強める
- [X] T029 `e2e/diary-share.spec.ts` のキーボード操作のテスト(T024)を、WebKit では `Alt+Tab` でボタンへ移るようにする(Safari の既定ではボタンは Tab の対象外。`e2e/accessibility.spec.ts` と同じ扱い)
- [X] T030 [US1] [US2] コードレビューの提案により、`stripJpegMetadata` で残す APP2 を識別子が `ICC_PROFILE` のものだけにする(APP2 は MPF にも使われる)。`apps/web/tests/share-content.test.ts` に MPF の APP2 を取り除くケースを追加して失敗を確かめてから実装し、`e2e/diary-share.spec.ts` の検査も同じ規則にする。あわせて research.md §3・§4、plan.md の扱うデータの表と脅威 T2、contracts/share-ui.md §5、data-model.md の記述を実装に合わせる
