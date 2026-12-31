// 020: 日記カードの「いいね」と「コメントを見る」の1行(contracts/ui.md の CommentLink・CardReactions)
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CountedDiary, ListedDiary } from '@diary/shared';
import { CardReactions } from '../src/features/reactions/CardReactions.tsx';
import { CommentLink } from '../src/features/reactions/CommentLink.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { heartOf, mockFetch, tallyOf } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const TARGET = `ありすさんの${formatJapaneseDate('2026-12-05')}の日記`;

const listed = (over: Partial<Pick<ListedDiary, 'liked' | 'canLike' | 'likeCount' | 'commentCount'>> = {}): ListedDiary => ({
  draft: false, date: '2026-12-05',
  style: 'text',
  body: 'にっき',
  weather: 'sunny',
  imageUrl: null,
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
  favorite: false,
  tags: [],
  liked: false,
  canLike: true,
  likeCount: 1,
  commentCount: 2,
  ...over,
});

const inRouter = (element: React.ReactNode) => render(<MemoryRouter>{element}</MemoryRouter>);

describe('CommentLink', () => {
  // 039 FR-022 による仕様変更: 見える文字「コメントを見る」を消し、吹き出しと件数だけにした(名前・移動先・件数は残す)
  it('shows the bubble icon and the count, keeps the name コメントを見る for assistive tech, and links to the view screen (US2-1、FR-006)', () => {
    const { container } = inRouter(<CommentLink handle="alice" date="2026-12-05" count={2} target={TARGET} />);
    const link = screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` });
    // 042 FR-009 による仕様変更: 移動先は閲覧画面ではなくコメントのページ
    expect(link.getAttribute('href')).toBe('/users/alice/diaries/2026-12-05/comments');
    const icon = link.firstElementChild;
    expect(icon?.tagName.toLowerCase()).toBe('svg');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.getAttribute('focusable')).toBe('false');
    expect(link.firstChild).toBe(icon);
    expect(link.querySelector('.comment-link__count')?.textContent).toBe('2');
    expect(link.querySelector('.icon-link__name')?.textContent).toBe('コメントを見る');
    // アイコンは同じ配信元の SVG の要素で、画像や外部の URL を読み込まない(T9)
    expect(container.querySelector('img, image, use')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:/);
  });

  it('shows 0 when there are no comments (US2-3)', () => {
    inRouter(<CommentLink handle="alice" date="2026-12-05" count={0} target={TARGET} />);
    // 039 FR-022 による仕様変更: 見える文字は件数だけ
    expect(screen.getByRole('link', { name: `コメントを見る 0件(${TARGET})` }).querySelector('.comment-link__count')?.textContent).toBe('0');
  });
});

describe('CardReactions', () => {
  // 044 FR-003〜FR-008 による仕様変更: 「いいね」のボタン(ハート + 件数)の右に、文字のリンク「いいねした人」が並ぶ(042 の件数のリンクをやめた)
  it('puts the like button, the likers link and the comment link in this order, in the DOM and in the Tab order (FR-008、US3-3)', async () => {
    const { container } = inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} />);
    const like = screen.getByRole('button', { name: `いいね 1件(${TARGET})` });
    const likers = screen.getByRole('link', { name: `いいねした人を見る 1件(${TARGET})` });
    const link = screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` });
    const row = container.querySelector('.card-reactions');
    expect(row?.children).toHaveLength(3);
    expect(row?.children[0]?.contains(like)).toBe(true);
    expect(row?.children[1]).toBe(likers);
    expect(row?.children[2]).toBe(link);
    // ボタンの見える内容はハート + 件数。「いいねした人」の見える文字はそれだけ
    expect(heartOf(like)).toBe('♡');
    expect(tallyOf(like)).toBe('1');
    expect(likers.textContent).toBe('いいねした人');
    expect(screen.queryByRole('link', { name: /^いいねを見る/ })).toBeNull();
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(like);
    await user.tab();
    expect(document.activeElement).toBe(likers);
    await user.tab();
    expect(document.activeElement).toBe(link);
  });

  it('leaves the target out of every name with withTarget false', () => {
    inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} withTarget={false} />);
    expect(screen.getByRole('button', { name: 'いいね 1件' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'いいねした人を見る 1件' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'コメントを見る 2件' })).toBeTruthy();
  });

  it('marks only the link of the current page', () => {
    const { rerender } = inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} current="likes" />);
    expect(screen.getByRole('link', { name: `いいねした人を見る 1件(${TARGET})` }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` }).hasAttribute('aria-current')).toBe(false);
    rerender(
      <MemoryRouter>
        <CardReactions diary={listed()} onLikeChange={() => undefined} current="comments" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: `いいねした人を見る 1件(${TARGET})` }).hasAttribute('aria-current')).toBe(false);
    expect(screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` }).getAttribute('aria-current')).toBe('page');
  });

  // 044 FR-006: 0件のときは出さない。「いいね」のページだけは、今いるページを示すために 0件でも出す
  it('shows no likers link with 0 likes, except on the likes page', () => {
    const { rerender } = inRouter(<CardReactions diary={listed({ likeCount: 0 })} onLikeChange={() => undefined} />);
    expect(screen.queryByRole('link', { name: /^いいねした人/ })).toBeNull();
    rerender(
      <MemoryRouter>
        <CardReactions diary={listed({ likeCount: 0 })} onLikeChange={() => undefined} current="comments" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: /^いいねした人/ })).toBeNull();
    rerender(
      <MemoryRouter>
        <CardReactions diary={listed({ likeCount: 0 })} onLikeChange={() => undefined} current="likes" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: `いいねした人を見る 0件(${TARGET})` }).getAttribute('aria-current')).toBe('page');
  });

  // Edge Cases: 0 ⇔ 1 の付け外しで、リンクは成功の応答の後に現れる・消える。フォーカスはボタンのまま
  it('shows the likers link after a successful like from 0 and keeps the focus on the button', async () => {
    mockFetch({ 'PUT /api/v1/users/alice/diaries/2026-12-05/like': { status: 200, body: { liked: true, likeCount: 1 } } });
    function Harness() {
      const [diary, setDiary] = useState(() => listed({ likeCount: 0 }));
      return (
        <CardReactions
          diary={diary}
          onLikeChange={(state) => {
            setDiary({ ...diary, liked: state.liked, likeCount: state.likeCount });
          }}
        />
      );
    }
    inRouter(<Harness />);
    const user = userEvent.setup();
    expect(screen.queryByRole('link', { name: /^いいねした人/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: `いいね 0件(${TARGET})` }));
    const pressed = await screen.findByRole('button', { name: `いいね 1件(${TARGET})` });
    expect(pressed.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('link', { name: `いいねした人を見る 1件(${TARGET})` })).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(pressed);
    });
  });

  it('shows no likers link when the like from 0 fails', async () => {
    mockFetch({ 'PUT /api/v1/users/alice/diaries/2026-12-05/like': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    inRouter(<CardReactions diary={listed({ likeCount: 0 })} onLikeChange={() => undefined} />);
    await userEvent.click(screen.getByRole('button', { name: `いいね 0件(${TARGET})` }));
    await screen.findByRole('alert');
    expect(screen.queryByRole('link', { name: /^いいねした人/ })).toBeNull();
  });

  // Edge Cases: 送信中もボタンだけが無効になり、「いいねした人」は押せるまま(L2)
  it('keeps the likers link enabled and focusable while the like is being sent', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockFetch({ 'PUT /api/v1/users/alice/diaries/2026-12-05/like': { status: 200, body: { liked: true, likeCount: 2 } } });
    const mocked = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate;
      return mocked(input, init);
    });
    inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} />);
    await userEvent.click(screen.getByRole('button', { name: `いいね 1件(${TARGET})` }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: `いいね 1件(${TARGET})` }).disabled).toBe(true);
    const likers = screen.getByRole('link', { name: `いいねした人を見る 1件(${TARGET})` });
    expect(likers.hasAttribute('aria-disabled')).toBe(false);
    likers.focus();
    expect(document.activeElement).toBe(likers);
    release();
    await waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: `いいね 1件(${TARGET})` }).disabled).toBe(false);
    });
  });
});

describe('CommentLink without a target (042)', () => {
  it('is named コメントを見る N件 and marks the current page', () => {
    inRouter(<CommentLink handle="alice" date="2026-12-05" count={4} current />);
    const link = screen.getByRole('link', { name: 'コメントを見る 4件' });
    expect(link.getAttribute('aria-current')).toBe('page');
  });
});

describe('CardReactions on the owner’s own diary (US3-1〜3、FR-008a)', () => {
  const own = (): CountedDiary => {
    const diary: CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>> = listed();
    delete diary.liked;
    delete diary.canLike;
    return diary;
  };

  // 044 FR-004・FR-006 による仕様変更: 「♡ と件数のリンク」をやめ、操作できない表示(LikeCount)と「いいねした人」のリンクにする
  it.each([
    ['an item with canLike false', () => listed({ canLike: false })],
    ['an item without liked and canLike (favorites, new reactions)', own],
  ])('shows a non-interactive ♡ count and the likers link and no like button for %s', (_name, diary) => {
    const { container } = inRouter(<CardReactions diary={diary()} onLikeChange={() => undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
    const row = container.querySelector('.card-reactions');
    expect(row?.children).toHaveLength(3);
    const count = row?.children[0] as HTMLElement;
    expect(count.classList.contains('like-count')).toBe(true);
    expect(count.querySelector('a, button, [tabindex]')).toBeNull();
    expect(heartOf(count)).toBe('♡');
    expect(tallyOf(count)).toBe('1');
    expect(count.querySelector('.visually-hidden')?.textContent).toBe(`いいね 1件(${TARGET})`);
    const likers = screen.getByRole('link', { name: `いいねした人を見る 1件(${TARGET})` });
    expect(row?.children[1]).toBe(likers);
    expect(likers.getAttribute('href')).toBe('/users/alice/diaries/2026-12-05/likes');
    expect(row?.children[2]).toBe(screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` }));
    expect(screen.queryByRole('link', { name: /^いいねを見る/ })).toBeNull();
  });
});

// 039: コメントのリンクは吹き出しと件数だけにし、名前の吹き出しを Esc で消せる。ノートでは4つの操作を後ろに差し込める
describe('CommentLink and CardReactions (039)', () => {
  it('is an icon-link whose name element says コメントを見る (FR-022、FR-024)', () => {
    inRouter(<CommentLink handle="alice" date="2026-12-05" count={2} target={TARGET} />);
    const link = screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` });
    expect(link.classList.contains('icon-link')).toBe(true);
    expect(link.classList.contains('comment-link')).toBe(true);
    expect(link.querySelector('.icon-link__name')?.textContent).toBe('コメントを見る');
  });

  it('adds data-name-dismissed on Esc while the link has focus, without moving the focus (FR-024)', async () => {
    inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} />);
    const user = userEvent.setup();
    await user.tab();
    await user.tab();
    await user.tab();
    const link = screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` });
    expect(document.activeElement).toBe(link);
    expect(link.hasAttribute('data-name-dismissed')).toBe(false);
    await user.keyboard('{Escape}');
    expect(link.hasAttribute('data-name-dismissed')).toBe(true);
    expect(document.activeElement).toBe(link);
  });

  it('puts actions after the comment link in the row', () => {
    const { container } = inRouter(
      <CardReactions diary={listed()} onLikeChange={() => undefined} actions={<div data-testid="extra">操作</div>} />,
    );
    const row = container.querySelector('.card-reactions');
    expect(row?.children).toHaveLength(4);
    expect(row?.children[2]).toBe(screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` }));
    expect(row?.children[3]).toBe(screen.getByTestId('extra'));
  });

  it('draws only the like, its count link and the comment link without actions', () => {
    const { container } = inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} />);
    expect(container.querySelector('.card-reactions')?.children).toHaveLength(3);
  });
});

// 057 監査 M1: 下書きには反応が付かないため、いいね・いいねした人・コメントのアイコンを描かない(FR-005、FR-007)
describe('CardReactions with a draft', () => {
  const draft = (): ListedDiary => ({ ...listed({ canLike: false, likeCount: 0, commentCount: 0 }), draft: true, weather: null });

  it('renders neither the like, the likers link nor the comment link, but still renders the actions', () => {
    const { container } = inRouter(<CardReactions diary={draft()} onLikeChange={() => undefined} actions={<button type="button">へんしゅう</button>} />);
    expect(screen.queryByRole('button', { name: /いいね/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /いいね/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /コメント/ })).toBeNull();
    expect(container.textContent).not.toContain('♡');
    expect(screen.getByRole('button', { name: 'へんしゅう' })).toBeTruthy();
  });

  it('keeps the likers link hidden on the likes page too', () => {
    inRouter(<CardReactions diary={draft()} onLikeChange={() => undefined} current="likes" />);
    expect(screen.queryByRole('link', { name: /いいね/ })).toBeNull();
  });

  it('renders them for a published diary (unchanged)', () => {
    inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} />);
    expect(screen.getByRole('link', { name: /コメントを見る 2件/ })).toBeTruthy();
  });
});
