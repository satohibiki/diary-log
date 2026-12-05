# Quickstart: 日記スタイルの切り替えの動作確認

**Feature**: `008-diary-entry-styles` | **Plan**: [plan.md](./plan.md)

## 前提

- README の手順で開発環境(`npm run dev`、PostgreSQL)が動くこと。
- 品質ゲート: `npm run verify`(型検査、lint、テスト、`npm audit`、secretlint)が通ること。

## 1. 自動テスト

```bash
npm run test                                   # 単体・結合(Vitest)
npx playwright test e2e/diary-styles.spec.ts   # 本機能の E2E
npm run test:e2e                               # 既存の E2E が壊れていないこと
```

| 確認すること | テスト | 対応 |
|---|---|---|
| スタイルごとの規則(50文字、改行、天気の要否、画像の要否) | `packages/shared/tests/schemas.test.ts` | FR-007〜FR-009、FR-017 |
| 旧形式の日記がマイグレーション後も絵日記として同じ内容で読める・編集できる・エクスポートできる | `apps/server/tests/integration/diary-style-migration.test.ts` | FR-013、SC-003 |
| 内容の JSON の検証と、スタイルと画像の有無の整合の検査 | `apps/server/tests/integration/diary-style-storage.test.ts` | FR-016、research.md §4 |
| 作成: テキスト日記・1行日記に画像を送ると 422、画像は保存されない | `apps/server/tests/integration/diary-create.test.ts` | FR-005、FR-017、SC-005 |
| 編集: 画像の削除には `discardImage=true` が必要、削除後は画像が 404 | `apps/server/tests/integration/diary-update.test.ts` | FR-015、FR-015a |
| エクスポートが schemaVersion 2、画像のない日記は画像なし | `apps/server/tests/integration/export.test.ts` | FR-014 |
| インポートが schemaVersion 1 / 2 を受け付け、不一致の日記は理由付きで取り込まない | `apps/web/tests/import.test.ts` | FR-014、US4-4、US4-5 |
| タブのキーボード操作と読み上げ | `apps/web/tests/style-tabs.test.tsx` | FR-006、SC-007 |
| タブの切り替えで入力が消えない、保存時に使わない項目を送らない | `apps/web/tests/diary-editor.test.tsx` | FR-004、FR-005、SC-002 |
| 書きかけにスタイルが残り、旧形式の書きかけは絵日記として戻る | `apps/web/tests/draft-store.test.ts` | FR-002、US2-4 |
| 共有の形式がスタイルで変わり、テキストに天気のない行を含めない | `apps/web/tests/share-dialog.test.tsx`、`share-content.test.ts`、`web-share.test.ts` | FR-018 |
| 3スタイルの記入と表示、360px で横スクロールなし、axe の違反なし | `e2e/diary-styles.spec.ts`、`e2e/accessibility.spec.ts` | SC-001、SC-006、SC-007 |

## 2. 既存データでの動作確認(憲章 開発ワークフロー)

マイグレーションの前のデータで確かめる。開発用の DB で行い、本番では行わない(本番へのデプロイは人間が行う)。

1. `main` の状態で `npm run db:migrate` と `npm run dev` を実行し、絵日記を2件(うち1件は改行を含む400文字)作る。エクスポートした ZIP を保存しておく(旧形式 = schemaVersion 1)。
2. `008-diary-entry-styles` に切り替え、`npm run db:migrate` を実行する。
   - 期待: `0002_diary_styles` が適用される。`diaries` の行数と `content_enc` のバイト列は変わらない(`select count(*), sum(length(content_enc)) from diaries` を前後で比べる)。
3. `npm run dev` で、1 の絵日記を開く。期待: 絵日記として、同じ絵・文章・天気で表示される(US3-4)。
4. 1 の絵日記を編集画面で開く。期待: 「絵日記」のタブが選ばれている(US5-1)。そのまま保存できる。
5. エクスポートする。期待: schemaVersion 2 で、1 の絵日記が `style: "picture"` と画像付きで含まれる(SC-003)。
6. 別のアカウントで、1 で保存した schemaVersion 1 の ZIP をインポートする。期待: すべて絵日記として取り込まれる(US4-4)。
7. `npm run verify:encryption` を実行する。期待: 平文は見つからない。

## 3. 手動の確認(画面)

1. 「書く」を開く。期待: 上部に「絵日記」「テキスト日記」「1行日記」のタブがあり、「絵日記」が選ばれている(US1-1)。
2. 画像・天気・改行を含む文章を入力し、「1行日記」に切り替える。期待: 文章は変わらず、「改行を使えません」と超過量が示される(US2-3)。「絵日記」に戻すと、画像・天気・文章がそのまま(US2-1)。
3. 「テキスト日記」で保存する。開発者ツールの Network で、送信した multipart に `image` がないことを確かめる(US2-2、SC-005)。表示は絵の枠のないページ(US1-4)。
4. 別の日付で「1行日記」を選び、天気を選ばずに50文字を入力して保存する。51文字目で「1文字多い」が示され保存できない(US1-11、US1-13)。保存後の表示で天気欄が空欄。
5. 1行日記の入力欄で Enter を押す、改行を含む文字列を貼り付ける。期待: 改行が入らない(US1-9、Edge Cases)。
6. Tab と矢印キーだけでタブを切り替え、スクリーンリーダー(VoiceOver など)で「タブ、選択済み」と読み上げられることを確かめる(US1-10)。
7. 保存済みの絵日記を編集し、「テキスト日記」にして保存する。期待: 画像が削除され元に戻せないことの確認が出る。「キャンセル」で何も変わらない(US5-4)。「OK」でテキスト日記になり、画像が表示・エクスポートされない(US5-3)。
8. 自分のテキスト日記で「共有する」。期待: 「1枚の画像」と「テキスト」が表示され、「画像とテキスト」はない(US4-1)。実機(iPhone / Android)で「テキスト」を LINE やメールに共有し、日付・天気・文章だけが届くこと(006 の quickstart §2 と同じ手順)。
9. 幅 360px で、3つのタブの記入画面と表示画面に横スクロールがないこと(SC-006)。
