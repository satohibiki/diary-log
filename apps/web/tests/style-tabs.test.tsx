// 008: スタイルのタブ(contracts/editor-ui.md §1、research.md §11、FR-006)
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { DiaryStyle } from '@diary/shared';
import { StyleTabs } from '../src/features/diary/StyleTabs.tsx';

function Harness({ onChange }: { onChange: (style: DiaryStyle) => void }) {
  const [value, setValue] = useState<DiaryStyle>('picture');
  return (
    <StyleTabs
      value={value}
      panelId="diary-panel"
      onChange={(style) => {
        onChange(style);
        setValue(style);
      }}
    />
  );
}

const tabNames = () => screen.getAllByRole('tab').map((tab) => tab.textContent);

describe('StyleTabs', () => {
  it('renders three tabs in a named tablist with roving tabindex', () => {
    render(<Harness onChange={vi.fn()} />);
    const list = screen.getByRole('tablist', { name: '日記のスタイル' });
    expect(list).toBeTruthy();
    expect(tabNames()).toEqual(['絵日記', 'テキスト日記', '1行日記']);
    const [picture, text, line] = screen.getAllByRole('tab');
    expect(picture?.getAttribute('aria-selected')).toBe('true');
    expect(picture?.tabIndex).toBe(0);
    expect(text?.getAttribute('aria-selected')).toBe('false');
    expect(text?.tabIndex).toBe(-1);
    expect(line?.tabIndex).toBe(-1);
    for (const tab of screen.getAllByRole('tab')) expect(tab.getAttribute('aria-controls')).toBe('diary-panel');
  });

  it('moves focus and selection with the arrow keys and wraps at the ends', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: '絵日記' }));
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('text');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'テキスト日記' }));
    expect(screen.getByRole('tab', { name: 'テキスト日記' }).getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('picture');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: '絵日記' }));
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('line');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: '1行日記' }));
  });

  it('jumps to the first and last tab with Home and End', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard('{End}');
    expect(onChange).toHaveBeenLastCalledWith('line');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: '1行日記' }));
    await user.keyboard('{Home}');
    expect(onChange).toHaveBeenLastCalledWith('picture');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: '絵日記' }));
  });

  it('selects a tab on click', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole('tab', { name: '1行日記' }));
    expect(onChange).toHaveBeenCalledWith('line');
    expect(screen.getByRole('tab', { name: '1行日記' }).getAttribute('aria-selected')).toBe('true');
  });
});
