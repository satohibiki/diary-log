# Quickstart: 表紙の飾りの動作確認

実装後に、受け入れ条件を手元で確かめる手順。契約は [contracts/api.md](./contracts/api.md)・[contracts/ui.md](./contracts/ui.md)・[contracts/export-format.md](./contracts/export-format.md)、値の規則は [data-model.md](./data-model.md) を参照。本番には触れない(`private:*` のスクリプトは使わない)。

## 前提

- Node.js 26、Docker(PostgreSQL)。既存の手順(`README.md`)で `.env` を用意済み
- 依存の追加はないため、`npm install` は既存のまま

```bash
npm run db:migrate   # 0005_cover_decorations を適用する
npm run dev
```

## 1. 自動テスト(品質ゲート)

```bash
npm run verify       # typecheck・lint・test・audit・secrets
npx playwright test e2e/cover-decorations.spec.ts e2e/notebook-covers.spec.ts e2e/notebook-cover-jump.spec.ts e2e/notebook.spec.ts e2e/my-notebook.spec.ts e2e/notebook-look.spec.ts e2e/accessibility.spec.ts
```

期待: すべて成功。`npm audit` で既知の脆弱性 0 件。

## 2. 既存のデータ(憲章 IV、開発ワークフロー)

マイグレーションの前の開発用の DB(利用者・日記・タグ・お気に入りがある状態)で `npm run db:migrate` を実行し、次を確かめる。

- 既存の利用者の表紙が 027 のまま(飾りなし)で表示される。ノート・一覧・日記の表示が変わらない。
- `npm run verify:encryption` が成功する(飾りを保存したあとにも実行し、飾りのテキストが平文で見つからない)。
- 結果を ADR-0024 の「実装結果」に記録する。

## 3. 準備するデータ

- 利用者 A(持ち主。公開)、B(A を承認済みでフォロー)、C(A をフォローしていない)、D(A をフォロー申請中・未承認)。
- A の日記を数件。

## 4. 編集と表示(US1、US2、US4)

1. A でログインし、自分のノート(`/users/<A>?cover=front`)の表紙の下の「表紙を編集」を選ぶ → `/cover/edit` が開く(US1-1)。
2. 入力欄に「2027年の日記」を入れて「テキストを追加」→ 中央に表示され選ばれる(US1-2)。絵文字入力で「🌸」を入れて「絵文字を追加」(FR-003)。「🌸🌸」「a」で「絵文字を追加」→ 追加されず案内が出る(FR-003a)。
3. テキストを右上へドラッグ、「大きく」を繰り返す → 表紙の幅の 100% で止まる(US1-3、US1-4)。表紙の外へドラッグ → 中心が端で止まる。
4. 2つを重ね、下の飾りで「最前面へ」(US2-4)。「保存」→「保存しました」、ノートの表紙に同じ位置・大きさ・重なり順で表示され、名前のラベルが飾りより手前(US1-5、US4-3)。
5. 最初のページから「前のページ」、途中のページから「表紙へ」→ どちらも飾りのある表紙(US4-1、US4-2)。
6. 別のブラウザで A にログイン → 同じ飾り(US1-6)。360px とデスクトップで同じ割合、横スクロールなし(US1-7、SC-002、SC-004)。
7. 編集画面で文字を「日々のこと」に変更・1つを削除して保存(US2-1、US2-2)。飾りを追加して「キャンセル」→ 変わらない(US1-8)。
8. 表紙の「すべての飾りを消す」→ 確認でやめると変わらない。確認すると 027 の表紙に戻る(US2-3)。

## 5. 閲覧範囲(US4-4〜US4-7、FR-029、SC-006)

1. B でログイン →「みんなの日記」の A の表紙と、A のノートの表紙に同じ飾り。「表紙を編集」がない(US4-4、US4-5)。
2. A が飾りを変えて保存 → B が再表示すると変わっている(US4-7)。
3. C・D で `GET /api/v1/users/<A>/notebook` → 404。A が飾りを消した状態でも、同じ 404 の本文(US4-6)。C・D の `GET /api/v1/feed/notebooks` に A がいない。
4. A が B をブロック、または非公開にする → B のノートは 404、一覧に A がいない。
5. 開発者ツールの「ネットワーク」で、同じ配信元以外への要求が 0 件。コンソールに CSP の違反がない(FR-028)。

## 6. キーボード・ボタンだけの操作(US3、SC-003)

- マウスを使わず、Tab・Enter・矢印・Shift+矢印・`+`/`-`・Delete・Esc と画面のボタンで、追加・選択・移動・大きさ・重なり順・削除・保存ができる。画面読み上げで「テキストの飾り: …、押されています」のように読まれる(US3-5)。
- スマートフォン(または Playwright の mobile-360)で、1本指のドラッグ、2本指のピンチ、ボタンのタップだけでの操作ができる(FR-012)。

## 7. 編集中の内容の保護(US5)

1. 飾りを追加して別の画面へ移る → 確認が出る(US5-1)。
2. 飾りを追加してタブを閉じ、`/cover/edit` を開き直す →「復元する」「破棄する」が出る(US5-2)。
3. 開発者ツールでオフラインにして「保存」→ 接続が必要と示され、内容が残る(US5-3)。
4. 保存・キャンセルの後、開発者ツールの IndexedDB `diary-drafts` に `<A の ID>:cover` がない。`localStorage`・`sessionStorage` に飾りがない(US5-4)。

## 8. エクスポート・インポート(FR-023、FR-024、SC-007)

1. 飾りのある A で「すべての絵日記をエクスポート」→ `manifest.json` が `schemaVersion: 5` で、`coverDecorations` に同じ値・順番。
2. 新しい利用者 E で、その ZIP を取り込む → E の表紙に同じ位置・大きさ・内容・重なり順で表示(SC-007)。
3. E でもう一度取り込む →「表紙の飾りはすでにあるため取り込みませんでした」。
4. `coverDecorations` の1つを `size: 2` にした ZIP → その飾りだけ「表紙の飾り N 番目: 大きさの値が正しくありません」、他の飾りと日記は取り込まれる。
5. schemaVersion 4 の既存のエクスポート → 日記は今までどおり取り込まれ、飾りは変わらない。

## 9. 退会(FR-025)

飾りのある利用者で退会 → DB の `cover_decorations` にその利用者の行がない。
