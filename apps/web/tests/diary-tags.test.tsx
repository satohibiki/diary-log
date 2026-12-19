// 022: タグの表示(contracts/ui.md の DiaryTags)
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { DiaryTags } from '../src/features/diary/DiaryTags.tsx';
import { takePendingTag } from '../src/features/search/pending-tag.ts';
import { tagColor } from '../src/lib/tag-color.ts';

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

// 037 US1: タグは付箋の見た目(クラスと色の番号。色そのものは styles.css で決める)
describe('DiaryTags sticky notes (037 US1)', () => {
  const buttonOf = (tag: string) => screen.getByRole('button', { name: `${tag} のタグで検索` });

  it('gives each tag button the sticky-note class and the color number, without a style attribute (FR-001、FR-018)', () => {
    renderTags(['旅行', 'ごはん']);
    for (const tag of ['旅行', 'ごはん']) {
      const button = buttonOf(tag);
      expect(button.classList.contains('sticky-note')).toBe(true);
      expect(button.dataset.color).toBe(String(tagColor(tag)));
      expect(button.hasAttribute('style')).toBe(false);
    }
  });

  it('gives the same tag the same color wherever it is drawn (US1-4、FR-005)', () => {
    const first = renderTags(['旅行']);
    const a = buttonOf('旅行').dataset.color;
    first.unmount();
    renderTags(['Travel', '旅行']);
    expect(buttonOf('旅行').dataset.color).toBe(a);
    expect(buttonOf('Travel').dataset.color).toBe(String(tagColor('travel')));
  });

  it('shows hostile text only as text and keeps the color number a digit (FR-017)', () => {
    const hostile = '<img src=x onerror=alert(1)>';
    renderTags([hostile]);
    expect(document.querySelector('.diary-tags img')).toBeNull();
    expect(buttonOf(hostile).dataset.color).toMatch(/^[0-5]$/);
  });

  it('keeps the name and the aria-hidden # as before (US1-1)', () => {
    renderTags(['旅行']);
    expect(buttonOf('旅行').querySelector('[aria-hidden="true"]')?.textContent).toBe('#');
    expect(screen.getByRole('list', { name: 'タグ' }).textContent).toBe('#旅行');
  });
});
