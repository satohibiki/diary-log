import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Diary } from '@diary/shared';
import { DiaryCard, DiaryView } from '../src/features/diary/DiaryView.tsx';
import { me, mockFetch } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const diary: Diary = {
  date: '2026-11-08',
  body: 'いちぎょうめ\n<b>にぎょうめ</b>',
  weather: 'sunny',
  imageUrl: '/api/v1/users/alice/diaries/2026-11-08/image?v=1',
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
};

describe('DiaryCard', () => {
  it('shows the diary as a diary page with the year outside and the day inside', () => {
    const { container } = render(<DiaryCard diary={diary} />);
    const page = container.querySelector('article.diary-page');
    expect(page).not.toBeNull();
    const sheet = page?.querySelector('.diary-page__sheet');
    expect(sheet?.textContent).not.toContain('2026年');
    expect(page?.textContent).toContain('2026年11月8日(日)');
    expect(page?.querySelector('.diary-page__day')?.textContent).toBe('11月 8日(日)');
    expect(page?.textContent).toContain('ありす');
  });

  it('shows the weather with a heading in the weather field and hides the icon from screen readers', () => {
    const { container } = render(<DiaryCard diary={diary} />);
    const weather = container.querySelector('.diary-page__weather');
    expect(weather?.textContent).toContain('天気');
    expect(weather?.textContent).toContain('晴れ');
    expect(weather?.querySelector('[aria-hidden="true"]')?.textContent).toBe('☀');
  });

  it('shows the body as plain text on ruled lines, keeping line breaks', () => {
    const { container } = render(<DiaryCard diary={diary} />);
    const body = screen.getByLabelText('文章');
    expect(body.tagName).toBe('P');
    expect(body.classList.contains('ruled-text')).toBe(true);
    expect(container.querySelector('.diary-page__body')?.contains(body)).toBe(true);
    expect(body.textContent).toBe('いちぎょうめ\n<b>にぎょうめ</b>');
    expect(body.querySelector('b')).toBeNull();
  });

  it('puts the picture in the picture frame with a descriptive alt text', () => {
    const { container } = render(<DiaryCard diary={diary} />);
    const img = screen.getByRole('img', { name: '2026年11月8日(日)の絵' });
    expect(container.querySelector('.diary-page__picture')?.contains(img)).toBe(true);
  });
});

// 006: 共有の操作は自分の絵日記の閲覧画面にだけ置く(FR-002、FR-003)
describe('DiaryView share button', () => {
  function renderView(handle: string) {
    return render(
      <MemoryRouter initialEntries={[`/users/${handle}/diaries/2026-11-08`]}>
        <Routes>
          <Route path="/users/:handle/diaries/:date" element={<DiaryView />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('shows "共有する" next to edit and delete on your own diary and opens the share dialog', async () => {
    mockFetch({ '/api/v1/users/alice/diaries/2026-11-08': { status: 200, body: diary } });
    renderView('alice');
    const share = await screen.findByRole('button', { name: '共有する' });
    const actions = share.closest('.diary-actions');
    expect(actions?.textContent).toContain('編集する');
    expect(actions?.textContent).toContain('削除する');
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(share);
    expect(screen.getByRole('dialog', { name: '絵日記を共有する' })).toBeTruthy();
  });

  it("does not show \"共有する\" on a followed user's diary (US1-7, FR-002)", async () => {
    const other: Diary = { ...diary, author: { handle: 'bobby', nickname: 'ぼび', hasAvatar: false } };
    mockFetch({ '/api/v1/users/bobby/diaries/2026-11-08': { status: 200, body: other } });
    renderView('bobby');
    expect(await screen.findByLabelText('文章')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '共有する' })).toBeNull();
  });
});
