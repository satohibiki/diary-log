// 035 FR-020、plan T8・T9: 表紙の飾りは暗号文だけで保存し、他人の行へ写せない
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { CoverDecoration } from '@diary/shared';
import { coversFor, loadCover, saveCover } from '../../src/cover/repository.ts';
import { coverDecorations, users } from '../../src/platform/db/schema.ts';
import { buildTestContext } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createUser } from '../helpers/users.ts';

const ctx = buildTestContext();
const { deps } = ctx;

beforeEach(resetDb);
afterAll(closeDb);

const sample: CoverDecoration[] = [
  { kind: 'text', text: '2027年の日記ひみつ', x: 0.5, y: 0.3, size: 0.12 },
  { kind: 'emoji', text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
];

const rowOf = async (userId: string) =>
  (await deps.db.select().from(coverDecorations).where(eq(coverDecorations.userId, userId)))[0];

describe('cover repository', () => {
  it('stores one encrypted row without plaintext', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await saveCover(deps, alice.id, sample);
    const row = await rowOf(alice.id);
    expect(row).toBeDefined();
    const raw = row?.contentEnc ?? Buffer.alloc(0);
    for (const secret of ['2027年の日記ひみつ', '🌸', '"kind"', '"x":0.5', 'decorations']) {
      expect(raw.includes(Buffer.from(secret)), secret).toBe(false);
    }
  });

  it('loads the same values in the same order', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await saveCover(deps, alice.id, sample);
    expect(await loadCover(deps, alice.id)).toEqual(sample);
  });

  it('returns [] when nothing is saved, and deletes the row on 0 decorations', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    expect(await loadCover(deps, alice.id)).toEqual([]);
    await saveCover(deps, alice.id, sample);
    await saveCover(deps, alice.id, []);
    expect(await rowOf(alice.id)).toBeUndefined();
    expect(await loadCover(deps, alice.id)).toEqual([]);
  });

  it('keeps the later save, in a single row', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await saveCover(deps, alice.id, sample);
    const later = sample.slice(1);
    await saveCover(deps, alice.id, later);
    expect(await loadCover(deps, alice.id)).toEqual(later);
    expect(await deps.db.select().from(coverDecorations)).toHaveLength(1);
  });

  it('fails to load a ciphertext copied from another user (AAD)', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const bob = await createUser(ctx, { handle: 'bobby' });
    await saveCover(deps, alice.id, sample);
    const row = await rowOf(alice.id);
    await deps.db.insert(coverDecorations).values({ userId: bob.id, contentEnc: row?.contentEnc ?? Buffer.alloc(0), keyVersion: row?.keyVersion ?? 1 });
    await expect(loadCover(deps, bob.id)).rejects.toThrow();
  });

  it.each([
    ['broken JSON', 'not json'],
    ['unknown key', JSON.stringify({ decorations: [], extra: 1 })],
    ['rule violation', JSON.stringify({ decorations: [{ kind: 'text', text: 'ひみつの文字', x: 2, y: 0.5, size: 0.1 }] })],
    ['unknown decoration key', JSON.stringify({ decorations: [{ kind: 'text', text: 'ひみつの文字', x: 0.5, y: 0.5, size: 0.1, z: 1 }] })],
  ])('fails on a decryptable but invalid payload (%s) without leaking the content', async (_name, payload) => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const sealed = deps.cipher.encrypt(Buffer.from(payload), `cover.decorations:${alice.id}`);
    await deps.db.insert(coverDecorations).values({ userId: alice.id, contentEnc: sealed.ciphertext, keyVersion: sealed.keyVersion });
    const error = await loadCover(deps, alice.id).then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error?.message).not.toContain('ひみつ');
    expect(error?.message).toBe('保存されている表紙の飾りが不正です');
  });

  it('coversFor returns only the owners that satisfy the condition, as a Map', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const bob = await createUser(ctx, { handle: 'bobby' });
    const carol = await createUser(ctx, { handle: 'carol' });
    await saveCover(deps, alice.id, sample);
    await saveCover(deps, bob.id, sample.slice(1));
    await saveCover(deps, carol.id, sample.slice(0, 1));
    const covers = await deps.db.transaction((tx) =>
      coversFor(deps, tx, sql`${users.id} <> ${bob.id}`, [alice.id, bob.id, carol.id]),
    );
    expect([...covers.keys()].sort()).toEqual([alice.id, carol.id].sort());
    expect(covers.get(alice.id)).toEqual(sample);
    expect(covers.get(carol.id)).toEqual(sample.slice(0, 1));
    expect(await deps.db.transaction((tx) => coversFor(deps, tx, sql`true`, []))).toEqual(new Map());
  });
});
