# Contract: E2E の変更(診断用のテスト・下書きの helper・対象テスト)

**Feature**: `054-fix-draft-guide-e2e` | **根拠**: research.md §2・§5

## D1. `e2e/helpers/draft.ts`(main に残る。動作は変えない)

- 今の `expectDraftSaved` の中の `page.evaluate(...)`(IndexedDB `diary-drafts` を開き、`drafts` の全件に本文が含まれるかを返す。DB がなければ作らずに `false`)を、`hasDraft(page: Page, text: string): Promise<boolean>` に切り出す。中身は 1 文字も変えない。
- `expectDraftSaved(page, text)` は `expect.poll(() => hasDraft(page, text)).toBe(true)` にする(待ちの上限・間隔は既定のまま。今と同じ)。
- 診断用のテストがある間だけ `hasDraft` を `export` する。診断用のテストを消すコミット(D2 の後始末)で `export` を外す。
- 確かめ方: `e2e/diary.spec.ts` の `:42`・`:67` と、`expectDraftSaved` を使う他のファイルが、切り出しの前後で同じく成功する(`npm run verify` の型検査と、段階 1・2 の実行)。

## D2. `e2e/draft-close-054.spec.ts`(一時的。main にマージしない)

- 先頭のコメントに「054 の診断用。main にマージしない。段階 2 の前に削除する」と書く。
- `test`・`expect` は `./helpers/test.ts` から import する(045 の lint の規則。`eslint.config.js` の `e2e/**/*.spec.ts`)。
- `beforeEach` と前提は `e2e/diary.spec.ts` と同じ(`signInAs(context, await seedUser(uniqueHandle('dia')))`、`page.clock.setFixedTime(new Date(2026, 10, 8, 9, 0))`、`/diaries/new`、`文章` に「8かのぶん」)。2 枚目のタブは `setViewportSize({ width: 360, height: 740 })` と `setFixedTime(new Date(2026, 10, 22, 9, 0))` も同じ。
- 3 件のテスト(名前の先頭で `--grep` できるようにする):
  - **`054 A: …`**: 入力の直後に `page.close()`。2 枚目のタブで `getByRole('button', { name: '保存する' })` が `toBeEnabled()`(= 読み込みが終わり、案内の元の一覧も終わっている)になってから、`getByRole('navigation', { name: '書きかけの絵日記' })` が `toHaveCount(0)`、`hasDraft(later, '8かのぶん')` が `false` であることを確かめる。
  - **`054 B: …`**: 入力の後 `expectDraftSaved(page, '8かのぶん')`、`page.close()`。2 枚目のタブで案内が `toContainText('書きかけの絵日記があります')`。
  - **`054 C: …`**: 入力の直後に `保存する` の `isEnabled()` を 1 回読み(`loadedAtFill`)、時刻を取る。`page.waitForTimeout(800)` の後、`hasDraft` を 1 回読む(`savedAt800`。この前に IndexedDB を読まない)。その後 `expect.poll(() => hasDraft(page, '8かのぶん'), { intervals: [50] }).toBe(true)` で書かれるまで待ち、入力からの時間(`savedMs`)を取る。`console.log` で `[054-timing] project=<名前> loadedAtFill=<真偽> savedAt800=<真偽> savedMs=<整数>` の 1 行だけを出す。時間の条件で失敗させない(書かれないまま 15 秒経った場合だけ、`expect.poll` の失敗として表に出る。憲章 VIII)。
- `waitForTimeout` は C の 0.8 秒(対象テストの前提を写すため)だけ。`skip`・`fixme`・`retries`・`timeout` の指定を書かない。
- ログ・注釈に本文・ハンドル・メールアドレスを出さない(FR-011)。

## D3. `e2e/diary.spec.ts` の対象テスト(main に残る)

- `:85` の `await page.waitForTimeout(800);` を `await expectDraftSaved(page, '8かのぶん');` に置き換え、`:45` と同じ形のコメント(045 の待ち方を 054 で当てはめたこと)を 1 行付ける。
- それ以外の行(手順・期待値・360px の確認・案内のリンクの名前)を変えない(FR-006、SC-005)。
- 同じファイルの他のテストを変えない(`:58` を含む。research.md §5)。
- 確かめ方: `git diff origin/main -- e2e/diary.spec.ts` が、`:85` の 1 行の置き換えとコメントの 1 行だけ。

## D4. `e2e/draft-webkit-054.spec.ts`(2026-12-31 追加。一時的。main にマージしない。research.md §9)

- 先頭のコメントに「054 の webkit の診断用。main にマージしない。段階 4 の前に削除する」と書く。`test`・`expect` は `./helpers/test.ts` から import する。
- `beforeEach` と 1 枚目のタブの前提は `e2e/diary.spec.ts` の対象テストと同じ(利用者の作成、`setFixedTime(new Date(2026, 10, 8, 9, 0))`、`/diaries/new`、`文章` に「8かのぶん」)。2 枚目のタブは開かない(失敗は 1 枚目のタブで起きている)。
- 状態を読む処理は、このファイルの中の 1 つの関数にする(`loaded`: `getByRole('button', { name: '保存する' }).isEnabled()`、`alert`: `locator('form.diary-editor > p[role="alert"]').count() > 0`(記入画面の `ErrorMessage` だけを数える。タグの入力(`TagInput.tsx`)の `role="alert"` は、フォームの直下でないため数えない。2026-12-31 の監査 L2)、`valueOk`: `getByLabel('文章').inputValue() === '8かのぶん'`、`saved`: `hasDraft(page, '8かのぶん')`。すべて 1 回だけ読み、待たない)。ログは `[054-webkit] variant=<W1|W2> at=<fill|end> loaded=<真偽> alert=<真偽> valueOk=<真偽> saved=<真偽|->` の 1 行。本文・ハンドル・エラーの文言は出さない。
  - IndexedDB の open の記録(research.md §9。監査 H2): `page.goto` の前に `page.addInitScript` で `indexedDB.open` を包み、各 open の結果(`success`・`error`・`upgradeAborted`)と、失敗したときの `error.name` だけを `window` の配列に残す。open の引数・戻り値・イベントの順序は変えない(包むだけ)。`at=end` の行の最後に `idb=<結果[:name] をカンマでつないだもの>` を加える。`at=fill` の行には付けない(読むために IndexedDB を開かないので、記録は `page.evaluate` で配列を読むだけ)。エラーの文言・DB の中身は残さない。
- `at=fill` の行では `saved` を読まない(`-`)。W1・W2 とも、入力の直後にテストから IndexedDB を開かないため(W2 の前提を崩さない)。
- **`054 W1: …`**: 入力 → `at=fill` の行 → `expectDraftSaved(page, '8かのぶん')`。成功したら `at=end` の行。失敗したら `at=end` の行を出してから、その失敗を投げ直す。
- **`054 W2: …`**: 入力 → `at=fill` の行 → `expect(保存する).toBeEnabled()` → `expectDraftSaved(page, '8かのぶん')`。成功・失敗の扱いは W1 と同じ(`toBeEnabled` が 15 秒で失敗した場合も、`at=end` の行を出してから投げ直す)。
- `hasDraft` は、D1 の後始末で `export` を外してある。D4 の間だけ再び `export` し、D4 を削除するコミットで外す。
- `waitForTimeout`・`skip`・`fixme`・`retries`・`timeout` の指定を書かない。

## D5. webkit の原因に合わせた変更(段階 3 の判定の後に具体化する)

- **テスト側(H3)**: `e2e/helpers/draft.ts` の `expectDraftSaved` だけを変える。呼ぶ側(`e2e/*.spec.ts`)の手順と期待値は変えない。直し方は research.md §10 の枠の中で、段階 3 の記録を根拠に決め、`measurements.md` §8 に書く。
- **アプリ側(H1・H2・H4)**: 先に再現して失敗するテストを足す(Vitest なら `apps/web/src/features/diary/` の該当のテスト、E2E なら `e2e/diary.spec.ts` の対象テストとは別のテスト)。そのあと `apps/web/src/features/diary/DiaryForm.tsx`(必要なら `apps/web/src/lib/draft-store.ts`)を最小の変更で直す。書き込みのタイミング(`DRAFT_DELAY_MS`、部品が外れるときの書き込み)・`Draft` の項目・画面の見た目は変えない(FR-019)。「読み込みまで入力できない」を選ぶ場合は、利用者に見える変化のため、実装の前に plan を改訂して監査を受ける。

## D6. 依存の更新(US4。人間の判断の後)

- 人間が research.md §11 の案 1 を認めたら、`npm audit fix`(`--force` なし)を実行する。
- `git diff origin/main -- package.json` が空。`git diff origin/main -- package-lock.json` は、`node_modules/minimatch`・`node_modules/brace-expansion`・`node_modules/@isaacs/nonrecursive-glob-match` の `version`・`resolved`・`integrity`(と依存の範囲の記述)だけ。
- 更新の前後で `npx eslint . --format json` の対象のファイルの数と指摘の件数を比べ、同じであること(US4-4)。結果は件数だけを `measurements.md` §9 に書く。
