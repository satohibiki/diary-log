// 006: 共有用の内容の組み立て(折り返し、レイアウトの寸法、共有テキスト)。DOM と Canvas に依存しない純粋な関数
import { describe, expect, it } from 'vitest';
import { tagColor } from '../src/lib/tag-color.ts';
import { MIN_RULED_LINES } from '../src/lib/ruled-lines.ts';
import { assertShareableTags, buildShareText, layoutPage, layoutTags, TAG_NOTE, TEXT_WIDTH as PAGE_TEXT_WIDTH, MAX_CANVAS_AREA, stripJpegMetadata, wrapText, type PageShareFields, type ShareFields } from '../src/features/share/share-content.ts';

const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });
/** 1文字(書記素)= 40 の幅として測るスタブ */
const measure = (text: string) => Array.from(segmenter.segment(text)).length * 40;
const TEXT_WIDTH = 952;

describe('wrapText', () => {
  it('wraps every 23 full-width characters', () => {
    const text = 'あ'.repeat(50);
    const lines = wrapText(text, TEXT_WIDTH, measure);
    expect(lines).toEqual(['あ'.repeat(23), 'あ'.repeat(23), 'あ'.repeat(4)]);
  });

  it('always breaks at newlines and keeps consecutive newlines as empty lines', () => {
    expect(wrapText('いち\n\n\nに', TEXT_WIDTH, measure)).toEqual(['いち', '', '', 'に']);
    expect(wrapText('おわり\n', TEXT_WIDTH, measure)).toEqual(['おわり', '']);
  });

  it('never drops characters', () => {
    const text = `${'かきくけこ'.repeat(30)}\n\nさしすせそ abc 123\n${'た'.repeat(47)}`;
    const lines = wrapText(text, TEXT_WIDTH, measure);
    expect(lines.join('')).toBe(text.replaceAll('\n', ''));
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(TEXT_WIDTH);
  });

  it('does not split surrogate pairs or grapheme clusters', () => {
    const text = `${'あ'.repeat(22)}😀👨‍👩‍👧${'い'.repeat(3)}`;
    const lines = wrapText(text, TEXT_WIDTH, measure);
    expect(lines).toEqual([`${'あ'.repeat(22)}😀`, `👨‍👩‍👧${'い'.repeat(3)}`]);
  });

  it('wraps a 400-character body without newlines into 18 lines, keeping the last character (US1-5)', () => {
    const text = `${'あ'.repeat(399)}終`;
    const lines = wrapText(text, TEXT_WIDTH, measure);
    expect(lines).toHaveLength(18);
    expect(lines.at(-1)?.endsWith('終')).toBe(true);
    expect(lines.join('')).toBe(text);
  });
});

describe('layoutPage', () => {
  it('is 1080 wide with at least MIN_RULED_LINES ruled lines', () => {
    const page = layoutPage(3);
    expect(page.width).toBe(1080);
    expect(page.ruledLines).toBe(MIN_RULED_LINES);
    expect(page.height).toBe(40 + 80 + 2 + 750 + 112 + MIN_RULED_LINES * 64 + 16 + 2 + 40);
    expect(page.scale).toBe(1);
  });

  it('matches the heights in research.md §3', () => {
    expect(layoutPage(8).height).toBe(1554);
    expect(layoutPage(18)).toMatchObject({ ruledLines: 18, height: 2194, scale: 1 });
  });

  it('scales the whole page down to stay within the canvas area limit (T9)', () => {
    expect(MAX_CANVAS_AREA).toBe(16_777_216);
    const page = layoutPage(401);
    expect(page.width * page.height).toBeGreaterThan(MAX_CANVAS_AREA);
    expect(page.scale).toBeLessThan(1);
    expect(page.width * page.scale * (page.height * page.scale)).toBeLessThanOrEqual(MAX_CANVAS_AREA);
    expect(page.pixelWidth * page.pixelHeight).toBeLessThanOrEqual(MAX_CANVAS_AREA);
  });
});

// 006 US2: 「画像とテキスト」のテキスト(data-model.md の「テキストの形式」)
describe('buildShareText', () => {
  it('formats the date, weather and body (FR-007)', () => {
    expect(buildShareText({ date: '2026-11-07', weather: 'sunny', body: 'こうえんで あそんだ' })).toBe(
      '2026年11月7日(土)\n天気: 晴れ\n\nこうえんで あそんだ',
    );
  });

  it('keeps line breaks, including consecutive empty lines', () => {
    const body = 'いち\n\n\nに\n';
    expect(buildShareText({ date: '2026-11-08', weather: 'rainy', body })).toBe(`2026年11月8日(日)\n天気: 雨\n\n${body}`);
  });

  it('passes markup and symbols through as plain text without escaping or removing them (US2-5)', () => {
    const body = '<script>alert(1)</script> &amp; #タグ';
    expect(buildShareText({ date: '2026-11-07', weather: 'snowy', body }).endsWith(`\n\n${body}`)).toBe(true);
  });

  it('accepts only the date, weather and body, so no ID, nickname or URL can be included (FR-008, US2-3)', () => {
    const diary = {
      date: '2026-11-07',
      weather: 'cloudy' as const,
      body: 'ほんぶん',
      imageUrl: '/api/v1/users/alice/diaries/2026-11-07/image?v=1',
      author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
    };
    // @ts-expect-error 共有テキストは絵日記全体(author、imageUrl)を受け取らない
    const text = buildShareText(diary);
    for (const secret of ['alice', 'ありす', 'http', '/api/']) expect(text).not.toContain(secret);
  });

  // 010 T14: お気に入りの印は共有の内容に含めない。型で受け取れないようにする
  it('does not accept the favorite mark, so it cannot be shared (010, plan.md T14)', () => {
    const diary = { date: '2026-11-07', weather: 'cloudy' as const, body: 'ほんぶん', favorite: true };
    // @ts-expect-error 共有の内容は favorite を受け取らない
    const text = buildShareText(diary);
    expect(text).not.toContain('お気に入り');
    expect(text).not.toContain('★');
  });
});

// 006 T027: WebKit の canvas.toBlob は Exif(APP1)や IPTC(APP13)を書き込むため、書き出した後に取り除く(FR-009)
describe('stripJpegMetadata', () => {
  const segment = (marker: number, payload: number[]) => [0xff, marker, 0, payload.length + 2, ...payload];
  const jpeg = (...segments: number[][]) =>
    new Uint8Array([0xff, 0xd8, ...segments.flat(), 0xff, 0xda, 0, 4, 9, 9, 1, 2, 3, 0xff, 0xd9]);
  const app0 = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0]);
  const app1 = segment(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0]);
  const ascii = (text: string) => Array.from(new TextEncoder().encode(text));
  const app2 = segment(0xe2, [...ascii('ICC_PROFILE'), 0, 1, 1]);
  // APP2 は MPF(複数画像の情報)にも使われる。残すのは ICC_PROFILE だけ
  const app2Mpf = segment(0xe2, [...ascii('MPF'), 0, 0x4d, 0x4d]);
  const app13 = segment(0xed, [0x38, 0x42, 0x49, 0x4d]);
  const com = segment(0xfe, [0x68, 0x69]);
  const sof = segment(0xc0, [8, 0, 10, 0, 20, 1, 1, 0x11, 0]);
  const dqt = segment(0xdb, [0, 1, 2]);

  it('removes APP1, non-ICC APP2, APP3-APP15 and COM, keeping JFIF, ICC and the image data', () => {
    const input = jpeg(app0, app1, app2, app2Mpf, app13, com, dqt, sof);
    expect(Array.from(stripJpegMetadata(input))).toEqual(Array.from(jpeg(app0, app2, dqt, sof)));
  });

  it('leaves a JPEG without metadata unchanged', () => {
    const input = jpeg(app0, dqt, sof);
    expect(Array.from(stripJpegMetadata(input))).toEqual(Array.from(input));
  });

  it('rejects bytes that are not a JPEG', () => {
    expect(() => stripJpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow();
    expect(() => stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 200, 1]))).toThrow();
  });
});

// 008: 画像のない日記の共有(data-model.md の「共有の内容」)
describe('share content without a picture', () => {
  it('omits the weather line when there is no weather', () => {
    expect(buildShareText({ date: '2026-12-05', weather: null, body: 'いちぎょう' })).toBe('2026年12月5日(土)\n\nいちぎょう');
    expect(buildShareText({ date: '2026-12-05', weather: 'sunny', body: 'x' })).toBe('2026年12月5日(土)\n天気: 晴れ\n\nx');
  });

  it('leaves the picture frame out of the page height when there is no picture', () => {
    const withPicture = layoutPage(3, { picture: true });
    const withoutPicture = layoutPage(3, { picture: false });
    expect(withPicture).toEqual(layoutPage(3));
    expect(withPicture.height - withoutPicture.height).toBe(750);
    expect(withoutPicture.height).toBe(40 + 80 + 2 + 112 + MIN_RULED_LINES * 64 + 16 + 2 + 40);
  });
});


// 022 FR-025: タグは共有の内容に含めない
describe('share fields exclude tags', () => {
  it('rejects tags in ShareFields at compile time and never puts them in the share text', () => {
    // @ts-expect-error tags は ShareFields に渡せない
    const fields: ShareFields = { date: '2026-11-01', weather: null, body: 'ほんぶん', tags: ['ひみつ'] };
    expect(buildShareText(fields)).not.toContain('ひみつ');
  });
});

// 040 FR-001・FR-006・FR-008: 「1枚の画像」だけがタグを受け取る型と、描画前の検証
describe('PageShareFields and assertShareableTags (040)', () => {
  it('keeps tags out of buildShareText and requires tags in PageShareFields at compile time', () => {
    const page: PageShareFields = { date: '2026-11-01', weather: null, body: 'ほんぶん', tags: ['旅行'] };
    // @ts-expect-error PageShareFields(tags を持つ)は buildShareText に渡せない
    const text = buildShareText(page);
    expect(text).not.toContain('旅行');
    // @ts-expect-error tags を省くと PageShareFields にならない
    const missing: PageShareFields = { date: '2026-11-01', weather: null, body: 'ほんぶん' };
    expect(missing.date).toBe('2026-11-01');
    // @ts-expect-error author は渡せない
    const withAuthor: PageShareFields = { date: '2026-11-01', weather: null, body: 'x', tags: [], author: 'a' };
    // @ts-expect-error imageUrl は渡せない
    const withUrl: PageShareFields = { date: '2026-11-01', weather: null, body: 'x', tags: [], imageUrl: 'u' };
    // @ts-expect-error favorite は渡せない
    const withFavorite: PageShareFields = { date: '2026-11-01', weather: null, body: 'x', tags: [], favorite: true };
    expect([withAuthor, withUrl, withFavorite]).toHaveLength(3);
  });

  it.each([
    [[]],
    [['旅行', 'ごはん']],
    [Array.from({ length: 10 }, (_, i) => `タグ${String(i)}`)],
    [['あ'.repeat(20), '👨‍👩‍👧'.repeat(20), 'x\u0301'.repeat(20)]],
    [['🍙おにぎり', 'C++', '<b>太字</b>', '<script>']],
  ])('accepts %j', (tags) => {
    expect(() => {
      assertShareableTags(tags);
    }).not.toThrow();
  });

  it.each([
    ['11 tags', Array.from({ length: 11 }, (_, i) => `タグ${String(i)}`)],
    ['21 graphemes', ['あ'.repeat(21)]],
    ['empty', ['']],
    ['half-width space', ['a b']],
    ['full-width space', ['a\u3000b']],
    ['control character', ['a\u0007']],
    ['duplicate tagKey', ['Travel', 'travel']],
    ['leading #', ['#旅行']],
    ['full-width letters', ['ｔｒａｖｅｌ']],
  ])('rejects %s without echoing the tag', (_name, tags) => {
    let error: unknown;
    try {
      assertShareableTags(tags);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    for (const tag of tags) if (tag !== '') expect(message).not.toContain(tag);
  });
});

// 040 FR-002〜FR-004、SC-002、SC-003: 付箋の配置とページの高さ
describe('layoutTags and layoutPage with tags (040)', () => {
  /** 全角 1 文字 = 36、ASCII = 20 */
  const tagMeasure = (text: string) =>
    Array.from(segmenter.segment(text)).reduce((n, { segment }) => n + (/^[\x20-\x7e]$/.test(segment) ? 20 : 36), 0);
  const wide = (text: string) => Array.from(segmenter.segment(text)).length * 200;
  const longTags = Array.from({ length: 10 }, (_, i) => String.fromCodePoint(0x3042 + i).repeat(20));

  it('returns no notes and height 0 for no tags (FR-004)', () => {
    expect(layoutTags([], tagMeasure)).toEqual({ notes: [], height: 0 });
  });

  it('builds one note per tag in order with the tag color and rotations', () => {
    const { notes } = layoutTags(['旅行', 'ごはん'], tagMeasure);
    expect(notes).toHaveLength(2);
    expect(notes.map((n) => n.lines)).toEqual([['#旅行'], ['#ごはん']]);
    expect(notes.map((n) => n.color)).toEqual([tagColor('旅行'), tagColor('ごはん')]);
    expect(notes.map((n) => n.rotation)).toEqual([-1.5, 1]);
    const five = layoutTags(['a', 'b', 'c', 'd', 'e'], tagMeasure).notes;
    expect(five.map((n) => n.rotation)).toEqual([-1.5, 1, -0.75, 1.5, -1.5]);
  });

  it('keeps 10 tags of 20 characters whole, inside the column and without overlaps (SC-002)', () => {
    const layout = layoutTags(longTags, tagMeasure);
    expect(layout.notes).toHaveLength(10);
    layout.notes.forEach((note, i) => {
      expect(note.lines.join('')).toBe(`#${longTags[i] ?? ''}`);
      const { x, y, width, height } = note.box;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(PAGE_TEXT_WIDTH);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y + height).toBeLessThanOrEqual(layout.height);
    });
    for (const [i, a] of layout.notes.entries()) {
      for (const b of layout.notes.slice(i + 1)) {
        const apartX = a.box.x + a.box.width + TAG_NOTE.gapX <= b.box.x || b.box.x + b.box.width + TAG_NOTE.gapX <= a.box.x;
        const apartY = a.box.y + a.box.height + TAG_NOTE.gapY <= b.box.y || b.box.y + b.box.height + TAG_NOTE.gapY <= a.box.y;
        expect(apartX || apartY).toBe(true);
      }
    }
  });

  it('wraps a very wide tag inside its note instead of cutting it (FR-003)', () => {
    const tag = 'あ'.repeat(20);
    const layout = layoutTags([tag], wide);
    const note = layout.notes[0];
    expect(note?.lines.length).toBeGreaterThan(1);
    expect(note?.lines.join('')).toBe(`#${tag}`);
    expect((note?.box.x ?? 0) + (note?.box.width ?? 0)).toBeLessThanOrEqual(PAGE_TEXT_WIDTH);
  });

  it('leaves the page layout unchanged without tags and adds tagsHeight otherwise (SC-003)', () => {
    expect(layoutPage(5)).toEqual(layoutPage(5, { picture: true, tagsHeight: 0 }));
    expect(layoutPage(5, { picture: false })).toEqual(layoutPage(5, { picture: false, tagsHeight: 0 }));
    expect(layoutPage(5, { picture: true, tagsHeight: 500 }).height - layoutPage(5).height).toBe(500);
  });

  it('scales everything down for 400 lines plus 10 long tags without dropping any (T8)', () => {
    const { height } = layoutTags(longTags, tagMeasure);
    const page = layoutPage(400, { picture: true, tagsHeight: height });
    expect(page.ruledLines).toBe(400);
    expect(page.scale).toBeLessThan(1);
    expect(page.pixelWidth * page.pixelHeight).toBeLessThanOrEqual(MAX_CANVAS_AREA);
    expect(layoutPage(18, { picture: true, tagsHeight: height }).scale).toBe(1);
  });

  // レビューの必須指摘: 1書記素だけで欄の幅を超えるタグは、はみ出したまま受け入れず、決まった文言で失敗する(FR-003、憲章 I・VIII)
  it('fails with a fixed message, without echoing the tag, when one grapheme alone exceeds the column', () => {
    // ZWJ でつないだ長い絵文字の列は 1 書記素。022 の検証(20 書記素以内)は通る
    const tag = Array.from({ length: 60 }, () => '👨').join('\u200d');
    expect(Array.from(segmenter.segment(tag))).toHaveLength(1);
    const oneGraphemeIsWide = (text: string) => Array.from(segmenter.segment(text)).length * 2000;
    let error: unknown;
    try {
      layoutTags([tag], oneGraphemeIsWide);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('共有するタグを欄に収められません');
    expect((error as Error).message).not.toContain('👨');
  });

  it('still wraps a wide tag made of many graphemes without failing', () => {
    expect(() => layoutTags(['あ'.repeat(20)], wide)).not.toThrow();
  });
});
