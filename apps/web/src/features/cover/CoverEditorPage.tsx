// 035・038 contracts/ui.md §3: 表紙・裏表紙の編集画面(面の引数で切り替える。同じ部品・同じ規則)。飾りの追加・移動・大きさ・重なり順・削除を、ドラッグ・ピンチ・キーボード・ボタンのどれでもできる
import { useCallback, useEffect, useReducer, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  COVER_API_PATHS,
  COVER_DECORATION_MAX,
  COVER_MOVE_STEP,
  COVER_MOVE_STEP_LARGE,
  COVER_SIZE_FACTOR,
  COVER_TEXT_MAX,
  graphemeLength,
  type CoverDecoration,
  type CoverDecorations,
  type CoverSide,
} from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { clearCoverDraft, loadCoverDraft, saveCoverDraft } from '../../lib/draft-store.ts';
import { useLeaveGuard } from '../../lib/use-leave-guard.ts';
import { BackCover, FrontCover } from '../notebook/Covers.tsx';
import { dirty, editorReducer, initialEditorState, prepareSave, type EditorNotice } from './cover-editor-state.ts';
import { useCoverGestures } from './use-cover-gestures.ts';

/** 下書きの書き込みの間引き(ボタン・キー・文字の変更)。ドラッグ・ピンチは操作の終わりで書く */
const DRAFT_DEBOUNCE_MS = 300;

/** 面ごとの文言(1か所にまとめる。038 FR-013) */
const SIDE_TEXT = {
  front: {
    heading: '表紙を編集',
    leave: '保存していない表紙の編集があります。この画面を離れますか?',
    draft: '保存していない表紙の編集があります。',
    view: '表紙を見る',
  },
  back: {
    heading: '裏表紙を編集',
    leave: '保存していない裏表紙の編集があります。この画面を離れますか?',
    draft: '保存していない裏表紙の編集があります。',
    view: '裏表紙を見る',
  },
} as const satisfies Record<CoverSide, { heading: string; leave: string; draft: string; view: string }>;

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

export function CoverEditorPage({ side }: { side: CoverSide }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    api<CoverDecorations>(COVER_API_PATHS[side], { signal: controller.signal }).then(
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
  }, [side]);

  return (
    <section className="cover-editor">
      <h1>{SIDE_TEXT[side].heading}</h1>
      {load.kind === 'failed' && <ErrorMessage error={load.error} />}
      {load.kind === 'loading' && <p>読み込んでいます</p>}
      {load.kind === 'ready' && <Editor side={side} saved={load.saved} />}
    </section>
  );
}

function Editor({ side, saved }: { side: CoverSide; saved: CoverDecorations['decorations'] }) {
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

  // 下書き(US5)。開いたときに読み、あれば「復元する」「破棄する」を出す。読み終わるまでは書かない・消さない
  const [draftPrompt, setDraftPrompt] = useState<CoverDecoration[] | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);
  /** 下書きを読めなかった(規則を満たさない)。壊れた下書きを自動では上書きも削除もしない */
  const [draftBroken, setDraftBroken] = useState(false);
  const [draftError, setDraftError] = useState(false);
  /** ドラッグ・ピンチの途中。この間は下書きを書かない */
  const gesturingRef = useRef(false);
  const latestItemsRef = useRef(state.items);
  latestItemsRef.current = state.items;
  const pendingWriteRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 保存の成功・キャンセルで離れる途中。これ以降は下書きを書かない(消した後に書き戻さない。US5-4) */
  const closingRef = useRef(false);
  /** 下書きの書き込み・削除は順番に1つずつ行う(遅れて終わった書き込みが削除の後に残らないように) */
  const draftOpsRef = useRef<Promise<unknown>>(Promise.resolve());
  const enqueueDraftOp = useCallback(<T,>(operation: () => Promise<T>): Promise<T> => {
    const result = draftOpsRef.current.then(operation);
    draftOpsRef.current = result.catch(() => undefined);
    return result;
  }, []);
  const stopPendingWrite = () => {
    if (pendingWriteRef.current) clearTimeout(pendingWriteRef.current);
    pendingWriteRef.current = null;
  };

  useEffect(() => {
    let cancelled = false;
    loadCoverDraft(me.handle, side).then(
      (draft) => {
        if (cancelled) return;
        if (draft) setDraftPrompt(draft);
        setDraftChecked(true);
      },
      () => {
        if (cancelled) return;
        setDraftBroken(true);
        setDraftChecked(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [me.handle, side]);

  const isDirty = dirty(state);
  const writeDraft = useCallback(
    (items: CoverDecoration[]) => {
      if (closingRef.current) return;
      enqueueDraftOp(() => saveCoverDraft(me.handle, side, items)).then(
        () => {
          setDraftError(false);
        },
        () => {
          setDraftError(true);
        },
      );
    },
    [me.handle, side, enqueueDraftOp],
  );
  const writable = draftChecked && draftPrompt === null && !draftBroken && leaving === null;
  // 変更があれば、最後の変更から 300ms 後に1回書く。保存済みと同じに戻ったら消す
  useEffect(() => {
    if (!writable || gesturingRef.current) return;
    if (!isDirty) {
      enqueueDraftOp(() => clearCoverDraft(me.handle, side)).catch(() => {
        setDraftError(true);
      });
      return;
    }
    pendingWriteRef.current = setTimeout(() => {
      pendingWriteRef.current = null;
      writeDraft(latestItemsRef.current);
    }, DRAFT_DEBOUNCE_MS);
    return () => {
      if (pendingWriteRef.current) clearTimeout(pendingWriteRef.current);
      pendingWriteRef.current = null;
    };
  }, [state.items, isDirty, writable, me.handle, side, writeDraft, enqueueDraftOp]);
  // 画面を離れる前(pagehide)は、間引きの待ちを待たずに書く
  useEffect(() => {
    const onPageHide = () => {
      if (writable && isDirty) writeDraft(latestItemsRef.current);
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [writable, isDirty, writeDraft]);

  useLeaveGuard(dirty(state) && leaving === null, SIDE_TEXT[side].leave);
  useEffect(() => {
    if (leaving !== null && removedCount === 0) void navigate(`/users/${me.handle}?cover=${side}`);
  }, [leaving, removedCount, me.handle, side, navigate]);

  const dirtyRef = useRef(false);
  dirtyRef.current = isDirty;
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
    begin: () => {
      gesturingRef.current = true;
    },
    end: () => {
      gesturingRef.current = false;
      stopPendingWrite();
      if (writable && dirtyRef.current) writeDraft(latestItemsRef.current);
    },
  });

  const selectedItem = state.selected === null ? undefined : state.items[state.selected];
  // 下書きを確かめている間・復元を問いかけている間・保存している間は、編集できない(編集が下書きに書かれずに、あとの復元・破棄・保存の成功で失われるのを防ぐ。憲章 IV、FR-022)
  const locked = !draftChecked || draftPrompt !== null || saving || leaving !== null;
  const full = state.items.length >= COVER_DECORATION_MAX;
  const none = selectedItem === undefined || locked;

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      // 入力欄の中のキーは文字の編集のために使う(飾りを動かさない・消さない)
      if (locked) return;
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
    [state.selected, locked],
  );

  const save = async () => {
    const { decorations, removed } = prepareSave(state);
    setSaving(true);
    setSaveError(null);
    try {
      await api<CoverDecorations>(COVER_API_PATHS[side], { method: 'PUT', json: { decorations } });
      // 保存できたら、端末の下書きを消す(US5-4)。消せなくても保存は成功している
      closingRef.current = true;
      stopPendingWrite();
      await enqueueDraftOp(() => clearCoverDraft(me.handle, side)).catch(() => {
        setDraftError(true);
      });
      dispatch({ type: 'saved', decorations });
      setRemovedCount(removed);
      setLeaving('saved');
    } catch (error) {
      setSaveError(error instanceof ApiError && error.status === 0 ? 'インターネットに接続してから、もう一度保存してください' : '保存できませんでした');
    } finally {
      setSaving(false);
    }
  };

  /** キャンセル: 保存せず、端末の下書きを消して表紙へ戻る(確認なし。US1-8、US5-4) */
  const cancel = async () => {
    closingRef.current = true;
    stopPendingWrite();
    await enqueueDraftOp(() => clearCoverDraft(me.handle, side)).catch(() => {
      setDraftError(true);
    });
    setLeaving('cancelled');
  };

  const restoreDraft = () => {
    if (draftPrompt) dispatch({ type: 'restore', decorations: draftPrompt });
    setDraftPrompt(null);
  };

  const discardDraft = () => {
    setDraftPrompt(null);
    dispatch({ type: 'discard' });
    enqueueDraftOp(() => clearCoverDraft(me.handle, side)).catch(() => {
      setDraftError(true);
    });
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
      : draftBroken
        ? '保存していない編集を読み込めませんでした'
        : draftError
          ? '下書きを端末に保存できませんでした'
          : state.notice && state.notice !== 'removed_empty'
        ? noticeText(state.notice, text)
        : full
          ? noticeText('limit', text)
          : '';

  const editing = {
    selected: state.selected,
    onSelect: (index: number) => {
      dispatch({ type: 'select', index });
    },
  };

  const moveButton = (label: string, dx: number, dy: number) => (
    <button type="button" disabled={none} onClick={() => { dispatch({ type: 'moveBy', dx, dy }); }}>
      {label}
    </button>
  );

  return (
    <div onKeyDown={onKeyDown}>
      {draftPrompt && (
        <p className="cover-editor__draft">
          {SIDE_TEXT[side].draft}
          <button type="button" onClick={restoreDraft}>
            復元する
          </button>
          <button type="button" onClick={discardDraft}>
            破棄する
          </button>
        </p>
      )}
      <div
        className="cover-editor__board"
        ref={boardRef}
        inert={locked}
        onPointerDown={gestures.onPointerDown}
        onPointerMove={gestures.onPointerMove}
        onPointerUp={gestures.onPointerUp}
        onPointerCancel={gestures.onPointerCancel}
      >
        {side === 'front' ? (
          <FrontCover owner={me} avatarVersion={0} decorations={state.items} editing={editing} />
        ) : (
          <BackCover decorations={state.items} editing={editing} />
        )}
      </div>
      <div className="cover-editor__controls">
        <label className="cover-editor__input">
          <span className="visually-hidden">飾りの文字</span>
          <input type="text" aria-label="飾りの文字" disabled={locked} value={text} onChange={(e) => { setText(e.target.value); }} autoComplete="off" />
        </label>
        <button type="button" disabled={full || locked} onClick={() => { add('text'); }}>
          テキストを追加
        </button>
        <button type="button" disabled={full || locked} onClick={() => { add('emoji'); }}>
          絵文字を追加
        </button>
        <button type="button" disabled={selectedItem?.kind !== 'text' || locked} onClick={() => { dispatch({ type: 'editText', text }); }}>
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
        <button type="button" className="cover-editor__save" disabled={locked} onClick={() => void save()}>
          保存
        </button>
        <button type="button" disabled={saving || leaving !== null} onClick={() => void cancel()}>
          キャンセル
        </button>
      </div>
      <p role="status">{message}</p>
      {leaving === 'saved' && removedCount > 0 && <Link to={`/users/${me.handle}?cover=${side}`}>{SIDE_TEXT[side].view}</Link>}
      {saveError && (
        <p role="alert" className="error">
          {saveError}
        </p>
      )}
    </div>
  );
}
