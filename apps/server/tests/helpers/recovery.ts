// 復旧のコードの要求を送り、メールの送信の処理が終わるまで待つ(056)
// 本番の処理は応答を返した後に非同期でメールを送るため、固定の待ち時間ではなく、結果が出るまで待つ。
// 判断に使うのは件数だけで、メールの宛先・本文、ログの中身はエラーに含めない。
import { vi } from 'vitest';
import type { TestClient, TestContext } from './app.ts';

/** 待つ上限の既定(ms)。testTimeout より短くし、待ちすぎる前に原因の分かるエラーにする */
export const DEFAULT_MAIL_WAIT_TIMEOUT_MS = 5_000;
const POLL_INTERVAL_MS = 5;
const MAIL_FAILED_EVENT = 'recovery-mail-failed';

function countMailFailures(logs: string[]): number {
  let count = 0;
  for (const line of logs) {
    try {
      if ((JSON.parse(line) as { event?: unknown }).event === MAIL_FAILED_EVENT) count += 1;
    } catch {
      // JSON でない行は数えない
    }
  }
  return count;
}

export async function requestRecoveryCode(
  ctx: TestContext,
  client: TestClient,
  handle: string,
  options: { ip?: string; expectMail?: boolean; timeoutMs?: number } = {},
): Promise<Response> {
  const { ip = '203.0.113.1', expectMail = true, timeoutMs = DEFAULT_MAIL_WAIT_TIMEOUT_MS } = options;
  // 件数は要求を送る前に控える(C1)
  const mailsBefore = ctx.outbox.length;
  const failuresBefore = countMailFailures(ctx.logs);
  const res = await client.request('POST', '/api/v1/auth/recovery/start', {
    json: { handle },
    headers: { 'x-test-ip': ip },
  });
  // 202 以外(429 など)や存在しない ID では、送信は始まらないので待たない(C2)
  if (res.status !== 202 || !expectMail) return res;
  try {
    await vi.waitFor(
      () => {
        if (ctx.outbox.length > mailsBefore) return;
        if (countMailFailures(ctx.logs) > failuresBefore) return;
        throw new Error('waiting');
      },
      { timeout: timeoutMs, interval: POLL_INTERVAL_MS },
    );
  } catch {
    throw new Error(`復旧のメールの送信が ${timeoutMs}ms 以内に終わりませんでした`);
  }
  if (ctx.outbox.length <= mailsBefore) {
    throw new Error(`復旧のメールの送信に失敗しました（${MAIL_FAILED_EVENT}）`);
  }
  return res;
}
