# Quickstart: オフライン「いいね」の E2E の再現と確認

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-07

## 前提

- 001 の quickstart のとおり、開発用の DB(PostgreSQL)を起動し、E2E を実行できること(`playwright.config.ts` の `webServer` が開発用サーバーを起動する)。
- 判断の根拠は [research.md](./research.md)、テストの手順は [contracts/offline-like-e2e.md](./contracts/offline-like-e2e.md) を参照。
- マイグレーションはない。結果は `specs/017-offline-like-e2e-wait/verification.md` に記録する。

## 1. 修正前: 自然な失敗の観察(FR-004、research §2-1)

```bash
npx playwright test e2e/diary-reactions.spec.ts -g "US1-6" --project=mobile-360 --repeat-each=10
```

期待する結果: 複数回失敗する。失敗したそれぞれの `test-results/**/error-context.md` とトレース(`npx playwright show-trace <trace.zip>`)で、次を確かめて記録する。

- 失敗した行が「いいね」のボタンの `click()` で、時間切れである
- 反応の欄が「反応を読み込めませんでした」と「再読み込み」で、「いいね」のボタンがない
- `GET .../likes` または `.../comments` がオフラインの後に失敗している

## 2. 修正前: 決定的な再現(FR-004、SC-003、research §2-2)

コミットしない一時的なテスト(例: `e2e/tmp-017-repro.spec.ts`)を作る。中身は修正前の US1-6 のテストの手順と同じで、`goto` の前に、フォロワーのページで `**/api/v1/users/*/diaries/*/likes` の GET を保留し、`setOffline(true)` の後に `route.abort('internetdisconnected')` で失敗させる。

```bash
npx playwright test e2e/tmp-017-repro.spec.ts --repeat-each=5   # 4つのプロジェクトすべて
rm e2e/tmp-017-repro.spec.ts
```

期待する結果: 20 回すべてが「いいね」のボタンの `click()` での時間切れで失敗し、画面は「反応を読み込めませんでした」。

**1 または 2 が期待と異なる場合は、修正を進めずに要件定義へ差し戻す**(research §2 の差し戻しの条件)。

## 3. 修正後: 安定して合格すること

```bash
# SC-001: mobile-360 で連続 30 回
npx playwright test e2e/diary-reactions.spec.ts -g "US1-6" --project=mobile-360 --repeat-each=30
# SC-002: 他のプロジェクトで連続 10 回ずつ
npx playwright test e2e/diary-reactions.spec.ts -g "US1-6" --project=chromium --project=firefox --project=webkit --repeat-each=10
# US2-2: 同じファイルの全テストを 4 つのプロジェクトで
npx playwright test e2e/diary-reactions.spec.ts
# SC-005: E2E 全体
npm run test:e2e
# 品質ゲート
npm run verify
```

期待する結果: すべて合格(再試行なし。`retries: 0` は設定のまま)。E2E 全体で失敗があれば、修正前(main)でも同じテストが失敗するかを確かめ、修正による新たな失敗でないことを記録する。

## 4. 差分の確認(SC-004)

```bash
git diff --stat origin/main...HEAD -- apps packages playwright.config.ts e2e/helpers   # 出力が空
git diff origin/main...HEAD -- e2e | grep -nE 'waitForTimeout|setTimeout|retries|test\.(skip|fixme|fail)|page\.route|timeout:'   # 出力が空
```
