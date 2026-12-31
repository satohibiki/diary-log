// 004 FR-009: 復旧では、新しいパスワードの設定か新しいパスキーの登録を選べる。パスキーの登録のみを前提にした
// テストは書き換えた(ID の有無が分からないこと、OTP の条件の期待は変えない)
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DEVICE_COOKIE } from '../../src/auth/trusted-device.ts';
import { trustedDevices } from '../../src/platform/db/schema.ts';
import { buildTestContext, lastOtp, type TestClient, type TestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { loginWithPassword, registerUser } from '../helpers/flows.ts';
import { requestRecoveryCode } from '../helpers/recovery.ts';
import { SoftwareAuthenticator } from '../helpers/software-authenticator.ts';

let clock = new Date('2026-11-07T00:00:00Z');
afterAll(closeDb);

type Options = { challengeId: string; options: { challenge: string; rp: { id?: string }; user: { id: string } } };
const NEW_PASSWORD = 'a brand new passphrase 2026';

// 応答の後に非同期で送るメールが outbox に入るまで待つ(056)
async function requestCode(ctx: TestContext, client: TestClient, handle: string, ip = '203.0.113.1') {
  return requestRecoveryCode(ctx, client, handle, { ip });
}

/** 別の端末で OTP を確かめ、復旧のセッションにする */
async function verified(ctx: TestContext) {
  const alice = await registerUser(ctx, 'alice');
  ctx.outbox.length = 0;
  const client = ctx.client();
  await requestCode(ctx, client, 'alice');
  const verify = await client.post('/api/v1/auth/recovery/verify', { handle: 'alice', code: lastOtp(ctx.outbox) });
  expect(verify.status).toBe(204);
  expect(await verify.text()).toBe('');
  return { alice, client };
}

describe.each([
  { name: 'mail sent at once', mailDelayMs: 0 },
  { name: 'mail delayed', mailDelayMs: 100 },
])('recovery ($name)', ({ mailDelayMs }) => {
  const ctx = buildTestContext({ now: () => clock, mailDelayMs });
  beforeEach(async () => {
    await resetDb();
    ctx.outbox.length = 0;
    clock = new Date('2026-11-07T00:00:00Z');
  });

    it('answers the same way whether or not the ID exists', async () => {
      await registerUser(ctx, 'alice');
      ctx.outbox.length = 0;
      // 存在しない ID を先に要求し、その後で存在する ID のメールを待つ。存在しない ID に誤ってメールが送られれば、
      // 先に始まった送信が outbox に入っているため、件数の期待で見つかる(056)
      const unknown = await requestRecoveryCode(ctx, ctx.client(), 'nobody', { expectMail: false });
      const known = await requestCode(ctx, ctx.client(), 'alice');
      expect(known.status).toBe(202);
      expect(unknown.status).toBe(202);
      expect(await known.text()).toBe(await unknown.text());
      expect(ctx.outbox).toHaveLength(1);
      expect(ctx.outbox[0]?.to).toBe('alice@example.com');
    });

    it('restores access with a new password, revokes other sessions and devices, trusts this one, and notifies', async () => {
      const { alice, client } = await verified(ctx);
      // 復旧中のセッションでは絵日記やアカウントにアクセスできない
      expect((await client.get('/api/v1/me')).status).toBe(401);
      const res = await client.post('/api/v1/auth/recovery/password', { password: NEW_PASSWORD });
      expect(res.status).toBe(204);
      expect((await client.get('/api/v1/me')).status).toBe(200);
      expect((await alice.client.get('/api/v1/me')).status).toBe(401);
      expect(ctx.outbox.at(-1)?.subject).toContain('復旧');
      const devices = await ctx.deps.db.select().from(trustedDevices);
      expect(devices).toHaveLength(1);
      expect(devices[0]?.tokenHash.equals(ctx.deps.secrets.hashToken(client.cookies.get(DEVICE_COOKIE) ?? ''))).toBe(true);
      await client.post('/api/v1/auth/logout');
      expect((await loginWithPassword(ctx, 'alice', NEW_PASSWORD, { client })).res.status).toBe(204);
    });

    it('rejects a new password that breaks the rules, and a call without the recovery session', async () => {
      const { client } = await verified(ctx);
      const res = await client.post('/api/v1/auth/recovery/password', { password: 'short' });
      expect(res.status).toBe(422);
      const { client: signedIn } = await registerUser(ctx, 'bobby');
      expect((await signedIn.post('/api/v1/auth/recovery/password', { password: NEW_PASSWORD })).status).toBe(401);
    });

    it('can still restore access with a new passkey', async () => {
      const { alice, client } = await verified(ctx);
      const opts = await client.post('/api/v1/auth/recovery/passkey/options');
      expect(opts.status).toBe(200);
      const { challengeId, options } = (await opts.json()) as Options;
      const finish = await client.post('/api/v1/auth/recovery/finish', {
        challengeId,
        credential: new SoftwareAuthenticator().create(options),
      });
      expect(finish.status).toBe(204);
      expect((await client.get('/api/v1/me')).status).toBe(200);
      expect((await alice.client.get('/api/v1/me')).status).toBe(401);
      expect(ctx.outbox.at(-1)?.subject).toContain('復旧');
      expect(await ctx.deps.db.select().from(trustedDevices)).toHaveLength(1);
    });

    it('rejects wrong, expired, and reused codes', async () => {
      await registerUser(ctx, 'alice');
      ctx.outbox.length = 0;
      const client = ctx.client();
      await requestCode(ctx, client, 'alice');
      const code = lastOtp(ctx.outbox);
      const wrong = code === '00000000' ? '11111111' : '00000000';
      expect((await client.post('/api/v1/auth/recovery/verify', { handle: 'alice', code: wrong })).status).toBe(401);
      expect((await client.post('/api/v1/auth/recovery/verify', { handle: 'alice', code })).status).toBe(204);
      expect((await ctx.client().post('/api/v1/auth/recovery/verify', { handle: 'alice', code })).status).toBe(401);

      await requestCode(ctx, client, 'alice');
      const later = lastOtp(ctx.outbox);
      clock = new Date(clock.getTime() + 10 * 60 * 1000 + 1000);
      expect((await client.post('/api/v1/auth/recovery/verify', { handle: 'alice', code: later })).status).toBe(401);
    });

    it('invalidates codes after 5 failed attempts', async () => {
      await registerUser(ctx, 'alice');
      ctx.outbox.length = 0;
      const client = ctx.client();
      await requestCode(ctx, client, 'alice');
      const code = lastOtp(ctx.outbox);
      const wrong = code === '00000000' ? '11111111' : '00000000';
      for (let i = 0; i < 5; i += 1) await client.post('/api/v1/auth/recovery/verify', { handle: 'alice', code: wrong });
      expect((await client.post('/api/v1/auth/recovery/verify', { handle: 'alice', code })).status).toBe(401);
    });

    it('keeps up to 3 codes valid, so a stranger cannot invalidate the owner’s code by resending', async () => {
      await registerUser(ctx, 'alice');
      ctx.outbox.length = 0;
      await requestCode(ctx, ctx.client(), 'alice');
      const ownersCode = lastOtp(ctx.outbox);
      await requestCode(ctx, ctx.client(), 'alice');
      await requestCode(ctx, ctx.client(), 'alice');
      expect((await ctx.client().post('/api/v1/auth/recovery/verify', { handle: 'alice', code: ownersCode })).status).toBe(204);
    });

    it('drops the oldest code when a fourth is issued', async () => {
      await registerUser(ctx, 'alice');
      ctx.outbox.length = 0;
      await requestCode(ctx, ctx.client(), 'alice');
      const oldest = lastOtp(ctx.outbox);
      for (let i = 0; i < 3; i += 1) {
        clock = new Date(clock.getTime() + 1000);
        await requestCode(ctx, ctx.client(), 'alice', `198.51.100.${i + 10}`);
      }
      expect((await ctx.client().post('/api/v1/auth/recovery/verify', { handle: 'alice', code: oldest })).status).toBe(401);
    });

    it('limits sending per IP and ID', async () => {
      await registerUser(ctx, 'alice');
      const client = ctx.client();
      for (let i = 0; i < 3; i += 1) expect((await requestCode(ctx, client, 'alice')).status).toBe(202);
      expect((await requestCode(ctx, client, 'alice')).status).toBe(429);
    });
});
