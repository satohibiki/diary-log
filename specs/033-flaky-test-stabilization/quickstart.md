# Quickstart: 不安定なテストの再現と確認の手順

**Feature**: `033-flaky-test-stabilization` | **Date**: 2026-12-18

結果はすべて `specs/033-flaky-test-stabilization/verification.md` に記録する（項目は [data-model.md](./data-model.md)）。トレース・スクリーンショットはコミットしない。どの実行も再試行なし（`retries: 0` のまま）で行う。仮説と直し方の方針は [research.md](./research.md)。

## §0 準備（開発用 DB に触れない）

026 の quickstart §0 と同じ。

```bash
# 開発用サーバー（5173・4173）が起動していないことを確かめる（起動していると reuseExistingServer で使われる）
lsof -i :5173 -i :4173

# 一時 postgres を別ポートで起動する（ボリュームなし）
docker run -d --rm --name diary-e2e-033 -e POSTGRES_USER=diary -e POSTGRES_PASSWORD=diary -e POSTGRES_DB=diary -p 127.0.0.1:55432:5432 postgres:18

# .env の DATABASE_URL を一時 DB へ向ける（元の値は控えておき、作業後に戻す）
#   DATABASE_URL=postgres://diary:diary@127.0.0.1:55432/diary
npm run db:migrate
```

作業後:

```bash
docker stop diary-e2e-033
# .env を元に戻し、git status で .env 以外の調査用の変更が残っていないことを確かめる
```

## §1 T1: 単体テストの再現（research §1）

```bash
# 1. 単独（基準）
for i in $(seq 30); do npx vitest run --project web apps/web/tests/keep-field-visible.test.tsx --reporter=dot || echo "FAIL $i"; done

# 2. web プロジェクト全体
for i in $(seq 30); do npx vitest run --project web --reporter=dot || echo "FAIL $i"; done

# 3. 全プロジェクト（CI の npm run verify の中と同じ。server-integration は DB を使うため §0 の一時 DB を向けておく）
for i in $(seq 10); do npm run test -- --reporter=dot || echo "FAIL $i"; done

# 4. 負荷: 3 を 2 つの端末で同時に実行する。または、順序を変える
npx vitest run --project web --sequence.shuffle --reporter=dot
```

5. 再現しなければ、Linux（CI と同じ CPU 数）で 2・3 を行う。§3 の展開先を使い、イメージは `node:26` 系または Playwright 公式イメージ、`docker run --cpus=4 ...`。
6. H1-a の決定的な確認: コミットしない一時的な変更で、React のスケジューラーのタスクを遅らせ（例: テストの中で `MessageChannel` の配送を遅らせる）、単独の実行で「呼ばれた回数が 0」になることを確かめる。確かめたら変更を戻す（`git diff apps/` が空）。

失敗した回数・条件・失敗のメッセージを記録する。

### 修正後の確認（SC-003、US1-2〜US1-4）

```bash
# 再現した条件（例: web 全体）で連続 30 回。すべて合格すること
for i in $(seq 30); do npx vitest run --project web --reporter=dot || echo "FAIL $i"; done
```

- US1-4: コミットしない一時的な変更で、(a) `apps/web/src/components/Layout.tsx` の `useKeepFieldAboveToolbar()` の呼び出しを外す → このテストが失敗する、(b) `removeEventListener` を外す → アンマウント後の確認で失敗する、を確かめて戻す。

## §2 T2: chromium（research §2）

```bash
# CI のログで、失敗した行（shows か backCover か）を先に確かめておく
npx playwright test e2e/my-notebook-today.spec.ts:284 --project=chromium --repeat-each=30
# 再現しなければファイル全体を 10 回、さらに §3 の Docker の chromium で同じことを行う
npx playwright test e2e/my-notebook-today.spec.ts --project=chromium --repeat-each=10
```

失敗したら、トレース（`npx playwright show-trace test-results/.../trace.zip`）で、「自分の日記」を押した時点の URL、保存の要求の完了の時刻、ノートの読み込みの要求と応答の時刻を確かめる。修正後は、最初のコマンドで 30/30 合格すること（US2-2）。

## §3 T3・T4: Linux の firefox（research §3・§4。026 quickstart §7 と同じ方法）

```bash
# 版を揃える（@playwright/test と同じ版のイメージを使う。現在は 1.65.0）
npx playwright --version

# 一時 postgres（§0）を 55432 で起動しておく。展開先は作業ツリーの外に作る
WORK=$(mktemp -d)
git archive <コミット> | tar -x -C "$WORK"
cp -R .certs "$WORK/"
sed 's#@127.0.0.1:55432#@host.docker.internal:55432#' .env > "$WORK/.env"

docker run --rm --ipc=host --add-host=host.docker.internal:host-gateway -v "$WORK":/work -w /work -e CI=1 \
  mcr.microsoft.com/playwright:v1.65.0-noble \
  bash -c 'git init -q . && npm ci && npm run db:migrate && npx playwright test <spec> --project=firefox --repeat-each=<回数>'

# 作業後: 展開先を消す（.env と証明書の写しを残さない）
rm -rf "$WORK"
```

- `git init` は、`prepare` スクリプト（`git config core.hooksPath`）を通すために必要。
- 失敗したときのトレースは `"$WORK/test-results/"` にある。消す前に、必要な値だけを `verification.md` に写す。
- 開発サーバーの出力（Vite の `optimized dependencies`・`reloading` など、H3-c）を見るには、`DEBUG=pw:webserver` を付ける。
- T4 の H4-c の切り分けでは、`--ipc=host` の有無で比べる。メモリを見るときは、別の端末で `docker stats` を記録する。

### T3

| 段階 | `<spec>` / 回数 | 期待 |
|---|---|---|
| 修正前 | `e2e/diary-styles.spec.ts:142` / 30 → 再現しなければ `e2e/diary-styles.spec.ts` / 10 → `--project=firefox` の全体（`<spec>` なし）/ 1〜2 | 「1行日記」タブが出ない理由（最後の DOM・URL・要求）を特定する |
| 修正後 | `e2e/diary-styles.spec.ts:142` / 30 | 30/30 合格（US2-4） |

### T4

| 段階 | `<spec>` / 回数 | 期待 |
|---|---|---|
| 修正前 | `e2e/toolbar.spec.ts:592` / 30 → `e2e/toolbar.spec.ts` / 30 → `--project=firefox` の全体 / 1〜2 | `Page crashed` の条件を特定する（コンテキストの数・メモリの記録を含む） |
| 修正後 | `e2e/toolbar.spec.ts:592` / 30 と `e2e/toolbar.spec.ts` / 30 | どちらも全件合格（US2-6） |

行番号は、修正でずれたら `-g "<テスト名>"` に読み替える。

## §4 全体の確認（SC-004・SC-005）

```bash
npm run verify
npx playwright test          # 手元の E2E 全体（全プロジェクト）

git diff --stat main...HEAD  # research §7 の範囲と specs/033-flaky-test-stabilization/ だけ
# 禁止事項が増えていないこと（追加された行だけを見る）
git diff main...HEAD -- e2e apps | grep -nE '^\+.*(\.skip|\.fixme|\.fail\(|retries|setTimeout|waitForTimeout|timeout:)' || echo "none"
```

`waitForTimeout` は、T3 の既存の 1 か所が **消えている**（`-` の行）ことも確かめる。

## §5 CI（SC-002。research §6）

```bash
gh pr create ...                         # 1 回目（push による実行）
gh pr checks <PR> --watch                # 結果を確かめる（1 回 40〜50 分）
gh run rerun <run-id>                    # 2 回目。成功を確かめてから 3 回目
```

- 3 回とも同じコミットで `verify` が成功すること。途中で失敗したら US3-2 に従う。
- 3 回の run の番号・結果・時刻を `verification.md` に書き、`specs/` だけを変えるコミットで push する。
