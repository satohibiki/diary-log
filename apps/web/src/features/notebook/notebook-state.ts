// 023: ノートの画面の状態。保存せず、ノートの部品の state にだけ持つ(FR-015、FR-018)。
// 状態の移り変わりは、副作用のない関数にして単体で確かめられるようにする(data-model.md「画面の状態」)
import type { LikeState, ListedDiary } from '@diary/shared';

/** avatarVersion: その日記を含むまとまりを読み込んだときの番号(021) */
export type NotebookItem = ListedDiary & { avatarVersion: number };

/** more: まだ読んでいない日記がある / loading: 読み込み中 / failed: 失敗(再試行できる) / gone: 404 / end: 本当の端 */
export type Edge = 'more' | 'loading' | 'failed' | 'gone' | 'end';
export type Direction = 'prev' | 'next';
/** older は古い側(前のページの向き)、newer は新しい側 */
export type Side = 'older' | 'newer';
/** leaf: めくる紙(024)。めくり始めに決める。「前」で仮のページへ戻るときは、あとで日記が届いても白紙のまま */
export type Turn = { from: NotebookItem; direction: Direction; seq: number; leaf: NotebookItem | 'blank' };

export type NotebookState = {
  /** 日付の古い順 */
  items: NotebookItem[];
  /** 表示中の位置。-1 = 古い側の仮のページ、items.length = 新しい側の仮のページ */
  index: number;
  older: Edge;
  newer: Edge;
  /** めくれる紙(動きの間だけ) */
  turn: Turn | null;
  /** 動きの通し番号 */
  seq: number;
  /** 027: 最後に受け取った応答の latestDate(閲覧できる最新の日付。表紙のラベル用) */
  latestDate: string | null;
};

/** 端から、この数のページ以内に入ったら、先に次のまとまりを読む(FR-013) */
export const PREFETCH_DISTANCE = 3;

const edgeOf = (hasMore: boolean): Edge => (hasMore ? 'more' : 'end');

/** 開いた直後の状態。index を省くと最後のページ(最新) */
export function openState(
  items: NotebookItem[],
  hasOlder: boolean,
  hasNewer: boolean,
  latestDate: string | null,
  index = items.length - 1,
): NotebookState {
  return { items, index, older: edgeOf(hasOlder), newer: edgeOf(hasNewer), turn: null, seq: 0, latestDate };
}

/** 最初のページ(本当の端)を表示している */
export const isFirst = (s: NotebookState): boolean => s.index === 0 && s.older === 'end';
/** 最後のページ(本当の端)を表示している */
export const isLast = (s: NotebookState): boolean => s.index === s.items.length - 1 && s.newer === 'end';

/** その向きにめくれる(本当の端と、仮のページから同じ向きへは、めくれない) */
export function canFlip(s: NotebookState, direction: Direction): boolean {
  if (direction === 'prev') return s.index > -1 && !isFirst(s);
  return s.index < s.items.length && !isLast(s);
}

/** 1ページめくる。動きを減らす設定のときと、仮のページから出るときは、めくれる紙を作らない */
export function flip(s: NotebookState, direction: Direction, reducedMotion: boolean): NotebookState {
  if (!canFlip(s, direction)) return s;
  const outgoing = s.items[s.index];
  const seq = s.seq + 1;
  const index = s.index + (direction === 'prev' ? -1 : 1);
  // めくる紙は、めくり始めの時点で決める(あとから読み込みで仮のページに日記が届いても、動きをやり直さない。FR-018)
  const leaf = direction === 'next' ? outgoing : (s.items[index] ?? 'blank');
  return {
    ...s,
    index,
    turn: outgoing && leaf && !reducedMotion ? { from: outgoing, direction, seq, leaf } : null,
    seq,
  };
}

/** 動きの終わり。seq を渡すと、その動きが今の動きのときだけ消す(古い終わりが新しい動きを消さない) */
export function turnEnded(s: NotebookState, seq?: number): NotebookState {
  if (!s.turn || (seq !== undefined && s.turn.seq !== seq)) return s;
  return { ...s, turn: null };
}

/** 読み込みの成功。仮のページにいたときは、隣の日記を表示する */
export function loaded(s: NotebookState, side: Side, added: NotebookItem[], hasMore: boolean, latestDate: string | null): NotebookState {
  if (side === 'older') {
    const index = s.index === -1 ? Math.max(added.length - 1, 0) : s.index + added.length;
    return { ...s, items: [...added, ...s.items], index, older: edgeOf(hasMore), latestDate };
  }
  const atPlaceholder = s.index === s.items.length;
  const index = atPlaceholder && added.length === 0 ? s.items.length - 1 : s.index;
  return { ...s, items: [...s.items, ...added], index, newer: edgeOf(hasMore), latestDate };
}

/** 読み込みの失敗(404 は閲覧できなくなった)。日記と表示中のページは変えない */
export function loadFailed(s: NotebookState, side: Side, notFound: boolean): NotebookState {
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

/**
 * 024: ページをめくる間に描く紙。リングを軸に回す紙(leaf)と、「前」のときだけ下に敷く紙(under)
 * - 次: 出ていく日記を回す(下には動かない層の次のページが見える)
 * - 前: 出ていく日記を下に敷き、入ってくる日記(今のページ。仮のページなら白紙)を回して上に重ねる
 */
export function turnLayers(s: NotebookState): { under: NotebookItem | null; leaf: NotebookItem | 'blank' } | null {
  const turn = s.turn;
  if (!turn) return null;
  if (turn.direction === 'next') return { under: null, leaf: turn.leaf };
  return { under: turn.from, leaf: turn.leaf };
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
