// 042: 「いいね」・コメントのページの共通の枠(contracts/ui.md「共通の枠」)
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ListedDiary } from '@diary/shared';
import { DiarySubpage } from '../src/features/diary/DiarySubpage.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { mockFetch, renderRoutes, signedIn } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DATE = '2026-12-05';
const FULL = formatJapaneseDate(DATE);
const listed = (handle: string, nickname: string, over: { date?: string } = {}): ListedDiary => ({
  draft: false, date: DATE,
  style: 'text',
  body: 'にっき',
  weather: 'sunny',
  imageUrl: null,
  author: { handle, nickname, hasAvatar: false },
  favorite: false,
  tags: [],
  likeCount: 2,
  commentCount: 3,
  liked: false,
  canLike: handle !== 'alice',
  ...over,
});
const NOT_FOUND = { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } };

function renderPage(kind: 'likes' | 'comments', path: string) {
  return renderRoutes(
    [
      {
        path: '/users/:handle/diaries/:date/likes',
        element: signedIn(<DiarySubpage kind={kind}>{({ diary }) => <p>中身 {diary.likeCount}</p>}</DiarySubpage>),
      },
      { path: '/users/:handle/diaries/:date/comments', element: signedIn(<DiarySubpage kind={kind}>{() => <p>中身</p>}</DiarySubpage>) },
      { path: '/calendar', element: <p>カレンダー</p> },
    ],
    [path],
  );
}

describe('DiarySubpage', () => {
  // 046 US1-1〜US1-3、FR-003: 本人・他人のどちらでも、見出しは固定の文言だけ
  it.each([
    ['likes', 'alice', 'いいね'],
    ['likes', 'bob', 'いいね'],
    ['comments', 'alice', 'コメント'],
    ['comments', 'bob', 'コメント'],
  ] as const)('shows only "%s" heading text on the %s page of %s diary (046)', async (kind, owner, text) => {
    mockFetch({ [`/api/v1/users/${owner}/diaries/${DATE}`]: { status: 200, body: listed(owner, 'ニックネーム') } });
    renderPage(kind, `/users/${owner}/diaries/${DATE}/${kind}`);
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading.textContent).toBe(text);
    expect(heading.textContent).not.toContain('ニックネーム');
    expect(heading.textContent).not.toContain(FULL);
    expect(heading.textContent).not.toContain('「');
  });

  it('shows a loading message, then the back link, the heading, the diary, the icons and the content for your own diary', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockFetch({ [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') } });
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof input === 'string' && input.includes('/diaries/')) await gate;
      return inner(input, init);
    });
    renderPage('likes', `/users/alice/diaries/${DATE}/likes`);
    expect(await screen.findByText('読み込んでいます')).toBeTruthy();
    release();
    // 046 FR-001・FR-003 による仕様変更: 見出しは日付・ニックネームを含まず「いいね」だけ
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('いいね');
    expect(screen.getByRole('link', { name: '日記に戻る' }).getAttribute('href')).toBe(`/users/alice/diaries/${DATE}`);
    expect(screen.getByText('中身 2')).toBeTruthy();
  });

  // 046 US3-1、US3-6、FR-011: 戻るリンクは、見える文字を持たない戻るアイコン。見出しより前にある
  it.each(['likes', 'comments'] as const)('shows the back link on the %s page as an icon without visible text, before the heading (046 US3-1, FR-011)', async (kind) => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') } });
    renderPage(kind, `/users/alice/diaries/${DATE}/${kind}`);
    const heading = await screen.findByRole('heading', { level: 1 });
    const link = screen.getByRole('link', { name: '日記に戻る' });
    expect(link.classList.contains('back-link')).toBe(true);
    expect(link.querySelector('svg')).not.toBeNull();
    expect(link.textContent).toBe('日記に戻る');
    expect(link.querySelector('.icon-link__name')?.textContent).toBe('日記に戻る');
    expect(link.compareDocumentPosition(heading)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  // 055 FR-001・FR-004: 戻るリンクと見出しは、同じ .back-link-heading の中(同じ行に並べる部品)にある
  it.each(['likes', 'comments'] as const)('puts the back link and the heading of the %s page in the same .back-link-heading (055 FR-001, FR-004)', async (kind) => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') } });
    renderPage(kind, `/users/alice/diaries/${DATE}/${kind}`);
    const heading = await screen.findByRole('heading', { level: 1 });
    const link = screen.getByRole('link', { name: '日記に戻る' });
    expect(link.closest('.back-link-heading')).not.toBeNull();
    expect(link.closest('.back-link-heading')).toBe(heading.parentElement);
  });

  // 043 FR-003: 戻るリンク → 見出し → 日記 → アイコンの列 → 中身
  it('puts the back link, the heading, the diary, the icons and the content in this order (043 FR-003)', async () => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') } });
    const { container } = renderPage('likes', `/users/alice/diaries/${DATE}/likes`);
    await screen.findByRole('heading', { level: 1 });
    const parts = [
      screen.getByRole('link', { name: '日記に戻る' }),
      screen.getByRole('heading', { level: 1 }),
      container.querySelector('.diary-page') as HTMLElement,
      container.querySelector('.card-reactions') as HTMLElement,
      screen.getByText('中身 2'),
    ];
    for (let i = 0; i < parts.length - 1; i++) {
      expect(parts[i]?.compareDocumentPosition(parts[i + 1] as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
    expect(container.querySelector('.diary-page')?.textContent).toContain('にっき');
  });

  // 043 US1-1〜US1-3: 閲覧画面と同じ内容
  it('shows the whole picture diary with its date, picture, weather, body and tags (US1-1, US1-2)', async () => {
    const picture = listed('alice', 'ありす', {});
    mockFetch({
      [`/api/v1/users/alice/diaries/${DATE}`]: {
        status: 200,
        body: { ...picture, style: 'picture', imageUrl: `/api/v1/users/alice/diaries/${DATE}/image?v=1`, body: 'ながい\nぶんしょう', tags: ['旅行', '家族'] },
      },
    });
    const { container } = renderPage('comments', `/users/alice/diaries/${DATE}/comments`);
    await screen.findByRole('heading', { level: 1 });
    const page = container.querySelector('.diary-page') as HTMLElement;
    expect(page.querySelector('h2')?.textContent).toBe(FULL);
    expect(within(page).getByRole('img', { name: `${FULL}の絵` })).toBeTruthy();
    expect(page.querySelector('.diary-page__weather')?.textContent).toContain('晴れ');
    expect(within(page).getByLabelText('文章').textContent).toBe('ながい\nぶんしょう');
    expect(within(within(page).getByRole('list', { name: 'タグ' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['#旅行', '#家族']);
  });

  it('shows a one line diary without a picture frame (US1-3)', async () => {
    mockFetch({
      [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: { ...listed('alice', 'ありす'), style: 'line', body: 'いちぎょう' } },
    });
    const { container } = renderPage('likes', `/users/alice/diaries/${DATE}/likes`);
    await screen.findByRole('heading', { level: 1 });
    expect(container.querySelector('.diary-page--line')).not.toBeNull();
    expect(container.querySelector('.diary-page__picture')).toBeNull();
    expect(container.querySelector('.diary-page img')).toBeNull();
  });

  // 043 M3: avatarVersion が DiaryCard に渡る
  it('passes avatarVersion to the diary card so the avatar URL has a numeric version', async () => {
    mockFetch({
      [`/api/v1/users/bob/diaries/${DATE}`]: { status: 200, body: { ...listed('bob', 'ボブ'), author: { handle: 'bob', nickname: 'ボブ', hasAvatar: true } } },
    });
    const { container } = renderPage('likes', `/users/bob/diaries/${DATE}/likes`);
    await screen.findByRole('heading', { level: 1 });
    expect(container.querySelector('.diary-page__author img')?.getAttribute('src')).toMatch(/^\/api\/v1\/users\/bob\/avatar\?v=\d+$/);
  });

  it('puts the 7 icons in order for your own diary, with names that do not include the diary, and marks the current page', async () => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') } });
    const { container } = renderPage('comments', `/users/alice/diaries/${DATE}/comments`);
    await screen.findByRole('heading', { level: 1 });
    const row = container.querySelector('.card-reactions');
    const names = [...(row?.querySelectorAll('.icon-link:not(.like-count), .likers-link') ?? [])].map((e) => e.getAttribute('aria-label') ?? e.querySelector('.icon-link__name')?.textContent);
    // 044 FR-004〜FR-007 による仕様変更: 件数のリンク「いいねを見る N件」は、文字のリンク「いいねした人を見る N件」(1件以上、または「いいね」のページ)に置き換わった。
    // 付けられない日記の「♡ N」は操作できない表示(LikeCount)なので、操作できるものの並びからは外す
    expect(names).toEqual(['いいねした人を見る 2件', 'コメントを見る 3件', 'みんなの日記を見る', 'お気に入り', '編集する', '削除する', '共有する']);
    expect(screen.getByRole('link', { name: 'コメントを見る 3件' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'いいねした人を見る 2件' }).hasAttribute('aria-current')).toBe(false);
  });

  // 043 US1-5、FR-007、脅威 T1: 日記の内容は文字として表示する
  it('shows markup in the body, tags and nickname as text and creates no elements', async () => {
    mockFetch({
      [`/api/v1/users/bob/diaries/${DATE}`]: {
        status: 200,
        body: { ...listed('bob', '<b>ボブ</b>'), body: '<script>alert(1)</script>', tags: ['<img src=x onerror=alert(1)>'] },
      },
    });
    const { container } = renderPage('likes', `/users/bob/diaries/${DATE}/likes`);
    await screen.findByRole('heading', { level: 1 });
    const page = container.querySelector('.diary-page') as HTMLElement;
    expect(within(page).getByLabelText('文章').textContent).toBe('<script>alert(1)</script>');
    expect(page.textContent).toContain('#<img src=x onerror=alert(1)>');
    expect(page.querySelector('.diary-page__nickname')?.textContent).toBe('<b>ボブ</b>');
    expect(page.querySelector('script, img[onerror], b')).toBeNull();
  });

  // 043 監査 L2: ページでお気に入りを押すと、日記の星が切り替わる
  it('toggles the favorite star on the diary when the favorite is pressed on the page', async () => {
    mockFetch({
      [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') },
      [`PUT /api/v1/me/diaries/${DATE}/favorite`]: { status: 200, body: { favorite: true } },
    });
    const { container } = renderPage('comments', `/users/alice/diaries/${DATE}/comments`);
    const toggle = await screen.findByRole('button', { name: 'お気に入り' });
    expect(container.querySelector('.diary-page')?.querySelector('[role="img"][aria-label="お気に入り"]')).toBeNull();
    await userEvent.click(toggle);
    await waitFor(() => {
      expect(container.querySelector('.diary-page [role="img"][aria-label="お気に入り"]')).not.toBeNull();
    });
    expect(screen.getByRole('button', { name: 'お気に入り' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows only the like button, the likers link and the comment link for someone else’s diary, with the nickname in the heading as text', async () => {
    mockFetch({ [`/api/v1/users/bob/diaries/${DATE}`]: { status: 200, body: listed('bob', '<b>ボブ</b>') } });
    const { container } = renderPage('likes', `/users/bob/diaries/${DATE}/likes`);
    const heading = await screen.findByRole('heading', { level: 1 });
    // 046 FR-001 による仕様変更: 見出しは「いいね」だけ。ニックネームを文字のまま描く確認(042)は、見出しの下の日記に移した
    expect(heading.textContent).toBe('いいね');
    expect(container.querySelector('.diary-page__nickname')?.textContent).toBe('<b>ボブ</b>');
    expect(container.querySelector('.diary-page b')).toBeNull();
    expect(screen.getByRole('button', { name: 'いいね 2件' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'いいねした人を見る 2件' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'コメントを見る 3件' })).toBeTruthy();
    for (const name of ['お気に入り', '編集する', '削除する', '共有する']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByRole('link', { name: /編集する|みんなの日記を見る/ })).toBeNull();
    expect(container.querySelectorAll('.card-reactions .icon-link')).toHaveLength(2);
  });

  it('uses the comments heading for the comments page', async () => {
    mockFetch({ [`/api/v1/users/bob/diaries/${DATE}`]: { status: 200, body: listed('bob', 'ボブ') } });
    renderPage('comments', `/users/bob/diaries/${DATE}/comments`);
    // 046 FR-002 による仕様変更: 見出しは「コメント」だけ
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('コメント');
    // 043 US3-1: 他人の日記のコメントのページにも日記が出る
    expect(document.querySelector('.diary-page')?.textContent).toContain('にっき');
    expect(document.querySelector('.diary-page__nickname')?.textContent).toBe('ボブ');
  });

  it.each([
    ['a 404', NOT_FOUND],
    ['a server error', { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } }],
  ])('shows only the error, without heading, icons or content, on %s', async (_name, reply) => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DATE}`]: reply });
    const { container } = renderPage('likes', `/users/alice/diaries/${DATE}/likes`);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByText('中身', { exact: false })).toBeNull();
    expect(screen.queryByRole('link', { name: '日記に戻る' })).toBeNull();
    expect(container.querySelector('.card-reactions')).toBeNull();
    // 043 FR-006: 日記の内容も出さない
    expect(container.querySelector('.diary-page')).toBeNull();
    expect(screen.queryByText('にっき')).toBeNull();
  });

  it('does not keep the previous diary when the handle or the date changes', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockFetch({
      [`/api/v1/users/bob/diaries/${DATE}`]: { status: 200, body: listed('bob', 'ボブ') },
      '/api/v1/users/carol/diaries/2026-12-06': { status: 200, body: listed('carol', 'キャロル', { date: '2026-12-06' }) },
    });
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof input === 'string' && input.includes('carol')) await gate;
      return inner(input, init);
    });
    const { router } = renderPage('likes', `/users/bob/diaries/${DATE}/likes`);
    // 046 FR-001 による仕様変更: 見出しにニックネームが入らないため、日記の欄のニックネームで入れ替わりを確かめる
    await waitFor(() => {
      expect(document.querySelector('.diary-page__nickname')?.textContent).toBe('ボブ');
    });
    await router.navigate('/users/carol/diaries/2026-12-06/likes');
    expect(await screen.findByText('読み込んでいます')).toBeTruthy();
    expect(document.querySelector('.diary-page__nickname')).toBeNull();
    release();
    await waitFor(() => {
      expect(document.querySelector('.diary-page__nickname')?.textContent).toBe('キャロル');
    });
  });

  it('goes to the calendar with replace after deleting from the page', async () => {
    mockFetch({
      [`/api/v1/users/alice/diaries/${DATE}`]: { status: 200, body: listed('alice', 'ありす') },
      [`DELETE /api/v1/me/diaries/${DATE}`]: { status: 204 },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { router } = renderPage('likes', `/users/alice/diaries/${DATE}/likes`);
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    expect(await screen.findByText('カレンダー')).toBeTruthy();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/calendar');
    });
    expect(router.state.historyAction).toBe('REPLACE');
  });
});
