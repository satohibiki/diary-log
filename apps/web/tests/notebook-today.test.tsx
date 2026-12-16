// 029: 自分のノートの今日のページ(spec.md、tasks.md T012〜)。「今日」は 2026-01-05 に固定する
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiaryEditor, NewDiaryEditor } from '../src/features/diary/DiaryEditor.tsx';
import { UserPage } from '../src/features/social/UserPage.tsx';
import { formatDiaryDay, formatJapaneseDate } from '../src/lib/dates.ts';
import { clearAllDrafts, loadDraft, loadNewDraft, saveNewDraft } from '../src/lib/draft-store.ts';
import { mockFetch, renderRoutes, signedIn } from './helpers.ts';

const TODAY = '2026-01-05';

// 書きかけの保存の失敗を再現する。既定では本物の draft-store に任せる
const failing = vi.hoisted(() => ({ newDates: new Set<string>() }));
vi.mock('../src/lib/draft-store.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/draft-store.ts')>();
  return {
    ...actual,
    saveNewDraft: (user: string, draft: Parameters<typeof actual.saveNewDraft>[1]) =>
      failing.newDates.has(draft.date) ? Promise.reject(new Error('書きかけを保存できませんでした')) : actual.saveNewDraft(user, draft),
  };
});

/** 動きを減らす設定にする(既定)。めくりの枠が日記の写しを重ねないため、文字の確認が1つに決まる。枠の確認は false にする */
function setReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

beforeEach(async () => {
  failing.newDates.clear();
  await clearAllDrafts();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 5, 10, 0));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:preview', revokeObjectURL: () => undefined }));
  setReducedMotion(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const alice = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
const carol = { handle: 'carol', nickname: 'きゃろる', hasAvatar: false };
const item = (date: string, body: string, author = alice, extra: Record<string, unknown> = {}) => ({
  date,
  style: 'text',
  body,
  weather: 'sunny',
  imageUrl: null,
  author,
  favorite: false,
  tags: [],
  liked: false,
  canLike: author.handle !== 'alice',
  likeCount: 0,
  commentCount: 0,
  ...extra,
});
const problem = (status: number, type = 'server-error', title = 'サーバーでエラーが発生しました') => ({ status, body: { type, title, status } });
const slice = (items: unknown[], hasOlder = false, hasNewer = false, latestDate?: string | null) => ({
  status: 200,
  body: { items, hasOlder, hasNewer, latestDate: latestDate === undefined ? ((items.at(-1) as { date?: string } | undefined)?.date ?? null) : latestDate },
});

const MY_NOTEBOOK = '/api/v1/users/alice/notebook?limit=10';
const TODAY_READ = `/api/v1/users/alice/notebook?date=${TODAY}&limit=1`;
const TAGS = { '/api/v1/me/tags': { status: 200, body: { tags: [] } } };
const MINE = { '/api/v1/users/alice': { status: 200, body: alice }, ...TAGS };
const CAROL = { '/api/v1/users/carol': { status: 200, body: carol }, ...TAGS };
const three = [item('2026-01-01', 'ついたち'), item('2026-01-02', 'ふつかめ'), item('2026-01-03', 'みっかめ')];

/** 保存したあとの今日の日記(POST/PUT の応答と、読み直し・編集画面の読み込みで返す) */
const diaryOf = (body = 'きょうは はれ') => ({
  date: TODAY,
  style: 'picture',
  body,
  weather: 'sunny',
  imageUrl: `/api/v1/users/alice/diaries/${TODAY}/image?v=1`,
  author: alice,
  tags: [],
});
const todayItem = (body = 'きょうは はれ') => item(TODAY, body, alice, { style: 'picture', imageUrl: `/api/v1/users/alice/diaries/${TODAY}/image?v=1` });

function renderApp(path = '/users/alice') {
  return renderRoutes(
    [
      { path: '/users/:handle', element: signedIn(<UserPage />) },
      { path: '/users/:handle/diaries/:date', element: <p>閲覧画面</p> },
      { path: '/diaries/new', element: signedIn(<NewDiaryEditor />) },
      { path: '/diaries/:date/edit', element: signedIn(<DiaryEditor />) },
    ],
    [path],
  );
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const todayHeading = (name = '今日の日記を書く') => screen.findByRole('heading', { name });
const announcement = () => document.querySelector('[aria-live="polite"].visually-hidden')?.textContent;
const search = (router: { state: { location: { search: string } } }) => router.state.location.search;

/** 必須の項目を入れる(絵・天気・文章) */
async function fillRequired(text = 'きょうは はれ') {
  await userEvent.upload(screen.getByLabelText('絵(画像)'), new File(['img'], 'a.png', { type: 'image/png' }));
  await userEvent.click(screen.getByLabelText('晴れ'));
  await userEvent.type(screen.getByLabelText('文章'), text);
}

describe('today page: writing today in my notebook (029 US1)', () => {
  // (1) 開くと今日のページ
  it('opens on the today page when there is no diary of today (US1-1, FR-002, FR-007, FR-019)', async () => {
    mockFetch({ ...MINE, [MY_NOTEBOOK]: slice(three) });
    const { container } = renderApp();
    expect(await todayHeading()).toBeTruthy();
    const page = container.querySelector('.notebook__today');
    expect(page).not.toBeNull();
    expect(page?.hasAttribute('data-notebook-today')).toBe(true);
    expect(page?.querySelector('.diary-page__day')?.textContent).toContain(formatDiaryDay(TODAY));
    for (const name of ['絵日記', 'テキスト日記', '1行日記']) expect(screen.getByRole('tab', { name })).toBeTruthy();
    expect(screen.getByRole('group', { name: '天気' })).toBeTruthy();
    expect(screen.getByLabelText('絵(画像)')).toBeTruthy();
    expect(screen.getByLabelText('文章')).toBeTruthy();
    expect(screen.getByText(/^タグ\(任意/)).toBeTruthy();
    expect(button('保存する')).toBeTruthy();
    // 日付は変えられない。削除の操作はない
    expect(screen.getByLabelText<HTMLInputElement>('日付').disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /削除/ })).toBeNull();
    expect(screen.queryByText('ついたち')).toBeNull();
    // 開いただけでは URL を書き換えない
    expect(container.querySelectorAll('article.diary-page')).toHaveLength(1);
  });

  // (2) 読み上げとフォーカス
  it('announces the today page and does not move focus into the form (US1-6, FR-006)', async () => {
    mockFetch({ ...MINE, [MY_NOTEBOOK]: slice(three) });
    renderApp();
    await todayHeading();
    expect(announcement()).toBe(`今日の日記を書くページ。${formatJapaneseDate(TODAY)}`);
    expect(announcement()).toBe('今日の日記を書くページ。2026年1月5日(月)');
    expect(['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '')).toBe(false);
    await userEvent.click(button('前のページ'));
    expect(announcement()).toBe('2026年1月3日(土)のページ');
    await userEvent.click(button('次のページ'));
    expect(announcement()).toBe('今日の日記を書くページ。2026年1月5日(月)');
    expect(['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '')).toBe(false);
  });

  // (3) めくり
  it('flips between the last diary, the today page and the back cover (US1-2〜US1-5, FR-014)', async () => {
    mockFetch({ ...MINE, [MY_NOTEBOOK]: slice(three) });
    renderApp();
    await todayHeading();
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: '今日の日記を書く' })).toBeNull();
    await userEvent.click(button('次のページ'));
    expect(await todayHeading()).toBeTruthy();
    await userEvent.click(button('次のページ'));
    // 裏表紙: 日記も今日のページもない。「次のページ」は使えない
    expect(screen.queryByRole('heading', { name: '今日の日記を書く' })).toBeNull();
    expect(announcement()).toBe('裏表紙。これより後ろのページはありません');
    expect(button('次のページ').disabled).toBe(true);
    await userEvent.click(button('前のページ'));
    expect(await todayHeading()).toBeTruthy();
  });

  // (4) 規則は記入画面と同じ
  it('lists the missing items like the entry screen and sends nothing (US1-9, FR-008)', async () => {
    const calls = mockFetch({ ...MINE, [MY_NOTEBOOK]: slice(three) });
    renderApp();
    await todayHeading();
    await vi.waitFor(() => {
      expect(button('保存する').disabled).toBe(false);
    });
    await userEvent.type(screen.getByLabelText('文章'), 'ぶんしょうだけ');
    await userEvent.click(button('保存する'));
    expect((await screen.findByRole('alert')).textContent).toBe('次の項目を入力してください: 絵(画像)、天気');
    expect(calls.filter((c) => c.init?.method === 'POST')).toHaveLength(0);
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('ぶんしょうだけ');
  });

  // (5) 保存してノートに加える
  it('saves today, adds the diary page before the today page and turns it into an edit page (US1-7, FR-010, FR-017)', async () => {
    const calls = mockFetch({
      ...MINE,
      [MY_NOTEBOOK]: slice(three),
      'POST /api/v1/me/diaries': { status: 201, body: diaryOf() },
      [TODAY_READ]: slice([three[2], todayItem()], true, false),
      [`/api/v1/users/alice/diaries/${TODAY}`]: { status: 200, body: diaryOf() },
    });
    const { router } = renderApp();
    await todayHeading();
    await fillRequired();
    await userEvent.click(button('保存する'));
    expect(await screen.findByRole('heading', { name: '今日の日記を編集' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('保存しました');
    // 閲覧画面へは移らない。URL は今日のページ
    expect(screen.queryByText('閲覧画面')).toBeNull();
    await waitFor(() => {
      expect(search(router)).toBe('?page=today');
    });
    const post = calls.find((c) => c.init?.method === 'POST');
    expect(post?.url).toBe('/api/v1/me/diaries');
    expect((post?.init?.body as FormData).get('date')).toBe(TODAY);
    expect(calls.map((c) => c.url)).toContain(TODAY_READ);
    // 「前のページ」で 1/5 の日記のページ(023 と同じ内容)
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('きょうは はれ')).toBeTruthy();
    expect(announcement()).toBe(`${formatJapaneseDate(TODAY)}のページ`);
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /編集|削除/ })).toBeNull();
  });

  // (6) フォーカス
  it('puts the focus on the new save button when it was on the save button (US1-7, 憲章 Web プラットフォーム要件)', async () => {
    mockFetch({
      ...MINE,
      [MY_NOTEBOOK]: slice(three),
      'POST /api/v1/me/diaries': { status: 201, body: diaryOf() },
      [TODAY_READ]: slice([three[2], todayItem()], true, false),
      [`/api/v1/users/alice/diaries/${TODAY}`]: { status: 200, body: diaryOf() },
    });
    renderApp();
    await todayHeading();
    await fillRequired();
    button('保存する').focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('heading', { name: '今日の日記を編集' });
    await waitFor(() => {
      expect(document.activeElement).toBe(button('保存する'));
    });
  });

  // (7) 他人のノートは変わらない
  it("does not change another user's notebook: it opens on the latest diary, ends with the back cover and has no today page (US5-1, US5-2, FR-020)", async () => {
    mockFetch({
      ...CAROL,
      '/api/v1/users/carol/notebook?limit=10': slice([item('2026-01-01', 'ついたち', carol), item('2026-01-03', 'みっかめ', carol)]),
    });
    renderApp('/users/carol');
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /今日の日記/ })).toBeNull();
    await userEvent.click(button('次のページ'));
    expect(announcement()).toBe('裏表紙。これより後ろのページはありません');
    expect(button('次のページ').disabled).toBe(true);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('heading', { name: /今日の日記/ })).toBeNull();
  });
});


// 1/5 の日記がある日: 今日の日記のページ(読む)の次に、今日のページ(編集)が来る(029 US2)
describe('today page: editing today in my notebook (029 US2)', () => {
  /** 1/1〜1/3 と、今日(1/5)の日記。保存済みの内容は編集画面の読み込み(GET /users/alice/diaries/2026-01-05)でも返す */
  const savedToday = (body = 'きょうの にっき', extra: Record<string, unknown> = {}) => ({
    date: TODAY,
    style: 'text',
    body,
    weather: 'cloudy',
    imageUrl: null,
    author: alice,
    tags: ['たぐいち'],
    ...extra,
  });
  const todayPageItem = (body = 'きょうの にっき', extra: Record<string, unknown> = {}) =>
    item(TODAY, body, alice, { weather: 'cloudy', tags: ['たぐいち'], likeCount: 2, commentCount: 3, favorite: true, ...extra });
  const READ_DIARY = `/api/v1/users/alice/diaries/${TODAY}`;
  const base = (body = 'きょうの にっき') => ({
    ...MINE,
    [MY_NOTEBOOK]: slice([...three, todayPageItem(body)]),
    [READ_DIARY]: { status: 200, body: savedToday(body) },
  });

  // (1) 今日の日記があれば、その日記のページで開く
  it('opens on the diary page of today (US2-1, FR-019)', async () => {
    mockFetch(base());
    renderApp();
    expect(await screen.findByText('きょうの にっき')).toBeTruthy();
    expect(announcement()).toBe(`${formatJapaneseDate(TODAY)}のページ`);
    expect(screen.queryByRole('heading', { name: /今日の日記/ })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  // (2) 次のページが今日のページ(編集)
  it('shows the saved content in the edit page after the diary page of today (US2-2, US2-4, FR-002, FR-006, FR-007)', async () => {
    mockFetch(base());
    renderApp();
    await screen.findByText('きょうの にっき');
    await userEvent.click(button('次のページ'));
    expect(await todayHeading('今日の日記を編集')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうの にっき');
    });
    expect(screen.getByRole('tab', { name: 'テキスト日記' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText<HTMLInputElement>('くもり').checked).toBe(true);
    expect(screen.getByRole('button', { name: 'タグ「たぐいち」を外す' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('日付').disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /削除/ })).toBeNull();
    expect(announcement()).toBe('今日の日記を編集するページ。2026年1月5日(月)');
    // 今日のページ(編集)の次は裏表紙
    await userEvent.click(button('次のページ'));
    expect(announcement()).toBe('裏表紙。これより後ろのページはありません');
  });

  // (3) 直して保存
  it('saves the edit with PUT, reads the page again and keeps the today page (US2-3, FR-010)', async () => {
    const calls = mockFetch({
      ...base(),
      'PUT /api/v1/me/diaries/2026-01-05': { status: 200, body: savedToday('なおした') },
      [TODAY_READ]: slice([three[2], todayPageItem('なおした')], true, false),
    });
    renderApp();
    await screen.findByText('きょうの にっき');
    await userEvent.click(button('次のページ'));
    await todayHeading('今日の日記を編集');
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうの にっき');
    });
    const text = screen.getByLabelText('文章');
    await userEvent.clear(text);
    await userEvent.type(text, 'なおした');
    await userEvent.click(button('保存する'));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe('保存しました');
    });
    expect(calls.filter((c) => c.init?.method === 'PUT').map((c) => c.url)).toEqual(['/api/v1/me/diaries/2026-01-05']);
    expect(calls.map((c) => c.url)).toContain(TODAY_READ);
    expect(screen.getByRole('heading', { name: '今日の日記を編集' })).toBeTruthy();
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('なおした')).toBeTruthy();
    expect(screen.queryByText('きょうの にっき')).toBeNull();
  });

  // (4) 日記のページには編集・削除がなく、件数などは今と同じ
  it('has no edit or delete on the diary pages, and keeps the counts, the star and the link as before (US2-5, US2-6)', async () => {
    mockFetch(base());
    const { container } = renderApp();
    await screen.findByText('きょうの にっき');
    const page = container.querySelector<HTMLElement>('.notebook__page');
    expect(page).not.toBeNull();
    const inPage = within(page ?? document.body);
    expect(inPage.queryByRole('button', { name: /編集|削除/ })).toBeNull();
    expect(inPage.queryByRole('link', { name: /編集|削除/ })).toBeNull();
    expect(inPage.queryByRole('button', { name: /^いいね/ })).toBeNull();
    expect(page?.querySelector('.card-reactions')?.textContent).toContain('2');
    expect(inPage.getByRole('link', { name: /^コメントを見る 3件/ }).getAttribute('href')).toBe(`/users/alice/diaries/${TODAY}`);
    expect(page?.querySelector('.favorite-star, [data-favorite]') ?? page?.textContent).toBeTruthy();
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    const older = within(container.querySelector<HTMLElement>('.notebook__page') ?? document.body);
    expect(older.queryByRole('button', { name: /編集|削除/ })).toBeNull();
    expect(older.queryByRole('link', { name: /編集|削除/ })).toBeNull();
  });

  // (5) 読み直しの失敗
  it('says the page could not be updated, keeps the order, and replaces the page when retried (FR-010、憲章 VIII)', async () => {
    let reads = 0;
    mockFetch({
      ...base(),
      'PUT /api/v1/me/diaries/2026-01-05': { status: 200, body: savedToday('なおした') },
      [TODAY_READ]: () => {
        reads += 1;
        return reads === 1 ? problem(500) : slice([three[2], todayPageItem('なおした')], true, false);
      },
    });
    renderApp();
    await screen.findByText('きょうの にっき');
    await userEvent.click(button('次のページ'));
    await todayHeading('今日の日記を編集');
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうの にっき');
    });
    await userEvent.type(screen.getByLabelText('文章'), 'たす');
    await userEvent.click(button('保存する'));
    expect(await screen.findByText('保存しました。ノートのページを更新できませんでした')).toBeTruthy();
    expect(screen.queryByText('保存しました')).toBeNull();
    // ノートの並びは変わらない: 前のページは古い内容のまま
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('きょうの にっき')).toBeTruthy();
    await userEvent.click(button('次のページ'));
    await userEvent.click(await screen.findByRole('button', { name: '再試行' }));
    await waitFor(() => {
      expect(screen.queryByText('保存しました。ノートのページを更新できませんでした')).toBeNull();
    });
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('なおした')).toBeTruthy();
  });

  // レビュー必須: 保存に成功したら、読み直しに失敗しても今日のページを編集にする(FR-010、research.md §6)
  it('turns the new page into an edit page and saves with PUT even when reading back fails after the save (FR-010)', async () => {
    const calls = mockFetch({
      ...MINE,
      [MY_NOTEBOOK]: slice(three),
      'POST /api/v1/me/diaries': { status: 201, body: diaryOf() },
      'PUT /api/v1/me/diaries/2026-01-05': { status: 200, body: diaryOf('つづき') },
      [TODAY_READ]: problem(500),
      [`/api/v1/users/alice/diaries/${TODAY}`]: { status: 200, body: diaryOf() },
    });
    renderApp();
    await todayHeading();
    await fillRequired();
    await userEvent.click(button('保存する'));
    expect(await screen.findByText('保存しました。ノートのページを更新できませんでした')).toBeTruthy();
    expect(await todayHeading('今日の日記を編集')).toBeTruthy();
    // めくって離れて戻っても「書く」に戻らない
    await userEvent.click(button('前のページ'));
    await screen.findByText('みっかめ');
    await userEvent.click(button('次のページ'));
    expect(await todayHeading('今日の日記を編集')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうは はれ');
    });
    await userEvent.type(screen.getByLabelText('文章'), 'つづき');
    await userEvent.click(button('保存する'));
    await waitFor(() => {
      expect(calls.filter((c) => c.init?.method === 'PUT')).toHaveLength(1);
    });
    expect(calls.filter((c) => c.init?.method === 'POST')).toHaveLength(1);
  });

  // (6) 端末の日付が最後の日記より前
  it('has no input and asks to check the date of the device when the last diary is after today (Edge Cases, FR-004)', async () => {
    mockFetch({ ...MINE, [MY_NOTEBOOK]: slice([...three, item('2026-01-06', 'あした')]) });
    renderApp();
    // 最後の日記が今日でないため、今日のページで開く(入力欄は置かない)
    expect(await screen.findByText('端末の日付が最新の日記の日付より前のため、今日のページを表示できません。端末の日付を確認してください。')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: '保存する' })).toBeNull();
    expect(announcement()).toBe('今日のページ。端末の日付を確認してください');
    // 最後の日記は1つ前のページ
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('あした')).toBeTruthy();
  });

  // (7) 開いただけでは書きかけを作らない
  it('does not write an edit draft just by showing the edit page (US2、FR-022、T3)', async () => {
    mockFetch(base());
    renderApp();
    await screen.findByText('きょうの にっき');
    await userEvent.click(button('次のページ'));
    await todayHeading('今日の日記を編集');
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうの にっき');
    });
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(await loadDraft('alice', TODAY)).toBeNull();
    await userEvent.click(button('前のページ'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await loadDraft('alice', TODAY)).toBeNull();
  });
});

// 入力を失わない(029 US3)
describe('today page: keeping the input (029 US3)', () => {
  const READ_DIARY = `/api/v1/users/alice/diaries/${TODAY}`;
  const created = { status: 201, body: diaryOf('きょうは はれ') };
  const savedText = (body = 'きょうは はれ') => ({ date: TODAY, style: 'text', body, weather: 'sunny', imageUrl: null, author: alice, tags: [] });
  const tagField = () => screen.getByRole('combobox', { name: /タグ/ });
  const base = { ...MINE, [MY_NOTEBOOK]: slice(three) };
  const openToday = async () => {
    const view = renderApp();
    await todayHeading();
    await waitFor(() => {
      expect(button('保存する').disabled).toBe(false);
    });
    return view;
  };
  /** テキスト日記の必須の項目(天気・文章)を入れる */
  const fillText = async (text = 'きょうは はれ') => {
    await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
    await userEvent.click(screen.getByLabelText('晴れ'));
    await userEvent.type(screen.getByLabelText('文章'), text);
  };
  /** POST /me/diaries の応答を止め、あとで返す。ほかの要求は mockFetch に任せる */
  const deferPost = (routes: Parameters<typeof mockFetch>[0]) => {
    const calls = mockFetch(routes);
    const real = globalThis.fetch;
    let respond: ((reply: Response) => void) | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url === '/api/v1/me/diaries' && init?.method === 'POST') {
          return new Promise<Response>((resolve) => {
            respond = resolve;
          });
        }
        return real(input, init);
      }),
    );
    return {
      calls,
      pending: () => respond !== null,
      release: (status: number, body: unknown) => {
        respond?.(new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } }));
        respond = null;
      },
    };
  };

  // (1) すぐ離れても入力が残る(確認なし)
  it('keeps everything typed when the page is turned within 500ms, without a confirmation (US3-1, FR-012, SC-003)', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    mockFetch(base);
    await openToday();
    await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
    await userEvent.click(screen.getByLabelText('くもり'));
    await userEvent.type(screen.getByLabelText('文章'), 'すぐめくる');
    await userEvent.type(tagField(), 'あしたぐ{Enter}');
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    await userEvent.click(button('次のページ'));
    await todayHeading();
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('すぐめくる');
    });
    expect(screen.getByRole('tab', { name: 'テキスト日記' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText<HTMLInputElement>('くもり').checked).toBe(true);
    expect(screen.getByRole('button', { name: 'タグ「あしたぐ」を外す' })).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
  });

  // (2) 今日の日記がない日は、記入画面と書きかけを共有する
  it('shares the draft of a new diary with the entry screen in both directions (US3-2, FR-009)', async () => {
    mockFetch(base);
    const { router } = await openToday();
    await userEvent.type(screen.getByLabelText('文章'), 'ここからかく');
    await act(async () => {
      await router.navigate('/diaries/new');
    });
    expect(await screen.findByDisplayValue('ここからかく')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('日付').value).toBe(TODAY);
    // 記入画面で入れた今日の書きかけが、今日のページで戻る
    await userEvent.type(screen.getByLabelText('文章'), 'つづき');
    await act(async () => {
      await router.navigate(`/users/alice`);
    });
    await todayHeading();
    expect(await screen.findByDisplayValue('ここからかくつづき')).toBeTruthy();
  });

  // (3) 今日の日記がある日は、編集画面と書きかけを共有する
  it('shares the draft of an edit with the edit screen in both directions (US3-3, FR-009)', async () => {
    mockFetch({
      ...MINE,
      [MY_NOTEBOOK]: slice([...three, item(TODAY, 'ほぞんずみ')]),
      [READ_DIARY]: { status: 200, body: savedText('ほぞんずみ') },
    });
    const { router } = renderApp();
    await screen.findByText('ほぞんずみ');
    await userEvent.click(button('次のページ'));
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('ほぞんずみ');
    });
    await userEvent.type(screen.getByLabelText('文章'), 'なおす');
    await act(async () => {
      await router.navigate(`/diaries/${TODAY}/edit`);
    });
    expect(await screen.findByDisplayValue('ほぞんずみなおす')).toBeTruthy();
    // 編集画面で入れた書きかけが、今日のページで戻る
    await userEvent.type(screen.getByLabelText('文章'), 'さらに');
    await act(async () => {
      await router.navigate('/users/alice?page=today');
    });
    expect(await screen.findByDisplayValue('ほぞんずみなおすさらに')).toBeTruthy();
    expect(await loadDraft('alice', TODAY)).not.toBeNull();
  });

  // (4) 保存の失敗(500・接続なし・401)
  it.each([
    ['500', problem(500), 'サーバーでエラー'],
    ['401', problem(401, 'unauthorized', 'ログインが必要です'), 'ログインが必要です'],
  ])('shows the sentence of the entry screen for a %s failure and keeps the input and the order (US3-5, FR-011)', async (_name, reply, sentence) => {
    mockFetch({ ...base, 'POST /api/v1/me/diaries': reply });
    await openToday();
    await fillText('のこる');
    await userEvent.click(button('保存する'));
    expect((await screen.findByRole('alert')).textContent).toContain(sentence);
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('のこる');
    expect(screen.getByRole('heading', { name: '今日の日記を書く' })).toBeTruthy();
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    expect(announcement()).toBe('2026年1月3日(土)のページ');
  });

  it('tells that a connection is required when offline and keeps the input (US3-5)', async () => {
    mockFetch(base);
    const real = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'POST' ? Promise.reject(new TypeError('Failed to fetch')) : real(input, init),
      ),
    );
    await openToday();
    await fillText('おふらいん');
    await userEvent.click(button('保存する'));
    expect((await screen.findByRole('alert')).textContent).toContain('接続');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('おふらいん');
  });

  // (5) 別の端末で先に保存されていた
  it('guides to the edit screen and keeps the input when the diary of today already exists (US3-6, T5)', async () => {
    const calls = mockFetch({ ...base, 'POST /api/v1/me/diaries': problem(409, 'diary-exists', 'その日の絵日記はすでにあります') });
    await openToday();
    await fillText('うわがきしない');
    await userEvent.click(button('保存する'));
    expect((await screen.findByRole('alert')).textContent).toContain('その日の絵日記はすでにあります');
    expect((await screen.findByRole('link', { name: 'その日の絵日記を編集する' })).getAttribute('href')).toBe(`/diaries/${TODAY}/edit`);
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('うわがきしない');
    expect(calls.filter((c) => c.init?.method === 'PUT')).toHaveLength(0);
  });

  // (6) 編集の保存が 404(別の端末で消された)
  it('shows the sentence of the edit screen when the diary was deleted elsewhere and keeps the input (US3-6)', async () => {
    mockFetch({
      ...MINE,
      [MY_NOTEBOOK]: slice([...three, item(TODAY, 'ほぞんずみ')]),
      [READ_DIARY]: { status: 200, body: savedText('ほぞんずみ') },
      'PUT /api/v1/me/diaries/2026-01-05': problem(404, 'not-found', '見つかりません'),
    });
    renderApp();
    await screen.findByText('ほぞんずみ');
    await userEvent.click(button('次のページ'));
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('ほぞんずみ');
    });
    await userEvent.type(screen.getByLabelText('文章'), 'へんこう');
    await userEvent.click(button('保存する'));
    expect((await screen.findByRole('alert')).textContent).toContain('見つかりません');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('ほぞんずみへんこう');
  });

  // (7) ほかの日付の書きかけの案内
  it('lists the drafts of other dates on the new today page with a link to the entry screen (US3-7, FR-009)', async () => {
    await saveNewDraft('alice', { date: '2026-01-10', body: 'とおかのぶん', weather: '', image: null });
    mockFetch(base);
    await openToday();
    const notice = await screen.findByRole('navigation', { name: '書きかけの絵日記' });
    expect(notice.textContent).toContain('書きかけの絵日記があります');
    expect(within(notice).getByRole('link', { name: '2026年1月10日(土)' }).getAttribute('href')).toBe('/diaries/new?date=2026-01-10');
  });

  // (8) 離れたあとの書きかけの保存の失敗
  it('shows a failure in the notebook when the draft cannot be written after leaving the page (T4, 憲章 VIII)', async () => {
    mockFetch(base);
    await openToday();
    failing.newDates.add(TODAY);
    await userEvent.type(screen.getByLabelText('文章'), 'かけない');
    await userEvent.click(button('前のページ'));
    const alert = await screen.findByRole('alert');
    expect(within(screen.getByRole('region', { name: 'ありすさんのノート' })).getByRole('alert')).toBe(alert);
    expect(announcement()).toBe('2026年1月3日(土)のページ');
  });

  // (9) 保存中に離れる(監査 M1 の (a))
  it('keeps showing the page the user moved to when the save succeeds after leaving (監査 M1)', async () => {
    const d = deferPost({ ...base, [TODAY_READ]: slice([three[2], todayItem()], true, false), [READ_DIARY]: { status: 200, body: savedText() } });
    const { router } = renderApp();
    await todayHeading();
    await fillText();
    await userEvent.click(button('保存する'));
    await waitFor(() => {
      expect(d.pending()).toBe(true);
    });
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    d.release(201, savedText());
    await waitFor(() => {
      expect(d.calls.map((c) => c.url)).toContain(TODAY_READ);
    });
    await waitFor(() => {
      expect(announcement()).toBe('2026年1月3日(土)のページ');
    });
    // 「保存しました」は出さず、URL は今日のページを指さない
    expect(screen.queryByText('保存しました')).toBeNull();
    expect(router.state.location.search).not.toContain('page=today');
    await userEvent.click(button('次のページ'));
    expect(await screen.findByText('きょうは はれ')).toBeTruthy();
    expect(announcement()).toBe(`${formatJapaneseDate(TODAY)}のページ`);
    await userEvent.click(button('次のページ'));
    expect(await todayHeading('今日の日記を編集')).toBeTruthy();
  });

  it('keeps the back cover when the save succeeds after moving to it (監査 M1)', async () => {
    const d = deferPost({ ...base, [TODAY_READ]: slice([three[2], todayItem()], true, false), [READ_DIARY]: { status: 200, body: savedText() } });
    renderApp();
    await todayHeading();
    await fillText();
    await userEvent.click(button('保存する'));
    await waitFor(() => {
      expect(d.pending()).toBe(true);
    });
    await userEvent.click(button('次のページ'));
    expect(announcement()).toBe('裏表紙。これより後ろのページはありません');
    d.release(201, savedText());
    await waitFor(() => {
      expect(d.calls.map((c) => c.url)).toContain(TODAY_READ);
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(announcement()).toBe('裏表紙。これより後ろのページはありません');
    expect(button('次のページ').disabled).toBe(true);
    await userEvent.click(button('前のページ'));
    expect(await todayHeading('今日の日記を編集')).toBeTruthy();
  });

  // (10) 保存中に離れて、保存が失敗する
  it('shows the failure in the notebook, keeps the order and restores the input when the save fails after leaving (監査 M1)', async () => {
    const d = deferPost(base);
    renderApp();
    await todayHeading();
    await fillText('もどる');
    await userEvent.click(button('保存する'));
    await waitFor(() => {
      expect(d.pending()).toBe(true);
    });
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    d.release(500, { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('サーバーでエラー');
    expect(within(screen.getByRole('region', { name: 'ありすさんのノート' })).getByRole('alert')).toBe(alert);
    expect(announcement()).toBe('2026年1月3日(土)のページ');
    await userEvent.click(button('次のページ'));
    await todayHeading();
    expect(await screen.findByDisplayValue('もどる')).toBeTruthy();
  });

  // (11) 表示中に日付が変わっても、今日のページの日付は変わらない
  it('saves with the date the page was opened with even when the date of the device moves on (Edge Cases, 監査 L3)', async () => {
    const calls = mockFetch({
      ...base,
      'POST /api/v1/me/diaries': created,
      [TODAY_READ]: slice([three[2], todayItem()], true, false),
      [READ_DIARY]: { status: 200, body: savedText() },
    });
    await openToday();
    await fillText();
    vi.setSystemTime(new Date(2026, 0, 6, 0, 5));
    await userEvent.click(button('保存する'));
    await screen.findByRole('heading', { name: '今日の日記を編集' });
    const post = calls.find((c) => c.init?.method === 'POST');
    expect((post?.init?.body as FormData).get('date')).toBe(TODAY);
    expect(calls.map((c) => c.url)).toContain(TODAY_READ);
    expect(screen.getByLabelText<HTMLInputElement>('日付').value).toBe(TODAY);
  });

  // (12) 保存中に離れて戻る(監査 L4)
  it('does not accept input while the save of today is still running, and leaves no stale draft after it succeeds (監査 L4)', async () => {
    const d = deferPost({ ...base, [TODAY_READ]: slice([three[2], todayItem()], true, false), [READ_DIARY]: { status: 200, body: savedText() } });
    renderApp();
    await todayHeading();
    await fillText();
    await userEvent.click(button('保存する'));
    await waitFor(() => {
      expect(d.pending()).toBe(true);
    });
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('みっかめ')).toBeTruthy();
    // 保存が終わる前に戻る: 書きかけは戻るが、保存が終わるまで入力できない
    await userEvent.click(button('次のページ'));
    await todayHeading();
    expect(await screen.findByDisplayValue('きょうは はれ')).toBeTruthy();
    expect(screen.getByLabelText('文章').matches(':disabled')).toBe(true);
    expect(button('保存する').matches(':disabled')).toBe(true);
    // 保存が成功すると、保存済みの内容の編集のページになり、古い新規の書きかけは残らない
    d.release(201, savedText());
    expect(await todayHeading('今日の日記を編集')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうは はれ');
      expect(screen.getByLabelText('文章').matches(':disabled')).toBe(false);
    });
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(await loadNewDraft('alice', TODAY)).toBeNull();
    expect(await loadDraft('alice', TODAY)).toBeNull();
  });

  // (12b) 保存中に離れて戻り、保存が失敗する: 入力は戻っていて、また入力できる
  it('lets the user type again after the save that was running while the page was left fails (監査 L4)', async () => {
    const d = deferPost(base);
    renderApp();
    await todayHeading();
    await fillText('やりなおし');
    await userEvent.click(button('保存する'));
    await waitFor(() => {
      expect(d.pending()).toBe(true);
    });
    await userEvent.click(button('前のページ'));
    await screen.findByText('みっかめ');
    await userEvent.click(button('次のページ'));
    await todayHeading();
    expect(screen.getByLabelText('文章').matches(':disabled')).toBe(true);
    d.release(500, { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 });
    await waitFor(() => {
      expect(screen.getByLabelText('文章').matches(':disabled')).toBe(false);
    });
    // 書きかけの読み込みは非同期のため、負荷が高いときは少し遅れて入る
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('やりなおし');
    });
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
  });
});

// 日記が0件でも、ノートの中で書き始められる(029 US4)
describe('today page: a notebook with no diaries (029 US4)', () => {
  const EMPTY = 'まだ絵日記がありません';
  const empty = { ...MINE, [MY_NOTEBOOK]: slice([]) };

  // (1)
  it('opens on the today page with the four buttons and no empty sentence (US4-1, FR-006a)', async () => {
    mockFetch(empty);
    renderApp();
    expect(await todayHeading()).toBeTruthy();
    expect(screen.getByRole('region', { name: 'ありすさんのノート' })).toBeTruthy();
    for (const name of ['表紙へ', '前のページ', '次のページ', '裏表紙へ']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.queryByText(EMPTY, { exact: false })).toBeNull();
    expect(screen.queryByRole('link', { name: '絵日記を書く' })).toBeNull();
  });

  // (2)、(3)
  it('has the front cover before the today page without a date, and the back cover after it (US4-2〜US4-4)', async () => {
    mockFetch(empty);
    const { container } = renderApp();
    await todayHeading();
    await userEvent.click(button('前のページ'));
    expect(announcement()).toContain('ありすさんのノートの表紙');
    expect(announcement()).not.toContain('最新');
    expect(container.querySelector('.cover-board--front .cover-board__name')?.textContent).toBe('ありすさんのノート');
    expect(container.querySelector('.cover-board__latest')).toBeNull();
    await userEvent.click(button('次のページ'));
    expect(await todayHeading()).toBeTruthy();
    await userEvent.click(button('次のページ'));
    expect(announcement()).toBe('裏表紙。これより後ろのページはありません');
    await userEvent.click(button('前のページ'));
    await todayHeading();
    await userEvent.click(button('表紙へ'));
    expect(container.querySelector('.cover-board--front')).not.toBeNull();
    await userEvent.click(button('次のページ'));
    await todayHeading();
    await userEvent.click(button('裏表紙へ'));
    expect(container.querySelector('.cover-board--back')).not.toBeNull();
  });

  // (4)
  it('becomes front cover, the diary page, the edit today page and the back cover after saving (US4-5, SC-008)', async () => {
    mockFetch({
      ...empty,
      'POST /api/v1/me/diaries': { status: 201, body: diaryOf() },
      [TODAY_READ]: slice([todayItem()], false, false),
      [`/api/v1/users/alice/diaries/${TODAY}`]: { status: 200, body: diaryOf() },
    });
    const { container } = renderApp();
    await todayHeading();
    await fillRequired();
    await userEvent.click(button('保存する'));
    expect(await todayHeading('今日の日記を編集')).toBeTruthy();
    await userEvent.click(button('前のページ'));
    expect(await screen.findByText('きょうは はれ')).toBeTruthy();
    expect(announcement()).toBe(`${formatJapaneseDate(TODAY)}のページ`);
    await userEvent.click(button('前のページ'));
    expect(container.querySelector('.cover-board--front')).not.toBeNull();
    expect(announcement()).toContain('最新');
    await userEvent.click(button('次のページ'));
    await userEvent.click(button('次のページ'));
    expect(await todayHeading('今日の日記を編集')).toBeTruthy();
    await userEvent.click(button('次のページ'));
    expect(container.querySelector('.cover-board--back')).not.toBeNull();
  });

  // (5)
  it('shows the failure, not an empty notebook or the today page, when reading fails (US4-6, SC-008, T9)', async () => {
    mockFetch({ ...MINE, [MY_NOTEBOOK]: problem(500) });
    renderApp();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /今日の日記/ })).toBeNull();
    expect(screen.queryByRole('region', { name: /のノート$/ })).toBeNull();
    expect(screen.queryByText(EMPTY, { exact: false })).toBeNull();
  });

  // (6)
  it("keeps another user's empty notebook as it is (US5-5)", async () => {
    mockFetch({ ...CAROL, '/api/v1/users/carol/notebook?limit=10': slice([]) });
    renderApp('/users/carol');
    expect(await screen.findByText('まだ絵日記がありません。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '前のページ' })).toBeNull();
    expect(screen.queryByRole('heading', { name: /今日の日記/ })).toBeNull();
  });
});

describe("today page: other users' notebooks (029 US5)", () => {
  const carolItems = [item('2026-01-01', 'きゃろるの1', carol), item('2026-01-02', 'きゃろるの2', carol)];
  const CAROL_NOTEBOOK = '/api/v1/users/carol/notebook?limit=10';

  // (1) T028 は実装済みで通る回帰のテスト
  it('cannot open ?page=today in another notebook, with no request and no input (US5-4, FR-018, T1)', async () => {
    const calls = mockFetch({ ...CAROL, [CAROL_NOTEBOOK]: slice(carolItems) });
    renderApp('/users/carol?page=today');
    expect(await screen.findByText('このページは開けません。日記がないか、閲覧できません。')).toBeTruthy();
    expect(screen.getByRole('link', { name: '最新のページを開く' })).toBeTruthy();
    expect(calls.filter((c) => c.url.includes('/users/carol/notebook'))).toHaveLength(0);
    expect(calls.filter((c) => c.url.includes('/me/diaries'))).toHaveLength(0);
    expect(screen.queryByLabelText('文章')).toBeNull();
    expect(screen.queryByRole('heading', { name: /今日の日記/ })).toBeNull();
  });

  // (2)
  it("ends another user's notebook with the back cover and announces no today page (US5-1, US5-2, FR-020, T7)", async () => {
    mockFetch({ ...CAROL, [CAROL_NOTEBOOK]: slice(carolItems) });
    const { container } = renderApp('/users/carol');
    expect(await screen.findByText('きゃろるの2')).toBeTruthy();
    await userEvent.click(button('次のページ'));
    expect(container.querySelector('.cover-board--back')).not.toBeNull();
    expect(announcement()).toBe('裏表紙。これより後ろのページはありません');
    expect(announcement()).not.toContain('今日');
    expect(screen.queryByLabelText('文章')).toBeNull();
    expect(screen.queryByRole('heading', { name: /今日の日記/ })).toBeNull();
  });

  // (3)
  it('shows the same today page for my own id as for the toolbar route (US5-6, FR-001)', async () => {
    mockFetch({ ...MINE, [MY_NOTEBOOK]: slice(three) });
    renderApp('/users/alice');
    expect(await todayHeading()).toBeTruthy();
  });

  // (4)
  it('opens ?page=today in my notebook and refuses ?page=TODAY (US5-6, FR-018)', async () => {
    mockFetch({ ...MINE, [MY_NOTEBOOK]: slice(three), '/api/v1/users/alice/notebook?page=TODAY&limit=10': slice(three) });
    const first = renderApp('/users/alice?page=today');
    expect(await todayHeading()).toBeTruthy();
    first.unmount();
    renderApp('/users/alice?page=TODAY');
    expect(await screen.findByText('このページは開けません。日記がないか、閲覧できません。')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /今日の日記/ })).toBeNull();
  });
});

describe('today page: turning to and from it, swiping and the history (029 US6)', () => {
  const base = { ...MINE, [MY_NOTEBOOK]: slice(three) };
  const TYPED = 'かきかけのもじ';
  const typeToday = async () => {
    await userEvent.type(await screen.findByLabelText('文章'), TYPED);
  };
  const frame = (container: HTMLElement) => container.querySelector('.notebook__turn') as HTMLElement;
  const swipe = (target: Element, from: number, to: number, id = 1) => {
    fireEvent.pointerDown(target, { pointerId: id, pointerType: 'touch', clientX: from, clientY: 100 });
    fireEvent.pointerUp(target, { pointerId: id, pointerType: 'touch', clientX: to, clientY: 100 });
  };

  // (1) US6-1
  it('riffles three blank leaves and the outgoing diary to the back cover, with no input in the frame (US6-1, FR-016)', async () => {
    setReducedMotion(false);
    mockFetch(base);
    const { container } = renderApp();
    await todayHeading();
    await typeToday();
    await userEvent.click(button('前のページ'));
    await screen.findByText('みっかめ');
    act(() => {
      for (const leaf of container.querySelectorAll('.notebook__leaf')) fireEvent.animationEnd(leaf);
    });
    await userEvent.click(button('裏表紙へ'));
    const f = frame(container);
    expect(f.querySelectorAll('.notebook__leaf')).toHaveLength(4);
    expect(f.querySelectorAll('.notebook__leaf--blank')).toHaveLength(3);
    expect(f.querySelector('textarea, input')).toBeNull();
    expect(f.textContent).not.toContain(TYPED);
    expect(f.textContent).not.toContain('今日の日記');
    expect(container.querySelector('.cover-board--back')).not.toBeNull();
  });

  // (2) US6-2
  it('turns one blank leaf from the today page to the back cover (US6-2, FR-016)', async () => {
    setReducedMotion(false);
    mockFetch(base);
    const { container } = renderApp();
    await todayHeading();
    await typeToday();
    await userEvent.click(button('裏表紙へ'));
    const f = frame(container);
    expect(f.querySelectorAll('.notebook__leaf')).toHaveLength(1);
    expect(f.querySelector('.notebook__leaf--blank')).not.toBeNull();
    expect(f.querySelector('textarea, input')).toBeNull();
    expect(f.textContent).not.toContain(TYPED);
  });

  // (3)
  it('keeps a blank sheet under the leaf when going back from the today page (US6-1, FR-016)', async () => {
    setReducedMotion(false);
    mockFetch(base);
    const { container } = renderApp();
    await todayHeading();
    await typeToday();
    await userEvent.click(button('前のページ'));
    const f = frame(container);
    expect(f.querySelector('textarea, input')).toBeNull();
    expect(f.textContent).not.toContain(TYPED);
  });

  // (4) US6-3
  it('goes to the front cover from the today page and keeps the input when coming back (US6-3, FR-015)', async () => {
    mockFetch(base);
    const { container } = renderApp();
    await todayHeading();
    await typeToday();
    await userEvent.click(button('表紙へ'));
    expect(container.querySelector('.cover-board--front')).not.toBeNull();
    await userEvent.click(button('裏表紙へ'));
    await userEvent.click(button('前のページ'));
    expect(await todayHeading()).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe(TYPED);
    });
  });

  // (5)
  it('does not turn with the arrow keys while the focus is in the text field (FR-013)', async () => {
    mockFetch(base);
    renderApp();
    await todayHeading();
    const text = screen.getByLabelText<HTMLTextAreaElement>('文章');
    await userEvent.type(text, 'あ');
    await userEvent.keyboard('{ArrowLeft}{ArrowRight}');
    expect(screen.getByRole('heading', { name: '今日の日記を書く' })).toBeTruthy();
    expect(text.value).toBe('あ');
  });

  // (6)
  it('does not turn for a swipe starting on a control, and turns for one starting on the margin (FR-013)', async () => {
    mockFetch(base);
    const { container } = renderApp();
    await todayHeading();
    swipe(screen.getByLabelText('文章'), 100, 200);
    swipe(screen.getByRole('tab', { name: 'テキスト日記' }), 100, 200, 2);
    swipe(button('保存する'), 100, 200, 3);
    expect(screen.getByRole('heading', { name: '今日の日記を書く' })).toBeTruthy();
    swipe(container.querySelector('.notebook__today') as Element, 100, 200, 4);
    expect(await screen.findByText('みっかめ')).toBeTruthy();
  });

  it('still turns for a swipe starting on a link of a diary page (FR-013)', async () => {
    mockFetch({ ...base });
    renderApp();
    await todayHeading();
    await userEvent.click(button('前のページ'));
    await screen.findByText('みっかめ');
    const link = document.querySelector('.notebook__page a') as Element;
    swipe(link, 200, 100);
    expect(await todayHeading()).toBeTruthy();
  });

  // (7) US6-6
  it('draws no frame to and from the today page when motion is reduced (US6-6, FR-016)', async () => {
    mockFetch(base);
    const { container } = renderApp();
    await todayHeading();
    await userEvent.click(button('前のページ'));
    expect(container.querySelector('.notebook__turn')).toBeNull();
    await userEvent.click(button('次のページ'));
    expect(container.querySelector('.notebook__turn')).toBeNull();
    await userEvent.click(button('裏表紙へ'));
    expect(container.querySelector('.notebook__turn')).toBeNull();
  });

  // (8) US6-4
  it('comes back to the today page with the input after leaving and going back in the history (US6-4, FR-017)', async () => {
    mockFetch(base);
    const { router } = renderApp();
    await todayHeading();
    await typeToday();
    await userEvent.click(button('前のページ'));
    await screen.findByText('みっかめ');
    await userEvent.click(button('次のページ'));
    await todayHeading();
    expect(search(router)).toContain('page=today');
    await act(async () => {
      await router.navigate('/users/alice/diaries/2026-01-01');
    });
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await todayHeading()).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe(TYPED);
    });
  });
});
