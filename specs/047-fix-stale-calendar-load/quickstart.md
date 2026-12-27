# Quickstart: 確認の手順

**Feature**: 047-fix-stale-calendar-load

## 前提

- Node.js(`.nvmrc`)、`npm ci` 済み。
- E2E(SC-003)には、既存の手順どおり PostgreSQL(`compose.yaml`)と Playwright のブラウザーが必要。

## 1. 再現のテスト(修正の前に失敗すること。FR-007・SC-001)

修正の前のコード(再現のテストだけを足したコミット)で実行する。

```bash
npx vitest run apps/web/tests/calendar.test.tsx -t "US1-1"
npx vitest run apps/web/tests/comments-page.test.tsx -t "US2-1"
```

期待: どちらも **失敗** する。

- カレンダー: 「11月15日 絵日記あり」のリンクが見つからない(遅れて届いた 12月の応答で上書きされる)。
- コメント一覧: 投稿したコメントが一覧にない(遅れて届いた投稿前の一覧で置き換わる)。

失敗したテスト名と理由の要点を tasks.md の該当タスクに記録する。

## 2. 修正の後のテスト(SC-001・SC-002)

```bash
npx vitest run apps/web/tests/use-latest-action.test.tsx apps/web/tests/calendar.test.tsx apps/web/tests/comments-page.test.tsx apps/web/tests/comment-section.test.tsx
npm run verify
```

期待: すべて成功。既存のテストを削除・無効化・緩和していない(`git diff main -- apps/web/tests` で、既存のテストの行が消えていない・`skip` がない)。

## 3. E2E(SC-003。`e2e/` は変えない)

```bash
git diff main --stat -- e2e playwright.config.ts   # 差分がないこと(FR-011)
npx playwright test e2e/calendar.spec.ts -g "opens a past diary from the calendar" --project=mobile-360 --repeat-each=20
```

期待: 20 回すべて成功。結果(成功の数・所要時間)を tasks.md に記録する。失敗したら、原因がアプリの競合か E2E の待ち方かを記録し、後者なら別の Issue として提案する(spec Clarifications Q6)。

## 4. 手での確認(任意。開発用の画面)

```bash
npm run dev
```

- ブラウザーの開発者ツールで通信を遅くし(Slow 3G など)、カレンダーを開いてすぐ「前の月」を押す → 見出しの月の印だけが表示される。
- コメントのページで投稿する → 投稿したコメントが消えない(StrictMode の二重の読み込みがある状態)。
