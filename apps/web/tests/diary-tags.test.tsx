// 022: タグの表示(contracts/ui.md の DiaryTags)
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { DiaryTags } from '../src/features/diary/DiaryTags.tsx';

const renderTags = (tags: string[]) =>
  render(
    <MemoryRouter>
      <DiaryTags tags={tags} />
    </MemoryRouter>,
  );

describe('DiaryTags', () => {
  it('lists the tags in a list labelled タグ (US1-10)', () => {
    renderTags(['旅行', '家族']);
    const list = screen.getByRole('list', { name: 'タグ' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['#旅行', '#家族']);
  });

  it('renders nothing when there are no tags', () => {
    const { container } = renderTags([]);
    expect(screen.queryByRole('list')).toBeNull();
    expect(container.textContent).toBe('');
  });

  it('shows markup in a tag as plain text', () => {
    const { container } = renderTags(['<b>x</b>']);
    expect(screen.getByRole('listitem').textContent).toBe('#<b>x</b>');
    expect(container.querySelector('b')).toBeNull();
  });
});
