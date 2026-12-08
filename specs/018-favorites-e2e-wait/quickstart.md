# Quickstart: お気に入りの E2E の再現と確認

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-08

## 前提

- 001 の quickstart のとおり、開発用の DB(PostgreSQL)を起動し、E2E を実行できること(`playwright.config.ts` の `webServer` が開発用サーバーを起動する)。
- 判断の根拠は [research.md](./research.md)、テストの手順は [contracts/favorites-e2e.md](./contracts/favorites-e2e.md) を参照。
- マイグレーションはない。結果は `specs/018-favorites-e2e-wait/verification.md` に記録する。

## 1. 修正前: 自然な失敗の観察(FR-004、research §2-1)

```bash
npx playwright test e2e/diary-favorites.spec.ts -g "US5-1" --project=webkit --repeat-each=15
```

期待する結果: 0 回以上失敗する。失敗したそれぞれで、失敗した行が並び順の確認(`toEqual`)で、受け取った値が `[]` であることを、エラーの出力と `test-results/**/error-context.md`・トレース(`npx playwright show-trace <trace.zip>`)で確かめて記録する。

## 2. 修正前・修正後: 決定的な再現(FR-004、SC-003、research §2-2)

コミットしない一時的なテスト `e2e/tmp-018-repro.spec.ts` を作る。US5-1 のテストの手順を写し、インポート先のページで、共通メニューの「お気に入り」を押す前に `**/api/v1/me/favorites` の GET を保留する `page.route` を登録する。2つの版を置く。

- **修正前の版**: 見出しの表示を確かめた後に `allTextContents()` で読み、`toEqual([...])` で比べる。保留した通信は `finally` で `route.continue()` する。
- **修正後の版**: `const check = expect(locator).toHaveText([...]);` でアサーションを開始し、`await expect(locator).toHaveCount(0)` で一覧がまだ空であることを確かめてから `route.continue()` で応答を通し、`await check` する。

```bash
npx playwright test e2e/tmp-018-repro.spec.ts --repeat-each=5   # 4つのプロジェクトすべて
rm e2e/tmp-018-repro.spec.ts
```

期待する結果: 修正前の版は 20 回すべて、`toEqual` が `[]` を受け取って失敗する。修正後の版は 20 回すべて合格する。

**1 または 2 が期待と異なる場合は、修正を進めずに要件定義へ差し戻す**(research §2 の差し戻しの条件)。

## 3. 修正後: 安定して合格すること

```bash
# SC-001: webkit で連続 30 回
npx playwright test e2e/diary-favorites.spec.ts -g "US5-1" --project=webkit --repeat-each=30
# SC-002: 他のプロジェクトで連続 10 回ずつ
npx playwright test e2e/diary-favorites.spec.ts -g "US5-1" --project=chromium --project=firefox --project=mobile-360 --repeat-each=10
# US2-2: 同じファイルの全テストを 4 つのプロジェクトで
npx playwright test e2e/diary-favorites.spec.ts
# SC-005: E2E 全体
npm run test:e2e
# 品質ゲート
npm run verify
```

期待する結果: すべて合格(再試行なし。`retries: 0` は設定のまま)。E2E 全体で失敗があれば、修正前(main)でも同じテストが失敗するかを確かめ、修正による新たな失敗でないことを記録する。

## 4. 差分の確認(SC-004)

```bash
git diff --stat origin/main...HEAD -- apps packages playwright.config.ts e2e/helpers   # 出力が空
git diff origin/main...HEAD -- e2e | grep -nE 'waitForTimeout|setTimeout|retries|test\.(skip|fixme|fail)|page\.route|timeout:|tmp-018'   # 出力が空
```
