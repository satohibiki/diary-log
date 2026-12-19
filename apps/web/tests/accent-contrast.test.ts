// 036-dark-primary-button-contrast: アクセント色の上の文字のコントラストと、ライトテーマの値の不変
import { describe, expect, it } from 'vitest';
import { lightToken, ruleBody, stylesCss } from './color-contrast.ts';

// コメントの文字(セレクターの前に付く)を取り除いて読む
const css = stylesCss.replace(/\/\*[\s\S]*?\*\//g, '');

describe('ライトテーマの値は変えない(FR-005)', () => {
  it('ライトの --accent は #b5482b のまま', () => {
    expect(lightToken('--accent')).toBe('#b5482b');
  });

  it('無効のボタンは opacity: 0.6 のまま(FR-004)', () => {
    expect(ruleBody(css, 'button:disabled')).toMatch(/opacity:\s*0\.6\s*;/);
  });
});
