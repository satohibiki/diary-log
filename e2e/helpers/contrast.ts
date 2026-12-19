// E2E 用: 画面の実際の色(getComputedStyle の rgb(...) / rgba(...))から WCAG 2.1 のコントラスト比を求める
// 式は apps/web/tests/color-contrast.ts の luminance・contrast と同じ定義
export function parseRgb(value: string): [number, number, number] {
  const match = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/.exec(value.trim());
  if (!match) throw new Error(`読み取れない色の形式です: ${value}`);
  if (match[4] !== undefined && Number(match[4]) !== 1) throw new Error(`透明な色は比を求められません: ${value}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function luminance([r8, g8, b8]: [number, number, number]): number {
  const [r, g, b] = [r8, g8, b8].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(parseRgb(a)), luminance(parseRgb(b))].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
