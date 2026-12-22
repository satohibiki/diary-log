// 037-tag-sticky-note-style: 付箋の配色・形・影・傾きの定義(contracts/ui.md §5、research.md §3、§4)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COLORS } from '../src/features/share/render.ts';
import { TAG_COLOR_COUNT, TAG_NOTE_LIGHT_COLORS } from '../src/lib/tag-color.ts';

// コメントの文字(セレクターの前に付く)を取り除いて読む
const css = readFileSync(resolve(import.meta.dirname, '../src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** WCAG 2.1 の相対輝度 */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** 入れ子のない規則を、セレクターと本体で返す */
function allRules(): { selector: string; body: string }[] {
  const rules: { selector: string; body: string }[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) rules.push({ selector: (m[1] ?? '').trim(), body: m[2] ?? '' });
  return rules;
}

/** セレクターが selector と(空白を除いて)一致する規則の本体 */
function rulesOf(selector: string): string[] {
  const squash = (s: string) => s.replace(/\s+/g, '');
  return allRules()
    .filter((r) => squash(r.selector) === squash(selector))
    .map((r) => r.body);
}

/** `:root` の規則のうち、変数 name を定義するものの値 */
function rootValues(name: string): string[] {
  const values: string[] = [];
  for (const body of rulesOf(':root')) {
    for (const m of body.matchAll(new RegExp(`${name}\\s*:\\s*([^;]+);`, 'g'))) values.push((m[1] ?? '').trim());
  }
  return values;
}

// research.md §3 の表: [明るい配色, 暗い配色]
const NOTES: [string, string][] = [
  ['#fff1a6', '#5a4f1c'],
  ['#ffd5df', '#5c2c3a'],
  ['#cfe6fb', '#21405b'],
  ['#d6efc7', '#2c4d2d'],
  ['#ffdcbc', '#5e3a1c'],
  ['#e5dbfa', '#41345c'],
];
const FG_LIGHT = '#2b2620';
const FG_DARK = '#eee6d8';

describe('sticky note look (037)', () => {
  it('色の数は tag-color.ts と一致する', () => {
    expect(NOTES).toHaveLength(TAG_COLOR_COUNT);
  });

  it.each(NOTES.map((n, i) => [i, n] as const))('--note-%i は明暗で1回ずつ、research.md の値で定義される', (i, [light, dark]) => {
    const values = rootValues(`--note-${String(i)}`);
    expect(values).toEqual([light, dark]);
    for (const v of values) expect(v).toMatch(/^#[0-9a-f]{6}$/);
  });

  it.each(NOTES.map((n, i) => [i, n] as const))('--note-%i と文字の比は明暗とも 4.5 以上(FR-004、SC-003)', (i, [light, dark]) => {
    expect(contrast(light, FG_LIGHT)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, FG_DARK)).toBeGreaterThanOrEqual(4.5);
    expect(i).toBeLessThan(TAG_COLOR_COUNT);
  });

  it('`.sticky-note[data-color=N]` の規則は色の数だけで、それぞれ background-color: var(--note-N)', () => {
    const rules = allRules().filter((r) => /^\.sticky-note\[data-color=/.test(r.selector));
    expect(rules).toHaveLength(TAG_COLOR_COUNT);
    for (let n = 0; n < TAG_COLOR_COUNT; n += 1) {
      const body = rulesOf(`.sticky-note[data-color='${String(n)}']`).join('');
      expect(body).toMatch(new RegExp(`background-color:\\s*var\\(--note-${String(n)}\\)`));
    }
  });

  it('`.sticky-note` は角張り・影・文字色を持ち、background の一括指定を使わない', () => {
    const bodies = rulesOf('.sticky-note');
    expect(bodies).toHaveLength(1);
    const body = bodies[0] ?? '';
    expect(body).toMatch(/border-radius:\s*0\s*;/);
    expect(body).toMatch(/box-shadow:\s*var\(--note-shadow\)/);
    expect(body).toMatch(/color:\s*var\(--fg\)/);
    expect(body).not.toMatch(/(^|[;\s])background\s*:/);
  });

  it.each(['--note-shadow', '--note-shadow-raised'])('%s は明暗に1回ずつ定義される', (name) => {
    expect(rootValues(name)).toHaveLength(2);
  });

  it('傾きの規則は4つで、角度の絶対値は 0 より大きく 2deg 以下(FR-003)', () => {
    const rules = allRules().filter((r) => /li:nth-child\(4n\+[1-4]\)/.test(r.selector) && /rotate:/.test(r.body));
    expect(rules).toHaveLength(4);
    const ks = rules.map((r) => /4n\+([1-4])/.exec(r.selector)?.[1]).sort();
    expect(ks).toEqual(['1', '2', '3', '4']);
    for (const r of rules) {
      const deg = Number(/rotate:\s*(-?[\d.]+)deg/.exec(r.body)?.[1]);
      expect(Math.abs(deg)).toBeGreaterThan(0);
      expect(Math.abs(deg)).toBeLessThanOrEqual(2);
    }
  });

  it('`.tag-chip` の規則に丸いチップの角丸がない', () => {
    for (const r of allRules().filter((x) => /(^|[\s,])\.tag-chip$/.test(x.selector))) {
      expect(r.body).not.toMatch(/border-radius:\s*999px/);
    }
  });
});

// 040: 「1枚の画像」の付箋は、端末の配色によらず明るい配色で描く。CSS との一致をここで強制する
describe('share image sticky note colors (040)', () => {
  const expand = (hex: string) => (hex.length === 4 ? `#${[1, 2, 3].map((i) => (hex[i] ?? '').repeat(2)).join('')}` : hex);

  it('TAG_NOTE_LIGHT_COLORS の長さは TAG_COLOR_COUNT と等しい', () => {
    expect(TAG_NOTE_LIGHT_COLORS).toHaveLength(TAG_COLOR_COUNT);
  });

  it.each(Array.from({ length: TAG_COLOR_COUNT }, (_, i) => i))('--note-%i の明るい配色は TAG_NOTE_LIGHT_COLORS と一致する', (n) => {
    const light = rootValues(`--note-${String(n)}`)[0] ?? '';
    expect(light.toLowerCase()).toBe((TAG_NOTE_LIGHT_COLORS[n] ?? '').toLowerCase());
  });

  it.each(Array.from({ length: TAG_COLOR_COUNT }, (_, i) => i))('色 %i と共有画像の文字の色の比は 4.5 以上', (n) => {
    expect(contrast(TAG_NOTE_LIGHT_COLORS[n] ?? '', expand(COLORS.ink))).toBeGreaterThanOrEqual(4.5);
  });
});
