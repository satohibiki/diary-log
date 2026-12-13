// 024-realistic-notebook-look: リングの装飾の安全性とコントラスト(plan.md T2、data-model.md)
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import viteConfig from '../vite.config.ts';

const SVG_PATH = resolve(import.meta.dirname, '../src/assets/notebook-ring.svg');
const STYLES_PATH = resolve(import.meta.dirname, '../src/styles.css');

const PAPER = '#e6e6e6';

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

/** 指定した id の要素の開始タグから、属性の値を読む */
function attributeOf(svg: string, id: string, attribute: string): string {
  const tag = new RegExp(`<[a-z]+[^>]*\\bid="${id}"[^>]*>`).exec(svg)?.[0] ?? '';
  const value = new RegExp(`\\b${attribute}="([^"]*)"`).exec(tag)?.[1];
  if (!value) throw new Error(`id="${id}" の要素に ${attribute} がありません`);
  return value;
}

/** CSS の中から、セレクターの規則の本体を返す(入れ子のない規則だけを対象にする) */
function ruleBody(css: string, selectorPattern: string): string {
  const body = new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`).exec(css)?.[1];
  if (body === undefined) throw new Error(`${selectorPattern} の規則がありません`);
  return body;
}

function customProperty(body: string, name: string): string {
  const value = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(body)?.[1];
  if (!value) throw new Error(`${name} が #rrggbb で定義されていません`);
  return value;
}

const css = readFileSync(STYLES_PATH, 'utf8');
const rootBg = customProperty(ruleBody(css, ':root'), '--bg');
const darkBlock = /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
const darkBg = customProperty(darkBlock, '--bg');

describe('(a) notebook-ring.svg の安全性', () => {
  it('ファイルが存在する', () => {
    expect(existsSync(SVG_PATH)).toBe(true);
  });

  it('スクリプト・イベント・外部参照・外部の URL を含まない', () => {
    const svg = readFileSync(SVG_PATH, 'utf8');
    expect(svg).not.toMatch(/<script/i);
    expect(svg).not.toMatch(/\son[a-z]+\s*=/i);
    expect(svg).not.toMatch(/\bhref\s*=/i);
    expect(svg).not.toMatch(/xlink:href/i);
    expect(svg).not.toMatch(/<foreignObject/i);
    expect(svg).not.toMatch(/@import/i);
    // xmlns の名前空間の宣言だけは URL の形をしているが、要求は発生しない
    const withoutNamespace = svg.replace(/xmlns(:\w+)?="[^"]*"/g, '');
    expect(withoutNamespace).not.toMatch(/https?:/i);
    expect(withoutNamespace).not.toMatch(/(^|[\s"'(])\/\//);
  });
});

describe('(b) リングと綴じ穴のコントラスト(WCAG 2.1 の非テキスト 3:1)', () => {
  it('針金の外側の線と綴じ穴の色を読み取り、紙・背景(ライト・ダーク)と 3:1 以上', () => {
    const svg = readFileSync(SVG_PATH, 'utf8');
    const wire = attributeOf(svg, 'wire-outer', 'stroke');
    const hole = attributeOf(svg, 'hole', 'fill');
    expect(wire).toBe('#7a7a7a');
    expect(hole).toBe('#3a3a3a');
    expect(contrast(wire, PAPER)).toBeGreaterThanOrEqual(3);
    expect(contrast(wire, rootBg)).toBeGreaterThanOrEqual(3);
    expect(contrast(wire, darkBg)).toBeGreaterThanOrEqual(3);
    expect(contrast(hole, PAPER)).toBeGreaterThanOrEqual(3);
  });
});

describe('(c) 紙の縁の色', () => {
  it('.diary-page の --page-edge が、紙・背景(ライト・ダーク)と 3:1 以上', () => {
    const edge = customProperty(ruleBody(css, '\\.diary-page'), '--page-edge');
    expect(contrast(edge, PAPER)).toBeGreaterThanOrEqual(3);
    expect(contrast(edge, rootBg)).toBeGreaterThanOrEqual(3);
    expect(contrast(edge, darkBg)).toBeGreaterThanOrEqual(3);
  });
});

describe('(d) 本番用ビルドの資源', () => {
  it('assetsInlineLimit が 0(資源を data: URL に埋め込まない。CSP の img-src が data: を拒否するため)', async () => {
    const config = await (viteConfig as (env: { command: 'build'; mode: string }) => Promise<{ build?: { assetsInlineLimit?: number } }> | { build?: { assetsInlineLimit?: number } })({
      command: 'build',
      mode: 'production',
    });
    expect(config.build?.assetsInlineLimit).toBe(0);
  });
});

describe('(e) ページめくりの軸(FR-017)', () => {
  it('--ring-axis の係数が、SVG の綴じ穴の中心(紙の左端 x = 20 から)とタイルの高さから求めた比と一致する', () => {
    const svg = readFileSync(SVG_PATH, 'utf8');
    const holeCx = parseFloat(attributeOf(svg, 'hole', 'cx'));
    const viewBoxHeight = parseFloat(/viewBox="[\d.]+ [\d.]+ [\d.]+ ([\d.]+)"/.exec(svg)?.[1] ?? 'NaN');
    const paperLeft = 20;
    const expected = (holeCx - paperLeft) / viewBoxHeight;
    const axis = /--ring-axis:\s*calc\(var\(--ring-pitch\)\s*\*\s*([\d.]+)\)\s*;/.exec(ruleBody(css, '\\.diary-page'))?.[1];
    expect(axis, '--ring-axis が .diary-page に定義されていません').toBeDefined();
    expect(parseFloat(axis ?? 'NaN')).toBeCloseTo(expected, 5);
  });
});
