// 011 US3・FR-004・FR-005・FR-007・FR-018: 「いいね」・コメントのすべてのエンドポイントの権限の行列
// 拒否は、存在しない日記への応答と区別できない 404 で、判定の順序は 認証 → 回数制限 → 入力の検証 → 閲覧判定
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestContext, ORIGIN, type TestClient } from '../helpers/app.ts';
import { closeDb, resetDb } from '../helpers/db.ts';
import { createDiary } from '../helpers/diaries.ts';
import { block, createUser, follow, loginAs, type TestUser } from '../helpers/users.ts';

// 回数制限のウィンドウを固定するため、時刻は固定する
const ctx = buildTestContext({ now: () => new Date('2027-01-01T00:00:00Z') });
beforeEach(resetDb);
afterAll(closeDb);

const DATE = '2026-12-01';

type Actors = {
  alice: TestUser;
  a: TestClient;
  /** 承認済みのフォロワー(閲覧できる) */
  bobby: TestUser;
  b: TestClient;
};

/** A(公開)が日記を持ち、B が承認済みフォロワー */
async function setup(): Promise<Actors> {
  const alice = await createUser(ctx, { handle: 'alice', visibility: 'public' });
  const bobby = await createUser(ctx, { handle: 'bobby' });
  await follow(ctx, bobby, alice);
  const a = await loginAs(ctx, alice);
  await createDiary(a, DATE, 'ひみつの にっき');
  return { alice, a, bobby, b: await loginAs(ctx, bobby) };
}

type Probe = { name: string; send: (client: TestClient, handle: string, date: string) => Promise<Response> };
const base = (handle: string, date: string) => `/api/v1/users/${handle}/diaries/${date}`;
const randomId = () => randomUUID();

const PROBES: Probe[] = [
  { name: 'GET likes', send: (c, h, d) => c.get(`${base(h, d)}/likes`) },
  { name: 'PUT like', send: (c, h, d) => c.put(`${base(h, d)}/like`, { liked: true }) },
  { name: 'GET comments', send: (c, h, d) => c.get(`${base(h, d)}/comments`) },
  { name: 'POST comments', send: (c, h, d) => c.post(`${base(h, d)}/comments`, { body: 'こんにちは' }) },
  { name: 'DELETE comment', send: (c, h, d) => c.delete(`${base(h, d)}/comments/${randomId()}`) },
  { name: 'GET avatar', send: (c, h, d) => c.get(`${base(h, d)}/reactions/${randomId()}/avatar`) },
];

/** 応答を比べるための形(状態コード・本文・ヘッダー。時刻の `date` は除く) */
async function shape(res: Response) {
  const headers = [...res.headers.entries()].filter(([k]) => k !== 'date').sort(([x], [y]) => x.localeCompare(y));
  return { status: res.status, body: await res.text(), headers };
}

/** 閲覧できない閲覧者の応答が、存在しない日記などへの応答と同一であることを確かめる */
async function expectIndistinguishable(viewer: TestClient, probe: Probe) {
  const denied = await shape(await probe.send(viewer, 'alice', DATE));
  expect(denied.status).toBe(404);
  expect(JSON.parse(denied.body)).toEqual({ type: 'not-found', title: '見つかりません', status: 404 });
  const baselines = {
    'missing date': [await probe.send(viewer, 'alice', '2026-01-01')],
    'missing user': [await probe.send(viewer, 'nobody', DATE)],
    'invalid handle': [await probe.send(viewer, 'AL!CE', DATE)],
    'invalid date': [await probe.send(viewer, 'alice', '2026-13-45'), await probe.send(viewer, 'alice', 'not-a-date')],
  };
  for (const [name, responses] of Object.entries(baselines)) {
    for (const res of responses) {
      expect(await shape(res), `${probe.name}: ${name}`).toEqual(denied);
    }
  }
}

describe('reaction endpoints deny viewers who cannot view the diary (US3-1〜3、FR-005)', () => {
  it('C: not following', async () => {
    await setup();
    const c = await loginAs(ctx, await createUser(ctx, { handle: 'carol' }));
    for (const probe of PROBES) await expectIndistinguishable(c, probe);
  });

  it("C': pending follow request", async () => {
    const { alice } = await setup();
    const carol = await createUser(ctx, { handle: 'carol' });
    await follow(ctx, carol, alice, 'pending');
    const c = await loginAs(ctx, carol);
    for (const probe of PROBES) await expectIndistinguishable(c, probe);
  });

  it('an approved follower of a private owner (D)', async () => {
    const { alice } = await setup();
    const dave = await createUser(ctx, { handle: 'dave', visibility: 'private' });
    await follow(ctx, alice, dave);
    await createDiary(await loginAs(ctx, dave), DATE, 'ひこうかい');
    const a = await loginAs(ctx, alice);
    // 日付と利用者の違いだけを比べるため、D の日記に対して同じ形の応答を比べる
    for (const probe of PROBES) {
      const denied = await shape(await probe.send(a, 'dave', DATE));
      const missing = await shape(await probe.send(a, 'nobody', DATE));
      expect(denied.status).toBe(404);
      expect(denied).toEqual(missing);
    }
  });

  it('E: blocked by the owner, and E2: blocking the owner', async () => {
    const { alice } = await setup();
    const eve = await createUser(ctx, { handle: 'evelyn' });
    const eve2 = await createUser(ctx, { handle: 'eveeve' });
    await follow(ctx, eve, alice);
    await follow(ctx, eve2, alice);
    await block(ctx, alice, eve);
    await block(ctx, eve2, alice);
    for (const user of [eve, eve2]) {
      const client = await loginAs(ctx, user);
      for (const probe of PROBES) await expectIndistinguishable(client, probe);
    }
  });

  it('B after unfollowing (US3-6)', async () => {
    const { b } = await setup();
    expect((await b.get(`${base('alice', DATE)}/likes`)).status).not.toBe(404);
    expect((await b.delete('/api/v1/users/alice/follow')).status).toBe(204);
    for (const probe of PROBES) await expectIndistinguishable(b, probe);
  });

  it('B after being removed from the followers (US3-6)', async () => {
    const { a, b } = await setup();
    expect((await b.get(`${base('alice', DATE)}/likes`)).status).not.toBe(404);
    expect((await a.delete('/api/v1/me/followers/bobby')).status).toBe(204);
    for (const probe of PROBES) await expectIndistinguishable(b, probe);
  });

  it('a deleted diary', async () => {
    const { b, a } = await setup();
    expect((await a.delete(`/api/v1/me/diaries/${DATE}`)).status).toBe(204);
    for (const probe of PROBES) await expectIndistinguishable(b, probe);
  });
});

describe('unauthenticated requests (US3-4)', () => {
  it('get 401 without any diary or reaction information', async () => {
    await setup();
    const anonymous = ctx.client();
    for (const probe of PROBES) {
      const res = await probe.send(anonymous, 'alice', DATE);
      const text = await res.text();
      expect(res.status, probe.name).toBe(401);
      expect(JSON.parse(text)).toEqual({ type: 'unauthorized', title: 'ログインが必要です', status: 401 });
      expect(text).not.toContain('alice');
    }
    // 存在しない日記への未ログインの応答と同じ
    const missing = await shape(await PROBES[0]?.send(anonymous, 'nobody', DATE) as Response);
    expect(await shape(await PROBES[0]?.send(anonymous, 'alice', DATE) as Response)).toEqual(missing);
  });

  it('get 401 with a session that is not fully authenticated', async () => {
    await setup();
    const recovery = await loginAs(ctx, await createUser(ctx, { handle: 'zed' }), 'recovery');
    for (const probe of PROBES) expect((await probe.send(recovery, 'alice', DATE)).status, probe.name).toBe(401);
  });
});

describe('changes in relationships take effect on the next request (US3-5、FR-007、SC-005)', () => {
  const probes = [PROBES[0], PROBES[1], PROBES[2], PROBES[3]] as Probe[];
  const allDenied = async (b: TestClient) => {
    for (const probe of probes) expect((await probe.send(b, 'alice', DATE)).status, probe.name).toBe(404);
  };
  // 閲覧できる間の確認用: 拒否ではなく(判定を通って)以降の処理に進む
  const allPass = async (b: TestClient) => {
    for (const probe of probes) expect((await probe.send(b, 'alice', DATE)).status, probe.name).not.toBe(404);
  };

  it('owner switches to private', async () => {
    const { a, b } = await setup();
    await allPass(b);
    expect((await a.patch('/api/v1/me', { visibility: 'private' })).status).toBe(200);
    await allDenied(b);
    // 本人は非公開でも操作できる(判定を通る)
    expect((await a.get(`${base('alice', DATE)}/likes`)).status).not.toBe(404);
  });

  it('owner removes the follower', async () => {
    const { a, b } = await setup();
    await allPass(b);
    expect((await a.delete('/api/v1/me/followers/bobby')).status).toBe(204);
    await allDenied(b);
  });

  it('owner blocks the follower', async () => {
    const { a, b } = await setup();
    await allPass(b);
    expect((await a.put('/api/v1/me/blocks/bobby')).status).toBe(204);
    await allDenied(b);
  });

  it('the follower unfollows', async () => {
    const { b } = await setup();
    await allPass(b);
    expect((await b.delete('/api/v1/users/alice/follow')).status).toBe(204);
    await allDenied(b);
  });

  it('the follower blocks the owner', async () => {
    const { b } = await setup();
    await allPass(b);
    expect((await b.put('/api/v1/me/blocks/alice')).status).toBe(204);
    await allDenied(b);
  });
});

describe('order of checks: authentication → rate limit → validation → viewing (research.md §2)', () => {
  const invalidBodies: [string, unknown][] = [
    ['empty', { body: '' }],
    ['whitespace only', { body: '   ' }],
    ['too long', { body: 'あ'.repeat(201) }],
    ['control character', { body: 'a\u0000b' }],
    ['wrong type', { body: 1 }],
    ['extra key', { body: 'a', extra: 1 }],
  ];

  it('an invalid comment gets the same 422 whether or not the diary is viewable', async () => {
    const { b } = await setup();
    for (const [index, [name, body]] of invalidBodies.entries()) {
      // 回数制限(1分に10回)に達しないよう、本文ごとに別の利用者で確かめる
      const carol = await loginAs(ctx, await createUser(ctx, { handle: `carol${String(index)}` }));
      const allowed = await shape(await b.post(`${base('alice', DATE)}/comments`, body));
      expect(allowed.status, name).toBe(422);
      for (const [handle, date] of [['alice', DATE], ['nobody', DATE], ['alice', 'not-a-date'], ['AL!CE', DATE]] as const) {
        expect(await shape(await carol.post(`${base(handle, date)}/comments`, body)), `${name} ${handle} ${date}`).toEqual(allowed);
      }
    }
  });

  it('an invalid like body gets the same 422 whether or not the diary is viewable', async () => {
    const { b } = await setup();
    const carol = await loginAs(ctx, await createUser(ctx, { handle: 'carol' }));
    for (const body of [{}, { liked: 'true' }, { liked: 1 }, { liked: true, extra: 1 }]) {
      const allowed = await shape(await b.put(`${base('alice', DATE)}/like`, body));
      expect(allowed.status).toBe(422);
      expect(JSON.parse(allowed.body)).toMatchObject({ errors: [{ field: 'liked', code: 'invalid' }] });
      expect(await shape(await carol.put(`${base('nobody', DATE)}/like`, body))).toEqual(allowed);
      expect(await shape(await carol.put(`${base('alice', DATE)}/like`, body))).toEqual(allowed);
    }
  });

  it('a user over the like limit gets 429 even for a diary they cannot view', async () => {
    await setup();
    const carol = await loginAs(ctx, await createUser(ctx, { handle: 'carol' }));
    for (let i = 0; i < 30; i += 1) expect((await carol.put(`${base('alice', DATE)}/like`, { liked: true })).status).toBe(404);
    expect((await carol.put(`${base('alice', DATE)}/like`, { liked: true })).status).toBe(429);
    expect((await carol.put(`${base('nobody', DATE)}/like`, { liked: true })).status).toBe(429);
  });

  it('a user over the comment limit gets 429 even for a diary they cannot view', async () => {
    await setup();
    const carol = await loginAs(ctx, await createUser(ctx, { handle: 'carol' }));
    for (let i = 0; i < 10; i += 1) expect((await carol.post(`${base('alice', DATE)}/comments`, { body: 'x' })).status).toBe(404);
    expect((await carol.post(`${base('alice', DATE)}/comments`, { body: 'x' })).status).toBe(429);
    expect((await carol.post(`${base('nobody', DATE)}/comments`, { body: 'x' })).status).toBe(429);
  });

  it('counts rejected requests, and limits each user separately', async () => {
    const { b } = await setup();
    const carol = await loginAs(ctx, await createUser(ctx, { handle: 'carol' }));
    for (let i = 0; i < 10; i += 1) await carol.post(`${base('alice', DATE)}/comments`, { body: '' });
    expect((await carol.post(`${base('alice', DATE)}/comments`, { body: '' })).status).toBe(429);
    // 別の利用者には影響しない
    expect((await b.post(`${base('alice', DATE)}/comments`, { body: '' })).status).toBe(422);
  });
});

describe('write guards', () => {
  const writes: [string, string, unknown][] = [
    ['PUT', 'like', { liked: true }],
    ['POST', 'comments', { body: 'こんにちは' }],
    ['DELETE', `comments/${randomUUID()}`, undefined],
  ];

  it('rejects a missing or foreign Origin with 403', async () => {
    const { b } = await setup();
    for (const [method, path, json] of writes) {
      for (const origin of [undefined, 'https://evil.example']) {
        const res = await b.request(method, `${base('alice', DATE)}/${path}`, {
          ...(json === undefined ? {} : { json }),
          headers: { origin: origin ?? '' },
        });
        // origin ヘッダーが空の文字列のときも、許可された配信元と一致しないため拒否される
        expect(res.status, `${method} ${path} ${origin ?? 'none'}`).toBe(403);
      }
    }
  });

  it('rejects a disallowed content type with 415', async () => {
    const { b } = await setup();
    for (const [method, path] of writes) {
      const res = await b.request(method, `${base('alice', DATE)}/${path}`, {
        headers: { origin: ORIGIN, 'content-type': 'text/plain' },
      });
      expect(res.status, `${method} ${path}`).toBe(415);
    }
  });
});

// US7: フォロー関係が終わった後も、それまでの反応は残る。書き手は閲覧・取り消し・削除できない(FR-013)
describe('after the relationship ends (US7、FR-013、SC-006)', () => {
  type Author = { nickname: string };
  type LikeResult = { items: { author: Author }[]; liked: boolean };
  type CommentResult = { items: { id: string; body: string; author: Author; canDelete: boolean }[] };

  async function reacted() {
    const w = await setup();
    const fiona = await createUser(ctx, { handle: 'fiona', nickname: 'フィオナ' });
    await follow(ctx, fiona, w.alice);
    const f = await loginAs(ctx, fiona);
    expect((await w.b.put(`${base('alice', DATE)}/like`, { liked: true })).status).toBe(200);
    const created = await w.b.post(`${base('alice', DATE)}/comments`, { body: 'のこる こめんと' });
    expect(created.status).toBe(201);
    const commentId = ((await created.json()) as { id: string }).id;
    return { ...w, f, fiona, commentId };
  }

  const likes = async (c: TestClient) => (await (await c.get(`${base('alice', DATE)}/likes`)).json()) as LikeResult;
  const comments = async (c: TestClient) => (await (await c.get(`${base('alice', DATE)}/comments`)).json()) as CommentResult;

  const endings: [string, (w: Awaited<ReturnType<typeof reacted>>) => Promise<unknown>][] = [
    ['the follower unfollows', (w) => w.b.delete('/api/v1/users/alice/follow')],
    ['the owner removes the follower', (w) => w.a.delete('/api/v1/me/followers/bobby')],
    ['the owner blocks the follower', (w) => w.a.put('/api/v1/me/blocks/bobby')],
  ];

  it.each(endings)('keeps the reactions for the owner and other followers when %s, and the writer can do nothing (US7-1、US7-2)', async (_name, end) => {
    const w = await reacted();
    await end(w);
    for (const viewer of [w.a, w.f]) {
      expect((await likes(viewer)).items.map((i) => i.author.nickname)).toEqual(['bobby']);
      expect((await comments(viewer)).items.map((i) => i.body)).toEqual(['のこる こめんと']);
    }
    // 書き手は、閲覧も、取り消しも、削除も、新しい操作もできない(どれも存在しない日記と同じ 404)
    expect((await w.b.get(`${base('alice', DATE)}/likes`)).status).toBe(404);
    expect((await w.b.get(`${base('alice', DATE)}/comments`)).status).toBe(404);
    expect((await w.b.put(`${base('alice', DATE)}/like`, { liked: false })).status).toBe(404);
    expect((await w.b.delete(`${base('alice', DATE)}/comments/${w.commentId}`)).status).toBe(404);
    expect((await w.b.post(`${base('alice', DATE)}/comments`, { body: 'もういちど' })).status).toBe(404);
    // 取り消そうとしても、反応は残る
    expect((await likes(w.a)).items).toHaveLength(1);
    expect((await comments(w.a)).items).toHaveLength(1);
  });

  it('lets the owner delete the comment of a writer who is no longer a follower (US7-3)', async () => {
    const w = await reacted();
    await w.a.put('/api/v1/me/blocks/bobby');
    const mine = (await comments(w.a)).items[0];
    expect(mine?.canDelete).toBe(true);
    expect((await w.a.delete(`${base('alice', DATE)}/comments/${w.commentId}`)).status).toBe(204);
    expect((await comments(w.f)).items).toEqual([]);
  });

  it('still shows the writer’s reactions to other followers when the owner blocks the writer, unless they block each other (US7-6)', async () => {
    const w = await reacted();
    await w.a.put('/api/v1/me/blocks/bobby');
    expect((await comments(w.f)).items.map((c) => c.body)).toEqual(['のこる こめんと']);
    expect((await likes(w.f)).items).toHaveLength(1);
  });

  it('lets the writer see, withdraw and delete their reactions again after the owner approves a new follow request (US7-5)', async () => {
    const w = await reacted();
    expect((await w.b.delete('/api/v1/users/alice/follow')).status).toBe(204);
    expect((await w.b.get(`${base('alice', DATE)}/likes`)).status).toBe(404);
    expect((await w.b.post('/api/v1/users/alice/follow')).status).toBeLessThan(300);
    expect((await w.b.get(`${base('alice', DATE)}/likes`)).status).toBe(404);
    expect((await w.a.post('/api/v1/me/followers/bobby/approve')).status).toBeLessThan(300);

    const mine = await likes(w.b);
    expect(mine.liked).toBe(true);
    expect((await comments(w.b)).items[0]?.canDelete).toBe(true);
    expect((await w.b.put(`${base('alice', DATE)}/like`, { liked: false })).status).toBe(200);
    expect((await w.b.delete(`${base('alice', DATE)}/comments/${w.commentId}`)).status).toBe(204);
    expect((await likes(w.a)).items).toEqual([]);
    expect((await comments(w.a)).items).toEqual([]);
  });

  it('keeps the reactions when the owner switches to private and back (FR-010、Edge Cases)', async () => {
    const w = await reacted();
    expect((await w.a.patch('/api/v1/me', { visibility: 'private' })).status).toBe(200);
    expect((await w.f.get(`${base('alice', DATE)}/likes`)).status).toBe(404);
    expect((await w.b.get(`${base('alice', DATE)}/comments`)).status).toBe(404);
    // 本人は非公開の間も見える
    expect((await comments(w.a)).items).toHaveLength(1);
    expect((await w.a.patch('/api/v1/me', { visibility: 'public' })).status).toBe(200);
    for (const viewer of [w.b, w.f]) {
      expect((await likes(viewer)).items.map((i) => i.author.nickname)).toEqual(['bobby']);
      expect((await comments(viewer)).items.map((c) => c.body)).toEqual(['のこる こめんと']);
    }
  });
});
