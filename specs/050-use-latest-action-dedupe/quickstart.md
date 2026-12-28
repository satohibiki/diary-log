# Quickstart: 確認の手順

**Feature**: 050-use-latest-action-dedupe

## 前提

- Node.js 26(`.nvmrc`)、`npm ci` 済み。
- サーバー・データベースは不要(画面のテストだけで確かめる)。E2E は変えないので実行しない。

## §1 守る動作と変わる点のテスト(FR-011)

テスト名に `(050)` を含めるので、次のように絞れる。

```bash
npx vitest run apps/web/tests/use-viewed-diary.test.tsx   # US1-5〜US1-8、Clarifications Q3・Q5
npx vitest run apps/web/tests/app-shell.test.tsx -t "050" # US2-5(前の確認の失敗)
```

| 時点 | 期待する結果 |
|------|--------------|
| 置き換えの前 | 守る動作のテスト(順序どおり・後に始めた方が勝つ・成功の追い越し)は**成功**する。変わる点のテスト(contracts V7・V8・V9 の失敗の場合)は**失敗**する。失敗したテスト名と理由の要点を tasks.md に記録する |
| 置き換えの後 | `(050)` のテストがすべて成功する |

振る舞いとテストの対応は [contracts/viewed-diary.md](./contracts/viewed-diary.md)。

## §2 既存のテスト(FR-008、SC-002)

```bash
npx vitest run apps/web/tests/diary-subpage.test.tsx apps/web/tests/comments-page.test.tsx apps/web/tests/likes-page.test.tsx apps/web/tests/app-shell.test.tsx apps/web/tests/use-latest-action.test.tsx
```

置き換えの前も後も、すべて成功すること。

## §3 重複の検索と、変えていないことの確認(FR-007・FR-009・FR-010・FR-012)

```bash
# 手書きの番号(research.md §5)。置き換えの後は use-action.ts・Notebook.tsx・ShareDialog.tsx・SearchPage.tsx だけが出ること
git grep -nE 'useRef\(0\)|\+\+[A-Za-z]+Ref\.current|[A-Za-z]+Ref\.current \+= 1' -- apps/web/src

# 2 箇所が規則を使っていること(SC-001、US3-2)
git grep -n 'useLatestAction' -- apps/web/src/features/diary/DiarySubpage.tsx apps/web/src/features/reactions/unread.tsx apps/web/src/features/reactions/LikesPanel.tsx

# 変えないファイル(空であること)
git diff origin/main --stat -- apps/web/src/lib/use-action.ts apps/web/src/features/reactions/LikesPanel.tsx apps/web/src/features/reactions/CommentsPanel.tsx e2e apps/server packages/shared

# 既存のテストの削除・期待値の緩和がないこと(出た行を確かめる)
git diff origin/main -- apps/web/tests | grep -E '^-' | grep -vE '^---'

# 捨てた応答をログ・端末に出していないこと(何も出ないこと)
git diff origin/main -- apps/web/src | grep -E '^\+.*(console\.|localStorage|sessionStorage|indexedDB)'
```

結果(検索の出力と、除いたものの理由)は tasks.md の該当タスクに記録する。

## §4 品質ゲート

```bash
npm run verify
```

全テストを並列に動かすと、環境によって `apps/web/tests/cover-editor.test.tsx` が時間切れで失敗することがある(049 quickstart §2)。そのときは、そのファイルだけを実行して成功することを確かめ、`npx vitest run --maxWorkers=4` で全テストが成功することを記録する。

## §5 手で確かめる場合(任意)

開発用の画面(StrictMode で最初の読み込みが 2 回になる)で、コメントのページを開き、コメントを投稿・削除して、アイコンの列の件数がそろうこと、ページが空にならないことを確かめる。
