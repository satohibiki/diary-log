import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { importDiaries } from '../src/features/profile/import.ts';
import { UserFacingError } from '../src/lib/errors.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const webp = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]);

function archive(manifest: unknown, images: Record<string, Uint8Array> = {}) {
  return new Blob([new Uint8Array(zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), ...images }))]);
}

const entry = (date: string) => ({ date, body: `${date} の日記`, weather: 'sunny', image: `images/${date}.webp` });

function stubServer(statusByDate: Record<string, number>) {
  const posted: FormData[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      const form = init.body as FormData;
      posted.push(form);
      const status = statusByDate[form.get('date') as string] ?? 201;
      const body =
        status === 201
          ? '{}'
          : JSON.stringify({ type: status === 409 ? 'diary-exists' : 'validation', title: status === 409 ? '既にあります' : '入力内容を確認してください', status });
      return Promise.resolve(
        new Response(body, {
          status,
          headers: { 'content-type': status === 201 ? 'application/json' : 'application/problem+json' },
        }),
      );
    }),
  );
  return posted;
}

describe('importDiaries', () => {
  it('creates each diary through the normal API and reports counts', async () => {
    const posted = stubServer({ '2026-11-02': 409, '2026-11-03': 422 });
    const file = archive(
      { schemaVersion: 1, diaries: [entry('2026-11-01'), entry('2026-11-02'), entry('2026-11-03')] },
      { 'images/2026-11-01.webp': webp, 'images/2026-11-02.webp': webp, 'images/2026-11-03.webp': webp },
    );
    const result = await importDiaries(file);
    expect(result.created).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.failed).toEqual([{ date: '2026-11-03', reason: '入力内容を確認してください' }]);
    expect(posted).toHaveLength(3);
    expect(posted[0]?.get('body')).toBe('2026-11-01 の日記');
    expect(posted[0]?.get('image')).toBeInstanceOf(Blob);
  });

  it('never overwrites: existing dates are skipped, not updated', async () => {
    stubServer({ '2026-11-01': 409 });
    const result = await importDiaries(archive({ schemaVersion: 1, diaries: [entry('2026-11-01')] }, { 'images/2026-11-01.webp': webp }));
    expect(result).toEqual({ created: 0, skipped: 1, failed: [] });
    const fetchMock = vi.mocked(fetch);
    expect(fetchMock.mock.calls.every(([, init]) => init?.method === 'POST')).toBe(true);
  });

  it('rejects files that are not ZIP archives', async () => {
    stubServer({});
    await expect(importDiaries(new Blob(['not a zip']))).rejects.toBeInstanceOf(UserFacingError);
  });

  it('rejects archives without a valid manifest or with another schema version', async () => {
    stubServer({});
    await expect(importDiaries(new Blob([new Uint8Array(zipSync({ 'x.txt': strToU8('x') }))]))).rejects.toBeInstanceOf(UserFacingError);
    // 010: schemaVersion 3 を受け付けるようにしたため、対応していない版の例を 4 にした(contracts/export-format.md)
    // 035 contracts/export-format.md による仕様変更: schemaVersion 5 が対応する版になったため、対応していない版の例を 6 にした
    await expect(importDiaries(archive({ schemaVersion: 8, diaries: [] }))).rejects.toThrow('形式');
    await expect(importDiaries(archive({ schemaVersion: 1, diaries: [{ date: 'x' }] }))).rejects.toBeInstanceOf(UserFacingError);
  });

  it('reports a missing image as a failure for that diary', async () => {
    stubServer({});
    const result = await importDiaries(archive({ schemaVersion: 1, diaries: [entry('2026-11-01')] }));
    expect(result.failed).toEqual([{ date: '2026-11-01', reason: '画像がありません' }]);
  });
});

// 008: schemaVersion 1 と 2 の取り込み(contracts/export-format.md の「インポート」、FR-014)
describe('importDiaries with diary styles', () => {
  it('imports every schemaVersion 1 diary as a picture diary with its image (US4-4)', async () => {
    const posted = stubServer({});
    const result = await importDiaries(
      archive({ schemaVersion: 1, diaries: [entry('2026-11-01'), entry('2026-11-02')] }, {
        'images/2026-11-01.webp': webp,
        'images/2026-11-02.webp': webp,
      }),
    );
    expect(result).toEqual({ created: 2, skipped: 0, failed: [] });
    for (const form of posted) {
      expect(form.get('style')).toBe('picture');
      expect(form.get('image')).toBeInstanceOf(Blob);
    }
  });

  it('imports each style of schemaVersion 2 with only the fields it uses (US4-3)', async () => {
    const posted = stubServer({});
    const result = await importDiaries(
      archive(
        {
          schemaVersion: 2,
          diaries: [
            { date: '2026-11-01', style: 'picture', body: 'え', weather: 'sunny', image: 'images/2026-11-01.webp' },
            { date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy' },
            { date: '2026-11-03', style: 'line', body: 'いち', weather: 'rainy' },
            { date: '2026-11-04', style: 'line', body: 'なし' },
          ],
        },
        { 'images/2026-11-01.webp': webp },
      ),
    );
    expect(result).toEqual({ created: 4, skipped: 0, failed: [] });
    const [picture, text, line, lineWithoutWeather] = posted;
    expect(picture?.get('style')).toBe('picture');
    expect(picture?.get('image')).toBeInstanceOf(Blob);
    expect([...(text?.keys() ?? [])].sort()).toEqual(['body', 'date', 'style', 'weather']);
    expect(text?.get('style')).toBe('text');
    expect(line?.get('weather')).toBe('rainy');
    expect(line?.has('image')).toBe(false);
    expect([...(lineWithoutWeather?.keys() ?? [])].sort()).toEqual(['body', 'date', 'style']);
  });

  it('skips mismatched diaries with a reason and keeps importing the rest (US4-5)', async () => {
    const posted = stubServer({});
    const result = await importDiaries(
      archive(
        {
          schemaVersion: 2,
          diaries: [
            { date: '2026-11-01', style: 'line', body: 'いち', image: 'images/2026-11-01.webp' },
            { date: '2026-11-02', style: 'line', body: 'いち\nに' },
            { date: '2026-11-03', style: 'line', body: 'あ'.repeat(51) },
            { date: '2026-11-04', style: 'text', body: 'ぶん' },
            { date: '2026-11-05', style: 'picture', body: 'え', weather: 'sunny' },
            { date: '2026-11-06', style: 'photo', body: 'え', weather: 'sunny' },
            { date: '2026-11-07', style: 'picture', body: 'え', weather: 'sunny', image: 'images/2026-11-07.webp' },
            { date: '2026-11-08', style: 'text', body: '', weather: 'sunny' },
            { date: '2026-11-09', style: 'line', body: 'いち', weather: null },
            { date: '2026-11-10', style: 'text', body: 'ぶん', weather: 'stormy' },
            { date: '2026-11-11', style: 'text', body: 'のこり', weather: 'sunny' },
          ],
        },
        { 'images/2026-11-01.webp': webp },
      ),
    );
    expect(result.failed).toEqual([
      { date: '2026-11-01', reason: 'このスタイルの日記に画像は含められません' },
      { date: '2026-11-02', reason: '1行日記の文章に改行があります' },
      { date: '2026-11-03', reason: '文章が空か、長すぎます' },
      { date: '2026-11-04', reason: '天気がありません' },
      { date: '2026-11-05', reason: '画像がありません' },
      { date: '2026-11-06', reason: '日記のスタイルが不明です' },
      { date: '2026-11-07', reason: '画像がありません' },
      { date: '2026-11-08', reason: '文章が空か、長すぎます' },
      // L1: weather の null は「天気なし」とみなさず、値の不正として取り込まない(キー自体を持たないのが正しい形)
      { date: '2026-11-09', reason: '天気の値が正しくありません' },
      { date: '2026-11-10', reason: '天気の値が正しくありません' },
    ]);
    expect(result.created).toBe(1);
    expect(posted).toHaveLength(1);
    expect(posted[0]?.get('body')).toBe('のこり');
  });

  it('imports nothing when the structure of a schemaVersion 2 manifest is invalid', async () => {
    const posted = stubServer({});
    await expect(importDiaries(archive({ schemaVersion: 2, diaries: {} }))).rejects.toBeInstanceOf(UserFacingError);
    await expect(importDiaries(archive({ schemaVersion: 2, diaries: [{ date: '2026-13-01', style: 'text', body: 'x', weather: 'sunny' }] }))).rejects.toBeInstanceOf(UserFacingError);
    await expect(
      importDiaries(archive({ schemaVersion: 2, diaries: [{ date: '2026-11-01', style: 'picture', body: 'x', weather: 'sunny', image: '../etc/passwd' }] })),
    ).rejects.toBeInstanceOf(UserFacingError);
    // 035 contracts/export-format.md による仕様変更: schemaVersion 5 が対応する版になったため、対応していない版の例を 6 にした
    await expect(importDiaries(archive({ schemaVersion: 8, diaries: [] }))).rejects.toBeInstanceOf(UserFacingError);
    expect(posted).toHaveLength(0);
  });
});

// 010: schemaVersion 3(お気に入りの印)。1・2 はすべてお気に入りでない(FR-010)
describe('importDiaries with favorites', () => {
  const v3 = (diaries: unknown[], images: Record<string, Uint8Array> = {}) => archive({ schemaVersion: 3, diaries }, images);

  it('sends favorite=true / favorite=false from a schemaVersion 3 manifest in the same create request (US5-1)', async () => {
    const posted = stubServer({});
    const result = await importDiaries(
      v3(
        [
          { date: '2026-11-01', style: 'picture', body: 'え', weather: 'sunny', image: 'images/2026-11-01.webp', favorite: true },
          { date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy', favorite: false },
          { date: '2026-11-03', style: 'line', body: 'いち', favorite: true },
        ],
        { 'images/2026-11-01.webp': webp },
      ),
    );
    expect(result).toEqual({ created: 3, skipped: 0, failed: [] });
    expect(posted.map((f) => f.get('favorite'))).toEqual(['true', 'false', 'true']);
    expect([...(posted[2]?.keys() ?? [])].sort()).toEqual(['body', 'date', 'favorite', 'style']);
  });

  it('does not send favorite for schemaVersion 1 and 2 files (US5-2)', async () => {
    const posted = stubServer({});
    await importDiaries(archive({ schemaVersion: 1, diaries: [entry('2026-11-01')] }, { 'images/2026-11-01.webp': webp }));
    await importDiaries(archive({ schemaVersion: 2, diaries: [{ date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy' }] }));
    expect(posted).toHaveLength(2);
    for (const form of posted) expect(form.has('favorite')).toBe(false);
  });

  it.each([
    ['missing', undefined],
    ['the string "true"', 'true'],
    ['the number 1', 1],
    ['null', null],
  ])('skips a schemaVersion 3 diary whose favorite is %s and keeps importing the rest (US5-3)', async (_name, value) => {
    const posted = stubServer({});
    const broken: Record<string, unknown> = { date: '2026-11-01', style: 'text', body: 'こわれ', weather: 'sunny' };
    if (value !== undefined) broken.favorite = value;
    const result = await importDiaries(v3([broken, { date: '2026-11-02', style: 'text', body: 'ふつう', weather: 'sunny', favorite: true }]));
    expect(result).toEqual({ created: 1, skipped: 0, failed: [{ date: '2026-11-01', reason: 'お気に入りの値が正しくありません' }] });
    expect(posted.map((f) => f.get('date'))).toEqual(['2026-11-02']);
  });

  it('imports nothing for schemaVersion 5', async () => {
    const posted = stubServer({});
    // 035 contracts/export-format.md による仕様変更: schemaVersion 5 が対応する版になったため、対応していない版の例を 6 にした
    await expect(importDiaries(archive({ schemaVersion: 8, diaries: [] }))).rejects.toBeInstanceOf(UserFacingError);
    expect(posted).toHaveLength(0);
  });
});

// 022: schemaVersion 4(タグ)。1〜3 はタグなしで取り込み、tags を送らない
describe('importDiaries with tags', () => {
  const v4 = (diaries: unknown[]) => archive({ schemaVersion: 4, diaries });
  const diary = (date: string, tags: unknown) => ({ date, style: 'text', body: `${date} の日記`, weather: 'sunny', favorite: false, tags });

  it('sends normalized tags as a JSON array in the same create request', async () => {
    const posted = stubServer({});
    const result = await importDiaries(v4([diary('2026-11-01', ['公園', 'ｔｒａｖｅｌ']), diary('2026-11-02', [])]));
    expect(result).toEqual({ created: 2, skipped: 0, failed: [] });
    expect(posted[0]?.get('tags')).toBe(JSON.stringify(['公園', 'travel']));
    expect(posted[1]?.get('tags')).toBe('[]');
  });

  it.each([
    ['missing', undefined, 'タグが正しくありません'],
    ['not an array', 'a', 'タグが正しくありません'],
    ['contains a non-string', ['a', 1], 'タグが正しくありません'],
    ['more than 10', Array.from({ length: 11 }, (_v, i) => `t${i}`), 'タグが多すぎます(10 個まで)'],
    ['empty after normalization', ['#'], '空のタグがあります'],
    ['longer than 20 graphemes', ['a'.repeat(21)], '長すぎるタグがあります(20 文字まで)'],
    ['contains whitespace', ['a b'], 'タグに使えない文字があります'],
    ['duplicated ignoring case', ['Travel', 'travel'], '同じタグが重なっています'],
  ])('skips only the diary whose tags are %s and keeps importing the rest', async (_name, tags, reason) => {
    const posted = stubServer({});
    const broken: Record<string, unknown> = { date: '2026-11-01', style: 'text', body: 'こわれ', weather: 'sunny', favorite: false };
    if (tags !== undefined) broken.tags = tags;
    const result = await importDiaries(v4([broken, diary('2026-11-02', ['ok'])]));
    expect(result).toEqual({ created: 1, skipped: 0, failed: [{ date: '2026-11-01', reason }] });
    expect(posted.map((f) => f.get('date'))).toEqual(['2026-11-02']);
  });

  it('does not send tags for schemaVersion 1 to 3 files', async () => {
    const posted = stubServer({});
    await importDiaries(archive({ schemaVersion: 1, diaries: [entry('2026-11-01')] }, { 'images/2026-11-01.webp': webp }));
    await importDiaries(archive({ schemaVersion: 2, diaries: [{ date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy' }] }));
    await importDiaries(archive({ schemaVersion: 3, diaries: [{ date: '2026-11-03', style: 'text', body: 'ぶん', weather: 'cloudy', favorite: true }] }));
    expect(posted).toHaveLength(3);
    for (const form of posted) expect(form.has('tags')).toBe(false);
  });
});

// 035 FR-024、contracts/export-format.md: schemaVersion 5 の表紙の飾り
describe('importDiaries cover decorations (035)', () => {
  const good = [
    { kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 },
    { kind: 'emoji', text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
  ];
  const v5 = (coverDecorations: unknown, diaries: unknown[] = []) => archive({ schemaVersion: 5, coverDecorations, diaries });

  type Call = { url: string; method: string; body: unknown };
  /** GET /me/cover の応答(existing)・PUT の応答を決める。日記の作成は 201 */
  function stub(options: { existing?: unknown[]; getStatus?: number; putStatus?: number; putNetworkError?: boolean } = {}) {
    const calls: Call[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: RequestInit) => {
        const method = init.method ?? 'GET';
        calls.push({ url, method, body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : init.body });
        const json = (status: number, body: unknown) =>
          Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } }));
        if (url === '/api/v1/me/cover' && method === 'GET') {
          const status = options.getStatus ?? 200;
          return status === 200 ? json(200, { decorations: options.existing ?? [] }) : json(status, { type: 'x', title: '読み込めません', status });
        }
        if (url === '/api/v1/me/cover' && method === 'PUT') {
          if (options.putNetworkError) return Promise.reject(new TypeError('Failed to fetch'));
          const status = options.putStatus ?? 200;
          return status === 200 ? json(200, { decorations: [] }) : json(status, { type: 'validation', title: '入力内容を確認してください', status });
        }
        return json(201, {});
      }),
    );
    return calls;
  }
  const coverCalls = (calls: Call[]) => calls.filter((c) => c.url === '/api/v1/me/cover');

  it('imports all valid decorations in order with one PUT when there are none yet', async () => {
    const calls = stub();
    const result = await importDiaries(v5(good));
    expect(result.cover).toEqual({ imported: 2, skippedExisting: false, failed: [] });
    expect(coverCalls(calls).map((c) => c.method)).toEqual(['GET', 'PUT']);
    expect(coverCalls(calls)[1]?.body).toEqual({ decorations: good });
  });

  it('imports the decorations before the diaries', async () => {
    const calls = stub();
    await importDiaries(v5(good, [{ date: '2026-11-01', style: 'text', body: 'ぶん', weather: 'sunny', favorite: false, tags: [] }]));
    const order = calls.map((c) => (c.url === '/api/v1/me/cover' ? `cover ${c.method}` : 'diary'));
    expect(order).toEqual(['cover GET', 'cover PUT', 'diary']);
  });

  it('does not touch /me/cover for schemaVersion 1 to 4', async () => {
    const calls = stub();
    for (const manifest of [
      { schemaVersion: 1, diaries: [] },
      { schemaVersion: 2, diaries: [] },
      { schemaVersion: 3, diaries: [] },
      { schemaVersion: 4, diaries: [] },
    ]) {
      const result = await importDiaries(archive(manifest));
      expect(result.cover ?? null).toBeNull();
    }
    expect(coverCalls(calls)).toEqual([]);
  });

  it.each([
    ['missing', undefined, '表紙の飾りの形式が正しくありません'],
    ['not an array', { a: 1 }, '表紙の飾りの形式が正しくありません'],
  ])('rejects all decorations when coverDecorations is %s, and still imports diaries', async (_n, value, reason) => {
    const calls = stub();
    const result = await importDiaries(archive({ schemaVersion: 5, ...(value === undefined ? {} : { coverDecorations: value }), diaries: [{ date: '2026-11-01', style: 'text', body: 'ぶん', weather: 'sunny', favorite: false, tags: [] }] }));
    expect(result.cover).toEqual({ imported: 0, skippedExisting: false, failed: [{ index: 0, reason }] });
    expect(coverCalls(calls)).toEqual([]);
    expect(result.created).toBe(1);
  });

  it('rejects all decorations when there are 21 or more', async () => {
    const calls = stub();
    const result = await importDiaries(v5(Array.from({ length: 21 }, () => good[0])));
    expect(result.cover).toEqual({ imported: 0, skippedExisting: false, failed: [{ index: 0, reason: '表紙の飾りが多すぎます(20 個まで)' }] });
    expect(coverCalls(calls)).toEqual([]);
  });

  const base = good[0] as Record<string, unknown>;
  it.each([
    ['not an object', 'x', '種類が正しくありません'],
    ['unknown key', { ...base, extra: 1 }, '種類が正しくありません'],
    ['unknown kind', { ...base, kind: 'image' }, '種類が正しくありません'],
    ['empty text', { ...base, text: '' }, '文字が空か、長すぎます(50 文字まで)'],
    ['blank text', { ...base, text: '   ' }, '文字が空か、長すぎます(50 文字まで)'],
    ['51 graphemes', { ...base, text: 'あ'.repeat(51) }, '文字が空か、長すぎます(50 文字まで)'],
    ['UTF-16 length 201', { ...base, text: `a${'\u0301'.repeat(200)}` }, '文字が空か、長すぎます(50 文字まで)'],
    ['text not a string', { ...base, text: 5 }, '文字が空か、長すぎます(50 文字まで)'],
    ['line break', { ...base, text: 'a\nb' }, '改行など使えない文字があります'],
    ['two emoji', { ...base, kind: 'emoji', text: '🌸🌸' }, '絵文字が1つではありません'],
    ['x out of range', { ...base, x: 1.5 }, '位置の値が正しくありません'],
    ['y not a number', { ...base, y: '0.5' }, '位置の値が正しくありません'],
    ['size out of range', { ...base, size: 0.01 }, '大きさの値が正しくありません'],
  ])('skips only the invalid decoration (%s), reports it as N番目 and keeps the order of the rest', async (_n, bad, reason) => {
    const calls = stub();
    const result = await importDiaries(v5([good[0], bad, good[1]]));
    expect(result.cover).toEqual({ imported: 2, skippedExisting: false, failed: [{ index: 2, reason }] });
    expect(coverCalls(calls)[1]?.body).toEqual({ decorations: [good[0], good[1]] });
  });

  it('accepts a decoration whose UTF-16 length is exactly 200 and rejects 201', async () => {
    const calls = stub();
    const ok = { ...base, text: `a${'\u0301'.repeat(199)}` };
    const result = await importDiaries(v5([ok]));
    expect(result.cover?.imported).toBe(1);
    expect(coverCalls(calls)[1]?.body).toEqual({ decorations: [ok] });
  });

  it('does not PUT when every decoration is invalid', async () => {
    const calls = stub();
    const result = await importDiaries(v5([{ ...base, x: 9 }]));
    expect(result.cover).toEqual({ imported: 0, skippedExisting: false, failed: [{ index: 1, reason: '位置の値が正しくありません' }] });
    expect(coverCalls(calls)).toEqual([]);
  });

  it('does not overwrite existing decorations', async () => {
    const calls = stub({ existing: [good[1]] });
    const result = await importDiaries(v5(good));
    expect(result.cover).toEqual({ imported: 0, skippedExisting: true, failed: [] });
    expect(coverCalls(calls).map((c) => c.method)).toEqual(['GET']);
  });

  it('aborts on a connection failure of the cover request', async () => {
    stub({ putNetworkError: true });
    await expect(importDiaries(v5(good))).rejects.toMatchObject({ status: 0 });
  });

  it('aborts on 401 of the cover request', async () => {
    stub({ getStatus: 401 });
    await expect(importDiaries(v5(good))).rejects.toMatchObject({ status: 401 });
  });

  it('keeps importing diaries when the cover request fails with another error', async () => {
    stub({ putStatus: 500 });
    const result = await importDiaries(v5(good, [{ date: '2026-11-01', style: 'text', body: 'ぶん', weather: 'sunny', favorite: false, tags: [] }]));
    expect(result.cover?.imported).toBe(0);
    expect(result.cover?.failed).toEqual([{ index: 0, reason: '入力内容を確認してください' }]);
    expect(result.created).toBe(1);
  });
});

// 038 FR-015、SC-008、contracts/export-format.md: schemaVersion 6 の裏表紙の飾り
describe('importDiaries back cover decorations (038)', () => {
  const front = [{ kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 }];
  const back = [
    { kind: 'text', text: 'おしまい', x: 0.5, y: 0.5, size: 0.12 },
    { kind: 'emoji', text: '🌙', x: 0.7, y: 0.8, size: 0.2 },
  ];
  const diary = { date: '2026-11-01', style: 'text', body: 'ぶん', weather: 'sunny', favorite: false, tags: [] };
  const v6 = (coverDecorations: unknown, backCoverDecorations: unknown, diaries: unknown[] = []) =>
    archive({ schemaVersion: 6, ...(coverDecorations === undefined ? {} : { coverDecorations }), ...(backCoverDecorations === undefined ? {} : { backCoverDecorations }), diaries });

  type Call = { url: string; method: string; body: unknown };
  /** 面ごとに、すでにある飾り(existing)・PUT の結果を決める。日記の作成は 201 */
  function stub(options: { existing?: { front?: unknown[]; back?: unknown[] }; putStatus?: { front?: number; back?: number }; backGetStatus?: number } = {}) {
    const calls: Call[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: RequestInit) => {
        const method = init.method ?? 'GET';
        calls.push({ url, method, body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : init.body });
        const json = (status: number, body: unknown) =>
          Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } }));
        const side = url === '/api/v1/me/cover' ? 'front' : url === '/api/v1/me/back-cover' ? 'back' : null;
        if (side) {
          if (method === 'GET') {
            if (side === 'back' && options.backGetStatus) return json(options.backGetStatus, { type: 'x', title: '読み込めません', status: options.backGetStatus });
            return json(200, { decorations: options.existing?.[side] ?? [] });
          }
          const status = options.putStatus?.[side] ?? 200;
          return status === 200 ? json(200, { decorations: [] }) : json(status, { type: 'validation', title: '入力内容を確認してください', status });
        }
        return json(201, {});
      }),
    );
    return calls;
  }
  const on = (calls: Call[], url: string) => calls.filter((c) => c.url === url);
  const FRONT = '/api/v1/me/cover';
  const BACK = '/api/v1/me/back-cover';

  it('imports the front and back decorations separately, each with its own PUT (no mix-up)', async () => {
    const calls = stub();
    const result = await importDiaries(v6(front, back));
    expect(result.cover).toEqual({ imported: 1, skippedExisting: false, failed: [] });
    expect(result.backCover).toEqual({ imported: 2, skippedExisting: false, failed: [] });
    expect(on(calls, FRONT).find((c) => c.method === 'PUT')?.body).toEqual({ decorations: front });
    expect(on(calls, BACK).find((c) => c.method === 'PUT')?.body).toEqual({ decorations: back });
  });

  it('imports in the order front cover, back cover, diaries', async () => {
    const calls = stub();
    await importDiaries(v6(front, back, [diary]));
    const order = calls.map((c) => (c.url === FRONT ? `front ${c.method}` : c.url === BACK ? `back ${c.method}` : 'diary'));
    expect(order).toEqual(['front GET', 'front PUT', 'back GET', 'back PUT', 'diary']);
  });

  it('does not import or touch the back cover for schemaVersion 5 (FR-015)', async () => {
    const calls = stub({ existing: { back } });
    const result = await importDiaries(archive({ schemaVersion: 5, coverDecorations: front, diaries: [] }));
    expect(result.backCover ?? null).toBeNull();
    expect(on(calls, BACK)).toEqual([]);
  });

  it('does not touch either cover for schemaVersion 1 to 4', async () => {
    const calls = stub();
    for (const schemaVersion of [1, 2, 3, 4]) {
      const result = await importDiaries(archive({ schemaVersion, diaries: [] }));
      expect(result.backCover ?? null).toBeNull();
    }
    expect(on(calls, FRONT)).toEqual([]);
    expect(on(calls, BACK)).toEqual([]);
  });

  it.each([
    ['missing', undefined, '裏表紙の飾りの形式が正しくありません'],
    ['not an array', { a: 1 }, '裏表紙の飾りの形式が正しくありません'],
    ['21 decorations', Array.from({ length: 21 }, () => back[0]), '裏表紙の飾りが多すぎます(20 個まで)'],
  ])('rejects all back decorations when backCoverDecorations is %s, and keeps the front and the diaries', async (_n, value, reason) => {
    const calls = stub();
    const result = await importDiaries(v6(front, value, [diary]));
    expect(result.backCover).toEqual({ imported: 0, skippedExisting: false, failed: [{ index: 0, reason }] });
    expect(on(calls, BACK)).toEqual([]);
    expect(result.cover?.imported).toBe(1);
    expect(result.created).toBe(1);
  });

  const base = back[0] as Record<string, unknown>;
  it.each([
    ['unknown kind', { ...base, kind: 'image' }, '種類が正しくありません'],
    ['blank text', { ...base, text: '   ' }, '文字が空か、長すぎます(50 文字まで)'],
    ['51 graphemes', { ...base, text: 'あ'.repeat(51) }, '文字が空か、長すぎます(50 文字まで)'],
    ['line break', { ...base, text: 'a\nb' }, '改行など使えない文字があります'],
    ['two emoji', { ...base, kind: 'emoji', text: '🌙🌙' }, '絵文字が1つではありません'],
    ['x out of range', { ...base, x: 1.5 }, '位置の値が正しくありません'],
    ['size out of range', { ...base, size: 0.01 }, '大きさの値が正しくありません'],
  ])('skips only the invalid back decoration (%s), reports it as N番目 and keeps the order of the rest', async (_n, bad, reason) => {
    const calls = stub();
    const result = await importDiaries(v6([], [back[0], bad, back[1]]));
    expect(result.backCover).toEqual({ imported: 2, skippedExisting: false, failed: [{ index: 2, reason }] });
    expect(on(calls, BACK).find((c) => c.method === 'PUT')?.body).toEqual({ decorations: [back[0], back[1]] });
  });

  it('does not overwrite existing back decorations, and does not PUT', async () => {
    const calls = stub({ existing: { back: [back[1]] } });
    const result = await importDiaries(v6(front, back));
    expect(result.backCover).toEqual({ imported: 0, skippedExisting: true, failed: [] });
    expect(on(calls, BACK).map((c) => c.method)).toEqual(['GET']);
  });

  it('is not stopped by existing front decorations (each side decides on its own)', async () => {
    stub({ existing: { front: [front[0]] } });
    const result = await importDiaries(v6(front, back));
    expect(result.cover?.skippedExisting).toBe(true);
    expect(result.backCover?.imported).toBe(2);
  });

  it('keeps importing diaries when the back cover request fails with another error, and reports it', async () => {
    stub({ putStatus: { back: 500 } });
    const result = await importDiaries(v6(front, back, [diary]));
    expect(result.cover?.imported).toBe(1);
    expect(result.backCover?.imported).toBe(0);
    expect(result.backCover?.failed).toEqual([{ index: 0, reason: '入力内容を確認してください' }]);
    expect(result.created).toBe(1);
  });

  it('aborts on 401 of the back cover request', async () => {
    stub({ backGetStatus: 401 });
    await expect(importDiaries(v6(front, back))).rejects.toMatchObject({ status: 401 });
  });
});

// 057 FR-021、contracts/export-format.md: schemaVersion 7(下書き)。1〜6 はすべて公開済み
describe('importDiaries with drafts (057)', () => {
  const v7 = (diaries: unknown[], images: Record<string, Uint8Array> = {}) =>
    archive({ schemaVersion: 7, coverDecorations: [], backCoverDecorations: [], diaries }, images);
  const base = { favorite: false, tags: [] as string[] };

  it('sends draft=true for a draft and draft=false for a published diary (US4-2)', async () => {
    const posted = stubServer({});
    const result = await importDiaries(
      v7(
        [
          { date: '2026-11-01', style: 'picture', body: 'え', weather: 'sunny', image: 'images/2026-11-01.webp', ...base, draft: false },
          { date: '2026-11-02', style: 'picture', body: '', ...base, tags: ['たび'], draft: true },
          { date: '2026-11-03', style: 'text', body: 'かきかけ', ...base, draft: true },
        ],
        { 'images/2026-11-01.webp': webp },
      ),
    );
    expect(result).toMatchObject({ created: 3, skipped: 0, failed: [] });
    expect(posted.map((f) => f.get('draft'))).toEqual(['false', 'true', 'true']);
    expect(posted[1]?.has('image')).toBe(false);
    expect(posted[1]?.has('weather')).toBe(false);
  });

  it('does not send draft for schemaVersion 1 to 6 files, even when a diary has a draft key (US4-3)', async () => {
    const posted = stubServer({});
    await importDiaries(archive({ schemaVersion: 1, diaries: [entry('2026-11-01')] }, { 'images/2026-11-01.webp': webp }));
    await importDiaries(archive({ schemaVersion: 2, diaries: [{ date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'cloudy' }] }));
    await importDiaries(archive({ schemaVersion: 6, coverDecorations: [], backCoverDecorations: [], diaries: [{ date: '2026-11-03', style: 'text', body: 'ぶん', weather: 'cloudy', favorite: false, tags: [], draft: true }] }));
    expect(posted).toHaveLength(3);
    for (const form of posted) expect(form.has('draft')).toBe(false);
  });

  it.each([
    ['missing', undefined],
    ['the string "yes"', 'yes'],
    ['a number', 1],
    ['null', null],
  ])('skips a diary whose draft is %s with 下書きの状態が不正です and keeps importing the rest (US4-4)', async (_name, value) => {
    const posted = stubServer({});
    const bad = { date: '2026-11-01', style: 'text', body: 'ぶん', weather: 'sunny', ...base, ...(value === undefined ? {} : { draft: value }) };
    const result = await importDiaries(v7([bad, { date: '2026-11-02', style: 'text', body: 'ぶん', weather: 'sunny', ...base, draft: false }]));
    expect(result.created).toBe(1);
    expect(result.failed).toEqual([{ date: '2026-11-01', reason: '下書きの状態が不正です' }]);
    expect(posted).toHaveLength(1);
  });

  it.each([
    ['nothing entered', { style: 'text', body: ' ', ...base }],
    ['a body over the limit', { style: 'text', body: 'あ'.repeat(401), ...base }],
    ['a line break in a one line diary', { style: 'line', body: 'a\nb', ...base }],
    ['an unknown weather', { style: 'text', body: 'ぶん', weather: 'foggy', ...base }],
  ])('skips a draft with %s with 下書きの内容が不正です (US4-4)', async (_name, fields) => {
    const posted = stubServer({});
    const result = await importDiaries(v7([{ date: '2026-11-01', draft: true, ...fields }]));
    expect(result.created).toBe(0);
    expect(result.failed).toEqual([{ date: '2026-11-01', reason: '下書きの内容が不正です' }]);
    expect(posted).toHaveLength(0);
  });
});
