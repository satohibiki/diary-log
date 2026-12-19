// 026: 本文の 1 行の入力欄にフォーカスしたとき、ツールバーの裏に隠れていれば、ツールバーの上まで見える位置へ動かす。
// jsdom には配置がないため、getBoundingClientRect と scrollIntoView を差し替えて確かめる
import { fireEvent, render, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout } from '../src/components/Layout.tsx';
import { revealFieldAboveToolbar } from '../src/lib/keep-field-visible.ts';
import { mockFetch, me, signedIn } from './helpers.ts';

const TOOLBAR_TOP = 500;

const rect = (bottom: number, top = bottom - 20) => ({ top, bottom, left: 0, right: 100, width: 100, height: 20, x: 0, y: bottom - 20, toJSON: () => ({}) }) as DOMRect;

let scroll: ReturnType<typeof vi.fn>;
beforeEach(() => {
  scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll as unknown as typeof HTMLElement.prototype.scrollIntoView;
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

/** 本文(main)とツールバー(nav)を作る。要素の下端 bottom と、ツールバーの上端・表示の状態を指定する */
function build(options: { bottom?: number; inMain?: boolean; toolbarHidden?: boolean; tag?: string; type?: string } = {}) {
  const { bottom = 520, inMain = true, toolbarHidden = false, tag = 'input', type } = options;
  document.body.innerHTML = `<div><main></main><nav aria-label="ツールバー"></nav><div id="outside"></div></div>`;
  const main = document.querySelector('main') as HTMLElement;
  const bar = document.querySelector('nav') as HTMLElement;
  bar.style.visibility = toolbarHidden ? 'hidden' : 'visible';
  vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(rect(TOOLBAR_TOP + 100, TOOLBAR_TOP));
  const field = document.createElement(tag);
  if (type) field.setAttribute('type', type);
  (inMain ? main : (document.getElementById('outside') as HTMLElement)).append(field);
  vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(rect(bottom));
  return field;
}

describe('revealFieldAboveToolbar (026 FR-010)', () => {
  it('scrolls a single-line field hidden behind the toolbar into view with block: nearest', () => {
    const field = build({ bottom: 520 });
    expect(revealFieldAboveToolbar(field)).toBe(true);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  });

  it.each([undefined, 'text', 'search', 'email', 'url', 'tel', 'password', 'number'])('treats input type=%s as a single-line field', (type) => {
    expect(revealFieldAboveToolbar(build({ bottom: 520, ...(type ? { type } : {}) }))).toBe(true);
  });

  it('does nothing when the field is above the toolbar, or within 0.5px of its top', () => {
    expect(revealFieldAboveToolbar(build({ bottom: 480 }))).toBe(false);
    expect(revealFieldAboveToolbar(build({ bottom: TOOLBAR_TOP + 0.5 }))).toBe(false);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('does nothing for a textarea, a button, a radio button or a checkbox', () => {
    for (const options of [{ tag: 'textarea' }, { tag: 'button' }, { tag: 'input', type: 'radio' }, { tag: 'input', type: 'checkbox' }]) {
      expect(revealFieldAboveToolbar(build({ bottom: 520, ...options }))).toBe(false);
    }
    expect(scroll).not.toHaveBeenCalled();
  });

  it('does nothing for a field outside the main content', () => {
    expect(revealFieldAboveToolbar(build({ bottom: 520, inMain: false }))).toBe(false);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('does nothing while the toolbar is hidden (typing on a touch device)', () => {
    expect(revealFieldAboveToolbar(build({ bottom: 520, toolbarHidden: true }))).toBe(false);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('does nothing when there is no toolbar or the target is not an element', () => {
    const field = build({ bottom: 520 });
    document.querySelector('nav')?.remove();
    expect(revealFieldAboveToolbar(field)).toBe(false);
    expect(revealFieldAboveToolbar(null)).toBe(false);
    expect(revealFieldAboveToolbar(document)).toBe(false);
    expect(scroll).not.toHaveBeenCalled();
  });
});

describe('Layout focusin (026 FR-010)', () => {
  it('registers a focusin listener on mount and removes it on unmount', async () => {
    mockFetch({ '/api/v1/me': { status: 200, body: me }, '/api/v1/me/reactions/unread-count': { status: 200, body: { count: 0 } } });
    const addListener = vi.spyOn(document, 'addEventListener');
    const removeListener = vi.spyOn(document, 'removeEventListener');
    const view = render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={signedIn(<Layout />)}>
            <Route path="/" element={<input aria-label="タグ" />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const field = (await view.findByLabelText('タグ')) as HTMLInputElement;
    // findBy は入力欄が DOM に現れた直後に解決するが、focusin の受け手の登録(useEffect)は、その後のスケジューラーのタスクで行われる。
    // 登録されるのを待ってから focusIn を送る(時間ではなく、登録された状態を待つ)
    await waitFor(() => {
      expect(addListener).toHaveBeenCalledWith('focusin', expect.any(Function));
    });
    vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(rect(TOOLBAR_TOP + 20));
    const bar = document.querySelector('nav[aria-label="ツールバー"]') as HTMLElement;
    vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(rect(TOOLBAR_TOP + 100, TOOLBAR_TOP));

    fireEvent.focusIn(field);
    expect(scroll).toHaveBeenCalledTimes(1);

    // アンマウントでは、登録した受け手そのものを解除する(ツールバーも消えるため、後の確認だけでは解除し忘れを見つけられない)
    const registered = addListener.mock.calls.find(([type]) => type === 'focusin')?.[1];
    view.unmount();
    expect(removeListener).toHaveBeenCalledWith('focusin', registered);
    // アンマウントの後は、同じ入力欄にフォーカスしても呼ばれない
    document.body.append(field);
    fireEvent.focusIn(field);
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});
