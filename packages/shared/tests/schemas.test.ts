import { describe, expect, it } from 'vitest';
import {
  BODY_MAX,
  DIARY_STYLES,
  LINE_BODY_MAX,
  STYLE_RULES,
  COMMENT_MAX,
  bodySchema,
  commentBodySchema,
  commentCreateSchema,
  likeBodySchema,
  diaryContentSchema,
  diaryStyleSchema,
  lineBodySchema,
  diaryDateSchema,
  emailSchema,
  favoriteBodySchema,
  favoriteFormSchema,
  graphemeLength,
  handleSchema,
  monthSchema,
  nicknameSchema,
  otpSchema,
  passwordSchema,
  visibilitySchema,
  weatherSchema,
} from '../src/index.ts';

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

describe('handleSchema', () => {
  it.each(['abc', 'a_b_c', 'user123', 'a'.repeat(20)])('accepts %s', (v) => {
    expect(ok(handleSchema, v)).toBe(true);
  });
  it.each(['ab', 'a'.repeat(21), 'ABC', 'a-b', 'あいう', 'a b', ''])('rejects %s', (v) => {
    expect(ok(handleSchema, v)).toBe(false);
  });
  it.each(['admin', 'api', 'me', 'root', 'support'])('rejects reserved word %s', (v) => {
    expect(ok(handleSchema, v)).toBe(false);
  });
});

describe('graphemeLength', () => {
  it('counts user-perceived characters', () => {
    expect(graphemeLength('👨‍👩‍👧‍👦が')).toBe(2);
    expect(graphemeLength('ｶﾞ')).toBe(1);
    expect(graphemeLength('ab')).toBe(2);
    expect(graphemeLength('が')).toBe(1);
  });
});

describe('nicknameSchema', () => {
  it('accepts 1 to 20 graphemes', () => {
    expect(ok(nicknameSchema, 'ひ')).toBe(true);
    expect(ok(nicknameSchema, '👨‍👩‍👧‍👦'.repeat(20))).toBe(true);
  });
  it('rejects empty, whitespace only, too long, and control characters', () => {
    expect(ok(nicknameSchema, '')).toBe(false);
    expect(ok(nicknameSchema, '   ')).toBe(false);
    expect(ok(nicknameSchema, 'あ'.repeat(21))).toBe(false);
    expect(ok(nicknameSchema, 'a\u0000b')).toBe(false);
  });
});

describe('bodySchema', () => {
  it('accepts 1 to 400 graphemes including newlines', () => {
    expect(ok(bodySchema, 'き')).toBe(true);
    expect(ok(bodySchema, 'あ'.repeat(399) + '\n')).toBe(true);
  });
  it('rejects empty, whitespace only, and more than 400 graphemes', () => {
    expect(ok(bodySchema, '')).toBe(false);
    expect(ok(bodySchema, ' \n ')).toBe(false);
    expect(ok(bodySchema, 'あ'.repeat(401))).toBe(false);
  });
});

describe('weatherSchema', () => {
  it.each(['sunny', 'cloudy', 'rainy', 'snowy'])('accepts %s', (v) => {
    expect(ok(weatherSchema, v)).toBe(true);
  });
  it('rejects other values', () => {
    expect(ok(weatherSchema, 'stormy')).toBe(false);
  });
});

describe('otpSchema', () => {
  it('accepts exactly 8 digits', () => {
    expect(ok(otpSchema, '01234567')).toBe(true);
  });
  it.each(['1234567', '123456789', 'abcdefgh', '1234 567'])('rejects %s', (v) => {
    expect(ok(otpSchema, v)).toBe(false);
  });
});

describe('emailSchema', () => {
  it('accepts a normal address', () => {
    expect(ok(emailSchema, 'user@example.com')).toBe(true);
  });
  it('rejects invalid and too long addresses', () => {
    expect(ok(emailSchema, 'not-an-email')).toBe(false);
    expect(ok(emailSchema, `${'a'.repeat(245)}@example.com`)).toBe(false);
  });
});

describe('visibilitySchema', () => {
  it('accepts private and public only', () => {
    expect(ok(visibilitySchema, 'private')).toBe(true);
    expect(ok(visibilitySchema, 'public')).toBe(true);
    expect(ok(visibilitySchema, 'friends')).toBe(false);
  });
});

describe('date schemas', () => {
  it('accepts valid calendar dates only', () => {
    expect(ok(diaryDateSchema, '2026-02-28')).toBe(true);
    expect(ok(diaryDateSchema, '2026-02-30')).toBe(false);
    expect(ok(diaryDateSchema, '2026-2-1')).toBe(false);
  });
  it('accepts YYYY-MM months only', () => {
    expect(ok(monthSchema, '2026-11')).toBe(true);
    expect(ok(monthSchema, '2026-13')).toBe(false);
  });
});

// 004 FR-003: NFKC で正規化し、コードポイント数で 12〜128 文字
describe('passwordSchema', () => {
  const issueCode = (value: string) => passwordSchema.safeParse(value).error?.issues[0]?.code;

  it('rejects 11 code points and accepts 12', () => {
    expect(issueCode('a'.repeat(11))).toBe('too_small');
    expect(passwordSchema.safeParse('a'.repeat(12)).success).toBe(true);
  });

  it('accepts 128 code points and rejects 129', () => {
    expect(passwordSchema.safeParse('a'.repeat(128)).success).toBe(true);
    expect(issueCode('a'.repeat(129))).toBe('too_big');
  });

  it('normalizes full-width characters to half-width', () => {
    expect(passwordSchema.parse('ＡＢＣＤＥＦＧＨＩＪＫＬ')).toBe('ABCDEFGHIJKL');
  });

  it('accepts a Japanese passphrase with spaces', () => {
    expect(passwordSchema.safeParse('きょうは こうえんで あそんだ').success).toBe(true);
  });

  it('counts a combining sequence as one character after normalization', () => {
    const combined = 'か\u3099'.repeat(11); // NFKC で「が」11文字
    expect(issueCode(combined)).toBe('too_small');
    expect(passwordSchema.safeParse(`${combined}が`).success).toBe(true);
  });
});

// 008: 日記のスタイルごとの規則(data-model.md の「スタイル」、research.md §5)
describe('diary styles', () => {
  const codes = (schema: { safeParse: (v: unknown) => { error?: { issues: { code: string; message: string }[] } } }, value: unknown) =>
    (schema.safeParse(value).error?.issues ?? []).map((issue) => (issue.code === 'custom' ? issue.message : issue.code));

  it('defines three styles in tab order', () => {
    expect(DIARY_STYLES).toEqual(['picture', 'text', 'line']);
  });

  it.each(['picture', 'text', 'line'])('accepts the style %s', (v) => {
    expect(ok(diaryStyleSchema, v)).toBe(true);
  });

  it.each(['photo', '', undefined, 'PICTURE'])('rejects the unknown style %s', (v) => {
    expect(ok(diaryStyleSchema, v)).toBe(false);
  });

  describe('lineBodySchema', () => {
    it('limits a one line diary to 50 graphemes', () => {
      expect(LINE_BODY_MAX).toBe(50);
      expect(ok(lineBodySchema, 'あ'.repeat(50))).toBe(true);
      expect(ok(lineBodySchema, '👨‍👩‍👧‍👦'.repeat(50))).toBe(true);
      expect(ok(lineBodySchema, 'か\u3099'.repeat(50))).toBe(true);
      expect(codes(lineBodySchema, 'あ'.repeat(51))).toEqual(['too_long']);
      expect(codes(lineBodySchema, '👨‍👩‍👧‍👦'.repeat(51))).toEqual(['too_long']);
    });

    it('rejects whitespace only as empty', () => {
      expect(codes(lineBodySchema, '   ')).toEqual(['empty']);
      expect(codes(lineBodySchema, '')).toEqual(['empty']);
    });

    it.each(['a\nb', 'a\rb', 'a\r\nb'])('rejects line breaks in %j', (v) => {
      expect(codes(lineBodySchema, v)).toContain('line_break');
    });
  });

  describe('diaryContentSchema', () => {
    it('requires weather for picture and text', () => {
      expect(diaryContentSchema.parse({ style: 'picture', body: 'き', weather: 'sunny' })).toEqual({
        style: 'picture',
        body: 'き',
        weather: 'sunny',
      });
      expect(ok(diaryContentSchema, { style: 'text', body: 'き', weather: 'rainy' })).toBe(true);
      expect(ok(diaryContentSchema, { style: 'text', body: 'き' })).toBe(false);
      expect(ok(diaryContentSchema, { style: 'picture', body: 'き' })).toBe(false);
    });

    it('makes weather optional for a one line diary and omits the key', () => {
      const parsed = diaryContentSchema.parse({ style: 'line', body: 'き' });
      expect(parsed).toEqual({ style: 'line', body: 'き' });
      expect('weather' in parsed).toBe(false);
      expect(ok(diaryContentSchema, { style: 'line', body: 'き', weather: 'snowy' })).toBe(true);
    });

    it('limits picture and text to BODY_MAX and allows line breaks', () => {
      expect(ok(diaryContentSchema, { style: 'text', body: `${'あ'.repeat(399)}\n`, weather: 'sunny' })).toBe(true);
      expect(codes(diaryContentSchema, { style: 'text', body: 'あ'.repeat(401), weather: 'sunny' })).toEqual(['too_long']);
    });

    it('applies the one line rules to line', () => {
      expect(codes(diaryContentSchema, { style: 'line', body: 'a\nb' })).toContain('line_break');
      expect(codes(diaryContentSchema, { style: 'line', body: 'あ'.repeat(51) })).toEqual(['too_long']);
    });

    it('rejects unknown styles and markup is only text', () => {
      expect(ok(diaryContentSchema, { style: 'photo', body: 'き', weather: 'sunny' })).toBe(false);
      expect(diaryContentSchema.parse({ style: 'line', body: '<b>x</b>' }).body).toBe('<b>x</b>');
    });
  });

  it('defines image and weather rules per style in one place', () => {
    expect(STYLE_RULES.picture).toMatchObject({ image: 'required', weather: 'required', bodyMax: BODY_MAX });
    expect(STYLE_RULES.text).toMatchObject({ image: 'forbidden', weather: 'required', bodyMax: BODY_MAX });
    expect(STYLE_RULES.line).toMatchObject({ image: 'forbidden', weather: 'optional', bodyMax: LINE_BODY_MAX });
  });

  describe('favorite schemas (010)', () => {
    it('accepts only a strict boolean body', () => {
      expect(ok(favoriteBodySchema, { favorite: true })).toBe(true);
      expect(ok(favoriteBodySchema, { favorite: false })).toBe(true);
      for (const bad of [{}, { favorite: 'true' }, { favorite: 1 }, { favorite: null }, { favorite: true, extra: 1 }]) {
        expect(ok(favoriteBodySchema, bad)).toBe(false);
      }
    });

    it('accepts only true / false strings or nothing in the form', () => {
      for (const good of ['true', 'false', undefined]) expect(ok(favoriteFormSchema, good)).toBe(true);
      for (const bad of ['1', 'TRUE', '', 'yes']) expect(ok(favoriteFormSchema, bad)).toBe(false);
    });
  });
});

describe('comment schemas (011)', () => {
  const issueMessages = (value: unknown) => {
    const result = commentBodySchema.safeParse(value);
    return result.success ? [] : result.error.issues.map((i) => (i.code === 'custom' ? i.message : i.code));
  };

  it('accepts 1 to 200 graphemes, including emoji, combining marks and line breaks', () => {
    expect(COMMENT_MAX).toBe(200);
    expect(ok(commentBodySchema, 'あ')).toBe(true);
    expect(ok(commentBodySchema, 'あ'.repeat(200))).toBe(true);
    expect(ok(commentBodySchema, '👨‍👩‍👧‍👦'.repeat(200))).toBe(true);
    expect(ok(commentBodySchema, 'か\u3099'.repeat(200))).toBe(true);
    expect(ok(commentBodySchema, 'すてき\nだね')).toBe(true);
  });

  it('rejects empty and whitespace-only text as empty', () => {
    expect(issueMessages('')).toContain('empty');
    expect(issueMessages('   ')).toContain('empty');
    expect(issueMessages('\n \n')).toContain('empty');
  });

  it('rejects 201 graphemes as too_long', () => {
    expect(issueMessages('あ'.repeat(201))).toContain('too_long');
    expect(issueMessages('👨‍👩‍👧‍👦'.repeat(201))).toContain('too_long');
  });

  it('rejects control characters other than a line break', () => {
    for (const bad of ['a\u0000b', 'a\tb', 'a\u007Fb', 'a\rb']) {
      expect(issueMessages(bad)).toContain('control_character');
    }
  });

  it('commentCreateSchema accepts only { body }', () => {
    expect(ok(commentCreateSchema, { body: 'こんにちは' })).toBe(true);
    for (const bad of [{}, { body: 1 }, { body: 'a', extra: 1 }, 'a', null]) {
      expect(ok(commentCreateSchema, bad)).toBe(false);
    }
  });

  it('likeBodySchema accepts only a strict boolean body', () => {
    expect(ok(likeBodySchema, { liked: true })).toBe(true);
    expect(ok(likeBodySchema, { liked: false })).toBe(true);
    for (const bad of [{}, { liked: 'true' }, { liked: 1 }, { liked: null }, { liked: true, extra: 1 }]) {
      expect(ok(likeBodySchema, bad)).toBe(false);
    }
  });
});
