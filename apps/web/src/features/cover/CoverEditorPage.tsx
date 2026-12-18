// 035 contracts/ui.md §3: 表紙の編集画面。飾りの追加・移動・大きさ・重なり順・削除を、ドラッグ・ピンチ・キーボード・ボタンのどれでもできる
import { useCallback, useEffect, useReducer, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  COVER_DECORATION_MAX,
  COVER_MOVE_STEP,
  COVER_MOVE_STEP_LARGE,
  COVER_SIZE_FACTOR,
  COVER_TEXT_MAX,
  graphemeLength,
  type CoverDecorations,
} from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { useLeaveGuard } from '../../lib/use-leave-guard.ts';
import { FrontCover } from '../notebook/Covers.tsx';
import { dirty, editorReducer, initialEditorState, prepareSave, type EditorNotice } from './cover-editor-state.ts';
import { useCoverGestures } from './use-cover-gestures.ts';

const LEAVE_MESSAGE = '保存していない表紙の編集があります。この画面を離れますか?';

type Load = { kind: 'loading' } | { kind: 'failed'; error: unknown } | { kind: 'ready'; saved: CoverDecorations['decorations'] };

function noticeText(notice: EditorNotice, input: string): string {
  switch (notice) {
    case 'limit':
      return `飾りは ${String(COVER_DECORATION_MAX)} 個までです`;
    case 'not_single_emoji':
      return '絵文字は1つだけ入れてください。文字はテキストとして追加してください';
    case 'too_long':
      return graphemeLength(input) > COVER_TEXT_MAX ? `${String(COVER_TEXT_MAX)} 文字までです` : '文字が長すぎます';
    case 'empty':
      return '文字を入力してください';
    case 'invalid_char':
      return '改行や制御文字は使えません';
    case 'removed_empty':
      return '';
  }
}

export function CoverEditorPage() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    api<CoverDecorations>('/me/cover', { signal: controller.signal }).then(
      (cover) => {
        setLoad({ kind: 'ready', saved: cover.decorations });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: 'failed', error });
      },
    );
    return () => {
      controller.abort();
    };
  }, []);

  return (
    <section className="cover-editor">
      <h1>表紙を編集</h1>
      {load.kind === 'failed' && <ErrorMessage error={load.error} />}
      {load.kind === 'loading' && <p>読み込んでいます</p>}
      {load.kind === 'ready' && <Editor saved={load.saved} />}
    </section>
  );
}

function Editor({ saved }: { saved: CoverDecorations['decorations'] }) {
  const me = useMe();
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(editorReducer, saved, initialEditorState);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [removedCount, setRemovedCount] = useState(0);
  /** 保存・キャンセルで画面を離れる(確認を出さない)。副作用の中で移動し、確認の判定が新しい値になってから動く */
  const [leaving, setLeaving] = useState<'saved' | 'cancelled' | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);

  useLeaveGuard(dirty(state) && leaving === null, LEAVE_MESSAGE);
  useEffect(() => {
    if (leaving !== null && removedCount === 0) void navigate(`/users/${me.handle}?cover=front`);
  }, [leaving, removedCount, me.handle, navigate]);

  const gestures = useCoverGestures({
    itemAt: (index) => state.items[index],
    select: (index) => {
      dispatch({ type: 'select', index });
    },
    moveTo: (x, y) => {
      dispatch({ type: 'moveTo', x, y });
    },
    resizeTo: (size) => {
      dispatch({ type: 'resizeTo', size });
    },
    end: () => undefined,
  });

  const selectedItem = state.selected === null ? undefined : state.items[state.selected];
  const full = state.items.length >= COVER_DECORATION_MAX;
  const none = selectedItem === undefined;

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      // 入力欄の中のキーは文字の編集のために使う(飾りを動かさない・消さない)
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const step = event.shiftKey ? COVER_MOVE_STEP_LARGE : COVER_MOVE_STEP;
      const arrows: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const move = arrows[event.key];
      if (event.key === 'Escape') {
        dispatch({ type: 'deselect' });
      } else if (state.selected === null) {
        return;
      } else if (move) {
        dispatch({ type: 'moveBy', dx: move[0], dy: move[1] });
      } else if (event.key === '+' || event.key === '=') {
        dispatch({ type: 'scale', factor: COVER_SIZE_FACTOR });
      } else if (event.key === '-') {
        dispatch({ type: 'scale', factor: 1 / COVER_SIZE_FACTOR });
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        dispatch({ type: 'remove' });
      } else {
        return;
      }
      event.preventDefault();
    },
    [state.selected],
  );

  const save = async () => {
    const { decorations, removed } = prepareSave(state);
    setSaving(true);
    setSaveError(null);
    try {
      await api<CoverDecorations>('/me/cover', { method: 'PUT', json: { decorations } });
      dispatch({ type: 'saved', decorations });
      setRemovedCount(removed);
      setLeaving('saved');
    } catch (error) {
      setSaveError(error instanceof ApiError && error.status === 0 ? 'インターネットに接続してから、もう一度保存してください' : '保存できませんでした');
    } finally {
      setSaving(false);
    }
  };

  /** 追加できたときだけ入力欄を空にする(拒否されたら、直せるように残す) */
  const add = (kind: 'text' | 'emoji') => {
    const action = { type: 'add', kind, text } as const;
    if (editorReducer(state, action).items.length > state.items.length) setText('');
    dispatch(action);
  };

  const message =
    leaving === 'saved'
      ? removedCount > 0
        ? `空白だけの飾りを ${String(removedCount)} 個除いて保存しました`
        : '保存しました'
      : state.notice && state.notice !== 'removed_empty'
        ? noticeText(state.notice, text)
        : full
          ? noticeText('limit', text)
          : '';

  const moveButton = (label: string, dx: number, dy: number) => (
    <button type="button" disabled={none} onClick={() => { dispatch({ type: 'moveBy', dx, dy }); }}>
      {label}
    </button>
  );

  return (
    <div onKeyDown={onKeyDown}>
      <div
        className="cover-editor__board"
        ref={boardRef}
        onPointerDown={gestures.onPointerDown}
        onPointerMove={gestures.onPointerMove}
        onPointerUp={gestures.onPointerUp}
        onPointerCancel={gestures.onPointerCancel}
      >
        <FrontCover
          owner={me}
          avatarVersion={0}
          decorations={state.items}
          editing={{
            selected: state.selected,
            onSelect: (index) => {
              dispatch({ type: 'select', index });
            },
          }}
        />
      </div>
      <div className="cover-editor__controls">
        <label className="cover-editor__input">
          <span className="visually-hidden">飾りの文字</span>
          <input type="text" aria-label="飾りの文字" value={text} onChange={(e) => { setText(e.target.value); }} autoComplete="off" />
        </label>
        <button type="button" disabled={full} onClick={() => { add('text'); }}>
          テキストを追加
        </button>
        <button type="button" disabled={full} onClick={() => { add('emoji'); }}>
          絵文字を追加
        </button>
        <button type="button" disabled={selectedItem?.kind !== 'text'} onClick={() => { dispatch({ type: 'editText', text }); }}>
          文字を変更
        </button>
        {moveButton('上へ', 0, -COVER_MOVE_STEP)}
        {moveButton('下へ', 0, COVER_MOVE_STEP)}
        {moveButton('左へ', -COVER_MOVE_STEP, 0)}
        {moveButton('右へ', COVER_MOVE_STEP, 0)}
        <button type="button" disabled={none} onClick={() => { dispatch({ type: 'scale', factor: COVER_SIZE_FACTOR }); }}>
          大きく
        </button>
        <button type="button" disabled={none} onClick={() => { dispatch({ type: 'scale', factor: 1 / COVER_SIZE_FACTOR }); }}>
          小さく
        </button>
        <button type="button" disabled={none} onClick={() => { dispatch({ type: 'toFront' }); }}>
          最前面へ
        </button>
        <button type="button" disabled={none} onClick={() => { dispatch({ type: 'toBack' }); }}>
          最背面へ
        </button>
        <button type="button" disabled={none} onClick={() => { dispatch({ type: 'remove' }); }}>
          削除
        </button>
        <button type="button" className="cover-editor__save" disabled={saving || leaving !== null} onClick={() => void save()}>
          保存
        </button>
        <button type="button" disabled={saving || leaving !== null} onClick={() => { setLeaving('cancelled'); }}>
          キャンセル
        </button>
      </div>
      <p role="status">{message}</p>
      {leaving === 'saved' && removedCount > 0 && <Link to={`/users/${me.handle}?cover=front`}>表紙を見る</Link>}
      {saveError && (
        <p role="alert" className="error">
          {saveError}
        </p>
      )}
    </div>
  );
}
