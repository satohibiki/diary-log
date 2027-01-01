import { describe, expect, it } from 'vitest';
import {
  consumeOwnWrite,
  backCover,
  backIndex,
  canFlip,
  hasTodayPage,
  openIndex,
  todayMode,
  todayPageIn,
  todaySaved,
  todayWritten,
  frontCover,
  positionOf,
  sheetAt,
  likeChanged,
  favoriteChanged,
  diaryRemoved,
  loaded,
  loadFailed,
  openState,
  splitTodayDraft,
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
  draft: false, date: `2026-01-${String(day).padStart(2, '0')}`,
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

// 029 data-model.md §3: 自分のノートの今日のページ(FR-002〜FR-004、FR-006a、FR-014〜FR-016、FR-019)
// 031 FR-001〜FR-005 による仕様変更(029 Q3 を A に改めた): 今日の日記がある日は、今日のページ(編集)を置かない
describe('today page (029, changed by 031)', () => {
  const TODAY = '2026-01-05';
  /** 自分のノート。日記は 1/1〜1/3、今日は 1/5。index を省くと開いたときの位置(今日のページ) */
  const mine = (items = days(1, 3), index: number = items.length, newer = false, todayDate: string | null = TODAY) =>
    openState(items, false, newer, items.length > 0 ? LATEST : null, index, todayDate);

  it('(1) hasTodayPage: only with a todayDate and a confirmed newer end', () => {
    expect(hasTodayPage(mine())).toBe(true);
    expect(hasTodayPage(mine(days(1, 3), 3, false, null))).toBe(false);
    for (const newer of ['more', 'loading', 'failed', 'gone'] as const) {
      expect(hasTodayPage({ ...mine(), newer }), newer).toBe(false);
    }
    // 031 FR-001: 最後の日記が今日なら、今日のページを置かない(029 Q3 を A に改めた)
    expect(hasTodayPage(mine([...days(1, 3), item(5)], 3))).toBe(false);
  });

  it('(1) todayPageIn: the one condition for placing the today page (031 FR-001)', () => {
    expect(todayPageIn(days(1, 3), true, TODAY)).toBe(true);
    expect(todayPageIn([], true, TODAY)).toBe(true);
    expect(todayPageIn([...days(1, 3), item(6)], true, TODAY)).toBe(true); // clock-behind
    expect(todayPageIn([...days(1, 3), item(5)], true, TODAY)).toBe(false);
    expect(todayPageIn(days(1, 3), true, null)).toBe(false);
    expect(todayPageIn(days(1, 3), false, TODAY)).toBe(false);
  });

  it('(2) todayMode: null when the last diary is today (no edit page, 031 FR-001), new before it or with no diaries, clock-behind after it, saved after todayWritten', () => {
    expect(todayMode(mine([...days(1, 3), item(5)], 3))).toBeNull();
    expect(todayMode(todayWritten(mine()))).toBe('saved');
    expect(todayMode(mine())).toBe('new');
    expect(todayMode(mine([], 0))).toBe('new');
    expect(todayMode(mine([...days(1, 3), item(6)], 4))).toBe('clock-behind');
    expect(todayMode(mine(days(1, 3), 3, false, null))).toBeNull();
    expect(todayMode({ ...mine(), newer: 'more' })).toBeNull();
  });

  it('(3) backIndex is one more with the today page', () => {
    expect(backIndex(mine())).toBe(4);
    expect(backIndex(mine(days(1, 3), 2, false, null))).toBe(3);
    expect(backIndex({ ...mine(), newer: 'more' })).toBe(3);
    // 031 FR-002: 今日の日記があれば今日のページがないので、裏表紙は今日の日記のページの次
    expect(backIndex(mine([...days(1, 3), item(5)], 3))).toBe(4);
  });

  it('(4) sheetAt: today page after the last diary, back cover after it; with no diaries the cover, today page and back cover', () => {
    const s = mine();
    expect(sheetAt(s, 2)).toEqual(item(3));
    expect(sheetAt(s, 3)).toBe('today');
    expect(sheetAt(s, 4)).toBe('back');
    expect(sheetAt(s, -1)).toBe('front');
    expect(sheetAt(s, 5)).toBeNull();
    // 031 FR-002: 今日の日記があれば、その次が裏表紙(今日のページはない)
    const written = mine([...days(1, 3), item(5)], 3);
    expect(sheetAt(written, 3)).toEqual(item(5));
    expect(sheetAt(written, 4)).toBe('back');
    expect(sheetAt(written, 5)).toBeNull();
    const empty = mine([], 0);
    expect(sheetAt(empty, -1)).toBe('front');
    expect(sheetAt(empty, 0)).toBe('today');
    expect(sheetAt(empty, 1)).toBe('back');
    // 他人の0件のノートは今と同じく表紙も裏表紙もない
    const others = openState([], false, false, null);
    expect(sheetAt(others, -1)).toBeNull();
    expect(sheetAt(others, 0)).toBeNull();
  });

  it('(4) a newer side that is not confirmed is a placeholder, not a today page or a back cover', () => {
    const s = { ...mine(days(1, 3), 3, true), newer: 'loading' as const };
    expect(sheetAt(s, 3)).toBeNull();
    expect(sheetAt(s, 4)).toBeNull();
  });

  it('(5) positionOf: the today page', () => {
    expect(positionOf(mine())).toEqual({ kind: 'today' });
    expect(positionOf(flip(mine(), 'next', true))).toEqual({ kind: 'back' });
  });

  it('(6) canFlip: next from the today page, not from the back cover', () => {
    expect(canFlip(mine(), 'next')).toBe(true);
    expect(canFlip(mine(days(1, 3), 4), 'next')).toBe(false);
    expect(canFlip(mine(days(1, 3), 4), 'prev')).toBe(true);
    expect(canFlip(mine(), 'prev')).toBe(true);
    // 031 FR-002: 今日の日記のページから「次」で裏表紙、裏表紙から先はない
    const written = [...days(1, 3), item(5)];
    expect(canFlip(mine(written, 3), 'next')).toBe(true);
    expect(canFlip(mine(written, 4), 'next')).toBe(false);
  });

  it('(7) flip: the last diary → the today page → the back cover, and back; the leaf is the today page', () => {
    const last = mine(days(1, 3), 2);
    const toToday = flip(last, 'next', false);
    expect(toToday.index).toBe(3);
    expect(sheetAt(toToday, toToday.index)).toBe('today');
    expect(toToday.turn).toMatchObject({ from: item(3), leaf: item(3), direction: 'next' });
    const toBack = flip(toToday, 'next', false);
    expect(backCover(toBack)).toBe(true);
    expect(toBack.turn).toMatchObject({ from: 'today', leaf: 'today', direction: 'next' });
    const backToToday = flip(toBack, 'prev', false);
    expect(backToToday.index).toBe(3);
    expect(backToToday.turn).toMatchObject({ from: 'back', leaf: 'today', direction: 'prev' });
    expect(turnLayers(backToToday)).toEqual({ under: 'back', leaves: ['today'] });
    const todayToLast = flip(toToday, 'prev', false);
    expect(todayToLast.turn).toMatchObject({ from: 'today', leaf: item(3), direction: 'prev' });
    expect(turnLayers(todayToLast)).toEqual({ under: 'today', leaves: [item(3)] });
  });

  it('(7) flip: with a diary of today the next page of it is the back cover and the leaf is that diary (031 FR-002)', () => {
    const written = mine([...days(1, 3), item(5)], 3);
    const toBack = flip(written, 'next', false);
    expect(backCover(toBack)).toBe(true);
    expect(toBack.turn).toMatchObject({ from: item(5), leaf: item(5), direction: 'next', blanks: 0 });
    const back = flip(toBack, 'prev', false);
    expect(back.index).toBe(3);
    expect(back.turn).toMatchObject({ from: 'back', leaf: item(5), direction: 'prev' });
    expect(turnLayers(back)).toEqual({ under: 'back', leaves: [item(5)] });
  });

  it('(8) openIndex: where the notebook opens', () => {
    const three = days(1, 3);
    const withToday = [...three, item(5)];
    // 自分のノート: 指定なしは、今日の日記がなければ今日のページ、あれば最新の日記
    expect(openIndex({ kind: 'latest' }, three, false, TODAY)).toBe(3);
    expect(openIndex({ kind: 'latest' }, withToday, false, TODAY)).toBe(3);
    expect(openIndex({ kind: 'latest' }, [], false, TODAY)).toBe(0);
    // 今日のページ・裏表紙(今日のページの次)・表紙・日付。031 FR-005: 今日の日記があれば today は今日の日記のページ、back はその次
    expect(openIndex({ kind: 'today' }, three, false, TODAY)).toBe(3);
    expect(openIndex({ kind: 'today' }, withToday, false, TODAY)).toBe(3);
    expect(openIndex({ kind: 'back' }, three, false, TODAY)).toBe(4);
    expect(openIndex({ kind: 'back' }, withToday, false, TODAY)).toBe(4);
    expect(openIndex({ kind: 'back' }, [], false, TODAY)).toBe(1);
    expect(openIndex({ kind: 'front' }, three, false, TODAY)).toBe(-1);
    expect(openIndex({ kind: 'date', date: '2026-01-02' }, three, false, TODAY)).toBe(1);
    expect(openIndex({ kind: 'date', date: '2026-01-09' }, three, false, TODAY)).toBe(0);
    // 057: 今日の下書きは items にない。今日の日付を指したら、今日のページ(items.length)を開く。新しい側に続きがあれば開かない
    expect(openIndex({ kind: 'date', date: TODAY }, three, false, TODAY)).toBe(3);
    expect(openIndex({ kind: 'date', date: TODAY }, three, true, TODAY)).toBe(0);
    // 自分のノートでも、新しい側に続きがあれば今日のページはない(日付で開いたとき)
    expect(openIndex({ kind: 'date', date: '2026-01-02' }, three, true, TODAY)).toBe(1);
    expect(openIndex({ kind: 'latest' }, three, true, TODAY)).toBe(2);
    // 他人のノートは今と同じ
    expect(openIndex({ kind: 'latest' }, three, false, null)).toBe(2);
    expect(openIndex({ kind: 'back' }, three, false, null)).toBe(3);
    expect(openIndex({ kind: 'front' }, three, false, null)).toBe(-1);
  });

  it('(8) the state opened with openIndex shows the expected sheet', () => {
    const three = days(1, 3);
    const s = openState(three, false, false, LATEST, openIndex({ kind: 'latest' }, three, false, TODAY), TODAY);
    expect(sheetAt(s, s.index)).toBe('today');
    const edit = [...three, item(5)];
    const t = openState(edit, false, false, LATEST, openIndex({ kind: 'latest' }, edit, false, TODAY), TODAY);
    expect(sheetAt(t, t.index)).toEqual(item(5));
  });

  // 031 FR-004 による仕様変更(029 Q3 を A に改めた): 保存すると今日のページが今日の日記のページになり、編集のページは残らない
  it('(9) todaySaved: a new diary is added last, its page is where the today page was and the back cover follows (031 FR-004)', () => {
    const s = mine();
    const saved = todaySaved(s, item(5));
    expect(dates(saved)).toEqual(['01', '02', '03', '05']);
    expect(saved.index).toBe(3);
    expect(sheetAt(saved, 3)).toEqual(item(5));
    expect(sheetAt(saved, 4)).toBe('back');
    expect(hasTodayPage(saved)).toBe(false);
    expect(todayMode(saved)).toBeNull();
    expect(saved.latestDate).toBe(LATEST);
    expect(saved.turn).toBe(s.turn);
    expect(saved.seq).toBe(s.seq);
    // 0件: 最新の日付は保存した日記の日付になる。表紙 → 1/5 → 裏表紙
    const first = todaySaved(mine([], 0), item(5));
    expect(first).toMatchObject({ index: 0, latestDate: '2026-01-05' });
    expect(dates(first)).toEqual(['05']);
    expect(sheetAt(first, 0)).toEqual(item(5));
    expect(sheetAt(first, 1)).toBe('back');
    expect(sheetAt(first, -1)).toBe('front');
  });

  it('(9) todaySaved after todayWritten: the saved page is replaced by the diary page too (031 FR-004)', () => {
    const written = todayWritten(mine());
    expect(todayMode(written)).toBe('saved');
    const saved = todaySaved(written, item(5));
    expect(hasTodayPage(saved)).toBe(false);
    expect(sheetAt(saved, 3)).toEqual(item(5));
    expect(sheetAt(saved, 4)).toBe('back');
  });

  it('(9) todaySaved: with a diary of today there is no today page, so nothing is replaced (031 FR-001, FR-004)', () => {
    // 029 では編集の保存で置き換えていた。031 では今日の日記があれば今日のページがなく、保存の経路もないので、状態は変わらない
    const s = mine([...days(1, 3), item(5)], 3);
    expect(todaySaved(s, { ...item(5), body: 'なおした' })).toBe(s);
  });

  it('(9) todaySaved: ignores a date other than todayDate and a notebook without the today page', () => {
    const s = mine();
    expect(todaySaved(s, item(4))).toBe(s);
    const none = mine(days(1, 3), 2, false, null);
    expect(todaySaved(none, item(5))).toBe(none);
    const loading = { ...mine(), newer: 'loading' as const };
    expect(todaySaved(loading, item(5))).toBe(loading);
  });

  // 031 FR-004 による仕様変更(029 Q3 を A に改めた): 今日のページがなくなるので、029 の index + 1 の補正をなくした
  it('(9) todaySaved keeps the index wherever the user was while saving: a back cover stays the back cover (031 FR-004, 監査 M1)', () => {
    const atBack = mine(days(1, 3), 4);
    const savedAtBack = todaySaved(atBack, item(5));
    expect(savedAtBack.index).toBe(4);
    expect(backCover(savedAtBack)).toBe(true);
    expect(sheetAt(savedAtBack, 3)).toEqual(item(5));
    const atDiary = todaySaved(mine(days(1, 3), 1), item(5));
    expect(atDiary.index).toBe(1);
    expect(atDiary.items[1]).toEqual(item(2));
    const atFront = todaySaved(mine(days(1, 3), -1), item(5));
    expect(atFront.index).toBe(-1);
    expect(frontCover(atFront)).toBe(true);
  });

  it('(9) todaySaved keeps latestDate when it is already later', () => {
    expect(todaySaved(mine(), item(5)).latestDate).toBe(LATEST);
    expect(todaySaved({ ...mine(), latestDate: null }, item(5)).latestDate).toBe('2026-01-05');
  });

  it('(10) jump back: from the first or third diary crosses the today page with a riffle; from the today page it is one flip', () => {
    const s = mine(days(1, 3), 2);
    const j = jump(s, 'back', false);
    expect(j.index).toBe(4);
    expect(backCover(j)).toBe(true);
    expect(j.turn).toMatchObject({ direction: 'next', from: item(3), leaf: item(3), blanks: 3 });
    const fromFirst = jump(mine(days(1, 3), 0), 'back', false);
    expect(fromFirst.index).toBe(4);
    expect(fromFirst.turn?.blanks).toBe(3);
    const fromToday = jump(mine(), 'back', false);
    expect(fromToday.index).toBe(4);
    expect(fromToday.turn).toMatchObject({ direction: 'next', from: 'today', leaf: 'today', blanks: 0 });
    expect(fromToday).toEqual(flip(mine(), 'next', false));
    // 0件でも今日のページから1枚
    const empty = mine([], 0);
    expect(jump(empty, 'back', false)).toEqual(flip(empty, 'next', false));
    expect(jump(empty, 'back', false).turn?.blanks).toBe(0);
    // 裏表紙にいれば何もしない
    const atBack = mine(days(1, 3), 4);
    expect(jump(atBack, 'back', false)).toBe(atBack);
  });

  it('(10) jump back with a diary of today: from the diary of today it is one flip, from before it crosses with a riffle (031 FR-003)', () => {
    const written = [...days(1, 3), item(5)];
    const fromToday = jump(mine(written, 3), 'back', false);
    expect(backCover(fromToday)).toBe(true);
    expect(fromToday).toEqual(flip(mine(written, 3), 'next', false));
    expect(fromToday.turn).toMatchObject({ from: item(5), leaf: item(5), blanks: 0 });
    const fromThird = jump(mine(written, 2), 'back', false);
    expect(fromThird.index).toBe(4);
    expect(fromThird.turn).toMatchObject({ from: item(3), leaf: item(3), blanks: 3 });
    expect(turnLayers(fromThird)?.leaves).not.toContain('today');
    // 表紙へ: 今日の日記のページから続けてめくる
    expect(jump(mine(written, 3), 'front', false).turn?.blanks).toBe(3);
  });

  it('(10) jump front from the today page of a notebook with no diaries is one flip', () => {
    const empty = mine([], 0);
    const j = jump(empty, 'front', false);
    expect(frontCover(j)).toBe(true);
    expect(j).toEqual(flip(empty, 'prev', false));
    expect(j.turn).toMatchObject({ direction: 'prev', from: 'today', leaf: 'front', blanks: 0 });
    // 日記があれば、今日のページから表紙へは続けてめくる
    const withDiaries = jump(mine(), 'front', false);
    expect(withDiaries.index).toBe(-1);
    expect(withDiaries.turn?.blanks).toBe(3);
  });

  it('(11) jump back with the newer side not confirmed: after jumpLoaded the index is the back cover after the today page', () => {
    const s = openState(days(1, 10), false, true, LATEST, 2, TODAY);
    const j = jump(s, 'back', false);
    expect(j).toMatchObject({ index: 10, newer: 'loading', jumping: 'newer' });
    const done = jumpLoaded(j, 'newer', days(21, 30), true, false, '2026-01-31');
    expect(done.newer).toBe('end');
    expect(done.index).toBe(11);
    expect(backCover(done)).toBe(true);
    expect(sheetAt(done, 10)).toBe('today');
    expect(done.turn).toBe(j.turn);
  });

  it('(11) jumpLoaded: when the newest loaded diary is today, the index is the back cover right after it (031 FR-003)', () => {
    const s = openState(days(1, 10), false, true, LATEST, 2, TODAY);
    const j = jump(s, 'back', false);
    const done = jumpLoaded(j, 'newer', [...days(1, 3), item(5)], true, false, '2026-01-31');
    expect(done.newer).toBe('end');
    expect(hasTodayPage(done)).toBe(false);
    expect(done.index).toBe(4);
    expect(backCover(done)).toBe(true);
    expect(sheetAt(done, 3)).toEqual(item(5));
  });

  it('(12) turnLayers returns the today page as a leaf and as the layer under', () => {
    const toBack = flip(mine(), 'next', false);
    expect(turnLayers(toBack)).toEqual({ under: null, leaves: ['today'] });
    const fromBack = flip(mine(days(1, 3), 4), 'prev', false);
    expect(turnLayers(fromBack)).toEqual({ under: 'back', leaves: ['today'] });
    const toLast = flip(mine(), 'prev', false);
    expect(turnLayers(toLast)).toEqual({ under: 'today', leaves: [item(3)] });
  });

  it('(13) loaded on the newer placeholder with no more diaries makes that position the today page', () => {
    const s = openState(days(1, 3), false, true, LATEST, 3, TODAY);
    expect(sheetAt(s, 3)).toBeNull();
    const done = loaded(s, 'newer', [], false, LATEST);
    expect(done.index).toBe(3);
    expect(sheetAt(done, done.index)).toBe('today');
    expect(sheetAt(done, 4)).toBe('back');
  });

  it('opens without a todayDate by default', () => {
    expect(openState(days(1, 3), false, false, LATEST).todayDate).toBeNull();
    expect(mine().todayDate).toBe(TODAY);
  });
});

// 039: 自分のノートの日記のページの操作(data-model.md §2)
describe('favoriteChanged / diaryRemoved (039)', () => {
  describe('favoriteChanged', () => {
    it('changes only the favorite of the matching date and keeps other diaries by reference', () => {
      const s = openState(days(1, 3), false, false, LATEST);
      const next = favoriteChanged(s, '2026-01-02', true);
      expect(next.items.map((d) => d.favorite)).toEqual([false, true, false]);
      expect(next.items[0]).toBe(s.items[0]);
      expect(next.items[2]).toBe(s.items[2]);
      expect(favoriteChanged(next, '2026-01-02', false).items[1]?.favorite).toBe(false);
    });

    it('leaves the content unchanged when no diary matches', () => {
      const s = openState(days(1, 3), false, false, LATEST);
      expect(favoriteChanged(s, '2026-01-09', true)).toEqual(s);
    });

    it('does not change index, turn or seq', () => {
      const s = { ...openState(days(1, 3), true, true, LATEST, 1), seq: 4 };
      const next = favoriteChanged(s, '2026-01-01', true);
      expect([next.index, next.turn, next.seq]).toEqual([1, null, 4]);
    });
  });

  describe('diaryRemoved', () => {
    it('returns the same state when the date is not in items', () => {
      const s = openState(days(1, 3), false, false, LATEST, 1);
      expect(diaryRemoved(s, '2026-01-09')).toBe(s);
    });

    it('moves index back by one when an earlier diary is removed, keeping the shown diary', () => {
      const s = openState(days(1, 4), false, false, LATEST, 2);
      const next = diaryRemoved(s, '2026-01-01');
      expect(next.index).toBe(1);
      expect(next.items[next.index]?.date).toBe('2026-01-03');
    });

    it('keeps index when a later diary is removed', () => {
      const s = openState(days(1, 4), false, false, LATEST, 1);
      const next = diaryRemoved(s, '2026-01-04');
      expect(next.index).toBe(1);
      expect(dates(next)).toEqual(['01', '02', '03']);
    });

    it('shows the next diary when the shown one is removed and the next is loaded', () => {
      const s = openState(days(1, 3), false, false, LATEST, 1);
      const next = diaryRemoved(s, '2026-01-02');
      expect(next.index).toBe(1);
      expect(next.items[next.index]?.date).toBe('2026-01-03');
    });

    it('keeps index (a provisional page) when the shown last diary is removed and newer is more', () => {
      const s = openState(days(1, 3), false, true, LATEST, 2);
      const next = diaryRemoved(s, '2026-01-03');
      expect(next.index).toBe(2);
      expect(next.newer).toBe('more');
      expect(sheetAt(next, next.index)).toBeNull();
    });

    it('shows the previous diary when the shown last diary is removed and newer is end', () => {
      const s = openState(days(1, 3), false, false, LATEST, 2);
      const next = diaryRemoved(s, '2026-01-03');
      expect(next.index).toBe(1);
      expect(next.items[next.index]?.date).toBe('2026-01-02');
    });

    it('goes to the older provisional page (-1) when the only loaded diary is removed and older is more', () => {
      const s = openState(days(5, 5), true, false, LATEST, 0);
      const next = diaryRemoved(s, '2026-01-05');
      expect(next.items).toEqual([]);
      expect(next.index).toBe(-1);
      expect(next.older).toBe('more');
    });

    it('shows today page when the last diary is removed, both ends are end and todayDate is set', () => {
      const s = openState(days(5, 5), false, false, LATEST, 0, '2026-01-20');
      const next = diaryRemoved(s, '2026-01-05');
      expect(next.items).toEqual([]);
      expect(sheetAt(next, next.index)).toBe('today');
    });

    it('uses -1 when the last diary is removed, both ends are end and there is no todayDate', () => {
      const s = openState(days(5, 5), false, false, LATEST, 0);
      const next = diaryRemoved(s, '2026-01-05');
      expect(next.index).toBe(-1);
    });

    it('clears turn and does not change seq, older, newer', () => {
      const base = openState(days(1, 3), true, true, LATEST, 1);
      const s: NotebookState = { ...base, seq: 3, turn: { from: base.items[2] as NotebookItem, direction: 'prev', seq: 3, leaf: 'blank', blanks: 0 } };
      const next = diaryRemoved(s, '2026-01-02');
      expect(next.turn).toBeNull();
      expect([next.seq, next.older, next.newer]).toEqual([3, 'more', 'more']);
    });

    it('updates latestDate: the new last date when the latest is removed, otherwise unchanged', () => {
      const s = openState(days(1, 3), false, false, '2026-01-03', 1);
      expect(diaryRemoved(s, '2026-01-03').latestDate).toBe('2026-01-02');
      expect(diaryRemoved(s, '2026-01-01').latestDate).toBe('2026-01-03');
      const only = openState(days(1, 1), false, false, '2026-01-01', 0);
      expect(diaryRemoved(only, '2026-01-01').latestDate).toBeNull();
    });

    it('makes the today page appear when today diary is removed (hasTodayPage)', () => {
      const s = openState([...days(1, 2), item(20)], false, false, '2026-01-20', 2, '2026-01-20');
      expect(hasTodayPage(s)).toBe(false);
      const next = diaryRemoved(s, '2026-01-20');
      expect(hasTodayPage(next)).toBe(true);
    });
  });
});

// 057: 今日の下書き。今日のページ(mode 'draft')に置き換え、そのページは置かない(contracts/ui.md §4、research.md §8)
describe('today draft (057)', () => {
  const TODAY = '2026-01-05';
  const todayDraft = (): NotebookItem => ({ ...item(5), draft: true as const, weather: null });
  const open = (items: NotebookItem[]) => {
    const split = splitTodayDraft(items, TODAY);
    return openState(split.items, false, false, LATEST, split.items.length, TODAY, split.todayDraft);
  };

  it('todayPageIn is true when the last diary is the draft of today (and false for a published diary of today)', () => {
    expect(todayPageIn([...days(1, 3), todayDraft()], true, TODAY)).toBe(true);
    expect(todayPageIn([...days(1, 3), item(5)], true, TODAY)).toBe(false);
  });

  it('splitTodayDraft removes only the draft of today', () => {
    expect(splitTodayDraft([...days(1, 3), todayDraft()], TODAY)).toEqual({ items: days(1, 3), todayDraft: true });
    expect(splitTodayDraft([...days(1, 3), item(5)], TODAY)).toEqual({ items: [...days(1, 3), item(5)], todayDraft: false });
    const other = { ...item(4), draft: true as const };
    expect(splitTodayDraft([other], TODAY)).toEqual({ items: [other], todayDraft: false });
    expect(splitTodayDraft([todayDraft()], null)).toEqual({ items: [todayDraft()], todayDraft: false });
  });

  it('has a today page in mode draft and does not place the draft as a page', () => {
    const s = open([...days(1, 3), todayDraft()]);
    expect(hasTodayPage(s)).toBe(true);
    expect(todayMode(s)).toBe('draft');
    expect(dates(s)).toEqual(['01', '02', '03']);
    expect(sheetAt(s, 3)).toBe('today');
    expect(backIndex(s)).toBe(4);
  });

  it('keeps mode new when there is no draft of today, and saved after todayWritten', () => {
    expect(todayMode(open(days(1, 3)))).toBe('new');
    expect(todayMode(todayWritten(open([...days(1, 3), todayDraft()])))).toBe('saved');
  });

  it('publishing the draft puts the diary of today in the same place and leaves no today page', () => {
    const s = open([...days(1, 3), todayDraft()]);
    const next = todaySaved(s, item(5));
    expect(dates(next)).toEqual(['01', '02', '03', '05']);
    expect(hasTodayPage(next)).toBe(false);
    expect(todayMode(next)).toBeNull();
    expect(next.index).toBe(3);
  });

  it('strips the draft of today from a slice loaded on the newer side', () => {
    const s = { ...open(days(1, 3)), newer: 'loading' as const };
    const next = loaded(s, 'newer', [item(4), todayDraft()], false, LATEST);
    expect(dates(next)).toEqual(['01', '02', '03', '04']);
    expect(todayMode({ ...next, newer: 'end' })).toBe('draft');
  });
});
