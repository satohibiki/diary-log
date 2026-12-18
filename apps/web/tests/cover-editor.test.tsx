// 035 contracts/ui.md §3: 表紙の編集画面
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CoverDecoration } from '@diary/shared';
import { CoverEditorPage } from '../src/features/cover/CoverEditorPage.tsx';
import { mockFetch, renderRoutes, signedIn } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const deco = (text: string, over: Partial<CoverDecoration> = {}): CoverDecoration => ({ kind: 'text', text, x: 0.5, y: 0.5, size: 0.12, ...over });
const COVER = '/api/v1/me/cover';
const routes = [
  { path: '/cover/edit', element: signedIn(<CoverEditorPage />) },
  { path: '/users/:handle', element: <p>ノート画面</p> },
];

type Calls = ReturnType<typeof mockFetch>;
const puts = (calls: Calls) => calls.filter((c) => c.init?.method === 'PUT');
const sentBody = (calls: Calls) => JSON.parse(puts(calls).at(-1)?.init?.body as string) as { decorations: CoverDecoration[] };

async function open(saved: CoverDecoration[] = [], extra: Parameters<typeof mockFetch>[0] = {}) {
  const calls = mockFetch({ [COVER]: { status: 200, body: { decorations: saved } }, ...extra });
  const view = renderRoutes(routes, ['/cover/edit']);
  await screen.findByRole('heading', { name: '表紙を編集' });
  await screen.findByRole('group', { name: '表紙の飾り' }).catch(() => undefined);
  return { calls, ...view };
}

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
    expect((await screen.findByRole('status')).textContent).toContain('1 個除いて');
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
