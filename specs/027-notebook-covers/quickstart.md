# Quickstart: 表紙・裏表紙・矢印のボタンの動作確認

実装後に、受け入れ条件を手元で確かめる手順。詳細な契約は [contracts/ui.md](./contracts/ui.md)・[contracts/api.md](./contracts/api.md)、状態の規則は [data-model.md](./data-model.md) を参照。

## 前提

- Node.js 26、Docker(PostgreSQL)。既存の開発環境の手順(`README.md`)で `.env` を用意済み
- 依存の追加はないため、`npm install` は不要(既存のまま)

```bash
npm run db:migrate   # マイグレーションの追加はない。既存の状態のまま
npm run dev
```

## 1. 自動テスト(品質ゲート)

```bash
npm run verify       # typecheck・lint・test・audit・secrets
npx playwright test e2e/notebook-covers.spec.ts e2e/notebook.spec.ts e2e/my-notebook.spec.ts e2e/notebook-look.spec.ts e2e/accessibility.spec.ts e2e/toolbar.spec.ts
```

期待: すべて成功。`npm audit` で既知の脆弱性 0 件。

## 2. 準備するデータ

- 利用者 A(閲覧者)、B・C(A が承認済みでフォロー、公開)。
- B の日記: 2026-01-01・01-02・01-03(公開)。C の日記: 2026-01-05(公開)。
- B に非公開の日記 2026-01-04 を1件(`latestDate` に含まれないことの確認用)。
- A 本人の日記を1件以上(自分のノートの確認用)。別に日記0件の利用者 D。

## 3. 手で確かめる流れ

| # | 操作 | 期待 | 対応 |
|---|---|---|---|
| 1 | A で「みんなの日記」を開く | C、B の順に、青い板・左端のリング・生成りのラベルの表紙が並ぶ。ラベルに「シーさんのノート 最新 2026年1月5日」など。本文・件数・反応はない。A 本人の表紙はない | US1-1、US1-2、US1-4 |
| 2 | B の表紙を Tab でフォーカスして Enter | `/users/b` が開き、1月3日のページ。ページの上に左右の矢印が1行で並び、ページの下に文字のボタンはない | US1-3、US4-1 |
| 3 | 「次のページ」の矢印 | 1月3日の紙が左へ返り、裏表紙(板とリングだけ)が現れる。URL が `?cover=back`。「次のページ」は点線の枠で薄く、使えない | US3-1〜US3-4 |
| 4 | ← キー | 1月3日の紙が左から返ってきて重なる。URL が `?date=2026-01-03` | US3-5 |
| 5 | ← を3回 | 1月1日を経て表紙。表紙のラベルの最新の日付は 2026年1月3日(非公開の 1/4 ではない)。「前のページ」は使えない | US2-1〜US2-3、FR-026 |
| 6 | → | 表紙が左へ返り、1月1日のページ | US2-4 |
| 7 | 表紙を表示した状態で再読み込み、ブラウザの「戻る」「進む」 | 同じ表紙・ページに戻る | FR-017 |
| 8 | `/users/b?cover=middle`、`?cover=front&date=2026-01-01`、`?cover=front&cover=back` を開く | 「このページは開けません。…」と「最新のページを開く」。ネットワークにノートの要求が出ない | FR-017、T2 |
| 9 | 端末の「視差効果を減らす」を有効にして 1月1日 → 表紙 | 動きなしで即座に表紙 | US2-5 |
| 10 | 開発者ツールで `notebook?before=*` を失敗させ、`/users/b?date=2026-01-01` を古い側に読み残しがある状態(日記を12件以上)で開いて前へめくる | 仮のページに失敗と「再試行」。表紙は出ない | US2-6、FR-015、SC-005 |
| 11 | スマートフォン(または DevTools のタッチ)で右・左へスワイプ | ボタンと同じく表紙・裏表紙へ | US2-1、US3-1 |
| 12 | ツールバーの「自分の日記」 | 自分のノートにも同じ矢印・表紙・裏表紙 | US4-5、FR-024 |
| 13 | D でツールバーの「自分の日記」 | 「まだ絵日記がありません。絵日記を書く」。表紙・裏表紙・矢印はない | FR-019 |
| 14 | 幅 360px、拡大200%、ダークモードで 1・2・3・5 を繰り返す | 横スクロールなし、ラベルの文字が欠けない・リングに重ならない、矢印は 44px 以上で日記の文字・いいねの行を隠さない。板が背景から見分けられる | US1-5、US1-6、US4-4、SC-004 |
| 15 | スクリーンリーダー(VoiceOver など)で 3・5 | 「裏表紙。これより後ろのページはありません」「Bさんのノートの表紙。最新 2026年1月3日。これより前のページはありません」が読まれ、矢印は「前のページ」「次のページ」、使えないときは「使用不可」 | FR-018、US4-3 |

## 4. API の確認(任意)

ログイン済みのブラウザの開発者ツールで:

```text
GET /api/v1/users/b/notebook?start=oldest&limit=2   → items: 1/1・1/2、hasOlder: false、hasNewer: true、latestDate: "2026-01-03"
GET /api/v1/users/b/notebook?start=oldest&date=2026-01-01 → 422
GET /api/v1/users/b/notebook?start=newest          → 422
```

## 5. プライバシーの確認

- 開発者ツールの Application で `localStorage`・`sessionStorage`・IndexedDB にノート・表紙の情報がない(FR-028)。
- Network で、同じ配信元以外への要求が 0 件(表紙の装飾を含む。FR-006)。
