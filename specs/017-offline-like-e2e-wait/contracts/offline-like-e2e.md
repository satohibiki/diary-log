# Contract: オフライン「いいね」の E2E が依存する画面の状態

アプリは**変更しない**。この文書は、`e2e/diary-reactions.spec.ts` の US1-6 のテストが依存する既存の画面の振る舞いと、テストの手順を固定する。

## 1. 依存する画面の振る舞い(既存)

| 要素 | 振る舞い | 実装の場所 |
|---|---|---|
| 反応の欄 | 日記の表示後に `GET /api/v1/users/:handle/diaries/:date/likes` と `.../comments` を読み込む。終わるまで「いいね」のボタンはない。失敗時は「反応を読み込めませんでした」(alert)と「再読み込み」 | `apps/web/src/features/reactions/ReactionsPanel.tsx` |
| 「いいね」のボタン | 名前は「いいね」、押下状態は `aria-pressed`。送信中は `disabled` | `apps/web/src/features/reactions/LikeButton.tsx` |
| 「いいね」の失敗の通知 | ボタンと同じ `.like-button` の中に `<p role="alert">`。表示は変えない(楽観的な更新なし) | 同上 |
| オフラインでの通知の文言 | 「インターネットに接続できません。接続を確認してから、もう一度お試しください」 | `apps/web/src/lib/api-client.ts` の `NETWORK_ERROR_TITLE` |

これらが変わった場合はテストが失敗し、変更に気づける(期待値を緩めて合わせない)。

## 2. テストの手順(修正後)

| # | 手順 | 確かめること | 要件 |
|---|---|---|---|
| 1 | フォロワーが日記の閲覧画面を開く | 本文「みんなに みせる にっき」が見える(既存) | — |
| 2 | **オフラインにする前に** | 「いいね」のボタンが `aria-pressed="false"` で見え、有効(`toBeEnabled`) | FR-001 |
| 3 | `context.setOffline(true)` | — | — |
| 4 | 「いいね」のボタンを押す | — | — |
| 5 | 押した後 | 押したボタンを含む `.like-button` の中の `role="alert"` が、通信の失敗の文言と完全に一致する | FR-002、FR-006 |
| 6 | 押した後 | 「いいね」のボタンは `aria-pressed="false"` のまま | FR-002 |
| 7 | 後始末 | `setOffline(false)`、`finally` でフォロワーのコンテキストを閉じる(既存) | Edge Cases |

## 3. 禁止事項(FR-003、FR-005、SC-004)

- `waitForTimeout` などの固定時間の待機、`test.setTimeout`・`{ timeout }` による制限時間の延長、`retries`、`test.skip`・`test.fixme`・`test.fail`、プロジェクトの除外(`testIgnore`・`grepInvert` を含む)を使わない。
- `apps/`・`packages/`・`playwright.config.ts` を変更しない。
- 通信を止める・遅らせる `page.route` を、このテストに常設しない(FR-004 の再現はコミットしない一時的なテストで行う)。
