// 011: コメント(contracts/ui.md の CommentSection)
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommentPage } from '@diary/shared';
import { CommentSection } from '../src/features/reactions/CommentSection.tsx';
import { mockFetch, renderRoutes } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const BASE = '/api/v1/users/alice/diaries/2026-12-01';
const COMMENTS = `${BASE}/comments`;

const page = (over: Partial<CommentPage> = {}): CommentPage => ({
  items: [
    { id: 'c1', body: 'すてきな にっきですね', author: { nickname: 'ぼび', avatarUrl: `${BASE}/reactions/c1/avatar`, isMe: false }, canDelete: false },
    { id: 'c2', body: 'ありがとう\n<script>alert(1)</script>', author: { nickname: 'ありす', avatarUrl: null, isMe: true }, canDelete: true },
  ],
  nextCursor: null,
  ...over,
});

const NOTICE_FOLLOWER =
  'コメントは、日記を書いた人と、その人の他のフォロワーにも表示されます。フォローが終わっても(解除・削除・ブロック)、コメントと「いいね」は残り、その後は取り消しも削除もできなくなります。';
const NOTICE_OWNER = 'コメントは、あなたのフォロワーにも表示されます。';

function renderSection(props: { isOwner?: boolean; page?: CommentPage; reload?: () => Promise<void> } = {}) {
  const reload = props.reload ?? (() => Promise.resolve());
  const view = renderRoutes(
    [
      {
        path: '/',
        element: (
          <>
            <CommentSection handle="alice" date="2026-12-01" isOwner={props.isOwner ?? false} page={props.page ?? page()} reload={reload} />
            <Link to="/other">ほかの画面</Link>
          </>
        ),
      },
      { path: '/other', element: <p>ほかの画面です</p> },
    ],
    ['/'],
  );
  return { ...view, reload };
}

const textbox = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'コメントを書く' });
const submit = () => screen.getByRole<HTMLButtonElement>('button', { name: '投稿する' });
const type = (value: string) => {
  fireEvent.change(textbox(), { target: { value } });
};

describe('CommentSection list', () => {
  it('shows an ordered list with the avatar, the nickname and the text, without any date (US2-2、FR-017)', () => {
    const { container } = renderSection();
    expect(screen.getByRole('heading', { name: 'コメント' }).tagName).toBe('H3');
    const items = within(screen.getByRole('list', { name: 'コメント一覧' })).getAllByRole('listitem');
    expect(screen.getByRole('list', { name: 'コメント一覧' }).tagName).toBe('OL');
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain('ぼび');
    expect(items[0]?.textContent).toContain('すてきな にっきですね');
    expect(items[1]?.textContent).toContain('ありす(あなた)');
    const images = container.querySelectorAll('.comment-list img');
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute('alt')).toBe('');
    expect(container.querySelector('time')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d{4}年|\d{1,2}:\d{2}|前$/);
  });

  it('renders markup in a comment as text and never creates an element (US2-5)', () => {
    const { container } = renderSection();
    const body = screen.getByText(/alert\(1\)/);
    expect(body.textContent).toBe('ありがとう\n<script>alert(1)</script>');
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('.comment-list script, .comment-list b')).toBeNull();
  });

  it('says there are no comments yet', () => {
    renderSection({ page: page({ items: [] }) });
    expect(screen.getByText('まだコメントはありません')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'コメント一覧' })).toBeNull();
  });

  it('reads the next page with 「もっと見る」 when there is a cursor', async () => {
    const calls = mockFetch({
      [`GET ${COMMENTS}?cursor=next-1`]: {
        status: 200,
        body: { items: [{ id: 'c3', body: 'つづき', author: { nickname: 'ふぃ', avatarUrl: null, isMe: false }, canDelete: false }], nextCursor: null },
      },
    });
    renderSection({ page: page({ nextCursor: 'next-1' }) });
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(await screen.findByText('つづき')).toBeTruthy();
    expect(calls).toHaveLength(1);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'もっと見る' })).toBeNull();
  });

  it('shows an error and keeps the list when the next page cannot be read', async () => {
    mockFetch({ [`GET ${COMMENTS}?cursor=next-1`]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    renderSection({ page: page({ nextCursor: 'next-1' }) });
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect((await screen.findByRole('alert')).textContent).toBe('サーバーでエラーが発生しました');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});

describe('CommentSection form', () => {
  it('counts the remaining characters by graphemes (US2-4)', () => {
    renderSection();
    expect(screen.getByText('あと 200 文字')).toBeTruthy();
    type('あいう');
    expect(screen.getByText('あと 197 文字')).toBeTruthy();
    // 絵文字(結合文字を含む)は1文字
    type('👨‍👩‍👧‍👦が');
    expect(screen.getByText('あと 198 文字')).toBeTruthy();
    expect(screen.getByText('あと 198 文字').getAttribute('aria-live')).toBe('polite');
    type('あ'.repeat(200));
    expect(screen.getByText('あと 0 文字')).toBeTruthy();
  });

  it('does not send 201 characters and tells the reason (US2-4)', async () => {
    const calls = mockFetch({});
    const { reload } = renderSection({ reload: vi.fn(() => Promise.resolve()) });
    type('あ'.repeat(201));
    expect(screen.getByText('200文字を超えています')).toBeTruthy();
    await userEvent.click(submit());
    expect(calls).toHaveLength(0);
    expect(screen.getByRole('alert').textContent).toBe('200文字を超えています');
    expect(textbox().value).toBe('あ'.repeat(201));
    expect(reload).not.toHaveBeenCalled();
  });

  it.each(['', '   ', '\n \n'])('does not send an empty or whitespace-only comment %j (US2-3)', async (value) => {
    const calls = mockFetch({});
    renderSection();
    type(value);
    await userEvent.click(submit());
    expect(calls).toHaveLength(0);
    expect(screen.getByRole('alert').textContent).toBe('コメントを入力してください');
  });

  it('shows the notice to a follower, tied to the textarea (US2-8、FR-008b)', () => {
    renderSection({ isOwner: false });
    const notice = screen.getByText(NOTICE_FOLLOWER);
    expect(notice.id).not.toBe('');
    expect(textbox().getAttribute('aria-describedby')).toContain(notice.id);
    expect(screen.queryByText(NOTICE_OWNER)).toBeNull();
    // 注意書きは投稿欄の直前
    expect(notice.compareDocumentPosition(textbox()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows only the short notice to the owner, also tied to the textarea', () => {
    renderSection({ isOwner: true });
    const notice = screen.getByText(NOTICE_OWNER);
    expect(textbox().getAttribute('aria-describedby')).toContain(notice.id);
    expect(screen.queryByText(NOTICE_FOLLOWER)).toBeNull();
  });

  it('posts the text, empties the field and shows the posted comment in the list after success (US2-1)', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = mockFetch({ [`POST ${COMMENTS}`]: { status: 201, body: { id: 'c9', body: 'x', author: { nickname: 'a', avatarUrl: null, isMe: true }, canDelete: true } } });
    const mocked = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate;
      return mocked(input, init);
    });
    renderSection();
    type('  こんにちは\nよろしく  ');
    await userEvent.click(submit());
    expect(submit().disabled).toBe(true);
    release();
    await waitFor(() => {
      expect(textbox().value).toBe('');
    });
    expect(await screen.findByText('x')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0]?.init?.body as string)).toEqual({ body: '  こんにちは\nよろしく  ' });
    expect(submit().disabled).toBe(false);
  });

  it.each([
    ['a server error', { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } }, 'サーバーでエラーが発生しました'],
    ['too many requests', { status: 429, body: { type: 'too-many-requests', title: '試行回数が上限に達しました。', status: 429 } }, '操作が多すぎます。しばらく待ってから再度お試しください'],
    ['a validation error', { status: 422, body: { type: 'validation', title: '入力内容を確認してください', status: 422, errors: [{ field: 'body', code: 'too_long' }] } }, '入力内容を確認してください'],
  ])('keeps the input and shows an error on %s, without sending again (US2-6)', async (_name, reply, message) => {
    const calls = mockFetch({ [`POST ${COMMENTS}`]: reply });
    const { reload } = renderSection({ reload: vi.fn(() => Promise.resolve()) });
    type('のこる ぶんしょう');
    await userEvent.click(submit());
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(textbox().value).toBe('のこる ぶんしょう');
    expect(calls).toHaveLength(1);
    expect(reload).not.toHaveBeenCalled();
    expect(submit().disabled).toBe(false);
  });

  it('keeps the input and shows the offline message when the connection is lost (US2-6)', async () => {
    const fetchMock = vi.fn(() => Promise.reject(new TypeError('offline')));
    vi.stubGlobal('fetch', fetchMock);
    renderSection();
    type('せつぞくなし');
    await userEvent.click(submit());
    expect((await screen.findByRole('alert')).textContent).toContain('インターネットに接続できません');
    expect(textbox().value).toBe('せつぞくなし');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('can be filled in and posted with the keyboard only (US2-7)', async () => {
    mockFetch({ [`POST ${COMMENTS}`]: { status: 201, body: { id: 'c9', body: 'x', author: { nickname: 'a', avatarUrl: null, isMe: true }, canDelete: true } } });
    renderSection();
    const user = userEvent.setup();
    for (let i = 0; i < 10 && document.activeElement !== textbox(); i += 1) await user.tab();
    expect(document.activeElement).toBe(textbox());
    await user.keyboard('きーぼーど');
    await user.tab();
    expect(document.activeElement).toBe(submit());
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(textbox().value).toBe('');
    });
    expect(await screen.findByText('x')).toBeTruthy();
  });

  it('shows the posted comment after the pages that are not read yet, keeping the pages already read (レビュー必須)', async () => {
    const mine = { id: 'c9', body: 'あたらしい', author: { nickname: 'ありす', avatarUrl: null, isMe: true }, canDelete: true };
    const other = (id: string) => ({ id, body: `body-${id}`, author: { nickname: 'ふぃ', avatarUrl: null, isMe: false }, canDelete: false });
    const calls = mockFetch({
      [`GET ${COMMENTS}?cursor=n1`]: { status: 200, body: { items: [other('c3')], nextCursor: 'n2' } },
      [`GET ${COMMENTS}?cursor=n2`]: { status: 200, body: { items: [other('c4'), mine], nextCursor: null } },
      [`POST ${COMMENTS}`]: { status: 201, body: mine },
    });
    renderSection({ page: page({ nextCursor: 'n1' }) });
    type('あたらしい');
    await userEvent.click(submit());
    expect(await screen.findByText('あたらしい')).toBeTruthy();
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toHaveLength(5);
    expect(items[0]).toContain('すてきな にっきですね');
    expect(items[4]).toContain('あたらしい');
    expect(calls).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'もっと見る' })).toBeNull();
    expect(textbox().value).toBe('');
  });
});

describe('unsaved comment guard (research.md §12、憲章 IV)', () => {
  const beforeUnload = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('asks before the tab is closed while the field is not empty, and stops asking when it is empty', () => {
    renderSection();
    expect(beforeUnload()).toBe(false);
    type('かきかけ');
    expect(beforeUnload()).toBe(true);
    type('');
    expect(beforeUnload()).toBe(false);
    type('   ');
    // 空白だけでも入力はある(消えると困る)
    expect(beforeUnload()).toBe(true);
  });

  it('removes the listener when the section goes away', () => {
    const { unmount } = renderSection();
    type('かきかけ');
    unmount();
    expect(beforeUnload()).toBe(false);
  });

  it('asks before leaving through an in-app link while the field is not empty, and stays when cancelled (M2)', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderSection();
    type('かきかけ');
    await userEvent.click(screen.getByRole('link', { name: 'ほかの画面' }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0]).toContain('入力中のコメント');
    expect(screen.queryByText('ほかの画面です')).toBeNull();
    expect(textbox().value).toBe('かきかけ');
  });

  it('leaves when the confirmation is accepted (M2)', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderSection();
    type('かきかけ');
    await userEvent.click(screen.getByRole('link', { name: 'ほかの画面' }));
    expect(await screen.findByText('ほかの画面です')).toBeTruthy();
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('does not ask when the field is empty (M2)', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderSection();
    await userEvent.click(screen.getByRole('link', { name: 'ほかの画面' }));
    expect(await screen.findByText('ほかの画面です')).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('does not keep the text anywhere on the device', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderSection();
    type('たんまつに のこさない');
    expect(setItem).not.toHaveBeenCalled();
    expect(JSON.stringify(Object.entries(localStorage))).not.toContain('のこさない');
  });
});

describe('CommentSection delete (US4)', () => {
  const withDelete = () =>
    page({
      items: [
        { id: 'c1', body: 'ぼびの こめんと', author: { nickname: 'ぼび', avatarUrl: null, isMe: false }, canDelete: false },
        { id: 'c2', body: 'ありすの こめんと', author: { nickname: 'ありす', avatarUrl: null, isMe: true }, canDelete: true },
      ],
    });

  it('shows a delete button only for comments that can be deleted, named after the writer', () => {
    renderSection({ page: withDelete() });
    expect(screen.getAllByRole('button', { name: /を削除$/ })).toHaveLength(1);
    const button = screen.getByRole('button', { name: 'ありすさんのコメントを削除' });
    expect(button.textContent).toBe('削除');
    expect(screen.queryByRole('button', { name: 'ぼびさんのコメントを削除' })).toBeNull();
  });

  it('does not send anything when the confirmation is cancelled (US4-3)', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const calls = mockFetch({});
    const { reload } = renderSection({ page: withDelete(), reload: vi.fn(() => Promise.resolve()) });
    await userEvent.click(screen.getByRole('button', { name: 'ありすさんのコメントを削除' }));
    expect(confirm).toHaveBeenCalledWith('このコメントを削除しますか? 削除すると元に戻せません。');
    expect(calls).toHaveLength(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('deletes after the confirmation and reloads the list (US4-1)', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockFetch({ [`DELETE ${COMMENTS}/c2`]: { status: 204 } });
    const { reload } = renderSection({ page: withDelete(), reload: vi.fn(() => Promise.resolve()) });
    await userEvent.click(screen.getByRole('button', { name: 'ありすさんのコメントを削除' }));
    await waitFor(() => {
      expect(reload).toHaveBeenCalledTimes(1);
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.init?.method).toBe('DELETE');
  });

  it('keeps the list and shows an error when deleting fails (US4-4)', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    mockFetch({ [`DELETE ${COMMENTS}/c2`]: { status: 500, body: { type: 'server-error', title: 'サーバーでエラーが発生しました', status: 500 } } });
    const { reload } = renderSection({ page: withDelete(), reload: vi.fn(() => Promise.resolve()) });
    await userEvent.click(screen.getByRole('button', { name: 'ありすさんのコメントを削除' }));
    expect((await screen.findByRole('alert')).textContent).toBe('サーバーでエラーが発生しました');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(reload).not.toHaveBeenCalled();
  });

  it('shows an error when the connection is lost while deleting (US4-4)', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    renderSection({ page: withDelete() });
    await userEvent.click(screen.getByRole('button', { name: 'ありすさんのコメントを削除' }));
    expect((await screen.findByRole('alert')).textContent).toContain('インターネットに接続できません');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
