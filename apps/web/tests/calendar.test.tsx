import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarPage } from '../src/features/calendar/CalendarPage.tsx';
import { me, mockFetch } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 7, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/calendar" element={<CalendarPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('CalendarPage', () => {
  it('marks dates that have a diary and links to them', async () => {
    mockFetch({ '/api/v1/me/diaries?month=2026-11': { status: 200, body: { dates: ['2026-11-03'], favoriteDates: [], followingDates: [] } } });
    renderAt('/calendar');
    const link = await screen.findByRole('link', { name: '11月3日 絵日記あり' });
    expect(link.getAttribute('href')).toBe('/users/alice/diaries/2026-11-03');
  });

  // 010: お気に入りの日に星マーク。日記がある日の表示は残し、色に頼らず記号と読み上げのラベルで伝える(FR-006)
  it('marks favorite dates with a star and a spoken label, keeping the other diary dates as before', async () => {
    mockFetch({
      '/api/v1/me/diaries?month=2026-11': { status: 200, body: { dates: ['2026-11-02', '2026-11-03'], favoriteDates: ['2026-11-03'], followingDates: [] } },
    });
    renderAt('/calendar');
    const favorite = await screen.findByRole('link', { name: '11月3日 絵日記あり お気に入り' });
    expect(favorite.getAttribute('href')).toBe('/users/alice/diaries/2026-11-03');
    expect(favorite.classList.contains('favorite')).toBe(true);
    expect(favorite.classList.contains('has-diary')).toBe(true);
    expect(favorite.textContent).toBe('3★');
    expect(favorite.querySelector('[aria-hidden="true"]')?.textContent).toBe('★');

    const plain = screen.getByRole('link', { name: '11月2日 絵日記あり' });
    expect(plain.classList.contains('favorite')).toBe(false);
    expect(plain.classList.contains('has-diary')).toBe(true);
    expect(plain.textContent).toBe('2');
  });

  it('reloads favoriteDates when the month changes', async () => {
    mockFetch({
      '/api/v1/me/diaries?month=2026-11': { status: 200, body: { dates: ['2026-11-03'], favoriteDates: [], followingDates: [] } },
      '/api/v1/me/diaries?month=2026-10': { status: 200, body: { dates: ['2026-10-31'], favoriteDates: ['2026-10-31'], followingDates: [] } },
    });
    renderAt('/calendar');
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    expect((await screen.findByRole('link', { name: '11月3日 絵日記あり' })).classList.contains('favorite')).toBe(false);
    await user.click(screen.getByRole('button', { name: '前の月' }));
    expect((await screen.findByRole('link', { name: '10月31日 絵日記あり お気に入り' })).classList.contains('favorite')).toBe(true);
  });

  it('lets the user create a diary from a past date without one', async () => {
    mockFetch({ '/api/v1/me/diaries?month=2026-11': { status: 200, body: { dates: [], favoriteDates: [], followingDates: [] } } });
    renderAt('/calendar');
    const link = await screen.findByRole('link', { name: '11月5日 絵日記を書く' });
    expect(link.getAttribute('href')).toBe('/diaries/new?date=2026-11-05');
  });

  it('does not allow future dates', async () => {
    mockFetch({ '/api/v1/me/diaries?month=2026-11': { status: 200, body: { dates: [], favoriteDates: [], followingDates: [] } } });
    renderAt('/calendar');
    await screen.findByRole('link', { name: '11月7日 絵日記を書く' });
    expect(screen.queryByRole('link', { name: /11月8日/ })).toBeNull();
    expect(screen.getByRole('button', { name: '次の月' }).hasAttribute('disabled')).toBe(true);
  });

  it('moves to the previous month with the keyboard', async () => {
    const calls = mockFetch({
      '/api/v1/me/diaries?month=2026-11': { status: 200, body: { dates: [], favoriteDates: [], followingDates: [] } },
      '/api/v1/me/diaries?month=2026-10': { status: 200, body: { dates: ['2026-10-31'], favoriteDates: [], followingDates: [] } },
    });
    renderAt('/calendar');
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    const prev = await screen.findByRole('button', { name: '前の月' });
    prev.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: '2026年10月' })).toBeTruthy();
    expect(await screen.findByRole('link', { name: '10月31日 絵日記あり' })).toBeTruthy();
    expect(calls.map((c) => c.url)).toContain('/api/v1/me/diaries?month=2026-10');
  });

  it('shows an error instead of an empty calendar when loading fails', async () => {
    mockFetch({ '/api/v1/me/diaries?month=2026-11': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderAt('/calendar');
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
  });
});
