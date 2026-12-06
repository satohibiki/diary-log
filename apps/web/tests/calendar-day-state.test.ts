import { describe, expect, it } from 'vitest';
import { dayState } from '../src/features/calendar/day-state.ts';

const today = '2026-11-07';
const handle = 'alice';
const view = (date: string) => `/users/alice/diaries/${date}`;
const flags = [false, true];

describe('dayState (013、data-model.md・contracts/ui.md の表)', () => {
  it('own only: orange fill, spoken as a diary, links to the date screen (US2-1)', () => {
    expect(dayState({ date: '2026-11-03', today, own: true, following: false, favorite: false, handle })).toEqual({
      kind: 'own',
      className: 'day has-diary',
      label: '11月3日 絵日記あり',
      to: view('2026-11-03'),
    });
  });

  it('own and following: orange fill with the dot mark, spoken with both (US2-3)', () => {
    expect(dayState({ date: '2026-11-03', today, own: true, following: true, favorite: false, handle })).toEqual({
      kind: 'own-and-following',
      className: 'day has-diary has-following',
      label: '11月3日 絵日記あり みんなの日記あり',
      to: view('2026-11-03'),
    });
  });

  it('following only: yellow-orange with a dashed frame, links to the date screen (US2-2、US1-5)', () => {
    expect(dayState({ date: '2026-11-03', today, own: false, following: true, favorite: false, handle })).toEqual({
      kind: 'following',
      className: 'day following-only has-following',
      label: '11月3日 みんなの日記あり',
      to: view('2026-11-03'),
    });
  });

  it('neither: no mark, links straight to the editor (US1-7、FR-012)', () => {
    expect(dayState({ date: '2026-11-03', today, own: false, following: false, favorite: false, handle })).toEqual({
      kind: 'none',
      className: 'day',
      label: '11月3日 絵日記を書く',
      to: '/diaries/new?date=2026-11-03',
    });
  });

  it('future: no mark and no link, whatever the flags (US2-4)', () => {
    for (const own of flags) {
      for (const following of flags) {
        for (const favorite of flags) {
          expect(dayState({ date: '2026-11-08', today, own, following, favorite, handle })).toEqual({
            kind: 'future',
            className: 'day future',
            label: '11月8日',
            to: null,
          });
        }
      }
    }
  });

  it('treats today as a past date', () => {
    expect(dayState({ date: today, today, own: false, following: true, favorite: false, handle }).to).toBe(view(today));
    expect(dayState({ date: today, today, own: false, following: false, favorite: false, handle }).kind).toBe('none');
  });

  it('adds the favorite class and the spoken suffix after the own diary labels (US2-6)', () => {
    const own = dayState({ date: '2026-11-03', today, own: true, following: false, favorite: true, handle });
    expect(own.className).toBe('day has-diary favorite');
    expect(own.label).toBe('11月3日 絵日記あり お気に入り');
    const both = dayState({ date: '2026-11-03', today, own: true, following: true, favorite: true, handle });
    expect(both.className).toBe('day has-diary has-following favorite');
    expect(both.label).toBe('11月3日 絵日記あり みんなの日記あり お気に入り');
  });

  it('never shows favorite without an own diary', () => {
    const s = dayState({ date: '2026-11-03', today, own: false, following: true, favorite: true, handle });
    expect(s.className).not.toContain('favorite');
    expect(s.label).not.toContain('お気に入り');
  });

  // 全組み合わせ(SC-003): 過去・当日で4種類が区別でき、読み上げに書き手・件数が入らない(US2-9)
  it('gives every combination a distinct kind per own/following and never leaks a writer or count', () => {
    const kinds = new Set<string>();
    for (const date of ['2026-11-03', today]) {
      for (const own of flags) {
        for (const following of flags) {
          for (const favorite of flags) {
            const s = dayState({ date, today, own, following, favorite, handle });
            kinds.add(`${String(own)}-${String(following)}:${s.kind}`);
            expect(s.label).not.toMatch(/\d+\s*(件|人)/);
            expect(s.label).not.toMatch(/さん/);
            expect(s.label).toMatch(/^11月\d+日/);
          }
        }
      }
    }
    expect([...kinds].sort()).toEqual(['false-false:none', 'false-true:following', 'true-false:own', 'true-true:own-and-following']);
  });
});
