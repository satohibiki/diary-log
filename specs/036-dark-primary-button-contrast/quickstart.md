# Quickstart: ダークテーマの主ボタンのコントラストの動作確認

実装後に、受け入れ条件を手元で確かめる手順。画面の契約は [contracts/ui.md](./contracts/ui.md)、色の規則は [data-model.md](./data-model.md) を参照。本番には触れない(`private:*` のスクリプトは使わない)。

## 前提

- Node.js 26、Docker(PostgreSQL)。既存の手順(`README.md`)で `.env` を用意済み
- 依存の追加・マイグレーションはない。新しい作業ディレクトリでは先に `npm ci`(pre-push の `verify` にも必要)

```bash
npm ci
npm run dev
```

## 1. 自動テスト(品質ゲート)

```bash
npm run verify       # typecheck・lint・test(accent-contrast.test.ts を含む)・audit・secrets
npx playwright test e2e/accessibility.spec.ts
```

期待する結果: すべて成功。

## 2. 修正前に失敗することの確認(憲章 V)

`styles.css` を直す前(tasks.md の T005 の前)に、次を実行して失敗することを確かめる。

```bash
npx vitest run apps/web/tests/accent-contrast.test.ts
npx playwright test e2e/accessibility.spec.ts -g "036"
```

期待する失敗:
- Vitest: `button.primary` と選択中のタブの `color` が `var(--on-accent)` でない、ダークの `--on-accent` が定義されていない(または比 2.46 で 4.5 未満)
- E2E: ダークの各画面で `color-contrast` の違反に `button.primary`(日記を書く画面では選択中のタブも)が出る。ホバー・フォーカス・押下中の比が 2.46 で 4.5 未満
- ライトの色の E2E は、修正前も成功する(変えないことの検査のため)

## 3. 目で確かめる(SC-001〜SC-004)

1. OS(またはブラウザーの開発者ツールの「prefers-color-scheme: dark」のエミュレーション)をダークにして `/login` を開く → 「ログイン」ボタンが明るい橙の背景に暗い文字で、はっきり読める
2. Tab キーで「ログイン」ボタンまで移動 → ボタンの外側にアクセント色の枠が見える
3. ログインして `/diaries/new` を開く → 「保存する」ボタンと、選択中のスタイルのタブが暗い文字で読める。ほかのタブ(暗い背景)と見分けがつく
4. 保存中(ボタンが無効)は、ボタンが薄く表示される
5. リンク・未読の件数・お気に入りの星の色が修正前と同じ
6. ライトに戻す → 主ボタンと選択中のタブは修正前と同じ(濃い橙の背景に白い文字)
