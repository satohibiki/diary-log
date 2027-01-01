// 042: 本人の日記だけに付く後ろの5つ(みんなの日記・お気に入り・編集・削除・共有)の部品
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Diary, ListedDiary } from '@diary/shared';
import { OwnDiaryIcons } from '../src/features/diary/OwnDiaryIcons.tsx';
import { CardReactions } from '../src/features/reactions/CardReactions.tsx';
import { FriendsDiariesLink } from '../src/features/social/FriendsDiariesLink.tsx';
import { mockFetch, renderRoutes, signedIn } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const diary: Diary = {
  draft: false, date: '2026-11-08',
  style: 'line',
  body: 'きょうのにっき',
  weather: null,
  imageUrl: null,
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
  favorite: false,
  tags: [],
};
const T = 'ありすさんの2026年11月8日(日)の日記';
const DELETE_KEY = 'DELETE /api/v1/me/diaries/2026-11-08';

describe('FriendsDiariesLink', () => {
  const renderLink = (props: { target?: string; current?: boolean } = {}) => {
    mockFetch({});
    return renderRoutes(
      [
        {
          path: '/',
          element: signedIn(
            <FriendsDiariesLink
              handle="alice"
              date="2026-11-08"
              {...(props.target === undefined ? {} : { target: props.target })}
              {...(props.current === undefined ? {} : { current: props.current })}
            />,
          ),
        },
      ],
      ['/'],
    );
  };

  it('links to the friends page of the date with the name みんなの日記を見る and no count', async () => {
    const { container } = renderLink();
    const link = await screen.findByRole('link', { name: 'みんなの日記を見る' });
    expect(link.getAttribute('href')).toBe('/users/alice/diaries/2026-11-08/friends');
    expect(link.classList.contains('icon-link')).toBe(true);
    expect(link.querySelector('.icon-link__name')?.textContent).toBe('みんなの日記を見る');
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(link.textContent).toBe('みんなの日記を見る');
    expect(container.querySelector('img, image, use')).toBeNull();
    expect(link.hasAttribute('aria-current')).toBe(false);
  });

  it('adds the target diary to the name when it is given', async () => {
    renderLink({ target: T });
    expect(await screen.findByRole('link', { name: `みんなの日記を見る(${T})` })).toBeTruthy();
  });

  it('marks the current page', async () => {
    renderLink({ current: true });
    expect((await screen.findByRole('link', { name: 'みんなの日記を見る' })).getAttribute('aria-current')).toBe('page');
  });
});

describe('OwnDiaryIcons', () => {
  const renderIcons = (props: { visibility?: 'private' | 'public'; onDeleted?: () => void } = {}) => {
    mockFetch({ [DELETE_KEY]: { status: 204 } });
    return renderRoutes(
      [
        {
          path: '/',
          element: signedIn(
            <OwnDiaryIcons
              diary={diary}
              visibility={props.visibility ?? 'private'}
              onFavoriteChange={() => undefined}
              onDeleted={props.onDeleted ?? (() => undefined)}
            />,
          ),
        },
      ],
      ['/'],
    );
  };

  it('puts みんなの日記 → お気に入り → 編集 → 削除 → 共有 in this order', async () => {
    const { container } = renderIcons();
    await screen.findByRole('link', { name: 'みんなの日記を見る' });
    const names = [...container.querySelectorAll('.icon-link')].map((e) => e.querySelector('.icon-link__name')?.textContent);
    expect(names).toEqual(['みんなの日記を見る', 'お気に入り', '編集する', '削除する', '共有する']);
  });

  it('calls onDeleted only when the confirmation is accepted', async () => {
    const onDeleted = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderIcons({ onDeleted });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: '削除する' }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '削除する' }));
    await vi.waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });
  });

  it('shows the note that the favorite star is visible to followers only for a public notebook', async () => {
    renderIcons({ visibility: 'public' });
    expect(await screen.findByText('公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。')).toBeTruthy();
  });
});

// 057: 下書きでは、共有・いいね・コメントのアイコンを出さない。みんなの日記・お気に入り・編集・削除は出す(contracts/ui.md §3、FR-007)。
// いいね・コメントは CardReactions が描く(監査 M1)ため、CardReactions に OwnDiaryIcons を渡した組み合わせで確かめる
describe('the icon row of a draft (057)', () => {
  const renderRow = (over: Partial<ListedDiary>) => {
    mockFetch({});
    const item = { ...diary, likeCount: 0, commentCount: 0, liked: false, canLike: false, ...over } as ListedDiary;
    return renderRoutes(
      [
        {
          path: '/',
          element: signedIn(
            <CardReactions
              diary={item}
              onLikeChange={() => undefined}
              actions={<OwnDiaryIcons diary={item} visibility="private" onFavoriteChange={() => undefined} onDeleted={() => undefined} />}
            />,
          ),
        },
      ],
      ['/'],
    );
  };
  const names = (container: HTMLElement) =>
    [...container.querySelectorAll('.icon-link')].map((e) => e.querySelector('.icon-link__name')?.textContent);

  it('shows 7 icons for a published diary', async () => {
    const { container } = renderRow({ draft: false });
    await screen.findByRole('link', { name: 'みんなの日記を見る' });
    expect(container.querySelectorAll('.icon-link')).toHaveLength(7);
  });

  it('shows only みんなの日記・お気に入り・編集・削除 for a draft', async () => {
    const { container } = renderRow({ draft: true });
    await screen.findByRole('link', { name: 'みんなの日記を見る' });
    expect(names(container)).toEqual(['みんなの日記を見る', 'お気に入り', '編集する', '削除する']);
    expect(screen.queryByRole('button', { name: '共有する' })).toBeNull();
    expect(screen.queryByRole('link', { name: /コメント/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /いいね/ })).toBeNull();
  });
});
