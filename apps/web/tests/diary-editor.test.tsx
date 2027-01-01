import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiaryEditor, NewDiaryEditor } from '../src/features/diary/DiaryEditor.tsx';
import { DiaryForm } from '../src/features/diary/DiaryForm.tsx';
import { DiaryView } from '../src/features/diary/DiaryView.tsx';
import { formatDiaryDay, todayLocal } from '../src/lib/dates.ts';
import { clearAllDrafts, listNewDraftDates, loadDraft, loadNewDraft, saveDraft, saveNewDraft } from '../src/lib/draft-store.ts';
import { me, mockFetch, renderRoutes } from './helpers.ts';

vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => me }));

// 051: 聞き取りのフックは偽に差し替える(onText を直接呼べる)。聞き取りそのものは use-voice-input.test.tsx で確かめる。
// 既定は「使えない」(既存のテストの画面は変えない)
const voice = vi.hoisted(() => ({
  state: 'unsupported',
  notice: null as string | null,
  onText: null as ((text: string) => void) | null,
  toggle: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock('../src/features/diary/voice/use-voice-input.ts', () => ({
  useVoiceInput: ({ onText }: { onText: (text: string) => void }) => {
    voice.onText = onText;
    return { state: voice.state, notice: voice.notice, toggle: voice.toggle, cancel: voice.cancel };
  },
}));

// 029: 書きかけの保存の失敗を再現する。既定では本物の draft-store に任せる
const failing = vi.hoisted(() => ({ newDates: new Set<string>(), edit: false }));
vi.mock('../src/lib/draft-store.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/draft-store.ts')>();
  return {
    ...actual,
    saveNewDraft: (user: string, draft: Parameters<typeof actual.saveNewDraft>[1]) =>
      failing.newDates.has(draft.date)
        ? Promise.reject(new Error('書きかけを保存できませんでした'))
        : actual.saveNewDraft(user, draft),
    saveDraft: (user: string, slot: string, draft: Parameters<typeof actual.saveDraft>[2]) =>
      failing.edit ? Promise.reject(new Error('書きかけを保存できませんでした')) : actual.saveDraft(user, slot, draft),
  };
});

beforeEach(async () => {
  voice.state = 'unsupported';
  voice.notice = null;
  voice.onText = null;
  voice.toggle.mockReset();
  voice.cancel.mockReset();
  failing.newDates.clear();
  failing.edit = false;
  await clearAllDrafts();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:preview', revokeObjectURL: () => undefined }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const diary = {
  date: '2026-11-01',
  style: 'picture',
  body: '<script>alert(1)</script> と かいた',
  weather: 'rainy',
  imageUrl: '/api/v1/users/alice/diaries/2026-11-01/image?v=1',
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
  tags: [],
};

function renderEditor(path = '/diaries/new') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Link to="/diaries/new">書く</Link>
      <Routes>
        <Route path="/diaries/new" element={<NewDiaryEditor />} />
        <Route path="/diaries/:date/edit" element={<DiaryEditor />} />
        <Route path="/users/:handle/diaries/:date" element={<p>閲覧画面</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillAll() {
  const file = new File(['img'], 'a.png', { type: 'image/png' });
  await userEvent.upload(screen.getByLabelText('絵(画像)'), file);
  await userEvent.click(screen.getByLabelText('晴れ'));
  await userEvent.type(screen.getByLabelText('文章'), 'きょうは はれ');
}

describe('DiaryEditor', () => {
  it('defaults the date to today and does not allow future dates', () => {
    renderEditor();
    const input = screen.getByLabelText('日付');
    expect((input as HTMLInputElement).value).toBe(todayLocal());
    expect(input.getAttribute('max')).toBe(todayLocal());
  });

  // 002 FR-006 で縦書き(001 FR-010)を横書きの罫線に置き換えたため、縦書きの確認はページ構成の確認に置き換えた
  it('lays out the editor as a diary page: picture, date and weather, then ruled text', () => {
    const { container } = renderEditor();
    const sheet = container.querySelector('.diary-page__sheet');
    expect(sheet).not.toBeNull();
    expect(container.querySelector('.diary-page__picture')?.contains(screen.getByLabelText('絵(画像)'))).toBe(true);
    const day = container.querySelector('.diary-page__day');
    expect(day?.contains(screen.getByLabelText('日付'))).toBe(true);
    expect(day?.textContent).toContain(formatDiaryDay(todayLocal()));
    const weather = container.querySelector('.diary-page__weather');
    const group = screen.getByRole('group', { name: '天気' });
    expect(weather?.contains(group)).toBe(true);
    expect(['晴れ', 'くもり', '雨', '雪'].map((w) => group.contains(screen.getByLabelText(w)))).toEqual([true, true, true, true]);
    const body = screen.getByLabelText('文章');
    expect(container.querySelector('.diary-page__body')?.contains(body)).toBe(true);
    expect(body.classList.contains('ruled-text')).toBe(true);
  });

  it('shows the year outside the page and only month, day, and weekday inside', () => {
    const { container } = renderEditor();
    const year = `${todayLocal().slice(0, 4)}年`;
    expect(container.querySelector('.diary-page__sheet')?.textContent).not.toContain(year);
    expect(container.querySelector('.diary-page')?.textContent).toContain(year);
  });

  // 003 FR-005: 日付の変更は変更後の日付の書きかけを確かめてから反映するため、反映を待つ(期待は変えない)
  it('updates the date field text when the date changes', async () => {
    const { container } = renderEditor();
    fireEvent.change(screen.getByLabelText('日付'), { target: { value: '2026-11-03' } });
    await vi.waitFor(() => {
      expect(container.querySelector('.diary-page__day')?.textContent).toContain('11月 3日(火)');
    });
  });

  it('lets only one weather be chosen', async () => {
    renderEditor();
    await userEvent.click(screen.getByLabelText('晴れ'));
    await userEvent.click(screen.getByLabelText('雨'));
    expect(screen.getByLabelText<HTMLInputElement>('雨').checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('晴れ').checked).toBe(false);
  });

  it('rejects a future date when saving', async () => {
    const calls = mockFetch({});
    renderEditor();
    await fillAll();
    fireEvent.change(screen.getByLabelText('日付'), { target: { value: '2999-01-01' } });
    // 003 FR-005: 日付の変更の反映を待つ
    await vi.waitFor(() => {
      expect(screen.getByLabelText<HTMLInputElement>('日付').value).toBe('2999-01-01');
    });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect((await screen.findByRole('alert')).textContent).toContain('未来の日付は選べません');
    // 022: 入力候補の読み込み(GET /me/tags)のほかに、要求はない
    expect(calls.filter((c) => c.url !== '/api/v1/me/tags')).toHaveLength(0);
  });

  it('shows the remaining characters', async () => {
    renderEditor();
    expect(screen.getByText('残り 400 文字')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('文章'), 'あい');
    expect(screen.getByText('残り 398 文字')).toBeTruthy();
  });

  it('lists missing items instead of saving', async () => {
    const calls = mockFetch({});
    renderEditor();
    // 下書きの読み込みが終わるまで保存ボタンは押せない
    await vi.waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '保存する' }).disabled).toBe(false);
    });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('絵');
    expect(alert.textContent).toContain('文章');
    expect(alert.textContent).toContain('天気');
    // 022: 入力候補の読み込み(GET /me/tags)のほかに、要求はない
    expect(calls.filter((c) => c.url !== '/api/v1/me/tags')).toHaveLength(0);
  });

  it('keeps the input and shows the error when saving fails', async () => {
    mockFetch({ 'POST /api/v1/me/diaries': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderEditor();
    await fillAll();
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうは はれ');
  });

  it('tells the user that a connection is required when offline', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    renderEditor();
    await fillAll();
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect((await screen.findByRole('alert')).textContent).toContain('接続');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうは はれ');
  });

  it('guides to editing when a diary already exists for the date', async () => {
    mockFetch({ 'POST /api/v1/me/diaries': { status: 409, body: { type: 'diary-exists', title: 'その日付の絵日記は既にあります', status: 409 } } });
    renderEditor();
    await fillAll();
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    const link = await screen.findByRole('link', { name: 'その日の絵日記を編集する' });
    expect(link.getAttribute('href')).toBe(`/diaries/${todayLocal()}/edit`);
  });

  // 新規の書きかけを日付ごとに保持するようにしたため(003 FR-003)、今日の日付の書きかけが消えることを確かめる
  it('saves and clears the draft', async () => {
    mockFetch({ 'POST /api/v1/me/diaries': { status: 201, body: { ...diary, date: todayLocal() } } });
    renderEditor();
    await fillAll();
    await vi.waitFor(async () => {
      expect(await loadNewDraft('alice', todayLocal())).not.toBeNull();
    });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect(await loadNewDraft('alice', todayLocal())).toBeNull();
  });

  // 別の日付の書きかけが「書く」で戻る動きは 003 FR-001、FR-003 に反するため、今日の日付の書きかけで確かめる
  it('restores a draft saved before the tab was closed', async () => {
    await saveNewDraft('alice', { date: todayLocal(), body: 'のこっていた', weather: 'snowy', image: null });
    renderEditor();
    expect(await screen.findByDisplayValue('のこっていた')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('雪').checked).toBe(true);
  });

  it('writes the draft shortly after typing', async () => {
    renderEditor();
    await vi.waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '保存する' }).disabled).toBe(false);
    });
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'したがき' } });
    await vi.waitFor(
      async () => {
        // 新規の書きかけは日付ごとのキーに保持する(003 FR-003)
        expect((await loadNewDraft('alice', todayLocal()))?.body).toBe('したがき');
      },
      { timeout: 2000, interval: 100 },
    );
  });
});

// 003: 「書く」で開く絵日記の日付を今日にする
describe('DiaryEditor on 2026-11-22', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 22, 9, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const dateInput = () => screen.getByLabelText<HTMLInputElement>('日付');
  const ready = () =>
    vi.waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '保存する' }).disabled).toBe(false);
    });

  it('opens today even if an empty legacy draft has another date', async () => {
    await saveDraft('alice', 'new', { date: '2026-11-08', body: '', weather: '', image: null });
    const { container } = renderEditor();
    await ready();
    expect(dateInput().value).toBe('2026-11-22');
    expect(container.querySelector('.diary-page__day')?.textContent).toContain(formatDiaryDay('2026-11-22'));
    expect(formatDiaryDay('2026-11-22')).toBe('11月 22日(日)');
  });

  it('does not put a draft of another date into today', async () => {
    await saveNewDraft('alice', { date: '2026-11-08', body: '11がつ8かのぶん', weather: 'sunny', image: null });
    renderEditor();
    await ready();
    expect(dateInput().value).toBe('2026-11-22');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('晴れ').checked).toBe(false);
  });

  it('restores the draft of today', async () => {
    await saveNewDraft('alice', { date: '2026-11-22', body: 'きょうのぶん', weather: 'snowy', image: null });
    renderEditor();
    expect(await screen.findByDisplayValue('きょうのぶん')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('雪').checked).toBe(true);
    expect(dateInput().value).toBe('2026-11-22');
  });

  it('does not keep a draft when nothing is entered', async () => {
    renderEditor();
    await ready();
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(await listNewDraftDates('alice')).toEqual([]);
    expect(await loadDraft('alice', 'new')).toBeNull();
  });

  it('removes the draft when all input is cleared', async () => {
    renderEditor();
    await ready();
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'けす' } });
    await vi.waitFor(async () => {
      expect((await loadNewDraft('alice', '2026-11-22'))?.body).toBe('けす');
    }, { timeout: 2000, interval: 100 });
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: '' } });
    await vi.waitFor(async () => {
      expect(await loadNewDraft('alice', '2026-11-22')).toBeNull();
    }, { timeout: 2000, interval: 100 });
  });

  it('opens today again when 書く is pressed on an editor opened for another date', async () => {
    renderEditor('/diaries/new?date=2026-11-15');
    await ready();
    expect(dateInput().value).toBe('2026-11-15');
    await userEvent.click(screen.getByRole('link', { name: '書く' }));
    await ready();
    expect(dateInput().value).toBe('2026-11-22');
  });

  it('opens the chosen date without the draft of today', async () => {
    await saveNewDraft('alice', { date: '2026-11-22', body: 'きょう', weather: '', image: null });
    renderEditor('/diaries/new?date=2026-11-15');
    await ready();
    expect(dateInput().value).toBe('2026-11-15');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('');
  });

  it('restores the draft of the chosen date', async () => {
    await saveNewDraft('alice', { date: '2026-11-15', body: '15にち', weather: '', image: null });
    renderEditor('/diaries/new?date=2026-11-15');
    expect(await screen.findByDisplayValue('15にち')).toBeTruthy();
    expect(dateInput().value).toBe('2026-11-15');
  });

  it('opens today for a future or invalid date in the URL', async () => {
    for (const value of ['2026-11-23', 'abc']) {
      const { unmount } = renderEditor(`/diaries/new?date=${value}`);
      await ready();
      expect(dateInput().value).toBe('2026-11-22');
      unmount();
    }
  });

  it('moves the draft to the new date when the date changes', async () => {
    renderEditor();
    await ready();
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'うつす' } });
    await vi.waitFor(async () => {
      expect((await loadNewDraft('alice', '2026-11-22'))?.body).toBe('うつす');
    }, { timeout: 2000, interval: 100 });
    fireEvent.change(dateInput(), { target: { value: '2026-11-15' } });
    await vi.waitFor(async () => {
      expect((await loadNewDraft('alice', '2026-11-15'))?.body).toBe('うつす');
      expect(await loadNewDraft('alice', '2026-11-22')).toBeNull();
    }, { timeout: 2000, interval: 100 });
  });

  it('asks before replacing a draft of the new date, and keeps both when cancelled', async () => {
    await saveNewDraft('alice', { date: '2026-11-15', body: 'まえから', weather: '', image: null });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderEditor();
    await ready();
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'いまの' } });
    await vi.waitFor(async () => {
      expect((await loadNewDraft('alice', '2026-11-22'))?.body).toBe('いまの');
    }, { timeout: 2000, interval: 100 });
    fireEvent.change(dateInput(), { target: { value: '2026-11-15' } });
    await vi.waitFor(() => {
      expect(confirm).toHaveBeenCalledWith('2026年11月15日(日)の書きかけを、いま書いている内容で置き換えますか?');
    });
    expect(dateInput().value).toBe('2026-11-22');
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect((await loadNewDraft('alice', '2026-11-15'))?.body).toBe('まえから');
    expect((await loadNewDraft('alice', '2026-11-22'))?.body).toBe('いまの');
  });

  it('lists drafts of other dates, newest first', async () => {
    await saveNewDraft('alice', { date: '2026-11-08', body: '8か', weather: '', image: null });
    await saveNewDraft('alice', { date: '2026-11-15', body: '15にち', weather: '', image: null });
    await saveNewDraft('alice', { date: '2026-11-22', body: 'きょう', weather: '', image: null });
    renderEditor();
    const notice = await screen.findByRole('navigation', { name: '書きかけ・下書きの絵日記' });
    expect(notice.textContent).toContain('書きかけ・下書きの絵日記があります');
    const links = within(notice).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['2026年11月15日(日)', '2026年11月8日(日)']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/diaries/new?date=2026-11-15', '/diaries/new?date=2026-11-08']);
  });

  it('shows no notice without non-empty drafts of other dates', async () => {
    await saveDraft('alice', 'new', { date: '2026-11-08', body: '', weather: '', image: null });
    await saveNewDraft('alice', { date: '2026-11-22', body: 'きょう', weather: '', image: null });
    renderEditor();
    await screen.findByDisplayValue('きょう');
    expect(screen.queryByRole('navigation', { name: '書きかけ・下書きの絵日記' })).toBeNull();
  });

  it('shows no notice on the edit screen', async () => {
    mockFetch({ '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body: diary } });
    await saveNewDraft('alice', { date: '2026-11-08', body: '8か', weather: '', image: null });
    renderEditor('/diaries/2026-11-01/edit');
    await ready();
    expect(screen.queryByRole('navigation', { name: '書きかけ・下書きの絵日記' })).toBeNull();
  });

  it('opens the draft of another date from the notice', async () => {
    await saveNewDraft('alice', { date: '2026-11-08', body: '8かのぶん', weather: '', image: null });
    await saveNewDraft('alice', { date: '2026-11-15', body: '15にち', weather: '', image: null });
    renderEditor();
    const notice = await screen.findByRole('navigation', { name: '書きかけ・下書きの絵日記' });
    await userEvent.click(within(notice).getByRole('link', { name: '2026年11月8日(日)' }));
    expect(await screen.findByDisplayValue('8かのぶん')).toBeTruthy();
    expect(dateInput().value).toBe('2026-11-08');
    const after = await screen.findByRole('navigation', { name: '書きかけ・下書きの絵日記' });
    await vi.waitFor(() => {
      expect(within(after).getAllByRole('link').map((a) => a.textContent)).toEqual(['2026年11月15日(日)']);
    });
  });

  it('replaces the draft of the new date when confirmed', async () => {
    await saveNewDraft('alice', { date: '2026-11-15', body: 'まえから', weather: '', image: null });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderEditor();
    await ready();
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'いまの' } });
    fireEvent.change(dateInput(), { target: { value: '2026-11-15' } });
    await vi.waitFor(async () => {
      expect(dateInput().value).toBe('2026-11-15');
      expect((await loadNewDraft('alice', '2026-11-15'))?.body).toBe('いまの');
      expect(await loadNewDraft('alice', '2026-11-22')).toBeNull();
    }, { timeout: 2000, interval: 100 });
  });
});

describe('DiaryView', () => {
  function renderView(handle = 'alice') {
    return renderRoutes(
      [
        { path: '/users/:handle/diaries/:date', element: <DiaryView /> },
        { path: '/calendar', element: <p>カレンダー画面</p> },
      ],
      [`/users/${handle}/diaries/2026-11-01`],
    );
  }

  it('shows markup in the body as plain text', async () => {
    mockFetch({ '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body: diary } });
    const { container } = renderView();
    expect(await screen.findByText(/<script>alert\(1\)<\/script>/)).toBeTruthy();
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText(/雨/)).toBeTruthy();
  });

  it('lets the owner delete after confirming', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockFetch({
      '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body: diary },
      'DELETE /api/v1/me/diaries/2026-11-01': { status: 204 },
    });
    renderView();
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    expect(confirm).toHaveBeenCalled();
    expect(await screen.findByText('カレンダー画面')).toBeTruthy();
    expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(true);
  });

  // 013 FR-011: 本人の画面で自分の日記がない過去の日付は「この日の日記を書く」になるため、見えない日記の例は他人の画面にする
  it('shows the not-found message for diaries it cannot see', async () => {
    mockFetch({ '/api/v1/users/bobby/diaries/2026-11-01': { status: 404, body: { type: 'not-found', title: '見つかりません', status: 404 } } });
    renderView('bobby');
    expect((await screen.findByRole('alert')).textContent).toContain('見つかりません');
  });
});

// 008: スタイルのタブで書く(contracts/editor-ui.md §2、data-model.md の「保存時の判定」)
describe('DiaryEditor styles', () => {
  const formOf = (calls: { init: RequestInit | undefined }[]) => calls.at(-1)?.init?.body as FormData;
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存する' });
  const waitLoaded = () =>
    vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
  const created = (style: string) => ({ status: 201, body: { ...diary, style, imageUrl: null, date: todayLocal() } });

  it('opens with three tabs and the picture diary selected (US1-1)', async () => {
    renderEditor();
    await waitLoaded();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['絵日記', 'テキスト日記', '1行日記']);
    expect(screen.getByRole('tab', { name: '絵日記' }).getAttribute('aria-selected')).toBe('true');
    const panel = screen.getByRole('tabpanel');
    expect(panel.getAttribute('aria-labelledby')).toBe(screen.getByRole('tab', { name: '絵日記' }).id);
  });

  it('shows date, four weathers and ruled text without an image for a text diary (US1-2)', async () => {
    const { container } = renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
    expect(screen.queryByLabelText('絵(画像)')).toBeNull();
    expect(container.querySelector('figure')).toBeNull();
    expect(screen.getByLabelText('日付')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: '天気' })).getAllByRole('radio')).toHaveLength(4);
    expect(screen.getByLabelText('文章').classList.contains('ruled-text')).toBe(true);
    expect(screen.getByText('残り 400 文字')).toBeTruthy();
  });

  it('shows a none weather option and a one row body for a one line diary (US1-3)', async () => {
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: '1行日記' }));
    expect(screen.queryByLabelText('絵(画像)')).toBeNull();
    const radios = within(screen.getByRole('group', { name: '天気' })).getAllByRole('radio');
    expect(radios).toHaveLength(5);
    expect(screen.getByLabelText('なし')).toBeTruthy();
    const body = screen.getByLabelText<HTMLTextAreaElement>('文章');
    expect(body.tagName).toBe('TEXTAREA');
    expect(body.rows).toBe(1);
    expect(body.hasAttribute('maxlength')).toBe(false);
    expect(screen.getByText('残り 50 文字')).toBeTruthy();
  });

  it('blocks 51 characters and saves 50 in a one line diary (US1-8, US1-13)', async () => {
    const calls = mockFetch({ 'POST /api/v1/me/diaries': created('line') });
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: '1行日記' }));
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'あ'.repeat(51) } });
    expect(screen.getByText('1 文字多い')).toBeTruthy();
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('1文字多い');
    expect(calls.filter((c) => c.init?.method === 'POST')).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'あ'.repeat(50) } });
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect(formOf(calls).get('body')).toBe('あ'.repeat(50));
  });

  it('does not insert a line break on Enter or from a paste in a one line diary (US1-9)', async () => {
    const calls = mockFetch({});
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: '1行日記' }));
    const body = screen.getByLabelText<HTMLTextAreaElement>('文章');
    await userEvent.type(body, 'きょう{Enter}は');
    expect(body.value).toBe('きょうは');
    await userEvent.paste('\nはれ\r\nでした');
    expect(body.value).toBe('きょうははれでした');
    expect(calls.filter((c) => c.init?.method === 'POST')).toHaveLength(0);
  });

  it('lists missing weather and body for a text diary and a missing image for a picture diary', async () => {
    const calls = mockFetch({});
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
    await userEvent.type(screen.getByLabelText('文章'), '   ');
    await userEvent.click(saveButton());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('天気');
    expect(alert.textContent).toContain('文章');
    expect(alert.textContent).not.toContain('絵');
    await userEvent.click(screen.getByRole('tab', { name: '絵日記' }));
    await userEvent.click(screen.getByLabelText('晴れ'));
    await userEvent.type(screen.getByLabelText('文章'), 'ぶん');
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('絵(画像)');
    expect(calls.filter((c) => c.init?.method === 'POST')).toHaveLength(0);
  });

  it('sends only the fields of a text diary, without the chosen image (FR-005)', async () => {
    const calls = mockFetch({ 'POST /api/v1/me/diaries': created('text') });
    renderEditor();
    await fillAll();
    await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    const form = formOf(calls);
    expect([...form.keys()].sort()).toEqual(['body', 'date', 'style', 'weather']);
    expect(form.get('style')).toBe('text');
    expect(form.get('weather')).toBe('sunny');
  });

  it('omits the weather of a one line diary with none chosen (US1-11)', async () => {
    const calls = mockFetch({ 'POST /api/v1/me/diaries': created('line') });
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: '1行日記' }));
    await userEvent.type(screen.getByLabelText('文章'), 'いちぎょう');
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    const form = formOf(calls);
    expect(form.get('style')).toBe('line');
    expect(form.has('weather')).toBe(false);
    expect(form.has('image')).toBe(false);
  });

  it('sends style=picture with the image for a picture diary', async () => {
    const calls = mockFetch({ 'POST /api/v1/me/diaries': created('picture') });
    renderEditor();
    await fillAll();
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    const form = formOf(calls);
    expect(form.get('style')).toBe('picture');
    expect(form.get('image')).toBeInstanceOf(Blob);
  });

  it('keeps the selected tab and input when saving fails', async () => {
    mockFetch({ 'POST /api/v1/me/diaries': { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: '1行日記' }));
    await userEvent.type(screen.getByLabelText('文章'), 'のこる');
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('サーバーでエラー');
    expect(screen.getByRole('tab', { name: '1行日記' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('のこる');
  });
});

// 008: タブを切り替えても入力が消えない(FR-004、SC-002)、書きかけにスタイルが残る(FR-002)
describe('DiaryEditor style switching', () => {
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存する' });
  const waitLoaded = () =>
    vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
  const tab = (name: string) => screen.getByRole('tab', { name });

  it('keeps the image, body and weather across all tabs without requests (US2-1)', async () => {
    const calls = mockFetch({});
    const { container } = renderEditor();
    await waitLoaded();
    await fillAll();
    for (const name of ['テキスト日記', '1行日記', '絵日記']) await userEvent.click(tab(name));
    expect(container.querySelector('.diary-page__picture img')?.getAttribute('src')).toBe('blob:preview');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうは はれ');
    expect(screen.getByLabelText<HTMLInputElement>('晴れ').checked).toBe(true);
    // 022: 入力候補の読み込み(GET /me/tags)のほかに、要求はない
    expect(calls.filter((c) => c.url !== '/api/v1/me/tags')).toHaveLength(0);
  });

  it('keeps a long body with line breaks unchanged in the one line tab and blocks saving (US2-3)', async () => {
    const calls = mockFetch({});
    renderEditor();
    await waitLoaded();
    const long = `${'あ'.repeat(100)}\n${'い'.repeat(99)}`;
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: long } });
    await userEvent.click(tab('1行日記'));
    const body = screen.getByLabelText<HTMLTextAreaElement>('文章');
    expect(body.value).toBe(long);
    expect(screen.getByText('1行日記では改行を使えません')).toBeTruthy();
    expect(body.getAttribute('aria-describedby')).toContain('diary-line-break');
    expect(screen.getByText('150 文字多い')).toBeTruthy();
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('改行');
    expect(calls.filter((c) => c.init?.method === 'POST')).toHaveLength(0);
  });

  it('asks for the weather after switching a one line diary without weather to a text diary (US2-6)', async () => {
    const calls = mockFetch({});
    renderEditor();
    await waitLoaded();
    await userEvent.click(tab('1行日記'));
    await userEvent.type(screen.getByLabelText('文章'), 'いちぎょう');
    await userEvent.click(tab('テキスト日記'));
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('天気');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('いちぎょう');
    expect(calls.filter((c) => c.init?.method === 'POST')).toHaveLength(0);
  });

  it('reopens a draft in the tab it was written in (US2-4, FR-002)', async () => {
    const first = renderEditor();
    await waitLoaded();
    await userEvent.click(tab('1行日記'));
    await userEvent.type(screen.getByLabelText('文章'), 'かきかけ');
    await vi.waitFor(async () => {
      expect(await loadNewDraft('alice', todayLocal())).toMatchObject({ style: 'line', body: 'かきかけ' });
    });
    first.unmount();
    renderEditor();
    await waitLoaded();
    expect(tab('1行日記').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('かきかけ');
  });

  it('clears the draft of the date after saving (US2-5)', async () => {
    mockFetch({ 'POST /api/v1/me/diaries': { status: 201, body: { ...diary, style: 'line', imageUrl: null, date: todayLocal() } } });
    renderEditor();
    await waitLoaded();
    await userEvent.click(tab('1行日記'));
    await userEvent.type(screen.getByLabelText('文章'), 'ほぞん');
    await vi.waitFor(async () => {
      expect(await loadNewDraft('alice', todayLocal())).not.toBeNull();
    });
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect(await loadNewDraft('alice', todayLocal())).toBeNull();
  });
});

// 008: 保存済みの日記のスタイルを変える(contracts/editor-ui.md §3、FR-015、FR-015a)
describe('DiaryEditor style changes when editing', () => {
  const EDIT = '/diaries/2026-11-01/edit';
  const author = diary.author;
  const saved = {
    picture: diary,
    text: { date: '2026-11-01', style: 'text', body: 'かいぎょう\nあり', weather: 'cloudy', imageUrl: null, author, tags: [] },
    line: { date: '2026-11-01', style: 'line', body: 'いちぎょう', weather: null, imageUrl: null, author, tags: [] },
  };
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存する' });
  const tab = (name: string) => screen.getByRole('tab', { name });
  const puts = (calls: { init: RequestInit | undefined }[]) => calls.filter((c) => c.init?.method === 'PUT');
  const openEdit = async (body: object, put = { status: 200, body }) => {
    const calls = mockFetch({ '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body }, 'PUT /api/v1/me/diaries/2026-11-01': put });
    const view = renderEditor(EDIT);
    await vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
    return { calls, ...view };
  };

  it('opens a saved one line diary in its tab and allows switching (US5-1)', async () => {
    await openEdit(saved.line);
    expect(tab('1行日記').getAttribute('aria-selected')).toBe('true');
    await userEvent.click(tab('絵日記'));
    expect(tab('絵日記').getAttribute('aria-selected')).toBe('true');
  });

  it('opens the edit draft in the style of the draft', async () => {
    await saveDraft('alice', '2026-11-01', { date: '2026-11-01', style: 'text', body: 'へんしゅうちゅう', weather: 'sunny', image: null });
    await openEdit(saved.line);
    expect(tab('テキスト日記').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('へんしゅうちゅう');
  });

  it('confirms deleting the image and then sends style and discardImage without the image (US5-2, US5-3)', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { calls } = await openEdit(saved.picture, { status: 200, body: { ...saved.picture, style: 'text', imageUrl: null } });
    await userEvent.click(tab('テキスト日記'));
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0]).toContain('削除');
    expect(confirm.mock.calls[0]?.[0]).toContain('元に戻せません');
    const form = puts(calls)[0]?.init?.body as FormData;
    expect(form.get('style')).toBe('text');
    expect(form.get('discardImage')).toBe('true');
    expect(form.has('image')).toBe(false);
    confirm.mockRestore();
  });

  it('sends nothing and keeps everything when the deletion is cancelled (US5-4)', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { calls } = await openEdit(saved.picture);
    await userEvent.click(tab('1行日記'));
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'みじかく' } });
    await userEvent.click(saveButton());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(puts(calls)).toHaveLength(0);
    expect(tab('1行日記').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('みじかく');
    await userEvent.click(tab('絵日記'));
    expect(screen.getByRole('img', { name: '選んだ絵' }).getAttribute('src')).toBe(diary.imageUrl);
    confirm.mockRestore();
  });

  it('shows the saved image again and does not confirm after switching back to the picture tab (US5-5)', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const { calls } = await openEdit(saved.picture);
    await userEvent.click(tab('テキスト日記'));
    await userEvent.click(tab('絵日記'));
    expect(screen.getByRole('img', { name: '選んだ絵' }).getAttribute('src')).toBe(diary.imageUrl);
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
    const form = puts(calls)[0]?.init?.body as FormData;
    expect(form.get('style')).toBe('picture');
    expect(form.has('discardImage')).toBe(false);
    confirm.mockRestore();
  });

  it('asks for an image when a saved text diary becomes a picture diary (US5-6)', async () => {
    const { calls } = await openEdit(saved.text);
    await userEvent.click(tab('絵日記'));
    expect(screen.queryByRole('img', { name: '選んだ絵' })).toBeNull();
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('絵(画像)');
    expect(puts(calls)).toHaveLength(0);
  });

  it('keeps the text with line breaks and blocks saving as a one line diary (US5-7)', async () => {
    const { calls } = await openEdit(saved.text);
    await userEvent.click(tab('1行日記'));
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('かいぎょう\nあり');
    expect(screen.getByText('1行日記では改行を使えません')).toBeTruthy();
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('改行');
    expect(puts(calls)).toHaveLength(0);
  });

  it('asks for the weather when a one line diary without weather becomes a text diary (US5-8)', async () => {
    const { calls } = await openEdit(saved.line);
    await userEvent.click(tab('テキスト日記'));
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('天気');
    expect(puts(calls)).toHaveLength(0);
  });
});


// 022: タグ欄(contracts/ui.md の「記入画面のタグ欄」)
describe('DiaryEditor tags', () => {
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存する' });
  const waitLoaded = () =>
    vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
  const tagField = () => screen.getByRole('combobox', { name: /タグ/ });
  const NOTICE = '公開中の日記のタグは、日記を閲覧できる承認済みのフォロワーにも表示されます。';
  const created = (style: string) => ({ status: 201, body: { ...diary, style, imageUrl: null, date: todayLocal(), tags: [] } });
  const formOf = (calls: { init: RequestInit | undefined }[]) => calls.at(-1)?.init?.body as FormData;

  it('shows the tag field and the notice in every style, tied to the field with aria-describedby (US1-12)', async () => {
    renderEditor();
    await waitLoaded();
    for (const name of ['絵日記', 'テキスト日記', '1行日記']) {
      await userEvent.click(screen.getByRole('tab', { name }));
      const notice = screen.getByText(NOTICE);
      expect(tagField().getAttribute('aria-describedby')?.split(' ')).toContain(notice.id);
    }
  });

  it('shows the notice whatever the visibility is (FR-016b)', async () => {
    const original = me.visibility;
    me.visibility = 'public';
    try {
      renderEditor();
      await waitLoaded();
      expect(screen.getByText(NOTICE)).toBeTruthy();
    } finally {
      me.visibility = original;
    }
  });

  it('sends the tags as a JSON array, confirming the text still in the field', async () => {
    const calls = mockFetch({ 'POST /api/v1/me/diaries': created('text') });
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
    await userEvent.click(screen.getByLabelText('晴れ'));
    await userEvent.type(screen.getByLabelText('文章'), 'ぶん');
    await userEvent.type(tagField(), '旅行{Enter}家族');
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect(formOf(calls).get('tags')).toBe('["旅行","家族"]');
  });

  it('offers my own tags as suggestions from GET /me/tags', async () => {
    mockFetch({ '/api/v1/me/tags': { status: 200, body: { tags: ['旅行', '家族'] } } });
    renderEditor();
    await waitLoaded();
    await userEvent.type(tagField(), '旅');
    expect(await screen.findByRole('option', { name: '旅行' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: '家族' })).toBeNull();
  });

  it('shows the saved tags when editing and sends [] when they are all removed', async () => {
    const calls = mockFetch({
      '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body: { ...diary, tags: ['旅行'] } },
      'PUT /api/v1/me/diaries/2026-11-01': { status: 200, body: { ...diary, tags: [] } },
    });
    renderEditor('/diaries/2026-11-01/edit');
    await userEvent.click(await screen.findByRole('button', { name: 'タグ「旅行」を外す' }));
    await vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect(formOf(calls).get('tags')).toBe('[]');
  });

  it('keeps the saved tags when an edit draft from before tags existed is restored (research.md §10)', async () => {
    // 022 より前の書きかけは tags を持たない。保存済みのタグを [] で上書きしてはならない
    await saveDraft('alice', '2026-11-01', { date: '2026-11-01', style: 'picture', body: 'なおした', weather: 'rainy', image: null });
    const calls = mockFetch({
      '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body: { ...diary, tags: ['旅行', '家族'] } },
      'PUT /api/v1/me/diaries/2026-11-01': { status: 200, body: { ...diary, tags: ['旅行', '家族'] } },
    });
    renderEditor('/diaries/2026-11-01/edit');
    expect(await screen.findByRole('button', { name: 'タグ「旅行」を外す' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'タグ「家族」を外す' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('なおした');
    await vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect(formOf(calls).get('tags')).toBe('["旅行","家族"]');
  });

  it('tells the user when the tag suggestions cannot be loaded, and still lets them write (constitution VIII)', async () => {
    mockFetch({ '/api/v1/me/tags': { status: 500, body: { type: 'internal', title: '失敗', status: 500 } } });
    renderEditor();
    await waitLoaded();
    // 051: 音声入力の状態の文字(role=status)も同じ画面にあるため、候補の知らせを含む status を探す
    await vi.waitFor(() => {
      expect(screen.getAllByRole('status').some((el) => el.textContent.includes('候補を読み込めませんでした'))).toBe(true);
    });
    await userEvent.type(tagField(), '旅行{Enter}');
    expect(screen.getByRole('button', { name: 'タグ「旅行」を外す' })).toBeTruthy();
  });

  it('shows a 422 error for tags in the tag field and keeps the input (FR-005)', async () => {
    mockFetch({
      'POST /api/v1/me/diaries': { status: 422, body: { type: 'validation', title: '入力内容を確認してください', status: 422, errors: [{ field: 'tags', code: 'too_many' }] } },
    });
    renderEditor();
    await fillAll();
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(saveButton());
    const group = await screen.findByRole('group', { name: /タグ/ });
    expect((await within(group).findByRole('alert')).textContent).toBe('タグは10個までです。');
    expect(within(group).getByRole('button', { name: 'タグ「旅行」を外す' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('きょうは はれ');
  });

  it('does not save while a too-long tag is in the field (FR-005, US1-5)', async () => {
    const calls = mockFetch({});
    renderEditor();
    await fillAll();
    await userEvent.type(tagField(), 'あ'.repeat(21));
    await userEvent.click(saveButton());
    expect((await screen.findByRole('group', { name: /タグ/ })).textContent).toContain('タグは20文字までです(1文字超えています)。');
    expect(calls.filter((c) => c.init?.method === 'POST')).toHaveLength(0);
  });

  it('keeps the tags in the draft and restores them (US1-9)', async () => {
    const first = renderEditor();
    await waitLoaded();
    await userEvent.type(tagField(), '旅行{Enter}家族{Enter}');
    await vi.waitFor(
      async () => {
        expect((await loadNewDraft('alice', todayLocal()))?.tags).toEqual(['旅行', '家族']);
      },
      { timeout: 2000, interval: 100 },
    );
    first.unmount();
    renderEditor();
    expect(await screen.findByRole('button', { name: 'タグ「家族」を外す' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'タグ「旅行」を外す' })).toBeTruthy();
  });
});

// 029 T002: 書きかけは入力があってから書き、部品が外れるときに書き、日付の変更で失わない(FR-007、FR-009、FR-012、FR-022)
describe('DiaryForm drafts (029)', () => {
  const EDIT = '/diaries/2026-11-01/edit';
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存する' });
  const ready = () =>
    vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const target = { kind: 'new', date: todayLocal(), fixedDate: false } as const;
  const renderForm = (props: Partial<Parameters<typeof DiaryForm>[0]> = {}) =>
    render(
      <MemoryRouter>
        <DiaryForm target={target} heading={<h2>見出し</h2>} onSaved={() => undefined} {...props} />
      </MemoryRouter>,
    );

  // (1) 入力しなければ、読み込んだ日記を端末に書かない(FR-022。編集画面は開いただけで書いていた)
  it('does not write an edit draft when nothing is entered (1)', async () => {
    mockFetch({ '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body: diary } });
    renderEditor(EDIT);
    await ready();
    await wait(800);
    expect(await loadDraft('alice', '2026-11-01')).toBeNull();
  });

  // (2) 0.5秒以内に外れても入力を失わない(新規・編集)
  it('writes the new draft when unmounted within 500ms of typing (2)', async () => {
    const { unmount } = renderEditor();
    await ready();
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'すぐはずれる' } });
    unmount();
    await vi.waitFor(async () => {
      expect((await loadNewDraft('alice', todayLocal()))?.body).toBe('すぐはずれる');
    });
  });

  it('writes the edit draft when unmounted within 500ms of typing (2)', async () => {
    mockFetch({ '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body: diary } });
    const { unmount } = renderEditor(EDIT);
    await ready();
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'なおしてすぐはずれる' } });
    unmount();
    await vi.waitFor(async () => {
      expect((await loadDraft('alice', '2026-11-01'))?.body).toBe('なおしてすぐはずれる');
    });
  });

  // (3) 保存のあとは書きかけを書き直さない
  it('does not write the draft again after saving (3)', async () => {
    mockFetch({ 'POST /api/v1/me/diaries': { status: 201, body: { ...diary, date: todayLocal() } } });
    renderEditor();
    await fillAll();
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    await wait(800);
    expect(await loadNewDraft('alice', todayLocal())).toBeNull();
  });

  // (4) 外れたあとの書きかけの失敗は onDraftError に渡す
  it('reports a draft write failure after unmounting through onDraftError (4)', async () => {
    const onDraftError = vi.fn();
    const { unmount } = renderForm({ onDraftError });
    await ready();
    failing.newDates.add(todayLocal());
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'しっぱい' } });
    unmount();
    await vi.waitFor(() => {
      expect(onDraftError).toHaveBeenCalledTimes(1);
    });
  });

  // (5) fixedDate: 日付は変えられないが、ほかの日付の書きかけの案内は出る(US3-7)
  it('disables the date and still lists drafts of other dates when the date is fixed (5)', async () => {
    await saveNewDraft('alice', { date: '2026-01-10', body: 'とおかのぶん', weather: '', image: null });
    renderForm({ target: { kind: 'new', date: '2026-01-05', fixedDate: true } });
    await ready();
    expect(screen.getByLabelText<HTMLInputElement>('日付').disabled).toBe(true);
    const notice = await screen.findByRole('navigation', { name: '書きかけ・下書きの絵日記' });
    expect(within(notice).getByRole('link', { name: '2026年1月10日(土)' }).getAttribute('href')).toBe('/diaries/new?date=2026-01-10');
  });

  // (6) onSaved は書きかけの消去のあとに、保存した日付で呼ばれる
  it('calls onSaved with the saved date after the draft is cleared (6)', async () => {
    mockFetch({ 'POST /api/v1/me/diaries': { status: 201, body: { ...diary, date: '2026-01-05' } } });
    const seen: [string, boolean][] = [];
    renderForm({
      target: { kind: 'new', date: '2026-01-05', fixedDate: true },
      onSaved: async (date) => {
        seen.push([date, (await loadNewDraft('alice', '2026-01-05')) === null]);
      },
    });
    await fillAll();
    await vi.waitFor(async () => {
      expect(await loadNewDraft('alice', '2026-01-05')).not.toBeNull();
    });
    await userEvent.click(saveButton());
    await vi.waitFor(() => {
      expect(seen).toEqual([['2026-01-05', true]]);
    });
  });

  describe('on 2026-11-22', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 22, 9, 0));
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    const dateInput = () => screen.getByLabelText<HTMLInputElement>('日付');

    // (7) 戻った書きかけを、何も入力せずに別の日付へ移して離れても失わない(監査 H1)
    it('moves a restored draft to the new date when only the date is changed and the form is unmounted (7)', async () => {
      await saveNewDraft('alice', { date: '2026-11-22', body: 'もどった', weather: 'sunny', image: null });
      const { unmount } = renderEditor();
      expect(await screen.findByDisplayValue('もどった')).toBeTruthy();
      fireEvent.change(dateInput(), { target: { value: '2026-11-20' } });
      await vi.waitFor(() => {
        expect(dateInput().value).toBe('2026-11-20');
      });
      unmount();
      await vi.waitFor(async () => {
        expect((await loadNewDraft('alice', '2026-11-20'))?.body).toBe('もどった');
        expect(await loadNewDraft('alice', '2026-11-22')).toBeNull();
      });
    });

    it('keeps the draft of the old date and shows the failure when writing the new date fails (7)', async () => {
      await saveNewDraft('alice', { date: '2026-11-22', body: 'もどった', weather: 'sunny', image: null });
      renderEditor();
      expect(await screen.findByDisplayValue('もどった')).toBeTruthy();
      failing.newDates.add('2026-11-20');
      fireEvent.change(dateInput(), { target: { value: '2026-11-20' } });
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(dateInput().value).toBe('2026-11-22');
      expect((await loadNewDraft('alice', '2026-11-22'))?.body).toBe('もどった');
    });
  });

  // (8) 保存の要求中に入力して外れても、保存の成功で書きかけが残らず、失敗では残る(監査 M1)
  describe('when unmounted while saving (8)', () => {
    let release: (reply: Response) => void;
    beforeEach(() => {
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          if (url === '/api/v1/me/diaries' && init?.method === 'POST') {
            return new Promise<Response>((resolve) => {
              release = resolve;
            });
          }
          return Promise.reject(new TypeError(`unexpected fetch ${url}`));
        }),
      );
    });
    const startSaving = async (props: Partial<Parameters<typeof DiaryForm>[0]>) => {
      const view = renderForm(props);
      await fillAll();
      await userEvent.click(saveButton());
      await vi.waitFor(() => {
        expect(release).toBeTypeOf('function');
      });
      fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'ほぞんちゅうにたした' } });
      view.unmount();
      // 外れるときの書きかけが書かれるのを待つ
      await vi.waitFor(async () => {
        expect((await loadNewDraft('alice', todayLocal()))?.body).toBe('ほぞんちゅうにたした');
      });
    };

    it('leaves no draft and still calls onSaved when the save succeeds', async () => {
      const onSaved = vi.fn();
      await startSaving({ onSaved });
      release(new Response(JSON.stringify({ ...diary, date: todayLocal() }), { status: 201, headers: { 'content-type': 'application/json' } }));
      await vi.waitFor(() => {
        expect(onSaved).toHaveBeenCalledWith(todayLocal());
      });
      expect(await loadNewDraft('alice', todayLocal())).toBeNull();
    });

    it('keeps the draft and calls onSaveError when the save fails', async () => {
      const onSaveError = vi.fn();
      const onSaved = vi.fn();
      await startSaving({ onSaveError, onSaved });
      release(
        new Response(JSON.stringify({ type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 }), {
          status: 500,
          headers: { 'content-type': 'application/problem+json' },
        }),
      );
      await vi.waitFor(() => {
        expect(onSaveError).toHaveBeenCalledTimes(1);
      });
      expect(onSaved).not.toHaveBeenCalled();
      expect((await loadNewDraft('alice', todayLocal()))?.body).toBe('ほぞんちゅうにたした');
    });
  });
});

// 037 T010: 記入画面の「タグを追加」。タグを一時保持に入れるだけで、日記を保存しない(FR-015)
describe('DiaryEditor add tag button (037)', () => {
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存する' });
  const waitLoaded = () =>
    vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
  const tagField = () => screen.getByRole('combobox', { name: /タグ/ });
  const addButton = () => screen.getByRole('button', { name: 'タグを追加' });
  const created = { status: 201, body: { ...diary, style: 'text', imageUrl: null, date: todayLocal(), tags: ['旅行'] } };
  const writes = (calls: { url: string; init: RequestInit | undefined }[]) => calls.filter((c) => c.init?.method === 'POST' || c.init?.method === 'PUT');

  it('adds a chip, keeps it in the draft, and does not send a save request (FR-015)', async () => {
    const calls = mockFetch({});
    renderEditor();
    await waitLoaded();
    await userEvent.type(tagField(), '旅行');
    await userEvent.click(addButton());
    expect(screen.getByRole('button', { name: 'タグ「旅行」を外す' })).toBeTruthy();
    await vi.waitFor(
      async () => {
        expect((await loadNewDraft('alice', todayLocal()))?.tags).toEqual(['旅行']);
      },
      { timeout: 2000, interval: 100 },
    );
    expect(writes(calls)).toHaveLength(0);
  });

  it('clears the tag error from a failed save when the button is pressed (Edge Cases)', async () => {
    mockFetch({
      'POST /api/v1/me/diaries': { status: 422, body: { type: 'validation', title: '入力内容を確認してください', status: 422, errors: [{ field: 'tags', code: 'too_many' }] } },
    });
    renderEditor();
    await fillAll();
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(saveButton());
    const group = await screen.findByRole('group', { name: /タグ/ });
    expect((await within(group).findByRole('alert')).textContent).toBe('タグは10個までです。');
    await userEvent.type(tagField(), '家族');
    await userEvent.click(addButton());
    expect(within(group).queryByRole('alert')).toBeNull();
  });

  it('does nothing when the button is pressed with an empty field: no draft, and the 422 error stays (FR-012)', async () => {
    renderEditor();
    await waitLoaded();
    await userEvent.click(addButton());
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(await loadNewDraft('alice', todayLocal())).toBeNull();
    cleanup();
    mockFetch({
      'POST /api/v1/me/diaries': { status: 422, body: { type: 'validation', title: '入力内容を確認してください', status: 422, errors: [{ field: 'tags', code: 'too_many' }] } },
    });
    renderEditor();
    await fillAll();
    await userEvent.type(tagField(), '旅行{Enter}');
    await userEvent.click(saveButton());
    const group = await screen.findByRole('group', { name: /タグ/ });
    expect((await within(group).findByRole('alert')).textContent).toBe('タグは10個までです。');
    await userEvent.click(addButton());
    expect(within(group).getByRole('alert').textContent).toBe('タグは10個までです。');
  });

  it('sends the added tag when the diary is saved afterwards', async () => {
    const calls = mockFetch({ 'POST /api/v1/me/diaries': created });
    renderEditor();
    await fillAll();
    await userEvent.type(tagField(), '旅行');
    await userEvent.click(addButton());
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect((writes(calls).at(-1)?.init?.body as FormData).get('tags')).toBe('["旅行"]');
  });
});

// 051: 音声入力のボタンと、結果の文章欄への挿入(contracts/voice-input-ui.md)
describe('DiaryEditor voice input (051)', () => {
  const TODAY = todayLocal();
  const EDIT = '/diaries/2026-11-01/edit';
  const body = () => screen.getByLabelText<HTMLTextAreaElement>('文章');
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存する' });
  const waitLoaded = () =>
    vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
  const statusText = () => document.getElementById('diary-voice-status')?.textContent;
  const speak = (text: string) => {
    act(() => {
      voice.onText?.(text);
    });
  };
  const writes = (calls: { init: RequestInit | undefined }[]) => calls.filter((c) => c.init?.method === 'POST' || c.init?.method === 'PUT');
  const created = (style: string) => ({ status: 201, body: { ...diary, style, imageUrl: null, date: TODAY } });

  beforeEach(() => {
    voice.state = 'idle';
  });

  it('U4: inserts the recognised text at the caret (after what was already written)', async () => {
    renderEditor();
    await waitLoaded();
    await userEvent.type(body(), '今日は');
    speak('晴れでした');
    expect(body().value).toBe('今日は晴れでした');
  });

  it('U5: replaces the selected part with the recognised text', async () => {
    renderEditor();
    await waitLoaded();
    fireEvent.change(body(), { target: { value: 'あいうえお' } });
    body().setSelectionRange(1, 3);
    speak('X');
    expect(body().value).toBe('あXえお');
  });

  it('U6: does not send a save request; only the draft is written, in the existing draft fields', async () => {
    const calls = mockFetch({});
    renderEditor();
    await waitLoaded();
    speak('かいた はなし');
    await vi.waitFor(
      async () => {
        expect((await loadNewDraft('alice', TODAY))?.body).toBe('かいた はなし');
      },
      { timeout: 2000, interval: 100 },
    );
    expect(writes(calls)).toHaveLength(0);
    const draft = await loadNewDraft('alice', TODAY);
    expect(Object.keys(draft ?? {}).sort()).toEqual(['body', 'date', 'image', 'style', 'tags', 'weather']);
  });

  it('U7: one line diary: 45 + 10 characters is not cut off; shows 5 over and refuses to save', async () => {
    const calls = mockFetch({});
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: '1行日記' }));
    fireEvent.change(body(), { target: { value: 'あ'.repeat(45) } });
    speak('い'.repeat(10));
    expect(body().value).toBe('あ'.repeat(45) + 'い'.repeat(10));
    expect(screen.getByText('5 文字多い')).toBeTruthy();
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('5文字多い');
    expect(writes(calls)).toHaveLength(0);
  });

  it('US4-2: text diary: exceeding the limit is not cut off and cannot be saved', async () => {
    const calls = mockFetch({});
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
    await userEvent.click(screen.getByLabelText('晴れ'));
    fireEvent.change(body(), { target: { value: 'あ'.repeat(395) } });
    speak('い'.repeat(10));
    expect(body().value.length).toBe(405);
    expect(screen.getByText('5 文字多い')).toBeTruthy();
    await userEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('5文字多い');
    expect(writes(calls)).toHaveLength(0);
  });

  it.each(['絵日記', 'テキスト日記', '1行日記'])('U8: removes line breaks from the recognised text in the %s style', async (tab) => {
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: tab }));
    speak('いち\nに\r\nさん');
    expect(body().value).toBe('いちにさん');
  });

  it('U18: puts markup in as plain characters and creates no element', async () => {
    const { container } = renderEditor();
    await waitLoaded();
    speak('<script>alert(1)</script><b>x</b>');
    expect(body().value).toBe('<script>alert(1)</script><b>x</b>');
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  it('US1-7: saving after correcting the text sends the corrected text', async () => {
    const calls = mockFetch({ 'POST /api/v1/me/diaries': created('picture') });
    renderEditor();
    const file = new File(['img'], 'a.png', { type: 'image/png' });
    await userEvent.upload(screen.getByLabelText('絵(画像)'), file);
    await userEvent.click(screen.getByLabelText('晴れ'));
    speak('きょうは はれでした');
    fireEvent.change(body(), { target: { value: 'きょうは あめでした' } });
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect((writes(calls).at(-1)?.init?.body as FormData).get('body')).toBe('きょうは あめでした');
  });

  it('US1-8: the button is in all three styles and on the edit screen', async () => {
    renderEditor();
    await waitLoaded();
    for (const tab of ['絵日記', 'テキスト日記', '1行日記']) {
      await userEvent.click(screen.getByRole('tab', { name: tab }));
      expect(screen.getByRole('button', { name: '音声入力' })).toBeTruthy();
    }
    cleanup();
    mockFetch({ '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body: diary } });
    renderEditor(EDIT);
    await waitLoaded();
    expect(screen.getByRole('button', { name: '音声入力' })).toBeTruthy();
  });

  it('FR-001 (L1): the button is only by the body field, not in the tag field or elsewhere', async () => {
    const { container } = renderEditor();
    await waitLoaded();
    const buttons = screen.getAllByRole('button', { name: /音声入力|聞き取りを止める/ });
    expect(buttons).toHaveLength(1);
    const tagGroup = screen.getByRole('group', { name: /タグ/ });
    expect(tagGroup.contains(buttons[0] ?? null)).toBe(false);
    expect(container.querySelector('.diary-page__weather')?.contains(buttons[0] ?? null)).toBe(false);
    // 文章欄の直後、「残り n 文字」の前
    expect(document.getElementById('diary-remaining')?.previousElementSibling?.contains(buttons[0] ?? null)).toBe(true);
  });

  it('US1-9 and US3-6: is a type=button with a name, aria-pressed, a status text and no colour-only state', async () => {
    renderEditor();
    await waitLoaded();
    const idle = screen.getByRole('button', { name: '音声入力' });
    expect(idle.getAttribute('type')).toBe('button');
    expect(idle.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(idle);
    expect(voice.toggle).toHaveBeenCalledTimes(1);
    cleanup();

    voice.state = 'listening';
    renderEditor();
    await waitLoaded();
    const listening = screen.getByRole('button', { name: '聞き取りを止める' });
    expect(listening.getAttribute('aria-pressed')).toBe('true');
    expect(statusText()).toBe('聞き取り中です');
    expect(listening.getAttribute('aria-describedby')).toBe('diary-voice-status');
    expect(listening.textContent).toContain('止める');
    cleanup();

    voice.state = 'transcribing';
    renderEditor();
    await waitLoaded();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /音声入力|聞き取り/ }).disabled).toBe(true);
    expect(statusText()).toBe('文字にしています');
    cleanup();

    voice.state = 'idle';
    voice.notice = '聞き取れませんでした';
    renderEditor();
    await waitLoaded();
    expect(statusText()).toBe('聞き取れませんでした');
  });

  it('Edge Cases: on the edit screen nothing is sent until save is pressed', async () => {
    const calls = mockFetch({
      '/api/v1/users/alice/diaries/2026-11-01': { status: 200, body: diary },
      'PUT /api/v1/me/diaries/2026-11-01': { status: 200, body: diary },
    });
    renderEditor(EDIT);
    await waitLoaded();
    speak('あとから');
    expect(body().value.endsWith('あとから')).toBe(true);
    expect(writes(calls)).toHaveLength(0);
    await userEvent.click(saveButton());
    await vi.waitFor(() => {
      expect(writes(calls)).toHaveLength(1);
    });
    expect(writes(calls)[0]?.init?.method).toBe('PUT');
  });

  it('Edge Cases / US2-4: when voice input is unsupported the button is disabled with the reason, and everything else works', async () => {
    voice.state = 'unsupported';
    const calls = mockFetch({ 'POST /api/v1/me/diaries': created('picture') });
    renderEditor();
    await waitLoaded();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '音声入力' }).disabled).toBe(true);
    expect(statusText()).toBe('このブラウザーでは音声入力を使えません');
    await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
    await userEvent.click(screen.getByRole('tab', { name: '絵日記' }));
    await userEvent.upload(screen.getByLabelText('絵(画像)'), new File(['img'], 'a.png', { type: 'image/png' }));
    await userEvent.click(screen.getByLabelText('晴れ'));
    await userEvent.type(body(), 'てでかいた');
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect((writes(calls).at(-1)?.init?.body as FormData).get('body')).toBe('てでかいた');
  });

  it('Edge Cases / US3-4: switching the style tab and pressing save stop the listening; saving sends the body field as it is then', async () => {
    voice.state = 'listening';
    const calls = mockFetch({ 'POST /api/v1/me/diaries': created('picture') });
    renderEditor();
    await waitLoaded();
    await userEvent.click(screen.getByRole('tab', { name: 'テキスト日記' }));
    expect(voice.cancel).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('tab', { name: '絵日記' }));
    expect(voice.cancel).toHaveBeenCalledTimes(2);
    await userEvent.upload(screen.getByLabelText('絵(画像)'), new File(['img'], 'a.png', { type: 'image/png' }));
    await userEvent.click(screen.getByLabelText('晴れ'));
    await userEvent.type(body(), 'そのときの ぶんしょう');
    voice.cancel.mockClear();
    await userEvent.click(saveButton());
    expect(await screen.findByText('閲覧画面')).toBeTruthy();
    expect(voice.cancel).toHaveBeenCalledTimes(1);
    expect(voice.cancel.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(fetch).mock.invocationCallOrder.at(-1) ?? 0);
    expect((writes(calls).at(-1)?.init?.body as FormData).get('body')).toBe('そのときの ぶんしょう');
  });
});

// 057: 下書き保存(contracts/ui.md §1)
describe('DiaryForm saving as a draft (057)', () => {
  const target = { kind: 'new', date: todayLocal(), fixedDate: false } as const;
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存する' });
  const draftButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '下書き保存' });
  const ready = () =>
    vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
  const renderForm = (onSaved: (date: string, draft?: boolean) => void = () => undefined) =>
    render(
      <MemoryRouter>
        <DiaryForm target={target} heading={<h2>見出し</h2>} onSaved={onSaved} />
      </MemoryRouter>,
    );
  const POST = 'POST /api/v1/me/diaries';
  const created = { ...diary, date: todayLocal(), draft: true, imageUrl: null, weather: null };
  const bodyOf = (calls: ReturnType<typeof mockFetch>) => {
    const call = calls.find((c) => c.init?.method === 'POST' && c.url === '/api/v1/me/diaries');
    return call?.init?.body instanceof FormData ? call.init.body : undefined;
  };

  it('shows 下書き保存 (type=button) next to 保存する (type=submit) on the new screen', async () => {
    mockFetch({});
    renderForm();
    await ready();
    expect(draftButton().type).toBe('button');
    expect(saveButton().type).toBe('submit');
  });

  it('saves only the body as a draft without asking for the image or the weather, then clears both drafts and calls onSaved (US1-4)', async () => {
    const calls = mockFetch({ [POST]: { status: 201, body: created } });
    const onSaved = vi.fn();
    renderForm(onSaved);
    await ready();
    await userEvent.type(screen.getByLabelText('文章'), 'かきかけの ぶん');
    await vi.waitFor(async () => {
      expect(await loadNewDraft('alice', todayLocal())).not.toBeNull();
    });
    await saveDraft('alice', todayLocal(), { date: todayLocal(), body: 'ふるい へんしゅうの かきかけ', weather: '', image: null });
    await userEvent.click(draftButton());
    await vi.waitFor(() => {
      expect(onSaved).toHaveBeenCalledWith(todayLocal(), true);
    });
    const form = bodyOf(calls);
    expect(form?.get('draft')).toBe('true');
    expect(form?.get('style')).toBe('picture');
    expect(form?.get('body')).toBe('かきかけの ぶん');
    expect(form?.get('date')).toBe(todayLocal());
    expect(form?.has('image')).toBe(false);
    expect(form?.has('weather')).toBe(false);
    expect(await loadNewDraft('alice', todayLocal())).toBeNull();
    expect(await loadDraft('alice', todayLocal())).toBeNull();
  });

  it('does not send draft with 保存する (unchanged)', async () => {
    const calls = mockFetch({ [POST]: { status: 201, body: { ...created, draft: false } } });
    renderForm();
    await ready();
    await fillAll();
    await userEvent.click(saveButton());
    await vi.waitFor(() => {
      expect(bodyOf(calls)).toBeDefined();
    });
    expect(bodyOf(calls)?.has('draft')).toBe(false);
  });

  it('does not send anything when nothing is entered (US1-5)', async () => {
    const calls = mockFetch({});
    renderForm();
    await ready();
    await userEvent.click(draftButton());
    expect((await screen.findByRole('alert')).textContent).toContain('何も入力されていないため、下書き保存できません');
    expect(bodyOf(calls)).toBeUndefined();
  });

  it('stops over-long text and future dates with the same wording as 保存する (US1-6)', async () => {
    const calls = mockFetch({});
    renderForm();
    await ready();
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'あ'.repeat(401) } });
    await userEvent.click(draftButton());
    expect((await screen.findByRole('alert')).textContent).toContain('文章は400文字までです(1文字多い)');
    fireEvent.change(screen.getByLabelText('文章'), { target: { value: 'あ' } });
    fireEvent.change(screen.getByLabelText('日付'), { target: { value: '2999-01-01' } });
    await vi.waitFor(() => {
      expect(screen.getByLabelText<HTMLInputElement>('日付').value).toBe('2999-01-01');
    });
    await userEvent.click(draftButton());
    await vi.waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('未来の日付は選べません');
    });
    expect(bodyOf(calls)).toBeUndefined();
  });

  it('shows the error and keeps the input and the local draft when the request fails (US1-7)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url === '/api/v1/me' || url === '/api/v1/me/tags' || url === '/api/v1/me/drafts') {
          return Promise.resolve(new Response(JSON.stringify(url === '/api/v1/me' ? me : url === '/api/v1/me/tags' ? [] : { dates: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
        }
        return Promise.reject(new TypeError('Failed to fetch'));
      }),
    );
    renderForm();
    await ready();
    await userEvent.type(screen.getByLabelText('文章'), 'のこる ぶん');
    await userEvent.click(draftButton());
    expect((await screen.findByRole('alert')).textContent).toContain('接続');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('のこる ぶん');
    await vi.waitFor(async () => {
      expect((await loadNewDraft('alice', todayLocal()))?.body).toBe('のこる ぶん');
    });
  });
});

// 057: 下書きの続きから書く・案内・編集画面の出し分け(contracts/ui.md §1、research.md §7)
describe('DiaryForm continuing a draft (057)', () => {
  const DATE = '2026-11-22';
  const draftDiary = {
    ...diary,
    date: DATE,
    draft: true,
    style: 'text',
    body: 'サーバーの したがき',
    weather: 'cloudy',
    imageUrl: null,
    tags: ['たび'],
  };
  const view = `/api/v1/users/alice/diaries/${DATE}`;
  const PUT = `PUT /api/v1/me/diaries/${DATE}`;
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存する' });
  const ready = () =>
    vi.waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
  const putCall = (calls: ReturnType<typeof mockFetch>) => calls.find((c) => c.init?.method === 'PUT');
  const formOf = (calls: ReturnType<typeof mockFetch>) => {
    const body = putCall(calls)?.init?.body;
    return body instanceof FormData ? body : undefined;
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-22T12:00:00') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens the draft of the date with its style, weather, body and tags, and cannot change the date (US2-1)', async () => {
    mockFetch({ '/api/v1/me/drafts': { status: 200, body: { dates: [DATE] } }, [view]: { status: 200, body: draftDiary } });
    renderEditor(`/diaries/new?date=${DATE}`);
    expect(await screen.findByDisplayValue('サーバーの したがき')).toBeTruthy();
    await ready();
    expect(screen.getByLabelText<HTMLInputElement>('晴れ').checked).toBe(false);
    expect(screen.getByLabelText<HTMLInputElement>('くもり').checked).toBe(true);
    expect(screen.getByRole('tab', { name: 'テキスト日記', selected: true })).toBeTruthy();
    expect(screen.getByText('たび')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('日付').disabled).toBe(true);
  });

  it('publishes with PUT without draft on 保存する, and keeps it a draft with draft=true on 下書き保存 (US2-2, US2-3)', async () => {
    const calls = mockFetch({
      '/api/v1/me/drafts': { status: 200, body: { dates: [DATE] } },
      [view]: { status: 200, body: draftDiary },
      [PUT]: { status: 200, body: { ...draftDiary, draft: false } },
    });
    renderEditor(`/diaries/new?date=${DATE}`);
    await screen.findByDisplayValue('サーバーの したがき');
    await ready();
    await userEvent.click(screen.getByRole('button', { name: '下書き保存' }));
    await vi.waitFor(() => {
      expect(formOf(calls)?.get('draft')).toBe('true');
    });
    cleanup();
    const calls2 = mockFetch({
      '/api/v1/me/drafts': { status: 200, body: { dates: [DATE] } },
      [view]: { status: 200, body: draftDiary },
      [PUT]: { status: 200, body: { ...draftDiary, draft: false } },
    });
    renderEditor(`/diaries/new?date=${DATE}`);
    await screen.findByDisplayValue('サーバーの したがき');
    await ready();
    await userEvent.click(saveButton());
    await vi.waitFor(() => {
      expect(putCall(calls2)).toBeDefined();
    });
    expect(formOf(calls2)?.has('draft')).toBe(false);
    expect(calls2.some((c) => c.init?.method === 'POST')).toBe(false);
  });

  it('prefers the draft saved on this device over the one on the server (FR-010, US2-4)', async () => {
    await saveNewDraft('alice', { date: DATE, body: 'たんまつの かきかけ', weather: '', image: null, style: 'text' });
    mockFetch({ '/api/v1/me/drafts': { status: 200, body: { dates: [DATE] } }, [view]: { status: 200, body: draftDiary } });
    renderEditor(`/diaries/new?date=${DATE}`);
    expect(await screen.findByDisplayValue('たんまつの かきかけ')).toBeTruthy();
  });

  it('lists local drafts and server drafts together, once per date, newest first, with (下書き) on server drafts (US2-5, FR-012)', async () => {
    await saveNewDraft('alice', { date: '2026-11-08', body: 'ろーかる', weather: '', image: null });
    await saveNewDraft('alice', { date: '2026-11-15', body: 'りょうほう', weather: '', image: null });
    mockFetch({ '/api/v1/me/drafts': { status: 200, body: { dates: ['2026-11-20', '2026-11-15', DATE] } } });
    renderEditor(`/diaries/new?date=${DATE}`);
    const notice = await screen.findByRole('navigation', { name: '書きかけ・下書きの絵日記' });
    await vi.waitFor(() => {
      expect(within(notice).getAllByRole('link')).toHaveLength(3);
    });
    const links = within(notice).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['2026年11月20日(金)(下書き)', '2026年11月15日(日)(下書き)', '2026年11月8日(日)']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/diaries/new?date=2026-11-20', '/diaries/new?date=2026-11-15', '/diaries/new?date=2026-11-08']);
  });

  it('shows the 下書き label at the end of the year row of a draft, and not for a published diary (US3-2, 058 FR-001・FR-002・FR-010)', async () => {
    mockFetch({ '/api/v1/me/drafts': { status: 200, body: { dates: [DATE] } }, [view]: { status: 200, body: draftDiary } });
    const { container } = renderEditor(`/diaries/new?date=${DATE}`);
    await screen.findByDisplayValue('サーバーの したがき');
    const row = container.querySelector('div.diary-page__year-row');
    const label = container.querySelector('.draft-label');
    expect(label?.textContent).toBe('下書き');
    expect(row?.lastElementChild).toBe(label);
    expect(label?.previousElementSibling?.matches('p.diary-page__year')).toBe(true);
    expect(label?.previousElementSibling?.textContent).toBe('2026年');
    expect(container.querySelector('.diary-page__day .draft-label')).toBeNull();
    expect(label?.closest('[aria-hidden="true"]')).toBeNull();
    cleanup();
    mockFetch({ [view]: { status: 200, body: { ...draftDiary, draft: false, weather: 'sunny' } } });
    const published = renderEditor(`/diaries/${DATE}/edit`);
    await screen.findByDisplayValue('サーバーの したがき');
    expect(published.container.querySelector('.draft-label')).toBeNull();
    const publishedRow = published.container.querySelector('div.diary-page__year-row');
    expect(Array.from(publishedRow?.children ?? []).map((c) => c.matches('p.diary-page__year'))).toEqual([true]);
  });

  it('shows 下書き保存 on the edit screen of a draft, and not on that of a published diary (FR-015a)', async () => {
    mockFetch({ [view]: { status: 200, body: draftDiary } });
    renderEditor(`/diaries/${DATE}/edit`);
    await screen.findByDisplayValue('サーバーの したがき');
    await ready();
    expect(screen.getByRole('button', { name: '下書き保存' })).toBeTruthy();
    cleanup();
    mockFetch({ [view]: { status: 200, body: { ...draftDiary, draft: false, weather: 'sunny' } } });
    renderEditor(`/diaries/${DATE}/edit`);
    await screen.findByDisplayValue('サーバーの したがき');
    await ready();
    expect(screen.queryByRole('button', { name: '下書き保存' })).toBeNull();
  });

  it('shows the message and keeps the input when the diary was published elsewhere (409 diary-published)', async () => {
    mockFetch({
      '/api/v1/me/drafts': { status: 200, body: { dates: [DATE] } },
      [view]: { status: 200, body: draftDiary },
      [PUT]: { status: 409, body: { type: 'diary-published', title: '公開済みの絵日記は下書きに戻せません', status: 409 } },
    });
    renderEditor(`/diaries/new?date=${DATE}`);
    await screen.findByDisplayValue('サーバーの したがき');
    await ready();
    await userEvent.click(screen.getByRole('button', { name: '下書き保存' }));
    expect((await screen.findByRole('alert')).textContent).toContain('公開済みの絵日記は下書きに戻せません');
    expect(screen.getByLabelText<HTMLTextAreaElement>('文章').value).toBe('サーバーの したがき');
  });

  it('uses PUT for the next save after saving a new diary as a draft', async () => {
    const calls = mockFetch({
      'POST /api/v1/me/diaries': { status: 201, body: { ...draftDiary, date: todayLocal() } },
      [`PUT /api/v1/me/diaries/${todayLocal()}`]: { status: 200, body: { ...draftDiary, date: todayLocal(), draft: false } },
    });
    const onSaved = vi.fn();
    render(
      <MemoryRouter>
        <DiaryForm target={{ kind: 'new', date: todayLocal(), fixedDate: false }} heading={<h2>見出し</h2>} onSaved={onSaved} />
      </MemoryRouter>,
    );
    await ready();
    await userEvent.type(screen.getByLabelText('文章'), 'さいしょ');
    await userEvent.click(screen.getByRole('button', { name: '下書き保存' }));
    await vi.waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    await userEvent.click(screen.getByRole('button', { name: '下書き保存' }));
    await vi.waitFor(() => {
      expect(calls.filter((c) => c.init?.method === 'PUT')).toHaveLength(1);
    });
    expect(calls.filter((c) => c.init?.method === 'POST')).toHaveLength(1);
  });
});
