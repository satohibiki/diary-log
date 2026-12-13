# Quickstart: リングノートのページの見た目の確認

## 前提

- 既存の開発環境(`.env`、mkcert の証明書、PostgreSQL)が動くこと(リポジトリの README のとおり)。
- `npm install` 済み。依存の追加はない。

## 1. 自動テスト

```sh
npm run test -- --project web                 # paper-look.test.ts(コントラスト・SVG の安全性・埋め込みの設定)と既存の単体テスト
npx playwright test e2e/notebook-look.spec.ts # 見た目の受け入れ条件(contracts/ui.md の C2〜C17)
npx playwright test e2e/diary-page.spec.ts e2e/accessibility.spec.ts e2e/notebook.spec.ts e2e/performance.spec.ts
npm run verify                                # 型検査・lint・全テスト・audit・secrets(品質ゲート)
```

期待: すべて成功。既存のテスト(特に `diary-page.spec.ts` の (l) 罫線と文字の位置、(o) 360px、(p) 紙の色)は変更せずに通る。

## 2. 記入画面(US1)

1. `npm run dev` で起動し、ログインして `/diaries/new` を開く。
2. ページの左端に、等間隔の綴じ穴と、紙の左の外へ回り込むリングが並ぶ。紙の四隅は小さく丸く、右下に紙が2枚ずれて重なり、影がある。めくれた角・クリップ・テープはない。
3. 文章を 400 文字入力する。ページが縦に伸び、リングは同じ大きさのまま下端まで数が増える。途中で切れたリングがない。
4. Tab キーで操作する。フォーカスは今までどおりの順に移り、装飾には移らない。
5. 保存できる。

## 3. 閲覧画面・ノート・一覧(US2)

1. 保存した日記の閲覧画面を開く。記入画面と同じ紙の見た目。
2. フォロー中の人のノート(`/users/:handle`)を開き、ボタン・矢印キー・スワイプでめくる。各ページが同じ見た目で、めくる動きは今までどおり。表紙(`/feed`)の見た目は変わらない。
3. 日付の画面の「みんなの日記」の欄、お気に入り、検索の結果でも同じ見た目。
4. テキスト日記・1行日記でも同じ見た目。1行日記の短いページでもリングがはみ出さない。

## 4. 端末と読みやすさ(US3)

1. 開発者ツールで幅 360px にする。横スクロールがなく、リングは小さくなるが表示され、紙の縁がある。
2. 幅 1280px でブラウザの拡大を 200% にする。文字が欠けず、装飾が文字に重ならず、リングの線がぼやけない。
3. 幅 1920px 以上・高密度の画面でリングの線がぼやけない。
4. OS をダークモードにする。紙の色は変わらず、リングと紙の縁が背景の上で見分けられる。
5. 開発者ツールのネットワークで `notebook-ring` の SVG を遮断して再読み込みする。装飾は消えるが、文章・日付・天気・絵は表示され、記入・保存ができる。
6. Windows のハイコントラスト(または開発者ツールの「forced-colors: active」)で、文章・日付・天気・入力欄が見える。
7. VoiceOver などで読む。装飾は読み上げられない。

## 5. 外部への通信と CSP

1. 本番用ビルドを配る(`npm run build -w @diary/web && npm exec -w @diary/web -- vite preview --port 4173`、または `npm run test:e2e` の webServer)。
2. 開発者ツールで `.diary-page` の `::before` の `background-image` が `https://<同じ配信元>/assets/notebook-ring-<hash>.svg` であり、`data:` でないことを確かめる。
3. ネットワークで、同じ配信元以外への要求がないことを確かめる。

## 6. 参考画像の扱い(FR-012)

1. `specs/024-realistic-notebook-look/reference/README.md` に出典と利用許可が記録されている。
2. `apps/web/dist/` に `rdesign_3166.png` や PNG のリング画像が含まれない(`ls apps/web/dist/assets | grep -i png` が空)。
