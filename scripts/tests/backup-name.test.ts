import { describe, expect, it } from 'vitest';
import { backupDate, backupName, tokyoDate } from '../private/backup-name.ts';

describe('backupName', () => {
  it('uses the date and time in Asia/Tokyo', () => {
    expect(backupName(new Date('2026-11-29T00:30:05Z'))).toBe('diary-2026-11-29T093005+0900.dump.age');
  });

  it('switches the date at midnight in Tokyo, not in UTC', () => {
    expect(backupName(new Date('2026-11-29T14:59:59Z'))).toBe('diary-2026-11-29T235959+0900.dump.age');
    expect(backupName(new Date('2026-11-29T15:00:00Z'))).toBe('diary-2026-11-30T000000+0900.dump.age');
  });
});

describe('tokyoDate', () => {
  it('returns YYYY-MM-DD in Asia/Tokyo', () => {
    expect(tokyoDate(new Date('2026-11-29T14:59:59Z'))).toBe('2026-11-29');
    expect(tokyoDate(new Date('2026-11-29T15:00:00Z'))).toBe('2026-11-30');
  });
});

describe('backupDate', () => {
  it('reads the date back from a backup name', () => {
    expect(backupDate('diary-2026-11-29T093005+0900.dump.age')).toBe('2026-11-29');
  });

  it('round-trips with backupName', () => {
    const now = new Date('2026-12-31T20:00:00Z');
    expect(backupDate(backupName(now))).toBe(tokyoDate(now));
  });

  it.each([
    'notes.txt',
    'diary-2026-13-01T000000+0900.dump.age',
    'diary-2026-02-30T000000+0900.dump.age',
    'diary-2026-11-29T093005+0900.dump',
    'diary-2026-11-29T093005+0900.dump.age.partial',
    'diary-2026-11-29.dump.age',
  ])('ignores names that do not follow the rule: %s', (name) => {
    expect(backupDate(name)).toBeUndefined();
  });
});
