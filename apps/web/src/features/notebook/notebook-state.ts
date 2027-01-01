// 023: ノートの画面の状態。保存せず、ノートの部品の state にだけ持つ(FR-015、FR-018)。
// 状態の移り変わりは、副作用のない関数にして単体で確かめられるようにする(data-model.md「画面の状態」)
import type { LikeState, ListedDiary } from '@diary/shared';
import type { NotebookLocation, Position } from './notebook-url.ts';

/** avatarVersion: その日記を含むまとまりを読み込んだときの番号(021) */
export type NotebookItem = ListedDiary & { avatarVersion: number };

/** more: まだ読んでいない日記がある / loading: 読み込み中 / failed: 失敗(再試行できる) / gone: 404 / end: 本当の端 */
export type Edge = 'more' | 'loading' | 'failed' | 'gone' | 'end';
export type Direction = 'prev' | 'next';
/** older は古い側(前のページの向き)、newer は新しい側 */
export type Side = 'older' | 'newer';
/** 027: めくる紙・下に敷く紙になれるもの。'blank' は仮のページへ「前」にめくるときの白紙。029: 'today' は今日のページ(めくる間は白紙の紙として描く) */
export type Sheet = NotebookItem | 'front' | 'back' | 'blank' | 'today';
/** leaf: めくる紙(024)。めくり始めに決める。「前」で仮のページへ戻るときは、あとで日記が届いても白紙のまま */
/** 028: blanks は、leaf のほかに続けて返す白紙の数。1枚のめくりは 0、表紙・裏表紙へ一度に移るときは RIFFLE_BLANKS */
export type Turn = { from: Sheet; direction: Direction; seq: number; leaf: Sheet; blanks: number };

export type NotebookState = {
  /** 日付の古い順 */
  items: NotebookItem[];
  /**
   * 表示中の位置。-1 = 古い側の端(表紙。端が確認できていなければ仮のページ)、
   * items.length = 新しい側の端(裏表紙。同じく仮のページ)。029: 今日のページがあるときは items.length が今日のページ、items.length + 1 が裏表紙。
   * 031: 今日の日記があれば今日のページはなく、裏表紙は items.length
   */
  index: number;
  older: Edge;
  newer: Edge;
  /** めくれる紙(動きの間だけ) */
  turn: Turn | null;
  /** 動きの通し番号 */
  seq: number;
  /** 027: 最後に受け取った応答の latestDate(閲覧できる最新の日付。表紙のラベル用) */
  latestDate: string | null;
  /** 028: 表紙・裏表紙へ移るために、その側の端を読んでいる・読めなかった(再試行で同じ読み方をする)。それ以外は null */
  jumping: Side | null;
  /** 029: 自分のノートでだけ、開いた時点の端末の今日の日付(`YYYY-MM-DD`)。他人のノートは null。開き直すと改めて決める */
  todayDate: string | null;
  /** 029: 今日の日記の保存に成功した(読み直せなかったとき、今日のページを「保存済み」にして入力欄を出さないため。031 FR-004) */
  todayWritten?: boolean;
  /** 057: 今日の日記が下書きとしてある(下書きのページは置かず、今日のページ(mode 'draft')に置き換える) */
  todayDraft?: boolean;
};

/** 端から、この数のページ以内に入ったら、先に次のまとまりを読む(FR-013) */
export const PREFETCH_DISTANCE = 3;

/** 028: 表紙・裏表紙へ一度に移るとき、続けて返す白紙の数(日記の件数によらない。FR-009) */
export const RIFFLE_BLANKS = 3;

const edgeOf = (hasMore: boolean): Edge => (hasMore ? 'more' : 'end');

/** 開いた直後の状態。index を省くと最後のページ(最新) */
export function openState(
  items: NotebookItem[],
  hasOlder: boolean,
  hasNewer: boolean,
  latestDate: string | null,
  index = items.length - 1,
  todayDate: string | null = null,
  todayDraft = false,
): NotebookState {
  return { ...(todayDraft ? { todayDraft: true } : {}), items, index, older: edgeOf(hasOlder), newer: edgeOf(hasNewer), turn: null, seq: 0, latestDate, jumping: null, todayDate };
}

/**
 * 031: 今日のページを置く条件(1か所にまとめる。FR-001)。自分のノート(todayDate がある)で、新しい側の端を確認でき、
 * 最後の日記が今日でないとき。今日の日記があれば置かない(029 Q3 を A に改めた)。読み込み中・失敗を今日のページとして見せない(029 FR-004)
 */
export const todayPageIn = (items: NotebookItem[], newerEnd: boolean, todayDate: string | null): boolean => {
  const last = items.at(-1);
  // 057: 最後の日記が今日の下書きなら、そのページは置かず、今日のページに置き換える
  return todayDate !== null && newerEnd && (last?.date !== todayDate || last.draft);
};

/**
 * 057: 読み込んだ日記から、今日の下書き(自分のノートで、今日の日付の下書き)を取り除く。取り除いたら todayDraft が true。
 * 下書きのページは置かず、今日のページ(mode 'draft')がその続きを書く
 */
export function splitTodayDraft(items: NotebookItem[], todayDate: string | null): { items: NotebookItem[]; todayDraft: boolean } {
  if (todayDate === null) return { items, todayDraft: false };
  const rest = items.filter((d) => !(d.draft && d.date === todayDate));
  return { items: rest, todayDraft: rest.length !== items.length };
}

/** 029: 今日のページがある(031: 今日の日記があるときはない) */
export const hasTodayPage = (s: NotebookState): boolean => todayPageIn(s.items, s.newer === 'end', s.todayDate);

/**
 * 029: 今日のページの中身。保存に成功したが読み直せなかったときは saved(入力欄なし。031 FR-004)、
 * 最後の日記が今日より後なら clock-behind(端末の日付の遅れ)、それ以外(0件を含む)は new。今日のページがなければ null
 */
export function todayMode(s: NotebookState): 'new' | 'saved' | 'clock-behind' | 'draft' | null {
  if (!hasTodayPage(s) || s.todayDate === null) return null;
  if (s.todayWritten === true) return 'saved';
  if (s.todayDraft === true) return 'draft';
  const last = s.items.at(-1);
  if (!last) return 'new';
  return last.date > s.todayDate ? 'clock-behind' : 'new';
}

/** 029: 裏表紙の位置(今日のページがあれば、その次) */
export const backIndex = (s: NotebookState): number => s.items.length + (hasTodayPage(s) ? 1 : 0);

/**
 * 029: 開いたときの位置。副作用はない。
 * - 表紙・日付: 今と同じ。裏表紙: 今日のページの次(今日のページがあるとき)
 * - 指定なし: 他人のノートは最後の日記。自分のノートは、今日のページがあれば(0件を含む)それ、なければ最後の日記
 * - 今日のページ(自分のノートだけ): 今日のページがあれば items.length。031: 今日の日記があれば今日の日記のページ(最後の日記)
 */
export function openIndex(location: NotebookLocation, items: NotebookItem[], hasNewer: boolean, todayDate: string | null): number {
  const hasToday = todayPageIn(items, !hasNewer, todayDate);
  switch (location.kind) {
    case 'front':
      return -1;
    case 'back':
      return items.length + (hasToday ? 1 : 0);
    case 'today':
      return hasToday ? items.length : items.length - 1;
    case 'date': {
      const found = items.findIndex((d) => d.date === location.date);
      // 057: 今日の下書きは items から取り除かれている。今日の日付を指したときは、今日のページ(下書きの続き)を開く
      if (found < 0 && hasToday && todayDate !== null && location.date === todayDate) return items.length;
      return Math.max(found, 0);
    }
    default:
      return hasToday ? items.length : items.length - 1;
  }
}

/** 029: 保存に成功したが、今日の日記を読み直せなかったとき。並びは変えず、今日のページを「保存済み」(入力欄なし)にする(031 FR-004) */
export function todayWritten(s: NotebookState): NotebookState {
  return hasTodayPage(s) ? { ...s, todayWritten: true } : s;
}

/**
 * 029: 保存のあとに読み直した今日の日記を反映する。今日のページがない・今日の日記でないときは何もしない。
 * 031: 最後に加える。index は変えない(今日のページがあった位置が今日の日記のページになり、裏表紙の位置は同じ。監査 M1)。
 * turn・seq は変えない(めくりの動きは出ない。FR-004)
 */
export function todaySaved(s: NotebookState, item: NotebookItem): NotebookState {
  // 057: 下書きは今日のページのまま(公開されたときだけ、今日の日記のページになる)
  if (!hasTodayPage(s) || item.date !== s.todayDate || item.draft) return s;
  const latestDate = s.latestDate !== null && s.latestDate >= item.date ? s.latestDate : item.date;
  return { ...s, items: [...s.items, item], todayWritten: false, todayDraft: false, latestDate };
}

/**
 * 表示中の紙。日記・表紙(古い側が end)・今日のページ・裏表紙(新しい側が end)・null(仮のページ)。
 * 日記が0件のときは、今日のページがなければ表紙・裏表紙を持たない(FR-019)。029: 今日のページがあれば0件でも表紙・今日のページ・裏表紙を持つ
 */
export function sheetAt(s: NotebookState, index: number): NotebookItem | 'front' | 'back' | 'today' | null {
  const diary = s.items[index];
  if (diary) return diary;
  const today = hasTodayPage(s);
  const populated = s.items.length > 0 || today;
  if (index === -1 && s.older === 'end' && populated) return 'front';
  if (today && index === s.items.length) return 'today';
  if (index === backIndex(s) && s.newer === 'end' && populated) return 'back';
  return null;
}

/** 表紙を表示している(古い側が本当の端と確認できているとき) */
export const frontCover = (s: NotebookState): boolean => sheetAt(s, s.index) === 'front';
/** 裏表紙を表示している(新しい側が本当の端と確認できているとき) */
export const backCover = (s: NotebookState): boolean => sheetAt(s, s.index) === 'back';

/** 表示中の位置(URL に書くため)。仮のページは null */
export function positionOf(s: NotebookState): Position | null {
  const sheet = sheetAt(s, s.index);
  if (sheet === null) return null;
  if (sheet === 'front' || sheet === 'back' || sheet === 'today') return { kind: sheet };
  return { kind: 'date', date: sheet.date };
}

/** その向きにめくれる(表紙・古い側の仮のページから「前」へ、裏表紙・新しい側の仮のページから「次」へは、めくれない) */
export function canFlip(s: NotebookState, direction: Direction): boolean {
  return direction === 'prev' ? s.index > -1 : s.index < backIndex(s);
}

/** 1ページめくる。動きを減らす設定のときと、仮のページから出るときは、めくれる紙を作らない */
export function flip(s: NotebookState, direction: Direction, reducedMotion: boolean): NotebookState {
  if (!canFlip(s, direction)) return s;
  return flipFrom(cancelJump(s), direction, reducedMotion);
}

/** 028: めくる操作が、表紙・裏表紙へ移る読み込みを取り消す。その側が読み込み中なら more に戻し、先読みが改めて読めるようにする(failed・gone はそのまま) */
function cancelJump(s: NotebookState): NotebookState {
  const side = s.jumping;
  if (!side) return s;
  return { ...s, jumping: null, [side]: s[side] === 'loading' ? 'more' : s[side] };
}

function flipFrom(s: NotebookState, direction: Direction, reducedMotion: boolean): NotebookState {
  const outgoing = sheetAt(s, s.index);
  const seq = s.seq + 1;
  const index = s.index + (direction === 'prev' ? -1 : 1);
  // めくる紙は、めくり始めの時点で決める(あとから読み込みで仮のページに日記が届いても、動きをやり直さない。FR-018)
  const leaf: Sheet | null = direction === 'next' ? outgoing : (sheetAt(s, index) ?? 'blank');
  return {
    ...s,
    index,
    turn: outgoing && leaf && !reducedMotion ? { from: outgoing, direction, seq, leaf, blanks: 0 } : null,
    seq,
  };
}

/** 動きの終わり。seq を渡すと、その動きが今の動きのときだけ消す(古い終わりが新しい動きを消さない) */
export function turnEnded(s: NotebookState, seq?: number): NotebookState {
  if (!s.turn || (seq !== undefined && s.turn.seq !== seq)) return s;
  return { ...s, turn: null };
}

/**
 * 028: 表紙(front)・裏表紙(back)へ一度に移る。副作用はない。
 * - 日記が0件、またはすでにその表紙・裏表紙: 何もしない
 * - 同じ側を読み込み中: 何もしない(読み込みを重ねない)
 * - その端が end で、隣がその表紙・裏表紙: 1枚のめくりと同じ(FR-008)
 * - その端が end: 一度に端へ移り、続けてめくる(白紙 RIFFLE_BLANKS 枚。件数によらない)
 * - それ以外: 端の仮のページへ移り、その側を読み込み中にする(jumping)。読み込みは呼び出し側が行う
 */
export function jump(s: NotebookState, target: 'front' | 'back', reducedMotion: boolean): NotebookState {
  const toFront = target === 'front';
  const side: Side = toFront ? 'older' : 'newer';
  if ((s.items.length === 0 && !hasTodayPage(s)) || (toFront ? frontCover(s) : backCover(s))) return s;
  if (s.jumping === side && s[side] === 'loading') return s;
  if (s[side] === 'end' && s.index === (toFront ? 0 : backIndex(s) - 1)) return flip(s, toFront ? 'prev' : 'next', reducedMotion);
  const from = sheetAt(s, s.index);
  const base = cancelJump(s);
  const seq = base.seq + 1;
  const confirmed = base[side] === 'end';
  const moved: NotebookState = {
    ...base,
    index: toFront ? -1 : backIndex(base),
    seq,
    ...(confirmed ? {} : { [side]: 'loading', jumping: side }),
  };
  // めくる紙は、動き出す前の位置で決める。仮のページ(from が null)・動きを減らす設定では作らない
  const leaf: Sheet | null = toFront ? (confirmed ? 'front' : 'blank') : from;
  const turn: Turn | null =
    from && leaf && !reducedMotion ? { from, direction: toFront ? 'prev' : 'next', seq, leaf, blanks: RIFFLE_BLANKS } : null;
  return { ...moved, turn };
}

/** 028: 端の読み込みの成功。取り消された読み込みの応答は捨てる。動きの途中に届いても、動き(turn・seq)は変えない */
export function jumpLoaded(
  s: NotebookState,
  side: Side,
  items: NotebookItem[],
  hasOlder: boolean,
  hasNewer: boolean,
  latestDate: string | null,
): NotebookState {
  if (s.jumping !== side) return s;
  const split = splitTodayDraft(items, s.todayDate);
  const next: NotebookState = { ...s, ...(split.todayDraft ? { todayDraft: true } : {}), items: split.items, older: edgeOf(hasOlder), newer: edgeOf(hasNewer), latestDate, jumping: null };
  // 029: 新しい側が end になって今日のページが現れたら、その次の裏表紙へ
  return { ...next, index: side === 'older' ? -1 : backIndex(next) };
}

/** 028: 端の読み込みの失敗(404 は閲覧できなくなった)。jumping は残し、再試行で同じ読み方をする */
export function jumpFailed(s: NotebookState, side: Side, notFound: boolean): NotebookState {
  if (s.jumping !== side) return s;
  return { ...s, [side]: notFound ? 'gone' : 'failed' };
}

/** 028: 端の読み込みをやり直す */
export function jumpRetry(s: NotebookState, side: Side): NotebookState {
  if (s.jumping !== side) return s;
  return { ...s, [side]: 'loading' };
}

/** 読み込みの成功。仮のページにいたときは、隣の日記を表示する */
export function loaded(s: NotebookState, side: Side, added: NotebookItem[], hasMore: boolean, latestDate: string | null): NotebookState {
  // 028: 表紙・裏表紙へ移る読み込みの側は、先読みの応答で隣の日記へ移らない
  if (s.jumping === side) return s;
  if (side === 'older') {
    // 仮のページにいて0件なら、-1 のまま(端が確認されれば表紙になる。027 FR-015)
    const index = s.index === -1 ? added.length - 1 : s.index + added.length;
    return { ...s, items: [...added, ...s.items], index, older: edgeOf(hasMore), latestDate };
  }
  // index は変えない。仮のページにいて0件なら、そのまま(端が確認されれば裏表紙になる。027 FR-015)
  const split = splitTodayDraft(added, s.todayDate);
  return { ...s, ...(split.todayDraft ? { todayDraft: true } : {}), items: [...s.items, ...split.items], newer: edgeOf(hasMore), latestDate };
}

/** 読み込みの失敗(404 は閲覧できなくなった)。日記と表示中のページは変えない */
export function loadFailed(s: NotebookState, side: Side, notFound: boolean): NotebookState {
  if (s.jumping === side) return s;
  return { ...s, [side]: notFound ? 'gone' : 'failed' };
}

/** 読み込みを始める(再試行も同じ) */
export function retry(s: NotebookState, side: Side): NotebookState {
  return { ...s, [side]: 'loading' };
}

/** 先に読むべき向き。読み込み中・失敗・404・本当の端では求めない */
export function wantsPrefetch(s: NotebookState): Side | null {
  if (s.older === 'more' && s.index <= PREFETCH_DISTANCE) return 'older';
  if (s.newer === 'more' && s.index >= s.items.length - 1 - PREFETCH_DISTANCE) return 'newer';
  return null;
}

/** いいねの変化。該当する日記の liked と likeCount だけを書き換える */
export function likeChanged(s: NotebookState, date: string, state: LikeState): NotebookState {
  return { ...s, items: s.items.map((i) => (i.date === date ? { ...i, liked: state.liked, likeCount: state.likeCount } : i)) };
}

/** 039: お気に入りの変化。該当する日記の favorite だけを書き換える(ほかの日記・index・turn・seq は変えない。一致しなければ内容は変わらない) */
export function favoriteChanged(s: NotebookState, date: string, favorite: boolean): NotebookState {
  return { ...s, items: s.items.map((i) => (i.date === date ? { ...i, favorite } : i)) };
}

/**
 * 039: 日記の削除。該当する日記を取り除き、表示中の位置を data-model.md §2 の表のとおりに決める(上から順に最初に当てはまる行)。
 * turn は取り除いた日記をめくりの紙として描かないよう null にし、latestDate は取り除いた日付なら残りの最後の日付(なければ null)にする
 */
export function diaryRemoved(s: NotebookState, date: string): NotebookState {
  const i = s.items.findIndex((d) => d.date === date);
  if (i === -1) return s;
  const items = s.items.filter((d) => d.date !== date);
  let index: number;
  if (i < s.index) index = s.index - 1;
  else if (i > s.index) index = s.index;
  else if (i < items.length) index = i;
  else if (s.newer !== 'end') index = i;
  else if (i > 0) index = i - 1;
  else if (items.length === 0 && s.older !== 'end') index = -1;
  else index = todayPageIn(items, true, s.todayDate) ? items.length : -1; // ここでは newer は end
  const latestDate = s.latestDate === date ? (items.at(-1)?.date ?? null) : s.latestDate;
  return { ...s, items, index, turn: null, latestDate };
}

/**
 * 024: ページをめくる間に描く紙。リングを軸に回す紙(leaves。返る順。028: 続けてめくるときは白紙を含む)と、「前」のときだけ下に敷く紙(under)
 * - 次: 出ていく日記を回す(下には動かない層の次のページが見える)
 * - 前: 出ていく日記を下に敷き、入ってくる日記(今のページ。仮のページなら白紙)を回して上に重ねる
 */
export function turnLayers(s: NotebookState): { under: Exclude<Sheet, 'blank'> | null; leaves: Sheet[] } | null {
  const turn = s.turn;
  if (!turn) return null;
  const blanks = Array.from({ length: turn.blanks }, (): Sheet => 'blank');
  // 028: leaves は返る順。「次」は今の紙が先に返り、そのあと白紙。「前」は白紙が先に返り、最後に入ってくる紙
  if (turn.direction === 'next') return { under: null, leaves: [turn.leaf, ...blanks] };
  return { under: turn.from === 'blank' ? null : turn.from, leaves: [...blanks, turn.leaf] };
}

/**
 * 026: URL の `date` が変わったとき、それがめくりで自分が書いた `date` の反映か、外からの変更(「戻る」「進む」・リンク)かを決める。
 * pending は、自分が書いて、まだ URL に反映されていない `date`(書いた順)。
 * 自分の書き込みなら、その `date` までを並びから取り除く(その後に書いたものは、まだ反映されていないので残す)。
 * 外からの変更なら、並びを空にする(開き直すため)
 */
export function consumeOwnWrite(pending: string[], urlDate: string | null): { own: boolean; rest: string[] } {
  const at = urlDate === null ? -1 : pending.indexOf(urlDate);
  return at < 0 ? { own: false, rest: [] } : { own: true, rest: pending.slice(at + 1) };
}
