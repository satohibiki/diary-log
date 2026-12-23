import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Diary } from '@diary/shared';
import { DiaryCard, DiaryView } from '../src/features/diary/DiaryView.tsx';
import { NETWORK_ERROR_TITLE } from '../src/lib/api-client.ts';
import { me, mockFetch, renderRoutes } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const diary: Diary = {
  date: '2026-11-08',
  style: 'picture',
  body: 'いちぎょうめ\n<b>にぎょうめ</b>',
  weather: 'sunny',
  imageUrl: '/api/v1/users/alice/diaries/2026-11-08/image?v=1',
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
  favorite: false,
  tags: [],
};

describe('DiaryCard', () => {
  it('shows the diary as a diary page with the year outside and the day inside', () => {
    const { container } = render(<DiaryCard diary={diary} avatarVersion={1} />);
    const page = container.querySelector('article.diary-page');
    expect(page).not.toBeNull();
    const sheet = page?.querySelector('.diary-page__sheet');
    expect(sheet?.textContent).not.toContain('2026年');
    expect(page?.textContent).toContain('2026年11月8日(日)');
    expect(page?.querySelector('.diary-page__day')?.textContent).toBe('11月 8日(日)');
    expect(page?.textContent).toContain('ありす');
  });

  it('shows the weather with a heading in the weather field and hides the icon from screen readers', () => {
    const { container } = render(<DiaryCard diary={diary} avatarVersion={1} />);
    const weather = container.querySelector('.diary-page__weather');
    expect(weather?.textContent).toContain('天気');
    expect(weather?.textContent).toContain('晴れ');
    expect(weather?.querySelector('[aria-hidden="true"]')?.textContent).toBe('☀');
  });

  it('shows the body as plain text on ruled lines, keeping line breaks', () => {
    const { container } = render(<DiaryCard diary={diary} avatarVersion={1} />);
    const body = screen.getByLabelText('文章');
    expect(body.tagName).toBe('P');
    expect(body.classList.contains('ruled-text')).toBe(true);
    expect(container.querySelector('.diary-page__body')?.contains(body)).toBe(true);
    expect(body.textContent).toBe('いちぎょうめ\n<b>にぎょうめ</b>');
    expect(body.querySelector('b')).toBeNull();
  });

  it('puts the picture in the picture frame with a descriptive alt text', () => {
    const { container } = render(<DiaryCard diary={diary} avatarVersion={1} />);
    const img = screen.getByRole('img', { name: '2026年11月8日(日)の絵' });
    expect(container.querySelector('.diary-page__picture')?.contains(img)).toBe(true);
  });
});

// 022: DiaryCard にタグを出し、他人の日記ではタグを変える操作を出さない
describe('DiaryCard tags', () => {
  it('shows the tags under the body (US1-10)', () => {
    render(
      <MemoryRouter>
        <DiaryCard diary={{ ...diary, tags: ['旅行', '家族'] }} avatarVersion={1} />
      </MemoryRouter>,
    );
    const list = screen.getByRole('list', { name: 'タグ' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['#旅行', '#家族']);
  });

  it('shows no tag list for a diary without tags', () => {
    render(
      <MemoryRouter>
        <DiaryCard diary={diary} avatarVersion={1} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('list', { name: 'タグ' })).toBeNull();
  });

  it('shows the tags of another user’s diary without any way to change them (US1-10, US5-6)', async () => {
    const other: Diary = { ...diary, author: { handle: 'bobby', nickname: 'ぼび', hasAvatar: false }, tags: ['旅行'] };
    mockFetch({ '/api/v1/users/bobby/diaries/2026-11-08': { status: 200, body: other } });
    renderRoutes([{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }], ['/users/bobby/diaries/2026-11-08']);
    expect(await screen.findByRole('list', { name: 'タグ' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: '編集する' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: /を外す/ })).toBeNull();
  });
});

// 008: スタイルごとの表示(contracts/editor-ui.md §4、FR-011、FR-017)
describe('DiaryCard styles', () => {
  const author = diary.author;
  const text: Diary = { date: '2026-11-09', style: 'text', body: 'てきすと\n<b>x</b>', weather: 'rainy', imageUrl: null, author, favorite: false, tags: [] };
  const line: Diary = { date: '2026-11-10', style: 'line', body: 'いちぎょう <b>x</b>', weather: 'cloudy', imageUrl: null, author, favorite: false, tags: [] };
  const lineNoWeather: Diary = { ...line, weather: null };

  it('keeps the picture diary as before', () => {
    const { container } = render(<DiaryCard diary={diary} avatarVersion={1} />);
    expect(container.querySelector('figure.diary-page__picture img')).not.toBeNull();
  });

  it('shows a text diary without a picture frame, with the date, weather and ruled body', () => {
    const { container } = render(<DiaryCard diary={text} avatarVersion={1} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('figure')).toBeNull();
    expect(container.querySelector('.diary-page__day')?.textContent).toBe('11月 9日(月)');
    expect(container.querySelector('.diary-page__weather')?.textContent).toContain('雨');
    const body = screen.getByLabelText('文章');
    expect(body.classList.contains('ruled-text')).toBe(true);
    expect(body.textContent).toBe('てきすと\n<b>x</b>');
    expect(body.querySelector('b')).toBeNull();
  });

  it('shows a one line diary with the weather when it has one', () => {
    const { container } = render(<DiaryCard diary={line} avatarVersion={1} />);
    expect(container.querySelector('article.diary-page--line')).not.toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.diary-page__weather')?.textContent).toContain('くもり');
    expect(container.querySelector('.diary-page__weather [aria-hidden="true"]')?.textContent).toBe('☁');
    const body = screen.getByLabelText('文章');
    expect(body.textContent).toBe('いちぎょう <b>x</b>');
    expect(body.querySelector('b')).toBeNull();
  });

  it('leaves the weather empty but keeps its heading for a one line diary without weather', () => {
    const { container } = render(<DiaryCard diary={lineNoWeather} avatarVersion={1} />);
    const weather = container.querySelector('.diary-page__weather');
    expect(weather?.textContent.trim()).toBe('天気');
    expect(weather?.querySelector('[aria-hidden="true"]')).toBeNull();
  });
});

// 006: 共有の操作は自分の絵日記の閲覧画面にだけ置く(FR-002、FR-003)
describe('DiaryView share button', () => {
  function renderView(handle: string) {
    return renderRoutes([{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }], [`/users/${handle}/diaries/2026-11-08`]);
  }

  it('shows "共有する" next to edit and delete on your own diary and opens the share dialog', async () => {
    mockFetch({
      '/api/v1/users/alice/diaries/2026-11-08': { status: 200, body: diary },
      '/api/v1/feed?date=2026-11-08': { status: 200, body: { items: [], nextCursor: null } },
    });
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

  // 008 US4: 画像のない日記も、自分の日記なら共有できる(FR-018)
  it.each(['text', 'line'] as const)('shows "共有する" on your own %s diary', async (style) => {
    const own: Diary = { ...diary, style, weather: 'cloudy', imageUrl: null };
    mockFetch({
      '/api/v1/users/alice/diaries/2026-11-08': { status: 200, body: own },
      '/api/v1/feed?date=2026-11-08': { status: 200, body: { items: [], nextCursor: null } },
    });
    renderView('alice');
    await userEvent.click(await screen.findByRole('button', { name: '共有する' }));
    expect(screen.getByRole('dialog', { name: '絵日記を共有する' })).toBeTruthy();
  });
});

// 010: お気に入り(contracts/ui.md の DiaryActions・FavoriteStar。032 で FavoriteToggle から置き換え)
describe('DiaryView favorite', () => {
  function renderView(handle: string) {
    return renderRoutes([{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }], [`/users/${handle}/diaries/2026-11-08`]);
  }

  it('shows the toggle on your own diary, and the star appears after a successful press', async () => {
    mockFetch({
      '/api/v1/users/alice/diaries/2026-11-08': { status: 200, body: diary },
      '/api/v1/feed?date=2026-11-08': { status: 200, body: { items: [], nextCursor: null } },
      'PUT /api/v1/me/diaries/2026-11-08/favorite': { status: 200, body: { favorite: true } },
    });
    renderView('alice');
    const toggle = await screen.findByRole('button', { name: 'お気に入り' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('img', { name: 'お気に入り' })).toBeNull();
    await userEvent.click(toggle);
    expect((await screen.findByRole('button', { name: 'お気に入り' })).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('img', { name: 'お気に入り' }).textContent).toBe('★');
  });

  it('shows no toggle but the star on a followed user’s favorite diary (US1-6)', async () => {
    const other: Diary = { ...diary, author: { handle: 'bobby', nickname: 'ぼび', hasAvatar: false }, favorite: true };
    mockFetch({ '/api/v1/users/bobby/diaries/2026-11-08': { status: 200, body: other } });
    renderView('bobby');
    expect(await screen.findByLabelText('文章')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'お気に入り' })).toBeNull();
    expect(screen.getByRole('img', { name: 'お気に入り' })).toBeTruthy();
  });

  it('shows the follower notice on your own diary only while public (US1-8)', async () => {
    const note = '公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。';
    mockFetch({
      '/api/v1/users/alice/diaries/2026-11-08': { status: 200, body: diary },
      '/api/v1/feed?date=2026-11-08': { status: 200, body: { items: [], nextCursor: null } },
    });
    const { unmount } = renderView('alice');
    await screen.findByRole('button', { name: 'お気に入り' });
    expect(screen.queryByText(note)).toBeNull();
    unmount();
    const original = me.visibility;
    me.visibility = 'public';
    try {
      renderView('alice');
      await screen.findByRole('button', { name: 'お気に入り' });
      expect(screen.getByText(note)).toBeTruthy();
    } finally {
      me.visibility = original;
    }
  });
});

// 013: 日付の画面(自分の日記の閲覧画面)の「みんなの日記」
describe('DiaryView friends diaries (013)', () => {
  const DAY = '2026-11-05';
  const friend = { handle: 'carol', nickname: 'きゃろる', hasAvatar: false };
  const listedDiary = (body: string, handle = 'carol', nickname = 'きゃろる') => ({
    ...diary,
    date: DAY,
    body,
    author: { ...friend, handle, nickname },
    imageUrl: `/img/${handle}`,
    liked: false,
    canLike: true,
    likeCount: 0,
    commentCount: 0,
  });
  const notFound = { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } };
  const own: Diary = { ...diary, date: DAY, body: 'じぶんの日記' };

  function renderDay(handle = 'alice', date = DAY) {
    return renderRoutes([{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }], [`/users/${handle}/diaries/${date}`]);
  }

  it('shows the section after your own diary with each friend’s diary, like button and link (US1-1、US1-2、US1-3)', async () => {
    const calls = mockFetch({
      [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: own },
      [`/api/v1/feed?date=${DAY}`]: {
        status: 200,
        body: { items: [listedDiary('きゃろるの日記'), listedDiary('あんの日記', 'ann', 'あん')], nextCursor: null },
      },
    });
    renderDay();
    const heading = await screen.findByRole('heading', { level: 2, name: 'みんなの日記' });
    expect(calls.some((c) => c.url === `/api/v1/feed?date=${DAY}`)).toBe(true);
    // 自分の日記の後ろに置く
    const ownText = screen.getByText('じぶんの日記');
    expect(ownText.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const section = heading.closest('section') as HTMLElement;
    expect(await within(section).findByText('きゃろるの日記')).toBeTruthy();
    expect(within(section).getByText('あんの日記')).toBeTruthy();
    expect(within(section).getAllByText('きゃろる')).not.toHaveLength(0);
    expect(within(section).getByRole('button', { name: /^いいね \d+件\(きゃろるさんの/ })).toBeTruthy();
    const open = within(section).getByRole('link', { name: /^コメントを見る 0件\(きゃろるさんの/ });
    // 042 FR-009 による仕様変更: コメントのリンクの移動先はコメントのページ
    expect(open.getAttribute('href')).toBe(`/users/carol/diaries/${DAY}/comments`);
    expect(within(section).queryByText('この日記を開く')).toBeNull();
  });

  it('says there are none when the list is empty (US1-4、FR-016)', async () => {
    mockFetch({
      [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: own },
      [`/api/v1/feed?date=${DAY}`]: { status: 200, body: { items: [], nextCursor: null } },
    });
    renderDay();
    expect(await screen.findByText('この日のみんなの日記はありません。')).toBeTruthy();
  });

  it('offers to write instead of an error when your own diary is missing on a past date (US1-5、US1-6、FR-011)', async () => {
    mockFetch({
      [`/api/v1/users/alice/diaries/${DAY}`]: notFound,
      [`/api/v1/feed?date=${DAY}`]: { status: 200, body: { items: [listedDiary('きゃろるの日記')], nextCursor: null } },
    });
    renderDay();
    const write = await screen.findByRole('link', { name: 'この日の日記を書く' });
    expect(write.getAttribute('href')).toBe(`/diaries/new?date=${DAY}`);
    expect(await screen.findByText('きゃろるの日記')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: '共有する' })).toBeNull();
  });

  it('keeps the error and does not offer to write on a future date', async () => {
    const future = '2099-01-01';
    mockFetch({
      [`/api/v1/users/alice/diaries/${future}`]: notFound,
      [`/api/v1/feed?date=${future}`]: { status: 200, body: { items: [], nextCursor: null } },
    });
    renderDay('alice', future);
    expect((await screen.findByRole('alert')).textContent).toBe('見つかりません');
    expect(screen.queryByRole('link', { name: 'この日の日記を書く' })).toBeNull();
  });

  it('shows the error and not the write link when your own diary fails with 500 (threat T10)', async () => {
    mockFetch({
      [`/api/v1/users/alice/diaries/${DAY}`]: { status: 500, body: { type: 'internal', title: '内部エラー', status: 500 } },
      [`/api/v1/feed?date=${DAY}`]: { status: 200, body: { items: [], nextCursor: null } },
    });
    renderDay();
    expect((await screen.findByRole('alert')).textContent).toBe('内部エラー');
    expect(screen.queryByRole('link', { name: 'この日の日記を書く' })).toBeNull();
  });

  it('keeps the plain error on another user’s page when the diary is missing', async () => {
    mockFetch({ [`/api/v1/users/bobby/diaries/${DAY}`]: notFound });
    renderDay('bobby');
    expect((await screen.findByRole('alert')).textContent).toBe('見つかりません');
    expect(screen.queryByRole('link', { name: 'この日の日記を書く' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'みんなの日記' })).toBeNull();
  });

  // US3-5、FR-005、脅威 T3: フォロワー(H)が本人(B)の画面を開いても、本人のフォロー先は出ず、要求も送らない
  it('shows no section and sends no feed request on another user’s page', async () => {
    const other: Diary = { ...diary, date: DAY, author: { handle: 'bobby', nickname: 'ぼび', hasAvatar: false } };
    const calls = mockFetch({ [`/api/v1/users/bobby/diaries/${DAY}`]: { status: 200, body: other } });
    renderDay('bobby');
    expect(await screen.findByLabelText('文章')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'みんなの日記' })).toBeNull();
    expect(calls.some((c) => c.url.includes('/feed'))).toBe(false);
  });

  // US4-1、US4-3、FR-016、FR-017: 「みんなの日記」だけが失敗しても、自分の日記は表示したまま、欄にエラーを出す
  it.each([
    ['500', { status: 500, body: { type: 'internal', title: 'サーバーでエラーが発生しました', status: 500 } }, 'サーバーでエラーが発生しました'],
    ['offline', undefined, NETWORK_ERROR_TITLE],
  ])('keeps your diary and shows the error in the section when only the list fails (%s)', async (_name, feedReply, message) => {
    mockFetch({
      [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: own },
      ...(feedReply ? { [`/api/v1/feed?date=${DAY}`]: feedReply } : {}),
    });
    renderDay();
    const heading = await screen.findByRole('heading', { level: 2, name: 'みんなの日記' });
    const section = heading.closest('section') as HTMLElement;
    expect((await within(section).findByRole('alert')).textContent).toBe(message);
    expect(screen.getByText('じぶんの日記')).toBeTruthy();
    expect(screen.queryByText('この日のみんなの日記はありません。')).toBeNull();
  });

  // レビュー必須1: 同じルートで handle・date が変わっても、前の画面の日記を自分の日記の位置に残さない
  it('does not keep a friend’s diary in your own diary slot after navigating back to your missing date', async () => {
    const friendDiary: Diary = { ...diary, date: DAY, body: 'ともだちの日記', author: { handle: 'carol', nickname: 'きゃろる', hasAvatar: false } };
    mockFetch({
      [`/api/v1/users/alice/diaries/${DAY}`]: notFound,
      [`/api/v1/users/carol/diaries/${DAY}`]: { status: 200, body: friendDiary },
      [`/api/v1/feed?date=${DAY}`]: { status: 200, body: { items: [], nextCursor: null } },
    });
    const { router } = renderDay();
    expect(await screen.findByRole('link', { name: 'この日の日記を書く' })).toBeTruthy();
    await router.navigate(`/users/carol/diaries/${DAY}`);
    expect(await screen.findByText('ともだちの日記')).toBeTruthy();
    await router.navigate(-1);
    expect(await screen.findByRole('link', { name: 'この日の日記を書く' })).toBeTruthy();
    expect(screen.queryByText('ともだちの日記')).toBeNull();
  });
});

// 021: 日記の見出しの書き手のアイコン(contracts/ui.md「DiaryCard」「番号の採り方」)
describe('DiaryCard author icon (021)', () => {
  const withAvatar: Diary = { ...diary, author: { ...diary.author, hasAvatar: true } };
  const headingOf = (container: HTMLElement) => container.querySelector('header.diary-page__heading') as HTMLElement;
  const tags = (el: Element | null | undefined) => [...(el?.children ?? [])].map((c) => c.tagName.toLowerCase());

  it('puts the icon between the date and the nickname, without the ID (US1-1、US1-2、FR-001)', () => {
    const { container } = render(<DiaryCard diary={withAvatar} avatarVersion={7} />);
    const heading = headingOf(container);
    expect(tags(heading)).toEqual(['h2', 'p']);
    const author = heading.querySelector('p.diary-page__author');
    expect(tags(author)).toEqual(['img', 'span']);
    expect(author?.querySelector('img')?.getAttribute('src')).toBe('/api/v1/users/alice/avatar?v=7');
    expect(author?.querySelector('span.diary-page__nickname')?.textContent).toBe('ありす');
    expect(heading.textContent).toBe('2026年11月8日(日)ありす');
  });

  it('keeps the favorite star before the icon (US1-3)', () => {
    const { container } = render(<DiaryCard diary={{ ...withAvatar, favorite: true }} avatarVersion={7} />);
    expect(tags(headingOf(container))).toEqual(['h2', 'span', 'p']);
    expect(headingOf(container).querySelector('p.diary-page__author img')).not.toBeNull();
  });

  it('shows the default icon for an author without an avatar (US1-6)', () => {
    const { container } = render(<DiaryCard diary={diary} avatarVersion={7} />);
    expect(tags(headingOf(container).querySelector('p.diary-page__author'))).toEqual(['svg', 'span']);
    expect(headingOf(container).querySelector('img')).toBeNull();
  });

  it('shows a nickname with markup as text (T6)', () => {
    const nickname = '<script>alert(1)</script>';
    const { container } = render(<DiaryCard diary={{ ...diary, author: { ...diary.author, nickname } }} avatarVersion={7} />);
    expect(headingOf(container).querySelector('.diary-page__nickname')?.textContent).toBe(nickname);
    expect(container.querySelector('script')).toBeNull();
  });

  it('adds nothing about the icon to what the heading reads out (FR-008)', () => {
    const { container } = render(<DiaryCard diary={withAvatar} avatarVersion={7} />);
    expect(within(headingOf(container)).queryByRole('img')).toBeNull();
  });
});

describe('DiaryView author icon (021)', () => {
  const author = (handle: string) => ({ handle, nickname: handle, hasAvatar: true });
  const viewOf = (handle: string, date: string): Diary => ({ ...diary, date, body: `${handle}の${date}`, author: author(handle) });
  const iconSrc = (container: HTMLElement) => container.querySelector('.diary-page__author img')?.getAttribute('src') ?? '';

  it('takes a new version every time the diary is loaded again (FR-010)', async () => {
    mockFetch({
      '/api/v1/users/bobby/diaries/2026-11-08': { status: 200, body: viewOf('bobby', '2026-11-08') },
      '/api/v1/users/bobby/diaries/2026-11-07': { status: 200, body: viewOf('bobby', '2026-11-07') },
    });
    const { router, container } = renderRoutes(
      [{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }],
      ['/users/bobby/diaries/2026-11-08'],
    );
    await screen.findByText('bobbyの2026-11-08');
    const first = iconSrc(container);
    expect(first).toMatch(/^\/api\/v1\/users\/bobby\/avatar\?v=\d+$/);
    await router.navigate('/users/bobby/diaries/2026-11-07');
    await screen.findByText('bobbyの2026-11-07');
    expect(iconSrc(container)).toMatch(/^\/api\/v1\/users\/bobby\/avatar\?v=\d+$/);
    expect(iconSrc(container)).not.toBe(first);
  });

  it('keeps the same version while the favorite is toggled', async () => {
    mockFetch({
      '/api/v1/users/alice/diaries/2026-11-08': { status: 200, body: viewOf('alice', '2026-11-08') },
      '/api/v1/feed?date=2026-11-08': { status: 200, body: { items: [], nextCursor: null } },
      'PUT /api/v1/me/diaries/2026-11-08/favorite': { status: 200, body: { favorite: true } },
    });
    const { container } = renderRoutes(
      [{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }],
      ['/users/alice/diaries/2026-11-08'],
    );
    await screen.findByText('aliceの2026-11-08');
    const first = iconSrc(container);
    expect(first).not.toBe('');
    await userEvent.click(screen.getByRole('button', { name: 'お気に入り' }));
    await screen.findByRole('img', { name: 'お気に入り' });
    expect(iconSrc(container)).toBe(first);
  });

  it('shows the icons in the friends diaries of the day (FR-002)', async () => {
    const friend = { ...viewOf('carol', '2026-11-05'), imageUrl: null, style: 'text', liked: false, canLike: true, likeCount: 0, commentCount: 0 };
    mockFetch({
      '/api/v1/users/alice/diaries/2026-11-05': { status: 200, body: viewOf('alice', '2026-11-05') },
      '/api/v1/feed?date=2026-11-05': { status: 200, body: { items: [friend], nextCursor: null } },
    });
    renderRoutes([{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }], ['/users/alice/diaries/2026-11-05']);
    const section = (await screen.findByRole('heading', { level: 2, name: 'みんなの日記' })).closest('section') as HTMLElement;
    await within(section).findByText('carolの2026-11-05');
    expect(iconSrc(section)).toMatch(/^\/api\/v1\/users\/carol\/avatar\?v=\d+$/);
  });
});

// 021 US2: 開き直すと、読み込んだときの登録の状態と新しい番号で表示する(FR-010)
describe('DiaryView author icon after the avatar changed (021)', () => {
  const PATH = '/api/v1/users/bobby/diaries/2026-11-08';
  const reply = (hasAvatar: boolean) => ({ status: 200, body: { ...diary, author: { handle: 'bobby', nickname: 'ぼび', hasAvatar } } });

  async function openTwice(second: boolean) {
    let calls = 0;
    mockFetch({ [PATH]: () => reply(++calls === 1 ? true : second) });
    const { router, container } = renderRoutes(
      [
        { path: '/users/:handle/diaries/:date', element: <DiaryView /> },
        { path: '/other', element: <p>べつの画面</p> },
      ],
      ['/users/bobby/diaries/2026-11-08'],
    );
    await screen.findByText('ぼび');
    const first = container.querySelector('.diary-page__author img')?.getAttribute('src');
    await router.navigate('/other');
    await screen.findByText('べつの画面');
    await router.navigate(-1);
    await screen.findByText('ぼび');
    return { container, first };
  }

  it('shows the default icon after the avatar was deleted (US2-3)', async () => {
    const { container, first } = await openTwice(false);
    expect(first).toBeTruthy();
    expect(container.querySelector('.diary-page__author svg.avatar--default')).not.toBeNull();
    expect(container.querySelector('.diary-page__author img')).toBeNull();
  });

  it('uses another URL after the avatar was changed (US2-2)', async () => {
    const { container, first } = await openTwice(true);
    const second = container.querySelector('.diary-page__author img')?.getAttribute('src');
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
  });
});

// 032 US3: 操作をアイコンにしても、編集・削除・共有・お気に入りの振る舞いは変わらない。
// 032 の変更の前に振る舞いを固定する回帰テスト(今のコードで通る。名前と役割で探す)
describe('DiaryView actions behavior (032 US3)', () => {
  const DAY_PATH = '/api/v1/users/alice/diaries/2026-11-08';
  const base = {
    [DAY_PATH]: { status: 200, body: diary },
    '/api/v1/feed?date=2026-11-08': { status: 200, body: { items: [], nextCursor: null } },
  };
  function renderView() {
    return renderRoutes(
      [
        { path: '/users/:handle/diaries/:date', element: <DiaryView /> },
        { path: '/calendar', element: <p>カレンダーの画面</p> },
      ],
      ['/users/alice/diaries/2026-11-08'],
    );
  }

  it('links 編集する to the edit screen (US3-5)', async () => {
    mockFetch(base);
    renderView();
    const edit = await screen.findByRole('link', { name: '編集する' });
    expect(edit.getAttribute('href')).toBe('/diaries/2026-11-08/edit');
  });

  it('asks before deleting and sends nothing when refused (US3-6)', async () => {
    const calls = mockFetch(base);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderView();
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0])).toContain('削除すると元に戻せません');
    expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(false);
    confirm.mockRestore();
  });

  it('deletes after confirmation, is disabled while sending and moves to the calendar (US3-6)', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = mockFetch({
      ...base,
      'DELETE /api/v1/me/diaries/2026-11-08': () => ({ status: 204 }),
    });
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE') await gate;
      return inner(input, init);
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderView();
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '削除する' }).disabled).toBe(true);
    release();
    expect(await screen.findByText('カレンダーの画面')).toBeTruthy();
    expect(calls.filter((c) => c.init?.method === 'DELETE')).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it('stays on the screen and shows an alert when deleting fails (US3-6)', async () => {
    mockFetch({
      ...base,
      'DELETE /api/v1/me/diaries/2026-11-08': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderView();
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    // 反応の欄(未定義の取得)の通知も出るため、削除の失敗の通知があることだけを確かめる
    await waitFor(() => {
      expect(screen.getAllByRole('alert').some((a) => a.textContent.includes('サーバーでエラーが発生しました'))).toBe(true);
    });
    expect(screen.getByRole('button', { name: '削除する' })).toBeTruthy();
    vi.restoreAllMocks();
  });

  it('returns the focus to 共有する when the dialog is closed (US3-7)', async () => {
    mockFetch(base);
    renderView();
    const share = await screen.findByRole('button', { name: '共有する' });
    await userEvent.click(share);
    const dialog = screen.getByRole('dialog', { name: '絵日記を共有する' });
    await userEvent.click(within(dialog).getByRole('button', { name: /^(やめる|閉じる)$/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '共有する' }));
  });

  it('disables only the favorite button while sending, then restores the focus (US3-1、US3-3)', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockFetch({ ...base, 'PUT /api/v1/me/diaries/2026-11-08/favorite': { status: 200, body: { favorite: true } } });
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') await gate;
      return inner(input, init);
    });
    renderView();
    await userEvent.click(await screen.findByRole('button', { name: 'お気に入り' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'お気に入り' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '削除する' }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '共有する' }).disabled).toBe(false);
    release();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'お気に入り' }).getAttribute('aria-pressed')).toBe('true');
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'お気に入り' }));
  });
});

// 032 US1: 4つの操作を、文字なしのアイコンで、日記のページの下に1つの列として並べる
describe('DiaryView actions row (032 US1)', () => {
  function renderView(handle: string, date = '2026-11-08') {
    return renderRoutes([{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }], [`/users/${handle}/diaries/${date}`]);
  }
  const own = (extra: Partial<Diary> = {}) => ({
    '/api/v1/users/alice/diaries/2026-11-08': { status: 200, body: { ...diary, ...extra } },
    '/api/v1/feed?date=2026-11-08': { status: 200, body: { items: [], nextCursor: null } },
  });
  const NAMES = ['お気に入り', '編集する', '削除する', '共有する'];

  it('shows exactly the four actions in order: favorite, edit, delete, share (US1-1、FR-001)', async () => {
    mockFetch(own());
    const { container } = renderView('alice');
    await screen.findByRole('button', { name: '共有する' });
    const row = container.querySelector<HTMLElement>('.diary-actions__row');
    expect(row).not.toBeNull();
    const items = [...(row as HTMLElement).querySelectorAll('button, a')];
    expect(items.map((el) => [el.getAttribute('href') === null ? 'button' : 'link', el.textContent])).toEqual([
      ['button', 'お気に入り'],
      ['link', '編集する'],
      ['button', '削除する'],
      ['button', '共有する'],
    ]);
  });

  it('draws each as an icon with a hidden svg and a text name, without title or aria-label (FR-002、FR-003、FR-008)', async () => {
    mockFetch(own());
    renderView('alice');
    await screen.findByRole('button', { name: '共有する' });
    for (const name of NAMES) {
      const el = screen.getByRole(name === '編集する' ? 'link' : 'button', { name });
      expect(el.classList.contains('icon-link')).toBe(true);
      const svg = el.querySelector('svg');
      expect(svg?.getAttribute('aria-hidden')).toBe('true');
      expect(svg?.getAttribute('focusable')).toBe('false');
      expect(el.querySelector('.icon-link__name')?.textContent).toBe(name);
      expect(el.hasAttribute('title')).toBe(false);
      expect(el.hasAttribute('aria-label')).toBe(false);
    }
  });

  it('makes the edit link an icon link, not a text link (FR-004)', async () => {
    mockFetch(own());
    renderView('alice');
    const edit = await screen.findByRole('link', { name: '編集する' });
    expect(edit.className).toBe('icon-link');
  });

  it.each([
    ['line', { style: 'line' as const, imageUrl: null, weather: null }],
    ['text', { style: 'text' as const, imageUrl: null, weather: 'cloudy' as const }],
  ])('shows the same four actions on a %s diary (US1-8)', async (_style, extra) => {
    mockFetch(own(extra));
    const { container } = renderView('alice');
    await screen.findByRole('button', { name: '共有する' });
    const row = container.querySelector<HTMLElement>('.diary-actions__row');
    expect(row?.querySelectorAll('button, a')).toHaveLength(4);
  });

  it('shows none of the actions on another user’s diary (US1-7、FR-013、SC-005)', async () => {
    const other: Diary = { ...diary, author: { handle: 'bobby', nickname: 'ぼび', hasAvatar: false } };
    mockFetch({ '/api/v1/users/bobby/diaries/2026-11-08': { status: 200, body: other } });
    const { container } = renderView('bobby');
    expect(await screen.findByLabelText('文章')).toBeTruthy();
    for (const name of NAMES) {
      expect(screen.queryByRole('button', { name })).toBeNull();
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(container.querySelector('.diary-actions')).toBeNull();
  });

  it('shows no actions when your own diary is missing and offers to write instead (FR-013、FR-015)', async () => {
    mockFetch({
      '/api/v1/users/alice/diaries/2026-11-01': { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } },
      '/api/v1/feed?date=2026-11-01': { status: 200, body: { items: [], nextCursor: null } },
    });
    const { container } = renderView('alice', '2026-11-01');
    expect(await screen.findByRole('link', { name: 'この日の日記を書く' })).toBeTruthy();
    expect(container.querySelector('.diary-actions')).toBeNull();
  });
});
