# Quickstart: CI の E2E が失敗し続けている状態を直す(再現と確認の手順)

**Feature**: `026-e2e-fix` | **Date**: 2026-12-14

結果はすべて `specs/026-e2e-fix/verification.md` に記録する(plan「SC-003 の記録方法」)。トレースなどのファイルはコミットしない。どのコマンドも再試行なし(`playwright.config.ts` の `retries: 0` のまま)で実行する。

## §0 準備(開発用 DB に触れない)

```bash
# 開発用サーバー(5173・4173)が起動していないことを確かめる(起動していると reuseExistingServer で使われる)
lsof -i :5173 -i :4173

# 一時 postgres を別ポートで起動する(ボリュームなし)
docker run -d --rm --name diary-e2e-026 -e POSTGRES_USER=diary -e POSTGRES_PASSWORD=diary -e POSTGRES_DB=diary -p 127.0.0.1:55432:5432 postgres:18

# .env の DATABASE_URL を一時 DB へ向ける(元の値は控えておき、作業後に戻す)
#   DATABASE_URL=postgres://diary:diary@127.0.0.1:55432/diary
npm run db:migrate
npx playwright install --with-deps   # 初回のみ
```

作業後:

```bash
docker stop diary-e2e-026
# .env の DATABASE_URL を元に戻し、git status で .env 以外にも変更が残っていないことを確かめる
```

## §1 A: 修正前の再現(FR-003 のゲート。research §2)

1. コミットしない一時的な変更として、FR-015 のテストの各フォーカスで、要素・`overlap`・`scrollY`・要素の矩形・画面の高さ・ツールバーの高さと、research §1 の条件が成り立つまで待った後の `overlap` を `console.log`(または `test.info().attach`)で出す。判定はそのまま残す。
2. 実行する:

```bash
npx playwright test e2e/toolbar.spec.ts -g "FR-015" --project=webkit --repeat-each=30
```

3. 期待: 失敗はタグの入力欄(combobox)で起き、測った時点の値は画面の外(1000 を超える値)、待った後の値は 0.5 以下。`6.09` 前後の失敗が出たら、その要素と待った後の値を記録する。
4. 待った後も 0.5 を超える要素がある → 修正を進めずに差し戻す(research §2)。
5. 一時的な変更を戻す(`git diff e2e/` が空であること)。

## §2 A: 修正後の確認(SC-001、US1-1〜US1-3、US3-3)

```bash
npx playwright test e2e/toolbar.spec.ts -g "FR-015" --project=webkit --repeat-each=30
for p in chromium firefox mobile-360; do npx playwright test e2e/toolbar.spec.ts -g "FR-015" --project=$p --repeat-each=10; done
```

期待: webkit は 30 回、他は 10 回ずつ、すべて合格。差分で、判定の式・閾値・`checked > 3` が変わっていないこと。

## §3 A: 隠れたことを見逃さないことの確認(US1-5)

コミットしない一時的な変更として、FR-015 のテストの `enlarge()` の後に `page.addStyleTag({ content: 'html { scroll-padding-bottom: 0 !important } main { padding-bottom: 0 !important }' })` を加え、フォーカスした要素がスクロールしてもツールバーの裏に残る状態を作る。

```bash
npx playwright test e2e/toolbar.spec.ts -g "FR-015" --project=webkit
npx playwright test e2e/toolbar.spec.ts -g "FR-015" --project=chromium
```

期待: どちらも、位置の判定(`toBeLessThanOrEqual(0.5)`)で失敗する(待ちで合格しない)。失敗のメッセージを記録し、一時的な変更を戻す。隠れる状態が作れない(どの要素も裏に残らない)場合は、スタイルの内容を調整し、使ったスタイルを記録する。

## §4 C・E・F・G: 修正前の再現(FR-006。research §4)

```bash
npx playwright test e2e/diary-share.spec.ts -g "FR-020" --project=chromium --repeat-each=30
npx playwright test e2e/diary-share.spec.ts -g "FR-020" --project=mobile-360 --repeat-each=30
npx playwright test e2e/notebook.spec.ts -g "US2-1" --project=chromium --repeat-each=30
npx playwright test e2e/toolbar.spec.ts -g "US1-8" --project=firefox --repeat-each=30
npx playwright test e2e/diary-tags-search.spec.ts -g "right after" --project=webkit --repeat-each=30
```

- 失敗したら `npx playwright show-trace test-results/<該当>/trace.zip` で原因を確かめ、待ち方の問題かアプリの不具合かを記録する。
- 単体で再現しない場合の補助として、ファイル全体を1回ずつ実行する(例: `npx playwright test e2e/diary-share.spec.ts --project=chromium`)。

## §5 C〜G: 修正後の確認(SC-002、US2-3、US3-3)

§4 と同じコマンドを修正後に実行し、それぞれ 30 回すべて合格することを確かめる。D は次を実行する。

```bash
npx playwright test e2e/diary-favorites.spec.ts -g "SC-001" --project=firefox --repeat-each=30
npx playwright test e2e/diary-favorites.spec.ts -g "SC-001" --project=webkit --repeat-each=30
```

修正したテストを、失敗していなかったプロジェクトでも 10 回ずつ実行する(US3-3)。

## §6 全体の確認(SC-004・SC-005)

```bash
npm run verify
npx playwright test               # 4 つのプロジェクトの E2E 全体を1回
git diff --stat origin/main...HEAD -- apps packages playwright.config.ts .github package.json   # 空であること
git diff origin/main...HEAD -- e2e | grep -nE "waitForTimeout|setTimeout|retries|test\.(skip|fixme|fail)|timeout:" # 何も出ないこと
```

PR を作り、CI の E2E を含むすべての手順が合格することを確かめる(SC-005、FR-009)。
