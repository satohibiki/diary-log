// 035 FR-020、plan T8・T9: 表紙の飾りは暗号文だけで保存し、他人の行へ写せない
import { and, eq, sql } from 'drizzle-orm';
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

const rowOf = async (userId: string, side: 'front' | 'back' = 'front') =>
  (await deps.db.select().from(coverDecorations).where(and(eq(coverDecorations.userId, userId), eq(coverDecorations.side, side))))[0];

describe('cover repository', () => {
  it('stores one encrypted row without plaintext', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await saveCover(deps, alice.id, 'front', sample);
    const row = await rowOf(alice.id);
    expect(row).toBeDefined();
    const raw = row?.contentEnc ?? Buffer.alloc(0);
    for (const secret of ['2027年の日記ひみつ', '🌸', '"kind"', '"x":0.5', 'decorations']) {
      expect(raw.includes(Buffer.from(secret)), secret).toBe(false);
    }
  });

  it('loads the same values in the same order', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await saveCover(deps, alice.id, 'front', sample);
    expect(await loadCover(deps, alice.id, 'front')).toEqual(sample);
  });

  it('returns [] when nothing is saved, and deletes the row on 0 decorations', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    expect(await loadCover(deps, alice.id, 'front')).toEqual([]);
    await saveCover(deps, alice.id, 'front', sample);
    await saveCover(deps, alice.id, 'front', []);
    expect(await rowOf(alice.id)).toBeUndefined();
    expect(await loadCover(deps, alice.id, 'front')).toEqual([]);
  });

  it('keeps the later save, in a single row', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await saveCover(deps, alice.id, 'front', sample);
    const later = sample.slice(1);
    await saveCover(deps, alice.id, 'front', later);
    expect(await loadCover(deps, alice.id, 'front')).toEqual(later);
    expect(await deps.db.select().from(coverDecorations)).toHaveLength(1);
  });

  it('fails to load a ciphertext copied from another user (AAD)', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const bob = await createUser(ctx, { handle: 'bobby' });
    await saveCover(deps, alice.id, 'front', sample);
    const row = await rowOf(alice.id);
    await deps.db.insert(coverDecorations).values({ userId: bob.id, side: 'front', contentEnc: row?.contentEnc ?? Buffer.alloc(0), keyVersion: row?.keyVersion ?? 1 });
    await expect(loadCover(deps, bob.id, 'front')).rejects.toThrow();
  });

  it.each([
    ['broken JSON', 'not json'],
    ['unknown key', JSON.stringify({ decorations: [], extra: 1 })],
    ['rule violation', JSON.stringify({ decorations: [{ kind: 'text', text: 'ひみつの文字', x: 2, y: 0.5, size: 0.1 }] })],
    ['unknown decoration key', JSON.stringify({ decorations: [{ kind: 'text', text: 'ひみつの文字', x: 0.5, y: 0.5, size: 0.1, z: 1 }] })],
  ])('fails on a decryptable but invalid payload (%s) without leaking the content', async (_name, payload) => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const sealed = deps.cipher.encrypt(Buffer.from(payload), `cover.decorations:${alice.id}`);
    await deps.db.insert(coverDecorations).values({ userId: alice.id, side: 'front', contentEnc: sealed.ciphertext, keyVersion: sealed.keyVersion });
    const error = await loadCover(deps, alice.id, 'front').then(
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
    await saveCover(deps, alice.id, 'front', sample);
    await saveCover(deps, bob.id, 'front', sample.slice(1));
    await saveCover(deps, carol.id, 'front', sample.slice(0, 1));
    const covers = await deps.db.transaction((tx) =>
      coversFor(deps, tx, sql`${users.id} <> ${bob.id}`, [alice.id, bob.id, carol.id], 'front'),
    );
    expect([...covers.keys()].sort()).toEqual([alice.id, carol.id].sort());
    expect(covers.get(alice.id)).toEqual(sample);
    expect(covers.get(carol.id)).toEqual(sample.slice(0, 1));
    expect(await deps.db.transaction((tx) => coversFor(deps, tx, sql`true`, [], 'front'))).toEqual(new Map());
  });
});

// 038 FR-003・FR-012: 面ごとに別の行・別の AAD で保存する
describe('cover repository: back side (038)', () => {
  it('stores the back cover as its own encrypted row without plaintext', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await saveCover(deps, alice.id, 'back', sample);
    const row = await rowOf(alice.id, 'back');
    expect(row?.side).toBe('back');
    const raw = row?.contentEnc ?? Buffer.alloc(0);
    for (const secret of ['2027年の日記ひみつ', '🌸', '"kind"', 'decorations']) {
      expect(raw.includes(Buffer.from(secret)), secret).toBe(false);
    }
    expect(await rowOf(alice.id, 'front')).toBeUndefined();
  });

  it('loads each side separately, with the same values and order', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await saveCover(deps, alice.id, 'front', sample);
    await saveCover(deps, alice.id, 'back', sample.slice(1));
    expect(await loadCover(deps, alice.id, 'front')).toEqual(sample);
    expect(await loadCover(deps, alice.id, 'back')).toEqual(sample.slice(1));
  });

  it('deletes only the row of the saved side on 0 decorations', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    await saveCover(deps, alice.id, 'front', sample);
    await saveCover(deps, alice.id, 'back', sample);
    await saveCover(deps, alice.id, 'back', []);
    expect(await rowOf(alice.id, 'back')).toBeUndefined();
    expect(await loadCover(deps, alice.id, 'front')).toEqual(sample);
    await saveCover(deps, alice.id, 'back', sample);
    await saveCover(deps, alice.id, 'front', []);
    expect(await rowOf(alice.id, 'front')).toBeUndefined();
    expect(await loadCover(deps, alice.id, 'back')).toEqual(sample);
  });

  it('fails to load a front ciphertext copied into the back row, or into another user back row (AAD)', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const bob = await createUser(ctx, { handle: 'bobby' });
    await saveCover(deps, alice.id, 'front', sample);
    await saveCover(deps, alice.id, 'back', sample);
    const front = await rowOf(alice.id, 'front');
    const back = await rowOf(alice.id, 'back');
    const copy = { contentEnc: front?.contentEnc ?? Buffer.alloc(0), keyVersion: front?.keyVersion ?? 1 };
    await deps.db.update(coverDecorations).set(copy).where(and(eq(coverDecorations.userId, alice.id), eq(coverDecorations.side, 'back')));
    await expect(loadCover(deps, alice.id, 'back')).rejects.toThrow();
    await deps.db.insert(coverDecorations).values({ userId: bob.id, side: 'back', contentEnc: back?.contentEnc ?? Buffer.alloc(0), keyVersion: back?.keyVersion ?? 1 });
    await expect(loadCover(deps, bob.id, 'back')).rejects.toThrow();
  });

  it('fails on an invalid back payload without leaking the content', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const sealed = deps.cipher.encrypt(Buffer.from(JSON.stringify({ decorations: [{ kind: 'text', text: 'ひみつの文字', x: 2, y: 0.5, size: 0.1 }] })), `cover.back.decorations:${alice.id}`);
    await deps.db.insert(coverDecorations).values({ userId: alice.id, side: 'back', contentEnc: sealed.ciphertext, keyVersion: sealed.keyVersion });
    const error = await loadCover(deps, alice.id, 'back').then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(error?.message).not.toContain('ひみつ');
    expect(error?.message).toBe('保存されている裏表紙の飾りが不正です');
  });

  it('coversFor reads only the rows of the given side', async () => {
    const alice = await createUser(ctx, { handle: 'alice' });
    const bob = await createUser(ctx, { handle: 'bobby' });
    await saveCover(deps, alice.id, 'front', sample);
    await saveCover(deps, bob.id, 'back', sample.slice(1));
    const front = await deps.db.transaction((tx) => coversFor(deps, tx, sql`true`, [alice.id, bob.id], 'front'));
    const back = await deps.db.transaction((tx) => coversFor(deps, tx, sql`true`, [alice.id, bob.id], 'back'));
    expect([...front.keys()]).toEqual([alice.id]);
    expect([...back.keys()]).toEqual([bob.id]);
    expect(back.get(bob.id)).toEqual(sample.slice(1));
  });
});
