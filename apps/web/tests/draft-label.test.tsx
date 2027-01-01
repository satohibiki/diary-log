// 057: 下書きのラベル(contracts/ui.md §2)。日付の直後に文字「下書き」があり、公開済みにはない
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Diary } from '@diary/shared';
import { DiaryCard } from '../src/features/diary/DiaryCard.tsx';
import { formatDiaryDay } from '../src/lib/dates.ts';

const author = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
const published: Diary = { draft: false, date: '2026-11-08', style: 'text', body: 'こうかい', weather: 'sunny', imageUrl: null, author, favorite: false, tags: [] };
const draft: Diary = { draft: true, date: '2026-11-08', style: 'text', body: '', weather: null, imageUrl: null, author, favorite: false, tags: [] };

describe('DraftLabel in DiaryCard', () => {
  it('shows 下書き right after the date for a draft, as text that is not hidden from assistive tech (US3-1, FR-016)', () => {
    const { container } = render(<DiaryCard diary={draft} avatarVersion={1} />);
    const day = container.querySelector('.diary-page__day');
    const label = screen.getByText('下書き');
    expect(day?.contains(label)).toBe(true);
    expect(label.classList.contains('draft-label')).toBe(true);
    expect(label.closest('[aria-hidden="true"]')).toBeNull();
    expect(day?.textContent).toBe(`${formatDiaryDay('2026-11-08')}下書き`);
    expect(label.previousSibling?.textContent).toBe(formatDiaryDay('2026-11-08'));
  });

  it('shows no label for a published diary (US3-2, FR-017)', () => {
    render(<DiaryCard diary={published} avatarVersion={1} />);
    expect(screen.queryByText('下書き')).toBeNull();
  });

  it('shows an empty draft without a weather or a body', () => {
    const { container } = render(<DiaryCard diary={draft} avatarVersion={1} />);
    expect(container.querySelector('.diary-page__weather-text')?.textContent).toBe('天気');
  });
});
