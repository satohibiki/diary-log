import { describe, expect, it } from 'vitest';
import {
  consumeOwnWrite,
  backCover,
  canFlip,
  frontCover,
  positionOf,
  sheetAt,
  likeChanged,
  loaded,
  loadFailed,
  openState,
  retry,
  turnEnded,
  turnLayers,
  wantsPrefetch,
  flip,
  jump,
  jumpFailed,
  jumpLoaded,
  jumpRetry,
  RIFFLE_BLANKS,
  type NotebookItem,
  type NotebookState,
  type Turn,
} from '../src/features/notebook/notebook-state.ts';

const author = { handle: 'carol', nickname: 'きゃろる', hasAvatar: false };
const item = (day: number): NotebookItem => ({
  date: `2026-01-${String(day).padStart(2, '0')}`,
  style: 'line',
  body: `日記${String(day)}`,
  weather: null,
  imageUrl: null,
  author,
  favorite: false,
  tags: [],
  liked: false,
  canLike: true,
  likeCount: 0,
  commentCount: 0,
  avatarVersion: 1,
});
const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => item(from + i));
// 027: ノートの最新の日付(表紙のラベル用)。応答の latestDate
const LATEST = '2026-01-31';
const dates = (s: { items: NotebookItem[] }) => s.items.map((i) => i.date.slice(-2));

describe('openState', () => {
  it('opens at the last page, with the ends decided by hasOlder / hasNewer', () => {
    const s = openState(days(1, 3), false, false, LATEST);
    expect(s.index).toBe(2);
    expect([s.older, s.newer]).toEqual(['end', 'end']);
    expect(s.turn).toBeNull();
    const t = openState(days(1, 3), true, false, LATEST);
    expect([t.older, t.newer]).toEqual(['more', 'end']);
  });

  it('opens at a given index with both ends from the response', () => {
    const s = openState(days(10, 14), true, true, LATEST, 2);
    expect(s.index).toBe(2);
    expect([s.older, s.newer]).toEqual(['more', 'more']);
  });
});

describe('latestDate (027 data-model.md §1)', () => {
  it('openState keeps the latestDate it is given, including null', () => {
    expect(openState(days(1, 3), false, false, '2026-01-31').latestDate).toBe('2026-01-31');
    expect(openState(days(1, 3), false, false, null).latestDate).toBeNull();
    expect(openState(days(10, 14), true, true, '2026-02-01', 2)).toMatchObject({ index: 2, latestDate: '2026-02-01' });
  });

  it('loaded replaces the latestDate with the one of the newest response, on both sides', () => {
    const s = openState(days(5, 7), true, true, '2026-01-31');
    expect(loaded(s, 'older', days(1, 4), false, '2026-02-02').latestDate).toBe('2026-02-02');
    expect(loaded(s, 'newer', days(8, 9), false, '2026-02-03').latestDate).toBe('2026-02-03');
    expect(loaded(s, 'older', [], false, null).latestDate).toBeNull();
  });
});

describe('flip', () => {
  it('moves the index and creates a turn of the outgoing item with a new seq', () => {
    const s0 = openState(days(1, 3), false, false, LATEST);
    const s1 = flip(s0, 'prev', false);
    expect(s1.index).toBe(1);
    expect(s1.turn).toMatchObject({ from: s0.items[2], direction: 'prev' });
    const s2 = flip(s1, 'prev', false);
    expect(s2.index).toBe(0);
    expect(s2.turn?.seq).toBeGreaterThan(s1.turn?.seq ?? 0);
    const s3 = flip(s2, 'next', false);
    expect(s3.index).toBe(1);
    expect(s3.turn).toMatchObject({ from: s0.items[0], direction: 'next' });
  });

  it('makes no turn when motion is reduced', () => {
    const s = flip(openState(days(1, 3), false, false, LATEST), 'prev', true);
    expect(s.index).toBe(1);
    expect(s.turn).toBeNull();
  });

  // 027 FR-011〜FR-013 による仕様変更(023 FR-009 の置き換え): 本当の端でも最初・最後のページから表紙・裏表紙へめくれ、その先で止まる
  it('flips from the first page to the front cover and from the last page to the back cover, and stops there', () => {
    const last = openState(days(1, 3), false, false, LATEST);
    expect(canFlip(last, 'next')).toBe(true);
    const back = flip(last, 'next', true);
    expect(back.index).toBe(3);
    expect(backCover(back)).toBe(true);
    expect(canFlip(back, 'next')).toBe(false);
    expect(flip(back, 'next', false)).toEqual(back);
    const first = flip(flip(last, 'prev', true), 'prev', true);
    expect(canFlip(first, 'prev')).toBe(true);
    const front = flip(first, 'prev', true);
    expect(front.index).toBe(-1);
    expect(frontCover(front)).toBe(true);
    expect(canFlip(front, 'prev')).toBe(false);
    expect(flip(front, 'prev', false)).toEqual(front);
  });

  // 027: 日記1件のノートは 表紙 ⇄ 1件 ⇄ 裏表紙
  it('a one-diary notebook goes front cover, the diary, back cover', () => {
    const s = openState(days(1, 1), false, false, LATEST);
    expect([frontCover(s), backCover(s)]).toEqual([false, false]);
    const front = flip(s, 'prev', true);
    expect(frontCover(front)).toBe(true);
    expect(flip(front, 'next', true).index).toBe(0);
    const back = flip(s, 'next', true);
    expect(backCover(back)).toBe(true);
    expect(flip(back, 'prev', true).index).toBe(0);
  });

  it('moves to a placeholder at the loaded edge when more can be read, and can come back', () => {
    const s0 = flip(flip(openState(days(1, 3), true, false, LATEST), 'prev', true), 'prev', true);
    expect(s0.index).toBe(0);
    expect(frontCover(s0)).toBe(false);
    const placeholder = flip(s0, 'prev', false);
    expect(placeholder.index).toBe(-1);
    expect(placeholder.older).toBe('more');
    expect(wantsPrefetch(placeholder)).toBe('older');
    // 仮のページからさらに前へは変わらない
    expect(flip(placeholder, 'prev', false)).toEqual(placeholder);
    // 逆向きには戻れる
    expect(flip(placeholder, 'next', true).index).toBe(0);
  });

  it('turns a newer-side placeholder symmetrically', () => {
    const s = flip(openState(days(1, 3), false, true, LATEST), 'next', true);
    expect(s.index).toBe(3);
    expect(flip(s, 'next', true)).toEqual(s);
    expect(flip(s, 'prev', true).index).toBe(2);
  });

  it('replaces a running turn on the next flip and moves one more page (FR-011)', () => {
    const s1 = flip(openState(days(1, 3), false, false, LATEST), 'prev', false);
    const s2 = flip(s1, 'prev', false);
    expect(s2.index).toBe(0);
    expect(s2.turn).toMatchObject({ from: s1.items[1], direction: 'prev' });
    expect(s2.turn?.seq).not.toBe(s1.turn?.seq);
  });

  it('ends a turn', () => {
    const s = flip(openState(days(1, 3), false, false, LATEST), 'prev', false);
    expect(turnEnded(s, s.turn?.seq).turn).toBeNull();
    // 古い動きの終わりは、新しい動きを消さない
    expect(turnEnded(s, (s.turn?.seq ?? 0) - 1).turn).toEqual(s.turn);
  });
});

describe('loaded / failures', () => {
  const atPlaceholder = () => flip(flip(flip(openState(days(5, 7), true, false, LATEST), 'prev', true), 'prev', true), 'prev', true);

  it('prepends older items and shifts the index so the same page stays shown', () => {
    const s = flip(openState(days(5, 7), true, false, LATEST), 'prev', true);
    const t = loaded(s, 'older', days(1, 4), true, LATEST);
    expect(dates(t)).toEqual(['01', '02', '03', '04', '05', '06', '07']);
    expect(t.items[t.index]?.date).toBe('2026-01-06');
    expect(t.older).toBe('more');
    expect(loaded(s, 'older', days(1, 4), false, LATEST).older).toBe('end');
  });

  it('shows the neighbouring diary when loaded from the placeholder', () => {
    const s = atPlaceholder();
    expect(s.index).toBe(-1);
    const t = loaded({ ...s, older: 'loading' }, 'older', days(1, 4), false, LATEST);
    expect(t.items[t.index]?.date).toBe('2026-01-04');
    expect(t.older).toBe('end');
  });

  it('appends newer items symmetrically, showing the first added item from the placeholder', () => {
    const s = flip(openState(days(1, 3), false, true, LATEST), 'next', true);
    expect(s.index).toBe(3);
    const t = loaded({ ...s, newer: 'loading' }, 'newer', days(4, 6), true, LATEST);
    expect(t.items[t.index]?.date).toBe('2026-01-04');
    expect(t.newer).toBe('more');
    const u = loaded(openState(days(1, 3), false, true, LATEST), 'newer', days(4, 6), false, LATEST);
    expect(u.index).toBe(2);
    expect(u.newer).toBe('end');
  });

  // 027 FR-015 による仕様変更: 仮のページから0件で戻るのではなく、端が確認されれば表紙・裏表紙になる
  it('turns the older placeholder into the front cover when the response is empty and there is no more', () => {
    const t = loaded(atPlaceholder(), 'older', [], false, LATEST);
    expect(t.index).toBe(-1);
    expect(t.older).toBe('end');
    expect(frontCover(t)).toBe(true);
  });

  it('turns the newer placeholder into the back cover when the response is empty and there is no more', () => {
    const s = flip(openState(days(1, 3), false, true, LATEST), 'next', true);
    expect(backCover(s)).toBe(false);
    const t = loaded({ ...s, newer: 'loading' }, 'newer', [], false, LATEST);
    expect(t.index).toBe(3);
    expect(t.newer).toBe('end');
    expect(backCover(t)).toBe(true);
  });

  it('keeps items and the shown page on failure, marks failed / gone, and retry goes to loading', () => {
    const s = atPlaceholder();
    const failed = loadFailed(s, 'older', false);
    expect(failed.older).toBe('failed');
    expect(failed.items).toEqual(s.items);
    expect(failed.index).toBe(-1);
    expect(frontCover(failed)).toBe(false);
    expect(wantsPrefetch(failed)).toBeNull();
    expect(retry(failed, 'older').older).toBe('loading');
    expect(loadFailed(s, 'older', true).older).toBe('gone');
  });
});

describe('wantsPrefetch', () => {
  it('asks for a read only within 3 pages of a loadable edge, and not while loading', () => {
    const s = openState(days(1, 20), true, false, LATEST, 19);
    expect(wantsPrefetch(s)).toBeNull();
    const near = { ...s, index: 3 };
    expect(wantsPrefetch(near)).toBe('older');
    expect(wantsPrefetch({ ...near, older: 'loading' })).toBeNull();
    const newerSide = openState(days(1, 20), false, true, LATEST, 16);
    expect(wantsPrefetch(newerSide)).toBe('newer');
    expect(wantsPrefetch({ ...newerSide, index: 15 })).toBeNull();
    expect(wantsPrefetch(openState(days(1, 3), false, false, LATEST))).toBeNull();
  });
});

describe('likeChanged', () => {
  it('changes only liked and likeCount of the matching item', () => {
    const s = openState(days(1, 3), false, false, LATEST);
    const t = likeChanged(s, '2026-01-02', { liked: true, likeCount: 4 });
    expect(t.items[1]).toEqual({ ...s.items[1], liked: true, likeCount: 4 });
    expect(t.items[0]).toBe(s.items[0]);
    expect(t.items[2]).toBe(s.items[2]);
    expect(t.index).toBe(s.index);
  });
});

// 028 FR-001/FR-007 による変更: turnLayers の戻り値を { under, leaf } から { under, leaves }(返る順の紙の並び)に変えた。
// 戻り値の形だけを変えた。1枚のめくり(blanks: 0)で期待する紙は 027 までと同じ(緩めていない)
describe('turnLayers (024: ring-axis page turn)', () => {
  it('draws nothing without a turn', () => {
    expect(turnLayers(openState(days(1, 3), false, false, LATEST))).toBeNull();
  });

  it('next: the leaf is the outgoing diary and nothing is laid under it', () => {
    const s = flip(openState(days(1, 3), false, false, LATEST, 0), 'next', false);
    expect(turnLayers(s)).toEqual({ under: null, leaves: [item(1)] });
  });

  it('prev: the outgoing diary stays under, and the incoming (now shown) diary is the leaf', () => {
    const s = flip(openState(days(1, 3), false, false, LATEST), 'prev', false);
    expect(turnLayers(s)).toEqual({ under: item(3), leaves: [item(2)] });
  });

  it('prev onto a placeholder page: the leaf is blank', () => {
    // 古い側に続きがあるので、先頭から前へめくると仮のページ(index -1)になる
    const s = flip(openState(days(1, 3), true, false, LATEST, 0), 'prev', false);
    expect(s.index).toBe(-1);
    expect(turnLayers(s)).toEqual({ under: item(1), leaves: ['blank'] });
  });

  it('keeps the blank leaf when older diaries arrive mid-turn (FR-018, C29)', () => {
    const turning = flip(openState(days(8, 10), true, false, LATEST, 0), 'prev', false);
    expect(turnLayers(turning)).toEqual({ under: item(8), leaves: ['blank'] });
    const arrived = loaded(turning, 'older', days(1, 7), false, LATEST);
    // 仮のページには日記7が表示されるが、めくり始めに決めたとおり、めくる紙は白紙のまま
    expect(arrived.items[arrived.index]).toEqual(item(7));
    expect(turnLayers(arrived)).toEqual({ under: item(8), leaves: ['blank'] });
  });

  it('follows the newest turn when flipped again mid-motion', () => {
    const once = flip(openState(days(1, 3), false, false, LATEST), 'prev', false);
    const twice = flip(once, 'prev', false);
    expect(twice.turn?.seq).toBe(2);
    expect(turnLayers(twice)).toEqual({ under: item(2), leaves: [item(1)] });
  });

  it('028: a normal flip carries blanks: 0 and draws a single leaf', () => {
    const s = flip(openState(days(1, 3), false, false, LATEST), 'prev', false);
    expect(s.turn?.blanks).toBe(0);
    expect(turnLayers(s)?.leaves).toHaveLength(1);
  });

  it('028: a riffle turn lists the leaves in the order they turn (next: the leaf, then blanks; prev: blanks, then the leaf)', () => {
    const withTurn = (s: NotebookState, patch: Partial<Turn>): NotebookState => (s.turn ? { ...s, turn: { ...s.turn, ...patch } } : s);
    const next = withTurn(flip(openState(days(1, 3), false, false, LATEST, 0), 'next', false), { blanks: 3 });
    expect(turnLayers(next)).toEqual({ under: null, leaves: [item(1), 'blank', 'blank', 'blank'] });
    const prev = withTurn(flip(openState(days(1, 3), false, false, LATEST), 'prev', false), { blanks: 3 });
    expect(turnLayers(prev)).toEqual({ under: item(3), leaves: ['blank', 'blank', 'blank', item(2)] });
    expect(turnLayers(withTurn(prev, { from: 'blank' }))?.under).toBeNull();
  });

  it('draws nothing when motion is reduced, and after the turn ended', () => {
    expect(turnLayers(flip(openState(days(1, 3), false, false, LATEST), 'prev', true))).toBeNull();
    expect(turnLayers(turnEnded(flip(openState(days(1, 3), false, false, LATEST), 'prev', false)))).toBeNull();
  });
});

// 026: めくりが URL へ書いた date と、外からの URL の変更(「戻る」「進む」・リンク)を区別する
describe('consumeOwnWrite', () => {
  it('treats the reflection of a date we wrote as our own and takes it off the list', () => {
    expect(consumeOwnWrite(['2026-01-01'], '2026-01-01')).toEqual({ own: true, rest: [] });
  });

  it('takes off every date up to the reflected one and keeps the ones written after it', () => {
    expect(consumeOwnWrite(['2026-01-01', '2026-01-02'], '2026-01-01')).toEqual({ own: true, rest: ['2026-01-02'] });
    expect(consumeOwnWrite(['2026-01-01', '2026-01-02'], '2026-01-02')).toEqual({ own: true, rest: [] });
  });

  it('treats a date we did not write as an outside change and empties the list, so the notebook is reopened', () => {
    expect(consumeOwnWrite(['2026-01-01', '2026-01-02'], '2026-01-03')).toEqual({ own: false, rest: [] });
  });

  it('is not our own when the list is empty or there is no date in the URL', () => {
    expect(consumeOwnWrite([], '2026-01-01')).toEqual({ own: false, rest: [] });
    expect(consumeOwnWrite([], null)).toEqual({ own: false, rest: [] });
    expect(consumeOwnWrite(['2026-01-01'], null)).toEqual({ own: false, rest: [] });
  });
});

// 027 data-model.md §2: 表紙・裏表紙は、その側の端が end のときだけ(FR-015)
describe('front and back cover state (027)', () => {
  it('has no cover unless the side is confirmed to be the end', () => {
    for (const edge of ['more', 'loading', 'failed', 'gone'] as const) {
      const older = { ...flip(openState(days(1, 3), true, false, LATEST, 0), 'prev', true), older: edge };
      expect(older.index).toBe(-1);
      expect(frontCover(older), edge).toBe(false);
      expect(positionOf(older), edge).toBeNull();
      expect(sheetAt(older, -1), edge).toBeNull();
      const newer = { ...flip(openState(days(1, 3), false, true, LATEST), 'next', true), newer: edge };
      expect(backCover(newer), edge).toBe(false);
      expect(positionOf(newer), edge).toBeNull();
    }
  });

  it('has no covers for a notebook with no diaries (FR-019)', () => {
    const s = { ...openState([], false, false, null), index: -1 };
    expect(frontCover(s)).toBe(false);
    expect(backCover({ ...s, index: 0 })).toBe(false);
  });

  it('describes the position: diary, front and back', () => {
    const s = openState(days(1, 3), false, false, LATEST);
    expect(positionOf(s)).toEqual({ kind: 'date', date: '2026-01-03' });
    expect(positionOf(flip(flip(flip(flip(s, 'prev', true), 'prev', true), 'prev', true), 'prev', true))).toEqual({ kind: 'front' });
    expect(positionOf(flip(s, 'next', true))).toEqual({ kind: 'back' });
  });

  it('sheetAt returns the diary, the covers or null for a placeholder', () => {
    const s = openState(days(1, 3), false, true, LATEST);
    expect(sheetAt(s, 1)).toEqual(item(2));
    expect(sheetAt(s, -1)).toBe('front');
    expect(sheetAt(s, 3)).toBeNull();
    expect(sheetAt({ ...s, newer: 'end' }, 3)).toBe('back');
  });

  it('turns front → first page with the front cover as the leaf over nothing, and back (first page → front) with the first page under it', () => {
    const first = openState(days(1, 3), false, false, LATEST, 0);
    const toFront = flip(first, 'prev', false);
    expect(toFront.turn).toMatchObject({ from: item(1), direction: 'prev', leaf: 'front' });
    expect(turnLayers(toFront)).toEqual({ under: item(1), leaves: ['front'] });
    const fromFront = flip(turnEnded(toFront), 'next', false);
    expect(fromFront.index).toBe(0);
    expect(fromFront.turn).toMatchObject({ from: 'front', direction: 'next', leaf: 'front' });
    expect(turnLayers(fromFront)).toEqual({ under: null, leaves: ['front'] });
  });

  it('turns last page → back cover and back cover → last page', () => {
    const last = openState(days(1, 3), false, false, LATEST);
    const toBack = flip(last, 'next', false);
    expect(turnLayers(toBack)).toEqual({ under: null, leaves: [item(3)] });
    const fromBack = flip(turnEnded(toBack), 'prev', false);
    expect(fromBack.index).toBe(2);
    expect(turnLayers(fromBack)).toEqual({ under: 'back', leaves: [item(3)] });
  });

  it('makes no turn when motion is reduced, or when leaving a placeholder', () => {
    const first = openState(days(1, 3), false, false, LATEST, 0);
    expect(flip(first, 'prev', true).turn).toBeNull();
    const placeholder = flip(openState(days(1, 3), true, false, LATEST, 0), 'prev', false);
    expect(flip(placeholder, 'next', false).turn).toBeNull();
  });
});

describe('jump (028: 表紙・裏表紙へ一度に移る)', () => {
  const ten = (index: number) => openState(days(1, 10), false, false, LATEST, index);

  it('does nothing when already on the cover or the back cover, or when there are no diaries (# 1)', () => {
    const atFront = flip(ten(0), 'prev', true);
    expect(jump(atFront, 'front', false)).toBe(atFront);
    const atBack = flip(ten(9), 'next', true);
    expect(jump(atBack, 'back', false)).toBe(atBack);
    const empty = openState([], false, false, null);
    expect(jump(empty, 'front', false)).toBe(empty);
    expect(jump(empty, 'back', false)).toBe(empty);
  });

  it('front: from the first diary it is the same as flipping prev (# 3, FR-008)', () => {
    const s = ten(0);
    expect(jump(s, 'front', false)).toEqual(flip(s, 'prev', false));
    expect(jump(s, 'front', false).turn?.blanks).toBe(0);
  });

  it('front: from a later diary goes to the cover at once with a riffle of blanks and one more seq (# 4)', () => {
    const s = ten(9);
    const j = jump(s, 'front', false);
    expect(j.index).toBe(-1);
    expect(frontCover(j)).toBe(true);
    expect(j.seq).toBe(s.seq + 1);
    expect(j.turn).toEqual({ direction: 'prev', from: item(10), leaf: 'front', blanks: RIFFLE_BLANKS, seq: s.seq + 1 });
    expect(j.jumping).toBeNull();
    expect(positionOf(j)).toEqual({ kind: 'front' });
    expect(turnLayers(j)).toEqual({ under: item(10), leaves: ['blank', 'blank', 'blank', 'front'] });
  });

  it('front: from the back cover turns the back cover copy under the riffle', () => {
    const atBack = flip(ten(9), 'next', true);
    const j = jump(atBack, 'front', false);
    expect(j.index).toBe(-1);
    expect(j.turn).toMatchObject({ direction: 'prev', from: 'back', leaf: 'front', blanks: 3 });
  });

  it('the number of blanks does not depend on the number of diaries (FR-009, T1)', () => {
    for (const n of [3, 10, 30]) {
      const s = openState(days(1, n), false, false, LATEST);
      expect(jump(s, 'front', false).turn?.blanks).toBe(3);
      expect(jump(flip(s, 'next', true), 'front', false).turn?.blanks).toBe(3);
      expect(jump(openState(days(1, n), false, false, LATEST, 0), 'back', false).turn?.blanks).toBe(n === 1 ? 0 : 3);
    }
  });

  it('makes no turn when motion is reduced (FR-012)', () => {
    expect(jump(ten(9), 'front', true)).toMatchObject({ index: -1, turn: null });
    expect(jump(ten(0), 'back', true)).toMatchObject({ index: 10, turn: null });
  });

  it('back: from the last diary it is the same as flipping next (# 3)', () => {
    const s = ten(9);
    expect(jump(s, 'back', false)).toEqual(flip(s, 'next', false));
  });

  it('back: from an earlier diary goes to the back cover at once; the leaf is the current sheet (# 4)', () => {
    const s = ten(2);
    const j = jump(s, 'back', false);
    expect(j.index).toBe(10);
    expect(backCover(j)).toBe(true);
    expect(j.turn).toEqual({ direction: 'next', from: item(3), leaf: item(3), blanks: 3, seq: s.seq + 1 });
    expect(turnLayers(j)).toEqual({ under: null, leaves: [item(3), 'blank', 'blank', 'blank'] });
    expect(positionOf(j)).toEqual({ kind: 'back' });
  });

  it('back: from the front cover the leaf is the front cover', () => {
    const atFront = flip(ten(0), 'prev', true);
    const j = jump(atFront, 'back', false);
    expect(j.index).toBe(10);
    expect(j.turn).toMatchObject({ direction: 'next', from: 'front', leaf: 'front', blanks: 3 });
  });

  it('a one-diary notebook: from the diary both jumps are single flips; from the cover the back jump riffles', () => {
    const one = openState(days(1, 1), false, false, LATEST);
    expect(jump(one, 'front', false).turn?.blanks).toBe(0);
    expect(jump(one, 'back', false).turn?.blanks).toBe(0);
    expect(jump(flip(one, 'prev', true), 'back', false).turn?.blanks).toBe(3);
  });

  it('front with the edge not confirmed: moves to the older placeholder, loading, with a blank last leaf (# 5)', () => {
    for (const older of ['more', 'failed', 'gone'] as const) {
      const s = { ...openState(days(21, 30), true, false, LATEST), older };
      const j = jump(s, 'front', false);
      expect(j).toMatchObject({ index: -1, older: 'loading', jumping: 'older' });
      expect(frontCover(j)).toBe(false);
      expect(j.turn).toMatchObject({ direction: 'prev', from: item(30), leaf: 'blank', blanks: 3 });
    }
  });

  it('pressing again while the same jump is loading does nothing (# 2)', () => {
    const j = jump(openState(days(21, 30), true, false, LATEST), 'front', false);
    expect(jump(j, 'front', false)).toBe(j);
  });

  it('back with the edge not confirmed: moves to the newer placeholder, loading (# 5)', () => {
    const s = openState(days(1, 10), false, true, LATEST, -1);
    const j = jump(s, 'back', false);
    expect(j).toMatchObject({ index: 10, newer: 'loading', jumping: 'newer' });
    expect(j.turn).toMatchObject({ direction: 'next', from: 'front', leaf: 'front', blanks: 3 });
  });

  it('jumpLoaded replaces the items, puts the index on the edge and decides the edges from the response (T3)', () => {
    const j = jump(openState(days(21, 30), true, false, LATEST), 'front', false);
    const done = jumpLoaded(j, 'older', days(1, 10), false, true, LATEST);
    expect(dates(done)).toEqual(days(1, 10).map((i) => i.date.slice(-2)));
    expect(done).toMatchObject({ index: -1, older: 'end', newer: 'more', jumping: null });
    expect(frontCover(done)).toBe(true);
    expect(done.turn).toBe(j.turn);
    expect(done.seq).toBe(j.seq);
    // 応答が hasOlder: true なら表紙にしない
    const notEnd = jumpLoaded(j, 'older', days(1, 10), true, true, LATEST);
    expect(frontCover(notEnd)).toBe(false);
    expect(notEnd.older).toBe('more');
    // 新しい側
    const back = jump(openState(days(1, 10), false, true, LATEST, -1), 'back', false);
    const backDone = jumpLoaded(back, 'newer', days(21, 30), true, false, '2026-01-31');
    expect(backDone).toMatchObject({ index: 10, newer: 'end', older: 'more', jumping: null, latestDate: '2026-01-31' });
    expect(backCover(backDone)).toBe(true);
  });

  it('jumpLoaded / jumpFailed / jumpRetry leave the state alone when that side is not being jumped to', () => {
    const s = openState(days(21, 30), true, false, LATEST);
    expect(jumpLoaded(s, 'older', days(1, 10), false, true, LATEST)).toBe(s);
    expect(jumpFailed(s, 'older', false)).toBe(s);
    expect(jumpRetry(s, 'older')).toBe(s);
    const j = jump(s, 'front', false);
    expect(jumpLoaded(j, 'newer', days(1, 10), false, true, LATEST)).toBe(j);
    expect(jumpFailed(j, 'newer', false)).toBe(j);
  });

  it('jumpFailed marks failed / gone and keeps jumping; jumpRetry goes back to loading', () => {
    const j = jump(openState(days(21, 30), true, false, LATEST), 'front', false);
    const failed = jumpFailed(j, 'older', false);
    expect(failed).toMatchObject({ older: 'failed', jumping: 'older', index: -1 });
    expect(frontCover(failed)).toBe(false);
    expect(jumpFailed(j, 'older', true).older).toBe('gone');
    expect(jumpRetry(failed, 'older')).toMatchObject({ older: 'loading', jumping: 'older' });
    // 失敗した後にもう一度押すと、同じ読み込みをやり直す
    expect(jump(failed, 'front', false)).toMatchObject({ older: 'loading', jumping: 'older', index: -1 });
  });

  it('a flip while loading cancels the jump: the oldest loaded page is shown (30 items: 1/21) and older goes back to more (L3, FR-015)', () => {
    const j = jump(openState(days(21, 30), true, false, LATEST), 'front', false);
    const f = flip(j, 'next', false);
    expect(f).toMatchObject({ index: 0, jumping: null, older: 'more' });
    expect(sheetAt(f, f.index)).toEqual(item(21));
    // 後から届いた応答は捨てる
    expect(jumpLoaded(f, 'older', days(1, 10), false, true, LATEST)).toBe(f);
    expect(jumpFailed(f, 'older', false)).toBe(f);
  });

  it('flip does not cancel the jump when it cannot move (the placeholder cannot go prev)', () => {
    const j = jump(openState(days(21, 30), true, false, LATEST), 'front', false);
    expect(flip(j, 'prev', false)).toBe(j);
  });

  it('the opposite jump while loading cancels the first and starts the other side', () => {
    const j = jump(openState(days(21, 30), true, true, LATEST), 'front', false);
    const b = jump(j, 'back', false);
    expect(b).toMatchObject({ index: 10, older: 'more', newer: 'loading', jumping: 'newer' });
  });

  it('loaded / loadFailed on the jumping side are dropped; the other side keeps the 027 behaviour', () => {
    const j = jump(openState(days(21, 30), true, true, LATEST), 'front', false);
    expect(loaded(j, 'older', days(11, 20), true, LATEST)).toBe(j);
    expect(loadFailed(j, 'older', false)).toBe(j);
    expect(loaded(j, 'newer', days(31, 31), false, LATEST).newer).toBe('end');
    expect(loadFailed(j, 'newer', false).newer).toBe('failed');
  });

  it('openState has no jump in progress', () => {
    expect(openState(days(1, 3), false, false, LATEST).jumping).toBeNull();
  });
});
