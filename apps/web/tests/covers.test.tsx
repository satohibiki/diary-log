import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BackCover, FrontCover } from '../src/features/notebook/Covers.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';

afterEach(() => {
  document.body.replaceChildren();
});

const owner = (nickname: string, hasAvatar = false) => ({ handle: 'b_san', nickname, hasAvatar });

// 027 contracts/ui.md §1: 表紙の部品
describe('FrontCover (FR-003〜FR-005、FR-027)', () => {
  it('shows the default icon, the name and the latest date in the label (FR-003)', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} latestDate="2026-01-05" avatarVersion={1} />);
    const board = container.querySelector('.cover-board.cover-board--front');
    expect(board).not.toBeNull();
    const label = board?.querySelector('.cover-board__label');
    expect(label?.querySelector('svg')).not.toBeNull();
    expect(label?.querySelector('.cover-board__name')?.textContent).toBe('ビーさんのノート');
    expect(label?.querySelector('.cover-board__latest')?.textContent).toBe(`最新 ${formatJapaneseDate('2026-01-05')}`);
    expect(label?.textContent).toBe(`ビーさんのノート 最新 ${formatJapaneseDate('2026-01-05')}`);
  });

  it('shows the profile image when the owner has one, as a decorative image', () => {
    const { container } = render(<FrontCover owner={owner('ビー', true)} latestDate="2026-01-05" avatarVersion={3} />);
    const img = container.querySelector('.cover-board__label img');
    expect(img?.getAttribute('src')).toContain('/b_san');
    expect(img?.getAttribute('src')).toContain('v=3');
    expect(img?.getAttribute('alt')).toBe('');
  });

  it('has no link, button, focusable element, id or body text (FR-004、FR-005)', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} latestDate="2026-01-05" avatarVersion={1} />);
    expect(container.querySelector('a, button, input, select, textarea, [tabindex], [contenteditable]')).toBeNull();
    // ID(handle)は表紙に出さない
    expect(container.textContent).not.toContain('b_san');
    expect(container.textContent).toBe(`ビーさんのノート 最新 ${formatJapaneseDate('2026-01-05')}`);
  });

  it('renders a nickname that looks like markup as plain text (FR-027)', () => {
    const nickname = '<img src=x onerror=alert(1)><b>太</b>';
    const { container } = render(<FrontCover owner={owner(nickname)} latestDate="2026-01-05" avatarVersion={1} />);
    expect(container.querySelector('.cover-board__name')?.textContent).toBe(`${nickname}さんのノート`);
    expect(container.querySelector('img, b')).toBeNull();
    expect(screen.getByText(`${nickname}さんのノート`)).toBeTruthy();
  });

  it('keeps the whole nickname in the DOM even when it is very long', () => {
    const nickname = 'あ'.repeat(200);
    const { container } = render(<FrontCover owner={owner(nickname)} latestDate="2026-01-05" avatarVersion={1} />);
    expect(container.querySelector('.cover-board__name')?.textContent).toBe(`${nickname}さんのノート`);
  });
});

describe('BackCover (FR-005)', () => {
  it('has no text and no image: only the board', () => {
    const { container } = render(<BackCover />);
    const board = container.querySelector('.cover-board.cover-board--back');
    expect(board).not.toBeNull();
    expect(board?.textContent).toBe('');
    expect(container.querySelector('img, svg, a, button, [tabindex]')).toBeNull();
  });
});

// 029 contracts/ui.md §5: 日記が0件の自分のノートの表紙は、最新の日付を出さない(FR-006a)
describe('FrontCover without latestDate (029)', () => {
  it('shows the profile image and the name only, with no latest date', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} avatarVersion={1} />);
    const label = container.querySelector('.cover-board__label');
    expect(label?.querySelector('svg')).not.toBeNull();
    expect(label?.querySelector('.cover-board__name')?.textContent).toBe('ビーさんのノート');
    expect(container.querySelector('.cover-board__latest')).toBeNull();
    expect(container.textContent).not.toContain('最新');
    expect(container.textContent?.trim()).toBe('ビーさんのノート');
  });

  it('still shows the latest date when it is given', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} latestDate="2026-01-05" avatarVersion={1} />);
    expect(container.querySelector('.cover-board__latest')?.textContent).toBe(`最新 ${formatJapaneseDate('2026-01-05')}`);
  });
});
