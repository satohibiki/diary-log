// 016: 401 の type の契約(contracts/auth-failure.md §1)。Web はこの type でログイン切れと誤入力を区別する(ADR-0017)
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createSessionStore } from '../../src/auth/session.ts';
import { users } from '../../src/platform/db/schema.ts';
import { buildTestContext, lastOtp, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createPasskeyUser, DEFAULT_PASSWORD, registerUser, stepUpWithPassword } from '../helpers/flows.ts';
import { SoftwareAuthenticator } from '../helpers/software-authenticator.ts';

const ctx = buildTestContext();
beforeEach(async () => {
  await resetDb();
  ctx.outbox.length = 0;
});
afterAll(closeDb);

const WRONG_PASSWORD = 'wrong horse battery staple';
const NEW_PASSWORD = 'a brand new passphrase 2026';

async function expectProblem(res: Response, type: 'authentication-failed' | 'unauthorized') {
  expect(res.status).toBe(401);
  expect(await res.json()).toMatchObject({ type });
}

const storedUser = async (userId: string) => {
  const [row] = await ctx.deps.db.select().from(users).where(eq(users.id, userId));
  if (!row) throw new Error('利用者がありません');
  return row;
};

/** 本人確認を済ませ、新しいアドレスに OTP を送った状態にする */
async function startEmailChange(client: TestClient) {
  await stepUpWithPassword(client);
  expect((await client.post('/api/v1/me/email-change/start', { email: 'new@example.com' })).status).toBe(202);
  const code = lastOtp(ctx.outbox, 'new@example.com');
  return { code, wrongCode: code === '00000000' ? '11111111' : '00000000' };
}

const options = async (client: TestClient, path: string) => {
  const res = await client.post(path);
  expect(res.status).toBe(200);
  return (await res.json()) as { challengeId: string; options: { challenge: string; rp: { id?: string }; user: { id: string } } };
};

describe('wrong credentials in a signed-in session', () => {
  // FR-001、FR-010: 誤入力は authentication-failed で、操作は実行されず、セッションは有効なまま
  it('answers authentication-failed without changing anything or ending the session', async () => {
    const { client, userId } = await registerUser(ctx, 'alice', 'old@example.com');
    const { wrongCode } = await startEmailChange(client);
    const before = await storedUser(userId);

    await expectProblem(await client.post('/api/v1/auth/step-up/password', { password: WRONG_PASSWORD }), 'authentication-failed');
    await expectProblem(await client.post('/api/v1/me/email-change/verify', { code: wrongCode }), 'authentication-failed');
    await expectProblem(
      await client.put('/api/v1/me/password', { currentPassword: WRONG_PASSWORD, newPassword: NEW_PASSWORD }),
      'authentication-failed',
    );

    const after = await storedUser(userId);
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(after.emailLookup).toEqual(before.emailLookup);
    expect((await client.get('/api/v1/me')).status).toBe(200);
  });

  // Edge Cases: 存在しない・期限切れのチャレンジも、同じ type になる
  it('answers authentication-failed for an unknown passkey challenge', async () => {
    const { client, authenticator } = await createPasskeyUser(ctx, 'bobby');
    const stepUp = await options(client, '/api/v1/auth/step-up/options');
    await expectProblem(
      await client.post('/api/v1/auth/step-up/verify', { challengeId: randomUUID(), credential: authenticator.get(stepUp.options) }),
      'authentication-failed',
    );
    const registration = new SoftwareAuthenticator().create({ challenge: 'x', rp: {}, user: { id: 'x' } });
    await expectProblem(
      await client.post('/api/v1/me/passkeys/finish', { challengeId: randomUUID(), credential: registration }),
      'authentication-failed',
    );
    expect((await client.get('/api/v1/me')).status).toBe(200);
  });

  // US4-1: このアカウントに登録されていないパスキーでの本人確認
  it("answers authentication-failed for another user's passkey", async () => {
    const alice = await createPasskeyUser(ctx, 'alice');
    const bobby = await createPasskeyUser(ctx, 'bobby');
    const stepUp = await options(alice.client, '/api/v1/auth/step-up/options');
    await expectProblem(
      await alice.client.post('/api/v1/auth/step-up/verify', {
        challengeId: stepUp.challengeId,
        credential: bobby.authenticator.get(stepUp.options),
      }),
      'authentication-failed',
    );
    expect((await alice.client.get('/api/v1/me')).status).toBe(200);
  });
});

// FR-006、US5-2: セッションが無効なら、正しい入力でも unauthorized になる
describe('right credentials without a valid session', () => {
  it('answers unauthorized after the sessions are revoked', async () => {
    const { client, userId } = await registerUser(ctx, 'alice', 'old@example.com');
    const { code } = await startEmailChange(client);
    await createSessionStore(ctx.deps).revokeAllForUser(userId);

    await expectProblem(await client.post('/api/v1/auth/step-up/password', { password: DEFAULT_PASSWORD }), 'unauthorized');
    await expectProblem(await client.post('/api/v1/me/email-change/verify', { code }), 'unauthorized');
    await expectProblem(
      await client.put('/api/v1/me/password', { currentPassword: DEFAULT_PASSWORD, newPassword: NEW_PASSWORD }),
      'unauthorized',
    );
  });

  it('answers unauthorized for the passkey checks after the sessions are revoked', async () => {
    const { client, authenticator, user } = await createPasskeyUser(ctx, 'bobby');
    const stepUp = await options(client, '/api/v1/auth/step-up/options');
    await createSessionStore(ctx.deps).revokeAllForUser(user.id);

    await expectProblem(
      await client.post('/api/v1/auth/step-up/verify', {
        challengeId: stepUp.challengeId,
        credential: authenticator.get(stepUp.options),
      }),
      'unauthorized',
    );
    const registration = new SoftwareAuthenticator().create({ challenge: 'x', rp: {}, user: { id: 'x' } });
    await expectProblem(
      await client.post('/api/v1/me/passkeys/finish', { challengeId: randomUUID(), credential: registration }),
      'unauthorized',
    );
  });

  it('answers unauthorized without a session cookie', async () => {
    await expectProblem(await ctx.client().post('/api/v1/auth/step-up/password', { password: DEFAULT_PASSWORD }), 'unauthorized');
  });
});
