// 035 data-model.md §5: 編集画面の状態(純粋な reducer)
import { describe, expect, it } from 'vitest';
import { COVER_DECORATION_MAX, COVER_SIZE_DEFAULT, type CoverDecoration } from '@diary/shared';
import { dirty, editorReducer, initialEditorState, prepareSave, type EditorAction, type EditorState } from '../src/features/cover/cover-editor-state.ts';

const deco = (text: string, over: Partial<CoverDecoration> = {}): CoverDecoration => ({ kind: 'text', text, x: 0.5, y: 0.5, size: 0.12, ...over });
const run = (state: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, state);
const empty = () => initialEditorState([]);

describe('add (FR-003, FR-009, FR-010)', () => {
  it('adds a text decoration at the centre with the default size, at the end, and selects it', () => {
    const s = run(initialEditorState([deco('a')]), { type: 'add', kind: 'text', text: '2027年の日記' });
    expect(s.items).toEqual([deco('a'), { kind: 'text', text: '2027年の日記', x: 0.5, y: 0.5, size: COVER_SIZE_DEFAULT }]);
    expect(s.selected).toBe(1);
    expect(s.notice).toBeNull();
  });

  it('adds an emoji only when it is a single emoji', () => {
    const ok = run(empty(), { type: 'add', kind: 'emoji', text: '🌸' });
    expect(ok.items).toEqual([{ kind: 'emoji', text: '🌸', x: 0.5, y: 0.5, size: COVER_SIZE_DEFAULT }]);
    for (const bad of ['a', '🌸🌸', '']) {
      const s = run(empty(), { type: 'add', kind: 'emoji', text: bad });
      expect(s.items, bad).toEqual([]);
      expect(s.notice, bad).toBe('not_single_emoji');
    }
  });

  it('does not add a blank text, an over-long text, or a text with a line break', () => {
    expect(run(empty(), { type: 'add', kind: 'text', text: '   ' }).items).toEqual([]);
    expect(run(empty(), { type: 'add', kind: 'text', text: 'あ'.repeat(51) })).toMatchObject({ items: [], notice: 'too_long' });
    expect(run(empty(), { type: 'add', kind: 'text', text: `a${'́'.repeat(200)}` })).toMatchObject({ items: [], notice: 'too_long' });
    expect(run(empty(), { type: 'add', kind: 'text', text: 'a\nb' })).toMatchObject({ items: [], notice: 'invalid_char' });
  });

  it('does not add the 21st decoration (limit)', () => {
    const full = initialEditorState(Array.from({ length: COVER_DECORATION_MAX }, () => deco('a')));
    const s = run(full, { type: 'add', kind: 'text', text: 'b' });
    expect(s.items).toHaveLength(COVER_DECORATION_MAX);
    expect(s.notice).toBe('limit');
  });
});

describe('select / deselect', () => {
  it('changes the selection, ignoring positions out of range', () => {
    const s = initialEditorState([deco('a'), deco('b')]);
    expect(run(s, { type: 'select', index: 1 }).selected).toBe(1);
    expect(run(s, { type: 'select', index: 1 }, { type: 'deselect' }).selected).toBeNull();
    expect(run(s, { type: 'select', index: 5 }).selected).toBeNull();
  });
});

describe('move and resize (FR-005, FR-006)', () => {
  const selected = () => run(initialEditorState([deco('a')]), { type: 'select', index: 0 });

  it('moveTo puts the centre and keeps it in 0〜1', () => {
    expect(run(selected(), { type: 'moveTo', x: 0.2, y: 0.9 }).items[0]).toMatchObject({ x: 0.2, y: 0.9 });
    expect(run(selected(), { type: 'moveTo', x: -3, y: 7 }).items[0]).toMatchObject({ x: 0, y: 1 });
  });

  it('moveBy adds a delta and keeps it in 0〜1', () => {
    expect(run(selected(), { type: 'moveBy', dx: 0.02, dy: -0.1 }).items[0]).toMatchObject({ x: 0.52, y: 0.4 });
    expect(run(selected(), { type: 'moveBy', dx: 5, dy: -5 }).items[0]).toMatchObject({ x: 1, y: 0 });
  });

  it('resizeTo and scale keep the size in 0.05〜1', () => {
    expect(run(selected(), { type: 'resizeTo', size: 0.3 }).items[0]?.size).toBe(0.3);
    expect(run(selected(), { type: 'resizeTo', size: 9 }).items[0]?.size).toBe(1);
    expect(run(selected(), { type: 'resizeTo', size: 0 }).items[0]?.size).toBe(0.05);
    expect(run(selected(), { type: 'scale', factor: 1.2 }).items[0]?.size).toBeCloseTo(0.144);
    expect(run(selected(), { type: 'scale', factor: 100 }).items[0]?.size).toBe(1);
    expect(run(selected(), { type: 'scale', factor: 0.001 }).items[0]?.size).toBe(0.05);
  });

  it('does nothing when no decoration is selected', () => {
    const s = initialEditorState([deco('a')]);
    expect(run(s, { type: 'moveTo', x: 0.1, y: 0.1 }).items).toEqual(s.items);
    expect(run(s, { type: 'scale', factor: 2 }).items).toEqual(s.items);
  });
});

describe('prepareSave (FR-010)', () => {
  it('removes blank texts, counts them, and rounds values to 4 decimal places', () => {
    const s = initialEditorState([deco('a', { x: 0.123456789, size: 0.1234567 }), deco('   '), deco('b')]);
    const r = prepareSave(s);
    expect(r.removed).toBe(1);
    expect(r.decorations).toEqual([deco('a', { x: 0.1235, size: 0.1235 }), deco('b')]);
  });

  it('removes nothing when all are fine', () => {
    expect(prepareSave(initialEditorState([deco('a')]))).toEqual({ decorations: [deco('a')], removed: 0 });
  });
});

describe('dirty', () => {
  it('is true only when items differ from saved', () => {
    const s = initialEditorState([deco('a')]);
    expect(dirty(s)).toBe(false);
    const moved = run(s, { type: 'select', index: 0 }, { type: 'moveBy', dx: 0.02, dy: 0 });
    expect(dirty(moved)).toBe(true);
    // 浮動小数点の誤差で、元に戻したのに変更ありにならない(操作の結果は小数第4位に丸める)
    expect(dirty(run(moved, { type: 'moveBy', dx: -0.02, dy: 0 }))).toBe(false);
  });

  it('is false again when the values equal the saved ones', () => {
    const s = initialEditorState([deco('a')]);
    expect(dirty(run(s, { type: 'restore', decorations: [deco('a')] }))).toBe(false);
    expect(dirty(run(s, { type: 'restore', decorations: [] }))).toBe(true);
  });
});

describe('editText / remove / toFront / toBack (US2, FR-007)', () => {
  const three = () => initialEditorState([deco('a'), deco('b'), deco('c')]);

  it('editText changes only a selected text decoration, and refuses the 51st grapheme', () => {
    const s = run(three(), { type: 'select', index: 1 }, { type: 'editText', text: '書き換え' });
    expect(s.items.map((d) => d.text)).toEqual(['a', '書き換え', 'c']);
    const refused = run(s, { type: 'editText', text: 'あ'.repeat(51) });
    expect(refused.items).toEqual(s.items);
    expect(refused.notice).toBe('too_long');
    const emoji = run(initialEditorState([deco('🌸', { kind: 'emoji' })]), { type: 'select', index: 0 }, { type: 'editText', text: 'x' });
    expect(emoji.items[0]?.text).toBe('🌸');
  });

  it('remove drops the selected one and clears the selection', () => {
    const s = run(three(), { type: 'select', index: 1 }, { type: 'remove' });
    expect(s.items.map((d) => d.text)).toEqual(['a', 'c']);
    expect(s.selected).toBeNull();
    expect(run(three(), { type: 'remove' }).items).toHaveLength(3);
  });

  it('toFront / toBack move it to the end / start of the array and keep it selected', () => {
    const front = run(three(), { type: 'select', index: 0 }, { type: 'toFront' });
    expect(front.items.map((d) => d.text)).toEqual(['b', 'c', 'a']);
    expect(front.selected).toBe(2);
    const back = run(three(), { type: 'select', index: 2 }, { type: 'toBack' });
    expect(back.items.map((d) => d.text)).toEqual(['c', 'a', 'b']);
    expect(back.selected).toBe(0);
  });
});
