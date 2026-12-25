import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserPage } from '../src/features/social/UserPage.tsx';
import { formatJapaneseDate } from '../src/lib/dates.ts';
import { heartOf, me, mockFetch, renderRoutes, signedIn, tallyOf } from './helpers.ts';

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
  body: { items, hasOlder, hasNewer, latestDate: latestDate === undefined ? ((items.at(-1) as { date?: string } | undefined)?.date ?? null) : latestDate, coverDecorations: [], backCoverDecorations: [] },
});
const NOTEBOOK = '/api/v1/users/carol/notebook?limit=10';
const USER = { '/api/v1/users/carol': { status: 200, body: author } };

function renderUser(path = '/users/carol') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/users/:handle" element={signedIn(<UserPage />)} />
        <Route path="/users/:handle/diaries/:date" element={<p>閲覧画面</p>} />
        <Route path="/users/:handle/diaries/:date/comments" element={<p>閲覧画面</p>} />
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
        ],
        ['/users/alice'],
      );

    // 029 FR-006a による仕様変更(025 FR-010 の置き換え): 0件の自分のノートは、ノートの領域・4つのボタン・今日のページを表示し、空の文と「絵日記を書く」は出さない
    it('shows the notebook region, the four buttons and the today page, with no empty sentence or write link (US4-1, FR-006a)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 0, 5, 10, 0));
      mockFetch({ ...MINE, '/api/v1/me/tags': { status: 200, body: { tags: [] } }, [MY_NOTEBOOK]: slice([]) });
      renderMine();
      expect(await screen.findByRole('heading', { name: '今日の日記を書く' })).toBeTruthy();
      expect(screen.getByRole('region', { name: 'ありすさんのノート' })).toBeTruthy();
      expect(screen.getAllByRole('button', { name: /表紙へ|前のページ|次のページ|裏表紙へ/ })).toHaveLength(4);
      expect(screen.queryByText('まだ絵日記がありません。')).toBeNull();
      expect(screen.queryByRole('link', { name: '絵日記を書く' })).toBeNull();
      vi.useRealTimers();
    });

    it('does not offer to write on another user\'s empty notebook (FR-015)', async () => {
      mockFetch({ ...USER, [NOTEBOOK]: slice([]) });
      renderUser();
      expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
      expect(screen.queryByRole('link', { name: '絵日記を書く' })).toBeNull();
    });

    // 029 FR-006a による仕様変更: 確認は残し、今日のページの見出しがないことを足す(強める)
    it('shows the error, not the empty sentence, the write link or the today page, when reading fails (FR-010、憲章 VIII)', async () => {
      mockFetch({ ...MINE, [MY_NOTEBOOK]: problem500 });
      renderMine();
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(screen.queryByText('まだ絵日記がありません。')).toBeNull();
      expect(screen.queryByRole('link', { name: '絵日記を書く' })).toBeNull();
      expect(screen.queryByRole('heading', { name: /今日の日記/ })).toBeNull();
    });

    // 029 FR-006a・FR-010 による仕様変更(025 US4-2 の置き換え)を、031 FR-004 による仕様変更(029 Q3 を A に改めた)で更新: 今日のページで保存すると 表紙 → 今日の日記のページ → 裏表紙 になる(編集のページはない)
    it('becomes the front cover, the diary and the back cover after saving in the today page, with no edit today page (US4-5)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 0, 5, 10, 0));
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
      const saved = { date: '2026-01-05', style: 'text', body: 'はじめて', weather: 'sunny', imageUrl: null, author: mine, tags: [] };
      mockFetch({
        ...MINE,
        '/api/v1/me/tags': { status: 200, body: { tags: [] } },
        [MY_NOTEBOOK]: slice([]),
        'POST /api/v1/me/diaries': { status: 201, body: saved },
        '/api/v1/users/alice/notebook?date=2026-01-05&limit=1': slice([item('2026-01-05', 'はじめて', { author: mine, canLike: false })]),
        '/api/v1/users/alice/diaries/2026-01-05': { status: 200, body: saved },
      });
      const { container } = renderMine();
      await screen.findByRole('heading', { name: '今日の日記を書く' });
      await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
      await userEvent.click(screen.getByLabelText('晴れ'));
      await userEvent.type(screen.getByLabelText('文章'), 'はじめて');
      await userEvent.click(screen.getByRole('button', { name: '保存する' }));
      expect(await screen.findByText('はじめて')).toBeTruthy();
      expect(screen.queryByRole('heading', { name: '今日の日記を編集' })).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '前のページ' }));
      expect(container.querySelector('.cover-board--front')).not.toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '次のページ' }));
      expect(await screen.findByText('はじめて')).toBeTruthy();
      expect(screen.queryByRole('heading', { name: '今日の日記を編集' })).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '次のページ' }));
      expect(container.querySelector('.cover-board--back')).not.toBeNull();
      vi.useRealTimers();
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
    const body = { items: [item('2026-01-03', 'みっかめ')], hasOlder: false, hasNewer: false, ...(latestDate === undefined ? {} : { latestDate }), coverDecorations: [], backCoverDecorations: [] };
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
    // 044 FR-004〜FR-006 による仕様変更: 押せない件数は操作できない表示(♡ と件数。LikeCount)で、「いいねした人」のリンクが続く
    const likes = document.querySelector('.like-count') as HTMLElement;
    expect(tallyOf(likes)).toBe('2');
    expect(heartOf(likes)).toBe('♡');
    expect(likes.querySelector('.visually-hidden')?.textContent).toMatch(/^いいね 2件/);
    expect(screen.getByRole('link', { name: /^いいねした人を見る 2件/ })).toBeTruthy();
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

  // 027 FR-011〜FR-014 による仕様変更(023 US2-3・US2-4 の置き換え): 端では表紙・裏表紙へめくれ、その先で使えない。「最初のページです」などの文字はない
  it('flips to the front cover from the first page and to the back cover from the last page, and the button is disabled only there (FR-011〜FR-014)', async () => {
    const { container } = await openThree();
    expect((nextButton() as HTMLButtonElement).disabled).toBe(false);
    await flipNext();
    expect(container.querySelector('.cover-board--back')).not.toBeNull();
    expect((nextButton() as HTMLButtonElement).disabled).toBe(true);
    await flipPrev();
    await flipPrev();
    await flipPrev();
    expect(screen.getByText('日記1')).toBeTruthy();
    expect((prevButton() as HTMLButtonElement).disabled).toBe(false);
    await flipPrev();
    expect(container.querySelector('.cover-board--front')).not.toBeNull();
    expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
    expect((nextButton() as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText('最初のページです')).toBeNull();
    expect(screen.queryByText('最後のページです')).toBeNull();
  });

  // 027 FR-011〜FR-014 による仕様変更: 1件のノートは 表紙 ⇄ 1件 ⇄ 裏表紙(両方のボタンが使えないのではない)
  it('goes front cover, the diary, back cover for a notebook of one diary', async () => {
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 1)) });
    const { container } = renderUser();
    await screen.findByText('日記1');
    expect((prevButton() as HTMLButtonElement).disabled).toBe(false);
    expect((nextButton() as HTMLButtonElement).disabled).toBe(false);
    await flipNext();
    expect(container.querySelector('.cover-board--back')).not.toBeNull();
    expect((nextButton() as HTMLButtonElement).disabled).toBe(true);
    await flipPrev();
    await flipPrev();
    expect(container.querySelector('.cover-board--front')).not.toBeNull();
    expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
    await flipNext();
    expect(screen.getByText('日記1')).toBeTruthy();
  });

  // 027 による仕様変更(023 監査 L1 の置き換え): フォーカスの移動は表紙・裏表紙で確かめる
  it('moves focus to the opposite button when the pressed button becomes disabled at a cover (audit L1)', async () => {
    await openThree();
    await flipPrev();
    await flipPrev();
    await flipPrev();
    expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(nextButton());
    await flipNext();
    await flipNext();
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

  // 027 FR-018 による仕様変更(023 FR-011a の置き換え): 「最初のページです」「最後のページです」ではなく、表紙・裏表紙の文
  it('announces each page, the front cover and the back cover in an aria-live sentence (US2-9, FR-018)', async () => {
    const { container } = await openThree();
    const live = () => container.querySelector('[aria-live="polite"]')?.textContent ?? '';
    expect(live()).toBe(`${formatJapaneseDate(day(3))}のページ`);
    await flipNext();
    expect(live()).toBe('裏表紙。これより後ろのページはありません');
    await flipPrev();
    await flipPrev();
    expect(live()).toBe(`${formatJapaneseDate(day(2))}のページ`);
    await flipPrev();
    expect(live()).toBe(`${formatJapaneseDate(day(1))}のページ`);
    await flipPrev();
    expect(live()).toBe(`きゃろるさんのノートの表紙。最新 ${formatJapaneseDate(day(3))}。これより前のページはありません`);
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
    // 027: 最初のページの先は表紙。表紙で「前のページ」が使えなくなる
    expect((prevButton() as HTMLButtonElement).disabled).toBe(false);
    await flipPrev();
    expect(document.querySelector('.cover-board--front')).not.toBeNull();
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

  it('shows an error with a retry button on failure, never a cover, can go back, and retry reads (FR-014)', async () => {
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
    expect(document.querySelector('.cover-board')).toBeNull();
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

  // 042 FR-009 による仕様変更: 移動先は閲覧画面ではなくコメントのページ
  it('links “コメントを見る” to the comments page of the page shown (US3-2)', async () => {
    await openThree();
    await flipPrev();
    const link = screen.getByRole('link', { name: /^コメントを見る/ });
    expect(link.getAttribute('href')).toBe('/users/carol/diaries/2026-01-02/comments');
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
    { path: '/users/:handle/diaries/:date/comments', element: <p>閲覧画面</p> },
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

// ---- 027: 表紙・裏表紙 ----

describe('Notebook covers (027 US2・US3)', () => {
  beforeEach(() => {
    stubReducedMotion(true);
  });
  const USERS = '/api/v1/users/carol';
  const START = '/api/v1/users/carol/notebook?start=oldest&limit=10';
  const routes = [
    { path: '/other', element: <p>ほかの画面</p> },
    { path: '/users/:handle', element: signedIn(<UserPage />) },
    { path: '/users/:handle/diaries/:date', element: <p>閲覧画面</p> },
    { path: '/users/:handle/diaries/:date/comments', element: <p>閲覧画面</p> },
  ];
  const search = (router: { state: { location: { search: string } } }) => router.state.location.search;
  const front = () => document.querySelector('.cover-board--front');
  const back = () => document.querySelector('.cover-board--back');
  const live = () => document.querySelector('[aria-live="polite"]')?.textContent ?? '';

  describe('front cover', () => {
    it('flips to the front cover from the first page with the button, ArrowLeft and a right swipe (US2-1、US2-2)', async () => {
      const { container } = await openThree();
      await flipPrev();
      await flipPrev();
      await flipPrev();
      expect(front()).not.toBeNull();
      const label = front()?.querySelector('.cover-board__label');
      expect(label?.textContent).toContain('きゃろるさんのノート');
      expect(label?.textContent).toContain(`最新 ${formatJapaneseDate(day(3))}`);
      await flipNext();
      expect(front()).toBeNull();
      await userEvent.keyboard('{ArrowLeft}');
      expect(front()).not.toBeNull();
      await flipNext();
      const stage = container.querySelector('.notebook__stage');
      if (!stage) throw new Error('no stage');
      fireEvent.pointerDown(stage, { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
      fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 100 });
      expect(front()).not.toBeNull();
    });

    it('does nothing on ArrowLeft at the front cover, and ArrowRight returns to the first page (US2-3、US2-4)', async () => {
      await openThree();
      for (let i = 0; i < 3; i++) await flipPrev();
      expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
      await userEvent.keyboard('{ArrowLeft}');
      expect(front()).not.toBeNull();
      await userEvent.keyboard('{ArrowRight}');
      expect(front()).toBeNull();
      expect(screen.getByText('日記1')).toBeTruthy();
    });

    it('announces the front cover with the latest date (FR-018)', async () => {
      await openThree();
      for (let i = 0; i < 3; i++) await flipPrev();
      expect(live()).toBe(`きゃろるさんのノートの表紙。最新 ${formatJapaneseDate(day(3))}。これより前のページはありません`);
    });

    it('rewrites the URL to ?cover=front without reopening the notebook (FR-017)', async () => {
      const urls = serve({ [USERS]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 3)) });
      const { router } = renderRoutes(routes, ['/other', '/users/carol']);
      await screen.findByText('日記3');
      for (let i = 0; i < 3; i++) await flipPrev();
      expect(search(router)).toBe('?cover=front');
      await flipNext();
      expect(search(router)).toBe(`?date=${day(1)}`);
      expect(urls.filter((u) => u.includes('/notebook'))).toEqual([NOTEBOOK]);
    });

    it('opens ?cover=front with start=oldest and shows the cover with latestDate from the response (FR-017)', async () => {
      const urls = serve({ [USERS]: () => ({ status: 200, body: author }), [START]: () => slice(diaries(1, 3), false, false, '2026-02-20') });
      renderRoutes(routes, ['/users/carol?cover=front']);
      await waitFor(() => {
        expect(front()).not.toBeNull();
      });
      expect(front()?.textContent).toContain(`最新 ${formatJapaneseDate('2026-02-20')}`);
      expect(urls.filter((u) => u.includes('/notebook'))).toEqual([START]);
      expect((prevButton() as HTMLButtonElement).disabled).toBe(true);
      await flipNext();
      expect(screen.getByText('日記1')).toBeTruthy();
    });

    it('says there are no diaries for ?cover=front on an empty notebook (FR-019)', async () => {
      serve({ [USERS]: () => ({ status: 200, body: author }), [START]: () => slice([], false, false, null) });
      renderRoutes(routes, ['/users/carol?cover=front']);
      expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
      expect(front()).toBeNull();
      expect(screen.queryByRole('button', { name: '前のページ' })).toBeNull();
    });

    it.each(['cover=', 'cover=FRONT', 'cover=middle', 'cover=front&cover=back', 'cover=front&date=2026-01-02', 'cover=back&date=2026-01-02'])(
      'shows the unreadable-page sentence and no request for ?%s (T7、FR-017)',
      async (query) => {
        const urls = serve({ [USERS]: () => ({ status: 200, body: author }) });
        renderRoutes(routes, [`/users/carol?${query}`]);
        expect(await screen.findByText('このページは開けません。日記がないか、閲覧できません。')).toBeTruthy();
        expect(screen.getByRole('link', { name: '最新のページを開く' }).getAttribute('href')).toBe('/users/carol');
        expect(urls.some((u) => u.includes('/notebook'))).toBe(false);
      },
    );

    it('shows no cover while the older side is loading, failed or gone, and shows it when a retry finds nothing older (FR-015)', async () => {
      let calls = 0;
      const BEFORE = `/api/v1/users/carol/notebook?before=${day(8)}&limit=20`;
      serve({
        [USERS]: () => ({ status: 200, body: author }),
        [NOTEBOOK]: () => ok(diaries(8, 10), true),
        [BEFORE]: () => (++calls === 1 ? problem500 : slice([], false, false, day(10))),
      });
      renderUser();
      await screen.findByText('日記10');
      for (let i = 0; i < 3; i++) await flipPrev();
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(front()).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '再試行' }));
      await waitFor(() => {
        expect(front()).not.toBeNull();
      });
      expect(front()?.textContent).toContain(`最新 ${formatJapaneseDate(day(10))}`);
    });

    it('shows no cover and the unreadable sentence on 404 of the older side (FR-015)', async () => {
      serve({
        [USERS]: () => ({ status: 200, body: author }),
        [NOTEBOOK]: () => ok(diaries(8, 10), true),
        [`/api/v1/users/carol/notebook?before=${day(8)}&limit=20`]: () => problem404,
      });
      renderUser();
      await screen.findByText('日記10');
      for (let i = 0; i < 3; i++) await flipPrev();
      await waitFor(() => {
        expect(document.querySelector('.notebook__placeholder')?.textContent).toContain('読み込めません');
      });
      expect(front()).toBeNull();
    });

    it('draws a copy of the front cover in the turning frame, with nothing focusable in it (FR-016)', async () => {
      stubReducedMotion(false);
      const { container } = await openThree();
      await flipPrev();
      await flipPrev();
      endAnimation(container.querySelector('.notebook__leaf') as Element);
      await flipPrev();
      const frame = container.querySelector('.notebook__turn') as HTMLElement;
      expect(frame.getAttribute('aria-hidden')).toBe('true');
      expect(frame.hasAttribute('inert')).toBe(true);
      // 「前」: 出ていく最初のページを下に敷き、入ってくる表紙が回る
      expect(frame.querySelector('.notebook__under')?.textContent).toContain('日記1');
      expect(frame.querySelector('.notebook__leaf .cover-board--front')).not.toBeNull();
      expect(frame.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
      // 表紙から「次」: 表紙の写しが回る
      endAnimation(container.querySelector('.notebook__leaf') as Element);
      await flipNext();
      expect(container.querySelector('.notebook__leaf--next .cover-board--front')).not.toBeNull();
    });

    it('reopens the front cover when going back to ?cover=front (FR-017)', async () => {
      const urls = serve({
        [USERS]: () => ({ status: 200, body: author }),
        [START]: () => ok(diaries(1, 3), false, true),
        [withDateUrl(day(2))]: () => ok(diaries(1, 3)),
      });
      const { router } = renderRoutes(routes, ['/users/carol?cover=front']);
      await waitFor(() => {
        expect(front()).not.toBeNull();
      });
      await act(async () => {
        await router.navigate(`/users/carol?date=${day(2)}`);
      });
      expect(await screen.findByText('日記2')).toBeTruthy();
      expect(front()).toBeNull();
      await act(async () => {
        await router.navigate(-1);
      });
      await waitFor(() => {
        expect(front()).not.toBeNull();
      });
      expect(urls.filter((u) => u === START)).toHaveLength(2);
    });
  });

  describe('back cover', () => {
    it('flips to the back cover from the last page with the button, ArrowRight and a left swipe, and the cover has no user information (US3-1〜US3-3)', async () => {
      const { container } = await openThree();
      await flipNext();
      expect(back()).not.toBeNull();
      expect(back()?.textContent).toBe('');
      expect(back()?.querySelector('img, svg, a, button')).toBeNull();
      await flipPrev();
      await userEvent.keyboard('{ArrowRight}');
      expect(back()).not.toBeNull();
      await flipPrev();
      const stage = container.querySelector('.notebook__stage');
      if (!stage) throw new Error('no stage');
      fireEvent.pointerDown(stage, { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 100 });
      fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
      expect(back()).not.toBeNull();
    });

    it('disables next at the back cover, moves focus to the previous button, and ArrowRight does nothing (US3-4、US3-5)', async () => {
      await openThree();
      await flipNext();
      expect((nextButton() as HTMLButtonElement).disabled).toBe(true);
      expect(document.activeElement).toBe(prevButton());
      await userEvent.keyboard('{ArrowRight}');
      expect(back()).not.toBeNull();
      await flipPrev();
      expect(back()).toBeNull();
      expect(screen.getByText('日記3')).toBeTruthy();
    });

    it('announces the back cover (FR-018)', async () => {
      await openThree();
      await flipNext();
      expect(live()).toBe('裏表紙。これより後ろのページはありません');
    });

    it('rewrites the URL to ?cover=back, and opens ?cover=back with the latest request (FR-017)', async () => {
      const urls = serve({ [USERS]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 3)) });
      const { router } = renderRoutes(routes, ['/other', '/users/carol']);
      await screen.findByText('日記3');
      await flipNext();
      expect(search(router)).toBe('?cover=back');
      expect(urls.filter((u) => u.includes('/notebook'))).toEqual([NOTEBOOK]);
    });

    it('opens ?cover=back with limit=10 and shows the back cover', async () => {
      const urls = serve({ [USERS]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 3)) });
      renderRoutes(routes, ['/users/carol?cover=back']);
      await waitFor(() => {
        expect(back()).not.toBeNull();
      });
      expect(urls.filter((u) => u.includes('/notebook'))).toEqual([NOTEBOOK]);
      await flipPrev();
      expect(screen.getByText('日記3')).toBeTruthy();
    });

    it('shows no back cover while the newer side is loading or failed (FR-015)', async () => {
      let release: (r: { status: number; body: unknown }) => void = () => undefined;
      const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
        release = resolve;
      });
      const AFTER = `/api/v1/users/carol/notebook?after=${day(3)}&limit=20`;
      serve({ [USERS]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 3), false, true), [AFTER]: () => gate });
      renderUser();
      await screen.findByText('日記3');
      await flipNext();
      expect(back()).toBeNull();
      expect(document.querySelector('.notebook__placeholder')?.textContent).toBe('ページを読み込んでいます');
      await act(async () => {
        release(slice([], false, false, day(3)));
        await gate;
      });
      await waitFor(() => {
        expect(back()).not.toBeNull();
      });
    });

    it('shows no back cover when the newer side fails (FR-015)', async () => {
      serve({
        [USERS]: () => ({ status: 200, body: author }),
        [NOTEBOOK]: () => ok(diaries(1, 3), false, true),
        [`/api/v1/users/carol/notebook?after=${day(3)}&limit=20`]: () => problem500,
      });
      renderUser();
      await screen.findByText('日記3');
      await flipNext();
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(back()).toBeNull();
    });

    it('draws copies of the back cover in the turning frame (FR-016)', async () => {
      stubReducedMotion(false);
      const { container } = await openThree();
      await flipNext();
      // 次: 出ていく最後のページが回り、動かない層に裏表紙がある
      expect(container.querySelector('.notebook__leaf--next .diary-page')?.textContent).toContain('日記3');
      expect(container.querySelector('.notebook__page .cover-board--back')).not.toBeNull();
      endAnimation(container.querySelector('.notebook__leaf') as Element);
      await flipPrev();
      // 前: 出ていく裏表紙を下に敷き、入ってくる最後のページが回る
      const frame = container.querySelector('.notebook__turn') as HTMLElement;
      expect(frame.querySelector('.notebook__under .cover-board--back')).not.toBeNull();
      expect(frame.querySelector('.notebook__leaf--prev')?.textContent).toContain('日記3');
      expect(frame.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
    });
  });
});

// ---- 027 US4: 矢印のボタン ----

describe('Notebook arrow buttons (027 US4)', () => {
  beforeEach(() => {
    stubReducedMotion(true);
  });

  // 028 FR-001 による仕様変更(027 US4-1・FR-020 の置き換え): 矢印の行のボタンは「前のページ」「次のページ」の2つから、
  // 「表紙へ」「前のページ」「次のページ」「裏表紙へ」の4つになった。nav が stage より前にあることの確認は変えていない
  it('puts the page-flip navigation before the stage with the cover, previous, next and back cover buttons, in that order (US4-1、FR-020、028 FR-001)', async () => {
    const { container } = await openThree();
    const nav = screen.getByRole('navigation', { name: 'ページをめくる' });
    const stage = container.querySelector('.notebook__stage');
    expect(stage).not.toBeNull();
    // nav が stage より前(DOM の順で先)にある
    expect(nav.compareDocumentPosition(stage as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const buttons = within(nav).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['表紙へ', '前のページ', '次のページ', '裏表紙へ']);
    expect(within(nav).getAllByRole('button')).toHaveLength(4);
  });

  it('names the buttons by aria-label, with decorative svg icons and no visible text (US4-3)', async () => {
    await openThree();
    for (const name of ['前のページ', '次のページ']) {
      const button = screen.getByRole('button', { name });
      expect(button.getAttribute('aria-label')).toBe(name);
      expect(button.textContent).toBe('');
      const svg = button.querySelector('svg');
      expect(svg?.getAttribute('aria-hidden')).toBe('true');
      expect(svg?.getAttribute('focusable')).toBe('false');
    }
  });

  it('has no text button or sentence below the page (FR-020)', async () => {
    const { container } = await openThree();
    const stage = container.querySelector('.notebook__stage');
    const region = container.querySelector('.notebook');
    for (const child of Array.from(region?.children ?? [])) {
      if (child === stage || child.tagName === 'NAV') continue;
      expect(child.querySelector('button')).toBeNull();
    }
    expect(screen.queryByText('最初のページです')).toBeNull();
    expect(screen.queryByText('最後のページです')).toBeNull();
    // 「次のページ」「前のページ」の文字ボタンがページの下にない
    expect(region?.lastElementChild?.tagName).not.toBe('NAV');
  });

  it('marks the buttons with data-notebook-flip, and flips with the arrow keys while a button has focus (FR-020)', async () => {
    await openThree();
    for (const name of ['前のページ', '次のページ']) expect(screen.getByRole('button', { name }).hasAttribute('data-notebook-flip')).toBe(true);
    prevButton().focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByText('日記2')).toBeTruthy();
    nextButton().focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByText('日記3')).toBeTruthy();
  });
});

const withDateUrl = (date: string) => `/api/v1/users/carol/notebook?date=${date}&limit=10`;

// ---- 028: 表紙・裏表紙へ一度に移るボタン ----

describe('Notebook jump to the front and back cover (028)', () => {
  const USERS = '/api/v1/users/carol';
  const START = '/api/v1/users/carol/notebook?start=oldest&limit=10';
  const frontJump = () => screen.getByRole<HTMLButtonElement>('button', { name: '表紙へ' });
  const backJump = () => screen.getByRole<HTMLButtonElement>('button', { name: '裏表紙へ' });
  const front = () => document.querySelector('.cover-board--front');
  const back = () => document.querySelector('.cover-board--back');
  const live = () => document.querySelector('[aria-live="polite"]')?.textContent ?? '';
  const frame = () => document.querySelector('.notebook__turn');
  const routes = [{ path: '/users/:handle', element: signedIn(<UserPage />) }];
  const search = (router: { state: { location: { search: string } } }) => router.state.location.search;
  const reply = (r: { status: number; body?: unknown }) => () => r;

  /** 10件(1/1〜1/10)がすべて読み込み済みのノートを、1/10 で開く */
  async function openTen() {
    const urls = serve({ [USERS]: reply({ status: 200, body: author }), [NOTEBOOK]: reply(ok(diaries(1, 10))) });
    const view = renderUser();
    await screen.findByText('日記10');
    return { ...view, urls };
  }

  describe('buttons (US1-1、FR-001〜FR-004)', () => {
    beforeEach(() => {
      stubReducedMotion(true);
    });

    it('has the cover and back cover jump buttons marked as flip buttons, named by aria-label with decorative icons (FR-002、FR-003)', async () => {
      await openTen();
      for (const name of ['表紙へ', '裏表紙へ']) {
        const button = screen.getByRole('button', { name });
        expect(button.hasAttribute('data-notebook-flip')).toBe(true);
        expect(button.getAttribute('aria-label')).toBe(name);
        expect(button.textContent).toBe('');
        const svg = button.querySelector('svg');
        expect(svg?.getAttribute('aria-hidden')).toBe('true');
        expect(svg?.getAttribute('focusable')).toBe('false');
      }
    });

    it('jumps to the front cover from 1/10: ?cover=front with replace, the 027 sentence and no new request (FR-013、FR-016)', async () => {
      const urls = serve({ [USERS]: reply({ status: 200, body: author }), [NOTEBOOK]: reply(ok(diaries(1, 10))) });
      const { router } = renderRoutes(routes, ['/other-before', '/users/carol']);
      await screen.findByText('日記10');
      const before = urls.length;
      await userEvent.click(frontJump());
      expect(front()).not.toBeNull();
      expect(search(router)).toBe('?cover=front');
      expect(live()).toBe(`きゃろるさんのノートの表紙。最新 ${formatJapaneseDate(day(10))}。これより前のページはありません`);
      expect(urls).toHaveLength(before);
    });

    it('disables the cover button on the front cover and the back cover button on the back cover; they work from everywhere else (FR-004)', async () => {
      await openTen();
      expect(frontJump().disabled).toBe(false);
      expect(backJump().disabled).toBe(false);
      await userEvent.click(frontJump());
      expect(frontJump().disabled).toBe(true);
      expect(prevButton().hasAttribute('disabled')).toBe(true);
      expect(backJump().disabled).toBe(false);
      await userEvent.click(backJump());
      expect(back()).not.toBeNull();
      expect(backJump().disabled).toBe(true);
      expect(nextButton().hasAttribute('disabled')).toBe(true);
      expect(frontJump().disabled).toBe(false);
      expect(live()).toBe('裏表紙。これより後ろのページはありません');
    });

    it('moves the focus to the next button when the cover button is pressed with the keyboard and becomes unavailable (FR-017、SC-003)', async () => {
      await openTen();
      frontJump().focus();
      await userEvent.keyboard('{Enter}');
      expect(front()).not.toBeNull();
      expect(document.activeElement).toBe(nextButton());
      await userEvent.click(nextButton());
      expect(screen.getByText('日記1')).toBeTruthy();
    });

    it('moves the focus to the previous button when the back cover button is pressed with the keyboard (FR-017)', async () => {
      await openThree();
      backJump().focus();
      await userEvent.keyboard(' ');
      expect(back()).not.toBeNull();
      expect(document.activeElement).toBe(prevButton());
      await userEvent.click(prevButton());
      expect(screen.getByText('日記3')).toBeTruthy();
    });

    it('goes cover → back cover → cover, and back cover → previous page = 1/10 (US2-4、US2-5、FR-018)', async () => {
      await openTen();
      await userEvent.click(frontJump());
      await userEvent.click(backJump());
      expect(back()).not.toBeNull();
      await userEvent.click(prevButton());
      expect(screen.getByText('日記10')).toBeTruthy();
      await userEvent.click(backJump());
      await userEvent.click(frontJump());
      expect(front()).not.toBeNull();
      await userEvent.click(nextButton());
      expect(screen.getByText('日記1')).toBeTruthy();
    });

    it('flips one page with the arrow keys while the cover button has focus (Edge Cases)', async () => {
      await openTen();
      frontJump().focus();
      await userEvent.keyboard('{ArrowLeft}');
      expect(screen.getByText('日記9')).toBeTruthy();
    });

    it('has no cover buttons for a notebook with no diaries, own or other, and a ?cover=front URL shows the empty sentence (FR-005)', async () => {
      serve({ [USERS]: reply({ status: 200, body: author }), [NOTEBOOK]: reply(ok([])), [START]: reply(ok([])) });
      const { unmount } = renderUser();
      expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
      expect(screen.queryByRole('button', { name: '表紙へ' })).toBeNull();
      expect(screen.queryByRole('button', { name: '裏表紙へ' })).toBeNull();
      unmount();
      renderUser('/users/carol?cover=front');
      expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
      expect(screen.queryByRole('button', { name: '表紙へ' })).toBeNull();
    });
  });

  describe('the riffle of leaves (US1-2、US1-4、US1-7、US1-8、US2-1、US2-6、FR-007〜FR-009)', () => {
    beforeEach(() => {
      stubReducedMotion(false);
    });

    it('front: three blank leaves then the front cover copy, nothing readable or focusable, ended only by the last leaf (FR-009、T7)', async () => {
      const { container } = await openTen();
      await userEvent.click(frontJump());
      const turn = frame() as HTMLElement;
      expect(turn.getAttribute('aria-hidden')).toBe('true');
      expect(turn.hasAttribute('inert')).toBe(true);
      const leaves = Array.from(turn.querySelectorAll('.notebook__leaf'));
      expect(leaves).toHaveLength(4);
      expect(leaves.map((l) => l.classList.contains('notebook__leaf--blank'))).toEqual([true, true, true, false]);
      expect(leaves.map((l) => l.classList.contains('notebook__leaf--prev'))).toEqual([true, true, true, true]);
      for (const [i, leaf] of leaves.entries()) expect(leaf.classList.contains(`notebook__leaf--order-${String(i)}`)).toBe(true);
      for (const blank of leaves.slice(0, 3)) {
        expect(blank.textContent).toBe('');
        expect(blank.querySelector('article, time, button, a')).toBeNull();
      }
      expect(leaves[3]?.querySelector('.cover-board--front')).not.toBeNull();
      // 下に敷く紙は、出ていく 1/10
      expect(turn.querySelector('.notebook__under')?.textContent).toContain('日記10');
      // 日記の日付・文章・タグ・いいねの文字が、白紙にない(1/10 以外の日記の内容がどこにもない)
      for (let n = 1; n <= 9; n++) expect(turn.textContent).not.toMatch(new RegExp(`日記${String(n)}(?!\\d)`));
      expect(turn.querySelectorAll('button, input, select, textarea, [tabindex], a')).toHaveLength(0);
      expect(turn.querySelector('.card-reactions')).toBeNull();
      // 最後の紙以外の終わりでは片付けない
      endAnimation(leaves[0] as Element);
      endAnimation(leaves[2] as Element);
      expect(container.querySelector('.notebook__turn')).not.toBeNull();
      endAnimation(leaves[3] as Element);
      expect(container.querySelector('.notebook__turn')).toBeNull();
    });

    it('front from 1/1 is a single leaf, the same as the previous button (US1-8、FR-008)', async () => {
      await openTen();
      for (let i = 0; i < 9; i++) {
        await userEvent.click(prevButton());
        endAnimation(document.querySelector('.notebook__leaf') as Element);
      }
      expect(screen.getByText('日記1')).toBeTruthy();
      await userEvent.click(frontJump());
      expect(document.querySelectorAll('.notebook__turn .notebook__leaf')).toHaveLength(1);
      expect(front()).not.toBeNull();
    });

    it('back from 1/2: the 1/2 copy on top, then three blank leaves, all turning next (US2-1)', async () => {
      await openThree();
      await userEvent.click(prevButton());
      endAnimation(document.querySelector('.notebook__leaf') as Element);
      await userEvent.click(backJump());
      const leaves = Array.from((frame() as HTMLElement).querySelectorAll('.notebook__leaf'));
      expect(leaves).toHaveLength(4);
      expect(leaves.map((l) => l.classList.contains('notebook__leaf--blank'))).toEqual([true, true, true, false]);
      expect(leaves.every((l) => l.classList.contains('notebook__leaf--next'))).toBe(true);
      // DOM の順は返る順の逆(最初に返る 1/2 が一番上 = 最後)
      expect(leaves.map((l) => l.className.match(/order-(\d)/)?.[1])).toEqual(['3', '2', '1', '0']);
      expect(leaves[3]?.textContent).toContain('日記2');
      expect(back()).not.toBeNull();
      // 動きの終わりは、最後に返る紙(order-3 = 先頭の白紙)
      endAnimation(leaves[3] as Element);
      expect(frame()).not.toBeNull();
      endAnimation(leaves[0] as Element);
      expect(frame()).toBeNull();
    });

    it('back from the front cover: the front cover copy is the top leaf (US2-2)', async () => {
      await openThree();
      for (let i = 0; i < 3; i++) {
        await userEvent.click(prevButton());
        endAnimation(document.querySelector('.notebook__leaf') as Element);
      }
      expect(front()).not.toBeNull();
      await userEvent.click(backJump());
      const leaves = Array.from((frame() as HTMLElement).querySelectorAll('.notebook__leaf'));
      expect(leaves).toHaveLength(4);
      expect(leaves[3]?.querySelector('.cover-board--front')).not.toBeNull();
      expect(back()).not.toBeNull();
    });

    it('back from 1/10 is a single leaf (US2-6)', async () => {
      await openTen();
      await userEvent.click(backJump());
      expect(document.querySelectorAll('.notebook__turn .notebook__leaf')).toHaveLength(1);
    });
  });

  describe('reading the end, failing, cancelling and reduced motion (US3、FR-011、FR-014、FR-015)', () => {
    beforeEach(() => {
      stubReducedMotion(true);
    });
    const BEFORE = (n: number) => `/api/v1/users/carol/notebook?before=${day(n)}&limit=20`;

    /** 30件のうち最新の 10件(1/21〜1/30)で開く。古い側の端は未確認 */
    function openThirty(start: () => Reply) {
      const urls = serve({ [USERS]: reply({ status: 200, body: author }), [NOTEBOOK]: reply(ok(diaries(21, 30), true)), [START]: start });
      return urls;
    }

    it('reads only the oldest end once, with no before= request, then shows the front cover (US3-2、FR-014、SC-006、T2)', async () => {
      const urls = openThirty(reply(ok(diaries(1, 10), false, true)));
      renderUser();
      await screen.findByText('日記30');
      await userEvent.click(frontJump());
      await waitFor(() => {
        expect(front()).not.toBeNull();
      });
      expect(urls.filter((u) => u === START)).toHaveLength(1);
      expect(urls.some((u) => u.includes('before='))).toBe(false);
      expect(frontJump().disabled).toBe(true);
      // 古い側の端が確認でき、新しい側にはまだ続きがある
      await userEvent.click(nextButton());
      expect(screen.getByText('日記1')).toBeTruthy();
      // 28 の紙に、読み込み中に戻っていない(置き換えられた範囲にだけ日記1〜10がある)
      expect(screen.queryByText('日記30')).toBeNull();
    });

    it('shows the loading placeholder, not the cover, while reading, and ignores repeated presses (FR-014、FR-015)', async () => {
      let release: (r: { status: number; body: unknown }) => void = () => undefined;
      const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
        release = resolve;
      });
      const urls = openThirty(() => gate);
      renderUser();
      await screen.findByText('日記30');
      await userEvent.click(frontJump());
      await userEvent.click(frontJump());
      await userEvent.click(frontJump());
      expect(front()).toBeNull();
      expect(document.querySelector('.notebook__placeholder')?.textContent).toBe('ページを読み込んでいます');
      expect(live()).toBe('ページを読み込んでいます');
      expect(urls.filter((u) => u === START)).toHaveLength(1);
      await act(async () => {
        release(ok(diaries(1, 10), false, true));
        await gate;
      });
      await waitFor(() => {
        expect(front()).not.toBeNull();
      });
    });

    it('does not show the cover when the read fails: shows the failure and a retry that repeats the same request, then the cover (US3-3、SC-005)', async () => {
      let answer: { status: number; body?: unknown } = problem500;
      const urls = openThirty(() => answer);
      renderUser();
      await screen.findByText('日記30');
      await userEvent.click(frontJump());
      expect(await screen.findByRole('button', { name: '再試行' })).toBeTruthy();
      expect(front()).toBeNull();
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(live()).toBe('ページを読み込めませんでした');
      answer = ok(diaries(1, 10), false, true);
      await userEvent.click(screen.getByRole('button', { name: '再試行' }));
      await waitFor(() => {
        expect(front()).not.toBeNull();
      });
      expect(urls.filter((u) => u === START)).toHaveLength(2);
      expect(urls.some((u) => u.includes('before='))).toBe(false);
    });

    it('says the notebook may no longer be viewable on 404 (FR-015)', async () => {
      openThirty(reply(problem404));
      renderUser();
      await screen.findByText('日記30');
      await userEvent.click(frontJump());
      await waitFor(() => {
        expect(document.querySelector('.notebook__placeholder')?.textContent).toBe('この先のページは読み込めません。閲覧できなくなった可能性があります。');
      });
      expect(front()).toBeNull();
    });

    it('back cover: opened at ?cover=front, the newest end is read with limit=10; a failure shows no back cover (US3-4、SC-005)', async () => {
      let answer: { status: number; body?: unknown } = problem500;
      const urls = serve({
        [USERS]: reply({ status: 200, body: author }),
        [START]: reply(ok(diaries(1, 10), false, true)),
        [NOTEBOOK]: () => answer,
      });
      renderUser('/users/carol?cover=front');
      await screen.findByRole('button', { name: '裏表紙へ' });
      expect(front()).not.toBeNull();
      await userEvent.click(backJump());
      expect(await screen.findByRole('button', { name: '再試行' })).toBeTruthy();
      expect(back()).toBeNull();
      expect(urls.filter((u) => u === NOTEBOOK)).toHaveLength(1);
      answer = ok(diaries(21, 30), true, false);
      await userEvent.click(screen.getByRole('button', { name: '再試行' }));
      await waitFor(() => {
        expect(back()).not.toBeNull();
      });
      expect(urls.filter((u) => u === NOTEBOOK)).toHaveLength(2);
      expect(backJump().disabled).toBe(true);
    });

    it('a response that still has older diaries does not become the cover (T3)', async () => {
      const urls = openThirty(reply(ok(diaries(11, 20), true, true)));
      renderUser();
      await screen.findByText('日記30');
      await userEvent.click(frontJump());
      // 表紙にならず、続きの先読みで隣の日記が出る(古い側の仮のページは、先読みの結果で日記に変わる)
      await waitFor(() => {
        expect(urls.some((u) => u.includes('before='))).toBe(true);
      });
      expect(front()).toBeNull();
      expect(frontJump().disabled).toBe(false);
    });

    it('cancels the read when the next button is pressed: the oldest loaded page (1/21) is shown and a late response does not move to the cover (L3、FR-015)', async () => {
      let release: (r: { status: number; body: unknown }) => void = () => undefined;
      const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
        release = resolve;
      });
      const urls = serve({
        [USERS]: reply({ status: 200, body: author }),
        [NOTEBOOK]: reply(ok(diaries(21, 30), true)),
        [START]: () => gate,
        [BEFORE(21)]: reply(ok(diaries(1, 20))),
      });
      renderUser();
      await screen.findByText('日記30');
      await userEvent.click(frontJump());
      await userEvent.click(nextButton());
      expect(screen.getByText('日記21')).toBeTruthy();
      await act(async () => {
        release(ok(diaries(1, 10), false, true));
        await gate;
      });
      expect(screen.getByText('日記21')).toBeTruthy();
      expect(front()).toBeNull();
      expect(urls.filter((u) => u === START)).toHaveLength(1);
    });

    it('keeps the confirmed cover when a prefetch that started earlier fails afterwards (review: a stale failure is dropped like a stale success)', async () => {
      let fail: (r: { status: number; body: unknown }) => void = () => undefined;
      const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
        fail = resolve;
      });
      serve({
        [USERS]: reply({ status: 200, body: author }),
        [NOTEBOOK]: reply(ok(diaries(21, 30), true)),
        [START]: reply(ok(diaries(1, 10), false, true)),
        [BEFORE(21)]: () => gate,
      });
      renderUser();
      await screen.findByText('日記30');
      // 古い側の端から3ページ以内に入ると、先読み(before=)が始まり、応答はまだ返らない
      for (let i = 0; i < 7; i++) await userEvent.click(prevButton());
      expect(screen.getByText('日記23')).toBeTruthy();
      await userEvent.click(frontJump());
      await waitFor(() => {
        expect(front()).not.toBeNull();
      });
      await act(async () => {
        fail(problem500);
        await gate;
      });
      expect(front()).not.toBeNull();
      expect(document.querySelector('.notebook__placeholder')).toBeNull();
      expect(screen.queryByRole('button', { name: '再試行' })).toBeNull();
    });

    it('drops a response that arrives after leaving the screen', async () => {
      let release: (r: { status: number; body: unknown }) => void = () => undefined;
      const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
        release = resolve;
      });
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      openThirty(() => gate);
      const { unmount } = renderUser();
      await screen.findByText('日記30');
      await userEvent.click(frontJump());
      unmount();
      await act(async () => {
        release(ok(diaries(1, 10), false, true));
        await gate;
      });
      expect(error).not.toHaveBeenCalled();
    });

    it('moves the focus to the next button once the cover is shown after a read (FR-017)', async () => {
      openThirty(reply(ok(diaries(1, 10), false, true)));
      renderUser();
      await screen.findByText('日記30');
      frontJump().focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => {
        expect(front()).not.toBeNull();
      });
      expect(document.activeElement).toBe(nextButton());
    });

    it('makes no frame with reduced motion and goes straight to the cover and the back cover (US3-1、FR-012)', async () => {
      await openTen();
      await userEvent.click(frontJump());
      expect(frame()).toBeNull();
      expect(front()).not.toBeNull();
      await userEvent.click(backJump());
      expect(frame()).toBeNull();
      expect(back()).not.toBeNull();
    });
  });

  describe('flipping during the riffle (US3-5、FR-011)', () => {
    beforeEach(() => {
      stubReducedMotion(false);
    });

    it.each([
      ['the next button', () => userEvent.click(nextButton())],
      ['ArrowRight', () => userEvent.keyboard('{ArrowRight}')],
      [
        'a left swipe',
        () => {
          const stage = document.querySelector('.notebook__stage') as Element;
          fireEvent.pointerDown(stage, { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 100 });
          fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
          return Promise.resolve();
        },
      ],
    ])('shows 1/1 (the page after the cover) when %s is used mid-riffle', async (_name, act1) => {
      await openTen();
      await userEvent.click(frontJump());
      expect(frame()).not.toBeNull();
      await act1();
      // めくりの枠の写しではなく、ページに表紙がない
      expect(document.querySelector('.notebook__page .cover-board--front')).toBeNull();
      expect(screen.getByText('日記1', { selector: '.notebook__page *' })).toBeTruthy();
      expect(document.querySelectorAll('.notebook__turn')).toHaveLength(1);
    });
  });
});

// ---- 030: 表紙・裏表紙へ一度にめくるときの枠の大きさ ----

describe('Notebook turn frame size (030)', () => {
  const USERS = '/api/v1/users/carol';
  const START = '/api/v1/users/carol/notebook?start=oldest&limit=10';
  const rect = (top: number, left: number, width: number, height: number) =>
    ({ top, left, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

  /** jsdom は寸法を持たないため、ノートの要素ごとに矩形を差し替える(出ていく日記 600px、表紙 453px、仮のページ 96px) */
  function stubBoxes() {
    const empty = rect(0, 0, 0, 0);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('notebook__stage')) return rect(0, 0, 360, 2000);
      if (this.classList.contains('notebook__placeholder')) return rect(32, 0, 360, 96);
      if (this.classList.contains('cover-board')) return rect(60, 12, 340, 453);
      if (this.classList.contains('diary-page')) return rect(60, 12, 340, 600);
      return empty;
    });
  }

  const frameBox = () => {
    const style = (document.querySelector('.notebook__turn') as HTMLElement).style;
    return [style.top, style.left, style.width, style.height];
  };
  const stage = () => document.querySelector('.notebook__stage') as HTMLElement;

  beforeEach(() => {
    stubReducedMotion(false);
    stubBoxes();
  });

  /** 日記 30件のうち最新 10件で開き、古い側の端は未確認。start=oldest の応答は release で流す */
  async function openAndPressFront() {
    let release: (r: { status: number; body: unknown }) => void = () => undefined;
    const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
      release = resolve;
    });
    serve({
      [USERS]: () => ({ status: 200, body: author }),
      [NOTEBOOK]: () => ok(diaries(21, 30), true),
      [START]: () => gate,
    });
    renderUser();
    await screen.findByText('日記30');
    await userEvent.click(screen.getByRole('button', { name: '表紙へ' }));
    return { release: () => act(async () => { release(ok(diaries(1, 10), false, true)); await gate; }) };
  }

  it('(a) uses the outgoing diary box while the still layer is the loading placeholder (D1)', async () => {
    await openAndPressFront();
    expect(document.querySelector('.notebook__placeholder')).not.toBeNull();
    expect(frameBox()).toEqual(['60px', '12px', '340px', '600px']);
  });

  it('(b) re-measures to the cover box when the cover appears, keeping the same frame and leaf elements (D2)', async () => {
    const { release } = await openAndPressFront();
    const turn = document.querySelector('.notebook__turn');
    const leaf = document.querySelector('.notebook__leaf');
    await release();
    await waitFor(() => {
      expect(document.querySelector('.cover-board--front')).not.toBeNull();
    });
    expect(document.querySelector('.notebook__turn')).toBe(turn);
    expect(document.querySelector('.notebook__leaf')).toBe(leaf);
    expect(frameBox()).toEqual(['60px', '12px', '340px', '453px']);
  });

  it('(c) keeps the stage tall enough for the frame during the turn and drops it after the last leaf ends (D4)', async () => {
    const { release } = await openAndPressFront();
    expect(stage().style.minHeight).toBe('660px');
    await release();
    await waitFor(() => {
      expect(document.querySelector('.cover-board--front')).not.toBeNull();
    });
    expect(stage().style.minHeight).toBe('513px');
    const leaves = document.querySelectorAll('.notebook__leaf');
    endAnimation(leaves[leaves.length - 1] as Element);
    expect(document.querySelector('.notebook__turn')).toBeNull();
    expect(stage().style.minHeight).toBe('');
  });

  describe('single-sheet turns keep their frame (US3、D8、FR-005)', () => {
    it('(a) prev and next onto a diary: the frame is the destination diary box, as before the fix', async () => {
      const { container } = await openThree();
      await flipPrev();
      expect(frameBox()).toEqual(['60px', '12px', '340px', '600px']);
      endAnimation(container.querySelector('.notebook__leaf') as Element);
      await flipNext();
      expect(frameBox()).toEqual(['60px', '12px', '340px', '600px']);
    });

    it('(b) prev onto a loading placeholder: the frame is the outgoing diary box with one blank leaf (D1 (2))', async () => {
      let release: (r: { status: number; body: unknown }) => void = () => undefined;
      const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
        release = resolve;
      });
      const before = `/api/v1/users/carol/notebook?before=${day(8)}&limit=20`;
      serve({ [USERS]: () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(8, 10), true), [before]: () => gate });
      renderUser();
      await screen.findByText('日記10');
      await flipPrev();
      await flipPrev();
      await flipPrev();
      expect(document.querySelector('.notebook__placeholder')).not.toBeNull();
      expect(frameBox()).toEqual(['60px', '12px', '340px', '600px']);
      expect(document.querySelectorAll('.notebook__leaf--blank')).toHaveLength(1);
      await act(async () => {
        release(ok(diaries(1, 7)));
        await gate;
      });
    });
  });
});

// 035 contracts/ui.md §1・§2: 表紙の飾りの受け渡しと「表紙を編集」の入り口
describe('Notebook cover decorations (035)', () => {
  const decorations = [
    { kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 },
    { kind: 'emoji', text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
  ];
  const routes = [{ path: '/users/:handle', element: signedIn(<UserPage />) }];
  const withCover = (items: unknown[], cover: unknown[], hasNewer = false) => ({
    status: 200,
    body: { items, hasOlder: false, hasNewer, latestDate: (items.at(-1) as { date?: string } | undefined)?.date ?? null, coverDecorations: cover, backCoverDecorations: [] },
  });
  const mineItem = (date: string, body: string) => item(date, body, { author: { handle: 'alice', nickname: 'ありす', hasAvatar: false }, canLike: false });
  const MINE = '/api/v1/users/alice';
  const mineUser = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
  const START_MINE = `${MINE}/notebook?start=oldest&limit=10`;
  const START_CAROL = '/api/v1/users/carol/notebook?start=oldest&limit=10';
  const frontBoard = () => document.querySelector('.cover-board--front');
  const editLink = () => screen.queryByRole('link', { name: '表紙を編集' });

  beforeEach(() => {
    stubReducedMotion(true);
  });

  it('draws the response decorations on the cover of the notebook (FR-015)', async () => {
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [START_CAROL]: () => withCover([diaries(1, 1)[0]], decorations) });
    renderRoutes(routes, ['/users/carol?cover=front']);
    await waitFor(() => {
      expect(frontBoard()).not.toBeNull();
    });
    const shown = [...(frontBoard()?.querySelectorAll('.cover-decorations .cover-decoration') ?? [])].map((e) => e.textContent);
    expect(shown).toEqual(['2027年の日記', '🌸']);
  });

  it('draws the decorations on the cover copy of the page turn, inside the aria-hidden frame (FR-015)', async () => {
    stubReducedMotion(false);
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [START_CAROL]: () => withCover(diaries(1, 2), decorations, false) });
    renderRoutes(routes, ['/users/carol?cover=front']);
    await waitFor(() => {
      expect(frontBoard()).not.toBeNull();
    });
    await flipNext();
    const copy = document.querySelector('.notebook__turn[aria-hidden="true"] .cover-board--front');
    expect(copy).not.toBeNull();
    expect([...(copy?.querySelectorAll('.cover-decoration') ?? [])].map((e) => e.textContent)).toEqual(['2027年の日記', '🌸']);
  });

  describe('the "表紙を編集" link (FR-001, FR-002)', () => {
    const serveMine = () =>
      serve({ [MINE]: () => ({ status: 200, body: mineUser }), [START_MINE]: () => withCover([mineItem('2026-01-01', 'ついたち')], decorations) });

    it('is shown on the own cover only, outside the cover board', async () => {
      serveMine();
      renderRoutes(routes, ['/users/alice?cover=front']);
      await waitFor(() => {
        expect(frontBoard()).not.toBeNull();
      });
      const link = await screen.findByRole('link', { name: '表紙を編集' });
      expect(link.getAttribute('href')).toBe('/cover/edit');
      expect(frontBoard()?.contains(link)).toBe(false);
    });

    it('is not shown on a diary page', async () => {
      serveMine();
      renderRoutes(routes, ['/users/alice?cover=front']);
      await screen.findByRole('link', { name: '表紙を編集' });
      await flipNext();
      expect(screen.getByText('ついたち')).toBeTruthy();
      expect(editLink()).toBeNull();
    });

    describe('"すべての飾りを消す" (US2-3, FR-008)', () => {
      const PUT_COVER = 'PUT /api/v1/me/cover';
      const clearButton = () => screen.queryByRole('button', { name: 'すべての飾りを消す' });
      const openMine = async (cover: unknown[], extra: Record<string, () => Reply> = {}) => {
        const urls = serve({
          [MINE]: () => ({ status: 200, body: mineUser }),
          [START_MINE]: () => withCover([mineItem('2026-01-01', 'ついたち')], cover),
          ...extra,
        });
        renderRoutes(routes, ['/users/alice?cover=front']);
        await waitFor(() => {
          expect(frontBoard()).not.toBeNull();
        });
        return urls;
      };

      it('is outside the cover board, and asks for confirmation; cancelling sends nothing', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        const urls = await openMine(decorations);
        const button = await screen.findByRole('button', { name: 'すべての飾りを消す' });
        expect(frontBoard()?.contains(button)).toBe(false);
        await userEvent.click(button);
        expect(confirm).toHaveBeenCalledWith('表紙の飾りをすべて消します。元に戻せません。消しますか?');
        expect(urls.some((u) => u.includes('/me/cover'))).toBe(false);
        expect(frontBoard()?.querySelectorAll('.cover-decoration')).toHaveLength(2);
      });

      it('PUTs an empty set on confirmation and shows the plain cover', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        let sent: unknown;
        vi.stubGlobal('fetch', ((input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
          if (url === '/api/v1/me') return reply(200, { handle: 'alice', nickname: 'ありす', email: 'a@example.com', visibility: 'private', hasAvatar: false, hasPassword: false, passwordChangedAt: null });
          if (url === MINE) return reply(200, mineUser);
          if (url === START_MINE) return reply(200, withCover([mineItem('2026-01-01', 'ついたち')], decorations).body);
          if (url === '/api/v1/me/cover' && init?.method === 'PUT') {
            sent = JSON.parse(init.body as string);
            return reply(200, { decorations: [] });
          }
          return Promise.reject(new TypeError(`unexpected fetch ${url}`));
        }));
        renderRoutes(routes, ['/users/alice?cover=front']);
        await userEvent.click(await screen.findByRole('button', { name: 'すべての飾りを消す' }));
        await waitFor(() => {
          expect(frontBoard()?.querySelector('.cover-decorations')).toBeNull();
        });
        expect(sent).toEqual({ decorations: [] });
        expect(clearButton()).toBeNull();
      });

      // レビュー指摘(PR #43): 消す前に出した要求の応答が、消した後に届いても、飾りを描き直さない
      it('does not draw the cleared decorations again when an older response arrives after clearing', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        let release: (value: { status: number; body?: unknown }) => void = () => undefined;
        const slow = new Promise<{ status: number; body?: unknown }>((resolve) => {
          release = resolve;
        });
        await openMine(decorations, {
          [START_MINE]: () => withCover([mineItem('2026-01-01', 'ついたち')], decorations, true),
          [`${MINE}/notebook?after=2026-01-01&limit=20`]: () => slow,
          [PUT_COVER]: () => ({ status: 200, body: { decorations: [] } }),
        });
        // 新しい側の先読み(開くと自動で出る)を待たせたまま、飾りをすべて消す
        await userEvent.click(await screen.findByRole('button', { name: 'すべての飾りを消す' }));
        await waitFor(() => {
          expect(frontBoard()?.querySelector('.cover-decorations')).toBeNull();
        });
        await act(async () => {
          release(withCover([mineItem('2026-01-01', 'ついたち')], decorations));
          await slow;
        });
        expect(document.querySelector('.cover-decoration')).toBeNull();
        expect(screen.queryByRole('button', { name: 'すべての飾りを消す' })).toBeNull();
      });

      it('shows the reason and keeps the decorations when it fails', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        await openMine(decorations, { [PUT_COVER]: () => problem500 });
        await userEvent.click(await screen.findByRole('button', { name: 'すべての飾りを消す' }));
        expect((await screen.findByRole('alert')).textContent).toBe('サーバーでエラーが発生しました');
        expect(frontBoard()?.querySelectorAll('.cover-decoration')).toHaveLength(2);
      });

      it('is not shown for a cover without decorations, or for another user', async () => {
        await openMine([]);
        await screen.findByRole('link', { name: '表紙を編集' });
        expect(clearButton()).toBeNull();
      });
    });

    it("is not shown on another user's cover", async () => {
      serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [START_CAROL]: () => withCover([diaries(1, 1)[0]], decorations) });
      renderRoutes(routes, ['/users/carol?cover=front']);
      await waitFor(() => {
        expect(frontBoard()).not.toBeNull();
      });
      expect(editLink()).toBeNull();
    });
  });
});

// 038 contracts/ui.md §1・§2: 裏表紙の飾りの受け渡し、「裏表紙を編集」の入り口、裏表紙の全消去
describe('Notebook back cover decorations (038)', () => {
  const front = [{ kind: 'text', text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 }];
  const back = [
    { kind: 'text', text: 'おしまい', x: 0.5, y: 0.8, size: 0.12 },
    { kind: 'emoji', text: '🌙', x: 0.7, y: 0.1, size: 0.2 },
  ];
  const routes = [{ path: '/users/:handle', element: signedIn(<UserPage />) }];
  const withBoth = (items: unknown[], cover: unknown, backCover: unknown, hasNewer = false) => ({
    status: 200,
    body: { items, hasOlder: false, hasNewer, latestDate: (items.at(-1) as { date?: string } | undefined)?.date ?? null, coverDecorations: cover, backCoverDecorations: backCover },
  });
  const mineItem = (date: string, body: string) => item(date, body, { author: { handle: 'alice', nickname: 'ありす', hasAvatar: false }, canLike: false });
  const MINE = '/api/v1/users/alice';
  const mineUser = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
  const LATEST_MINE = `${MINE}/notebook?limit=10`;
  const LATEST_CAROL = '/api/v1/users/carol/notebook?limit=10';
  const backBoard = () => document.querySelector('.notebook__page .cover-board--back');
  const frontBoard = () => document.querySelector('.notebook__page .cover-board--front');
  const editLink = () => screen.queryByRole('link', { name: '裏表紙を編集' });
  const shownIn = (board: Element | null) => [...(board?.querySelectorAll('.cover-decorations .cover-decoration') ?? [])].map((e) => e.textContent);

  beforeEach(() => {
    stubReducedMotion(true);
  });

  const serveMine = (cover: unknown = front, backCover: unknown = back, extra: Record<string, () => Reply> = {}) =>
    serve({ [MINE]: () => ({ status: 200, body: mineUser }), [LATEST_MINE]: () => withBoth([mineItem('2026-01-01', 'ついたち')], cover, backCover), ...extra });

  it('draws the back decorations on the back cover, not the front ones (US2-4)', async () => {
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [LATEST_CAROL]: () => withBoth([diaries(1, 1)[0]], front, back) });
    renderRoutes(routes, ['/users/carol?cover=back']);
    await waitFor(() => {
      expect(backBoard()).not.toBeNull();
    });
    expect(shownIn(backBoard())).toEqual(['おしまい', '🌙']);
    expect(backBoard()?.querySelector('.cover-decorations')?.getAttribute('aria-label')).toBe('裏表紙の飾り');
  });

  it('draws the back decorations on the back cover copy of the page turn, inside the aria-hidden frame', async () => {
    stubReducedMotion(false);
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [LATEST_CAROL]: () => withBoth(diaries(1, 2), front, back) });
    renderRoutes(routes, ['/users/carol?cover=back']);
    await waitFor(() => {
      expect(backBoard()).not.toBeNull();
    });
    // 裏表紙から前のページへめくると、出ていく紙として裏表紙の写しが描かれる
    await userEvent.click(screen.getByRole('button', { name: '前のページ' }));
    const copy = document.querySelector('.notebook__turn[aria-hidden="true"] .cover-board--back');
    expect(copy).not.toBeNull();
    expect(shownIn(copy)).toEqual(['おしまい', '🌙']);
  });

  it('shows the 裏表紙を編集 link on the own back cover only, outside the board', async () => {
    serveMine();
    renderRoutes(routes, ['/users/alice?cover=back']);
    await waitFor(() => {
      expect(backBoard()).not.toBeNull();
    });
    const link = await screen.findByRole('link', { name: '裏表紙を編集' });
    expect(link.getAttribute('href')).toBe('/back-cover/edit');
    expect(backBoard()?.contains(link)).toBe(false);
    expect(screen.queryByRole('link', { name: '表紙を編集' })).toBeNull();
  });

  it('does not show it on the cover or on a diary page, and the cover link is not shown on the back cover', async () => {
    serveMine(front, back, { [`${MINE}/notebook?date=2026-01-01&limit=10`]: () => withBoth([mineItem('2026-01-01', 'ついたち')], front, back) });
    renderRoutes(routes, ['/users/alice?date=2026-01-01']);
    await screen.findByText('ついたち');
    expect(editLink()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '裏表紙へ' }));
    await screen.findByRole('link', { name: '裏表紙を編集' });
    expect(screen.queryByRole('link', { name: '表紙を編集' })).toBeNull();
  });

  it("is not shown on another user's back cover", async () => {
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [LATEST_CAROL]: () => withBoth([diaries(1, 1)[0]], front, back) });
    renderRoutes(routes, ['/users/carol?cover=back']);
    await waitFor(() => {
      expect(backBoard()).not.toBeNull();
    });
    expect(editLink()).toBeNull();
    expect(screen.queryByRole('button', { name: 'すべての飾りを消す' })).toBeNull();
  });

  it('shows the entry on the own back cover of a notebook with no diaries (research §6)', async () => {
    serve({ [MINE]: () => ({ status: 200, body: mineUser }), [LATEST_MINE]: () => withBoth([], [], back) });
    renderRoutes(routes, ['/users/alice?cover=back']);
    await waitFor(() => {
      expect(backBoard()).not.toBeNull();
    });
    expect(await screen.findByRole('link', { name: '裏表紙を編集' })).toBeTruthy();
    expect(shownIn(backBoard())).toEqual(['おしまい', '🌙']);
  });

  it('shows a load failure when backCoverDecorations breaks the rules (constitution VIII)', async () => {
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [LATEST_CAROL]: () => withBoth([diaries(1, 1)[0]], front, [{ kind: 'text', text: 'x', x: 9, y: 0.5, size: 0.1 }]) });
    renderRoutes(routes, ['/users/carol']);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(backBoard()).toBeNull();
  });

  describe('"すべての飾りを消す" on the back cover (US2-2)', () => {
    const PUT_BACK = 'PUT /api/v1/me/back-cover';
    const PUT_FRONT = 'PUT /api/v1/me/cover';
    const clearButton = () => screen.queryByRole('button', { name: 'すべての飾りを消す' });
    const openBack = async (extra: Record<string, () => Reply> = {}, cover: unknown = front, backCover: unknown = back) => {
      const urls = serveMine(cover, backCover, extra);
      renderRoutes(routes, ['/users/alice?cover=back']);
      await waitFor(() => {
        expect(backBoard()).not.toBeNull();
      });
      return urls;
    };

    it('is outside the board, asks with the back cover wording, and cancelling sends nothing', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      const urls = await openBack();
      const button = await screen.findByRole('button', { name: 'すべての飾りを消す' });
      expect(backBoard()?.contains(button)).toBe(false);
      await userEvent.click(button);
      expect(confirm).toHaveBeenCalledWith('裏表紙の飾りをすべて消します。元に戻せません。消しますか?');
      expect(urls.some((u) => u.includes('/me/'))).toBe(false);
      expect(shownIn(backBoard())).toHaveLength(2);
    });

    it('PUTs an empty set to /me/back-cover only, and keeps the front decorations', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const urls = await openBack({
        [PUT_BACK]: () => ({ status: 200, body: { decorations: [] } }),
        [`${MINE}/notebook?start=oldest&limit=10`]: () => withBoth([mineItem('2026-01-01', 'ついたち')], front, []),
      });
      await userEvent.click(await screen.findByRole('button', { name: 'すべての飾りを消す' }));
      await waitFor(() => {
        expect(backBoard()?.querySelector('.cover-decorations')).toBeNull();
      });
      expect(urls.filter((u) => u.includes('/me/'))).toEqual(['/api/v1/me/back-cover']);
      expect(clearButton()).toBeNull();
      // 表紙の飾りは残る
      await userEvent.click(screen.getByRole('button', { name: '表紙へ' }));
      await waitFor(() => {
        expect(frontBoard()).not.toBeNull();
      });
      expect(shownIn(frontBoard())).toEqual(['2027年の日記']);
    });

    it('shows the failure under the back cover and keeps the decorations', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      await openBack({ [PUT_BACK]: () => problem500 });
      await userEvent.click(await screen.findByRole('button', { name: 'すべての飾りを消す' }));
      expect((await screen.findByRole('alert')).textContent).toBe('サーバーでエラーが発生しました');
      expect(shownIn(backBoard())).toHaveLength(2);
    });

    it('is not shown for a back cover without decorations', async () => {
      await openBack({}, front, []);
      await screen.findByRole('link', { name: '裏表紙を編集' });
      expect(clearButton()).toBeNull();
    });

    it('does not draw the cleared back decorations again when an older response arrives after clearing', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      let release: (value: { status: number; body?: unknown }) => void = () => undefined;
      const slow = new Promise<{ status: number; body?: unknown }>((resolve) => {
        release = resolve;
      });
      await openBack({
        [LATEST_MINE]: () => withBoth([mineItem('2026-01-01', 'ついたち')], front, back, false),
        [`${MINE}/notebook?before=2026-01-01&limit=20`]: () => slow,
        [PUT_BACK]: () => ({ status: 200, body: { decorations: [] } }),
      });
      await userEvent.click(await screen.findByRole('button', { name: 'すべての飾りを消す' }));
      await waitFor(() => {
        expect(backBoard()?.querySelector('.cover-decorations')).toBeNull();
      });
      await act(async () => {
        release(withBoth([], front, back));
        await slow;
      });
      expect(backBoard()?.querySelector('.cover-decoration')).toBeNull();
    });

    it('clearing the front cover does not stop the back decorations from being reflected (per-side epoch)', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      let release: (value: { status: number; body?: unknown }) => void = () => undefined;
      const slow = new Promise<{ status: number; body?: unknown }>((resolve) => {
        release = resolve;
      });
      serveMine(front, back, {
        [`${MINE}/notebook?start=oldest&limit=10`]: () => withBoth([mineItem('2026-01-01', 'ついたち')], front, [], true),
        [`${MINE}/notebook?after=2026-01-01&limit=20`]: () => slow,
        [PUT_FRONT]: () => ({ status: 200, body: { decorations: [] } }),
      });
      renderRoutes(routes, ['/users/alice?cover=front']);
      await waitFor(() => {
        expect(frontBoard()).not.toBeNull();
      });
      await userEvent.click(await screen.findByRole('button', { name: 'すべての飾りを消す' }));
      await waitFor(() => {
        expect(frontBoard()?.querySelector('.cover-decorations')).toBeNull();
      });
      // 表紙の全消去より前に出した要求の応答が、裏表紙の飾りを運んで届く。表紙は描き直さず、裏表紙は反映する
      await act(async () => {
        release(withBoth([mineItem('2026-01-02', 'ふつかめ')], front, back));
        await slow;
      });
      expect(frontBoard()?.querySelector('.cover-decoration')).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '次のページ' }));
      await screen.findByText('ついたち');
      await userEvent.click(screen.getByRole('button', { name: '次のページ' }));
      await screen.findByText('ふつかめ');
      // 最後の日記から、今日のページを経て裏表紙へ
      await userEvent.click(screen.getByRole('button', { name: '次のページ' }));
      await userEvent.click(screen.getByRole('button', { name: '次のページ' }));
      await waitFor(() => {
        expect(backBoard()).not.toBeNull();
      });
      expect(shownIn(backBoard())).toEqual(['おしまい', '🌙']);
    });
  });
});

// ---- 039: 自分のノートの日記のページの4つの操作 ----

describe('Notebook own page actions (039 US1・US2)', () => {
  const mine = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
  const MY_NOTEBOOK = '/api/v1/users/alice/notebook?limit=10';
  const own = (n: number, extra: Record<string, unknown> = {}) => item(day(n), `日記${String(n)}`, { author: mine, canLike: false, ...extra });
  const named = (n: number) => `ありすさんの2026年1月${String(n)}日(${'木金土日月火水'[n - 1] ?? ''})の日記`;
  const routes = [{ path: '/users/:handle', element: signedIn(<UserPage />) }];

  beforeEach(() => {
    stubReducedMotion(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 3, 10, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function serveMine(items: unknown[], visibility: 'private' | 'public' = 'private') {
    return serve({
      '/api/v1/me': () => ({ status: 200, body: { ...me, visibility } }),
      '/api/v1/users/alice': () => ({ status: 200, body: mine }),
      [MY_NOTEBOOK]: () => ok(items),
    });
  }

  // 042 FR-001 による仕様変更: 自分のノートの日記のページの列は、いいね・コメント・みんなの日記・お気に入り・編集・削除・共有の7つ
  it('puts the like count, the comment link, the friends link and then favorite, edit, delete and share on a diary page (042 US1-1、FR-001、FR-002、SC-001)', async () => {
    serveMine([own(1), own(2), own(3)]);
    const { container } = renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    const row = container.querySelector('.card-reactions');
    expect(row).not.toBeNull();
    const kids = [...(row?.children ?? [])];
    // 044 FR-004・FR-006 による仕様変更: 0件の日記は、操作できない「♡ 0」の表示から始まり、「いいねした人」は出ない
    expect(kids[0]?.classList.contains('like-count')).toBe(true);
    expect(kids[0]?.querySelector('.visually-hidden')?.textContent).toMatch(/^いいね 0件/);
    expect(kids[1]?.getAttribute('aria-label')).toMatch(/^コメントを見る 0件/);
    expect(kids[2]?.textContent).toBe(`みんなの日記を見る(${named(3)})`);
    expect(kids[3]?.classList.contains('diary-actions')).toBe(true);
    const names = [...(row?.querySelectorAll('.icon-link:not(.like-count), .diary-actions__row > .icon-link') ?? [])].map((e) => e.getAttribute('aria-label') ?? e.textContent);
    expect(names).toEqual([
      expect.stringMatching(/^コメントを見る 0件/),
      `みんなの日記を見る(${named(3)})`,
      `お気に入り(${named(3)})`,
      `編集する(${named(3)})`,
      `削除する(${named(3)})`,
      `共有する(${named(3)})`,
    ]);
    // みんなの日記は、その日付のページ(本人のページ)へ移る
    expect(screen.getByRole('link', { name: `みんなの日記を見る(${named(3)})` }).getAttribute('href')).toBe('/users/alice/diaries/2026-01-03/friends');
    expect(screen.getByRole('button', { name: `お気に入り(${named(3)})` })).toBeTruthy();
    expect(screen.getByRole('link', { name: `編集する(${named(3)})` })).toBeTruthy();
  });

  it('shows no friends link on another user’s notebook (042 US1)', async () => {
    mockFetch({ ...USER, [NOTEBOOK]: slice([item('2026-01-03', 'みっかめ', { canLike: true })]) });
    renderUser();
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^みんなの日記を見る/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^お気に入り/ })).toBeNull();
  });

  it('shows the four actions on a one-line diary page (FR-016、US1-7)', async () => {
    serveMine([own(1), own(2, { style: 'line', weather: null }), own(3)]);
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await flipPrev();
    expect(screen.getByRole('button', { name: `削除する(${named(2)})` })).toBeTruthy();
  });

  it('shows no action names on the covers or the today page (FR-006、US1-8)', async () => {
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0));
    serve({
      '/api/v1/me': () => ({ status: 200, body: me }),
      '/api/v1/me/tags': () => ({ status: 200, body: { tags: [] } }),
      '/api/v1/users/alice': () => ({ status: 200, body: mine }),
      [MY_NOTEBOOK]: () => ok([own(1), own(2), own(3)]),
    });
    renderRoutes(routes, ['/users/alice']);
    await screen.findByRole('heading', { name: '今日の日記を書く' });
    const count = () => screen.queryAllByRole('button', { name: /^(お気に入り|削除する|共有する)/ }).length + screen.queryAllByRole('link', { name: /^編集する/ }).length;
    // 今日のページ(入力欄のためのボタンはあるが、4つの操作の名前は付かない)
    expect(screen.queryByRole('button', { name: /^(削除する|共有する)/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /^編集する/ })).toBeNull();
    await screen.findByRole('region', { name: 'ありすさんのノート' });
    await userEvent.click(screen.getByRole('button', { name: '裏表紙へ' }));
    expect(screen.queryByRole('button', { name: /^(削除する|共有する)/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '表紙へ' }));
    expect(screen.queryByRole('button', { name: /^(削除する|共有する)/ })).toBeNull();
    expect(count()).toBe(0);
  });

  it('does not show the four actions on another user’s notebook, but keeps the like button and the comment link (US2-1〜3、FR-006)', async () => {
    serve({ '/api/v1/users/carol': () => ({ status: 200, body: author }), [NOTEBOOK]: () => ok(diaries(1, 3)) });
    const { container } = renderUser();
    await screen.findByText('日記3');
    expect(container.querySelector('.diary-actions')).toBeNull();
    expect(screen.queryByRole('button', { name: /^お気に入り/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^削除する/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^共有する/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /^編集する/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^いいね 0件/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^コメントを見る/ })).toBeTruthy();
  });

  it('shows the public note, tied to the favorite button, only when public (US1-6、FR-010)', async () => {
    serveMine([own(1), own(2), own(3)], 'public');
    const { unmount } = renderRoutes(routes, ['/users/alice']);
    const star = await screen.findByRole('button', { name: `お気に入り(${named(3)})` });
    const noteId = star.getAttribute('aria-describedby');
    expect(noteId).not.toBeNull();
    expect(document.getElementById(noteId ?? '')?.textContent).toContain('公開中は');
    unmount();
    serveMine([own(1), own(2), own(3)], 'private');
    renderRoutes(routes, ['/users/alice']);
    const privateStar = await screen.findByRole('button', { name: `お気に入り(${named(3)})` });
    expect(privateStar.hasAttribute('aria-describedby')).toBe(false);
    expect(document.querySelector('.diary-actions__note')).toBeNull();
  });
});

describe('Notebook own page action behavior (039 US4)', () => {
  const mine = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
  const MY_NOTEBOOK = '/api/v1/users/alice/notebook?limit=10';
  const own = (n: number, extra: Record<string, unknown> = {}) => item(day(n), `日記${String(n)}`, { author: mine, canLike: false, ...extra });
  const named = (n: number) => `ありすさんの2026年1月${String(n)}日(${'木金土日月火水'[n - 1] ?? ''})の日記`;
  const routes = [
    { path: '/users/:handle', element: signedIn(<UserPage />) },
    { path: '/diaries/:date/edit', element: <p>編集画面</p> },
  ];
  const FAV = (n: number) => `PUT /api/v1/me/diaries/${day(n)}/favorite`;
  const DEL = (n: number) => `DELETE /api/v1/me/diaries/${day(n)}`;
  const searchOf = (router: { state: { location: { search: string } } }) => router.state.location.search;

  beforeEach(() => {
    stubReducedMotion(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 3, 10, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const base = (extra: Record<string, () => Reply> = {}, items: unknown[] = [own(1), own(2), own(3)]) => ({
    '/api/v1/users/alice': () => ({ status: 200, body: mine }),
    [MY_NOTEBOOK]: () => ok(items),
    ...extra,
  });
  const star = (n: number) => screen.getByRole('button', { name: `お気に入り(${named(n)})` });

  it('toggles the favorite after the response, in both the button and the page star, and back (US4-1、US4-2)', async () => {
    serve(base({ [FAV(3)]: () => ({ status: 200, body: { favorite: true } }) }));
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    expect(star(3).getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('img', { name: 'お気に入り' })).toBeNull();
    await userEvent.click(star(3));
    await waitFor(() => {
      expect(star(3).getAttribute('aria-pressed')).toBe('true');
    });
    expect(screen.getByRole('img', { name: 'お気に入り' })).toBeTruthy();
  });

  it('toggles the favorite off again', async () => {
    serve(base({ [FAV(3)]: () => ({ status: 200, body: { favorite: false } }) }, [own(1), own(2), own(3, { favorite: true })]));
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    expect(star(3).getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(star(3));
    await waitFor(() => {
      expect(star(3).getAttribute('aria-pressed')).toBe('false');
    });
    expect(screen.queryByRole('img', { name: 'お気に入り' })).toBeNull();
  });

  it('changes nothing and shows an alert when the favorite request fails (US4-3)', async () => {
    serve(base({ [FAV(3)]: () => problem500 }));
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await userEvent.click(star(3));
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
    expect(star(3).getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('img', { name: 'お気に入り' })).toBeNull();
  });

  it('applies a favorite response that arrives after flipping only to the page it was sent from (FR-015)', async () => {
    let release: (r: { status: number; body: unknown }) => void = () => undefined;
    const gate = new Promise<{ status: number; body: unknown }>((resolve) => {
      release = resolve;
    });
    serve(base({ [FAV(2)]: () => gate }));
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await flipPrev();
    await userEvent.click(star(2));
    await flipNext();
    expect(star(3).getAttribute('aria-pressed')).toBe('false');
    await act(async () => {
      release({ status: 200, body: { favorite: true } });
      await gate;
    });
    expect(star(3).getAttribute('aria-pressed')).toBe('false');
    await flipPrev();
    expect(star(2).getAttribute('aria-pressed')).toBe('true');
  });

  it('does not delete when the confirmation is refused (US4-5)', async () => {
    const urls = serve(base());
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await userEvent.click(screen.getByRole('button', { name: `削除する(${named(3)})` }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(urls.some((u) => u.includes('/me/diaries/'))).toBe(false);
    expect(screen.getByText('日記3')).toBeTruthy();
  });

  it('stays in the notebook after deleting the shown diary, shows the next one, rewrites ?date= and focuses the region (US4-6、FR-012)', async () => {
    serve(base({ [DEL(2)]: () => ({ status: 204 }) }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { router } = renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await flipPrev();
    await userEvent.click(screen.getByRole('button', { name: `削除する(${named(2)})` }));
    expect(await screen.findByText('日記3')).toBeTruthy();
    expect(screen.queryByText('日記2')).toBeNull();
    await waitFor(() => {
      expect(searchOf(router)).toBe(`?date=${day(3)}`);
    });
    expect(router.state.location.pathname).toBe('/users/alice');
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'ありすさんのノート' }));
  });

  it('shows the previous diary after deleting the latest one (US4-7)', async () => {
    serve(base({ [DEL(3)]: () => ({ status: 204 }) }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await userEvent.click(screen.getByRole('button', { name: `削除する(${named(3)})` }));
    expect(await screen.findByText('日記2')).toBeTruthy();
    expect(screen.queryByText('日記3')).toBeNull();
  });

  it('keeps the page and shows an alert when deleting fails (US4-8)', async () => {
    serve(base({ [DEL(3)]: () => problem500 }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await userEvent.click(screen.getByRole('button', { name: `削除する(${named(3)})` }));
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
    expect(screen.getByText('日記3')).toBeTruthy();
  });

  it('opens the share dialog and returns the focus to the share button when it is closed (US4-9)', async () => {
    serve(base());
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await userEvent.click(screen.getByRole('button', { name: `共有する(${named(3)})` }));
    const dialog = screen.getByRole('dialog', { name: '絵日記を共有する' });
    await userEvent.click(within(dialog).getByRole('button', { name: /^(やめる|閉じる)$/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: `共有する(${named(3)})` }));
  });

  it('moves to the edit screen from the pen icon (US4-4)', async () => {
    serve(base());
    const { router } = renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await userEvent.click(screen.getByRole('link', { name: `編集する(${named(3)})` }));
    expect(router.state.location.pathname).toBe(`/diaries/${day(3)}/edit`);
    expect(await screen.findByText('編集画面')).toBeTruthy();
  });

  // 039 監査(必須2): 送信中の状態と失敗の表示は、ページをめくっても消えない(日付に結び付けてノートが持つ)
  it('keeps the delete button disabled and sends no second DELETE after flipping away and back while sending (Edge: 削除の送信中)', async () => {
    let release: (r: { status: number; body?: unknown }) => void = () => undefined;
    const gate = new Promise<{ status: number; body?: unknown }>((resolve) => {
      release = resolve;
    });
    const urls = serve(base({ [DEL(3)]: () => gate }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await userEvent.click(screen.getByRole('button', { name: `削除する(${named(3)})` }));
    await flipPrev();
    await flipNext();
    const trash = screen.getByRole<HTMLButtonElement>('button', { name: `削除する(${named(3)})` });
    expect(trash.disabled).toBe(true);
    await userEvent.click(trash);
    expect(urls.filter((u) => u.includes(day(3)) && u.includes('/me/diaries/'))).toHaveLength(1);
    await act(async () => {
      release({ status: 204 });
      await gate;
    });
    expect(await screen.findByText('日記2')).toBeTruthy();
    expect(screen.queryByText('日記3')).toBeNull();
  });

  it('shows the failure of a delete that failed after flipping away, when flipping back (FR-012、憲章 VIII)', async () => {
    let release: (r: { status: number; body?: unknown }) => void = () => undefined;
    const gate = new Promise<{ status: number; body?: unknown }>((resolve) => {
      release = resolve;
    });
    serve(base({ [DEL(3)]: () => gate }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await userEvent.click(screen.getByRole('button', { name: `削除する(${named(3)})` }));
    await flipPrev();
    await act(async () => {
      release(problem500);
      await gate;
    });
    await flipNext();
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
    expect(screen.getByText('日記3')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: `削除する(${named(3)})` }).disabled).toBe(false);
  });

  it('shows the failure of a favorite that failed after flipping away, when flipping back (FR-012)', async () => {
    let release: (r: { status: number; body?: unknown }) => void = () => undefined;
    const gate = new Promise<{ status: number; body?: unknown }>((resolve) => {
      release = resolve;
    });
    serve(base({ [FAV(3)]: () => gate }));
    renderRoutes(routes, ['/users/alice']);
    await screen.findByText('日記3');
    await userEvent.click(star(3));
    await flipPrev();
    await act(async () => {
      release(problem500);
      await gate;
    });
    await flipNext();
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラーが発生しました');
    expect(star(3).getAttribute('aria-pressed')).toBe('false');
  });
});
