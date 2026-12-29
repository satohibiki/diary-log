# Quickstart: 「いいね」・コメント・日付のみんなの日記のページで、見出しを戻るアイコンの右に置く

**Feature**: `055-back-link-inline-title`

## 前提

- リポジトリの README のとおり、依存のインストールと開発用のデータベースの準備が済んでいる。
- フィーチャーブランチ `055-back-link-inline-title` にいる。

## 自動テスト

```bash
# Web の単体テスト(BackLinkHeading の構造、3つのページの DOM 順・名前・href)
npx vitest run apps/web/tests/back-link.test.tsx apps/web/tests/diary-subpage.test.tsx apps/web/tests/friends-page.test.tsx

# E2E(本機能と、配置を置き換えた 046 のテスト)
npx playwright test e2e/back-link-inline-title.spec.ts e2e/simplify-titles.spec.ts

# 品質ゲート(push の前に必須)
npm run verify
npm run test:e2e
```

期待する結果: すべて成功。`simplify-titles.spec.ts` の US3-6 は「同じ行」の確認に置き換わっている(research.md §5 E1)。

## 手で確かめる(任意)

`npm run dev` で起動し、日記がある利用者でログインする。

| # | 操作 | 期待する結果 | 対応 |
|---|---|---|---|
| 1 | 日記の閲覧画面から「いいね」のページ・コメントのページを開く(幅 1280px と 360px) | 戻るアイコン「<」の右に見出しが同じ行で並び、戻るアイコンだけの行がない。見出しの下に日記・アイコンの列・中身が今と同じ順で並ぶ | US1、SC-001 |
| 2 | 自分の日記がある日・ない日の、日付のみんなの日記のページを開く(360px) | 見出し「〇年〇月〇日(〇)のみんなの日記」が戻るアイコンの右で始まり、収まらない分は右側の範囲で折り返す。戻るアイコンは見出しの1行目の高さにある | US2、FR-002・FR-003 |
| 3 | 1〜2 のページを切り替える | 戻るアイコンと見出しの左端の位置が変わらない | SC-002 |
| 4 | 360px でブラウザーの文字の大きさを 200% にする | 横スクロールが出ず、戻るアイコンと見出しが重ならない | US3-1、SC-003 |
| 5 | Tab で戻るアイコンを選ぶ・マウスを重ねる、Esc を押す、Enter を押す | フォーカスの枠と吹き出し「日記に戻る」が見出しに隠れずに見える。Esc で消え、Enter で閲覧画面に戻る | US3-3・US3-4、US1-5 |
| 6 | ダークモード・強制カラー(Windows のハイコントラストなど)で開く | 戻るアイコンと見出しの色は今と同じで見える | US3-5 |
| 7 | スクリーンリーダーで先頭から読む | 戻るリンク → 見出し(h1)の順で、h1 は1つ | US3-2 |
