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
    await expect(importDiaries(archive({ schemaVersion: 5, diaries: [] }))).rejects.toThrow('形式');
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
    await expect(importDiaries(archive({ schemaVersion: 5, diaries: [] }))).rejects.toBeInstanceOf(UserFacingError);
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
    await expect(importDiaries(archive({ schemaVersion: 5, diaries: [] }))).rejects.toBeInstanceOf(UserFacingError);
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
