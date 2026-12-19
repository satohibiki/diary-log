// 027-notebook-covers: 表紙・裏表紙の色のコントラストと、リングの値の定義が1箇所であること(research.md §3、FR-007a)
import { describe, expect, it } from 'vitest';
import { contrast, stylesCss } from './color-contrast.ts';

// コメントの文字(セレクターの前に付く)を取り除いて読む
const css = stylesCss.replace(/\/\*[\s\S]*?\*\//g, '');

/** セレクターの並びに pattern を含む、入れ子のない規則の本体をすべて返す */
function rulesFor(selectorPattern: string): { selector: string; body: string }[] {
  const rules: { selector: string; body: string }[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (m[1] ?? '').trim();
    if (new RegExp(selectorPattern).test(selector)) rules.push({ selector, body: m[2] ?? '' });
  }
  return rules;
}

function colorOf(name: string, body: string): string {
  const value = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(body)?.[1];
  if (!value) throw new Error(`${name} が #rrggbb で定義されていません`);
  return value;
}

/** 色のカスタムプロパティを、定義している規則(1つだけ)から読む */
function definedColor(name: string, selectorPattern: string): string {
  const owners = rulesFor(selectorPattern).filter((r) => new RegExp(`${name}:`).test(r.body));
  expect(owners.length, `${name} の定義の数`).toBe(1);
  return colorOf(name, owners[0]?.body ?? '');
}

const rootBg = colorOf('--bg', rulesFor('^:root$')[0]?.body ?? '');
const darkBg = colorOf('--bg', /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '');
const paper = definedColor('--page-paper', '\\.diary-page');

describe('(a) 表紙の色のコントラスト(FR-001、FR-007a)', () => {
  const board = definedColor('--cover-board', '\\.cover-board');

  it('板の色が、ライトの背景・ダークの背景・紙と 3:1 以上', () => {
    expect(board).toBe('#4f74a0');
    expect(contrast(board, rootBg)).toBeGreaterThanOrEqual(3);
    expect(contrast(board, darkBg)).toBeGreaterThanOrEqual(3);
    expect(contrast(board, paper)).toBeGreaterThanOrEqual(3);
  });

  it('ラベルの文字が、ラベルの背景と 4.5:1 以上', () => {
    const label = definedColor('--cover-label', '\\.cover-board');
    const ink = definedColor('--cover-ink', '\\.cover-board');
    expect(contrast(ink, label)).toBeGreaterThanOrEqual(4.5);
  });

  it('板の縁が板と見分けられ、ダークモードでも色を変えない', () => {
    expect(definedColor('--cover-edge', '\\.cover-board')).toBe('#3d5b82');
    const dark = /@media \(prefers-color-scheme: dark\)\s*\{[\s\S]*?\n\}/.exec(css)?.[0] ?? '';
    expect(dark).not.toMatch(/--cover-/);
  });
});

describe('(b) リングの値の定義', () => {
  it('--ring-pitch の定義が 1 箇所だけで、セレクターが .diary-page と .cover-board の両方', () => {
    const owners = rulesFor('\\.diary-page|\\.cover-board').filter((r) => /--ring-pitch:\s*2rem\s*;/.test(r.body));
    expect(owners).toHaveLength(1);
    const selectors = (owners[0]?.selector ?? '').split(',').map((s) => s.trim());
    expect(selectors).toContain('.diary-page');
    expect(selectors).toContain('.cover-board');
  });
});

// 035 contracts/ui.md §1: 飾りの層・文字の色・重なり順
describe('(c) 表紙の飾り(035)', () => {
  const board = definedColor('--cover-board', '\\.cover-board');
  const bodyOf = (selector: string) => rulesFor(`^${selector.replace(/[.]/g, '\\.')}$`).map((r) => r.body).join('\n');
  const zIndexOf = (body: string) => Number(/z-index:\s*(\d+)/.exec(body)?.[1]);

  it('飾りの文字の色が、板の色と 4.5:1 以上で、ライト・ダークで変わらない', () => {
    const ink = definedColor('--cover-decoration-ink', '\\.cover-board');
    expect(contrast(ink, board)).toBeGreaterThanOrEqual(4.5);
    const dark = /@media \(prefers-color-scheme: dark\)\s*\{[\s\S]*?\n\}/.exec(css)?.[0] ?? '';
    expect(dark).not.toMatch(/--cover-decoration/);
  });

  it('.cover-board が container-type: inline-size を持つ(cqw で板の幅に合わせる)', () => {
    expect(bodyOf('.cover-board')).toMatch(/container-type:\s*inline-size/);
  });

  it('層の順番が「飾りの層 < リング < ラベル」', () => {
    const layer = zIndexOf(bodyOf('.cover-decorations'));
    const ring = zIndexOf(bodyOf('.cover-board::before'));
    const label = zIndexOf(bodyOf('.cover-board__label'));
    expect(layer).toBeLessThan(ring);
    expect(ring).toBeLessThan(label);
  });

  it('.cover-decorations ははみ出しを切り、表示ではポインタを受けない', () => {
    const body = bodyOf('.cover-decorations');
    expect(body).toMatch(/overflow:\s*hidden/);
    expect(body).toMatch(/pointer-events:\s*none/);
  });
});
