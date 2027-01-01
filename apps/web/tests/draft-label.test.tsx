// 057・058: 下書きのラベル(contracts/ui.md §1)。見出しの行の最後に文字「下書き」があり(058)、公開済みにはない
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Diary } from '@diary/shared';
import { DiaryCard } from '../src/features/diary/DiaryCard.tsx';
import { formatDiaryDay } from '../src/lib/dates.ts';

const author = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
const published: Diary = { draft: false, date: '2026-11-08', style: 'text', body: 'こうかい', weather: 'sunny', imageUrl: null, author, favorite: false, tags: [] };
const draft: Diary = { draft: true, date: '2026-11-08', style: 'text', body: '', weather: null, imageUrl: null, author, favorite: false, tags: [] };

describe('DraftLabel in DiaryCard', () => {
  it('shows 下書き at the end of the heading row for a draft, as text that is not hidden from assistive tech (US3-1, 058 FR-001・FR-002)', () => {
    const { container } = render(<DiaryCard diary={draft} avatarVersion={1} />);
    const heading = container.querySelector('header.diary-page__heading');
    const day = container.querySelector('.diary-page__day');
    const label = screen.getByText('下書き');
    expect(label.classList.contains('draft-label')).toBe(true);
    expect(heading?.lastElementChild).toBe(label);
    expect(Array.from(heading?.children ?? []).slice(0, -1).map((c) => c.tagName.toLowerCase())).toEqual(['h2', 'p']);
    expect(day?.contains(label)).toBe(false);
    expect(label.closest('[aria-hidden="true"]')).toBeNull();
    expect(day?.textContent).toBe(formatDiaryDay('2026-11-08'));
  });

  it('keeps the favorite star before the label (058 FR-001)', () => {
    const { container } = render(<DiaryCard diary={{ ...draft, favorite: true }} avatarVersion={1} />);
    const heading = container.querySelector('header.diary-page__heading');
    expect(Array.from(heading?.children ?? []).slice(0, -1).map((c) => c.tagName.toLowerCase())).toEqual(['h2', 'span', 'p']);
    expect(heading?.lastElementChild?.textContent).toBe('下書き');
  });

  it('shows no label for a published diary (US3-2, FR-017)', () => {
    const { container } = render(<DiaryCard diary={published} avatarVersion={1} />);
    expect(screen.queryByText('下書き')).toBeNull();
    // 058 FR-010: 見出しの行の子は今のまま
    const heading = container.querySelector('header.diary-page__heading');
    expect(Array.from(heading?.children ?? []).map((c) => c.tagName.toLowerCase())).toEqual(['h2', 'p']);
  });

  it('shows an empty draft without a weather or a body', () => {
    const { container } = render(<DiaryCard diary={draft} avatarVersion={1} />);
    expect(container.querySelector('.diary-page__weather-text')?.textContent).toBe('天気');
  });
});
