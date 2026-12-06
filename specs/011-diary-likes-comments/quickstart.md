# Quickstart: いいね・コメントの動作確認

**Feature**: `011-diary-likes-comments` | 契約: [contracts/api.md](./contracts/api.md)、[contracts/ui.md](./contracts/ui.md) | 保存形式: [data-model.md](./data-model.md)

## 前提

- 既存の開発環境(`README.md` の手順で PostgreSQL と `.env` を用意済み)
- `npm ci`、`npm run db:migrate`(マイグレーション `0003` で `diary_likes`・`diary_comments` が作られる)

## 1. 自動テスト(品質ゲート)

```bash
npm run verify            # 型検査・lint・全テスト・脆弱性検査・秘密情報の検査
npm run test:e2e -- e2e/diary-reactions.spec.ts e2e/accessibility.spec.ts
```

期待: すべて成功。とくに次のテストが含まれていること。

| テスト | 確かめること |
|---|---|
| `apps/server/tests/integration/reactions-access.test.ts` | 権限の行列(本人・承認済み・承認待ち・未フォロー・非公開・双方向のブロック・未ログイン・存在しない利用者/日付・削除済み)× 全エンドポイントで、拒否が存在しない日記の 404 と同一。関係の変化の直後に拒否。関係の終了後の書き手が拒否され、再承認で許可 |
| `apps/server/tests/integration/reactions-storage.test.ts` | 平文の列に利用者 ID・本文・未読がない。日時型の列がない。`unread` 0/1 で暗号文の長さが同じ。同じ人の日記ごとの `author_tag` が異なる。暗号文を別の日記へ移すと復号に失敗 |
| `apps/server/tests/integration/likes.test.ts` / `comments.test.ts` | 付け外し(冪等・同時)、本人は 409、投稿の検証、投稿順、ページ分け、削除の権限 |
| `apps/server/tests/integration/reactions-blocks.test.ts` | B と F の間のブロック(両方向)で互いの反応とアバターが見えない。本人には見える |
| `apps/server/tests/integration/reactions-unread.test.ts` | 未読の付与、本人の返信は対象外、既読化、外す・削除で消える、本人以外の応答が既読化の前後で同じ |
| `apps/server/tests/integration/account-delete.test.ts` / `export.test.ts` / `log-safety.test.ts` / `rate-limit.test.ts` | 退会・日記の削除で残らない、エクスポートが変わらない、ログに対象・本文がない、回数制限の値 |

## 2. 手動の確認(3人の利用者)

利用者 A(公開)、B・F(A の承認済みフォロワー)、C(未フォロー)を用意し、A に日記を1件書く。

1. **いいね(US1)**: B で A の日記を開き「いいね」を押す → 押された状態になる。もう一度押す → 戻る。別のブラウザの B でも状態が同じ。
2. **コメント(US2)**: B でコメントを投稿 → 一覧に「(あなた)」付きで出る。注意書き(他のフォロワーにも見える、フォロー終了後は消せない)が投稿欄の前にある。`<script>alert(1)</script>` を投稿 → 文字として表示される。201文字 → 投稿できない。
3. **返信(US2-9、US2-10)**: A で同じ日記を開く → 「いいね」のボタンはない。B の「いいね」とコメントが見える。返信を投稿 → 投稿順の最後に出る。
4. **未読(US6)**: B が A の別の日記にコメント → A の共通メニューの「新しい反応」に印。「新しい反応」画面にその日記が出る。開いて戻る → 一覧から消え、印も消える。A 自身の返信では印は付かない。
5. **F からの見え方(US5-5、US5-6)**: F で開く → B の反応が見える。F が B をブロック → F から B の反応が消え、A には残っている。
6. **閲覧できない日記(US3)**: C で A の日記の URL を直接開く → 存在しない日記と同じ表示。開発者ツールから `PUT /api/v1/users/<A>/diaries/<日付>/like` を送る → 404。存在しない日付への同じ要求と、本文・ヘッダーが同じ。
7. **関係の終了(US7)**: B がフォローを解除 → A と F に B の反応が残る。B からは 404。B が再申請し A が承認 → B は再び自分のコメントを削除できる。
8. **削除・退会(US4、FR-011、FR-012)**: A が B のコメントを削除(確認あり)。A が日記を削除 → DB の `diary_likes`・`diary_comments` にその日記の行が 0 件。B が退会 → B が付けた行が 0 件。
9. **回数制限(FR-018)**: 同じ利用者で 11 回続けてコメントを投稿 → 11 回目で「操作が多すぎます」。入力は残る。
10. **360px・キーボード**: 幅 360px で反応の欄に横スクロールがない。Tab だけで「いいね」・投稿・削除・「新しい反応」へ移動・操作できる。

## 3. データの確認

```bash
npm run verify:encryption   # コメント本文の平文が DB のどの列にもないこと
```

`psql` で `\d diary_likes`・`\d diary_comments` を見て、日時型の列がないこと、利用者 ID の列がないことを確かめる。

## 4. 計測(ADR-0013 の実装結果に記録)

本人の日記に反応 10,000 件(うち未読を数件)を作り、`GET /api/v1/me/reactions/unread?limit=1` の応答時間を5回計測する。目標は 500 ms 以内(見積もり。research.md §7)。
