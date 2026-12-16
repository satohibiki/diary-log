import { describe, expect, it } from 'vitest';
import { locationQuery, parseNotebookLocation } from '../src/features/notebook/notebook-url.ts';

const parse = (query: string) => parseNotebookLocation(new URLSearchParams(query));

// 027 data-model.md §3: URL の値の解釈(FR-017)
describe('parseNotebookLocation', () => {
  it('opens the latest page when there is no pointer, ignoring unrelated keys', () => {
    expect(parse('')).toEqual({ kind: 'latest' });
    expect(parse('utm=1&foo=bar')).toEqual({ kind: 'latest' });
  });

  it('reads a valid date', () => {
    expect(parse('date=2026-01-02')).toEqual({ kind: 'date', date: '2026-01-02' });
    expect(parse('date=2026-01-02&foo=1')).toEqual({ kind: 'date', date: '2026-01-02' });
  });

  it('reads cover=front and cover=back', () => {
    expect(parse('cover=front')).toEqual({ kind: 'front' });
    expect(parse('cover=back')).toEqual({ kind: 'back' });
  });

  it('treats other cover values as invalid (empty, uppercase, unknown)', () => {
    for (const q of ['cover=', 'cover=FRONT', 'cover=Back', 'cover=middle', 'cover=front%20', 'cover']) {
      expect(parse(q), q).toEqual({ kind: 'invalid' });
    }
  });

  it('treats repeated keys as invalid', () => {
    expect(parse('cover=front&cover=back')).toEqual({ kind: 'invalid' });
    expect(parse('cover=front&cover=front')).toEqual({ kind: 'invalid' });
    expect(parse('date=2026-01-02&date=2026-01-03')).toEqual({ kind: 'invalid' });
  });

  it('treats cover together with date as invalid', () => {
    expect(parse('cover=front&date=2026-01-02')).toEqual({ kind: 'invalid' });
    expect(parse('date=2026-01-02&cover=back')).toEqual({ kind: 'invalid' });
  });

  it('treats a date that is not a real date as invalid', () => {
    for (const q of ['date=2026-13-01', 'date=2026-02-30', 'date=abc', 'date=', 'date=2026-1-1']) {
      expect(parse(q), q).toEqual({ kind: 'invalid' });
    }
  });
});

describe('locationQuery', () => {
  it('writes a diary, the front cover and the back cover', () => {
    expect(locationQuery({ kind: 'date', date: '2026-01-02' })).toEqual({ date: '2026-01-02' });
    expect(locationQuery({ kind: 'front' })).toEqual({ cover: 'front' });
    expect(locationQuery({ kind: 'back' })).toEqual({ cover: 'back' });
  });

  it('writes nothing for a placeholder page (null)', () => {
    expect(locationQuery(null)).toBeNull();
  });

  it('round-trips through parseNotebookLocation', () => {
    for (const position of [{ kind: 'date', date: '2026-01-02' }, { kind: 'front' }, { kind: 'back' }] as const) {
      const query = locationQuery(position);
      expect(query).not.toBeNull();
      expect(parseNotebookLocation(new URLSearchParams(query ?? {}))).toEqual(position);
    }
  });
});

// 029 data-model.md §5: 自分のノートの今日のページ(FR-017、FR-018、T7)
describe('page=today (029)', () => {
  it('reads page=today, ignoring other keys', () => {
    expect(parse('page=today')).toEqual({ kind: 'today' });
    expect(parse('page=today&utm=1')).toEqual({ kind: 'today' });
  });

  it('treats other page values, repeated page and a mix with date or cover as invalid', () => {
    for (const q of ['page=TODAY', 'page=', 'page=yesterday', 'page=today&page=today', 'page=today&date=2026-01-02', 'page=today&cover=back', 'page']) {
      expect(parse(q), q).toEqual({ kind: 'invalid' });
    }
  });

  it('writes and round-trips the today page', () => {
    expect(locationQuery({ kind: 'today' })).toEqual({ page: 'today' });
    expect(parseNotebookLocation(new URLSearchParams({ page: 'today' }))).toEqual({ kind: 'today' });
  });
});
