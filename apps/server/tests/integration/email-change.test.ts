import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { users } from '../../src/platform/db/schema.ts';
import { emailLookupOf } from '../../src/profile/email-lookup.ts';
import { buildTestContext, lastOtp } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { registerUser, stepUpWithPassword } from '../helpers/flows.ts';
import { makeImage } from '../helpers/images.ts';

const ctx = buildTestContext();
beforeEach(async () => {
  await resetDb();
  ctx.outbox.length = 0;
});
afterAll(closeDb);

const stored = async (userId: string) => {
  const [row] = await ctx.deps.db.select().from(users).where(eq(users.id, userId));
  if (!row) throw new Error('利用者がありません');
  return row;
};
const lookupOf = (email: string) => emailLookupOf(ctx.deps.secrets, email);

describe('email change', () => {
  it('requires a step-up', async () => {
    const { client } = await registerUser(ctx, 'alice');
    const res = await client.post('/api/v1/me/email-change/start', { email: 'new@example.com' });
    expect(res.status).toBe(403);
  });

  // 004 FR-017: パスワードで本人確認でき、変更前と変更後の両方に通知する
  it('changes the email after a password check, and notifies both the old and the new address', async () => {
    const { client } = await registerUser(ctx, 'alice', 'old@example.com');
    await stepUpWithPassword(client);
    const start = await client.post('/api/v1/me/email-change/start', { email: 'new@example.com' });
    expect(start.status).toBe(202);
    expect(ctx.outbox.at(-1)?.to).toBe('new@example.com');
    const verify = await client.post('/api/v1/me/email-change/verify', { code: lastOtp(ctx.outbox, 'new@example.com') });
    expect(verify.status).toBe(204);
    expect(await (await client.get('/api/v1/me')).json()).toMatchObject({ email: 'new@example.com' });
    const notices = ctx.outbox.filter((m) => m.subject.includes('メールアドレスが変更'));
    expect(notices.map((m) => m.to).sort()).toEqual(['new@example.com', 'old@example.com']);
  });

  it('rejects a wrong code without changing the email', async () => {
    const { client } = await registerUser(ctx, 'alice', 'old@example.com');
    await stepUpWithPassword(client);
    await client.post('/api/v1/me/email-change/start', { email: 'new@example.com' });
    const code = lastOtp(ctx.outbox, 'new@example.com');
    const res = await client.post('/api/v1/me/email-change/verify', { code: code === '00000000' ? '11111111' : '00000000' });
    expect(res.status).toBe(401);
    expect(await (await client.get('/api/v1/me')).json()).toMatchObject({ email: 'old@example.com' });
  });

  // 015 FR-004、US1-6: 照合の値は、確認を終えた時にだけ新しいアドレスのものになる
  it('moves the email lookup value to the new address only after the code is confirmed', async () => {
    const { client, userId } = await registerUser(ctx, 'alice', 'old@example.com');
    await stepUpWithPassword(client);
    await client.post('/api/v1/me/email-change/start', { email: 'New@Example.com' });
    expect((await stored(userId)).emailLookup).toEqual(lookupOf('old@example.com'));
    const code = lastOtp(ctx.outbox, 'New@Example.com');
    await client.post('/api/v1/me/email-change/verify', { code: code === '00000000' ? '11111111' : '00000000' });
    expect((await stored(userId)).emailLookup).toEqual(lookupOf('old@example.com'));
    expect((await client.post('/api/v1/me/email-change/verify', { code })).status).toBe(204);
    expect((await stored(userId)).emailLookup).toEqual(lookupOf('new@example.com'));
  });

  // data-model.md の不変条件: 暗号文を作り直しても、アドレスが同じなら照合の値は変わらない
  it('keeps the email lookup value when an avatar change re-encrypts the email', async () => {
    const { client, userId } = await registerUser(ctx, 'alice', 'old@example.com');
    const before = await stored(userId);
    const form = new FormData();
    form.set('image', new Blob([new Uint8Array(await makeImage('png'))], { type: 'image/png' }), 'avatar');
    expect((await client.putForm('/api/v1/me/avatar', form)).status).toBe(204);
    const after = await stored(userId);
    expect(after.emailEnc).not.toEqual(before.emailEnc);
    expect(after.emailLookup).toEqual(lookupOf('old@example.com'));
  });
});
