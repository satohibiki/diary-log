# Quickstart: 原因の確認・測定・直した後の確認の手順

**Feature**: `054-fix-draft-guide-e2e` | 規則は [contracts/repeat-workflow.md](./contracts/repeat-workflow.md)・[contracts/e2e-changes.md](./contracts/e2e-changes.md)、記録の形は [data-model.md](./data-model.md)

## 前提

- フィーチャーブランチ `054-fix-draft-guide-e2e` を最新にしている(`git fetch` の後)。
- 手元で `npm run dev` が使える(`.env`・開発用の証明書・DB の準備済み。`README.md`)。
- `gh` で `satohibiki/diary-log` の Actions を読める。
- 手元の実行は FR-001 の再現(Q1)と確認の補助だけで、CI の再現率の代わりにしない(FR-002)。

## Q1. FR-001 を手元で再現する(US1-1)

1. contracts D1・D2 のとおり、`hasDraft` の切り出しと `e2e/draft-close-054.spec.ts` を作る。
2. `npm run test:e2e -- e2e/draft-close-054.spec.ts --grep "054 (A|B)"` を実行する(4 プロジェクト)。
3. 補助として `npm run test:e2e -- e2e/diary.spec.ts` が今までどおり成功する(D1 の切り出しで動作が変わっていない)。

**期待**: A が 4 / 4 で成功(= 案内が出ず、書きかけもない)、B が 4 / 4 で成功(= 案内が出る)。A が失敗した(= 閉じても案内が出た)場合は、疑いが否定されたとして data-model.md §1 に記録し、人間に方針を確かめて止まる(FR-008)。

## Q2. 測定用のワークフローを確かめる(push の前)

1. `.github/workflows/e2e-repeat-054.yml` が RW1〜RW6 を満たすことを、`ci.yml` の `e2e` ジョブと並べて確かめる(違いが RW2 の 3 点、RW3 の `persist-credentials: false`、RW4 のアップロードだけ)。
2. `npm run verify` が通る(W7・C1〜C4 を含む)。
3. `git diff origin/main --name-only -- .github/ playwright.config.ts` が `e2e-repeat-054.yml` だけ。

**期待**: すべて満たす。満たさなければ push しない。

## Q3. 段階 1: 直す前の再現率を測る(US1-2・US1-3、FR-002・FR-003)

1. push すると、`E2E repeat (054)` が 6 台で動く。`gh run list --workflow e2e-repeat-054.yml --branch 054-fix-draft-guide-e2e` で run を探し、完了を 1 回の `gh run watch <id>` で待つ。
2. 各台のログの要約と `scripts/e2e-report.ts` の件数から data-model.md §2 を、`gh run view <id> --log | grep -F '[054-timing]'` の行(60 行)から §3 を埋める。
3. 対象テストの失敗があれば Q4、なければ Q5。

## Q4. トレースを確かめる(失敗がある場合だけ。FR-003・FR-011・FR-012)

1. `gh run download <id> --pattern 'trace-run-*' --dir <リポジトリの外の空の作業用ディレクトリ>` で取得する(コミットしない)。
2. `npx playwright show-trace <trace.zip>` で、`fill` から `page.close` までの時間、2 枚目のタブの案内の有無と `保存する` の状態、遅れた・失敗した要求(044 §11 の 5.0 秒の形か)を確かめ、Q1 の A と同じ形か判断する。
3. 画面と通信に `@example.com` の利用者と固定の文章以外がないこと、`unzip -p <trace.zip> | grep -a -c -E 'ghs_|github_pat_|DATA_ENCRYPTION_KEYS|HMAC_SECRET'` が 0 であることを確かめる(US1-5、SC-004)。
4. data-model.md §4・§5 を埋めた後、取得したファイルとアーティファクトを削除する(RW7)。

## Q5. 判定する(US1-4、FR-005・FR-008)

research.md §2 の判定の規則で data-model.md §4 を埋める。

- 「書き込みが終わる前にタブを閉じた」→ Q6 へ。
- アプリの不具合(B でも案内が出ない、書かれているのに案内に出ない、など)→ 不具合を再現するテストを先に足して失敗を確かめてから直す(FR-007)。その後 Q6 の確認を行う。
- 特定できない → 記録して人間に確かめる。ここで止まる。

## Q6. 段階 2: 直した後の確認(US2-1〜US2-3、FR-009、SC-002・SC-005)

1. contracts D3 のとおり `:85` を置き換え、`e2e/draft-close-054.spec.ts` を削除し、`hasDraft` の `export` を外し、ワークフローの E2E の行を段階 2 に変える(RW2)。これらを push する。
2. Q3 と同じく数え、対象テストの失敗が 4 プロジェクトそれぞれ 0 / 60 であることを確かめる。
3. `git diff origin/main -- e2e/diary.spec.ts` が `:85` の置き換えとコメントの 1 行だけ、`skip`・`fixme`・`retries`・`timeout`・`waitForTimeout` の追加がないこと。`git diff origin/main -- playwright.config.ts` が空。

## Q7. 後始末と全件の確認(US2-5、SC-003)

1. `.github/workflows/e2e-repeat-054.yml` を削除するコミットを足す。
2. `git diff origin/main --name-only` が `e2e/diary.spec.ts`・`e2e/helpers/draft.ts`・`package-lock.json`・`specs/054-fix-draft-guide-e2e/` だけ(webkit の原因がアプリ側で直した場合は、直した `apps/web/src/` のファイルと再現のテストが加わる)で、`.github/`・`package.json` がない。`npm run verify` が通る。
3. PR の通常の `CI`(4 プロジェクトの全件)で、本 Feature の変更による新しい失敗がないことを確かめる。対象外の失敗は名前と件数だけを記録する(FR-014)。

## Q8. 依存の更新(US4。人間の判断の後。contracts D6)

1. 更新の前に `npx eslint . --format json > <リポジトリの外の作業用のファイル>` で、対象のファイルの数と指摘の件数を数える。
2. `npm audit fix`(`--force` なし)。`npm audit` が 0 件。
3. `git diff origin/main --stat -- package.json package-lock.json` が `package-lock.json` だけで、差分が 3 つの依存だけ。
4. 1 と同じ方法で数え、同じであること。`npm run verify` が通る。

## Q9. 段階 3: webkit の診断(US3、FR-015・FR-016)

1. contracts D4 のとおり `e2e/draft-webkit-054.spec.ts` を作り、`hasDraft` を一時的に `export` する。手元で `npm run test:e2e -- e2e/draft-webkit-054.spec.ts --project=webkit` が成功する(ログの行が出る)。
2. ワークフローの E2E の行を段階 3 に変え(RW8)、push する。完了を 1 回の `gh run watch <id>` で待つ。
3. 件数(data-model.md §7)と、`[054-webkit]` の行(各 W で `at=fill`・`at=end` が 180 行ずつ)を集め、失敗した回を §8 に書く。失敗したテストのトレースは Q4 と同じく確かめて削除する。
4. research.md §9 の表で判定する。特定できなければ、記録して人間に確かめて止まる。

## Q10. 段階 4: webkit を直した後の確認(US3・US2、SC-002・SC-006)

1. 判定に合わせて直す(contracts D5。アプリ側なら、再現するテストが修正の前に失敗し、修正の後に成功することを確かめる)。
2. 診断用のテスト D4 を削除し、`hasDraft` の `export` を外し、ワークフローの E2E の行を段階 4 に変える。まとめて push する。
3. 対象テストの失敗が 4 プロジェクトそれぞれ 0 / 60。`git diff origin/main -- e2e/diary.spec.ts` は Q6 と同じ(`:85` の置き換えとコメントだけ)。そのあと Q7 に進む(Q7 の `git diff origin/main --name-only` には、`package-lock.json` と、アプリを直した場合はそのファイルとテストが加わる)。

## Q11. 段階 3': 診断の対象を広げて測る(2026-12-31 追加。research.md §12、contracts D7・RW9)

1. contracts D7 のとおり `e2e/helpers/diag-054.ts` を作り、`draft-webkit-054.spec.ts` と `diary.spec.ts` の import を変える。手元で `npm run test:e2e -- e2e/diary.spec.ts e2e/draft-webkit-054.spec.ts --project=webkit` が成功する。わざと 1 件を失敗させた手元の実行(コミットしない)で、`[054-webkit] test=…` の行が出ることを確かめ、元に戻す。
2. `git diff origin/main -- e2e/diary.spec.ts` が、`:85` の置き換えとコメント、import の 1 行だけ。
3. push し、完了を foreground で 1 回だけ待つ。`gh run view <id> --log | grep -F '[054-webkit] test='` で失敗した回の行を集め、data-model.md §10 を書く。
4. research.md §12 の表で判定する。記録のある失敗が 0 件なら、上限(2 回)まで測り直す。上限に達したら、止まって人間に確かめる。
