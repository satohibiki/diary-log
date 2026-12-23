// 042 research.md §6: 表示した反応だけを既読にするフック(reactions-panel.test.tsx の既読の確認の移し先。E1)
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMarkReactionsRead } from '../src/features/reactions/use-mark-reactions-read.ts';
import { UnreadProvider } from '../src/features/reactions/unread.tsx';
import { mockFetch } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const UNREAD_URL = '/api/v1/me/reactions/unread-count';
const READ_URL = '/api/v1/me/diaries/2026-12-05/reactions/read';
const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <UnreadProvider>{children}</UnreadProvider>
  </MemoryRouter>
);
const idsOf = (calls: { url: string; init: RequestInit | undefined }[]) =>
  calls.filter((c) => c.url === READ_URL).map((c) => (JSON.parse(c.init?.body as string) as { ids: string[] }).ids);

describe('useMarkReactionsRead', () => {
  it('sends nothing when it is not enabled (someone else’s diary)', async () => {
    const calls = mockFetch({ [UNREAD_URL]: { status: 200, body: { count: 0 } } });
    const { result } = renderHook(() => useMarkReactionsRead('2026-12-05', false), { wrapper });
    act(() => {
      result.current.report(['a', 'b']);
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(idsOf(calls)).toEqual([]);
  });

  it('sends nothing for an empty report', async () => {
    const calls = mockFetch({ [UNREAD_URL]: { status: 200, body: { count: 0 } } });
    const { result } = renderHook(() => useMarkReactionsRead('2026-12-05', true), { wrapper });
    act(() => {
      result.current.report([]);
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(idsOf(calls)).toEqual([]);
  });

  it('sends only the ids it has not sent yet and refreshes the unread count afterwards', async () => {
    const calls = mockFetch({
      [UNREAD_URL]: { status: 200, body: { count: 0 } },
      [`POST ${READ_URL}`]: { status: 204 },
    });
    const { result } = renderHook(() => useMarkReactionsRead('2026-12-05', true), { wrapper });
    act(() => {
      result.current.report(['a', 'b']);
    });
    await waitFor(() => {
      expect(idsOf(calls)).toEqual([['a', 'b']]);
    });
    const unreadBefore = calls.filter((c) => c.url === UNREAD_URL).length;
    act(() => {
      result.current.report(['a', 'b', 'c']);
    });
    await waitFor(() => {
      expect(idsOf(calls)).toEqual([['a', 'b'], ['c']]);
    });
    await waitFor(() => {
      expect(calls.filter((c) => c.url === UNREAD_URL).length).toBeGreaterThan(unreadBefore);
    });
    act(() => {
      result.current.report(['a', 'c']);
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(idsOf(calls)).toHaveLength(2);
  });

  it('splits more than 1000 ids into requests of 1000', async () => {
    const calls = mockFetch({
      [UNREAD_URL]: { status: 200, body: { count: 0 } },
      [`POST ${READ_URL}`]: { status: 204 },
    });
    const { result } = renderHook(() => useMarkReactionsRead('2026-12-05', true), { wrapper });
    const ids = Array.from({ length: 2300 }, (_, i) => `id-${i}`);
    act(() => {
      result.current.report(ids);
    });
    await waitFor(() => {
      expect(idsOf(calls).map((chunk) => chunk.length)).toEqual([1000, 1000, 300]);
    });
  });

  it('reports a failure through error and sends the failed ids again on the next report', async () => {
    let fail = true;
    const calls = mockFetch({
      [UNREAD_URL]: { status: 200, body: { count: 0 } },
      [`POST ${READ_URL}`]: () => (fail ? { status: 500, body: { type: 'internal', title: 'x' } } : { status: 204 }),
    });
    const { result } = renderHook(() => useMarkReactionsRead('2026-12-05', true), { wrapper });
    act(() => {
      result.current.report(['a']);
    });
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    fail = false;
    act(() => {
      result.current.report(['a']);
    });
    await waitFor(() => {
      expect(idsOf(calls)).toEqual([['a'], ['a']]);
    });
    await waitFor(() => {
      expect(result.current.error).toBeNull();
    });
  });
});
