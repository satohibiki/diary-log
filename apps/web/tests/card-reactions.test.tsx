// 020: 日記カードの「いいね」と「コメントを見る」の1行(contracts/ui.md の CommentLink・CardReactions)
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { CountedDiary, ListedDiary } from '@diary/shared';
import { CardReactions } from '../src/features/reactions/CardReactions.tsx';
import { CommentLink } from '../src/features/reactions/CommentLink.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';

const TARGET = `ありすさんの${formatJapaneseDate('2026-12-05')}の日記`;

const listed = (over: Partial<Pick<ListedDiary, 'liked' | 'canLike' | 'likeCount' | 'commentCount'>> = {}): ListedDiary => ({
  date: '2026-12-05',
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
  // 042 FR-024b〜d による仕様変更: 「いいね」のボタンの右に、件数のリンク(「いいね」のページへ)が並ぶ
  it('puts the like button, its count link and the comment link in this order, in the DOM and in the Tab order (FR-008a、US2-6)', async () => {
    const { container } = inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} />);
    const like = screen.getByRole('button', { name: `いいね 1件(${TARGET})` });
    const likes = screen.getByRole('link', { name: `いいねを見る 1件(${TARGET})` });
    const link = screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` });
    const row = container.querySelector('.card-reactions');
    expect(row?.children).toHaveLength(3);
    expect(row?.children[0]?.contains(like)).toBe(true);
    expect(row?.children[1]).toBe(likes);
    expect(row?.children[2]).toBe(link);
    // ボタンの見える内容は記号だけ。件数は隣のリンクが見せる
    expect(like.textContent).toBe('♡');
    expect(likes.querySelector('[aria-hidden="true"]')).toBeNull();
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(like);
    await user.tab();
    expect(document.activeElement).toBe(likes);
    await user.tab();
    expect(document.activeElement).toBe(link);
  });

  it('leaves the target out of every name with withTarget false', () => {
    inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} withTarget={false} />);
    expect(screen.getByRole('button', { name: 'いいね 1件' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'いいねを見る 1件' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'コメントを見る 2件' })).toBeTruthy();
  });

  it('marks only the link of the current page', () => {
    const { rerender } = inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} current="likes" />);
    expect(screen.getByRole('link', { name: `いいねを見る 1件(${TARGET})` }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` }).hasAttribute('aria-current')).toBe(false);
    rerender(
      <MemoryRouter>
        <CardReactions diary={listed()} onLikeChange={() => undefined} current="comments" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: `いいねを見る 1件(${TARGET})` }).hasAttribute('aria-current')).toBe(false);
    expect(screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` }).getAttribute('aria-current')).toBe('page');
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

  // 042 FR-008・FR-024b による仕様変更: 押せない件数(LikeCount)の代わりに、「いいね」のページへの件数のリンク(見た目は ♡ N)
  it.each([
    ['an item with canLike false', () => listed({ canLike: false })],
    ['an item without liked and canLike (favorites, new reactions)', own],
  ])('shows a like link with ♡ and the count and no like button for %s', (_name, diary) => {
    const { container } = inRouter(<CardReactions diary={diary()} onLikeChange={() => undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
    const row = container.querySelector('.card-reactions');
    expect(row?.children).toHaveLength(2);
    const likes = screen.getByRole('link', { name: `いいねを見る 1件(${TARGET})` });
    expect(row?.children[0]).toBe(likes);
    expect(likes.getAttribute('href')).toBe('/users/alice/diaries/2026-12-05/likes');
    expect(likes.querySelector('[aria-hidden="true"]')?.textContent).toBe('♡');
    expect(row?.children[1]).toBe(screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` }));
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
