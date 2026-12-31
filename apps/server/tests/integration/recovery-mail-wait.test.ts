// 056: 復旧のコードの要求の送信を待つ補助(helpers/recovery.ts)の振る舞いを確かめる
// 条件ごとに別の ctx を使う(残った送信が別のテストの outbox に入らないようにする)
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext, lastOtp } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { registerUser } from '../helpers/flows.ts';
import { requestRecoveryCode } from '../helpers/recovery.ts';

beforeEach(resetDb);
afterAll(closeDb);

/** エラーの文言に、宛先のメールアドレスと 8 桁の数字を含めない(C5) */
function expectNoSecrets(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  expect(message).not.toContain('@example.com');
  expect(message).not.toMatch(/\d{8}/);
}

describe('requestRecoveryCode', () => {
  it('returns only after a delayed mail reaches the outbox (C1)', async () => {
    const ctx = buildTestContext({ mailDelayMs: 100 });
    await registerUser(ctx, 'alice');
    ctx.outbox.length = 0;
    const res = await requestRecoveryCode(ctx, ctx.client(), 'alice');
    expect(res.status).toBe(202);
    expect(ctx.outbox).toHaveLength(1);
    expect(lastOtp(ctx.outbox)).toMatch(/^\d{8}$/);
  });

  it('fails clearly when the mail could not be sent (C3, C5)', async () => {
    const setup = buildTestContext();
    await registerUser(setup, 'alice');
    const ctx = buildTestContext({ failMail: true });
    const error = await requestRecoveryCode(ctx, ctx.client(), 'alice').then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('復旧のメールの送信に失敗しました');
    expectNoSecrets(error);
    expect(ctx.outbox).toHaveLength(0);
  });

  it('gives up at the time limit, before the test timeout (C4, C5)', async () => {
    const setup = buildTestContext();
    await registerUser(setup, 'alice');
    const ctx = buildTestContext({ mailDelayMs: 1000 });
    const started = Date.now();
    const error = await requestRecoveryCode(ctx, ctx.client(), 'alice', { timeoutMs: 100 }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('100ms 以内に終わりませんでした');
    expectNoSecrets(error);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('returns at once when no mail is sent: unknown ID, or a 429 (C2)', async () => {
    const ctx = buildTestContext({ mailDelayMs: 1000 });
    await registerUser(ctx, 'alice');
    ctx.outbox.length = 0;

    const unknown = await requestRecoveryCode(ctx, ctx.client(), 'nobody', { expectMail: false });
    expect(unknown.status).toBe(202);
    expect(ctx.outbox).toHaveLength(0);

    const client = ctx.client();
    for (let i = 0; i < 3; i += 1) expect((await requestRecoveryCode(ctx, client, 'alice')).status).toBe(202);
    const before = ctx.outbox.length;
    const started = Date.now();
    const limited = await requestRecoveryCode(ctx, client, 'alice');
    expect(limited.status).toBe(429);
    expect(Date.now() - started).toBeLessThan(500);
    expect(ctx.outbox).toHaveLength(before);
  });
});
