# Quickstart: 各ページの日記の表示を確かめる

## 前提

- 依存のインストール済み(`npm ci`)、ローカルの DB が起動済み(既存の開発手順。`README.md`)。
- 画面の並びは [contracts/ui.md](./contracts/ui.md)、扱うデータは [data-model.md](./data-model.md) を参照。

## 自動テスト

```bash
npx vitest run apps/web/tests/diary-with-icons.test.tsx apps/web/tests/diary-subpage.test.tsx \
  apps/web/tests/likes-page.test.tsx apps/web/tests/comments-page.test.tsx \
  apps/web/tests/friends-page.test.tsx apps/web/tests/diary-view.test.tsx
npx playwright test e2e/diary-content-on-pages.spec.ts e2e/diary-icon-pages.spec.ts
npm run verify   # 型検査・lint・全テスト・npm audit・secretlint
```

期待: すべて成功。042 のテストは、research.md §6 に記した更新のほかは変更なしで通る。

## 手動の確認(`npm run dev`)

| # | 操作 | 期待 |
|---|---|---|
| 1 | 本人の絵日記(本文・タグ・天気つき)に、フォロワーからコメントと「いいね」を付けてもらう。本人でその日記のコメントのページを開く | 上から「日記に戻る」・見出し・日記(閲覧画面と同じ)・7つのアイコン・コメントの一覧と書く欄(US1-1) |
| 2 | 同じ日記の「いいね」のページを開く | 1 と同じ日記と、いいねした人の一覧(US1-2) |
| 3 | コメントのページでコメントを投稿・削除する。お気に入りを切り替える | 日記は消えず、件数・お気に入りの印が変わる(US1-4、FR-004) |
| 4 | 本人の日記がある日の「みんなの日記」のページを開く | 本人の日記・7つのアイコン(公開中は注記)・フォロー中の人の日記の順(US2-1) |
| 5 | 本人の日記がない日の「みんなの日記」のページを開く | 今と同じ(書くリンク・アイコン・フォロー中の人の日記)。日記の欄は出ない(US2-3) |
| 6 | フォロワーで、公開中の日記の「いいね」・コメントのページを開き、♡を押す | 日記と2つのアイコン。♡の後も日記は残る(US3) |
| 7 | 非公開の日記・承認されていない閲覧者・他人の `/friends`・ログアウト状態で各 URL を直接開く | 日記の内容は出ない(US4) |
| 8 | 本文・タグ・ニックネームに `<script>alert(1)</script>`・`<img src=x onerror=alert(1)>` を含む日記で各ページを開く | 文字として表示され、ダイアログは出ない(US1-5) |
| 9 | 幅 360px で 1・4 を開く(文字 100%)。続けて文字拡大 200% で開く | 100% は横スクロールなし(SC-005)。200% は、閲覧画面(日記だけ)と同じ幅を超えない(research.md §8) |
| 10 | ブラウザーの開発者ツールの Network で各ページを開く | 要求は今と同じ(日記1件 + 中身)。応答に新しい項目がない(SC-006) |
