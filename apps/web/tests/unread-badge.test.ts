// 014 FR-010: 未読の件数の表示の規則(data-model.md §3)
import { describe, expect, it } from 'vitest';
import { unreadBadge } from '../src/features/reactions/unread.tsx';

describe('unreadBadge', () => {
  it('shows nothing for 0, not even "0"', () => {
    expect(unreadBadge(0)).toBeNull();
  });

  it.each([
    [1, '1', '1件'],
    [99, '99', '99件'],
    [100, '99+', '99件以上'],
    [12345, '99+', '99件以上'],
  ])('shows %i as %s and reads it as %s', (count, visible, spoken) => {
    expect(unreadBadge(count)).toEqual({ visible, spoken });
  });
});
