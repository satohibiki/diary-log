# Quickstart: 確認の手順

**Feature**: 049-use-latest-action-other-screens

## 前提

- Node.js 26(`.nvmrc`)、`npm ci` 済み。
- サーバー・データベースは不要(画面のテストだけで確かめる)。E2E は変えないので実行しない(research.md §4)。

## §1 再現のテスト(SC-001)

各画面の修正の前と後に、その画面のテストだけを実行する。テスト名に `(049)` を含めるので、次のように絞れる。

```bash
npx vitest run apps/web/tests/social.test.tsx -t "049"            # US1・US3・US5・US6
npx vitest run apps/web/tests/likes-page.test.tsx -t "049"        # US2
npx vitest run apps/web/tests/search-page.test.tsx -t "049"       # US4
npx vitest run apps/web/tests/security-settings.test.tsx -t "049" # US7
```

期待する結果:

| 時点 | 結果 |
|------|------|
| 修正の前 | 再現のテスト(US1-1・US1-2・US1-3・US2-1・US3-1・US4-1・US4-2・US5-1・US6-1・US7-1)が失敗する。失敗したテスト名と理由の要点を tasks.md に記録する |
| 修正の後 | `(049)` のテストがすべて成功する。同じファイルの既存のテストもすべて成功する |

シナリオと振る舞いの対応は [contracts/screens.md](./contracts/screens.md)。

## §2 品質ゲート

```bash
npm run verify
```

このマシンでは、全テストを並列に動かすと `apps/web/tests/cover-editor.test.tsx` の 1 件が時間切れで失敗することがある(spec の担当の報告)。そのときは、そのファイルだけを実行して成功することを確かめ、`npx vitest run --maxWorkers=4` で全テストが成功することを記録する。

## §3 変えていないことの確認(FR-012〜FR-014、SC-002・SC-004)

```bash
git diff origin/main --stat -- e2e playwright.config.ts apps/server packages/shared   # 空であること
git diff origin/main -- apps/web/tests | grep -E '^-' | grep -vE '^---'               # 既存のテストの削除・期待値の緩和がないこと
git diff origin/main -- apps/web/src | grep -E '^\+.*(console\.|localStorage|sessionStorage|indexedDB)'   # 何も出ないこと
git grep -nE 'useRef\(0\)|latest[A-Za-z]*Ref' -- apps/web/src/features/social apps/web/src/features/search apps/web/src/features/reactions/LikesPanel.tsx apps/web/src/features/auth/SecuritySettings.tsx   # 出たものが読み込みの通し番号でないこと(SC-004)
```

## §4 手で確かめる場合(任意)

開発用の画面(StrictMode で最初の読み込みが 2 回になる)で、次を確かめられる。

1. お気に入りで、表示の直後に「いいね」を押しても、状態と件数が戻らない(US1-1)。
2. 検索で結果の「もっと見る」を押し、すぐに結果の日記のタグのボタンで検索し直しても、件数がタグの検索のものになる(US4-1)。
