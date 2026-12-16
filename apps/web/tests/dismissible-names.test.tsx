// 032: useDismissibleNames を「入れ物に付けたとき」(イベントの委譲)に確かめる(research.md §3.1、contracts/ui.md §4)
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useDismissibleNames } from '../src/components/use-dismissible-names.ts';

function Harness() {
  const handlers = useDismissibleNames();
  return (
    <div {...handlers}>
      <button type="button" className="icon-link">
        <span>あ</span>
      </button>
      <button type="button" className="icon-link">
        <span>い</span>
      </button>
      <button type="button">ふつう</button>
    </div>
  );
}

const buttonA = () => screen.getByRole('button', { name: 'あ' });
const buttonB = () => screen.getByRole('button', { name: 'い' });
const dismissed = (el: HTMLElement) => el.hasAttribute('data-name-dismissed');

describe('useDismissibleNames on a container (032 FR-009)', () => {
  it('hides the name of the focused icon with Escape, keeping the focus, and restores it on blur', async () => {
    render(<Harness />);
    act(() => {
      buttonA().focus();
    });
    await userEvent.keyboard('{Escape}');
    expect(dismissed(buttonA())).toBe(true);
    expect(dismissed(buttonB())).toBe(false);
    expect(document.activeElement).toBe(buttonA());
    act(() => {
      buttonA().blur();
    });
    expect(dismissed(buttonA())).toBe(false);
  });

  it('hides the name of the hovered icon (also over its child) and restores it when the pointer moves to another icon', async () => {
    render(<Harness />);
    // user-event は隣のアイコンへの移動で mouseout を送らないため、ブラウザと同じ順の mouseout / mouseover を直接送る
    const inner = screen.getByText('い');
    fireEvent.mouseOver(inner);
    await userEvent.keyboard('{Escape}');
    expect(dismissed(buttonB())).toBe(true);
    // 中の span から B へ動いただけでは消えない
    fireEvent.mouseOut(inner, { relatedTarget: buttonB() });
    fireEvent.mouseOver(buttonB());
    expect(dismissed(buttonB())).toBe(true);
    // B から A へ動くと消える
    fireEvent.mouseOut(buttonB(), { relatedTarget: buttonA() });
    fireEvent.mouseOver(buttonA());
    expect(dismissed(buttonB())).toBe(false);
  });

  it('ignores keys other than Escape', async () => {
    render(<Harness />);
    act(() => {
      buttonA().focus();
    });
    await userEvent.keyboard('{Enter}a');
    expect(dismissed(buttonA())).toBe(false);
  });

  it('marks nothing when the focused element is not an icon link', async () => {
    render(<Harness />);
    act(() => {
      screen.getByRole('button', { name: 'ふつう' }).focus();
    });
    await userEvent.keyboard('{Escape}');
    expect(document.querySelector('[data-name-dismissed]')).toBeNull();
  });
});
