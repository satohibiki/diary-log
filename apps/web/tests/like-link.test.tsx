// 042: 「いいね」のページへのリンク(contracts/ui.md の LikeLink)
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LikeLink } from '../src/features/reactions/LikeLink.tsx';

const TARGET = 'ありすさんの2026年12月5日(土)の日記';
const renderLink = (props: Partial<Parameters<typeof LikeLink>[0]> = {}) =>
  render(
    <MemoryRouter>
      <LikeLink handle="alice" date="2026-12-05" count={3} showSymbol {...props} />
    </MemoryRouter>,
  );
/** 見える文字だけ(読み上げ用・吹き出し用の文字を除く) */
const shown = (element: HTMLElement) => {
  const copy = element.cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll('.icon-link__name, .visually-hidden')) hidden.remove();
  return copy.textContent;
};

describe('LikeLink', () => {
  it('links to the likes page and is named いいねを見る N件', () => {
    renderLink();
    const link = screen.getByRole('link', { name: 'いいねを見る 3件' });
    expect(link.getAttribute('href')).toBe('/users/alice/diaries/2026-12-05/likes');
    expect(link.classList.contains('icon-link')).toBe(true);
    expect(link.classList.contains('like-link')).toBe(true);
    expect(link.querySelector('.icon-link__name')?.textContent).toBe('いいねを見る');
  });

  it('adds the target diary to the name', () => {
    renderLink({ target: TARGET });
    expect(screen.getByRole('link', { name: `いいねを見る 3件(${TARGET})` })).toBeTruthy();
  });

  it('shows ♡ and the count with showSymbol, and only the count without it', () => {
    const { rerender } = renderLink();
    const link = screen.getByRole('link', { name: 'いいねを見る 3件' });
    expect(shown(link)).toBe('♡3');
    expect(link.querySelector('[aria-hidden="true"]')?.textContent).toBe('♡');
    rerender(
      <MemoryRouter>
        <LikeLink handle="alice" date="2026-12-05" count={3} showSymbol={false} />
      </MemoryRouter>,
    );
    expect(shown(screen.getByRole('link', { name: 'いいねを見る 3件' }))).toBe('3');
  });

  it('marks the current page', () => {
    const { rerender } = renderLink();
    expect(screen.getByRole('link').hasAttribute('aria-current')).toBe(false);
    rerender(
      <MemoryRouter>
        <LikeLink handle="alice" date="2026-12-05" count={3} showSymbol current />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link').getAttribute('aria-current')).toBe('page');
  });
});
