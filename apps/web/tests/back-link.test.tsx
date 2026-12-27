// 046: 戻るアイコンのリンク(BackLink)。見える文字を持たず、名前を読み上げ・吹き出しで示す(FR-008〜FR-012)
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { BackLink } from '../src/features/diary/BackLink.tsx';

function renderLink(name: '日記に戻る' | 'この日の画面に戻る' = '日記に戻る') {
  return render(
    <MemoryRouter>
      <BackLink to="/users/alice/diaries/2026-12-05" name={name} />
    </MemoryRouter>,
  );
}

describe('BackLink', () => {
  it('is a link to the given path with the given name (FR-008, FR-009)', () => {
    renderLink();
    expect(screen.getByRole('link', { name: '日記に戻る' }).getAttribute('href')).toBe('/users/alice/diaries/2026-12-05');
  });

  it('is an icon link without visible text: the name is only in .icon-link__name (US3-1)', () => {
    renderLink();
    const link = screen.getByRole('link', { name: '日記に戻る' });
    expect(link.classList.contains('icon-link')).toBe(true);
    expect(link.classList.contains('back-link')).toBe(true);
    const name = link.querySelector('.icon-link__name');
    expect(name?.textContent).toBe('日記に戻る');
    // リンクの中の文字は、名前の分だけ
    expect(link.textContent).toBe('日記に戻る');
  });

  it('draws an svg icon that is hidden from assistive technology (FR-012)', () => {
    renderLink();
    const svg = screen.getByRole('link', { name: '日記に戻る' }).querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
  });

  it('is not marked as the current page', () => {
    renderLink();
    expect(screen.getByRole('link', { name: '日記に戻る' }).hasAttribute('aria-current')).toBe(false);
  });

  it('has the same structure with the other name (US3-5)', () => {
    renderLink('この日の画面に戻る');
    const link = screen.getByRole('link', { name: 'この日の画面に戻る' });
    expect(link.classList.contains('back-link')).toBe(true);
    expect(link.querySelector('.icon-link__name')?.textContent).toBe('この日の画面に戻る');
    expect(link.querySelector('svg')).not.toBeNull();
  });

  it('hides the name with Escape and shows it again after the focus leaves (WCAG 1.4.13)', async () => {
    renderLink();
    const link = screen.getByRole('link', { name: '日記に戻る' });
    link.focus();
    expect(link.hasAttribute('data-name-dismissed')).toBe(false);
    await userEvent.keyboard('{Escape}');
    expect(link.hasAttribute('data-name-dismissed')).toBe(true);
    fireEvent.blur(link);
    expect(link.hasAttribute('data-name-dismissed')).toBe(false);
  });

  it('is wrapped in p.back-link-row (contracts/ui.md C3)', () => {
    const { container } = renderLink();
    const row = container.querySelector('p.back-link-row');
    expect(row).not.toBeNull();
    expect(row?.querySelector('a.back-link')).not.toBeNull();
  });
});
