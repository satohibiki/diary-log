// 006: 共有用の内容の組み立て(折り返し、レイアウトの寸法、共有テキスト)。DOM と Canvas に依存しない純粋な関数
import { describe, expect, it } from 'vitest';
import { MIN_RULED_LINES } from '../src/lib/ruled-lines.ts';
import { buildShareText, layoutPage, MAX_CANVAS_AREA, wrapText } from '../src/features/share/share-content.ts';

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
});
