// 015: ID に加えて、登録済みのメールアドレスとパスワードでログインする(spec.md、research.md §3〜§7)
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword, internals } from '../../src/auth/password.ts';
import { DEVICE_COOKIE } from '../../src/auth/trusted-device.ts';
import { users } from '../../src/platform/db/schema.ts';
import { buildTestContext, lastOtp, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createPasskeyUser, DEFAULT_PASSWORD, loginWithPassword, registerUser, stepUpWithPassword } from '../helpers/flows.ts';
import { createUser } from '../helpers/users.ts';

// 回数制限の時間枠の境界をまたがないよう、時刻を固定する
const ctx = buildTestContext({ now: () => new Date('2026-12-07T00:00:10Z') });
const WRONG = 'wrong horse battery staple';

let lastIp = 0;
/** 回数制限の対象でないテストでは、要求ごとに別の IP を使う */
const freshIp = () => `198.51.100.${(lastIp += 1)}`;

beforeEach(async () => {
  await resetDb();
  ctx.outbox.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(closeDb);

const attempt = (identifier: string, password = DEFAULT_PASSWORD, deviceToken?: string) =>
  loginWithPassword(ctx, identifier, password, { ip: freshIp(), ...(deviceToken ? { deviceToken } : {}) });

const statusOf = async (identifier: string, password = DEFAULT_PASSWORD) => (await attempt(identifier, password)).res.status;

const handleOf = async (client: TestClient) => ((await (await client.get('/api/v1/me')).json()) as { handle: string }).handle;

async function registered(handle: string, email: string) {
  const user = await registerUser(ctx, handle, email);
  const deviceToken = user.client.cookies.get(DEVICE_COOKIE);
  if (!deviceToken) throw new Error('確認済みの端末の Cookie がありません');
  ctx.outbox.length = 0;
  return { ...user, deviceToken };
}

/** 登録の API の回数制限を使わずに、パスワードを持つ利用者を作る */
async function withPassword(handle: string, email: string) {
  const user = await createUser(ctx, { handle, email });
  await ctx.deps.db
    .update(users)
    .set({ passwordHash: await hashPassword(DEFAULT_PASSWORD), passwordChangedAt: new Date() })
    .where(eq(users.id, user.id));
  return user;
}

async function deleteAccount(client: TestClient) {
  await stepUpWithPassword(client);
  expect((await client.delete('/api/v1/me')).status).toBe(204);
}

async function changeEmail(client: TestClient, email: string) {
  await stepUpWithPassword(client);
  expect((await client.post('/api/v1/me/email-change/start', { email })).status).toBe(202);
  expect((await client.post('/api/v1/me/email-change/verify', { code: lastOtp(ctx.outbox, email) })).status).toBe(204);
}

const responseOf = async (res: Response) => ({
  status: res.status,
  body: await res.text(),
  headers: [...res.headers].filter(([name]) => name !== 'x-request-id'),
});

describe('login with an email address', () => {
  it('signs in to the same account as the ID does, on a trusted device', async () => {
    const { deviceToken } = await registered('alice', 'alice@example.com');
    const byEmail = await attempt('alice@example.com', DEFAULT_PASSWORD, deviceToken);
    expect(byEmail.res.status).toBe(204);
    expect(await handleOf(byEmail.client)).toBe('alice');
    expect(ctx.outbox).toHaveLength(0);
  });

  it.each(['ALICE@Example.COM', '  alice@example.com  '])('ignores letter case and surrounding spaces: %j', async (identifier) => {
    const { deviceToken } = await registered('alice', 'Alice@example.com');
    expect((await attempt(identifier, DEFAULT_PASSWORD, deviceToken)).res.status).toBe(204);
  });

  it('asks a new device for a one-time password sent to the registered spelling of the address', async () => {
    await registered('alice', 'Alice@Example.com');
    const { client, res } = await attempt(' alice@EXAMPLE.com ');
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ next: 'verify-device' });
    expect(ctx.outbox.at(-1)?.to).toBe('Alice@Example.com');
    expect((await client.get('/api/v1/me')).status).toBe(401);
    const verify = await client.post('/api/v1/auth/login/device/verify', { code: lastOtp(ctx.outbox, 'Alice@Example.com') });
    expect(verify.status).toBe(204);
    expect(await handleOf(client)).toBe('alice');
  });

  // FR-005、FR-011、SC-003、SC-005a
  it('gives every failure the same response after the same work', async () => {
    const alice = await registered('alice', 'alice@example.com');
    await stepUpWithPassword(alice.client);
    await alice.client.post('/api/v1/me/email-change/start', { email: 'pending@example.com' });
    await createPasskeyUser(ctx, 'passkey');
    await withPassword('carol', 'shared@example.com');
    await withPassword('david', 'shared@example.com');
    await withPassword('erin', 'case@example.com');
    await withPassword('frank', 'Case@Example.COM');
    const gone = await registered('grace', 'gone@example.com');
    await deleteAccount(gone.client);

    const derive = vi.spyOn(internals, 'derive');
    const cases: [string, string, string][] = [
      ['wrong password', 'alice@example.com', WRONG],
      ['unknown address', 'nobody@example.com', DEFAULT_PASSWORD],
      ['unconfirmed new address', 'pending@example.com', DEFAULT_PASSWORD],
      ['passkey-only account', 'passkey@example.com', DEFAULT_PASSWORD],
      ['address shared by two accounts', 'shared@example.com', DEFAULT_PASSWORD],
      ['addresses differing only in case', 'case@example.com', DEFAULT_PASSWORD],
      ['deleted account', 'gone@example.com', DEFAULT_PASSWORD],
      ['malformed address', 'a@', DEFAULT_PASSWORD],
      ['unknown ID', 'nobody', DEFAULT_PASSWORD],
      ['ID with a wrong password', 'alice', WRONG],
    ];
    const responses = [];
    for (const [name, identifier, password] of cases) {
      derive.mockClear();
      const { res } = await attempt(identifier, password);
      expect(derive, name).toHaveBeenCalledTimes(1);
      responses.push({ name, ...(await responseOf(res)) });
    }
    const [first] = responses;
    expect(first?.status).toBe(401);
    expect(first?.headers.map(([name]) => name)).not.toContain('set-cookie');
    for (const response of responses) expect(response).toEqual({ ...first, name: response.name });
  });

  it('still lets accounts that share an address sign in with their ID', async () => {
    await withPassword('carol', 'shared@example.com');
    await withPassword('david', 'Shared@example.com');
    expect(await statusOf('carol')).toBe(202);
    expect(await statusOf('david')).toBe(202);
  });

  it('counts the accounts that share an address at the time of the attempt', async () => {
    const carol = await registered('carol', 'shared@example.com');
    const david = await registered('david', 'shared@example.com');
    expect(await statusOf('shared@example.com')).toBe(401);
    await deleteAccount(david.client);
    expect(await statusOf('shared@example.com')).toBe(202);

    const erin = await registered('erin', 'erin@example.com');
    await changeEmail(erin.client, 'Shared@Example.com');
    expect(await statusOf('shared@example.com')).toBe(401);
    await changeEmail(carol.client, 'carol@example.com');
    const { client, res } = await attempt('shared@example.com');
    expect(res.status).toBe(202);
    await client.post('/api/v1/auth/login/device/verify', { code: lastOtp(ctx.outbox, 'Shared@Example.com') });
    expect(await handleOf(client)).toBe('erin');
  });

  it('follows a confirmed email change', async () => {
    const alice = await registered('alice', 'old@example.com');
    await changeEmail(alice.client, 'new@example.com');
    expect(await statusOf('new@example.com')).toBe(202);
    expect(await statusOf('old@example.com')).toBe(401);
  });

  // research.md §7: 補完の前の行は、メールアドレスでは一致しない
  it('does not match a row without a lookup value, while its ID still works', async () => {
    await withPassword('alice', 'alice@example.com');
    await ctx.deps.db.update(users).set({ emailLookup: null });
    expect(await statusOf('alice@example.com')).toBe(401);
    expect(await statusOf('alice')).toBe(202);
  });

  // contracts/auth-api.md: 長すぎる値は、登録の有無と関係しない不正な要求(parseJson の検証は 422)
  it('rejects an identifier longer than 1024 characters as an invalid request', async () => {
    expect(await statusOf(`${'a'.repeat(1013)}@example.com`)).toBe(422);
    expect(await statusOf(`${'a'.repeat(1012)}@example.com`)).toBe(401);
  });
});

// FR-006、ADR-0016: 制限は IP 単位。識別子の使い分けで回数を増やせず、回数から登録の有無も分からない
describe('rate limit of password login', () => {
  const from = (ip: string, identifier: string, password = WRONG) => loginWithPassword(ctx, identifier, password, { ip });
  const statuses = async (ip: string, identifiers: string[]) => {
    const results = [];
    for (const identifier of identifiers) results.push((await from(ip, identifier)).res.status);
    return results;
  };

  it('counts the ID, the address, and its spellings together', async () => {
    await registered('alice', 'alice@example.com');
    expect(await statuses('203.0.113.9', ['alice', 'alice@example.com', 'ALICE', 'Alice@Example.com', ' alice '])).toEqual(
      [401, 401, 401, 401, 401],
    );
    expect((await from('203.0.113.9', 'alice@example.com', DEFAULT_PASSWORD)).res.status).toBe(429);
    expect((await from('203.0.113.50', 'alice@example.com', DEFAULT_PASSWORD)).res.status).toBe(202);
  });

  it('counts different identifiers together', async () => {
    await registered('alice', 'alice@example.com');
    await statuses('203.0.113.9', ['bobby', 'carol', 'david@example.com', 'erin@example.com', 'frank']);
    expect((await from('203.0.113.9', 'alice', DEFAULT_PASSWORD)).res.status).toBe(429);
    expect((await from('203.0.113.50', 'alice', DEFAULT_PASSWORD)).res.status).toBe(202);
  });

  it.each([
    ['the address of that ID', 'alice@example.com'],
    ['the address of another account', 'bobby@example.com'],
    ['an unregistered address', 'nobody@example.com'],
  ])('answers 429 at the same attempt when the ID alternates with %s', async (_, address) => {
    await withPassword('alice', 'alice@example.com');
    await withPassword('bobby', 'bobby@example.com');
    const identifiers = ['alice', address, 'alice', address, 'alice', address];
    expect(await statuses('203.0.113.9', identifiers)).toEqual([401, 401, 401, 401, 401, 429]);
  });
});
