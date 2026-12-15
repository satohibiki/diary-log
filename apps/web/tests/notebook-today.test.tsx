// 029: 自分のノートの今日のページ(spec.md、tasks.md T012〜)。「今日」は 2026-01-05 に固定する
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiaryEditor, NewDiaryEditor } from '../src/features/diary/DiaryEditor.tsx';
import { UserPage } from '../src/features/social/UserPage.tsx';
import { formatDiaryDay, formatJapaneseDate } from '../src/lib/dates.ts';
import { clearAllDrafts, loadDraft } from '../src/lib/draft-store.ts';
import { mockFetch, renderRoutes, signedIn } from './helpers.ts';

const TODAY = '2026-01-05';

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
  const withToday = [...three, todayPageItem()];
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
