import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarPage } from '../src/features/calendar/CalendarPage.tsx';
import { NETWORK_ERROR_TITLE } from '../src/lib/api-client.ts';
import { deferredFetch, type DeferredCall, me, mockFetch } from './helpers.ts';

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

  // 013: フォロー中の人の日記がある日の印(US2-1〜US2-7)
  describe('friends diaries marks (013)', () => {
    const body = {
      dates: ['2026-11-02', '2026-11-03'],
      favoriteDates: ['2026-11-02'],
      followingDates: ['2026-11-03', '2026-11-04', '2026-11-09'],
    };
    const month = { '/api/v1/me/diaries?month=2026-11': { status: 200, body } };

    it('shows own-only, both, friends-only and neither days with their classes, marks and spoken labels', async () => {
      mockFetch(month);
      renderAt('/calendar');
      const own = await screen.findByRole('link', { name: '11月2日 絵日記あり お気に入り' });
      expect(own.classList.contains('has-diary')).toBe(true);
      expect(own.classList.contains('has-following')).toBe(false);
      expect(own.querySelector('.day__following')).toBeNull();
      expect(own.querySelector('.day__star')?.textContent).toBe('★');

      const both = screen.getByRole('link', { name: '11月3日 絵日記あり みんなの日記あり' });
      expect(both.classList.contains('has-diary')).toBe(true);
      expect(both.classList.contains('has-following')).toBe(true);
      expect(both.classList.contains('following-only')).toBe(false);
      const dot = both.querySelector('.day__following');
      expect(dot?.textContent).toBe('•');
      expect(dot?.getAttribute('aria-hidden')).toBe('true');

      const friends = screen.getByRole('link', { name: '11月4日 みんなの日記あり' });
      expect(friends.classList.contains('following-only')).toBe(true);
      expect(friends.classList.contains('has-following')).toBe(true);
      expect(friends.classList.contains('has-diary')).toBe(false);
      expect(friends.querySelector('.day__following')?.textContent).toBe('•');
      expect(friends.querySelector('.day__star')).toBeNull();

      const none = screen.getByRole('link', { name: '11月5日 絵日記を書く' });
      expect(none.classList.contains('has-diary') || none.classList.contains('following-only')).toBe(false);
      expect(none.querySelector('[aria-hidden="true"]')).toBeNull();
    });

    it('links own-or-friends days to the date screen and neither days to the editor (FR-011、FR-012、US1-7)', async () => {
      mockFetch(month);
      renderAt('/calendar');
      expect((await screen.findByRole('link', { name: '11月4日 みんなの日記あり' })).getAttribute('href')).toBe('/users/alice/diaries/2026-11-04');
      expect(screen.getByRole('link', { name: '11月3日 絵日記あり みんなの日記あり' }).getAttribute('href')).toBe('/users/alice/diaries/2026-11-03');
      expect(screen.getByRole('link', { name: '11月5日 絵日記を書く' }).getAttribute('href')).toBe('/diaries/new?date=2026-11-05');
    });

    it('shows no mark and no link on a future date even when it is in followingDates', async () => {
      mockFetch(month);
      renderAt('/calendar');
      await screen.findByRole('link', { name: '11月4日 みんなの日記あり' });
      expect(screen.queryByRole('link', { name: /11月9日/ })).toBeNull();
      const future = screen.getByLabelText('11月9日');
      expect(future.classList.contains('future')).toBe(true);
      expect(future.querySelector('[aria-hidden="true"]')).toBeNull();
      expect(future.classList.contains('following-only')).toBe(false);
    });

    it('marks the next month by the same rule after moving (US2-7)', async () => {
      mockFetch({
        ...month,
        '/api/v1/me/diaries?month=2026-10': { status: 200, body: { dates: [], favoriteDates: [], followingDates: ['2026-10-31'] } },
      });
      renderAt('/calendar');
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
      await screen.findByRole('link', { name: '11月4日 みんなの日記あり' });
      await user.click(screen.getByRole('button', { name: '前の月' }));
      const link = await screen.findByRole('link', { name: '10月31日 みんなの日記あり' });
      expect(link.classList.contains('following-only')).toBe(true);
      expect(screen.queryByRole('link', { name: '11月4日 みんなの日記あり' })).toBeNull();
    });

    it('has a legend that explains the marks apart from color', async () => {
      mockFetch(month);
      const { container } = renderAt('/calendar');
      await screen.findByRole('link', { name: '11月4日 みんなの日記あり' });
      const legend = container.querySelector('ul.calendar-legend');
      expect(legend).not.toBeNull();
      const text = legend?.textContent ?? '';
      for (const label of ['自分の日記がある日', 'みんなの日記だけがある日', 'みんなの日記もある', 'お気に入り']) expect(text).toContain(label);
      expect(legend?.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
    });

    it('does not put a writer or a count in any spoken label', async () => {
      mockFetch(month);
      const { container } = renderAt('/calendar');
      await screen.findByRole('link', { name: '11月4日 みんなの日記あり' });
      for (const el of container.querySelectorAll('table [aria-label]')) {
        expect(el.getAttribute('aria-label')).not.toMatch(/さん|\d+\s*(件|人)/);
      }
    });
  });

  // 013 US4: 失敗を「誰も書いていない」空のカレンダーに見せない(FR-017、SC-006)
  it('shows no grid and no legend, only the error, when the request returns 500 (US4-2)', async () => {
    mockFetch({ '/api/v1/me/diaries?month=2026-11': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderAt('/calendar');
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
    expect(screen.queryByRole('table')).toBeNull();
    expect(document.querySelector('.calendar-legend')).toBeNull();
  });

  it('shows the connection error and no grid when offline (US4-3)', async () => {
    mockFetch({});
    renderAt('/calendar');
    expect((await screen.findByRole('alert')).textContent).toBe(NETWORK_ERROR_TITLE);
    expect(screen.queryByRole('table')).toBeNull();
  });
});

// 047: 遅れて届いた古い月の応答で、新しい月の表示を上書きしない
describe('stale month responses (047)', () => {
  const month = (dates: string[]) => ({ status: 200, body: { dates, favoriteDates: [], followingDates: [] } });
  const setup = () => {
    vi.setSystemTime(new Date(2026, 11, 7, 12, 0, 0));
    const calls = deferredFetch();
    renderAt('/calendar');
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    const of = (m: string) => calls.filter((c) => c.url === `/api/v1/me/diaries?month=${m}`);
    return { calls, user, of };
  };

  it('US1-1: keeps the previous month links when the current month answers late', async () => {
    const { user, of } = setup();
    await user.click(await screen.findByRole('button', { name: '前の月' }));
    await act(async () => {
      of('2026-11')[0]?.resolve(month(['2026-11-15']));
      await Promise.resolve();
    });
    await act(async () => {
      of('2026-12')[0]?.resolve(month(['2026-12-01']));
      await Promise.resolve();
    });
    expect(screen.getByRole('heading', { name: '2026年11月' })).toBeTruthy();
    expect(await screen.findByRole('link', { name: '11月15日 絵日記あり' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: '12月1日 絵日記あり' })).toBeNull();
  });

  const settle = async (call: DeferredCall | undefined, reply: Parameters<DeferredCall['resolve']>[0]) => {
    await act(async () => {
      call?.resolve(reply);
      await Promise.resolve();
    });
  };
  const serverError = { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } };

  it('US1-2: shows no grid while the latest month is loading, then the links', async () => {
    const { user, of } = setup();
    await user.click(await screen.findByRole('button', { name: '前の月' }));
    await settle(of('2026-12')[0], month(['2026-12-01']));
    expect(screen.queryByRole('table')).toBeNull();
    await settle(of('2026-11')[0], month(['2026-11-15']));
    expect(await screen.findByRole('link', { name: '11月15日 絵日記あり' })).toBeTruthy();
  });

  it('US1-3: keeps only the last of three month changes whatever the arrival order', async () => {
    const { user, of } = setup();
    await user.click(await screen.findByRole('button', { name: '前の月' }));
    await user.click(screen.getByRole('button', { name: '前の月' }));
    await settle(of('2026-10')[0], month(['2026-10-20']));
    await settle(of('2026-11')[0], month(['2026-11-15']));
    await settle(of('2026-12')[0], month(['2026-12-01']));
    expect(screen.getByRole('heading', { name: '2026年10月' })).toBeTruthy();
    expect(await screen.findByRole('link', { name: '10月20日 絵日記あり' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: '11月15日 絵日記あり' })).toBeNull();
    expect(screen.queryByRole('link', { name: '12月1日 絵日記あり' })).toBeNull();
  });

  it.each([
    ['second December first, November last', [1, 2, 0]],
    ['first December last', [2, 1, 0]],
    ['in request order', [0, 1, 2]],
  ] as const)('US1-4: back to December shows the second December load (%s)', async (_name, order) => {
    const { user, calls } = setup();
    await user.click(await screen.findByRole('button', { name: '前の月' }));
    await user.click(screen.getByRole('button', { name: '次の月' }));
    expect(calls.map((c) => c.url)).toEqual([
      '/api/v1/me/diaries?month=2026-12',
      '/api/v1/me/diaries?month=2026-11',
      '/api/v1/me/diaries?month=2026-12',
    ]);
    const replies = [month(['2026-12-01']), month(['2026-11-15']), month(['2026-12-05'])];
    for (const i of order) await settle(calls[i], replies[i] ?? month([]));
    expect(screen.getByRole('heading', { name: '2026年12月' })).toBeTruthy();
    expect(await screen.findByRole('link', { name: '12月5日 絵日記あり' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: '12月1日 絵日記あり' })).toBeNull();
    expect(screen.queryByRole('link', { name: '11月15日 絵日記あり' })).toBeNull();
  });

  it('US1-5: a stale failure is not shown, whether the latest month succeeds or fails', async () => {
    const first = setup();
    await first.user.click(await screen.findByRole('button', { name: '前の月' }));
    await settle(first.of('2026-12')[0], serverError);
    expect(screen.getByRole('alert').textContent).toBe('');
    await settle(first.of('2026-11')[0], month(['2026-11-15']));
    expect(await screen.findByRole('link', { name: '11月15日 絵日記あり' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('');
  });

  it('US1-5: the latest failure is shown once, even after a stale success', async () => {
    const { user, of } = setup();
    await user.click(await screen.findByRole('button', { name: '前の月' }));
    await settle(of('2026-12')[0], month(['2026-12-01']));
    await settle(of('2026-11')[0], serverError);
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('opens the month given in the URL and requests only that month', async () => {
    vi.setSystemTime(new Date(2026, 11, 7, 12, 0, 0));
    const calls = deferredFetch();
    renderAt('/calendar?month=2026-10');
    await settle(calls[0], month(['2026-10-20']));
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/me/diaries?month=2026-10']);
    expect(screen.getByRole('heading', { name: '2026年10月' })).toBeTruthy();
    expect(await screen.findByRole('link', { name: '10月20日 絵日記あり' })).toBeTruthy();
  });
});
