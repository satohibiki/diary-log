// 006: 共有ダイアログ(contracts/share-ui.md §3、data-model.md の ShareState)。描画と共有機能はスタブにする
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diary } from '@diary/shared';

vi.mock('../src/features/share/render.ts', () => ({
  renderPageImage: vi.fn(),
  toJpeg: vi.fn(),
}));
vi.mock('../src/features/share/web-share.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/features/share/web-share.ts')>()),
  canShareFiles: vi.fn(),
  shareContent: vi.fn(),
}));
vi.mock('../src/lib/api-client.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/api-client.ts')>()),
  apiBlob: vi.fn(),
}));

const { renderPageImage, toJpeg } = await import('../src/features/share/render.ts');
const { canShareFiles, shareContent } = await import('../src/features/share/web-share.ts');
const { apiBlob, ApiError, NETWORK_ERROR_TITLE } = await import('../src/lib/api-client.ts');
const { UserFacingError } = await import('../src/lib/errors.ts');
const { UnsupportedShareError } = await import('../src/features/share/web-share.ts');
const { ShareDialog } = await import('../src/features/share/ShareDialog.tsx');

const diary = {
  draft: false, date: '2026-11-07',
  style: 'picture',
  body: 'ひみつの ぶんしょう\n<b>にぎょうめ</b>',
  weather: 'sunny',
  imageUrl: '/api/v1/users/alice/diaries/2026-11-07/image?v=1',
  author: { handle: 'alice', nickname: 'ありす', hasAvatar: false },
  favorite: false,
  tags: [],
} satisfies Diary;

const pageFile = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'diary-2026-11-07.jpg', { type: 'image/jpeg' });

let created: string[];
let revoked: string[];

beforeEach(() => {
  created = [];
  revoked = [];
  let n = 0;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: vi.fn(() => {
      n += 1;
      const url = `blob:https://localhost/preview-${String(n)}`;
      created.push(url);
      return url;
    }),
    revokeObjectURL: vi.fn((url: string) => {
      revoked.push(url);
    }),
  }));
  vi.mocked(canShareFiles).mockReturnValue(true);
  vi.mocked(apiBlob).mockResolvedValue(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }));
  vi.mocked(renderPageImage).mockResolvedValue(pageFile());
  vi.mocked(toJpeg).mockResolvedValue(pageFile());
  vi.mocked(shareContent).mockResolvedValue('shared');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function setup() {
  const onClose = vi.fn();
  const user = userEvent.setup();
  const view = render(<ShareDialog diary={diary} onClose={onClose} />);
  return { onClose, user, ...view };
}

describe('ShareDialog (US1)', () => {
  it('opens with the heading and format choices, with no format selected by default (FR-013)', () => {
    setup();
    expect(screen.getByRole('dialog', { name: '絵日記を共有する' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '1枚の画像' })).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button', { name: '共有する' })).toBeNull();
    expect(apiBlob).not.toHaveBeenCalled();
    expect(shareContent).not.toHaveBeenCalled();
  });

  it('shows only "not supported" when the device cannot share files (US3-3, FR-011)', () => {
    vi.mocked(canShareFiles).mockReturnValue(false);
    const { container } = setup();
    expect(screen.getByRole('alert').textContent).toBe('この環境では共有できません');
    expect(screen.queryByRole('button', { name: '1枚の画像' })).toBeNull();
    expect(container.ownerDocument.querySelector('a[download]')).toBeNull();
    expect(apiBlob).not.toHaveBeenCalled();
  });

  it('fetches the own image, shows progress, then a preview with notices without sharing yet (FR-010)', async () => {
    let finish: (file: File) => void = () => undefined;
    vi.mocked(renderPageImage).mockReturnValue(
      new Promise<File>((resolve) => {
        finish = resolve;
      }),
    );
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    expect(apiBlob).toHaveBeenCalledWith('/me/diaries/2026-11-07/image');
    expect(screen.getByRole('status').textContent).toContain('共有用の内容を作っています');
    await act(async () => {
      finish(pageFile());
      await Promise.resolve();
    });
    const img = await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    expect(img.getAttribute('src')).toBe(created[0]);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('共有先へ渡した内容は、このサービスから取り消せません。送り先での扱いはあなたの判断になります。');
    expect(dialog.textContent).toContain('ID、ニックネーム、URL は含まれません。');
    expect(renderPageImage).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-11-07', weather: 'sunny', body: diary.body }));
    expect(shareContent).not.toHaveBeenCalled();
  });

  it('hands over the page image once on confirm and closes without an error', async () => {
    const { user, onClose } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    await user.click(screen.getByRole('button', { name: '共有する' }));
    expect(shareContent).toHaveBeenCalledTimes(1);
    expect(vi.mocked(shareContent).mock.calls[0]?.[0]).toEqual({ format: 'page', file: expect.any(File) as File });
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(revoked).toEqual(created);
  });

  it('does not share and releases the preview when cancelled, and also on unmount (US1-6, FR-014)', async () => {
    const { user, onClose } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    await user.click(screen.getByRole('button', { name: 'やめる' }));
    expect(shareContent).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(revoked).toEqual(created);
    expect(created).toHaveLength(1);
  });

  it('releases the preview on unmount', async () => {
    const { user, unmount } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    expect(revoked).toEqual([]);
    unmount();
    expect(revoked).toEqual(created);
  });

  it('starts from the format choice again when reopened (Edge Cases: repeat)', async () => {
    const first = setup();
    await first.user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    first.unmount();
    setup();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('button', { name: '1枚の画像' })).toBeTruthy();
  });

  it('discards content finished after the dialog was closed while preparing', async () => {
    let finish: (file: File) => void = () => undefined;
    vi.mocked(renderPageImage).mockReturnValue(
      new Promise<File>((resolve) => {
        finish = resolve;
      }),
    );
    const { user, onClose } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await user.click(screen.getByRole('button', { name: 'やめる' }));
    expect(onClose).toHaveBeenCalled();
    await act(async () => {
      finish(pageFile());
      await Promise.resolve();
    });
    expect(screen.queryByRole('img', { name: '共有する画像のプレビュー' })).toBeNull();
    expect(revoked).toEqual(created);
  });

  it('never writes to localStorage or IndexedDB (FR-014)', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const open = vi.spyOn(indexedDB, 'open');
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    await user.click(screen.getByRole('button', { name: '共有する' }));
    expect(setItem).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    setItem.mockRestore();
    open.mockRestore();
  });
});

describe('ShareDialog (US2)', () => {
  it('previews the text as plain text with line breaks kept (US2-1, US2-5)', async () => {
    const { user, container } = setup();
    await user.click(screen.getByRole('button', { name: '画像とテキスト' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    const text = screen.getByLabelText('共有するテキストのプレビュー');
    expect(text.classList.contains('share-dialog__text')).toBe(true);
    expect(text.textContent).toBe('2026年11月7日(土)\n天気: 晴れ\n\nひみつの ぶんしょう\n<b>にぎょうめ</b>');
    expect(text.querySelector('b')).toBeNull();
    expect(container.ownerDocument.querySelector('.share-dialog b')).toBeNull();
    expect(toJpeg).toHaveBeenCalledWith(expect.any(Blob), 'diary-2026-11-07.jpg');
    expect(renderPageImage).not.toHaveBeenCalled();
    expect(shareContent).not.toHaveBeenCalled();
  });

  it('hands over the image and text on confirm', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: '画像とテキスト' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    await user.click(screen.getByRole('button', { name: '共有する' }));
    expect(shareContent).toHaveBeenCalledTimes(1);
    expect(vi.mocked(shareContent).mock.calls[0]?.[0]).toEqual({
      format: 'photo-text',
      file: expect.any(File) as File,
      text: '2026年11月7日(土)\n天気: 晴れ\n\nひみつの ぶんしょう\n<b>にぎょうめ</b>',
    });
  });

  it('releases the previous preview and makes new content when the format is chosen again', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    expect(created).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '画像とテキスト' }));
    await screen.findByLabelText('共有するテキストのプレビュー');
    expect(created).toHaveLength(2);
    expect(revoked).toEqual([created[0]]);
    expect(screen.getByRole('img', { name: '共有する画像のプレビュー' }).getAttribute('src')).toBe(created[1]);
    expect(apiBlob).toHaveBeenCalledTimes(2);
  });
});

describe('ShareDialog (US3: failures and cancellation)', () => {
  /** エラーが表示され、内容(プレビューと確定)が出ず、文章が表示に含まれないことを確かめる */
  function expectFailureShown(message: string) {
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(message);
    expect(screen.queryByRole('img', { name: '共有する画像のプレビュー' })).toBeNull();
    expect(screen.queryByRole('button', { name: '共有する' })).toBeNull();
    // 絵日記の文章はエラーの表示に含まれない(FR-016)
    expect(screen.getByRole('dialog').textContent).not.toContain('ひみつの ぶんしょう');
  }

  it('shows the connection error when the image cannot be fetched (US3-1)', async () => {
    vi.mocked(apiBlob).mockRejectedValue(new ApiError(0, { type: 'network', title: NETWORK_ERROR_TITLE, status: 0 }));
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('alert');
    expectFailureShown(NETWORK_ERROR_TITLE);
    expect(shareContent).not.toHaveBeenCalled();
  });

  it('stops sharing when the diary was deleted elsewhere (404)', async () => {
    vi.mocked(apiBlob).mockRejectedValue(new ApiError(404, { type: 'not-found', title: '見つかりません', status: 404 }));
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('alert');
    expectFailureShown('見つかりません');
    expect(renderPageImage).not.toHaveBeenCalled();
  });

  // 監査 M2: ログインの期限切れ(401)でも、内容を出さずに破棄する
  it('discards everything when the session has expired (401)', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    vi.mocked(apiBlob).mockRejectedValue(new ApiError(401, { type: 'unauthorized', title: 'ログインしてください', status: 401 }));
    await user.click(screen.getByRole('button', { name: '画像とテキスト' }));
    await screen.findByRole('alert');
    expectFailureShown('ログインしてください');
    expect(created).toHaveLength(1);
    expect(revoked).toEqual(created);
    expect(shareContent).not.toHaveBeenCalled();
  });

  it('shows the render failure', async () => {
    vi.mocked(renderPageImage).mockRejectedValue(new UserFacingError('共有用の画像を作れませんでした'));
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('alert');
    expectFailureShown('共有用の画像を作れませんでした');
  });

  it('closes without an error when the user cancels the share sheet (US3-2, FR-019)', async () => {
    vi.mocked(shareContent).mockResolvedValue('cancelled');
    const { user, onClose } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    await user.click(screen.getByRole('button', { name: '共有する' }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(revoked).toEqual(created);
  });

  it('shows the failure and discards the content when sharing fails (FR-018)', async () => {
    vi.mocked(shareContent).mockRejectedValue(new UserFacingError('共有できませんでした'));
    const { user, onClose } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    await user.click(screen.getByRole('button', { name: '共有する' }));
    await screen.findByRole('alert');
    expectFailureShown('共有できませんでした');
    expect(revoked).toEqual(created);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeTruthy();
  });

  it('shows "not supported" without alternatives when the content is rejected just before sharing (FR-011)', async () => {
    vi.mocked(shareContent).mockRejectedValue(new UnsupportedShareError());
    const { user, container } = setup();
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    await user.click(screen.getByRole('button', { name: '共有する' }));
    await screen.findByRole('alert');
    expectFailureShown('この環境では共有できません');
    expect(container.ownerDocument.querySelector('a[download]')).toBeNull();
    expect(revoked).toEqual(created);
  });
});

// 008: 画像のない日記の共有(contracts/editor-ui.md §5、FR-018)
describe('ShareDialog for diaries without a picture', () => {
  const author = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
  const text: Diary = { draft: false, date: '2026-11-08', style: 'text', body: 'てきすとの ぶん', weather: 'rainy', imageUrl: null, author, favorite: false, tags: [] };
  const line: Diary = { draft: false, date: '2026-11-09', style: 'line', body: 'いちぎょう', weather: null, imageUrl: null, author, favorite: false, tags: [] };
  const open = (d: Diary) => {
    const user = userEvent.setup();
    render(<ShareDialog diary={d} onClose={vi.fn()} />);
    return user;
  };

  it.each([text, line])('offers "1枚の画像" and "テキスト" only for a $style diary (US4-1)', (d) => {
    open(d);
    expect(screen.getByRole('button', { name: '1枚の画像' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'テキスト' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '画像とテキスト' })).toBeNull();
    expect(screen.getByText('日付、天気、文章を1枚の画像にまとめます')).toBeTruthy();
  });

  it('renders the page image without fetching or passing a picture', async () => {
    const user = open(text);
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    expect(apiBlob).not.toHaveBeenCalled();
    const input = vi.mocked(renderPageImage).mock.calls[0]?.[0];
    // 040 FR-001: 「1枚の画像」には、タグのない日記でも tags: [] を必ず渡す
    expect(input).toEqual({ date: '2026-11-08', weather: 'rainy', body: 'てきすとの ぶん', tags: [] });
    expect(input && 'image' in input).toBe(false);
  });

  it('previews only the text and shares it, without a weather line when there is none', async () => {
    const user = open(line);
    await user.click(screen.getByRole('button', { name: 'テキスト' }));
    const preview = await screen.findByLabelText('共有するテキストのプレビュー');
    expect(preview.textContent).toBe('2026年11月9日(月)\n\nいちぎょう');
    expect(screen.queryByRole('img')).toBeNull();
    expect(apiBlob).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog').textContent).toContain('このサービスから取り消せません');
    await user.click(screen.getByRole('button', { name: '共有する' }));
    expect(vi.mocked(shareContent).mock.calls[0]?.[0]).toEqual({ format: 'text', text: '2026年11月9日(月)\n\nいちぎょう' });
  });
});


// 040: 「1枚の画像」にタグを含める(contracts/share-ui.md §1、§2)
describe('ShareDialog with tags in one image (040)', () => {
  const author = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
  const tags = ['旅行', 'ごはん'];
  const tagged: Diary[] = [
    { ...diary, tags },
    { draft: false, date: '2026-11-08', style: 'text', body: 'てきすとの ぶん', weather: 'rainy', imageUrl: null, author, favorite: false, tags },
    { draft: false, date: '2026-11-09', style: 'line', body: 'いちぎょう', weather: null, imageUrl: null, author, favorite: false, tags },
  ];
  const NOTICE = 'タグも画像に含まれます。';
  const open = (d: Diary) => {
    const user = userEvent.setup();
    render(<ShareDialog diary={d} onClose={vi.fn()} />);
    return user;
  };

  it.each(tagged)('passes the tags of a $style diary to renderPageImage, and nothing identifying (FR-001, T5)', async (d) => {
    const user = open(d);
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    expect(renderPageImage).toHaveBeenCalledWith(expect.objectContaining({ date: d.date, weather: d.weather, body: d.body, tags }));
    const input = vi.mocked(renderPageImage).mock.calls[0]?.[0] as Record<string, unknown>;
    for (const key of ['author', 'imageUrl', 'favorite']) expect(key in input).toBe(false);
  });

  it('passes an empty tag list for a diary without tags (FR-004)', async () => {
    const user = open(diary);
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    expect(renderPageImage).toHaveBeenCalledWith(expect.objectContaining({ tags: [] }));
  });

  it('shows the tag notice before the irrevocable notice only when there are tags (FR-011, US1-7)', async () => {
    const user = open(tagged[0] as Diary);
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    const tagNotice = screen.getByText(NOTICE);
    const revoke = screen.getByText(/共有先へ渡した内容は、このサービスから取り消せません。/);
    expect(tagNotice.compareDocumentPosition(revoke) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('does not show the tag notice for a diary without tags', async () => {
    const user = open(diary);
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('describes the one-image format with tags only for a diary with tags (research.md §6)', () => {
    open(tagged[0] as Diary);
    expect(screen.getByText('絵、日付、天気、文章、タグを1枚の画像にまとめます')).toBeTruthy();
  });

  it('describes the one-image format with tags for a diary without a picture', () => {
    open(tagged[1] as Diary);
    expect(screen.getByText('日付、天気、文章、タグを1枚の画像にまとめます')).toBeTruthy();
  });

  it('offers no choice about tags and never puts the tag text in the dialog DOM (US1-7, T1)', async () => {
    const user = open(tagged[0] as Diary);
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: /タグ/ })).toBeNull();
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).not.toMatch(/旅行|ごはん/);
    for (const element of [dialog, ...Array.from(dialog.querySelectorAll('*'))]) {
      for (const attribute of Array.from(element.attributes)) expect(attribute.value).not.toMatch(/旅行|ごはん/);
    }
  });

  it('shows the fixed failure message and does not share when validation fails before drawing (FR-006)', async () => {
    vi.mocked(renderPageImage).mockRejectedValue(new UserFacingError('共有用の画像を作れませんでした'));
    const user = open(tagged[0] as Diary);
    await user.click(screen.getByRole('button', { name: '1枚の画像' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('共有用の画像を作れませんでした');
    expect(shareContent).not.toHaveBeenCalled();
  });
});

// 040 US3: タグを含めない形式・範囲は変わらない(回帰)
describe('ShareDialog keeps tags out of the other formats (040 US3)', () => {
  const author = { handle: 'alice', nickname: 'ありす', hasAvatar: false };
  const tags = ['ひみつのタグ'];
  const textDiary: Diary = { draft: false, date: '2026-11-08', style: 'text', body: 'てきすとの ぶん', weather: 'rainy', imageUrl: null, author, favorite: false, tags };

  it('shares "画像とテキスト" without the tags in the text, and the picture only by file name (FR-008, T3)', async () => {
    const user = userEvent.setup();
    render(<ShareDialog diary={{ ...diary, tags }} onClose={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: '画像とテキスト' }));
    await screen.findByRole('img', { name: '共有する画像のプレビュー' });
    const dialog = screen.getByRole('dialog');
    expect(screen.queryByText('タグも画像に含まれます。')).toBeNull();
    expect(dialog.textContent).not.toContain('ひみつのタグ');
    expect(vi.mocked(toJpeg)).toHaveBeenCalledWith(expect.any(Blob), 'diary-2026-11-07.jpg');
    expect(vi.mocked(renderPageImage)).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '共有する' }));
    const shared = vi.mocked(shareContent).mock.calls[0]?.[0];
    expect(shared && 'text' in shared ? shared.text : '').not.toContain('ひみつのタグ');
  });

  it('shares "テキスト" without the tags (US3-2)', async () => {
    const user = userEvent.setup();
    render(<ShareDialog diary={textDiary} onClose={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'テキスト' }));
    await screen.findByLabelText('共有するテキストのプレビュー');
    expect(screen.queryByText('タグも画像に含まれます。')).toBeNull();
    expect(screen.getByRole('dialog').textContent).not.toContain('ひみつのタグ');
    await user.click(screen.getByRole('button', { name: '共有する' }));
    const shared = vi.mocked(shareContent).mock.calls[0]?.[0];
    expect(shared && 'text' in shared ? shared.text : '').not.toContain('ひみつのタグ');
  });
});
