// 019: ID に加えて、登録済みのメールアドレスでもパスキーでログインする(spec.md、research.md §3〜§5)
import { asc } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE } from '../../src/auth/session.ts';
import { internals } from '../../src/auth/webauthn.ts';
import { passkeys, rateLimits } from '../../src/platform/db/schema.ts';
import { buildTestContext, lastOtp, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createPasskeyUser, loginWithPassword, stepUp } from '../helpers/flows.ts';
import { SoftwareAuthenticator } from '../helpers/software-authenticator.ts';

// 回数制限の時間枠の境界をまたがないよう、時刻を固定する
const NOW = new Date('2026-12-08T00:00:10Z');
const ctx = buildTestContext({ now: () => NOW });

let lastIp = 0;
/** 回数制限の対象でないテストでは、試行ごとに別の IP を使う */
const freshIp = () => `198.51.100.${(lastIp += 1)}`;

beforeEach(async () => {
  await resetDb();
  ctx.outbox.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(closeDb);

async function login(identifier: string, authenticator: SoftwareAuthenticator, ip = freshIp()) {
  const client = ctx.client();
  const headers = { 'x-test-ip': ip };
  const opts = await client.request('POST', '/api/v1/auth/login/options', { headers });
  const { challengeId, options } = (await opts.json()) as { challengeId: string; options: { challenge: string } };
  const res = await client.request('POST', '/api/v1/auth/login/verify', {
    headers,
    json: { identifier, challengeId, credential: authenticator.get(options) },
  });
  return { client, res };
}

const statusOf = async (identifier: string, authenticator: SoftwareAuthenticator) =>
  (await login(identifier, authenticator)).res.status;

const handleOf = async (client: TestClient) => ((await (await client.get('/api/v1/me')).json()) as { handle: string }).handle;

const passkeyUsage = () =>
  ctx.deps.db
    .select({ id: passkeys.id, signCount: passkeys.signCount, lastUsedAt: passkeys.lastUsedAt })
    .from(passkeys)
    .orderBy(asc(passkeys.id));

/**
 * 失敗する試行を1回行い、どの失敗にも共通の条件を確かめて、応答を返す(FR-005、FR-006、SC-003、SC-004):
 * 401、セッションなし、署名の検証がちょうど1回、パスキーの利用の記録なし
 */
async function failure(identifier: string, authenticator: SoftwareAuthenticator) {
  const before = await passkeyUsage();
  const verify = vi.spyOn(internals, 'verifyAuthenticationResponse');
  verify.mockClear();
  const { client, res } = await login(identifier, authenticator);
  expect(res.status).toBe(401);
  expect(res.headers.getSetCookie().join()).not.toContain(SESSION_COOKIE);
  expect(client.cookies.has(SESSION_COOKIE)).toBe(false);
  expect(verify).toHaveBeenCalledTimes(1);
  verify.mockRestore();
  expect(await passkeyUsage()).toEqual(before);
  return { headers: [...res.headers], body: await res.json() };
}

/** どの失敗も、基準(未登録の ID)と状態・本文・ヘッダーが同じであることを確かめる */
async function expectSameFailures(authenticator: SoftwareAuthenticator, attempts: [string, SoftwareAuthenticator][]) {
  const base = await failure('nobody', authenticator);
  for (const [identifier, key] of attempts) expect(await failure(identifier, key)).toEqual(base);
}

describe('passkey login with an email address', () => {
  // US1-1
  it('signs in with the registered email address and passkey', async () => {
    const { authenticator } = await createPasskeyUser(ctx, 'alice');
    const { client, res } = await login('alice@example.com', authenticator);
    expect(res.status).toBe(204);
    expect(await handleOf(client)).toBe('alice');
  });

  // US1-2
  it('ignores letter case and surrounding spaces of the address', async () => {
    const { authenticator } = await createPasskeyUser(ctx, 'alice');
    const { client, res } = await login(' Alice@Example.COM ', authenticator);
    expect(res.status).toBe(204);
    expect(await handleOf(client)).toBe('alice');
  });

  // US1-3、US1-4、FR-009: createPasskeyUser はパスワードを持たない利用者を作る
  it('signs in a passkey-only user on a new device without a one-time password or any mail', async () => {
    const { authenticator } = await createPasskeyUser(ctx, 'alice');
    const { client, res } = await login('alice@example.com', authenticator);
    expect(res.status).toBe(204);
    expect((await client.get('/api/v1/me')).status).toBe(200);
    expect(ctx.outbox).toHaveLength(0);
  });

  it('records the use of the passkey on success', async () => {
    const { authenticator } = await createPasskeyUser(ctx, 'alice');
    const [before] = await passkeyUsage();
    expect(before?.lastUsedAt).toBeNull();
    expect(await statusOf('alice@example.com', authenticator)).toBe(204);
    const [after] = await passkeyUsage();
    expect(after?.signCount).toBeGreaterThan(before?.signCount ?? Infinity);
    expect(after?.lastUsedAt).toEqual(NOW);
  });
});

describe('failures of passkey login', () => {
  // US1-5
  it('signs in neither account when the address and the passkey belong to different users', async () => {
    const alice = await createPasskeyUser(ctx, 'alice');
    const bobby = await createPasskeyUser(ctx, 'bobby');
    await expectSameFailures(alice.authenticator, [
      ['alice@example.com', bobby.authenticator],
      ['bobby@example.com', alice.authenticator],
    ]);
  });

  // US1-6、US2-3、US3-2、SC-005: 形式の誤りも 422 ではなく同じ 401
  it('answers unknown identifiers and malformed input the same way', async () => {
    const { authenticator } = await createPasskeyUser(ctx, 'alice');
    await expectSameFailures(authenticator, [
      ['unknown@example.com', authenticator],
      ['a@@b', authenticator],
      ['abc!', authenticator],
    ]);
  });

  it('answers a wrong signature the same way', async () => {
    const { authenticator } = await createPasskeyUser(ctx, 'alice');
    // 同じ credential の id を持つが、秘密鍵が違う認証器
    const forged = new SoftwareAuthenticator();
    forged.create({ challenge: 'x', rp: {}, user: { id: 'x' } });
    const [registeredKey] = authenticator.credentials;
    const [forgedKey] = forged.credentials;
    if (!registeredKey || !forgedKey) throw new Error('認証情報がありません');
    forgedKey.id = registeredKey.id;
    forgedKey.counter = 100;
    await expectSameFailures(authenticator, [['alice@example.com', forged]]);
  });

  // US1-7、FR-003
  it('does not match a new address before it is verified, and still matches the old one', async () => {
    const { client, authenticator } = await createPasskeyUser(ctx, 'alice');
    await stepUp(client, authenticator);
    expect((await client.post('/api/v1/me/email-change/start', { email: 'new@example.com' })).status).toBe(202);
    expect(lastOtp(ctx.outbox, 'new@example.com')).toHaveLength(8);
    await expectSameFailures(authenticator, [['new@example.com', authenticator]]);
    expect(await statusOf('alice@example.com', authenticator)).toBe(204);
  });

  // Edge Cases: 退会したアカウントのパスキーは残らないため、別のアカウントのパスキーで試す
  it('does not match the address of a deleted account', async () => {
    const alice = await createPasskeyUser(ctx, 'alice');
    const bobby = await createPasskeyUser(ctx, 'bobby');
    await stepUp(alice.client, alice.authenticator);
    expect((await alice.client.delete('/api/v1/me')).status).toBe(204);
    await expectSameFailures(bobby.authenticator, [['alice@example.com', bobby.authenticator]]);
  });

  // US1-8、FR-004、Edge Cases
  it('rejects an address shared by two accounts until only one of them uses it', async () => {
    const alice = await createPasskeyUser(ctx, 'alice', { email: 'taro@example.com' });
    const bobby = await createPasskeyUser(ctx, 'bobby', { email: 'Taro@Example.com' });
    await expectSameFailures(alice.authenticator, [
      ['taro@example.com', alice.authenticator],
      ['Taro@Example.com', bobby.authenticator],
    ]);
    expect(await statusOf('alice', alice.authenticator)).toBe(204);

    await stepUp(bobby.client, bobby.authenticator);
    expect((await bobby.client.delete('/api/v1/me')).status).toBe(204);
    const { client, res } = await login('taro@example.com', alice.authenticator);
    expect(res.status).toBe(204);
    expect(await handleOf(client)).toBe('alice');
  });

  // contracts/auth-api.md: 長すぎる値は、登録の有無と関係しない不正な要求(parseJson の検証は 422)
  it('rejects an identifier longer than 1024 characters as an invalid request', async () => {
    const { authenticator } = await createPasskeyUser(ctx, 'alice');
    expect(await statusOf(`${'a'.repeat(1013)}@example.com`, authenticator)).toBe(422);
    expect(await statusOf(`${'a'.repeat(1012)}@example.com`, authenticator)).toBe(401);
  });
});

// FR-008、ADR-0018: 制限は IP 単位で、識別子をキーに含めない
describe('rate limit of passkey login', () => {
  it('keys the limit on the IP only', async () => {
    const { authenticator } = await createPasskeyUser(ctx, 'alice');
    expect(await statusOf('alice@example.com', authenticator)).toBe(204);
    // bucket は「名前:秒:キーの HMAC」
    const names = (await ctx.deps.db.select({ bucket: rateLimits.bucket }).from(rateLimits)).map((row) => row.bucket.split(':')[0]);
    expect(names).not.toContain('login-ip-handle');
    expect(names).toContain('login-passkey-ip');
  });

  it('does not share the limit with password login', async () => {
    const { authenticator } = await createPasskeyUser(ctx, 'alice');
    const ip = freshIp();
    for (let i = 0; i < 5; i += 1) await loginWithPassword(ctx, 'alice', 'wrong horse battery staple', { ip });
    expect((await loginWithPassword(ctx, 'alice', 'wrong horse battery staple', { ip })).res.status).toBe(429);
    expect((await login('alice', authenticator, ip)).res.status).toBe(204);
  });
});
