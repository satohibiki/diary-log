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
    const { container } = render(<FrontCover owner={owner('ビー')} latestDate="2026-01-05" avatarVersion={1} decorations={[]} />);
    const board = container.querySelector('.cover-board.cover-board--front');
    expect(board).not.toBeNull();
    const label = board?.querySelector('.cover-board__label');
    expect(label?.querySelector('svg')).not.toBeNull();
    expect(label?.querySelector('.cover-board__name')?.textContent).toBe('ビーさんのノート');
    expect(label?.querySelector('.cover-board__latest')?.textContent).toBe(`最新 ${formatJapaneseDate('2026-01-05')}`);
    expect(label?.textContent).toBe(`ビーさんのノート 最新 ${formatJapaneseDate('2026-01-05')}`);
  });

  it('shows the profile image when the owner has one, as a decorative image', () => {
    const { container } = render(<FrontCover owner={owner('ビー', true)} latestDate="2026-01-05" avatarVersion={3} decorations={[]} />);
    const img = container.querySelector('.cover-board__label img');
    expect(img?.getAttribute('src')).toContain('/b_san');
    expect(img?.getAttribute('src')).toContain('v=3');
    expect(img?.getAttribute('alt')).toBe('');
  });

  it('has no link, button, focusable element, id or body text (FR-004、FR-005)', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} latestDate="2026-01-05" avatarVersion={1} decorations={[]} />);
    expect(container.querySelector('a, button, input, select, textarea, [tabindex], [contenteditable]')).toBeNull();
    // ID(handle)は表紙に出さない
    expect(container.textContent).not.toContain('b_san');
    expect(container.textContent).toBe(`ビーさんのノート 最新 ${formatJapaneseDate('2026-01-05')}`);
  });

  it('renders a nickname that looks like markup as plain text (FR-027)', () => {
    const nickname = '<img src=x onerror=alert(1)><b>太</b>';
    const { container } = render(<FrontCover owner={owner(nickname)} latestDate="2026-01-05" avatarVersion={1} decorations={[]} />);
    expect(container.querySelector('.cover-board__name')?.textContent).toBe(`${nickname}さんのノート`);
    expect(container.querySelector('img, b')).toBeNull();
    expect(screen.getByText(`${nickname}さんのノート`)).toBeTruthy();
  });

  it('keeps the whole nickname in the DOM even when it is very long', () => {
    const nickname = 'あ'.repeat(200);
    const { container } = render(<FrontCover owner={owner(nickname)} latestDate="2026-01-05" avatarVersion={1} decorations={[]} />);
    expect(container.querySelector('.cover-board__name')?.textContent).toBe(`${nickname}さんのノート`);
  });
});

describe('BackCover (FR-005)', () => {
  it('has no text and no image: only the board', () => {
    const { container } = render(<BackCover decorations={[]} />);
    const board = container.querySelector('.cover-board.cover-board--back');
    expect(board).not.toBeNull();
    expect(board?.textContent).toBe('');
    expect(container.querySelector('img, svg, a, button, [tabindex]')).toBeNull();
  });
});

// 029 contracts/ui.md §5: 日記が0件の自分のノートの表紙は、最新の日付を出さない(FR-006a)
describe('FrontCover without latestDate (029)', () => {
  it('shows the profile image and the name only, with no latest date', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} avatarVersion={1} decorations={[]} />);
    const label = container.querySelector('.cover-board__label');
    expect(label?.querySelector('svg')).not.toBeNull();
    expect(label?.querySelector('.cover-board__name')?.textContent).toBe('ビーさんのノート');
    expect(container.querySelector('.cover-board__latest')).toBeNull();
    expect(container.textContent).not.toContain('最新');
    expect(container.textContent.trim()).toBe('ビーさんのノート');
  });

  it('still shows the latest date when it is given', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} latestDate="2026-01-05" avatarVersion={1} decorations={[]} />);
    expect(container.querySelector('.cover-board__latest')?.textContent).toBe(`最新 ${formatJapaneseDate('2026-01-05')}`);
  });
});

// 035 contracts/ui.md §1: 飾りのある表紙
describe('FrontCover decorations (035 FR-006、FR-007a、FR-016、FR-017)', () => {
  const decorations = [
    { kind: 'text' as const, text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 },
    { kind: 'emoji' as const, text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
  ];

  it('draws the decorations in array order inside a labelled group, with numeric style values', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} latestDate="2026-01-05" avatarVersion={1} decorations={decorations} />);
    const layer = container.querySelector('.cover-board > .cover-decorations');
    expect(layer?.getAttribute('role')).toBe('group');
    expect(layer?.getAttribute('aria-label')).toBe('表紙の飾り');
    const items = [...(layer?.querySelectorAll('.cover-decoration') ?? [])] as HTMLElement[];
    expect(items.map((e) => e.textContent)).toEqual(['2027年の日記', '🌸']);
    expect(items[0]?.classList.contains('cover-decoration--emoji')).toBe(false);
    expect(items[1]?.classList.contains('cover-decoration--emoji')).toBe(true);
    for (const [i, el] of items.entries()) {
      expect(el.style.getPropertyValue('--x')).toBe(String(decorations[i]?.x));
      expect(el.style.getPropertyValue('--y')).toBe(String(decorations[i]?.y));
      expect(el.style.getPropertyValue('--size')).toBe(String(decorations[i]?.size));
    }
    // ラベルは 027 のまま
    expect(container.querySelector('.cover-board__label .cover-board__name')?.textContent).toBe('ビーさんのノート');
  });

  it('renders markup-like text as plain text without creating elements (FR-017)', () => {
    const text = '<img src=x onerror=alert(1)>';
    const { container } = render(
      <FrontCover owner={owner('ビー')} avatarVersion={1} decorations={[{ kind: 'text', text, x: 0.5, y: 0.5, size: 0.1 }]} />,
    );
    expect(container.querySelector('.cover-decoration')?.textContent).toBe(text);
    expect(container.querySelector('.cover-decorations img, .cover-decorations b')).toBeNull();
  });

  it('is the same DOM as before when there are no decorations', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} latestDate="2026-01-05" avatarVersion={1} decorations={[]} />);
    expect(container.querySelector('.cover-decorations')).toBeNull();
    expect(container.querySelector('.cover-board')?.children).toHaveLength(1);
  });

  it('has no focusable element inside the cover (027 contract)', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} latestDate="2026-01-05" avatarVersion={1} decorations={decorations} />);
    expect(container.querySelector('a, button, input, select, textarea, [tabindex], [contenteditable]')).toBeNull();
  });
});

// 038 contracts/ui.md §1: 飾りのある裏表紙
describe('BackCover decorations (038 FR-008、FR-010、FR-019)', () => {
  const decorations = [
    { kind: 'text' as const, text: 'おしまい', x: 0.5, y: 0.8, size: 0.12 },
    { kind: 'emoji' as const, text: '🌙', x: 0.2, y: 0.1, size: 0.2 },
  ];

  it('draws the decorations in array order inside a group named for the back cover, with numeric style values', () => {
    const { container } = render(<BackCover decorations={decorations} />);
    const layer = container.querySelector('.cover-board--back > .cover-decorations');
    expect(layer?.getAttribute('role')).toBe('group');
    expect(layer?.getAttribute('aria-label')).toBe('裏表紙の飾り');
    const items = [...(layer?.querySelectorAll('.cover-decoration') ?? [])] as HTMLElement[];
    expect(items.map((e) => e.textContent)).toEqual(['おしまい', '🌙']);
    expect(items[1]?.classList.contains('cover-decoration--emoji')).toBe(true);
    for (const [i, el] of items.entries()) {
      expect(el.style.getPropertyValue('--x')).toBe(String(decorations[i]?.x));
      expect(el.style.getPropertyValue('--y')).toBe(String(decorations[i]?.y));
      expect(el.style.getPropertyValue('--size')).toBe(String(decorations[i]?.size));
    }
  });

  it('renders markup-like text as plain text without creating elements', () => {
    const text = '<img src=x onerror=alert(1)>';
    const { container } = render(<BackCover decorations={[{ kind: 'text', text, x: 0.5, y: 0.5, size: 0.1 }]} />);
    expect(container.querySelector('.cover-decoration')?.textContent).toBe(text);
    expect(container.querySelector('.cover-decorations img, .cover-decorations b')).toBeNull();
  });

  it('is the same DOM as 027 when there are no decorations', () => {
    const { container } = render(<BackCover decorations={[]} />);
    expect(container.querySelector('.cover-decorations')).toBeNull();
    expect(container.querySelector('.cover-board--back')?.children).toHaveLength(0);
  });

  it('has no focusable element, no label and no date', () => {
    const { container } = render(<BackCover decorations={decorations} />);
    expect(container.querySelector('a, button, input, select, textarea, [tabindex], [contenteditable]')).toBeNull();
    expect(container.querySelector('.cover-board__label, .cover-board__name, .cover-board__latest')).toBeNull();
    expect(container.textContent).toBe('おしまい🌙');
  });

  it('draws the decorations as buttons when editing', () => {
    render(<BackCover decorations={decorations} editing={{ selected: 0, onSelect: () => undefined }} />);
    expect(screen.getByRole('button', { name: 'テキストの飾り: おしまい' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the front cover layer name as 表紙の飾り', () => {
    const { container } = render(<FrontCover owner={owner('ビー')} avatarVersion={1} decorations={decorations} />);
    expect(container.querySelector('.cover-decorations')?.getAttribute('aria-label')).toBe('表紙の飾り');
  });
});
