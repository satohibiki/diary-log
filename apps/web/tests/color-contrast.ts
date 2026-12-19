// 036: テストで共有する、WCAG 2.1 のコントラスト比の計算と、styles.css の色のトークンの読み取り
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const STYLES_PATH = resolve(import.meta.dirname, '../src/styles.css');

/** styles.css の全文(コメントを含む) */
export const stylesCss = readFileSync(STYLES_PATH, 'utf8');

/** WCAG 2.1 の相対輝度 */
export function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** CSS の中から、セレクターの規則の本体を返す(入れ子のない規則だけを対象にする) */
export function ruleBody(css: string, selectorPattern: string): string {
  const body = new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`).exec(css)?.[1];
  if (body === undefined) throw new Error(`${selectorPattern} の規則がありません`);
  return body;
}

export function customProperty(body: string, name: string): string {
  const value = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(body)?.[1];
  if (!value) throw new Error(`${name} が #rrggbb で定義されていません`);
  return value;
}

/** ライト(`:root`)のトークン。#rrggbb で見つからなければ例外 */
export function lightToken(name: string): string {
  return customProperty(ruleBody(stylesCss, ':root'), name);
}

/** ダーク(`@media (prefers-color-scheme: dark)` の `:root`)のトークン。#rrggbb で見つからなければ例外 */
export function darkToken(name: string): string {
  const block = /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(stylesCss)?.[1];
  if (block === undefined) throw new Error('ダークテーマの :root の規則がありません');
  return customProperty(block, name);
}
