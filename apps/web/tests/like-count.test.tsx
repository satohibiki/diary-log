// 044: HeartIcon・LikeTally・LikeCount(contracts/ui.md)
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HeartIcon } from '../src/components/icons.tsx';
import { LikeCount, LikeTally } from '../src/features/reactions/LikeCount.tsx';

const TARGET = 'ありすさんの2026年12月5日(土)の日記';

describe('HeartIcon', () => {
  it('is filled with currentColor when filled, and only an outline otherwise (FR-002)', () => {
    const { container, rerender } = render(<HeartIcon filled />);
    const filled = container.querySelector('svg');
    expect(filled?.getAttribute('fill')).toBe('currentColor');
    expect(filled?.getAttribute('aria-hidden')).toBe('true');
    expect(filled?.getAttribute('focusable')).toBe('false');
    rerender(<HeartIcon filled={false} />);
    expect(container.querySelector('svg')?.getAttribute('fill')).toBe('none');
  });
});

describe('LikeTally', () => {
  it('puts the heart before the count and does not abbreviate the count', () => {
    const { container } = render(<LikeTally liked={false} count={1234} />);
    const children = [...container.children];
    expect(children).toHaveLength(2);
    expect(children[0]?.tagName.toLowerCase()).toBe('svg');
    expect(children[1]?.classList.contains('like-tally__count')).toBe(true);
    expect(children[1]?.textContent).toBe('1234');
  });
});

describe('LikeCount', () => {
  it('is a non-interactive display: no button, no link, not focusable (FR-004)', () => {
    const { container } = render(<LikeCount count={3} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelector('[tabindex], a, button')).toBeNull();
    const visible = container.querySelector('[aria-hidden="true"]:not(svg)');
    expect(visible?.querySelector('.like-tally__count')?.textContent).toBe('3');
    expect(visible?.querySelector('svg')?.getAttribute('fill')).toBe('none');
  });

  it('is read as いいね N件, with the target when given', () => {
    const { container, rerender } = render(<LikeCount count={3} />);
    expect(container.querySelector('.visually-hidden')?.textContent).toBe('いいね 3件');
    rerender(<LikeCount count={3} target={TARGET} />);
    expect(container.querySelector('.visually-hidden')?.textContent).toBe(`いいね 3件(${TARGET})`);
  });
});
