// 035 data-model.md §5: 表紙の編集画面の状態。純粋な reducer で扱い、規則は @diary/shared の cover.ts を使う(憲章 VII)
import {
  COVER_DECORATION_MAX,
  COVER_SIZE_DEFAULT,
  clampCenter,
  clampSize,
  coverDecorationSchema,
  type CoverDecoration,
} from '@diary/shared';

export type EditorNotice = 'limit' | 'not_single_emoji' | 'too_long' | 'empty' | 'invalid_char' | 'removed_empty';

export type EditorState = {
  /** 開いたときに読み込んだ保存済みの集まり(比較用) */
  saved: CoverDecoration[];
  /** 編集中の集まり(配列の順番が重なり順。末尾が最前面) */
  items: CoverDecoration[];
  /** 選んでいる飾りの位置 */
  selected: number | null;
  /** 上限・不正な絵文字・空の飾りの除外などの知らせ */
  notice: EditorNotice | null;
};

export type EditorAction =
  | { type: 'add'; kind: 'text' | 'emoji'; text: string }
  | { type: 'select'; index: number }
  | { type: 'deselect' }
  | { type: 'moveTo'; x: number; y: number }
  | { type: 'moveBy'; dx: number; dy: number }
  | { type: 'resizeTo'; size: number }
  | { type: 'scale'; factor: number }
  | { type: 'editText'; text: string }
  | { type: 'remove' }
  | { type: 'toFront' }
  | { type: 'toBack' }
  | { type: 'restore'; decorations: CoverDecoration[] }
  | { type: 'discard' }
  | { type: 'saved'; decorations: CoverDecoration[] }
  | { type: 'notify'; notice: EditorNotice | null };

export const initialEditorState = (saved: CoverDecoration[]): EditorState => ({ saved, items: saved, selected: null, notice: null });

/** 画面に出す値と保存する値は小数第4位まで(操作の誤差で「変更あり」にならないように) */
const round4 = (v: number) => Math.round(v * 10_000) / 10_000;

const NOTICES = new Set<EditorNotice>(['too_long', 'not_single_emoji', 'empty', 'invalid_char']);

/** text の規則の違反を知らせの種類にする。満たしていれば null */
function noticeFor(kind: 'text' | 'emoji', text: string): EditorNotice | null {
  const result = coverDecorationSchema.safeParse({ kind, text, x: 0.5, y: 0.5, size: COVER_SIZE_DEFAULT });
  if (result.success) return null;
  const code = result.error.issues.find((i) => i.path[0] === 'text')?.message as EditorNotice | undefined;
  return code && NOTICES.has(code) ? code : 'invalid_char';
}

/** 選んでいる飾りだけを変える。選んでいなければ何もしない */
function updateSelected(s: EditorState, change: (d: CoverDecoration) => CoverDecoration): EditorState {
  const index = s.selected;
  if (index === null || !s.items[index]) return s;
  return { ...s, items: s.items.map((d, i) => (i === index ? change(d) : d)), notice: null };
}

export function editorReducer(s: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'add': {
      if (s.items.length >= COVER_DECORATION_MAX) return { ...s, notice: 'limit' };
      const notice = noticeFor(action.kind, action.text);
      if (notice) return { ...s, notice };
      const item: CoverDecoration = { kind: action.kind, text: action.text, x: 0.5, y: 0.5, size: COVER_SIZE_DEFAULT };
      return { ...s, items: [...s.items, item], selected: s.items.length, notice: null };
    }
    case 'select':
      return s.items[action.index] ? { ...s, selected: action.index, notice: null } : s;
    case 'deselect':
      return { ...s, selected: null };
    case 'moveTo':
      return updateSelected(s, (d) => ({ ...d, x: round4(clampCenter(action.x)), y: round4(clampCenter(action.y)) }));
    case 'moveBy':
      return updateSelected(s, (d) => ({ ...d, x: round4(clampCenter(d.x + action.dx)), y: round4(clampCenter(d.y + action.dy)) }));
    case 'resizeTo':
      return updateSelected(s, (d) => ({ ...d, size: round4(clampSize(action.size)) }));
    case 'scale':
      return updateSelected(s, (d) => ({ ...d, size: round4(clampSize(d.size * action.factor)) }));
    case 'editText': {
      const current = s.selected === null ? undefined : s.items[s.selected];
      if (current?.kind !== 'text') return s;
      const notice = noticeFor('text', action.text);
      if (notice) return { ...s, notice };
      return updateSelected(s, (d) => ({ ...d, text: action.text }));
    }
    case 'remove':
      if (s.selected === null) return s;
      return { ...s, items: s.items.filter((_, i) => i !== s.selected), selected: null, notice: null };
    case 'toFront':
    case 'toBack': {
      const index = s.selected;
      const picked = index === null ? undefined : s.items[index];
      if (index === null || !picked) return s;
      const others = s.items.filter((_, i) => i !== index);
      return action.type === 'toFront'
        ? { ...s, items: [...others, picked], selected: others.length, notice: null }
        : { ...s, items: [picked, ...others], selected: 0, notice: null };
    }
    case 'restore':
      return { ...s, items: action.decorations, selected: null, notice: null };
    case 'discard':
      return { ...s, items: s.saved, selected: null, notice: null };
    case 'saved':
      return { ...s, saved: action.decorations, items: action.decorations, selected: null };
    case 'notify':
      return { ...s, notice: action.notice };
  }
}

/** 保存する集まり: 空白だけのテキストを除き、値を小数第4位に丸める。除いた数も返す(FR-010) */
export function prepareSave(s: EditorState): { decorations: CoverDecoration[]; removed: number } {
  const kept = s.items.filter((d) => d.kind !== 'text' || d.text.trim().length > 0);
  return {
    decorations: kept.map((d) => ({ ...d, x: round4(d.x), y: round4(d.y), size: round4(d.size) })),
    removed: s.items.length - kept.length,
  };
}

const same = (a: CoverDecoration, b: CoverDecoration) =>
  a.kind === b.kind && a.text === b.text && a.x === b.x && a.y === b.y && a.size === b.size;

/** 保存していない変更があるか(下書きの保持と離れる前の確認に使う) */
export const dirty = (s: EditorState): boolean => s.items.length !== s.saved.length || s.items.some((d, i) => !same(d, s.saved[i] as CoverDecoration));
