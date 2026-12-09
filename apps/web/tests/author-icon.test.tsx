// 021: 日記の見出しの書き手のアイコン(contracts/ui.md「AuthorIcon」)
import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthorIcon } from '../src/features/diary/AuthorIcon.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const bob = { handle: 'bob', nickname: 'ぼぶ', hasAvatar: true };

describe('AuthorIcon', () => {
  it('shows the registered avatar with the version and no accessible name (FR-008)', () => {
    const { container } = render(<AuthorIcon author={bob} version={3} />);
    const img = container.querySelector('img.avatar.small');
    expect(img?.getAttribute('src')).toBe('/api/v1/users/bob/avatar?v=3');
    expect(img?.getAttribute('alt')).toBe('');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('shows the default icon without any request when there is no avatar (FR-003、FR-006)', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { container } = render(<AuthorIcon author={{ ...bob, hasAvatar: false }} version={3} />);
    expect(container.querySelector('img, image, use')).toBeNull();
    const svg = container.querySelector('svg.avatar.small.avatar--default');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('falls back to the default icon silently when the image fails (FR-009、T7)', () => {
    const error = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    const { container } = render(<AuthorIcon author={bob} version={3} />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg.avatar--default')).not.toBeNull();
    expect(container.textContent).toBe('');
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('tries the image again for a new version after a failure', () => {
    const { container, rerender } = render(<AuthorIcon author={bob} version={3} />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    rerender(<AuthorIcon author={bob} version={4} />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/api/v1/users/bob/avatar?v=4');
  });

  it.each([true, false])('is not focusable or clickable (hasAvatar: %s)', (hasAvatar) => {
    const { container } = render(<AuthorIcon author={{ ...bob, hasAvatar }} version={3} />);
    expect(container.querySelector('a, button, [tabindex]')).toBeNull();
  });
});
