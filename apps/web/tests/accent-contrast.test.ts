// 036-dark-primary-button-contrast: アクセント色の上の文字のコントラストと、ライトテーマの値の不変
import { describe, expect, it } from 'vitest';
import { contrast, darkToken, lightToken, ruleBody, stylesCss } from './color-contrast.ts';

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

describe('主ボタンの文字色(FR-001、FR-002、FR-008)', () => {
  it('button.primary は背景・枠にアクセント色、文字に --on-accent を使う', () => {
    const body = ruleBody(css, 'button\\.primary');
    expect(body).toMatch(/background:\s*var\(--accent\)\s*;/);
    expect(body).toMatch(/border-color:\s*var\(--accent\)\s*;/);
    expect(body).toMatch(/color:\s*var\(--on-accent\)\s*;/);
  });

  it('C1: アクセント色の上の文字は、ライト・ダークとも 4.5:1 以上。ライトは今までどおり #ffffff(C6)', () => {
    expect(lightToken('--on-accent')).toBe('#ffffff');
    expect(contrast(lightToken('--on-accent'), lightToken('--accent'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(darkToken('--on-accent'), darkToken('--accent'))).toBeGreaterThanOrEqual(4.5);
  });

  it('C2: フォーカスの枠(アクセント色)は背景と 3:1 以上', () => {
    expect(contrast(lightToken('--accent'), lightToken('--bg'))).toBeGreaterThanOrEqual(3);
    expect(contrast(darkToken('--accent'), darkToken('--bg'))).toBeGreaterThanOrEqual(3);
  });

  it('C3: 主ボタンの背景は、通常のボタン(--paper)と 3:1 以上で見分けられる', () => {
    expect(contrast(lightToken('--accent'), lightToken('--paper'))).toBeGreaterThanOrEqual(3);
    expect(contrast(darkToken('--accent'), darkToken('--paper'))).toBeGreaterThanOrEqual(3);
  });

  it('C4: アクセント色のリンクは、背景・紙の上で 4.5:1 以上(FR-008)', () => {
    for (const token of [lightToken, darkToken]) {
      expect(contrast(token('--accent'), token('--bg'))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token('--accent'), token('--paper'))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('C5: 未読の件数は --paper の文字で、アクセント色の上で 4.5:1 以上(FR-008)', () => {
    expect(ruleBody(css, '\\.unread-badge')).toMatch(/color:\s*var\(--paper\)\s*;/);
    for (const token of [lightToken, darkToken]) {
      expect(contrast(token('--paper'), token('--accent'))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('主ボタンの色を状態(ホバー・押下中)で変える規則はない(FR-002。加えるならこのテストと FR-002 を見直す)', () => {
    expect(css).not.toMatch(/button\.primary:(hover|active|focus|focus-visible)\s*\{/);
  });
});

describe('選択中のスタイルのタブ(FR-009、FR-007)', () => {
  it("選択中のタブは背景・枠にアクセント色、文字に --on-accent を使う", () => {
    const body = ruleBody(css, "\\.style-tabs__tab\\[aria-selected='true'\\]");
    expect(body).toMatch(/background:\s*var\(--accent\)\s*;/);
    expect(body).toMatch(/border-color:\s*var\(--accent\)\s*;/);
    expect(body).toMatch(/color:\s*var\(--on-accent\)\s*;/);
  });

  it('タブのフォーカスの枠は --fg の 3px のままで、背景と 3:1 以上', () => {
    expect(ruleBody(css, '\\.style-tabs__tab:focus-visible')).toMatch(/outline:\s*3px solid var\(--fg\)\s*;/);
    expect(contrast(lightToken('--fg'), lightToken('--bg'))).toBeGreaterThanOrEqual(3);
    expect(contrast(darkToken('--fg'), darkToken('--bg'))).toBeGreaterThanOrEqual(3);
  });
});
