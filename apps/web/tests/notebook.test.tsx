import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserPage } from '../src/features/social/UserPage.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { me, mockFetch, renderRoutes, signedIn } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const author = { handle: 'carol', nickname: 'きゃろる', hasAvatar: false };
const item = (date: string, body: string, extra: Record<string, unknown> = {}) => ({
  date,
  style: 'text',
  body,
  weather: 'sunny',
  imageUrl: null,
  author,
  favorite: false,
  tags: [],
  liked: false,
  canLike: true,
  likeCount: 0,
  commentCount: 0,
  ...extra,
});
// 027 contracts/api.md: 応答に latestDate が加わった。省くと items の最後(最新)の日付。期待値の変更ではなく応答の型への追従
const slice = (items: unknown[], hasOlder = false, hasNewer = false, latestDate?: string | null) => ({
  status: 200,
  body: { items, hasOlder, hasNewer, latestDate: latestDate === undefined ? ((items.at(-1) as { date?: string } | undefined)?.date ?? null) : latestDate },
});
const NOTEBOOK = '/api/v1/users/carol/notebook?limit=10';
const USER = { '/api/v1/users/carol': { status: 200, body: author } };

function renderUser(path = '/users/carol') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/users/:handle" element={signedIn(<UserPage />)} />
        <Route path="/users/:handle/diaries/:date" element={<p>閲覧画面</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Notebook first display (023 US1)', () => {
  it('shows the notebook region under the user header with only the latest page (US1-2, US1-3, FR-004, FR-006)', async () => {
    const calls = mockFetch({
      ...USER,
      [NOTEBOOK]: slice([item('2026-01-01', 'ついたち'), item('2026-01-02', 'ふつかめ'), item('2026-01-03', 'みっかめ')], false, false),
    });
    const { container } = renderUser();
    expect(await screen.findByRole('heading', { name: 'きゃろる' })).toBeTruthy();
    const region = await screen.findByRole('region', { name: 'きゃろるさんのノート' });
    expect(within(region).getByText('みっかめ')).toBeTruthy();
    expect(within(region).queryByText('ふつかめ')).toBeNull();
    expect(container.querySelectorAll('article.diary-page')).toHaveLength(1);
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/users/carol', NOTEBOOK]);
  });

  it('shows the approval sentence and no notebook region on 404 (US1-9, FR-001b)', async () => {
    mockFetch({ ...USER, [NOTEBOOK]: { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } } });
    renderUser();
    expect(await screen.findByText('フォローの申請が承認されると、この人が公開している絵日記を読めます。')).toBeTruthy();
    expect(screen.queryByRole('region', { name: /のノート$/ })).toBeNull();
  });

  it('says there are no diaries yet with zero items', async () => {
    mockFetch({ ...USER, [NOTEBOOK]: slice([]) });
    renderUser();
    expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
  });

  // 025 US4: 本人のノートが0件のときだけ「絵日記を書く」を出す(me は alice)
  describe('my own notebook with no diaries (025 US4)', () => {
    const mine = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
    const MINE = { '/api/v1/users/alice': { status: 200, body: mine } };
    const MY_NOTEBOOK = '/api/v1/users/alice/notebook?limit=10';
    const renderMine = () =>
      renderRoutes(
        [
          { path: '/users/:handle', element: signedIn(<UserPage />) },
          { path: '/diaries/new', element: <p>記入画面</p> },
        ],
        ['/users/alice'],
      );

    it('shows the sentence and a link to write, with no flipping buttons (US4-1, FR-010)', async () => {
      mockFetch({ ...MINE, [MY_NOTEBOOK]: slice([]) });
      renderMine();
      expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
      expect(screen.getByRole('link', { name: '絵日記を書く' }).getAttribute('href')).toBe('/diaries/new');
      expect(screen.queryByRole('button', { name: '前のページ' })).toBeNull();
      expect(screen.queryByRole('region', { name: /のノート$/ })).toBeNull();
    });

    it('does not offer to write on another user\'s empty notebook (FR-015)', async () => {
      mockFetch({ ...USER, [NOTEBOOK]: slice([]) });
      renderUser();
      expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
      expect(screen.queryByRole('link', { name: '絵日記を書く' })).toBeNull();
    });

    it('shows the error, not the empty sentence or the write link, when reading fails (FR-010、憲章 VIII)', async () => {
      mockFetch({ ...MINE, [MY_NOTEBOOK]: problem500 });
      renderMine();
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(screen.queryByText('まだ絵日記がありません。')).toBeNull();
      expect(screen.queryByRole('link', { name: '絵日記を書く' })).toBeNull();
    });

    it('moves to the entry screen when the link is chosen (US4-2)', async () => {
      mockFetch({ ...MINE, [MY_NOTEBOOK]: slice([]) });
      renderMine();
      await userEvent.click(await screen.findByRole('link', { name: '絵日記を書く' }));
      expect(await screen.findByText('記入画面')).toBeTruthy();
    });
  });

  it.each([
    ['missing', { likeCount: undefined, commentCount: undefined }],
    ['a string', { likeCount: '1' }],
    ['null', { commentCount: null }],
  ])('fails loading when a count is %s (020 FR-012)', async (_name, counts) => {
    mockFetch({ ...USER, [NOTEBOOK]: slice([item('2026-01-03', 'みっかめ', counts)]) });
    renderUser();
    expect((await screen.findByRole('alert')).textContent).toBe('一覧を読み込めませんでした');
    expect(screen.queryByText('みっかめ')).toBeNull();
    expect(screen.queryByText('まだ絵日記がありません。')).toBeNull();
  });

  // 027 data-model.md §1(憲章 VIII): latestDate が日付でも null でもなければ、補わず読み込みの失敗にする
  it.each([
    ['missing', undefined],
    ['an invalid date', '2026-13-01'],
    ['a number', 20260103],
    ['an empty string', ''],
  ])('fails loading when latestDate is %s (027)', async (_name, latestDate) => {
    const body = { items: [item('2026-01-03', 'みっかめ')], hasOlder: false, hasNewer: false, ...(latestDate === undefined ? {} : { latestDate }) };
    mockFetch({ ...USER, [NOTEBOOK]: { status: 200, body } });
    renderUser();
    expect((await screen.findByRole('alert')).textContent).toBe('一覧を読み込めませんでした');
    expect(screen.queryByText('みっかめ')).toBeNull();
  });

  it('accepts a null latestDate (no viewable diary can be left, so the notebook is empty)', async () => {
    mockFetch({ ...USER, [NOTEBOOK]: slice([], false, false, null) });
    renderUser();
    expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
  });

  it('shows the notebook of one’s own page with a count only and no like button', async () => {
    mockFetch({ ...USER, [NOTEBOOK]: slice([item('2026-01-03', 'みっかめ', { canLike: false, likeCount: 2 })]) });
    renderUser();
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^いいね/ })).toBeNull();
    expect(document.querySelector('.like-count')?.textContent.replace(/\s+/g, '')).toBe('♡いいね2件');
  });
});

// ---- US2: めくる操作 ----

const day = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
const diaries = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => item(day(from + i), `日記${String(from + i)}`));
type Reply = { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;

/** 非同期の応答を返せる fetch。呼び出しの URL を記録する */
function serve(routes: Record<string, () => Reply>) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    // 025: UserPage を RequireAuth で包んだため、GET /me は me(alice)を返し、urls には記録しない。検証している性質は変わらない
    if (url === '/api/v1/me' && !(url in routes)) {
      return new Response(JSON.stringify(me), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    urls.push(url);
    const route = routes[`${init?.method ?? 'GET'} ${url}`] ?? routes[url];
    if (!route) throw new TypeError(`unexpected fetch ${url}`);
    const reply = await route();
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'content-type': reply.status >= 400 ? 'application/problem+json' : 'application/json' },
    });
  });
  return urls;
}
// 027 contracts/api.md: latestDate への追従(期待値は変えない)
const ok = (items: unknown[], hasOlder = false, hasNewer = false) => slice(items, hasOlder, hasNewer);
const problem500 = { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } };
const problem404 = { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } };

/** 3件(1月1日〜1月3日)のノートを開く */
async function openThree() {
  serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 3)) });
  const view = renderUser();
  await screen.findByText('日記3');
  return view;
}
const prevButton = () => screen.getByRole('button', { name: '前のページ' });
const nextButton = () => screen.getByRole('button', { name: '次のページ' });
const flipPrev = () => userEvent.click(prevButton());
const flipNext = () => userEvent.click(nextButton());

/** 動きの終わり。jsdom の CSSStyleDeclaration は接頭辞付きの animation だけを持つため、React は webkitAnimationEnd を聞く。ブラウザでは animationend */
function endAnimation(element: Element) {
  for (const type of ['animationend', 'webkitAnimationEnd']) fireEvent(element, new Event(type, { bubbles: true }));
}

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    onchange: null,
    dispatchEvent: () => false,
  }));
}

describe('Notebook flipping (023 US2)', () => {
  // 既定は動きを減らす設定にして、めくれる紙が出ていくページの複製を重ねないようにする。紙を確かめるテストだけ解除する
  beforeEach(() => {
    stubReducedMotion(true);
  });

  it('flips back and forth with the buttons (US2-1, US2-2)', async () => {
    await openThree();
    await flipPrev();
    expect(screen.getByText('日記2')).toBeTruthy();
    expect(screen.queryByText('日記3')).toBeNull();
    await flipPrev();
    expect(screen.getByText('日記1')).toBeTruthy();
    await flipNext();
    expect(screen.getByText('日記2')).toBeTruthy();
  });

  it('disables the button at each real end with a sentence, and a one-diary notebook has both disabled (US2-3, US2-4, FR-009)', async () => {
    await openThree();
    const nav = screen.getByRole('navigation', { name: 'ページをめくる' });
    expect((nextButton() as HTMLButtonElement).disabled).toBe(true);
    expect(within(nav).getByText('最後のページです')).toBeTruthy();
    await flipPrev();
    await flipPrev();
    expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
    expect(within(nav).getByText('最初のページです')).toBeTruthy();
    expect((nextButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it('has both buttons disabled for a notebook of one diary', async () => {
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 1)) });
    renderUser();
    await screen.findByText('日記1');
    expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
    expect((nextButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it('moves focus to the opposite button when the pressed button becomes disabled (audit L1)', async () => {
    await openThree();
    await flipPrev();
    await flipPrev();
    expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(nextButton());
    await flipNext();
    await flipNext();
    expect((nextButton() as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(prevButton());
  });

  it('flips with ArrowLeft / ArrowRight while the body has focus, but not from the like button (US2-5)', async () => {
    await openThree();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByText('日記2')).toBeTruthy();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByText('日記3')).toBeTruthy();
    await userEvent.keyboard('{ArrowLeft}');
    screen.getByRole('button', { name: /^いいね/ }).focus();
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByText('日記2')).toBeTruthy();
  });

  const swipe = (target: Element, from: [number, number], to: [number, number], pointerType = 'touch') => {
    fireEvent.pointerDown(target, { pointerId: 1, pointerType, clientX: from[0], clientY: from[1] });
    fireEvent.pointerUp(target, { pointerId: 1, pointerType, clientX: to[0], clientY: to[1] });
  };

  it('flips with a horizontal touch swipe, and not with a vertical-dominant move (US2-6, FR-008)', async () => {
    const { container } = await openThree();
    const stage = container.querySelector('.notebook__stage');
    if (!stage) throw new Error('no stage');
    swipe(stage, [100, 100], [180, 110]);
    expect(await screen.findByText('日記2')).toBeTruthy();
    swipe(stage, [100, 100], [20, 100]);
    expect(await screen.findByText('日記3')).toBeTruthy();
    swipe(stage, [100, 100], [170, 190]);
    expect(screen.getByText('日記3')).toBeTruthy();
    swipe(stage, [100, 100], [170, 100], 'mouse');
    expect(screen.getByText('日記3')).toBeTruthy();
  });

  it('shows one aria-hidden inert turning frame, with no focusable element, and removes it on animationend (FR-010, 024 C18)', async () => {
    stubReducedMotion(false);
    const { container } = await openThree();
    await flipPrev();
    const frames = container.querySelectorAll('.notebook__turn');
    expect(frames).toHaveLength(1);
    const frame = frames[0] as HTMLElement;
    expect(frame.getAttribute('aria-hidden')).toBe('true');
    expect(frame.hasAttribute('inert')).toBe(true);
    // 024: 「前」は、出ていく日記(日記3)を下に敷き、入ってくる日記(日記2)が上に重なる
    expect(frame.querySelector('.notebook__under')?.textContent).toContain('日記3');
    const leaf = frame.querySelector('.notebook__leaf') as HTMLElement;
    expect(leaf.classList.contains('notebook__leaf--prev')).toBe(true);
    expect(leaf.textContent).toContain('日記2');
    expect(within(frame).queryByRole('button')).toBeNull();
    endAnimation(leaf);
    expect(container.querySelectorAll('.notebook__turn')).toHaveLength(0);
    expect(container.querySelectorAll('.notebook__leaf')).toHaveLength(0);
  });

  it('shows no turning frame and switches at once when motion is reduced (US2-7, 024 C27)', async () => {
    stubReducedMotion(true);
    const { container } = await openThree();
    await flipPrev();
    expect(container.querySelectorAll('.notebook__leaf')).toHaveLength(0);
    expect(container.querySelectorAll('.notebook__turn')).toHaveLength(0);
    expect(screen.getByText('日記2')).toBeTruthy();
  });

  it('flips one more page when pressed during a turn, with a single frame of the newest turn (US2-8, FR-011, 024 C26)', async () => {
    stubReducedMotion(false);
    const { container } = await openThree();
    await flipPrev();
    await flipPrev();
    expect(container.querySelectorAll('.notebook__page .diary-page')[0]?.textContent).toContain('日記1');
    const frames = container.querySelectorAll('.notebook__turn');
    expect(frames).toHaveLength(1);
    expect(container.querySelectorAll('.notebook__leaf')).toHaveLength(1);
    expect(frames[0]?.querySelector('.notebook__leaf')?.textContent).toContain('日記1');
    expect(frames[0]?.querySelector('.notebook__under')?.textContent).toContain('日記2');
  });

  it('announces each page and the ends in an aria-live sentence (US2-9, FR-011a)', async () => {
    const { container } = await openThree();
    const live = () => container.querySelector('[aria-live="polite"]')?.textContent ?? '';
    expect(live()).toContain(`${formatJapaneseDate(day(3))}のページ`);
    expect(live()).toContain('最後のページです');
    await flipPrev();
    expect(live()).toContain(`${formatJapaneseDate(day(2))}のページ`);
    expect(live()).not.toContain('のページです');
    await flipPrev();
    expect(live()).toContain(`${formatJapaneseDate(day(1))}のページ`);
    expect(live()).toContain('最初のページです');
  });
});

describe('Notebook loading beyond the loaded range (023 FR-013, FR-014)', () => {
  beforeEach(() => {
    stubReducedMotion(true);
  });

  const ALL = '/api/v1/users/carol';
  const before = (date: string) => `/api/v1/users/carol/notebook?before=${date}&limit=20`;

  it('reads the older side once, with limit=20, when within 3 pages of the loaded edge', async () => {
    const urls = serve({ [ALL]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(16, 25), true), [before(day(16))]: () => ok(diaries(1, 15)) });
    renderUser();
    await screen.findByText('日記25');
    expect(urls.filter((u) => u.includes('before='))).toEqual([]);
    for (let i = 0; i < 6; i++) await flipPrev();
    await screen.findByText('日記19');
    await act(async () => {
      await Promise.resolve();
    });
    expect(urls.filter((u) => u.includes('before='))).toEqual([before(day(16))]);
    for (let i = 0; i < 18; i++) await flipPrev();
    expect(screen.getByText('日記1')).toBeTruthy();
    expect(urls.filter((u) => u.includes('before='))).toHaveLength(1);
    expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows a loading page beyond the range, then the neighbouring diary on success', async () => {
    let release: (r: { status: number; body: unknown }) => void = () => undefined;
    const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
      release = resolve;
    });
    serve({ [ALL]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(8, 10), true), [before(day(8))]: () => gate });
    renderUser();
    await screen.findByText('日記10');
    await flipPrev();
    await flipPrev();
    await flipPrev();
    expect(document.querySelector('.notebook__placeholder')?.textContent).toBe('ページを読み込んでいます');
    expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      release(ok(diaries(1, 7)));
      await gate;
    });
    expect(await screen.findByText('日記7')).toBeTruthy();
    expect(document.querySelector('.notebook__placeholder')).toBeNull();
  });

  it('shows an error with a retry button on failure, never the first-page sentence, can go back, and retry reads (FR-014)', async () => {
    let calls = 0;
    serve({
      [ALL]: () => ({ status: 200, body: author }),
      [NOTEBOOK]: () => ok(diaries(8, 10), true),
      [before(day(8))]: () => (++calls === 1 ? problem500 : ok(diaries(1, 7))),
    });
    renderUser();
    await screen.findByText('日記10');
    await flipPrev();
    await flipPrev();
    await flipPrev();
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
    expect(screen.queryByText('最初のページです')).toBeNull();
    await flipNext();
    expect(screen.getByText('日記8')).toBeTruthy();
    await flipPrev();
    await userEvent.click(screen.getByRole('button', { name: '再試行' }));
    expect(await screen.findByText('日記7')).toBeTruthy();
  });

  it('says the page cannot be read on 404', async () => {
    serve({ [ALL]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(8, 10), true), [before(day(8))]: () => problem404 });
    renderUser();
    await screen.findByText('日記10');
    await flipPrev();
    await flipPrev();
    await flipPrev();
    await waitFor(() => {
      expect(document.querySelector('.notebook__placeholder')?.textContent).toBe('この先のページは読み込めません。閲覧できなくなった可能性があります。');
    });
  });
});

// ---- US3: ページの上の反応 ----

describe('Notebook reactions (023 US3)', () => {
  beforeEach(() => {
    stubReducedMotion(true);
  });
  const likeUrl = (date: string) => `PUT /api/v1/users/carol/diaries/${date}/like`;

  it('keeps a like on a page after flipping away and back, changing only that page (US3-1)', async () => {
    serve({
      '/api/v1/users/carol': () => ({ status: 200, body: author }),
      [NOTEBOOK]: () => ok(diaries(1, 3)),
      [likeUrl(day(2))]: () => ({ status: 200, body: { liked: true, likeCount: 4 } }),
    });
    renderUser();
    await screen.findByText('日記3');
    await flipPrev();
    await userEvent.click(screen.getByRole('button', { name: /^いいね 0件/ }));
    expect(await screen.findByRole('button', { name: /^いいね 4件/ })).toBeTruthy();
    await flipPrev();
    expect(screen.getByRole('button', { name: /^いいね 0件/ }).getAttribute('aria-pressed')).toBe('false');
    await flipNext();
    const liked = screen.getByRole('button', { name: /^いいね 4件/ });
    expect(liked.getAttribute('aria-pressed')).toBe('true');
    await flipNext();
    expect(screen.getByRole('button', { name: /^いいね 0件/ }).getAttribute('aria-pressed')).toBe('false');
  });

  it('links “コメントを見る” to the view screen of the page shown (US3-2)', async () => {
    await openThree();
    await flipPrev();
    const link = screen.getByRole('link', { name: /^コメントを見る/ });
    expect(link.getAttribute('href')).toBe('/users/carol/diaries/2026-01-02');
    await userEvent.click(link);
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
  });

  it('shows every style, the author, the star and the tags with the same elements as the list (US3-4)', async () => {
    const picture = { ...item(day(1), 'えにっき'), style: 'picture', imageUrl: '/img/1', favorite: true, tags: ['ねこ', 'おでかけ'] };
    const text = { ...item(day(2), 'てきすと'), style: 'text', weather: 'rainy' };
    const line = { ...item(day(3), 'いちぎょう'), style: 'line', weather: null };
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok([picture, text, line]) });
    const { container } = renderUser();
    await screen.findByText('いちぎょう');
    expect(container.querySelector('article.diary-page--line')).not.toBeNull();
    expect(container.querySelector('.diary-page__author .diary-page__nickname')?.textContent).toBe('きゃろる');
    await flipPrev();
    expect(container.querySelector('article.diary-page img, article.diary-page figure')).toBeNull();
    await flipPrev();
    expect(container.querySelector('article.diary-page figure img')).not.toBeNull();
    expect(screen.getByRole('img', { name: 'お気に入り' })).toBeTruthy();
    expect(container.querySelector('.favorite-star')).not.toBeNull();
    expect(screen.getByText('ねこ')).toBeTruthy();
    expect(screen.getByText('おでかけ')).toBeTruthy();
  });

  it('renders a body and tags containing markup as plain text (FR-020)', async () => {
    const risky = { ...item(day(1), '<script>alert(1)</script>'), tags: ['<img src=x onerror=alert(1)>'] };
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok([risky]) });
    const { container } = renderUser();
    expect(await screen.findByText('<script>alert(1)</script>')).toBeTruthy();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(container.querySelector('script, img[onerror]')).toBeNull();
  });
});

// ---- US4: URL ----

describe('Notebook URL (023 US4)', () => {
  beforeEach(() => {
    stubReducedMotion(true);
  });
  const USERS = '/api/v1/users/carol';
  const withDate = (date: string) => `/api/v1/users/carol/notebook?date=${date}&limit=10`;
  const routes = [
    { path: '/other', element: <p>ほかの画面</p> },
    { path: '/users/:handle', element: signedIn(<UserPage />) },
    { path: '/users/:handle/diaries/:date', element: <p>閲覧画面</p> },
  ];
  const search = (router: { state: { location: { search: string } } }) => router.state.location.search;

  it('opens a page by ?date= with date=…&limit=10 and shows that page (FR-006, FR-016)', async () => {
    const urls = serve({ [USERS]: () => ({ status: 200, body: author }), [withDate(day(1))]: () => ok(diaries(1, 3), false, true) });
    renderRoutes(routes, [`/users/carol?date=${day(1)}`]);
    expect(await screen.findByText('日記1')).toBeTruthy();
    expect(screen.queryByText('日記2')).toBeNull();
    expect(urls).toContain(withDate(day(1)));
    expect(urls.some((u) => u.includes('/notebook?limit=10'))).toBe(false);
  });

  it('rewrites ?date= to the page shown on each flip without adding history entries, and not for a placeholder', async () => {
    const urls = serve({
      [USERS]: () => ({ status: 200, body: author }),
      [NOTEBOOK]: () => ok(diaries(1, 3), true),
      '/api/v1/users/carol/notebook?before=2026-01-01&limit=20': () => new Promise(() => undefined),
    });
    const { router } = renderRoutes(routes, ['/other', '/users/carol']);
    await screen.findByText('日記3');
    expect(search(router)).toBe('');
    await flipPrev();
    expect(search(router)).toBe(`?date=${day(2)}`);
    await flipPrev();
    await flipPrev();
    expect(search(router)).toBe(`?date=${day(1)}`);
    expect(document.querySelector('.notebook__placeholder')).not.toBeNull();
    await flipNext();
    expect(search(router)).toBe(`?date=${day(1)}`);
    await flipNext();
    expect(search(router)).toBe(`?date=${day(2)}`);
    // 履歴は増えない: 1つ戻ると、ノートの前の画面に戻る
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await screen.findByText('ほかの画面')).toBeTruthy();
    expect(urls.filter((u) => u.includes('date='))).toEqual([]);
  });

  it('does not reopen the notebook on a flip: no extra date= request (audit M1)', async () => {
    const urls = serve({ [USERS]: () => ({ status: 200, body: author }), [withDate(day(2))]: () => ok(diaries(1, 3)) });
    renderRoutes(routes, [`/users/carol?date=${day(2)}`]);
    await screen.findByText('日記2');
    await flipPrev();
    await flipNext();
    await flipNext();
    await flipPrev();
    expect(screen.getByText('日記2')).toBeTruthy();
    expect(urls.filter((u) => u.includes('date='))).toEqual([withDate(day(2))]);
  });

  it('does not reopen on its own earlier URL write when flipped again before it is reflected, and ends on the last page flipped to (026 FR-012)', async () => {
    const urls = serve({ [USERS]: () => ({ status: 200, body: author }), [withDate(day(2))]: () => ok(diaries(1, 3)) });
    const { router } = renderRoutes(routes, [`/users/carol?date=${day(2)}`]);
    await screen.findByText('日記2');
    // URL への反映を遅らせて、めくりの書き込みが反映される前に、続けてめくる順序を決定的に作る(ブラウザでは数 ms のずれ)
    const original = router.navigate.bind(router);
    const held: (() => Promise<void>)[] = [];
    router.navigate = ((...args: Parameters<typeof original>) => {
      held.push(() => original(...args));
      return Promise.resolve();
    }) as typeof router.navigate;
    await flipPrev();
    await flipNext();
    expect(screen.getByText('日記2')).toBeTruthy();
    // 遅れていた書き込みが、書いた順に反映される
    router.navigate = original;
    for (const apply of held) {
      await act(async () => {
        await apply();
      });
    }
    expect(await screen.findByText('日記2')).toBeTruthy();
    expect(screen.queryByText('日記1')).toBeNull();
    expect(search(router)).toBe(`?date=${day(2)}`);
    expect(urls.filter((u) => u.includes('date='))).toEqual([withDate(day(2))]);
  });

  it('reopens when the URL date changes to a date other than the shown one (back / forward / links)', async () => {
    const urls = serve({
      [USERS]: () => ({ status: 200, body: author }),
      [NOTEBOOK]: () => ok(diaries(1, 3)),
      [withDate(day(1))]: () => ok(diaries(1, 3), false, false),
    });
    const { router } = renderRoutes(routes, ['/users/carol']);
    await screen.findByText('日記3');
    await act(async () => {
      await router.navigate(`/users/carol?date=${day(1)}`);
    });
    expect(await screen.findByText('日記1')).toBeTruthy();
    expect(urls.filter((u) => u.includes('date='))).toEqual([withDate(day(1))]);
  });

  it.each(['2026-02-30', 'abc'])('shows the unreadable-page sentence and a link to the latest page for ?date=%s without a request (FR-017)', async (bad) => {
    const urls = serve({ [USERS]: () => ({ status: 200, body: author }) });
    renderRoutes(routes, [`/users/carol?date=${bad}`]);
    expect(await screen.findByText('このページは開けません。日記がないか、閲覧できません。')).toBeTruthy();
    expect(screen.getByRole('link', { name: '最新のページを開く' }).getAttribute('href')).toBe('/users/carol');
    expect(urls.some((u) => u.includes('/notebook'))).toBe(false);
  });

  it('shows the same sentence on a 404 with ?date=, not the approval sentence (FR-017)', async () => {
    serve({ [USERS]: () => ({ status: 200, body: author }), [withDate(day(2))]: () => problem404 });
    renderRoutes(routes, [`/users/carol?date=${day(2)}`]);
    expect(await screen.findByText('このページは開けません。日記がないか、閲覧できません。')).toBeTruthy();
    expect(screen.getByRole('link', { name: '最新のページを開く' })).toBeTruthy();
    expect(screen.queryByText(/承認されると/)).toBeNull();
  });

  it('returns to the ?date= page after going to the view screen and back (US3-3)', async () => {
    serve({ [USERS]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 3)), [withDate(day(2))]: () => ok(diaries(1, 3)) });
    const { router } = renderRoutes(routes, ['/users/carol']);
    await screen.findByText('日記3');
    await flipPrev();
    await userEvent.click(screen.getByRole('link', { name: /^コメントを見る/ }));
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await screen.findByText('日記2')).toBeTruthy();
    expect(search(router)).toBe(`?date=${day(2)}`);
  });

  it('writes nothing to Web Storage and no diary content to history.state (FR-015)', async () => {
    serve({ [USERS]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 3)) });
    renderRoutes(routes, ['/users/carol']);
    await screen.findByText('日記3');
    await flipPrev();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(JSON.stringify(window.history.state)).not.toMatch(/日記|2026-01/);
  });
});

// ---- QA の差し戻し: 開き直しの途中でめくっても、ページが飛ばない ----

describe('Notebook reopening while a prefetch starts (023 QA)', () => {
  beforeEach(() => {
    stubReducedMotion(true);
  });
  /** n 日目(1 = 2026-01-01) */
  const iso = (n: number) => new Date(Date.UTC(2026, 0, n)).toISOString().slice(0, 10);
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => item(iso(from + i), `日記${String(from + i)}`));

  it('does not add an older range to a reopened notebook, so no page is skipped', async () => {
    let releaseOpen: (r: { status: number; body: unknown }) => void = () => undefined;
    const openGate = new Promise<{ status: number; body: unknown }>((resolve) => {
      releaseOpen = resolve;
    });
    let releaseOld: (r: { status: number; body: unknown }) => void = () => undefined;
    const oldGate = new Promise<{ status: number; body: unknown }>((resolve) => {
      releaseOld = resolve;
    });
    const urls = serve({
      '/api/v1/users/carol': () => ({ status: 200, body: author }),
      [`/api/v1/users/carol/notebook?date=${iso(30)}&limit=10`]: () => ok(range(20, 30), true),
      [`/api/v1/users/carol/notebook?date=${iso(55)}&limit=10`]: () => openGate,
      // 古い側の先読み(開き直す前の端 1/20 から)
      [`/api/v1/users/carol/notebook?before=${iso(20)}&limit=20`]: () => oldGate,
      // 開き直した後の古い側の先読み(端 2/14 から)
      [`/api/v1/users/carol/notebook?before=${iso(45)}&limit=20`]: () => ok(range(25, 44), true),
    });
    const { router } = renderRoutes(
      [{ path: '/users/:handle', element: signedIn(<UserPage />) }],
      [`/users/carol?date=${iso(30)}`],
    );
    await screen.findByText('日記30');
    await act(async () => {
      await router.navigate(`/users/carol?date=${iso(55)}`);
    });
    // 開き直しの応答を待つ間に、古い側の先読みを始めさせる
    for (let i = 0; i < 8; i++) await userEvent.keyboard('{ArrowLeft}');
    await act(async () => {
      releaseOpen(ok(range(45, 55), true));
      await openGate;
    });
    expect(await screen.findByText('日記55')).toBeTruthy();
    // 開き直した後に、古い範囲の応答が遅れて届く
    await act(async () => {
      releaseOld(ok(range(1, 19)));
      await oldGate;
    });
    // 2/14(45日目)から前へ: 隣の日記は 44 で、19 に飛ばない
    for (let i = 0; i < 10; i++) await flipPrev();
    expect(await screen.findByText('日記45')).toBeTruthy();
    await flipPrev();
    expect(await screen.findByText('日記44')).toBeTruthy();
    expect(screen.queryByText('日記19')).toBeNull();
    expect(urls.some((u) => u.includes(`before=${iso(45)}`))).toBe(true);
  });
});

describe('Notebook single-sheet page turn frame (024 US4, contracts C18・C19・C29)', () => {
  beforeEach(() => {
    stubReducedMotion(false);
  });

  it('next: one sheet (the outgoing diary) in .notebook__leaf--next, with no reactions row and nothing focusable (C18, C19)', async () => {
    const { container } = await openThree();
    await flipPrev();
    endAnimation(container.querySelector('.notebook__leaf') as Element);
    await flipNext();
    const frame = container.querySelector('.notebook__turn') as HTMLElement;
    expect(container.querySelectorAll('.notebook__turn')).toHaveLength(1);
    expect(frame.getAttribute('aria-hidden')).toBe('true');
    expect(frame.hasAttribute('inert')).toBe(true);
    expect(frame.querySelectorAll('article.diary-page')).toHaveLength(1);
    expect(frame.querySelector('.notebook__under')).toBeNull();
    const leaf = frame.querySelector('.notebook__leaf--next') as HTMLElement;
    expect(leaf.querySelector('article.diary-page')?.textContent).toContain('日記2');
    expect(frame.querySelector('.card-reactions')).toBeNull();
    expect(frame.querySelectorAll('button, input, select, textarea, [tabindex]')).toHaveLength(0);
  });

  it('prev: the outgoing sheet stays under (.notebook__under) and the incoming sheet turns (.notebook__leaf--prev) (C19)', async () => {
    const { container } = await openThree();
    await flipPrev();
    const frame = container.querySelector('.notebook__turn') as HTMLElement;
    expect(frame.querySelectorAll('article.diary-page')).toHaveLength(2);
    expect(frame.querySelector('.notebook__under article.diary-page')?.textContent).toContain('日記3');
    expect(frame.querySelector('.notebook__leaf--prev article.diary-page')?.textContent).toContain('日記2');
    expect(frame.querySelector('.card-reactions')).toBeNull();
  });

  it('removes the whole frame on the leaf animationend (C18)', async () => {
    const { container } = await openThree();
    await flipPrev();
    endAnimation(container.querySelector('.notebook__leaf--prev') as Element);
    expect(container.querySelector('.notebook__turn')).toBeNull();
  });

  it('puts the measured box on the frame as top / left / width / height (C20)', async () => {
    const { container } = await openThree();
    await flipPrev();
    const frame = container.querySelector('.notebook__turn') as HTMLElement;
    for (const property of ['top', 'left', 'width', 'height']) expect(frame.style.getPropertyValue(property)).not.toBe('');
  });

  it('prev onto a loading placeholder: the sheet that turns is blank, over the outgoing diary (C29)', async () => {
    let release: (r: { status: number; body: unknown }) => void = () => undefined;
    const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
      release = resolve;
    });
    const before = `/api/v1/users/carol/notebook?before=${day(8)}&limit=20`;
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(8, 10), true), [before]: () => gate });
    const { container } = renderUser();
    await screen.findByText('日記10');
    await flipPrev();
    await flipPrev();
    await flipPrev();
    expect(document.querySelector('.notebook__placeholder')).not.toBeNull();
    const frame = container.querySelector('.notebook__turn') as HTMLElement;
    expect(frame.querySelector('.notebook__under')?.textContent).toContain('日記8');
    expect(frame.querySelector('.notebook__leaf--prev.notebook__leaf--blank')).not.toBeNull();
    expect(frame.querySelector('.notebook__leaf--blank article')).toBeNull();
    await act(async () => {
      release(ok(diaries(1, 7)));
      await gate;
    });
  });
});
