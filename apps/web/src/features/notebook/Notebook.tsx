import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { diaryDateSchema, type LikeState, type NotebookSlice, type UserSummary } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { DiaryCard } from '../diary/DiaryView.tsx';
import { DiaryListItem } from '../social/DiaryListItem.tsx';
import { classifySwipe, FLIP_BUTTON_ATTRIBUTE, flipForKey } from './input.ts';
import {
  canFlip,
  consumeOwnWrite,
  flip,
  isFirst,
  isLast,
  likeChanged,
  loaded,
  loadFailed,
  openState,
  retry,
  turnEnded,
  turnLayers,
  wantsPrefetch,
  type Direction,
  type NotebookItem,
  type NotebookState,
  type Side,
} from './notebook-state.ts';

const LOAD_FAILED = '一覧を読み込めませんでした';
/** 開くときに読む件数と、先読みで読む件数(contracts/ui.md「読み込み」) */
const FIRST_LIMIT = 10;
const PREFETCH_LIMIT = 20;
/** めくる動き(約 400 ms)が終わらなかったときに、紙を片付けるまでの時間 */
const LEAF_TIMEOUT_MS = 1000;

const PAGE_UNAVAILABLE = 'このページは開けません。日記がないか、閲覧できません。';

/** 動きを減らす設定か。めくる瞬間に調べ、設定の変更にも追従する */
function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * 読み込んだ日記を画面の項目にする。件数のない応答は、空欄や 0 で表示せず読み込みの失敗にする(020 FR-012、憲章 VIII)。
 * 027: latestDate が null でも日付でもない応答も、空欄や今日の日付で補わず読み込みの失敗にする
 */
function toItems(slice: NotebookSlice): NotebookItem[] {
  if (!slice.items.every((d) => Number.isInteger(d.likeCount) && Number.isInteger(d.commentCount))) {
    throw new UserFacingError(LOAD_FAILED);
  }
  if (slice.latestDate !== null && !diaryDateSchema.safeParse(slice.latestDate).success) throw new UserFacingError(LOAD_FAILED);
  // 読み込みの1回ごとに1つ採る。同じ書き手は同じ URL になり、画像の取得は1回で済む(021)
  const avatarVersion = nextAvatarVersion();
  return slice.items.map((d) => ({ ...d, avatarVersion }));
}

/**
 * 1人のノート(023)。読み込んだ日記を1ページずつ表示し、ボタン・矢印キー・スワイプでめくる。
 * 持つのはこの部品の state だけで、端末のストレージ・サーバーには書かない(FR-015、FR-018)
 */
export function Notebook({ handle, owner, notFound, empty }: { handle: string; owner: UserSummary; notFound: string; empty: ReactNode }) {
  const nickname = owner.nickname;
  const [state, setState] = useState<NotebookState | null>(null);
  /** owner: 相手のノートを読めない(承認前など) / page: ?date= のページを読めない。理由は区別しない(FR-017) */
  const [gone, setGone] = useState<'owner' | 'page' | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlDate = searchParams.get('date');
  const urlDateValid = urlDate === null || diaryDateSchema.safeParse(urlDate).success;
  const [openError, setOpenError] = useState<unknown>(null);
  const [edgeErrors, setEdgeErrors] = useState<Partial<Record<Side, unknown>>>({});
  const stateRef = useRef<NotebookState | null>(null);
  const regionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  /** 024: めくりの枠の位置と大きさ(今の紙の外枠。.notebook__stage からの相対)。めくり始めに1回だけ測る */
  const [frame, setFrame] = useState<{ seq: number; style: CSSProperties } | null>(null);
  const prevRef = useRef<HTMLButtonElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  /** 古い応答を捨てるための世代(画面を離れたときも進める) */
  const generationRef = useRef(0);
  /** 同じ向きの読み込みを同時に1つにするための印 */
  const inflightRef = useRef<Record<Side, boolean>>({ older: false, newer: false });
  /** 開き直しの応答を待っている間は、続きの先読みを始めない(古い範囲に新しい範囲の日記が続かないように) */
  const openingRef = useRef(false);
  /** 開き直しが終わったとき、先読みをやり直すための印 */
  const [openedCount, setOpenedCount] = useState(0);
  /** 直前にボタンで押した向き。その向きが端になったら、反対側のボタンへフォーカスを移す */
  const pressedRef = useRef<Direction | null>(null);
  /** めくる操作をしたか。開いただけのときは URL を書き換えない */
  const interactedRef = useRef(false);
  /** 026: 自分が URL へ書いて、まだ反映されていない date(書いた順)。メモリだけに置く。外からの URL の変更と区別するため */
  const ownWritesRef = useRef<string[]>([]);

  const update = useCallback((next: (s: NotebookState) => NotebookState) => {
    const current = stateRef.current;
    if (!current) return;
    const value = next(current);
    stateRef.current = value;
    setState(value);
  }, []);

  /**
   * 開く。呼ぶのは、画面を開いたとき(handle が変わったときは呼び出し側が key で作り直す)と、
   * めくる操作以外で URL の date が変わったとき(「戻る」「進む」・リンク)だけ。めくるたびには開き直さない(監査 M1)
   */
  useEffect(() => {
    if (!urlDateValid) return;
    const current = stateRef.current;
    // めくりで自分が書いた date の反映なら、開き直さない(先に書いた古い date が後から反映されても、ページが戻らないように)。
    // 書き戻しの処理が、表示中の日付と URL が違えば改めて書く
    const { own, rest } = consumeOwnWrite(ownWritesRef.current, urlDate);
    ownWritesRef.current = rest;
    if (current && own) return;
    if (current && urlDate !== null && current.items[current.index]?.date === urlDate) return;
    const mine = ++generationRef.current;
    inflightRef.current = { older: false, newer: false };
    interactedRef.current = false;
    openingRef.current = true;
    const query = urlDate === null ? `limit=${String(FIRST_LIMIT)}` : `date=${urlDate}&limit=${String(FIRST_LIMIT)}`;
    api<NotebookSlice>(`/users/${encodeURIComponent(handle)}/notebook?${query}`)
      .then((slice) => {
        if (generationRef.current !== mine) return;
        const items = toItems(slice);
        const at = urlDate === null ? items.length - 1 : items.findIndex((d) => d.date === urlDate);
        const next = openState(items, slice.hasOlder, slice.hasNewer, slice.latestDate, Math.max(at, 0));
        stateRef.current = next;
        openingRef.current = false;
        setState(next);
        setOpenedCount((n) => n + 1);
        setGone(null);
        setOpenError(null);
        setEdgeErrors({});
      })
      .catch((error: unknown) => {
        if (generationRef.current !== mine) return;
        openingRef.current = false;
        if (error instanceof ApiError && error.status === 404) setGone(urlDate === null ? 'owner' : 'page');
        else setOpenError(error);
      });
  }, [handle, urlDate, urlDateValid]);

  // 画面を離れたら、読み込み中の応答を捨てる(めくるたびの URL の書き換えでは捨てない)
  useEffect(
    () => () => {
      generationRef.current += 1;
    },
    [],
  );

  /** 古い側・新しい側の続きを読む。成功で足し、失敗で印を付ける(日記と表示中のページは変えない) */
  const read = useCallback(
    (side: Side) => {
      const current = stateRef.current;
      if (!current || openingRef.current || inflightRef.current[side]) return;
      const edge = side === 'older' ? current.items[0] : current.items.at(-1);
      if (!edge) return;
      inflightRef.current[side] = true;
      const mine = generationRef.current;
      update((s) => retry(s, side));
      setEdgeErrors((prev) => ({ ...prev, [side]: undefined }));
      const key = side === 'older' ? 'before' : 'after';
      api<NotebookSlice>(`/users/${encodeURIComponent(handle)}/notebook?${key}=${edge.date}&limit=${String(PREFETCH_LIMIT)}`)
        .then((slice) => {
          if (generationRef.current !== mine) return;
          const added = toItems(slice);
          // 要求した端の日付が今の端と同じときだけ足す(違えば、範囲が入れ替わっているため捨てる。日記が飛ばないように)
          update((s) => {
            const nowEdge = side === 'older' ? s.items[0] : s.items.at(-1);
            return nowEdge?.date === edge.date ? loaded(s, side, added, side === 'older' ? slice.hasOlder : slice.hasNewer, slice.latestDate) : s;
          });
        })
        .catch((error: unknown) => {
          if (generationRef.current !== mine) return;
          setEdgeErrors((prev) => ({ ...prev, [side]: error }));
          update((s) => loadFailed(s, side, error instanceof ApiError && error.status === 404));
        })
        .finally(() => {
          if (generationRef.current === mine) inflightRef.current[side] = false;
        });
    },
    [handle, update],
  );

  // 端から3ページ以内に入ったら、その向きを先に読む
  const wanted = state ? wantsPrefetch(state) : null;
  useEffect(() => {
    if (wanted) read(wanted);
  }, [wanted, read, openedCount]);

  // めくった結果、表示中の日記の日付を URL の date に書く(履歴は増やさない)。仮のページでは書き換えない
  const shownDate = state?.items[state.index]?.date;
  useEffect(() => {
    if (!interactedRef.current || !shownDate || shownDate === urlDate) return;
    if (!ownWritesRef.current.includes(shownDate)) ownWritesRef.current.push(shownDate);
    setSearchParams({ date: shownDate }, { replace: true });
  }, [shownDate, urlDate, setSearchParams]);

  const turn = useCallback(
    (direction: Direction) => {
      interactedRef.current = true;
      update((s) => flip(s, direction, prefersReducedMotion()));
    },
    [update],
  );

  // キーボード(←/→)。フォーカスが body・ノートの領域・めくるボタンにあるときだけ
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = flipForKey(event, regionRef.current);
      const current = stateRef.current;
      if (!direction || !current || !canFlip(current, direction)) return;
      event.preventDefault();
      turn(direction);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [turn]);

  // 直前にボタンで押した向きが端になったら、反対側のボタンへフォーカスを移す(フォーカスを body に落とさない)
  useEffect(() => {
    const direction = pressedRef.current;
    if (!state || !direction || canFlip(state, direction)) return;
    pressedRef.current = null;
    const other = direction === 'prev' ? nextRef.current : prevRef.current;
    if (other && !other.disabled) other.focus();
  }, [state]);

  // 024: めくり始めに、今の紙(隣が仮のページのときは仮のページ)の外枠を測り、めくりの枠を同じ位置・大きさにする。
  // 描く前に測るため、位置のずれた枠は見えない
  const turnSeqForFrame = state?.turn?.seq;
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (turnSeqForFrame === undefined || !stage) return;
    const target = stage.querySelector('.notebook__page .diary-page') ?? stage.querySelector('.notebook__placeholder');
    if (!target) return;
    const box = target.getBoundingClientRect();
    const origin = stage.getBoundingClientRect();
    setFrame({ seq: turnSeqForFrame, style: { top: box.top - origin.top, left: box.left - origin.left, width: box.width, height: box.height } });
  }, [turnSeqForFrame]);

  // animationend が来ないとき(動きを無効にしたブラウザなど)も、紙が残って次のページを隠さないよう、時間で片付ける
  const turnSeq = state?.turn?.seq;
  useEffect(() => {
    if (turnSeq === undefined) return;
    const timer = setTimeout(() => {
      update((s) => turnEnded(s, turnSeq));
    }, LEAF_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [turnSeq, update]);

  // スワイプ(touch・pen)。縦のスクロールはブラウザに任せる(touch-action: pan-y)
  const startRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') return;
    startRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: PointerEvent) => {
    const from = startRef.current;
    startRef.current = null;
    if (!from || from.id !== event.pointerId) return;
    const direction = classifySwipe(event.clientX - from.x, event.clientY - from.y);
    const current = stateRef.current;
    if (direction && current && canFlip(current, direction)) turn(direction);
  };

  const likeFor = useCallback(
    (date: string) => (liked: LikeState) => {
      update((s) => likeChanged(s, date, liked));
    },
    [update],
  );

  if (!urlDateValid || gone === 'page') {
    return (
      <>
        <p>{PAGE_UNAVAILABLE}</p>
        <p>
          <Link to={`/users/${handle}`}>最新のページを開く</Link>
        </p>
      </>
    );
  }
  if (gone === 'owner') return <p>{notFound}</p>;
  if (openError) return <ErrorMessage error={openError} />;
  if (!state) return null;
  if (state.items.length === 0) return <p>{empty}</p>;

  const page = state.items[state.index];
  const placeholderSide: Side | null = state.index < 0 ? 'older' : state.index >= state.items.length ? 'newer' : null;
  const layers = turnLayers(state);
  const first = isFirst(state);
  const last = isLast(state);
  const announcement = page
    ? `${formatJapaneseDate(page.date)}のページ${first ? '。最初のページです' : ''}${last ? '。最後のページです' : ''}`
    : placeholderMessage(placeholderSide ? state[placeholderSide] : 'loading');

  return (
    <section role="region" aria-label={`${nickname}さんのノート`} className="notebook" ref={regionRef}>
      <div className="notebook__stage" ref={stageRef} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => (startRef.current = null)}>
        {page ? (
          <div className="notebook__page" key={page.date}>
            <DiaryListItem item={page} likes onLikeChange={likeFor(page.date)} />
          </div>
        ) : (
          placeholderSide && (
            <PlaceholderPage
              edge={state[placeholderSide]}
              error={edgeErrors[placeholderSide]}
              onRetry={() => {
                read(placeholderSide);
              }}
            />
          )
        )}
        {state.turn && layers && (
          <div
            className={`notebook__turn notebook__turn--${state.turn.direction}`}
            key={`turn-${String(state.turn.seq)}`}
            style={frame?.seq === state.turn.seq ? frame.style : { top: 0, left: 0, width: 0, height: 0 }}
            aria-hidden="true"
            inert
          >
            {layers.under && (
              <div className="notebook__under">
                <DiaryCard diary={layers.under} avatarVersion={layers.under.avatarVersion} />
              </div>
            )}
            <div
              className={`notebook__leaf notebook__leaf--${state.turn.direction}${layers.leaf === 'blank' ? ' notebook__leaf--blank' : ''}`}
              onAnimationEnd={() => {
                const seq = state.turn?.seq;
                update((s) => turnEnded(s, seq));
              }}
            >
              {layers.leaf !== 'blank' && <DiaryCard diary={layers.leaf} avatarVersion={layers.leaf.avatarVersion} />}
            </div>
          </div>
        )}
      </div>
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
      <nav aria-label="ページをめくる" className="notebook__controls">
        <button
          type="button"
          ref={prevRef}
          {...{ [FLIP_BUTTON_ATTRIBUTE]: '' }}
          disabled={!canFlip(state, 'prev')}
          onClick={() => {
            pressedRef.current = 'prev';
            turn('prev');
          }}
        >
          前のページ
        </button>
        {first && <span>最初のページです</span>}
        {last && <span>最後のページです</span>}
        <button
          type="button"
          ref={nextRef}
          {...{ [FLIP_BUTTON_ATTRIBUTE]: '' }}
          disabled={!canFlip(state, 'next')}
          onClick={() => {
            pressedRef.current = 'next';
            turn('next');
          }}
        >
          次のページ
        </button>
      </nav>
    </section>
  );
}

function placeholderMessage(edge: string): string {
  if (edge === 'gone') return 'この先のページは読み込めません。閲覧できなくなった可能性があります。';
  if (edge === 'failed') return 'ページを読み込めませんでした';
  return 'ページを読み込んでいます';
}

/** 読み込んだ範囲の外の、仮のページ。失敗を「最初のページです」などとして表示しない(憲章 VIII) */
function PlaceholderPage({ edge, error, onRetry }: { edge: string; error: unknown; onRetry: () => void }) {
  if (edge === 'gone') return <p className="notebook__placeholder">{placeholderMessage(edge)}</p>;
  if (edge === 'failed') {
    return (
      <div className="notebook__placeholder">
        <ErrorMessage error={error} />
        <button type="button" onClick={onRetry}>
          再試行
        </button>
      </div>
    );
  }
  return <p className="notebook__placeholder">{placeholderMessage(edge)}</p>;
}
