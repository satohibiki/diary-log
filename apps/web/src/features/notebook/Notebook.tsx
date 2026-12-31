import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { COVER_API_PATHS, coverDecorationsSchema, diaryDateSchema, type CoverDecoration, type CoverDecorations, type CoverSide, type LikeState, type NotebookSlice, type UserSummary, type Visibility } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { ArrowLeftIcon, ArrowRightIcon, ArrowToEndIcon, ArrowToStartIcon } from '../../components/icons.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { formatJapaneseDate, todayLocal } from '../../lib/dates.ts';
import { useActionTracker } from '../../lib/use-action.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { DiaryCard } from '../diary/DiaryCard.tsx';
import { OwnDiaryIcons } from '../diary/OwnDiaryIcons.tsx';
import { diaryTarget } from '../reactions/CardReactions.tsx';
import { DiaryListItem } from '../social/DiaryListItem.tsx';
import { TodayPage } from './TodayPage.tsx';
import { BackCover, FrontCover } from './Covers.tsx';
import { classifySwipe, FLIP_BUTTON_ATTRIBUTE, flipForKey, startsInDialog, startsOnTodayControl, TODAY_PAGE_ATTRIBUTE } from './input.ts';
import {
  backCover,
  canFlip,
  consumeOwnWrite,
  diaryRemoved,
  favoriteChanged,
  flip,
  frontCover,
  hasTodayPage,
  jump,
  jumpFailed,
  jumpLoaded,
  jumpRetry,
  likeChanged,
  loaded,
  loadFailed,
  openIndex,
  openState,
  splitTodayDraft,
  positionOf,
  retry,
  sheetAt,
  todayMode,
  todaySaved,
  todayWritten,
  turnEnded,
  turnLayers,
  wantsPrefetch,
  type Direction,
  type NotebookItem,
  type NotebookState,
  type Sheet,
  type Side,
} from './notebook-state.ts';
import { locationQuery, parseNotebookLocation, type NotebookLocation, type Position } from './notebook-url.ts';

const LOAD_FAILED = '一覧を読み込めませんでした';
/** 開くときに読む件数と、先読みで読む件数(contracts/ui.md「読み込み」) */
const FIRST_LIMIT = 10;
const PREFETCH_LIMIT = 20;
/** めくる動き(約 400 ms)が終わらなかったときに、紙を片付けるまでの時間 */
const LEAF_TIMEOUT_MS = 1000;

const PAGE_UNAVAILABLE = 'このページは開けません。日記がないか、閲覧できません。';

/** URL の位置の指定を、自分の書き込みの記録・比較に使う文字列にする(`date=…`・`cover=front`・`cover=back`。最新・不正は '') */
function keyOf(location: NotebookLocation | Position | null): string {
  if (!location) return '';
  const query = location.kind === 'latest' || location.kind === 'invalid' ? null : locationQuery(location);
  return query ? new URLSearchParams(query).toString() : '';
}

/** 開くときの要求の読み方と、開いたときの位置(contracts/ui.md「URL」) */
function openQuery(location: NotebookLocation): string {
  const limit = `limit=${String(FIRST_LIMIT)}`;
  if (location.kind === 'date') return `date=${location.date}&${limit}`;
  if (location.kind === 'front') return `start=oldest&${limit}`;
  // 最新から読む(最新・裏表紙・今日のページ。029)
  return limit;
}

/** 030: 矩形(めくりの枠の位置と大きさ。枠に入れるときはステージからの相対) */
type Box = { top: number; left: number; width: number; height: number };

const PAPER_SELECTOR = '.notebook__page .diary-page, .notebook__page .cover-board, .notebook__today';

/**
 * 030: 動かない層の紙(日記・表紙・裏表紙)の外枠(文書の座標 = 画面の座標 + スクロール量)。紙がなければ null。
 * 仮のページに替わると、ステージの位置が動き、文書が縮んでスクロール位置も戻るため、画面の座標では持てない
 */
function paperRect(stage: HTMLElement | null): Box | null {
  const paper = stage?.querySelector(PAPER_SELECTOR);
  if (!paper) return null;
  const { top, left, width, height } = paper.getBoundingClientRect();
  return { top: top + window.scrollY, left: left + window.scrollX, width, height };
}

/**
 * 030: 文書の座標の矩形を、ステージからの相対にする。矩形の測り方はここだけで決める。
 * ステージの矩形を先に読む(読むと配置が確定し、縮んだ文書へスクロール位置が戻る)。そのあとの scroll を使う
 */
function relativeTo(stage: Element, box: Box): Box {
  const origin = stage.getBoundingClientRect();
  return { ...box, top: box.top - (origin.top + window.scrollY), left: box.left - (origin.left + window.scrollX) };
}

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
 * 035・038: 応答の表紙・裏表紙の飾り。規則を満たさない応答は、飾りのない表紙として補わず読み込みの失敗にする(憲章 VIII)
 */
function toCovers(slice: NotebookSlice): Record<CoverSide, CoverDecoration[]> {
  const front = coverDecorationsSchema.safeParse(slice.coverDecorations);
  const back = coverDecorationsSchema.safeParse(slice.backCoverDecorations);
  if (!front.success || !back.success) throw new UserFacingError(LOAD_FAILED);
  return { front: front.data, back: back.data };
}

/** 面ごとの「すべての飾りを消す」の確認の文言 */
const CLEAR_CONFIRM = {
  front: '表紙の飾りをすべて消します。元に戻せません。消しますか?',
  back: '裏表紙の飾りをすべて消します。元に戻せません。消しますか?',
} as const satisfies Record<CoverSide, string>;

/**
 * 1人のノート(023)。読み込んだ日記を1ページずつ表示し、ボタン・矢印キー・スワイプでめくる。
 * 持つのはこの部品の state だけで、端末のストレージ・サーバーには書かない(FR-015、FR-018)
 */
export function Notebook({
  handle,
  owner,
  notFound,
  empty,
  own,
  visibility,
}: {
  handle: string;
  owner: UserSummary;
  notFound: string;
  empty: ReactNode;
  /** 029: ログイン中の本人のノートか。今日のページを置くのは本人のノートだけ(UserPage がサービスのセッションと比べて決める) */
  own: boolean;
  /** 039: ログイン中の本人の公開設定。自分のノートの日記のページで、お気に入りの注記を出すか決める */
  visibility: Visibility;
}) {
  const nickname = owner.nickname;
  const [state, setState] = useState<NotebookState | null>(null);
  /** owner: 相手のノートを読めない(承認前など) / page: ?date= のページを読めない。理由は区別しない(FR-017) */
  const [gone, setGone] = useState<'owner' | 'page' | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const location = parseNotebookLocation(searchParams);
  const urlValid = location.kind !== 'invalid';
  /** 開く効果は urlKey が変わったときだけ動く。そのときの位置の指定はここから読む */
  const locationRef = useRef(location);
  locationRef.current = location;
  const urlKey = keyOf(location);
  /** 他人のノートでは、今日のページを指す URL は開けない(要求も送らない。FR-018) */
  const todayUnavailable = location.kind === 'today' && !own;
  const ownRef = useRef(own);
  ownRef.current = own;
  /** 表紙の画像の番号。開いたときに1つ採る(021) */
  const [coverAvatarVersion] = useState(nextAvatarVersion);
  /** 035: 最後に受け取った応答の coverDecorations(表紙の飾り。持ち主が置いたもの) */
  const [coverDecorations, setCoverDecorations] = useState<CoverDecoration[]>([]);
  /** 038: 最後に受け取った応答の backCoverDecorations(裏表紙の飾り) */
  const [backCoverDecorations, setBackCoverDecorations] = useState<CoverDecoration[]>([]);
  /** 035・038: 「すべての飾りを消す」の失敗(その面は変えない)。面ごとに、その面の下に示す */
  const [clearErrors, setClearErrors] = useState<Record<CoverSide, unknown>>({ front: null, back: null });
  /** 035・038: 面の飾りを消した時点で、その面の分を進める。それより前に出した要求のその面の飾りは、古いので反映しない(消した飾りを描き直さない。もう一方の面の反映は止めない) */
  const coverEpochRef = useRef<Record<CoverSide, number>>({ front: 0, back: 0 });
  /** 応答の飾りを、面ごとに、要求を出した時点から消されていなければ反映する */
  const applyCovers = (covers: Record<CoverSide, CoverDecoration[]>, epoch: Record<CoverSide, number>) => {
    if (coverEpochRef.current.front === epoch.front) setCoverDecorations(covers.front);
    if (coverEpochRef.current.back === epoch.back) setBackCoverDecorations(covers.back);
  };
  const [openError, setOpenError] = useState<unknown>(null);
  const [edgeErrors, setEdgeErrors] = useState<Partial<Record<Side, unknown>>>({});
  const stateRef = useRef<NotebookState | null>(null);
  const regionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  /** 024: めくりの枠の位置と大きさ(.notebook__stage からの相対)。めくり始めと、動きの途中で動かない層の紙が変わったときに測る */
  const [frame, setFrame] = useState<{ seq: number; box: Box } | null>(null);
  /** 030: めくる操作の直前の紙の外枠(出ていく紙。画面の座標。仮のページに替わるとステージの位置も動くため、相対にしない)。操作のたびに上書きし、紙がないときは null。前の動きの矩形を残さない */
  const outgoingBoxRef = useRef<Box | null>(null);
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
  /** 直前にボタンで押した操作。そのボタンが使えなくなったら、反対側のボタンへフォーカスを移す(028: 表紙へ・裏表紙へを含む) */
  const pressedRef = useRef<'prev' | 'next' | 'front' | 'back' | null>(null);
  /** 028: 表紙・裏表紙へ移る読み込みの通し番号。今のものと同じ応答だけを反映する(取り消した読み込みの応答を捨てる) */
  const jumpTokenRef = useRef(0);
  /** めくる操作をしたか。開いただけのときは URL を書き換えない */
  const interactedRef = useRef(false);
  /** めくる操作以外(保存のあとなど)で位置を URL に書きたいときに増やす。位置が変わらなくても書き込みをやり直すため */
  const [urlWriteTick, setUrlWriteTick] = useState(0);
  /** 029: 保存のあとの今日の日記の読み直しの失敗(今日のページに表示し、「再試行」でやり直す。離れて戻っても残る) */
  const [todayRefreshFailed, setTodayRefreshFailed] = useState(false);
  /** 031: 今日のページで保存して今日の日記のページに変わったときの「保存しました」(矢印の行の下。めくる・表紙へ・裏表紙へ・開き直すときに消す。FR-004) */
  const [todayNotice, setTodayNotice] = useState(false);
  // 057: 今日のページで下書き保存したあとの「下書き保存しました」(今日のページのまま)
  const [todayDraftNotice, setTodayDraftNotice] = useState(false);
  /** 031: 保存で今日のページが外れたあと、反映が済んだら「次のページ」へフォーカスを移す印(フォーカスを body に落とさない) */
  const focusNextRef = useRef(false);
  /** 031: 保存を送信した時点で、フォーカスが今日のページの中にあった。保存中に別の場所を操作したら false に戻す(Web プラットフォーム要件) */
  const focusInTodayRef = useRef(false);
  /** 031: 今日の日記の読み直しの実行中。「再試行」の連打で要求を重ねない(憲章 VIII) */
  const refreshingRef = useRef(false);
  /** 029: 保存の要求が続いている間。今日のページへ戻っても、終わるまで入力させない(監査 L4) */
  const [todaySaving, setTodaySaving] = useState(false);
  /** 029: 今日のページを離れたあとの書きかけの保存の失敗・届いた保存の失敗(ノートの領域に表示する。憲章 VIII) */
  const [awayError, setAwayError] = useState<unknown>(null);
  /** 026: 自分が URL へ書いて、まだ反映されていない位置(`date=…`・`cover=…`。書いた順)。メモリだけに置く。外からの URL の変更と区別するため */
  const ownWritesRef = useRef<string[]>([]);

  /** 035 FR-008・038 FR-003: 確認のうえ、その面の飾りをすべて消す。失敗したら理由を示し、その面は変えない。もう一方の面には触れない */
  const clearDecorations = (side: CoverSide) => {
    if (!window.confirm(CLEAR_CONFIRM[side])) return;
    setClearErrors((prev) => ({ ...prev, [side]: null }));
    coverEpochRef.current[side] += 1;
    api<CoverDecorations>(COVER_API_PATHS[side], { method: 'PUT', json: { decorations: [] } }).then(
      () => {
        coverEpochRef.current[side] += 1;
        if (side === 'front') setCoverDecorations([]);
        else setBackCoverDecorations([]);
      },
      (error: unknown) => {
        setClearErrors((prev) => ({ ...prev, [side]: error }));
      },
    );
  };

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
    const location = locationRef.current;
    if (location.kind === 'invalid' || (location.kind === 'today' && !ownRef.current)) return;
    const current = stateRef.current;
    // めくりで自分が書いた date の反映なら、開き直さない(先に書いた古い date が後から反映されても、ページが戻らないように)。
    // 書き戻しの処理が、表示中の日付と URL が違えば改めて書く
    const { own, rest } = consumeOwnWrite(ownWritesRef.current, urlKey);
    ownWritesRef.current = rest;
    if (current && own) return;
    if (current && urlKey !== '' && keyOf(positionOf(current)) === urlKey) return;
    const mine = ++generationRef.current;
    inflightRef.current = { older: false, newer: false };
    interactedRef.current = false;
    openingRef.current = true;
    const epoch = { ...coverEpochRef.current };
    api<NotebookSlice>(`/users/${encodeURIComponent(handle)}/notebook?${openQuery(location)}`)
      .then((slice) => {
        if (generationRef.current !== mine) return;
        const items = toItems(slice);
        const covers = toCovers(slice);
        // 029: 自分のノートでだけ、開いた時点の端末の日付を今日として固定する
        const todayDate = ownRef.current ? todayLocal() : null;
        // 057: 今日の下書きは、そのページを置かず、今日のページ(mode 'draft')に置き換える
        const split = splitTodayDraft(items, todayDate);
        const at = openIndex(location, split.items, slice.hasNewer, todayDate);
        const next = openState(split.items, slice.hasOlder, slice.hasNewer, slice.latestDate, at, todayDate, split.todayDraft);
        // 031 FR-005: `?page=today` を、今日の日記を保存したあとに開いたら、今日の日記のページを表示し、URL をその日付に置き換える(履歴は増やさない)
        if (location.kind === 'today' && sheetAt(next, next.index) !== 'today') interactedRef.current = true;
        stateRef.current = next;
        openingRef.current = false;
        applyCovers(covers, epoch);
        setState(next);
        setOpenedCount((n) => n + 1);
        setGone(null);
        setOpenError(null);
        // 開き直したら、前の表示の「更新できませんでした」などを残さない
        setTodayRefreshFailed(false);
        setTodayNotice(false);
        setTodayDraftNotice(false);
        setAwayError(null);
        setEdgeErrors({});
      })
      .catch((error: unknown) => {
        if (generationRef.current !== mine) return;
        openingRef.current = false;
        if (error instanceof ApiError && error.status === 404) setGone(location.kind === 'latest' ? 'owner' : 'page');
        else setOpenError(error);
      });
  }, [handle, urlKey, urlValid]);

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
      const epoch = { ...coverEpochRef.current };
      update((s) => retry(s, side));
      setEdgeErrors((prev) => ({ ...prev, [side]: undefined }));
      const key = side === 'older' ? 'before' : 'after';
      api<NotebookSlice>(`/users/${encodeURIComponent(handle)}/notebook?${key}=${edge.date}&limit=${String(PREFETCH_LIMIT)}`)
        .then((slice) => {
          if (generationRef.current !== mine) return;
          const added = toItems(slice);
          const covers = toCovers(slice);
          // 要求した端の日付が今の端と同じときだけ足す(違えば、範囲が入れ替わっているため捨てる。日記が飛ばないように)
          update((s) => {
            const nowEdge = side === 'older' ? s.items[0] : s.items.at(-1);
            return nowEdge?.date === edge.date ? loaded(s, side, added, side === 'older' ? slice.hasOlder : slice.hasNewer, slice.latestDate) : s;
          });
          applyCovers(covers, epoch);
        })
        .catch((error: unknown) => {
          if (generationRef.current !== mine) return;
          // 成功のときと同じく、要求した端の日付が今の端と同じときだけ反映する(028: 表紙・裏表紙へ移って範囲が入れ替わったあとの古い失敗で、確定した表紙を失敗の表示に戻さない)
          const now = stateRef.current;
          const nowEdge = side === 'older' ? now?.items[0] : now?.items.at(-1);
          if (nowEdge?.date !== edge.date) return;
          setEdgeErrors((prev) => ({ ...prev, [side]: error }));
          update((s) => loadFailed(s, side, error instanceof ApiError && error.status === 404));
        })
        .finally(() => {
          if (generationRef.current === mine) inflightRef.current[side] = false;
        });
    },
    [handle, update],
  );

  /**
   * 028: 表紙・裏表紙へ移るために、その側の端のまとまりだけを読む(開くときと同じ要求。途中の日記は読まない)。
   * 成功で読み込んだ範囲を置き換え、失敗で印を付ける。取り消された読み込み・画面を離れたあとの応答は捨てる
   */
  const jumpRead = useCallback(
    (side: Side) => {
      const mine = generationRef.current;
      const token = ++jumpTokenRef.current;
      const epoch = { ...coverEpochRef.current };
      setEdgeErrors((prev) => ({ ...prev, [side]: undefined }));
      const stale = () => generationRef.current !== mine || jumpTokenRef.current !== token;
      api<NotebookSlice>(`/users/${encodeURIComponent(handle)}/notebook?${openQuery({ kind: side === 'older' ? 'front' : 'back' })}`)
        .then((slice) => {
          if (stale()) return;
          const items = toItems(slice);
          const covers = toCovers(slice);
          applyCovers(covers, epoch);
          update((s) => jumpLoaded(s, side, items, slice.hasOlder, slice.hasNewer, slice.latestDate));
          setOpenedCount((n) => n + 1);
        })
        .catch((error: unknown) => {
          // 取り消された読み込み(jumping が今の側でない)の失敗で、表示する文を上書きしない
          if (stale() || stateRef.current?.jumping !== side) return;
          setEdgeErrors((prev) => ({ ...prev, [side]: error }));
          update((s) => jumpFailed(s, side, error instanceof ApiError && error.status === 404));
        });
    },
    [handle, update],
  );

  // 端から3ページ以内に入ったら、その向きを先に読む
  const wanted = state ? wantsPrefetch(state) : null;
  useEffect(() => {
    if (wanted) read(wanted);
  }, [wanted, read, openedCount]);

  // めくった結果、表示中の位置(日記・表紙・裏表紙)を URL に書く(履歴は増やさない)。仮のページでは書き換えない
  const shownPosition = state ? positionOf(state) : null;
  const shownKey = shownPosition ? keyOf(shownPosition) : null;
  useEffect(() => {
    if (!interactedRef.current || !shownKey || shownKey === urlKey) return;
    if (!ownWritesRef.current.includes(shownKey)) ownWritesRef.current.push(shownKey);
    // shownKey は locationQuery() の書き出し(`date=…`・`cover=…`)
    setSearchParams(new URLSearchParams(shownKey), { replace: true });
  }, [shownKey, urlKey, setSearchParams, urlWriteTick]);

  const turn = useCallback(
    (direction: Direction) => {
      interactedRef.current = true;
      outgoingBoxRef.current = paperRect(stageRef.current);
      setAwayError(null);
      setTodayNotice(false);
      update((s) => flip(s, direction, prefersReducedMotion()));
    },
    [update],
  );

  /** 028: 表紙・裏表紙へ一度に移る。端が未確認で、新しく読み込みが始まるときだけ、端のまとまりを読む */
  const jumpTo = useCallback(
    (target: 'front' | 'back') => {
      const current = stateRef.current;
      // 開き直しの応答を待つ間は、先読みと同じく何もしない(URL を書いたあと上書きされて画面がちらつくため)
      if (!current || openingRef.current) return;
      interactedRef.current = true;
      outgoingBoxRef.current = paperRect(stageRef.current);
      setAwayError(null);
      setTodayNotice(false);
      const next = jump(current, target, prefersReducedMotion());
      if (next === current) return;
      stateRef.current = next;
      setState(next);
      const side: Side = target === 'front' ? 'older' : 'newer';
      if (next.jumping === side && next[side] === 'loading') jumpRead(side);
    },
    [jumpRead],
  );

  // キーボード(←/→)。フォーカスが body・ノートの領域・めくるボタンにあるときだけ
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = flipForKey(event, regionRef.current);
      const current = stateRef.current;
      if (!direction || !current || !canFlip(current, direction)) return;
      event.preventDefault();
      // キーで操作したら、前にボタンで押した記録は捨てる(取り消した「表紙へ」のあとで、フォーカスが勝手に移らないように)
      pressedRef.current = null;
      turn(direction);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [turn]);

  // 031: ノートの外(ヘッダーのリンクなど)も含め、フォーカス・ポインターの操作を記録する。保存中に外へ移したら、完了で「次のページ」へ移さない
  useEffect(() => {
    const record = (event: Event) => {
      focusInTodayRef.current = event.target instanceof Element && event.target.closest(`[${TODAY_PAGE_ATTRIBUTE}]`) !== null;
    };
    document.addEventListener('focusin', record, true);
    document.addEventListener('pointerdown', record, true);
    return () => {
      document.removeEventListener('focusin', record, true);
      document.removeEventListener('pointerdown', record, true);
    };
  }, []);

  // 031: 保存で今日のページが今日の日記のページに変わったあと、フォーカスを「次のページ」へ移す
  useEffect(() => {
    if (!focusNextRef.current || !state || hasTodayPage(state)) return;
    focusNextRef.current = false;
    if (nextRef.current && !nextRef.current.disabled) nextRef.current.focus();
  }, [state]);

  // 直前にボタンで押した向きが端になったら、反対側のボタンへフォーカスを移す(フォーカスを body に落とさない)
  useEffect(() => {
    const pressed = pressedRef.current;
    if (!state || !pressed) return;
    const unavailable = pressed === 'front' ? frontCover(state) : pressed === 'back' ? backCover(state) : !canFlip(state, pressed);
    if (!unavailable) return;
    pressedRef.current = null;
    // 表紙へ・前のページ → 次のページへ。裏表紙へ・次のページ → 前のページへ
    const other = pressed === 'prev' || pressed === 'front' ? nextRef.current : prevRef.current;
    if (other && !other.disabled) other.focus();
  }, [state]);

  // 024・030: めくり始めに、枠を紙の外枠と同じ位置・大きさにする。描く前に測るため、位置のずれた枠は見えない。
  // 動かない層に紙があればその外枠、仮のページなら出ていく紙の外枠(なければ仮のページの外枠)。
  // 動きの途中で動かない層の紙が変わったとき(仮のページ → 表紙・裏表紙・日記)も、同じ規則で測り直す(枠の要素は作り直さない)
  const turnSeqForFrame = state?.turn?.seq;
  const stillKey = state ? sheetKey(sheetAt(state, state.index)) : null;
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (turnSeqForFrame === undefined || !stage) return;
    // 先にステージの矩形を読み、配置を確定させる(文書が縮んでスクロール位置が戻るのはここ)
    stage.getBoundingClientRect();
    const placeholder = stage.querySelector('.notebook__placeholder')?.getBoundingClientRect();
    const rect =
      paperRect(stage) ??
      outgoingBoxRef.current ??
      (placeholder && { top: placeholder.top + window.scrollY, left: placeholder.left + window.scrollX, width: placeholder.width, height: placeholder.height });
    if (!rect) return;
    setFrame({ seq: turnSeqForFrame, box: relativeTo(stage, rect) });
  }, [turnSeqForFrame, stillKey]);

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
    // 029: 今日のページの入力の部品の上で始めた動きは、文字の選択やスクロールのためにめくりにしない
    // 039: 共有のダイアログの中で始めた動きも、めくりにしない
    if (startsOnTodayControl(event.target) || startsInDialog(event.target)) {
      startRef.current = null;
      return;
    }
    startRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: PointerEvent) => {
    const from = startRef.current;
    startRef.current = null;
    if (!from || from.id !== event.pointerId) return;
    const direction = classifySwipe(event.clientX - from.x, event.clientY - from.y);
    const current = stateRef.current;
    if (direction && current && canFlip(current, direction)) {
      pressedRef.current = null;
      turn(direction);
    }
  };

  /**
   * 029: 保存に成功したあと、今日の日記を読み直してノートに反映する(件数などはサービスから得る。research.md §6)。
   * 反映できたら true。表示中が今日のページなら、URL を `?page=today` に書く
   */
  const refreshToday = useCallback(
    async (date: string): Promise<boolean> => {
      if (refreshingRef.current) return false;
      refreshingRef.current = true;
      const mine = generationRef.current;
      try {
        const slice = await api<NotebookSlice>(`/users/${encodeURIComponent(handle)}/notebook?date=${date}&limit=1`);
        if (generationRef.current !== mine) return false;
        const added = toItems(slice).find((d) => d.date === date);
        if (!added) throw new UserFacingError(LOAD_FAILED);
        const current = stateRef.current;
        if (current && sheetAt(current, current.index) === 'today') {
          // 表示中が今日のページ: 同じ位置が今日の日記のページになる。URL をその日付に書き、「保存しました」を出す
          interactedRef.current = true;
          setUrlWriteTick((n) => n + 1);
          setTodayNotice(true);
          // 送信した時点(・「再試行」を操作した時点)で今日のページの中を操作していて、その後に外を操作していないときだけ移す
          focusNextRef.current = focusInTodayRef.current;
        }
        update((s) => todaySaved(s, added));
        setTodayRefreshFailed(false);
        return true;
      } catch {
        // 保存は済んでいる。並びは変えず、読み直せなかったことを今日のページに示す(失敗を成功として見せない。憲章 VIII)
        if (generationRef.current === mine) {
          update((st) => todayWritten(st));
          setTodayRefreshFailed(true);
        }
        return false;
      } finally {
        refreshingRef.current = false;
        focusInTodayRef.current = false;
      }
    },
    [handle, update],
  );

  /**
   * 057: 今日のページの保存に成功したあと。下書き保存なら、今日のページのまま「下書き保存しました」を出す(ノートの並びは変えない)。
   * 公開なら、今日の日記を読み直して今日の日記のページにする
   */
  const onTodaySaved = useCallback(
    async (date: string, draft?: boolean): Promise<boolean> => {
      if (draft === true) {
        setTodayNotice(false);
        setTodayDraftNotice(true);
        return true;
      }
      setTodayDraftNotice(false);
      return refreshToday(date);
    },
    [refreshToday],
  );

  /** 031: 操作の対象が今日のページの中か(送信の記録用) */
  const inTodayPage = (target: EventTarget | null) => target instanceof Element && target.closest(`[${TODAY_PAGE_ATTRIBUTE}]`) !== null;

  const likeFor = useCallback(
    (date: string) => (liked: LikeState) => {
      update((s) => likeChanged(s, date, liked));
    },
    [update],
  );

  /** 039: お気に入り・削除の送信中と失敗は、日付に結び付けてここで持つ(ページをめくって部品が作り直されても消さない。FR-012) */
  const tracker = useActionTracker();

  /** 039: 日記のページのお気に入りの変化。日付で結び付け、送信中にめくっても送った日記にだけ反映する(FR-015) */
  const favoriteFor = useCallback(
    (date: string) => (favorite: boolean) => {
      update((s) => favoriteChanged(s, date, favorite));
    },
    [update],
  );

  /** 039: 日記を削除したあと。ノートに留まり、次(なければ前)の日記のページを出す。削除したボタンが消えるため、フォーカスはノートの領域へ移す(FR-012) */
  const removedFor = useCallback(
    (date: string) => () => {
      interactedRef.current = true;
      update((s) => diaryRemoved(s, date));
      regionRef.current?.focus();
    },
    [update],
  );

  if (!urlValid || todayUnavailable || gone === 'page') {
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
  // 029: 自分のノートは、0件でも表紙・今日のページ・裏表紙のノートにする(FR-006a)。他人のノートは今のまま
  if (state.items.length === 0 && !hasTodayPage(state)) return <p>{empty}</p>;

  const sheet = sheetAt(state, state.index);
  const placeholderSide: Side | null = sheet === null ? (state.index < 0 ? 'older' : 'newer') : null;
  const layers = turnLayers(state);
  /** 030: 動きの間は、枠が収まる高さまでステージを確保する(枠が下の要素にかぶらないように) */
  const frameBox = state.turn && frame?.seq === state.turn.seq ? frame.box : null;
  /** 028: めくりの枠の紙。order は返る順(0 が最初) */
  const leafEntries = layers ? layers.leaves.map((leaf, order) => ({ leaf, order })) : [];
  const announcement =
    sheet === null
      ? placeholderMessage(placeholderSide ? state[placeholderSide] : 'loading')
      : sheet === 'front'
        ? `${nickname}さんのノートの表紙。${state.latestDate ? `最新 ${formatJapaneseDate(state.latestDate)}。` : ''}これより前のページはありません`
        : sheet === 'back'
          ? '裏表紙。これより後ろのページはありません'
          : sheet === 'today'
            ? todayAnnouncement(todayMode(state), state.todayDate)
            : `${formatJapaneseDate(sheet.date)}のページ`;

  return (
    <section
      role="region"
      aria-label={`${nickname}さんのノート`}
      className="notebook"
      ref={regionRef}
      // 039: 削除の後のフォーカスの置き場(タブ順には入れない)
      tabIndex={-1}
      // 031: 保存を送信した時点のフォーカスの位置を記録する(外を操作したときの取り消しは、ノートの外も含めて document で受ける)
      onSubmitCapture={(event) => {
        focusInTodayRef.current = inTodayPage(event.target);
      }}
    >
      <nav aria-label="ページをめくる" className="notebook__controls">
        <button
          type="button"
          className="notebook__arrow notebook__arrow--front"
          aria-label="表紙へ"
          {...{ [FLIP_BUTTON_ATTRIBUTE]: '' }}
          disabled={frontCover(state)}
          onClick={() => {
            pressedRef.current = 'front';
            jumpTo('front');
          }}
        >
          <ArrowToStartIcon />
        </button>
        <button
          type="button"
          ref={prevRef}
          className="notebook__arrow notebook__arrow--prev"
          aria-label="前のページ"
          {...{ [FLIP_BUTTON_ATTRIBUTE]: '' }}
          disabled={!canFlip(state, 'prev')}
          onClick={() => {
            pressedRef.current = 'prev';
            turn('prev');
          }}
        >
          <ArrowLeftIcon />
        </button>
        <button
          type="button"
          ref={nextRef}
          className="notebook__arrow notebook__arrow--next"
          aria-label="次のページ"
          {...{ [FLIP_BUTTON_ATTRIBUTE]: '' }}
          disabled={!canFlip(state, 'next')}
          onClick={() => {
            pressedRef.current = 'next';
            turn('next');
          }}
        >
          <ArrowRightIcon />
        </button>
        <button
          type="button"
          className="notebook__arrow notebook__arrow--back"
          aria-label="裏表紙へ"
          {...{ [FLIP_BUTTON_ATTRIBUTE]: '' }}
          disabled={backCover(state)}
          onClick={() => {
            pressedRef.current = 'back';
            jumpTo('back');
          }}
        >
          <ArrowToEndIcon />
        </button>
      </nav>
      <ErrorMessage error={awayError} />
      <p role="status">{todayNotice ? '保存しました' : todayDraftNotice ? '下書き保存しました' : ''}</p>
      <div className="notebook__stage" ref={stageRef} style={frameBox ? { minHeight: frameBox.top + frameBox.height } : undefined} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => (startRef.current = null)}>
        {sheet === 'today' ? (
          state.todayDate !== null && (
            <TodayPage
              key="today"
              mode={todayMode(state) ?? 'new'}
              date={state.todayDate}
              onSaved={onTodaySaved}
              refreshFailed={todayRefreshFailed}
              saving={todaySaving}
              onSavingChange={setTodaySaving}
              onDraftError={setAwayError}
              onSaveError={setAwayError}
            />
          )
        ) : sheet ? (
          <div className="notebook__page" key={sheetKey(sheet)}>
            {sheet === 'front' ? (
              state.latestDate ? (
                <FrontCover owner={owner} latestDate={state.latestDate} avatarVersion={coverAvatarVersion} decorations={coverDecorations} />
              ) : state.items.length === 0 ? (
                // 029: 日記が0件の自分のノートは、日付のない表紙(サービスが0件と答えたときだけ。失敗は表示しない)
                <FrontCover owner={owner} avatarVersion={coverAvatarVersion} decorations={coverDecorations} />
              ) : (
                <p className="notebook__placeholder">{LOAD_FAILED}</p>
              )
            ) : sheet === 'back' ? (
              <BackCover decorations={backCoverDecorations} />
            ) : (
              <DiaryListItem
                item={sheet}
                likes
                onLikeChange={likeFor(sheet.date)}
                {...(own
                  ? {
                      // 039・042: 自分のノートの日記のページだけ、コメントのリンクの右に、みんなの日記と4つの操作を置く(039 FR-001、FR-006。042 FR-001)
                      actions: (
                        <OwnDiaryIcons
                          diary={sheet}
                          visibility={visibility}
                          target={diaryTarget(sheet)}
                          onFavoriteChange={favoriteFor(sheet.date)}
                          onDeleted={removedFor(sheet.date)}
                          tracker={tracker}
                        />
                      ),
                    }
                  : {})}
              />
            )}
          </div>
        ) : (
          placeholderSide && (
            <PlaceholderPage
              edge={state[placeholderSide]}
              error={edgeErrors[placeholderSide]}
              onRetry={() => {
                // 028: 表紙・裏表紙へ移る読み込みの失敗は、同じ端の読み込みをやり直す(先読みではない)
                if (state.jumping === placeholderSide) {
                  update((s) => jumpRetry(s, placeholderSide));
                  jumpRead(placeholderSide);
                } else read(placeholderSide);
              }}
            />
          )
        )}
        {state.turn && layers && (
          <div
            className={`notebook__turn notebook__turn--${state.turn.direction}${state.turn.blanks > 0 ? ' notebook__turn--riffle' : ''}`}
            key={`turn-${String(state.turn.seq)}`}
            style={frameBox ?? { top: 0, left: 0, width: 0, height: 0 }}
            aria-hidden="true"
            inert
          >
            {layers.under && (
              <div className="notebook__under">
                {layers.under === 'today' ? (
                  <div className="notebook__under-blank" />
                ) : (
                  <SheetCopy sheet={layers.under} owner={owner} latestDate={state.latestDate} avatarVersion={coverAvatarVersion} decorations={coverDecorations} backDecorations={backCoverDecorations} />
                )}
              </div>
            )}
            {(state.turn.direction === 'next' ? [...leafEntries].reverse() : leafEntries).map(({ leaf, order }) => (
              <div
                key={order}
                className={`notebook__leaf notebook__leaf--${state.turn?.direction ?? 'prev'} notebook__leaf--order-${String(order)}${leaf === 'blank' || leaf === 'today' ? ' notebook__leaf--blank' : ''}`}
                // 028: 最後に返る紙の終わりだけを動きの終わりとする(ほかの紙の終わりでは片付けない)
                onAnimationEnd={
                  order === layers.leaves.length - 1
                    ? () => {
                        const seq = state.turn?.seq;
                        update((s) => turnEnded(s, seq));
                      }
                    : undefined
                }
              >
                <SheetCopy sheet={leaf} owner={owner} latestDate={state.latestDate} avatarVersion={coverAvatarVersion} decorations={coverDecorations} backDecorations={backCoverDecorations} />
              </div>
            ))}
          </div>
        )}
      </div>
      {own && (sheet === 'front' || sheet === 'back') && (
        <p className="notebook__cover-actions">
          <Link className="notebook__cover-edit" to={sheet === 'front' ? '/cover/edit' : '/back-cover/edit'}>
            {sheet === 'front' ? '表紙を編集' : '裏表紙を編集'}
          </Link>
          {(sheet === 'front' ? coverDecorations : backCoverDecorations).length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearDecorations(sheet);
              }}
            >
              すべての飾りを消す
            </button>
          )}
        </p>
      )}
      {own && (sheet === 'front' || sheet === 'back') && <ErrorMessage error={clearErrors[sheet]} />}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}

/** 030: 動かない層の紙の識別子(`.notebook__page` の key と同じ値。仮のページは 'placeholder') */
function sheetKey(sheet: NotebookItem | 'front' | 'back' | 'today' | null): string {
  return sheet === null ? 'placeholder' : typeof sheet === 'string' ? sheet : sheet.date;
}

/** 今日のページの読み上げ(contracts/ui.md §1) */
function todayAnnouncement(mode: 'new' | 'saved' | 'clock-behind' | 'draft' | null, todayDate: string | null): string {
  if (mode === 'clock-behind' || todayDate === null) return '今日のページ。端末の日付を確認してください';
  if (mode === 'saved') return '今日のページ。今日の日記は保存しました';
  if (mode === 'draft') return '今日のページ。今日の日記は下書きです';
  return `今日の日記を書くページ。${formatJapaneseDate(todayDate)}`;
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

/** めくりの枠の中の紙の写し。日記・表紙・裏表紙。白紙は何も描かない(枠の CSS が紙の色を付ける) */
function SheetCopy({
  sheet,
  owner,
  latestDate,
  avatarVersion,
  decorations,
  backDecorations,
}: {
  sheet: Sheet;
  owner: UserSummary;
  latestDate: string | null;
  avatarVersion: number;
  /** 表紙の飾り */
  decorations: CoverDecoration[];
  /** 裏表紙の飾り(038) */
  backDecorations: CoverDecoration[];
}) {
  // 029: 今日のページの写しは白紙(入力欄・入力内容・日付を描かない。research.md §7)
  if (sheet === 'blank' || sheet === 'today') return null;
  if (sheet === 'back') return <BackCover decorations={backDecorations} />;
  if (sheet === 'front') return latestDate ? <FrontCover owner={owner} latestDate={latestDate} avatarVersion={avatarVersion} decorations={decorations} /> : <FrontCover owner={owner} avatarVersion={avatarVersion} decorations={decorations} />;
  return <DiaryCard diary={sheet} avatarVersion={sheet.avatarVersion} />;
}
