import { act, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SecuritySettings } from '../src/features/auth/SecuritySettings.tsx';
import { setUnauthorizedHandler } from '../src/lib/api-client.ts';
import { deferredFetch, type DeferredCall, mockFetch } from './helpers.ts';

const webauthn = vi.hoisted(() => ({
  browserSupportsWebAuthn: vi.fn(() => true),
  startAuthentication: vi.fn(() => Promise.resolve({ id: 'a' })),
  startRegistration: vi.fn(() => Promise.resolve({ id: 'r' })),
}));
vi.mock('@simplewebauthn/browser', () => webauthn);
const state = vi.hoisted(() => ({
  me: { handle: 'alice', nickname: 'ありす', email: 'alice@example.com', visibility: 'private', hasAvatar: false, hasPassword: false, passwordChangedAt: null as string | null },
  setMe: vi.fn(),
}));
vi.mock('../src/components/RequireAuth.tsx', () => ({ useMe: () => state.me, useMeState: () => state }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  state.me.hasPassword = false;
  state.me.passwordChangedAt = null;
});

const passkeys = [
  { id: 'p1', name: 'スマートフォン', createdAt: '2026-11-01T00:00:00Z', lastUsedAt: null },
];
const options = { status: 200, body: { challengeId: 'c', options: { challenge: 'x' } } };

function renderPage() {
  return render(
    <MemoryRouter>
      <SecuritySettings />
    </MemoryRouter>,
  );
}

describe('SecuritySettings', () => {
  it('lists passkeys', async () => {
    mockFetch({ '/api/v1/me/passkeys': { status: 200, body: passkeys } });
    renderPage();
    expect(await screen.findByText('スマートフォン')).toBeTruthy();
  });

  it('re-authenticates with a passkey before adding a new one', async () => {
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: passkeys },
      'POST /api/v1/auth/step-up/options': options,
      'POST /api/v1/auth/step-up/verify': { status: 204 },
      'POST /api/v1/me/passkeys/options': options,
      'POST /api/v1/me/passkeys/finish': { status: 201, body: {} },
    });
    renderPage();
    await screen.findByText('スマートフォン');
    await userEvent.type(screen.getByLabelText('新しいパスキーの名前'), 'タブレット');
    await userEvent.click(screen.getByRole('button', { name: 'パスキーを追加' }));
    expect(await screen.findByRole('status')).toBeTruthy();
    const urls = calls.map((c) => `${c.init?.method ?? 'GET'} ${c.url}`);
    expect(urls.indexOf('POST /api/v1/auth/step-up/verify')).toBeLessThan(urls.indexOf('POST /api/v1/me/passkeys/options'));
    expect(webauthn.startRegistration).toHaveBeenCalledOnce();
  });

  it('shows why the last passkey cannot be deleted', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: passkeys },
      'POST /api/v1/auth/step-up/options': options,
      'POST /api/v1/auth/step-up/verify': { status: 204 },
      'DELETE /api/v1/me/passkeys/p1': { status: 409, body: { type: 'last-passkey', title: '最後のパスキーは削除できません', status: 409 } },
    });
    renderPage();
    const item = (await screen.findByText('スマートフォン')).closest('li');
    if (!item) throw new Error('li がありません');
    await userEvent.click(within(item).getByRole('button', { name: '削除' }));
    expect((await screen.findByRole('alert')).textContent).toContain('最後のパスキー');
  });

  // 004: パスワードを持つ利用者は、パスワードで本人確認をする(research.md §7)
  it('re-authenticates with the password before adding a passkey when the user has one', async () => {
    state.me.hasPassword = true;
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/password': { status: 204 },
      'POST /api/v1/me/passkeys/options': options,
      'POST /api/v1/me/passkeys/finish': { status: 201, body: {} },
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'パスキーを追加' }));
    const dialog = await screen.findByRole('dialog', { name: '本人確認' });
    const password = within(dialog).getByLabelText('パスワード');
    expect(password.getAttribute('autocomplete')).toBe('current-password');
    await userEvent.type(password, 'correct horse battery staple');
    await userEvent.click(within(dialog).getByRole('button', { name: '確認する' }));
    expect(await screen.findByText(/パスキーを追加しました/)).toBeTruthy();
    const urls = calls.map((c) => `${c.init?.method ?? 'GET'} ${c.url}`);
    expect(urls.indexOf('POST /api/v1/auth/step-up/password')).toBeLessThan(urls.indexOf('POST /api/v1/me/passkeys/options'));
    expect(webauthn.startAuthentication).not.toHaveBeenCalled();
  });

  it('stops when the re-authentication is cancelled', async () => {
    state.me.hasPassword = true;
    const calls = mockFetch({ '/api/v1/me/passkeys': { status: 200, body: [] } });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'パスキーを追加' }));
    const dialog = await screen.findByRole('dialog', { name: '本人確認' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'キャンセル' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/me/passkeys']);
  });

  it('keeps the dialog open and shows the failure for a wrong password', async () => {
    state.me.hasPassword = true;
    mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/password': { status: 401, body: { type: 'authentication-failed', title: '認証できませんでした', status: 401 } },
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'パスキーを追加' }));
    const dialog = await screen.findByRole('dialog', { name: '本人確認' });
    await userEvent.type(within(dialog).getByLabelText('パスワード'), 'wrong horse battery staple');
    await userEvent.click(within(dialog).getByRole('button', { name: '確認する' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('パスワードが正しくありません');
  });

  it('lets a user with a password delete the last passkey', async () => {
    state.me.hasPassword = true;
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: passkeys },
      'POST /api/v1/auth/step-up/password': { status: 204 },
      'DELETE /api/v1/me/passkeys/p1': { status: 204 },
    });
    renderPage();
    const item = (await screen.findByText('スマートフォン')).closest('li');
    if (!item) throw new Error('li がありません');
    await userEvent.click(within(item).getByRole('button', { name: '削除' }));
    const dialog = await screen.findByRole('dialog', { name: '本人確認' });
    await userEvent.type(within(dialog).getByLabelText('パスワード'), 'correct horse battery staple');
    await userEvent.click(within(dialog).getByRole('button', { name: '確認する' }));
    expect(await screen.findByText('パスキーを削除しました')).toBeTruthy();
    expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(true);
  });

  // 004 FR-007、FR-008、FR-016: パスワードの変更と設定
  it('changes the password with the current one', async () => {
    state.me.hasPassword = true;
    state.me.passwordChangedAt = '2026-11-01T00:00:00Z';
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'PUT /api/v1/me/password': { status: 204 },
      '/api/v1/me': { status: 200, body: { ...state.me, passwordChangedAt: '2026-11-23T00:00:00Z' } },
    });
    renderPage();
    expect(screen.getByText(/最終変更: 2026\/11\/1/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText('現在のパスワード'), 'correct horse battery staple');
    await userEvent.type(screen.getByLabelText('新しいパスワード'), 'a brand new passphrase 2026');
    await userEvent.type(screen.getByLabelText('新しいパスワード(確認)'), 'a brand new passphrase 2026');
    await userEvent.click(screen.getByRole('button', { name: 'パスワードを変更' }));
    expect(await screen.findByText('パスワードを変更しました。ほかの端末はログアウトされました')).toBeTruthy();
    const put = calls.find((c) => c.init?.method === 'PUT');
    expect(JSON.parse(put?.init?.body as string)).toEqual({
      currentPassword: 'correct horse battery staple',
      newPassword: 'a brand new passphrase 2026',
    });
    expect(state.setMe).toHaveBeenCalled();
  });

  it('sets a password after a passkey check when the user has none', async () => {
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: passkeys },
      'POST /api/v1/auth/step-up/options': options,
      'POST /api/v1/auth/step-up/verify': { status: 204 },
      'PUT /api/v1/me/password': { status: 204 },
      '/api/v1/me': { status: 200, body: { ...state.me, hasPassword: true } },
    });
    renderPage();
    expect(screen.queryByLabelText('現在のパスワード')).toBeNull();
    await userEvent.type(screen.getByLabelText('新しいパスワード'), 'a brand new passphrase 2026');
    await userEvent.type(screen.getByLabelText('新しいパスワード(確認)'), 'a brand new passphrase 2026');
    await userEvent.click(screen.getByRole('button', { name: 'パスワードを設定' }));
    expect(await screen.findByText('パスワードを設定しました。ほかの端末はログアウトされました')).toBeTruthy();
    const urls = calls.map((c) => `${c.init?.method ?? 'GET'} ${c.url}`);
    expect(urls.indexOf('POST /api/v1/auth/step-up/verify')).toBeLessThan(urls.indexOf('PUT /api/v1/me/password'));
    expect(JSON.parse(calls.find((c) => c.init?.method === 'PUT')?.init?.body as string)).toEqual({
      newPassword: 'a brand new passphrase 2026',
    });
  });

  it('changes the email after re-authentication and a one-time password', async () => {
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: passkeys },
      'POST /api/v1/auth/step-up/options': options,
      'POST /api/v1/auth/step-up/verify': { status: 204 },
      'POST /api/v1/me/email-change/start': { status: 202 },
      'POST /api/v1/me/email-change/verify': { status: 204 },
    });
    renderPage();
    await userEvent.type(screen.getByLabelText('新しいメールアドレス'), 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: '確認メールを送る' }));
    await userEvent.type(await screen.findByLabelText('ワンタイムパスワード'), '12345678');
    await userEvent.click(screen.getByRole('button', { name: 'メールアドレスを変更' }));
    expect(await screen.findByText('メールアドレスを変更しました')).toBeTruthy();
    expect(calls.some((c) => c.url === '/api/v1/me/email-change/verify')).toBe(true);
  });

  // 不具合の再現: 本人確認のダイアログ(form を含む)が変更フォームの内側にあると、実際のブラウザでは
  // 「確認する」でページが再読み込みされ、何も送られない。jsdom はこの動きを再現しないため、構造を確かめる
  it('shows the password dialog outside the email form, and sends the confirmation mail', async () => {
    state.me.hasPassword = true;
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/password': { status: 204 },
      'POST /api/v1/me/email-change/start': { status: 202 },
    });
    renderPage();
    await userEvent.type(screen.getByLabelText('新しいメールアドレス'), 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: '確認メールを送る' }));
    const dialog = await screen.findByRole('dialog', { name: '本人確認' });
    expect(document.querySelectorAll('form form')).toHaveLength(0);
    await userEvent.type(within(dialog).getByLabelText('パスワード'), 'correct horse battery staple');
    await userEvent.click(within(dialog).getByRole('button', { name: '確認する' }));
    expect(await screen.findByLabelText('ワンタイムパスワード')).toBeTruthy();
    expect(calls.map((c) => c.url)).toEqual([
      '/api/v1/me/passkeys',
      '/api/v1/auth/step-up/password',
      '/api/v1/me/email-change/start',
    ]);
  });
});

// 016: 誤入力はこの画面にとどまり、ログイン切れの処理を呼ばない(spec US1〜US5、contracts/auth-failure.md)
const lostSession = vi.fn();
const problem = (status: number, type: string, title = 'x') => ({ status, body: { type, title, status } });
const wrongCredentials = problem(401, 'authentication-failed', '認証できませんでした');
const TOO_MANY = '試行回数が上限に達しました。しばらく待ってから再度お試しください';
const sent = (calls: ReturnType<typeof mockFetch>) => calls.map((c) => `${c.init?.method ?? 'GET'} ${c.url}`);
const valueOf = (element: HTMLElement) => (element as HTMLInputElement).value;

/** 本人確認のダイアログにパスワードを入れ直して確認する */
async function confirmWith(dialog: HTMLElement, password: string) {
  const input = within(dialog).getByLabelText('パスワード');
  await userEvent.clear(input);
  await userEvent.type(input, password);
  await userEvent.click(within(dialog).getByRole('button', { name: '確認する' }));
}

describe('SecuritySettings: a wrong password at the identity check (016 US1)', () => {
  const WRONG = 'wrong horse battery staple';
  const RIGHT = 'correct horse battery staple';

  beforeEach(() => {
    state.me.hasPassword = true;
    setUnauthorizedHandler(lostSession);
  });
  afterEach(() => {
    setUnauthorizedHandler(() => undefined);
  });

  /** 1回目は stepUpReply、その後は成功にする */
  const failingOnce = (stepUpReply: ReturnType<typeof problem>) => {
    let failed = false;
    return () => {
      if (failed) return { status: 204 };
      failed = true;
      return stepUpReply;
    };
  };

  async function startEmailChange() {
    await userEvent.type(screen.getByLabelText('新しいメールアドレス'), 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: '確認メールを送る' }));
    return screen.findByRole('dialog', { name: '本人確認' });
  }

  async function deletePasskey() {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const item = (await screen.findByText('スマートフォン')).closest('li');
    if (!item) throw new Error('li がありません');
    await userEvent.click(within(item).getByRole('button', { name: '削除' }));
    return screen.findByRole('dialog', { name: '本人確認' });
  }

  it('keeps both inputs and continues the email change with the right password (US1-1、US1-2)', async () => {
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/password': failingOnce(wrongCredentials),
      'POST /api/v1/me/email-change/start': { status: 202 },
    });
    renderPage();
    const dialog = await startEmailChange();
    await confirmWith(dialog, WRONG);
    expect((await within(dialog).findByRole('alert')).textContent).toBe('パスワードが正しくありません');
    expect(lostSession).not.toHaveBeenCalled();
    expect(valueOf(within(dialog).getByLabelText('パスワード'))).toBe(WRONG);
    expect(valueOf(screen.getByLabelText('新しいメールアドレス'))).toBe('new@example.com');
    expect(sent(calls)).not.toContain('POST /api/v1/me/email-change/start');

    await confirmWith(dialog, RIGHT);
    expect(await screen.findByLabelText('ワンタイムパスワード')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sent(calls)).toContain('POST /api/v1/me/email-change/start');
  });

  it('keeps the passkey name and adds the passkey with the right password (US1-3)', async () => {
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/password': failingOnce(wrongCredentials),
      'POST /api/v1/me/passkeys/options': options,
      'POST /api/v1/me/passkeys/finish': { status: 201, body: {} },
    });
    renderPage();
    await userEvent.type(screen.getByLabelText('新しいパスキーの名前'), 'タブレット');
    await userEvent.click(screen.getByRole('button', { name: 'パスキーを追加' }));
    const dialog = await screen.findByRole('dialog', { name: '本人確認' });
    await confirmWith(dialog, WRONG);
    await within(dialog).findByRole('alert');
    expect(valueOf(screen.getByLabelText('新しいパスキーの名前'))).toBe('タブレット');
    expect(sent(calls)).not.toContain('POST /api/v1/me/passkeys/options');

    await confirmWith(dialog, RIGHT);
    expect(await screen.findByText(/パスキーを追加しました/)).toBeTruthy();
    expect(lostSession).not.toHaveBeenCalled();
  });

  it('does not delete the passkey until the password is right (US1-4、FR-010)', async () => {
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: passkeys },
      'POST /api/v1/auth/step-up/password': failingOnce(wrongCredentials),
      'DELETE /api/v1/me/passkeys/p1': { status: 204 },
    });
    renderPage();
    const dialog = await deletePasskey();
    await confirmWith(dialog, WRONG);
    await within(dialog).findByRole('alert');
    expect(sent(calls)).not.toContain('DELETE /api/v1/me/passkeys/p1');

    await confirmWith(dialog, RIGHT);
    expect(await screen.findByText('パスキーを削除しました')).toBeTruthy();
    expect(sent(calls)).toContain('DELETE /api/v1/me/passkeys/p1');
    expect(lostSession).not.toHaveBeenCalled();
  });

  it('closes the dialog and stays on the settings screen when cancelled after a failure (US1-6)', async () => {
    mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/password': wrongCredentials,
    });
    renderPage();
    const dialog = await startEmailChange();
    await confirmWith(dialog, WRONG);
    await within(dialog).findByRole('alert');
    await userEvent.click(within(dialog).getByRole('button', { name: 'キャンセル' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(valueOf(screen.getByLabelText('新しいメールアドレス'))).toBe('new@example.com');
    expect(lostSession).not.toHaveBeenCalled();
  });

  it('asks the user to wait when the attempts are used up (FR-008)', async () => {
    mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/password': problem(429, 'too-many-requests', TOO_MANY),
    });
    renderPage();
    const dialog = await startEmailChange();
    await confirmWith(dialog, RIGHT);
    expect((await within(dialog).findByRole('alert')).textContent).toBe(TOO_MANY);
    expect(lostSession).not.toHaveBeenCalled();
  });

  it('does not call an expired session a wrong password (US5-2)', async () => {
    mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/password': problem(401, 'unauthorized', 'ログインが必要です'),
    });
    renderPage();
    const dialog = await startEmailChange();
    await confirmWith(dialog, RIGHT);
    expect((await within(dialog).findByRole('alert')).textContent).not.toContain('パスワードが正しくありません');
    expect(lostSession).toHaveBeenCalledOnce();
  });
});

describe('SecuritySettings: a wrong one-time password for the email change (016 US2)', () => {
  const MESSAGE = 'ワンタイムパスワードが正しくないか、有効期限が切れています';

  beforeEach(() => {
    state.me.hasPassword = true;
    setUnauthorizedHandler(lostSession);
  });
  afterEach(() => {
    setUnauthorizedHandler(() => undefined);
  });

  it('stays on the code input, keeps the code, and accepts a retry (US2-1〜US2-3、FR-004)', async () => {
    let attempts = 0;
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/password': { status: 204 },
      'POST /api/v1/me/email-change/start': { status: 202 },
      'POST /api/v1/me/email-change/verify': () => (++attempts === 1 ? wrongCredentials : { status: 204 }),
    });
    renderPage();
    await userEvent.type(screen.getByLabelText('新しいメールアドレス'), 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: '確認メールを送る' }));
    await confirmWith(await screen.findByRole('dialog', { name: '本人確認' }), 'correct horse battery staple');
    await userEvent.type(await screen.findByLabelText('ワンタイムパスワード'), '00000000');
    await userEvent.click(screen.getByRole('button', { name: 'メールアドレスを変更' }));

    expect((await screen.findByRole('alert')).textContent).toBe(MESSAGE);
    expect(lostSession).not.toHaveBeenCalled();
    expect(valueOf(screen.getByLabelText('ワンタイムパスワード'))).toBe('00000000');
    expect(screen.queryByRole('button', { name: '確認メールを送る' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'メールアドレスを変更' }));
    expect(await screen.findByText('メールアドレスを変更しました')).toBeTruthy();
    expect(sent(calls).filter((c) => c === 'POST /api/v1/me/email-change/start')).toHaveLength(1);
  });
});

describe('SecuritySettings: a wrong current password (016 US3)', () => {
  const NEXT = 'a brand new passphrase 2026';

  beforeEach(() => {
    state.me.hasPassword = true;
    setUnauthorizedHandler(lostSession);
  });
  afterEach(() => {
    setUnauthorizedHandler(() => undefined);
  });

  async function changePassword() {
    await userEvent.type(screen.getByLabelText('現在のパスワード'), 'wrong horse battery staple');
    await userEvent.type(screen.getByLabelText('新しいパスワード'), NEXT);
    await userEvent.type(screen.getByLabelText('新しいパスワード(確認)'), NEXT);
    await userEvent.click(screen.getByRole('button', { name: 'パスワードを変更' }));
  }

  it('keeps all three inputs without changing anything, and accepts a retry (US3-1、US3-2、FR-010)', async () => {
    let attempts = 0;
    mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'PUT /api/v1/me/password': () => (++attempts === 1 ? wrongCredentials : { status: 204 }),
      '/api/v1/me': { status: 200, body: state.me },
    });
    renderPage();
    await changePassword();

    expect((await screen.findByRole('alert')).textContent).toBe('現在のパスワードが正しくありません');
    expect(lostSession).not.toHaveBeenCalled();
    expect(valueOf(screen.getByLabelText('現在のパスワード'))).toBe('wrong horse battery staple');
    expect(valueOf(screen.getByLabelText('新しいパスワード'))).toBe(NEXT);
    expect(valueOf(screen.getByLabelText('新しいパスワード(確認)'))).toBe(NEXT);
    expect(screen.queryByRole('status')).toBeNull();
    expect(state.setMe).not.toHaveBeenCalled();

    await userEvent.clear(screen.getByLabelText('現在のパスワード'));
    await userEvent.type(screen.getByLabelText('現在のパスワード'), 'correct horse battery staple');
    await userEvent.click(screen.getByRole('button', { name: 'パスワードを変更' }));
    expect(await screen.findByText('パスワードを変更しました。ほかの端末はログアウトされました')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['the attempts are used up (FR-008)', problem(429, 'too-many-requests', TOO_MANY), TOO_MANY],
    [
      'the new password breaks a rule',
      { status: 422, body: { type: 'validation', title: 'x', status: 422, errors: [{ field: 'newPassword', code: 'common' }] } },
      'よく使われるパスワードは使えません。推測されにくいパスワードにしてください',
    ],
  ])('stays on the screen when %s', async (_, reply, message) => {
    mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'PUT /api/v1/me/password': reply,
    });
    renderPage();
    await changePassword();
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(lostSession).not.toHaveBeenCalled();
  });
});

// 監査の指摘への対応で、パスキーの追加とパスワードの設定に加えて、メールアドレスの変更も確かめる(FR-005 (b))
describe('SecuritySettings: a failed passkey check or registration (016 US4)', () => {
  const CHECK_FAILED = 'パスキーで本人確認できませんでした。もう一度お試しください';
  const NEXT = 'a brand new passphrase 2026';

  beforeEach(() => {
    setUnauthorizedHandler(lostSession);
  });
  afterEach(() => {
    setUnauthorizedHandler(() => undefined);
  });

  it('stays on the screen after a failed passkey check, and adds the passkey on a retry (US4-1)', async () => {
    let attempts = 0;
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/options': options,
      'POST /api/v1/auth/step-up/verify': () => (++attempts === 1 ? wrongCredentials : { status: 204 }),
      'POST /api/v1/me/passkeys/options': options,
      'POST /api/v1/me/passkeys/finish': { status: 201, body: {} },
    });
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'パスキーを追加' }));
    expect((await screen.findByRole('alert')).textContent).toBe(CHECK_FAILED);
    expect(sent(calls)).not.toContain('POST /api/v1/me/passkeys/options');

    await userEvent.click(screen.getByRole('button', { name: 'パスキーを追加' }));
    expect(await screen.findByText(/パスキーを追加しました/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(lostSession).not.toHaveBeenCalled();
  });

  it('keeps the new password without setting it when the passkey check fails (FR-005 (b))', async () => {
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: passkeys },
      'POST /api/v1/auth/step-up/options': options,
      'POST /api/v1/auth/step-up/verify': wrongCredentials,
    });
    renderPage();
    await userEvent.type(screen.getByLabelText('新しいパスワード'), NEXT);
    await userEvent.type(screen.getByLabelText('新しいパスワード(確認)'), NEXT);
    await userEvent.click(screen.getByRole('button', { name: 'パスワードを設定' }));
    expect((await screen.findByRole('alert')).textContent).toBe(CHECK_FAILED);
    expect(valueOf(screen.getByLabelText('新しいパスワード'))).toBe(NEXT);
    expect(valueOf(screen.getByLabelText('新しいパスワード(確認)'))).toBe(NEXT);
    expect(sent(calls)).not.toContain('PUT /api/v1/me/password');
    expect(lostSession).not.toHaveBeenCalled();
  });

  it('keeps the new address without sending the mail when the passkey check fails (FR-005 (b))', async () => {
    const calls = mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: passkeys },
      'POST /api/v1/auth/step-up/options': options,
      'POST /api/v1/auth/step-up/verify': wrongCredentials,
    });
    renderPage();
    await userEvent.type(screen.getByLabelText('新しいメールアドレス'), 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: '確認メールを送る' }));
    expect((await screen.findByRole('alert')).textContent).toBe(CHECK_FAILED);
    expect(valueOf(screen.getByLabelText('新しいメールアドレス'))).toBe('new@example.com');
    expect(sent(calls)).not.toContain('POST /api/v1/me/email-change/start');
    expect(lostSession).not.toHaveBeenCalled();
  });

  it('keeps the passkey name when the registration is rejected (US4-2)', async () => {
    mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/options': options,
      'POST /api/v1/auth/step-up/verify': { status: 204 },
      'POST /api/v1/me/passkeys/options': options,
      'POST /api/v1/me/passkeys/finish': wrongCredentials,
    });
    renderPage();
    await userEvent.type(screen.getByLabelText('新しいパスキーの名前'), 'タブレット');
    await userEvent.click(screen.getByRole('button', { name: 'パスキーを追加' }));
    expect((await screen.findByRole('alert')).textContent).toBe('パスキーを追加できませんでした。もう一度お試しください');
    expect(valueOf(screen.getByLabelText('新しいパスキーの名前'))).toBe('タブレット');
    expect(screen.queryByRole('status')).toBeNull();
    expect(lostSession).not.toHaveBeenCalled();
  });

  it('keeps the existing message when the device operation is cancelled', async () => {
    webauthn.startAuthentication.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    mockFetch({
      '/api/v1/me/passkeys': { status: 200, body: [] },
      'POST /api/v1/auth/step-up/options': options,
    });
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'パスキーを追加' }));
    expect((await screen.findByRole('alert')).textContent).toContain('パスキーの操作がキャンセルされた');
  });
});

// 049: パスキーの一覧は、最後に始めた読み込みの応答だけを表示に反映する
describe('SecuritySettings passkey list stale responses (049)', () => {
  const LIST = '/api/v1/me/passkeys';
  const tablet = { id: 'p2', name: 'タブレット', createdAt: '2026-11-02T00:00:00Z', lastUsedAt: null };
  const settle = async (call: DeferredCall | undefined, reply: Parameters<DeferredCall['resolve']>[0]) => {
    await act(async () => {
      call?.resolve(reply);
      await Promise.resolve();
    });
  };

  /** StrictMode で描くと、一覧の最初の読み込みが 2 回始まる。一覧以外の通信(本人確認・追加・削除)は、すぐ成功で返す */
  async function setup() {
    const calls = deferredFetch();
    const answered = new Set<DeferredCall>();
    const lists = () => calls.filter((c) => c.method === 'GET' && c.url === LIST);
    const answerOthers = async () => {
      await act(async () => {
        for (const c of calls) {
          if (answered.has(c) || c.url === LIST) continue;
          answered.add(c);
          if (c.url.endsWith('/options')) c.resolve(options);
          else if (c.url === '/api/v1/me/passkeys/finish') c.resolve({ status: 201, body: {} });
          else c.resolve({ status: 204 });
        }
        await Promise.resolve();
      });
    };
    render(
      <StrictMode>
        <MemoryRouter>
          <SecuritySettings />
        </MemoryRouter>
      </StrictMode>,
    );
    const waitLists = async (n: number) => {
      await waitFor(async () => {
        await answerOthers();
        expect(lists()).toHaveLength(n);
      });
      return lists();
    };
    const [older, newer] = await waitLists(2);
    return { calls, waitLists, older, newer };
  }

  it('US7-1: does not show a deleted passkey when the older first load arrives after the reload (049)', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { waitLists, older, newer } = await setup();
    await settle(newer, { status: 200, body: passkeys });
    const item = (await screen.findByText('スマートフォン')).closest('li');
    if (!item) throw new Error('li がありません');
    await userEvent.click(within(item).getByRole('button', { name: '削除' }));
    const [, , reload] = await waitLists(3);
    await settle(reload, { status: 200, body: [tablet] });
    await screen.findByText('タブレット');
    await settle(older, { status: 200, body: passkeys });
    expect(screen.queryByText('スマートフォン')).toBeNull();
    expect(screen.getByText('タブレット')).toBeTruthy();
  });

  it('US7-2: keeps an added passkey when the older first load arrives after the reload (049)', async () => {
    const { waitLists, older, newer } = await setup();
    await settle(newer, { status: 200, body: passkeys });
    await screen.findByText('スマートフォン');
    await userEvent.type(screen.getByLabelText('新しいパスキーの名前'), 'タブレット');
    await userEvent.click(screen.getByRole('button', { name: 'パスキーを追加' }));
    const [, , reload] = await waitLists(3);
    await settle(reload, { status: 200, body: [...passkeys, tablet] });
    await screen.findByText('タブレット');
    await settle(older, { status: 200, body: passkeys });
    expect(screen.getByText('タブレット')).toBeTruthy();
  });

  it('US7-3: ignores a failure of the older first load (049)', async () => {
    const { older, newer } = await setup();
    await settle(newer, { status: 200, body: passkeys });
    await screen.findByText('スマートフォン');
    await settle(older, { status: 500, body: { type: 'server-error', title: 'x', status: 500 } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('スマートフォン')).toBeTruthy();
  });
});
