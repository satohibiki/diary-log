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
