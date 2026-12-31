# Contract: 復旧のコードの要求の送信を待つ共通の補助

**Feature**: `056-fix-flaky-recovery-test` | 置き場所: `apps/server/tests/helpers/recovery.ts`（テスト専用。本番のコードから import しない）

この補助は、テストのための内部の約束ごとである。アプリの外部の API（`POST /api/v1/auth/recovery/start` の要求と応答）は変えない（FR-008）。

## 形

```ts
requestRecoveryCode(
  ctx: TestContext,          // buildTestContext の戻り値（outbox・logs を読む）
  client: TestClient,
  handle: string,
  options?: {
    ip?: string;             // 既定 '203.0.113.1'（x-test-ip ヘッダー。今の requestCode と同じ）
    expectMail?: boolean;    // その ID が存在し、送信が始まるはずか。既定 true。存在しない ID では false
    timeoutMs?: number;      // 待つ上限。既定 5_000（research.md §3）。変えるのは上限のテストだけ
  },
): Promise<Response>         // 要求の応答（202 / 429 など）をそのまま返す
```

`buildTestContext` には、次の引数を足す（テスト用の送信先だけに効く）。

```ts
buildTestContext({ ..., mailDelayMs?: number })  // 既定 0。送信先が outbox に入れる（または failMail で失敗する）前に待つ時間
```

## 約束ごと

| # | 条件 | 振る舞い |
|---|---|---|
| C1 | 応答が 202 で `expectMail` が true | 要求の前の outbox の件数と `recovery-mail-failed` のログの行数を控え、どちらかが 1 増えるまで待つ。outbox が増えたら応答を返す |
| C2 | 応答が 202 以外（429 など）、または `expectMail` が false | 待たずに、すぐに応答を返す（送信は始まらない。research.md §0） |
| C3 | C1 で `recovery-mail-failed` のログが増えた | `復旧のメールの送信に失敗しました（recovery-mail-failed）` のエラーを投げる。成功として扱わない |
| C4 | C1 で上限の時間内にどちらも増えない | `復旧のメールの送信が {timeoutMs}ms 以内に終わりませんでした` のエラーを投げる（`vi.waitFor` の上限。`testTimeout` より先に出る） |
| C5 | すべてのエラー | 文言に、メールアドレス・ワンタイムパスワード・outbox の本文・ログの行をそのまま含めない。含めてよいのは、件数・上限の時間・イベント名だけ（FR-012） |
| C6 | 呼び出し方 | 1 つの `ctx` に対して、同時に 2 つ以上呼ばない（数えて判断するため。テストのファイルは直列で、各テストは `await` で順に呼ぶので満たす） |

## 使う箇所（FR-005）

| ファイル | 箇所 | 置き換え |
|---|---|---|
| `apps/server/tests/integration/recovery.test.ts` | `requestCode`・`flush`、`verified()` とすべてのテスト | `requestCode` を補助の呼び出しにし、`flush` を削除する。`'nobody'` の要求だけ `expectMail: false` |
| `apps/server/tests/integration/log-safety.test.ts` | `never writes diary content, ...` の `recovery/start` と直後の 20ms 待ち | 補助の呼び出し 1 行にする。同じファイルのほかの 20ms 待ち（ログの出力を待つ箇所）は変えない（FR-013） |

## 変えないこと

- `apps/server/src/` のすべて（`routes.ts` の `void (async () => ...)()`、`mail.ts`、`logger.ts`）
- `lastOtp` の振る舞いとエラーの文言
- 各テストの手順・期待値（状態コード・件数・宛先・件名）
