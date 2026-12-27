# Quickstart: フォローの画面の一覧の見出しをスマートフォンで小さくする

**Feature**: `048-follow-title-mobile-size`

## 前提

- 新しい作業ディレクトリでは、最初に `npm ci` を実行する(pre-push フックの `npm run verify` が `tsc` を使うため。plan.md「作業メモ」)。
- 既存の開発環境(`.env` あり、DB のマイグレーション済み)。
- 利用者 A と、A を承認済みでフォローしている利用者 B を用意する(「フォロワー」の一覧に1人表示される状態)。

## 自動テスト

```bash
npm run verify                                           # 型・lint・vitest・audit・secrets
npx playwright test e2e/follow-title-mobile-size.spec.ts # 本機能の E2E
npx playwright test e2e/simplify-titles.spec.ts e2e/social.spec.ts e2e/accessibility.spec.ts  # 関係する既存の E2E(変えずに通る)
npm run test:e2e                                         # すべての E2E
```

期待: すべて成功する。既存のテストは変更なしで通る(research.md §6)。

## 手で確かめる手順

`npm run dev` で起動し、A でログインして `/connections` を開く。

| # | 手順 | 期待(spec) |
|---|---|---|
| 1 | 幅 360px にする | 「フォロワー」「フォロー中」の見出しは約 18px で、ページの見出し「フォロー」(約 20px)より小さく、本文より大きい(US1-1、SC-001) |
| 2 | 1 のまま「承認待ちの申請」「申請中」「ブロック中」を見る | 同じ大きさ(US1-2) |
| 3 | 幅 1280px にする | 5つの見出しは約 24px で、変更前と同じ(US1-3、SC-002) |
| 4 | 幅 480px / 481px にする | 480px では約 18px、481px では約 24px(Edge Cases) |
| 5 | 幅 360px でブラウザーの文字の大きさを 200% にする | 見出しは本文より大きいまま。横スクロールが出ない(US1-4、SC-003) |
| 6 | 幅 360px で「フォロー」の見出し・B の名前・ID・ボタン・空のときの文言を見る | 変更前と同じ大きさ(US1-5) |
| 7 | 幅 360px で `/profile`・`/settings/security`・今日のページを開く | h2 の大きさは変更前と同じ(US1-6、SC-004) |
| 8 | 開発者ツールのアクセシビリティツリーで `/connections` の見出しを見る | h1「フォロー」の下に5つの h2。各一覧の名前として読み上げられる(US1-7) |

詳しい約束は [contracts/ui.md](./contracts/ui.md)、判断の根拠は [research.md](./research.md) を参照。
