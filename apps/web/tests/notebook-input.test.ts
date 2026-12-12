import { afterEach, describe, expect, it } from 'vitest';
import { classifySwipe, flipForKey } from '../src/features/notebook/input.ts';

afterEach(() => {
  document.body.replaceChildren();
});

/** target 上で keydown を起こし、document まで届いたイベントを flipForKey に渡した結果を返す */
function press(key: string, target: Element, region: HTMLElement | null, init: KeyboardEventInit = {}) {
  let result: ReturnType<typeof flipForKey> = null;
  const listener = (event: KeyboardEvent) => {
    result = flipForKey(event, region);
  };
  document.addEventListener('keydown', listener, { once: true });
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
  document.removeEventListener('keydown', listener);
  return result;
}

function setup() {
  document.body.innerHTML = `
    <section id="region">
      <button id="like">いいね</button>
      <a id="link" href="/x">link</a>
      <button id="flip" data-notebook-flip>前のページ</button>
    </section>
    <input id="input" />
    <textarea id="textarea"></textarea>
    <select id="select"><option>a</option></select>
    <div id="editable" contenteditable="true"></div>`;
  const get = (id: string) => document.getElementById(id) as HTMLElement;
  return { region: get('region'), get };
}

describe('flipForKey', () => {
  it('maps ArrowLeft / ArrowRight to prev / next on the body, the region and the flip buttons', () => {
    const { region, get } = setup();
    for (const target of [document.body, region, get('flip')]) {
      expect(press('ArrowLeft', target, region)).toBe('prev');
      expect(press('ArrowRight', target, region)).toBe('next');
    }
    expect(press('ArrowUp', document.body, region)).toBeNull();
    expect(press('a', document.body, region)).toBeNull();
  });

  it.each([{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }])('ignores %o', (init) => {
    const { region } = setup();
    expect(press('ArrowLeft', document.body, region, init)).toBeNull();
  });

  it('ignores an event that was already handled', () => {
    const { region } = setup();
    let result: ReturnType<typeof flipForKey> = 'prev';
    const listener = (event: KeyboardEvent) => {
      event.preventDefault();
      result = flipForKey(event, region);
    };
    document.addEventListener('keydown', listener, { once: true });
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    expect(result).toBeNull();
  });

  it('ignores inputs, textareas, selects, contenteditable, like buttons and links', () => {
    const { region, get } = setup();
    for (const id of ['input', 'textarea', 'select', 'editable', 'like', 'link']) {
      expect(press('ArrowLeft', get(id), region), id).toBeNull();
    }
  });
});

describe('classifySwipe', () => {
  it('flips only for a horizontal move of 50px or more that is more than twice the vertical move', () => {
    expect(classifySwipe(60, 10)).toBe('prev');
    expect(classifySwipe(-60, 10)).toBe('next');
    expect(classifySwipe(40, 0)).toBeNull();
    expect(classifySwipe(60, 40)).toBeNull();
    expect(classifySwipe(50, 24)).toBe('prev');
    expect(classifySwipe(50, 25)).toBeNull();
    expect(classifySwipe(-49, 0)).toBeNull();
  });
});
