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

---

## 2 回目の設計(2026-12-14)

§6 の差分の確認のうち、`apps` は、research §11 の範囲のファイルだけが変わっていることを確かめる形に読み替える(§10)。

## §7 Linux の WebKit(CI と同じ)で実行する(research §7)

```bash
# 版を揃える(@playwright/test と同じ版のイメージを使う)
npx playwright --version            # 例: Version 1.65.0 → イメージは v1.65.0-noble

# 一時 postgres(§0)を 55432 で起動しておく。展開先は作業ツリーの外に作る
WORK=$(mktemp -d)
git archive <コミット> | tar -x -C "$WORK"
cp -R .certs "$WORK/"
sed 's#@127.0.0.1:55432#@host.docker.internal:55432#' .env > "$WORK/.env"   # §0 で一時 DB に向けた .env を写す

docker run --rm --add-host=host.docker.internal:host-gateway -v "$WORK":/work -w /work -e CI=1 \
  mcr.microsoft.com/playwright:v1.65.0-noble \
  bash -c 'git init -q . && npm ci && npm run db:migrate && npx playwright test <spec> -g "<名前>" --project=webkit --repeat-each=<回数>'

# 作業後: 展開先を消す(.env と証明書の写しを残さない)
rm -rf "$WORK"
```

- `git init` は、`prepare` スクリプト(`git config core.hooksPath`)を通すために必要。
- 失敗したときのトレースは `"$WORK/test-results/"` にある。消す前に、必要な値だけを `verification.md` に写す。

### A: 修正前の失敗と修正後の合格(SC-006、US1-6・US1-7)

| 段階 | `<コミット>` | コマンドの `<spec>` / `-g` / 回数 | 期待 |
|---|---|---|---|
| 修正前 | FR-011 のメッセージを足した後、アプリを直す前 | `e2e/toolbar.spec.ts` / `FR-015` / 5 | タグの入力欄で失敗する。メッセージに overlap(約 5〜6)・`scrollY`・ツールバーの上端と高さ・`scroll-padding-bottom` が出る |
| `scroll-margin` の試し | 修正前のコミットに、コミットしない CSS の変更を加えたもの(`git stash create` は使わず、展開先の `apps/web/src/styles.css` を直接編集する) | 同上 / 5 | 合格すれば CSS だけの直し方を採る。失敗すれば JS の補正を採る |
| 修正後 | アプリの修正の後 | 同上 / 30 | 30 回すべて合格する |

### H: Linux の WebKit での再現(SC-008、US5-1)

`<spec>` は `e2e/my-notebook.spec.ts`、`-g` は `session is gone`。修正前は 30 回、再現しなければ `-g` を外してファイル全体を 10 回、さらに `npx playwright test --project=webkit`(E2E 全体の webkit)を 1 回。修正後は 30 回。

## §8 E: ノートの競合の再現と確認(SC-007、US4)

```bash
# 修正前: アプリを直す前(E2E のテストに要求の確認を足した後)
npx playwright test e2e/notebook.spec.ts -g "US2-1" --project=chromium --repeat-each=60
# 単体テスト(実装の前に失敗すること、実装の後に合格すること)
npx vitest run apps/web/tests/notebook-state.test.ts apps/web/tests/notebook.test.tsx
# 修正後
npx playwright test e2e/notebook.spec.ts -g "US2-1" --project=chromium --repeat-each=60
for p in webkit mobile-360; do npx playwright test e2e/notebook.spec.ts -g "US2-1" --project=$p --repeat-each=10; done   # firefox は 023 から対象外(test.skip)
# 025 の自分のノート(同じ部品)
for p in chromium webkit; do npx playwright test e2e/my-notebook.spec.ts --project=$p --repeat-each=10; done
```

- 修正前に失敗したら、トレースの通信に `notebook?date=` の要求があることと、画面が前のページに戻っていることを記録する。
- 修正後は、追加した要求の確認(0 件)を含めて合格すること。
- 「戻る」・再読み込みの振る舞い(US4-4)は、単体テスト(reopens… / returns to the ?date= page…)と、`notebook.spec.ts`・`my-notebook.spec.ts` の既存の `?date=` のテストで確かめる。

## §9 H: macOS の webkit での再現と確認(SC-008、US5)

```bash
npx playwright test e2e/my-notebook.spec.ts -g "session is gone" --project=webkit --repeat-each=30
# 再現しなければ、ファイル全体の繰り返し
npx playwright test e2e/my-notebook.spec.ts --project=webkit --repeat-each=10
# 修正後(Linux は §7)
npx playwright test e2e/my-notebook.spec.ts -g "session is gone" --project=webkit --repeat-each=30
npx playwright test e2e/my-notebook.spec.ts -g "session is gone" --project=chromium --repeat-each=10
npx playwright test e2e/my-notebook.spec.ts -g "Edge Cases" --project=webkit
```

- `my-notebook.spec.ts` は firefox を対象外にしている(025)。US5-4 の「ほかの 3 つのプロジェクト」は、このファイルが対象とする chromium(と、同じ chromium を使う mobile-360 で実行できる場合はそれ)で確かめ、firefox は対象外であることを記録する。
- 失敗したらトレースで、Cookie を消した時点の読み込み中の通信、401 の後の移動、`Layout` の作り直し(ツールバーのリンクが現れては消える)を確かめ、(h1)〜(h3) を記録する。

## §10 2 回目の全体の確認(SC-004・SC-005・FR-009)

```bash
npm run verify
npx playwright test                      # 4 つのプロジェクトの E2E 全体を1回
git diff --stat origin/main...HEAD -- apps packages playwright.config.ts .github package.json
#   → apps/web の research §11 のファイルだけが出ること(packages・設定・CI は出ないこと)
git diff origin/main...HEAD -- e2e apps | grep '^+' | grep -nE "waitForTimeout|setTimeout\(|retries|test\.(skip|fixme|fail)|timeout:"
#   → 何も出ないこと(既存の Notebook.tsx の LEAF_TIMEOUT_MS など、変更していない行は対象外)
```

PR #34 に push し、CI の E2E を含むすべての手順が合格することは、QA の段階で確かめる(FR-009)。
