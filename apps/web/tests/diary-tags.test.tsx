// 022: タグの表示(contracts/ui.md の DiaryTags)
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { DiaryTags } from '../src/features/diary/DiaryTags.tsx';
import { takePendingTag } from '../src/features/search/pending-tag.ts';

const renderTags = (tags: string[]) =>
  render(
    <MemoryRouter>
      <DiaryTags tags={tags} />
    </MemoryRouter>,
  );

describe('DiaryTags buttons (022 US2-5)', () => {
  it('has a button per tag named with the tag and the purpose, with # hidden from assistive technology', () => {
    renderTags(['旅行', '家族']);
    const buttons = within(screen.getByRole('list', { name: 'タグ' })).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('type'))).toEqual(['button', 'button']);
    expect(screen.getByRole('button', { name: '旅行 のタグで検索' }).querySelector('[aria-hidden="true"]')?.textContent).toBe('#');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('hands the tag over in memory and moves to /search without the tag in the URL', async () => {
    render(
      <MemoryRouter initialEntries={['/users/alice/diaries/2026-11-08']}>
        <Routes>
          <Route path="/users/:handle/diaries/:date" element={<DiaryTags tags={['旅行']} />} />
          <Route path="/search" element={<p>検索画面</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: '旅行 のタグで検索' }));
    expect(await screen.findByText('検索画面')).toBeTruthy();
    expect(takePendingTag()).toBe('旅行');
    expect(takePendingTag()).toBeNull();
  });
});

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
