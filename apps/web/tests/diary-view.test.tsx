import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Diary, ListedDiary } from '@diary/shared';
import { DiaryCard } from '../src/features/diary/DiaryCard.tsx';
import { DiaryView } from '../src/features/diary/DiaryView.tsx';
import { heartOf, me, tallyOf, mockFetch, renderRoutes } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

afterEach(() => {
  vi.unstubAllGlobals();
});

// 042: 日記1件の GET の応答は ListedDiary(件数と閲覧者の状態を持つ)。本人の日記は liked: false・canLike: false
const diary: ListedDiary = {
  draft: false, date: '2026-11-08',
  style: 'picture',
  body: 'いちぎょうめ\n<b>にぎょうめ</b>',
  weather: 'sunny',
  imageUrl: '/api/v1/users/alice/diaries/2026-11-08/image?v=1',
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
  favorite: false,
  tags: [],
  likeCount: 2,
  commentCount: 3,
  liked: false,
  canLike: false,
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
  const text: Diary = { draft: false, date: '2026-11-09', style: 'text', body: 'てきすと\n<b>x</b>', weather: 'rainy', imageUrl: null, author, favorite: false, tags: [] };
  const line: Diary = { draft: false, date: '2026-11-10', style: 'line', body: 'いちぎょう <b>x</b>', weather: 'cloudy', imageUrl: null, author, favorite: false, tags: [] };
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

// 013・042: 日付の画面。「みんなの日記」の欄は別のページになった(042 FR-017)。範囲・空の文言・失敗の確認は friends-page.test.tsx に移した(E2)
describe('DiaryView date screen (013, 042)', () => {
  const DAY = '2026-11-05';
  const notFound = { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } };
  const own: ListedDiary = { ...diary, date: DAY, body: 'じぶんの日記' };

  function renderDay(handle = 'alice', date = DAY) {
    return renderRoutes([{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }], [`/users/${handle}/diaries/${date}`]);
  }

  it('shows no みんなの日記 section and requests neither the feed, the likes, the comments nor the read mark (FR-017、FR-018)', async () => {
    const calls = mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: { status: 200, body: own } });
    renderDay();
    expect(await screen.findByText('じぶんの日記')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'みんなの日記' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'みんなの日記' })).toBeNull();
    expect(calls.map((c) => c.url)).toEqual([`/api/v1/users/alice/diaries/${DAY}`]);
  });

  // 042 FR-025: 自分の日記がない日は、書くリンクと「みんなの日記」のアイコンだけ(他の6つ・欄はない)
  it('offers to write and shows only the friends icon when your own diary is missing on a past date (US7-1、FR-011)', async () => {
    const calls = mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: notFound });
    const { container } = renderDay();
    const write = await screen.findByRole('link', { name: 'この日の日記を書く' });
    expect(write.getAttribute('href')).toBe(`/diaries/new?date=${DAY}`);
    const icons = container.querySelectorAll('.card-reactions .icon-link');
    expect(icons).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'みんなの日記を見る' }).getAttribute('href')).toBe(`/users/alice/diaries/${DAY}/friends`);
    expect(screen.queryByRole('alert')).toBeNull();
    for (const name of ['お気に入り', '編集する', '削除する', '共有する']) expect(screen.queryByRole(name === '編集する' ? 'link' : 'button', { name })).toBeNull();
    expect(screen.queryByRole('region', { name: 'みんなの日記' })).toBeNull();
    // みんなの日記があるかを確かめる要求は出さない(research.md §8)
    expect(calls.some((c) => c.url.includes('/feed'))).toBe(false);
  });

  it('shows the friends icon without the write link on a future date (FR-025)', async () => {
    const future = '2099-01-01';
    mockFetch({ [`/api/v1/users/alice/diaries/${future}`]: notFound });
    renderDay('alice', future);
    expect(await screen.findByRole('link', { name: 'みんなの日記を見る' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'この日の日記を書く' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the error and neither the write link nor the icon when your own diary fails with 500 (threat T10)', async () => {
    mockFetch({ [`/api/v1/users/alice/diaries/${DAY}`]: { status: 500, body: { type: 'internal', title: '内部エラー', status: 500 } } });
    const { container } = renderDay();
    expect((await screen.findByRole('alert')).textContent).toBe('内部エラー');
    expect(screen.queryByRole('link', { name: 'この日の日記を書く' })).toBeNull();
    expect(container.querySelector('.card-reactions')).toBeNull();
  });

  it('shows only the error, without any icon, on another user’s page when the diary is missing (US7、FR-021)', async () => {
    const calls = mockFetch({ [`/api/v1/users/bobby/diaries/${DAY}`]: notFound });
    const { container } = renderDay('bobby');
    expect((await screen.findByRole('alert')).textContent).toBe('見つかりません');
    expect(screen.queryByRole('link', { name: 'この日の日記を書く' })).toBeNull();
    expect(container.querySelector('.card-reactions')).toBeNull();
    expect(calls.some((c) => c.url.includes('/feed'))).toBe(false);
  });

  // 013 US3-5、FR-005、脅威 T3: フォロワーが本人の画面を開いても、本人のフォロー先は出ず、要求も送らない
  it('shows no section and sends no feed request on another user’s page', async () => {
    const other: ListedDiary = { ...own, author: { handle: 'bobby', nickname: 'ぼび', hasAvatar: false }, canLike: true };
    const calls = mockFetch({ [`/api/v1/users/bobby/diaries/${DAY}`]: { status: 200, body: other } });
    renderDay('bobby');
    expect(await screen.findByLabelText('文章')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'みんなの日記' })).toBeNull();
    expect(calls.some((c) => c.url.includes('/feed'))).toBe(false);
  });

  // レビュー必須1: 同じルートで handle・date が変わっても、前の画面の日記を自分の日記の位置に残さない
  it('does not keep a friend’s diary in your own diary slot after navigating back to your missing date', async () => {
    const friendDiary: ListedDiary = { ...own, body: 'ともだちの日記', author: { handle: 'carol', nickname: 'きゃろる', hasAvatar: false }, canLike: true };
    mockFetch({
      [`/api/v1/users/alice/diaries/${DAY}`]: notFound,
      [`/api/v1/users/carol/diaries/${DAY}`]: { status: 200, body: friendDiary },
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
    });
    const { container } = renderView('alice', '2026-11-01');
    expect(await screen.findByRole('link', { name: 'この日の日記を書く' })).toBeTruthy();
    expect(container.querySelector('.diary-actions')).toBeNull();
  });
});

// 042: 閲覧画面の列。本人の日記は7つ、他人の日記は2つ。欄はなく、「いいね」・コメント・既読の要求も出さない(FR-001・FR-017・FR-018・FR-024)
describe('DiaryView icon row (042)', () => {
  const PATH = '/api/v1/users/alice/diaries/2026-11-08';
  const other: ListedDiary = { ...diary, author: { handle: 'bobby', nickname: 'ぼび', hasAvatar: false }, canLike: true, liked: false, likeCount: 4, commentCount: 5 };
  const BOBBY = '/api/v1/users/bobby/diaries/2026-11-08';
  function renderView(handle: string) {
    return renderRoutes([{ path: '/users/:handle/diaries/:date', element: <DiaryView /> }], [`/users/${handle}/diaries/2026-11-08`]);
  }

  it('shows the 7 icons of your own diary in this order, with names that do not include the diary, and the counts of the response (US1-2、FR-001、FR-002)', async () => {
    const calls = mockFetch({ [PATH]: { status: 200, body: diary } });
    const { container } = renderView('alice');
    await screen.findByRole('button', { name: '共有する' });
    const row = container.querySelector('.card-reactions');
    const names = [...(row?.querySelectorAll('.icon-link:not(.like-count), .likers-link') ?? [])].map((e) => e.getAttribute('aria-label') ?? e.querySelector('.icon-link__name')?.textContent);
    // 044 FR-004〜FR-007 による仕様変更: 件数のリンク「いいねを見る N件」は、文字のリンク「いいねした人を見る N件」(1件以上、または「いいね」のページ)に置き換わった。
    // 付けられない日記の「♡ N」は操作できない表示(LikeCount)なので、操作できるものの並びからは外す
    expect(names).toEqual(['いいねした人を見る 2件', 'コメントを見る 3件', 'みんなの日記を見る', 'お気に入り', '編集する', '削除する', '共有する']);
    expect(screen.getByRole('link', { name: 'いいねした人を見る 2件' }).getAttribute('href')).toBe('/users/alice/diaries/2026-11-08/likes');
    expect(screen.getByRole('link', { name: 'コメントを見る 3件' }).getAttribute('href')).toBe('/users/alice/diaries/2026-11-08/comments');
    expect(screen.getByRole('link', { name: 'みんなの日記を見る' }).getAttribute('href')).toBe('/users/alice/diaries/2026-11-08/friends');
    // 本人の日記には「いいね」のボタンがない。今のページの印もない
    expect(screen.queryByRole('button', { name: /^いいね/ })).toBeNull();
    expect(row?.querySelector('[aria-current]')).toBeNull();
    // 欄はなく、反応・既読の要求も出さない
    expect(screen.queryByRole('heading', { name: /^(いいね|コメント)$/ })).toBeNull();
    expect(screen.queryByRole('region', { name: '反応' })).toBeNull();
    expect(calls.map((c) => c.url)).toEqual([PATH]);
  });

  it('shows only the like button, the likers link and the comment link on someone else’s diary, and no section (US6-1、SC-007)', async () => {
    const calls = mockFetch({ [BOBBY]: { status: 200, body: other } });
    const { container } = renderView('bobby');
    await screen.findByRole('button', { name: 'いいね 4件' });
    expect(container.querySelectorAll('.card-reactions .icon-link')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'いいねした人を見る 4件' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'コメントを見る 5件' })).toBeTruthy();
    for (const name of ['お気に入り', '編集する', '削除する', '共有する', 'みんなの日記を見る']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(calls.map((c) => c.url)).toEqual([BOBBY]);
  });

  it('toggles the like without leaving the screen and shows the count of the response (US6-2)', async () => {
    mockFetch({ [BOBBY]: { status: 200, body: other }, [`PUT ${BOBBY}/like`]: { status: 200, body: { liked: true, likeCount: 5 } } });
    const { router } = renderView('bobby');
    await userEvent.click(await screen.findByRole('button', { name: 'いいね 4件' }));
    const pressed = await screen.findByRole('button', { name: 'いいね 5件' });
    expect(pressed.getAttribute('aria-pressed')).toBe('true');
    expect(heartOf(pressed)).toBe('♥');
    expect(tallyOf(pressed)).toBe('5');
    // 044 FR-006: 件数が 1 以上のあいだ「いいねした人」が出る
    expect(screen.getByRole('link', { name: 'いいねした人を見る 5件' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/users/bobby/diaries/2026-11-08');
  });
});
