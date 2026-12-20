// 020: 日記カードの「いいね」と「コメントを見る」の1行(contracts/ui.md の CommentLink・CardReactions)
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { CountedDiary, ListedDiary } from '@diary/shared';
import { CardReactions } from '../src/features/reactions/CardReactions.tsx';
import { CommentLink } from '../src/features/reactions/CommentLink.tsx';
import { LikeCount } from '../src/features/reactions/LikeCount.tsx';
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
    expect(link.getAttribute('href')).toBe('/users/alice/diaries/2026-12-05');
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
  it('puts the like button before the comment link, in the DOM and in the Tab order (FR-008a、US2-6)', async () => {
    const { container } = inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} />);
    const like = screen.getByRole('button', { name: `いいね 1件(${TARGET})` });
    const link = screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` });
    const row = container.querySelector('.card-reactions');
    expect(row?.children).toHaveLength(2);
    expect(row?.children[0]?.contains(like)).toBe(true);
    expect(row?.children[1]).toBe(link);
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(like);
    await user.tab();
    expect(document.activeElement).toBe(link);
  });
});

describe('LikeCount (US3、FR-004a)', () => {
  it('reads いいね 3件 with the symbol hidden, and is not a control', async () => {
    const { container } = render(<LikeCount count={3} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.querySelector('[aria-hidden="true"]')?.textContent).toBe('♡');
    const spoken = root.cloneNode(true) as HTMLElement;
    spoken.querySelector('[aria-hidden="true"]')?.remove();
    expect(spoken.textContent.trim()).toBe('いいね 3件');
    // 見える文字は記号と数だけ
    const shown = root.cloneNode(true) as HTMLElement;
    for (const hidden of shown.querySelectorAll('.visually-hidden')) hidden.remove();
    expect(shown.textContent).toBe('♡ 3');
    expect(container.querySelector('button, a, [tabindex], [role]')).toBeNull();
    await userEvent.setup().tab();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('CardReactions on the owner’s own diary (US3-1〜3、FR-008a)', () => {
  const own = (): CountedDiary => {
    const diary: CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>> = listed();
    delete diary.liked;
    delete diary.canLike;
    return diary;
  };

  it.each([
    ['an item with canLike false', () => listed({ canLike: false })],
    ['an item without liked and canLike (favorites, new reactions)', own],
  ])('shows the like count before the link and no like button for %s', (_name, diary) => {
    const { container } = inRouter(<CardReactions diary={diary()} onLikeChange={() => undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
    const row = container.querySelector('.card-reactions');
    expect(row?.children).toHaveLength(2);
    expect(row?.children[0]?.classList.contains('like-count')).toBe(true);
    expect(row?.children[0]?.textContent).toContain('1');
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
    expect(row?.children).toHaveLength(3);
    expect(row?.children[1]).toBe(screen.getByRole('link', { name: `コメントを見る 2件(${TARGET})` }));
    expect(row?.children[2]).toBe(screen.getByTestId('extra'));
  });

  it('draws only the like and the link without actions', () => {
    const { container } = inRouter(<CardReactions diary={listed()} onLikeChange={() => undefined} />);
    expect(container.querySelector('.card-reactions')?.children).toHaveLength(2);
  });
});
