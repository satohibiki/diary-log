// 044: 「いいねした人」のリンク(contracts/ui.md の LikersLink)。FR-005・FR-007 による仕様変更として、like-link.test.tsx の確認(リンク先・名前・aria-current)をここへ移した
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LikersLink } from '../src/features/reactions/LikersLink.tsx';

const TARGET = 'ありすさんの2026年12月5日(土)の日記';
const renderLink = (props: Partial<Parameters<typeof LikersLink>[0]> = {}) =>
  render(
    <MemoryRouter>
      <LikersLink handle="alice" date="2026-12-05" count={3} {...props} />
    </MemoryRouter>,
  );

describe('LikersLink', () => {
  it('links to the likes page, shows only いいねした人 and is named いいねした人を見る N件', () => {
    renderLink();
    const link = screen.getByRole('link', { name: 'いいねした人を見る 3件' });
    expect(link.getAttribute('href')).toBe('/users/alice/diaries/2026-12-05/likes');
    expect(link.textContent).toBe('いいねした人');
    expect(link.classList.contains('likers-link')).toBe(true);
    expect(link.classList.contains('icon-link')).toBe(false);
  });

  it('adds the target diary to the name', () => {
    renderLink({ target: TARGET });
    expect(screen.getByRole('link', { name: `いいねした人を見る 3件(${TARGET})` })).toBeTruthy();
  });

  it('marks the current page', () => {
    const { rerender } = renderLink();
    expect(screen.getByRole('link').hasAttribute('aria-current')).toBe(false);
    rerender(
      <MemoryRouter>
        <LikersLink handle="alice" date="2026-12-05" count={3} current />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link').getAttribute('aria-current')).toBe('page');
  });
});
