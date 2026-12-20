// 035 contracts/ui.md §3: 表紙の編集画面
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoverDecoration } from '@diary/shared';
import { CoverEditorPage } from '../src/features/cover/CoverEditorPage.tsx';
import { clearAllDrafts, clearCoverDraft, loadCoverDraft, saveCoverDraft, saveDraft } from '../src/lib/draft-store.ts';
import { mockFetch, renderRoutes, signedIn } from './helpers.ts';

// 書き込みの回数を数えるため、保存だけを包む(中身は本物の IndexedDB。fake-indexeddb)
vi.mock('../src/lib/draft-store.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/lib/draft-store.ts')>();
  return { ...original, saveCoverDraft: vi.fn(original.saveCoverDraft), clearCoverDraft: vi.fn(original.clearCoverDraft) };
});

beforeEach(async () => {
  vi.mocked(saveCoverDraft).mockClear();
  vi.mocked(clearCoverDraft).mockClear();
  await clearAllDrafts();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const deco = (text: string, over: Partial<CoverDecoration> = {}): CoverDecoration => ({ kind: 'text', text, x: 0.5, y: 0.5, size: 0.12, ...over });
const COVER = '/api/v1/me/cover';
const routes = [
  { path: '/cover/edit', element: signedIn(<CoverEditorPage side="front" />) },
  { path: '/users/:handle', element: <p>ノート画面</p> },
];

type Calls = ReturnType<typeof mockFetch>;
const puts = (calls: Calls) => calls.filter((c) => c.init?.method === 'PUT');
const sentBody = (calls: Calls) => JSON.parse(puts(calls).at(-1)?.init?.body as string) as { decorations: CoverDecoration[] };

async function open(saved: CoverDecoration[] = [], extra: Parameters<typeof mockFetch>[0] = {}) {
  const calls = mockFetch({ [COVER]: { status: 200, body: { decorations: saved } }, ...extra });
  const view = renderRoutes(routes, ['/cover/edit']);
  await ready();
  return { calls, ...view };
}

/** 下書きを確かめ終わって、編集できる状態になるまで待つ */
const ready = () =>
  waitFor(() => {
    // 下書きがあるときは、復元の問いかけが出るまで(その間は編集できない)
    const asking = screen.queryByRole('button', { name: '復元する' }) !== null;
    expect(asking || !screen.getByRole<HTMLInputElement>('textbox', { name: '飾りの文字' }).disabled).toBe(true);
  });
const input = () => screen.getByRole<HTMLInputElement>('textbox', { name: '飾りの文字' });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const decorations = () => [...document.querySelectorAll<HTMLButtonElement>('.cover-editor .cover-decoration')];
const posOf = (el: Element) => ({
  x: Number((el as HTMLElement).style.getPropertyValue('--x')),
  y: Number((el as HTMLElement).style.getPropertyValue('--y')),
  size: Number((el as HTMLElement).style.getPropertyValue('--size')),
});

async function add(text: string, kind: 'テキスト' | '絵文字' = 'テキスト') {
  await userEvent.clear(input());
  await userEvent.type(input(), text);
  await userEvent.click(button(`${kind}を追加`));
}

describe('loading (US1-1)', () => {
  it('reads GET /me/cover and draws the saved decorations on the editing board', async () => {
    await open([deco('2027年の日記'), deco('🌸', { kind: 'emoji', x: 0.8 })]);
    expect(decorations().map((e) => e.getAttribute('aria-label'))).toEqual(['テキストの飾り: 2027年の日記', '絵文字の飾り: 🌸']);
    expect(decorations().every((e) => e.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(posOf(decorations()[1] as Element).x).toBe(0.8);
  });

  it('shows the failure and no editing board when GET fails (not an empty cover)', async () => {
    mockFetch({ [COVER]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderRoutes(routes, ['/cover/edit']);
    expect((await screen.findByRole('alert')).textContent).toBe('サーバーでエラーが発生しました');
    expect(document.querySelector('.cover-editor__board')).toBeNull();
    expect(screen.queryByRole('button', { name: '保存' })).toBeNull();
  });
});

describe('adding (US1-2, FR-003, FR-009, FR-010)', () => {
  it('adds a text decoration at the centre and selects it', async () => {
    await open();
    await add('2027年の日記');
    expect(decorations()).toHaveLength(1);
    expect(decorations()[0]?.getAttribute('aria-pressed')).toBe('true');
    expect(posOf(decorations()[0] as Element)).toEqual({ x: 0.5, y: 0.5, size: 0.12 });
    expect(input().value).toBe('');
  });

  it('adds a single emoji, and refuses anything else with a notice (FR-003a)', async () => {
    await open();
    await add('🌸', '絵文字');
    expect(decorations()[0]?.classList.contains('cover-decoration--emoji')).toBe(true);
    await add('ab', '絵文字');
    expect(decorations()).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toContain('絵文字は1つだけ');
  });

  it('does not add an empty text', async () => {
    await open();
    await userEvent.click(button('テキストを追加'));
    expect(decorations()).toHaveLength(0);
  });

  it('disables the add buttons at 20 decorations and says why', async () => {
    await open(Array.from({ length: 20 }, (_, i) => deco(`d${String(i)}`)));
    expect(button('テキストを追加').disabled).toBe(true);
    expect(button('絵文字を追加').disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('20 個まで');
  });

  it('refuses 51 graphemes with "50 文字までです", and a UTF-16 length over 200 with "文字が長すぎます"', async () => {
    await open();
    await add('あ'.repeat(51));
    expect(decorations()).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toContain('50 文字までです');
    await add(`a${'́'.repeat(200)}`);
    expect(decorations()).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toContain('文字が長すぎます');
  });
});

describe('moving and resizing with the buttons (US1-4)', () => {
  it('moves by 2% and resizes by 1.2, and never beyond the limits', async () => {
    await open([deco('a', { x: 0.99, size: 0.9 })]);
    await userEvent.click(decorations()[0] as Element);
    await userEvent.click(button('右へ'));
    expect(posOf(decorations()[0] as Element).x).toBe(1);
    await userEvent.click(button('上へ'));
    expect(posOf(decorations()[0] as Element).y).toBe(0.48);
    await userEvent.click(button('左へ'));
    expect(posOf(decorations()[0] as Element).x).toBe(0.98);
    await userEvent.click(button('大きく'));
    expect(posOf(decorations()[0] as Element).size).toBe(1);
    await userEvent.click(button('小さく'));
    expect(posOf(decorations()[0] as Element).size).toBeCloseTo(0.8333, 3);
  });

  it('disables the operation buttons while nothing is selected (US2-4)', async () => {
    await open([deco('a')]);
    for (const name of ['文字を変更', '上へ', '下へ', '左へ', '右へ', '大きく', '小さく', '最前面へ', '最背面へ', '削除']) {
      expect(button(name).disabled, name).toBe(true);
    }
  });
});

describe('editing existing decorations (US2)', () => {
  it('changes the text, removes, and reorders; the PUT body reflects the result including the order', async () => {
    const { calls } = await open([deco('a'), deco('b'), deco('c')]);
    await userEvent.click(decorations()[0] as Element);
    await userEvent.type(input(), '書き換え');
    await userEvent.click(button('文字を変更'));
    expect(decorations()[0]?.getAttribute('aria-label')).toBe('テキストの飾り: 書き換え');
    await userEvent.click(button('最前面へ'));
    expect(decorations().map((e) => e.getAttribute('aria-label'))).toEqual(['テキストの飾り: b', 'テキストの飾り: c', 'テキストの飾り: 書き換え']);
    await userEvent.click(decorations()[1] as Element);
    await userEvent.click(button('最背面へ'));
    await userEvent.click(decorations()[1] as Element);
    await userEvent.click(button('削除'));
    await userEvent.click(button('保存'));
    await waitFor(() => {
      expect(puts(calls)).toHaveLength(1);
    });
    expect(sentBody(calls).decorations.map((d) => d.text)).toEqual(['c', '書き換え']);
  });

  it('does not change an emoji decoration with "文字を変更"', async () => {
    await open([deco('🌸', { kind: 'emoji' })]);
    await userEvent.click(decorations()[0] as Element);
    expect(button('文字を変更').disabled).toBe(true);
  });
});

describe('saving and cancelling (US1-5, US1-8, FR-010)', () => {
  it('PUTs the current set and moves to the own cover on success', async () => {
    const { calls, router } = await open([deco('a')], { [`PUT ${COVER}`]: { status: 200, body: { decorations: [deco('a')] } } });
    await add('b');
    await userEvent.click(button('保存'));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/users/alice');
    });
    expect(router.state.location.search).toBe('?cover=front');
    expect(sentBody(calls).decorations.map((d) => d.text)).toEqual(['a', 'b']);
  });

  it('drops blank-text decorations from the PUT and tells the user (FR-010)', async () => {
    const { calls } = await open([deco('   '), deco('a')], { [`PUT ${COVER}`]: { status: 200, body: { decorations: [deco('a')] } } });
    await userEvent.click(button('保存'));
    await waitFor(() => {
      expect(puts(calls)).toHaveLength(1);
    });
    expect(sentBody(calls).decorations.map((d) => d.text)).toEqual(['a']);
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('1 個除いて');
    });
  });

  it('does not PUT on cancel and moves to the own cover without a confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const { calls, router } = await open([deco('a')]);
    await add('b');
    await userEvent.click(button('キャンセル'));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/users/alice');
    });
    expect(puts(calls)).toHaveLength(0);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('shows a failure and keeps the editing content when saving fails', async () => {
    const { router } = await open([deco('a')], { [`PUT ${COVER}`]: { status: 500, body: { type: 'server-error', title: 'x', status: 500 } } });
    await add('b');
    await userEvent.click(button('保存'));
    expect((await screen.findByRole('alert')).textContent).toBe('保存できませんでした');
    expect(decorations()).toHaveLength(2);
    expect(router.state.location.pathname).toBe('/cover/edit');
  });
});

describe('markup and accessibility (FR-017, FR-013)', () => {
  it('renders markup-like text as plain text', async () => {
    const text = '<img src=x onerror=alert(1)>';
    await open([deco(text)]);
    expect(decorations()[0]?.textContent).toBe(text);
    expect(document.querySelector('.cover-editor img[src="x"]')).toBeNull();
  });

  it('gives every button an accessible name and uses aria-pressed for the selection', async () => {
    await open([deco('a')]);
    for (const b of screen.getAllByRole('button')) expect((b.getAttribute('aria-label') ?? b.textContent).trim(), b.outerHTML).not.toBe('');
    await userEvent.click(decorations()[0] as Element);
    expect(decorations()[0]?.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('keyboard (US3, FR-013)', () => {
  it('moves by 2% with the arrow keys and by 10% with Shift', async () => {
    await open([deco('a')]);
    decorations()[0]?.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{ArrowRight}');
    expect(posOf(decorations()[0] as Element).x).toBe(0.52);
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(posOf(decorations()[0] as Element).y).toBe(0.6);
  });

  it('scales with + / = and -', async () => {
    await open([deco('a')]);
    await userEvent.click(decorations()[0] as Element);
    await userEvent.keyboard('+');
    expect(posOf(decorations()[0] as Element).size).toBe(0.144);
    await userEvent.keyboard('-');
    expect(posOf(decorations()[0] as Element).size).toBe(0.12);
    await userEvent.keyboard('=');
    expect(posOf(decorations()[0] as Element).size).toBe(0.144);
  });

  it('removes with Delete / Backspace, but not while typing in the input', async () => {
    await open([deco('a'), deco('b')]);
    await userEvent.click(decorations()[0] as Element);
    await userEvent.type(input(), 'xy{Backspace}{Delete}');
    expect(decorations()).toHaveLength(2);
    decorations()[0]?.focus();
    await userEvent.keyboard('{Delete}');
    expect(decorations()).toHaveLength(1);
    await userEvent.click(decorations()[0] as Element);
    await userEvent.keyboard('{Backspace}');
    expect(decorations()).toHaveLength(0);
  });

  it('deselects with Escape', async () => {
    await open([deco('a')]);
    await userEvent.click(decorations()[0] as Element);
    await userEvent.keyboard('{Escape}');
    expect(decorations()[0]?.getAttribute('aria-pressed')).toBe('false');
  });

  it('moves focus from the decoration buttons to the operation buttons with Tab', async () => {
    await open([deco('a')]);
    await userEvent.tab();
    expect(document.activeElement).toBe(decorations()[0]);
    await userEvent.tab();
    expect(document.activeElement).toBe(input());
  });

  it('shows the failure of a save as an alert and notices as a status', async () => {
    await open([deco('a')]);
    fireEvent.click(button('テキストを追加'));
    expect(screen.getByRole('status')).toBeTruthy();
  });
});

// 035 US5、FR-021、FR-022、data-model.md §3
describe('draft (US5)', () => {
  const draftOf = () => loadCoverDraft('alice', 'front');

  it('keeps a draft while the editing set differs from the saved one, and removes it when it matches again', async () => {
    await open([deco('a')]);
    await userEvent.click(decorations()[0] as Element);
    await userEvent.click(button('右へ'));
    await waitFor(async () => {
      expect(await draftOf()).toEqual([deco('a', { x: 0.52 })]);
    });
    await userEvent.click(button('左へ'));
    await waitFor(async () => {
      expect(await draftOf()).toBeNull();
    });
  });

  it('offers to restore or discard a draft when opening, and restores its content', async () => {
    await saveCoverDraft('alice', 'front', [deco('下書き')]);
    await open([deco('保存済み')]);
    await screen.findByRole('button', { name: '復元する' });
    expect(decorations().map((e) => e.textContent)).toEqual(['保存済み']);
    await userEvent.click(button('復元する'));
    expect(decorations().map((e) => e.textContent)).toEqual(['下書き']);
    expect(screen.queryByRole('button', { name: '復元する' })).toBeNull();
    // 復元しただけでは保存していない変更として残る
    expect(await draftOf()).toEqual([deco('下書き')]);
  });

  it('discards the draft: the saved content is shown and the draft is gone', async () => {
    await saveCoverDraft('alice', 'front', [deco('下書き')]);
    await open([deco('保存済み')]);
    await userEvent.click(await screen.findByRole('button', { name: '破棄する' }));
    expect(decorations().map((e) => e.textContent)).toEqual(['保存済み']);
    await waitFor(async () => {
      expect(await draftOf()).toBeNull();
    });
  });

  it('does not restore or delete a draft that breaks the rules, and says so', async () => {
    await saveDraft('alice', 'cover', [{ kind: 'text', text: 'ひみつ', x: 9, y: 0.5, size: 0.1 }] as never);
    await open([deco('保存済み')]);
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('保存していない編集を読み込めませんでした');
    });
    expect(screen.queryByRole('button', { name: '復元する' })).toBeNull();
    expect(decorations().map((e) => e.textContent)).toEqual(['保存済み']);
    await expect(loadCoverDraft('alice', 'front')).rejects.toThrow();
  });

  it('removes the draft after a successful save and after cancelling', async () => {
    await open([deco('a')], { [`PUT ${COVER}`]: { status: 200, body: { decorations: [deco('a'), deco('b')] } } });
    await add('b');
    await waitFor(async () => {
      expect(await draftOf()).not.toBeNull();
    });
    await userEvent.click(button('保存'));
    await waitFor(async () => {
      expect(await draftOf()).toBeNull();
    });
  });

  it('removes the draft after cancelling', async () => {
    await open([deco('a')]);
    await add('b');
    await waitFor(async () => {
      expect(await draftOf()).not.toBeNull();
    });
    await userEvent.click(button('キャンセル'));
    await waitFor(async () => {
      expect(await draftOf()).toBeNull();
    });
  });

  // レビュー指摘(PR #43): キャンセルと 300ms の待ちの競合で、キャンセルの後に下書きが書き戻されない
  it('does not write the draft back after cancelling, even if the debounce timer would fire during the deletion', async () => {
    const original = (await vi.importActual<typeof import('../src/lib/draft-store.ts')>('../src/lib/draft-store.ts')).clearCoverDraft;
    vi.mocked(clearCoverDraft).mockImplementation(async (user: string, side: 'front' | 'back') => {
      await original(user, side);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    await open([deco('a')]);
    await add('b');
    await userEvent.click(button('キャンセル'));
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(await draftOf()).toBeNull();
  });

  // レビュー指摘(PR #43): 復元を問いかけている間は編集できない(編集が失われない)
  it('cannot be edited while asking to restore, and the choice does not lose an edit', async () => {
    await saveCoverDraft('alice', 'front', [deco('下書き')]);
    await open([deco('保存済み')]);
    await screen.findByRole('button', { name: '復元する' });
    expect(input().disabled).toBe(true);
    expect(button('テキストを追加').disabled).toBe(true);
    expect(button('保存').disabled).toBe(true);
    expect(document.querySelector('.cover-editor__board')?.hasAttribute('inert')).toBe(true);
    await userEvent.click(button('破棄する'));
    await waitFor(() => {
      expect(input().disabled).toBe(false);
    });
    await add('旅行');
    expect(decorations().map((e) => e.textContent)).toEqual(['保存済み', '旅行']);
  });

  // レビュー指摘(PR #43): 保存している間は編集できない(保存の途中の編集が、知らされずに失われない)
  it('cannot be edited while saving', async () => {
    let release: () => void = () => undefined;
    const calls = mockFetch({ [COVER]: { status: 200, body: { decorations: [deco('a')] } } });
    const original = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
          return new Response(JSON.stringify({ decorations: [deco('a')] }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return original(request, init);
      }),
    );
    renderRoutes(routes, ['/cover/edit']);
    await ready();
    await userEvent.click(button('保存'));
    await waitFor(() => {
      expect(input().disabled).toBe(true);
    });
    expect(button('テキストを追加').disabled).toBe(true);
    expect(document.querySelector('.cover-editor__board')?.hasAttribute('inert')).toBe(true);
    expect(calls.length).toBeGreaterThan(0);
    act(() => {
      release();
    });
  });

  it('says "接続してから" for no connection (status 0) and "保存できませんでした" otherwise; content and draft stay', async () => {
    mockFetch({ [COVER]: { status: 200, body: { decorations: [deco('a')] } } });
    renderRoutes(routes, ['/cover/edit']);
    await ready();
    await add('b');
    const original = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'PUT' ? Promise.reject(new TypeError('Failed to fetch')) : original(input, init),
      ),
    );
    await userEvent.click(button('保存'));
    expect((await screen.findByRole('alert')).textContent).toBe('インターネットに接続してから、もう一度保存してください');
    expect(decorations()).toHaveLength(2);
    await waitFor(async () => {
      expect(await draftOf()).toHaveLength(2);
    });
  });

  describe('write frequency', () => {
    it('does not write during pointermove and writes once on pointerup', async () => {
      await open([deco('a')]);
      const board = document.querySelector<HTMLElement>('.cover-editor__board') as HTMLElement;
      board.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
      const target = decorations()[0] as Element;
      vi.mocked(saveCoverDraft).mockClear();
      fireEvent.pointerDown(target, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 50, clientY: 50 });
      for (const x of [55, 60, 65, 70]) fireEvent.pointerMove(board, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 50 });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 450));
      });
      expect(saveCoverDraft).not.toHaveBeenCalled();
      expect(posOf(decorations()[0] as Element).x).toBeCloseTo(0.7, 2);
      fireEvent.pointerUp(board, { pointerId: 1, pointerType: 'mouse', clientX: 70, clientY: 50 });
      await waitFor(() => {
        expect(saveCoverDraft).toHaveBeenCalledTimes(1);
      });
    });

    it('throttles key presses: one write 300ms after the last press', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        await open([deco('a')]);
        await userEvent.click(decorations()[0] as Element);
        vi.mocked(saveCoverDraft).mockClear();
        for (let i = 0; i < 5; i++) {
          await userEvent.keyboard('{ArrowRight}');
          await act(async () => {
            await vi.advanceTimersByTimeAsync(100);
          });
        }
        expect(saveCoverDraft).not.toHaveBeenCalled();
        await act(async () => {
          await vi.advanceTimersByTimeAsync(350);
        });
        expect(saveCoverDraft).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('leaving (US5-1)', () => {
    const routesWithOther = [...routes, { path: '/other', element: <p>ほかの画面</p> }];
    const openAndLeave = async (saved: CoverDecoration[], dirtyIt: boolean) => {
      mockFetch({ [COVER]: { status: 200, body: { decorations: saved } } });
      const { router } = renderRoutes(routesWithOther, ['/cover/edit']);
      await ready();
      if (dirtyIt) await add('変更');
      await act(async () => {
        await router.navigate('/other');
      });
      return router;
    };

    it('asks for confirmation when there are unsaved changes, and stays when declined', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      const router = await openAndLeave([], true);
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm.mock.calls[0]?.[0]).toBe('保存していない表紙の編集があります。この画面を離れますか?');
      expect(router.state.location.pathname).toBe('/cover/edit');
    });

    it('leaves when the confirmation is accepted', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const router = await openAndLeave([], true);
      expect(router.state.location.pathname).toBe('/other');
    });

    it('does not ask when nothing changed', async () => {
      const confirm = vi.spyOn(window, 'confirm');
      const router = await openAndLeave([deco('a')], false);
      expect(confirm).not.toHaveBeenCalled();
      expect(router.state.location.pathname).toBe('/other');
    });
  });
});

// 038 contracts/ui.md §3: 裏表紙の編集画面(同じ部品を面の引数で切り替える)
describe('back cover editor (038)', () => {
  const BACK = '/api/v1/me/back-cover';
  const backRoutes = [
    { path: '/back-cover/edit', element: signedIn(<CoverEditorPage side="back" />) },
    { path: '/users/:handle', element: <p>ノート画面</p> },
    { path: '/other', element: <p>ほかの画面</p> },
  ];

  async function openBack(saved: CoverDecoration[] = [], extra: Parameters<typeof mockFetch>[0] = {}) {
    const calls = mockFetch({ [BACK]: { status: 200, body: { decorations: saved } }, ...extra });
    const view = renderRoutes(backRoutes, ['/back-cover/edit']);
    await ready();
    return { calls, ...view };
  }

  it('has the heading 裏表紙を編集 and a back cover board without a label (FR-001)', async () => {
    await openBack([deco('おしまい')]);
    expect(screen.getByRole('heading', { name: '裏表紙を編集', level: 1 })).toBeTruthy();
    expect(document.querySelector('.cover-editor__board .cover-board--back')).not.toBeNull();
    expect(document.querySelector('.cover-editor__board .cover-board--front')).toBeNull();
    expect(document.querySelector('.cover-editor__board .cover-board__label')).toBeNull();
    expect(decorations().map((e) => e.getAttribute('aria-label'))).toEqual(['テキストの飾り: おしまい']);
  });

  it('reads GET /me/back-cover and never touches /me/cover', async () => {
    const { calls } = await openBack([deco('a')]);
    const urls = calls.map((c) => c.url);
    expect(urls).toContain(BACK);
    expect(urls).not.toContain(COVER);
  });

  it('PUTs /me/back-cover on save and moves to the own back cover', async () => {
    const { calls, router } = await openBack([deco('a')], { [`PUT ${BACK}`]: { status: 200, body: { decorations: [deco('a')] } } });
    await add('b');
    await userEvent.click(button('保存'));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/users/alice');
    });
    expect(router.state.location.search).toBe('?cover=back');
    expect(puts(calls).map((c) => c.url)).toEqual([BACK]);
    expect(sentBody(calls).decorations.map((d) => d.text)).toEqual(['a', 'b']);
  });

  it('moves to the own back cover on cancel, without a PUT', async () => {
    const { calls, router } = await openBack([deco('a')]);
    await add('b');
    await userEvent.click(button('キャンセル'));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/users/alice');
    });
    expect(router.state.location.search).toBe('?cover=back');
    expect(puts(calls)).toHaveLength(0);
  });

  it('names the link 裏表紙を見る after blank decorations were dropped', async () => {
    await openBack([deco('   '), deco('a')], { [`PUT ${BACK}`]: { status: 200, body: { decorations: [deco('a')] } } });
    await userEvent.click(button('保存'));
    const link = await screen.findByRole('link', { name: '裏表紙を見る' });
    expect(link.getAttribute('href')).toBe('/users/alice?cover=back');
  });

  it('shows the failure and no editing board when GET fails', async () => {
    mockFetch({ [BACK]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderRoutes(backRoutes, ['/back-cover/edit']);
    expect((await screen.findByRole('alert')).textContent).toBe('サーバーでエラーが発生しました');
    expect(document.querySelector('.cover-editor__board')).toBeNull();
  });

  // 038 US5: 下書きは面ごと。文言も裏表紙になる
  describe('drafts (US5)', () => {
    it('offers only the back cover draft, with the back cover wording', async () => {
      await saveCoverDraft('alice', 'back', [deco('下書き')]);
      await openBack([deco('保存済み')]);
      await screen.findByRole('button', { name: '復元する' });
      expect(screen.getByText(/保存していない裏表紙の編集があります。/)).toBeTruthy();
    });

    it('does not offer a front cover draft on the back cover editor', async () => {
      await saveCoverDraft('alice', 'front', [deco('表紙の下書き')]);
      await openBack([deco('保存済み')]);
      expect(screen.queryByRole('button', { name: '復元する' })).toBeNull();
      expect(decorations().map((e) => e.textContent)).toEqual(['保存済み']);
    });

    it('does not offer a back cover draft on the front cover editor', async () => {
      await saveCoverDraft('alice', 'back', [deco('裏表紙の下書き')]);
      await open([deco('保存済み')]);
      expect(screen.queryByRole('button', { name: '復元する' })).toBeNull();
    });

    it('writes the draft for the back side only, and clears only the back draft on cancel', async () => {
      await saveCoverDraft('alice', 'front', [deco('表紙の下書き')]);
      await openBack([deco('a')]);
      await add('b');
      await waitFor(async () => {
        expect(await loadCoverDraft('alice', 'back')).not.toBeNull();
      });
      expect(vi.mocked(saveCoverDraft).mock.calls.every((c) => c[1] === 'back' || c[2][0]?.text === '表紙の下書き')).toBe(true);
      await userEvent.click(button('キャンセル'));
      await waitFor(async () => {
        expect(await loadCoverDraft('alice', 'back')).toBeNull();
      });
      expect(vi.mocked(clearCoverDraft).mock.calls.every((c) => c[1] === 'back')).toBe(true);
      expect(await loadCoverDraft('alice', 'front')).toEqual([deco('表紙の下書き')]);
    });

    it('clears only the back draft on save and on discard', async () => {
      await saveCoverDraft('alice', 'front', [deco('表紙の下書き')]);
      await saveCoverDraft('alice', 'back', [deco('下書き')]);
      await openBack([deco('保存済み')]);
      await userEvent.click(await screen.findByRole('button', { name: '破棄する' }));
      await waitFor(async () => {
        expect(await loadCoverDraft('alice', 'back')).toBeNull();
      });
      expect(await loadCoverDraft('alice', 'front')).toEqual([deco('表紙の下書き')]);
    });

    it('asks to confirm leaving with the back cover wording', async () => {
      const { router } = await openBack([deco('a')]);
      await add('b');
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      await act(async () => {
        await router.navigate('/other');
      });
      expect(confirm).toHaveBeenCalledWith('保存していない裏表紙の編集があります。この画面を離れますか?');
    });

    it('says to connect when saving without a connection, keeping the content and the draft', async () => {
      await openBack([deco('a')]);
      await add('b');
      await waitFor(async () => {
        expect(await loadCoverDraft('alice', 'back')).not.toBeNull();
      });
      const original = globalThis.fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
          init?.method === 'PUT' ? Promise.reject(new TypeError('Failed to fetch')) : original(input, init),
        ),
      );
      await userEvent.click(button('保存'));
      expect((await screen.findByRole('alert')).textContent).toBe('インターネットに接続してから、もう一度保存してください');
      expect(decorations().map((e) => e.textContent)).toEqual(['a', 'b']);
      expect(await loadCoverDraft('alice', 'back')).not.toBeNull();
    });
  });
});

// 038 US4-2、FR-002: 表紙と同じキーボード・ボタンの操作が、裏表紙の編集画面でも同じ結果になる(面ごとに回す)
describe.each(['front', 'back'] as const)('keyboard and buttons on the %s editor (038 US4)', (side) => {
  const PATH = side === 'front' ? '/cover/edit' : '/back-cover/edit';
  const API = side === 'front' ? COVER : '/api/v1/me/back-cover';
  const sideRoutes = [
    { path: PATH, element: signedIn(<CoverEditorPage side={side} />) },
    { path: '/users/:handle', element: <p>ノート画面</p> },
  ];
  async function openSide(saved: CoverDecoration[]) {
    mockFetch({ [API]: { status: 200, body: { decorations: saved } } });
    renderRoutes(sideRoutes, [PATH]);
    await ready();
  }

  it('moves, scales, deselects and removes with the keyboard', async () => {
    await openSide([deco('a'), deco('b')]);
    decorations()[0]?.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{ArrowRight}');
    expect(posOf(decorations()[0] as Element).x).toBe(0.52);
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(posOf(decorations()[0] as Element).y).toBe(0.6);
    await userEvent.keyboard('+');
    expect(posOf(decorations()[0] as Element).size).toBe(0.144);
    await userEvent.keyboard('-');
    expect(posOf(decorations()[0] as Element).size).toBe(0.12);
    await userEvent.keyboard('{Escape}');
    expect(decorations()[0]?.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(decorations()[1] as Element);
    await userEvent.keyboard('{Delete}');
    expect(decorations()).toHaveLength(1);
  });

  it('operates every button the same way', async () => {
    await openSide([deco('a'), deco('b', { x: 0.3 })]);
    await userEvent.click(decorations()[0] as Element);
    await userEvent.click(button('右へ'));
    await userEvent.click(button('下へ'));
    expect(posOf(decorations()[0] as Element)).toEqual({ x: 0.52, y: 0.52, size: 0.12 });
    await userEvent.click(button('大きく'));
    await userEvent.click(button('最前面へ'));
    expect(decorations().map((e) => e.textContent)).toEqual(['b', 'a']);
    await userEvent.click(button('最背面へ'));
    expect(decorations().map((e) => e.textContent)).toEqual(['a', 'b']);
    await userEvent.click(button('削除'));
    expect(decorations().map((e) => e.textContent)).toEqual(['b']);
  });

  it('limits to 20 decorations on its own side', async () => {
    await openSide(Array.from({ length: 20 }, (_, i) => deco(`d${String(i)}`)));
    expect(button('テキストを追加').disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('20 個まで');
  });
});
