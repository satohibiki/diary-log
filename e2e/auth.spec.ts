// 004: ID とパスワードが標準のログイン。パスワードでの登録とログインは仮想認証器が不要なため、全ブラウザで実行する。
// パスキーでの登録を前提にしたテストは、仕様の変更(004 FR-001)により書き換えた
import { expect, test } from './helpers/test.ts';
import type { Browser, Page } from '@playwright/test';
import { addVirtualAuthenticator, fetchOtp, uniqueHandle, waitForMail } from './helpers/auth.ts';

const PASSWORD = 'correct horse battery staple';

// 045 FR-006: 登録・ログイン・復旧は、IP 単位の回数制限(rate_limits)を使う。全テストが同じ IP からアクセスするため、
// 同時に実行すると上限に達する。他の同じ指定のテストと同時に実行せず、実行の前に回数を消す(以前の beforeEach の resetRateLimits と同じ処理を、fixture が行う)
test.use({ exclusive: 'ip-rate-limit' });

async function signUp(page: Page, handle: string, email: string) {
  await page.goto('/signup');
  await page.getByLabel('ID').fill(handle);
  await page.getByLabel('メールアドレス').fill(email);
  const sentAt = new Date();
  await page.getByRole('button', { name: '確認メールを送る' }).click();
  await page.getByLabel('ワンタイムパスワード').fill(await fetchOtp(email, sentAt));
  await page.getByRole('button', { name: 'メールアドレスを確認' }).click();
  await page.getByLabel('パスワード', { exact: true }).fill(PASSWORD);
  await page.getByLabel('パスワード(確認)').fill(PASSWORD);
  await page.getByRole('button', { name: '登録する' }).click();
  await expect(page.getByText(/パスキーを追加すると/)).toBeVisible();
}

async function logOut(page: Page) {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function logIn(page: Page, handle: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('ID').fill(handle);
  await page.getByLabel('パスワード', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
}

/** パスワードで本人確認をして、パスキーを追加する */
async function addPasskey(page: Page, name: string) {
  await page.goto('/settings/security');
  await page.getByLabel('新しいパスキーの名前').fill(name);
  await page.getByRole('button', { name: 'パスキーを追加' }).click();
  const dialog = page.getByRole('dialog', { name: '本人確認' });
  await dialog.getByLabel('パスワード', { exact: true }).fill(PASSWORD);
  await dialog.getByRole('button', { name: '確認する' }).click();
  await expect(page.getByText(/パスキーを追加しました/)).toBeVisible();
}

async function newDevice(browser: Browser) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  return { context, page: await context.newPage() };
}

test('(a) registers with a password, logs out, and logs in again without a one-time password', async ({ page }) => {
  const handle = uniqueHandle('pw');
  await signUp(page, handle, `${handle}@example.com`);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await logOut(page);
  await logIn(page, handle);
  await expect(page.getByRole('navigation', { name: 'メイン' })).toBeVisible();
});

test('(b) asks a new device for a one-time password and tells the owner', async ({ page, browser }) => {
  const handle = uniqueHandle('dev');
  const email = `${handle}@example.com`;
  await signUp(page, handle, email);

  const other = await newDevice(browser);
  const sentAt = new Date();
  await logIn(other.page, handle);
  await expect(other.page.getByText(/初めて使う端末です/)).toBeVisible();
  await other.page.getByLabel('ワンタイムパスワード').fill(await fetchOtp(email, sentAt));
  await other.page.getByRole('button', { name: '確認する' }).click();
  await expect(other.page.getByRole('navigation', { name: 'メイン' })).toBeVisible();
  await waitForMail(email, '【diary-log】新しい端末からログインしました', sentAt);
  await other.context.close();
});

// 015: メールアドレスでの失敗も同じメッセージにし、文言を変えた(contracts/auth-api.md)
test('(c) gives the same message for an unknown ID or email and a wrong password', async ({ page }) => {
  const handle = uniqueHandle('err');
  await signUp(page, handle, `${handle}@example.com`);
  await logOut(page);
  await logIn(page, `${handle}x`.slice(0, 20));
  const unknown = await page.getByRole('alert').textContent();
  expect(unknown).toBe('ID・メールアドレス、またはパスワードが正しくありません');
  for (const [identifier, password] of [
    [handle, 'wrong horse battery staple'],
    [`${handle}x@example.com`, PASSWORD],
    [`${handle}@example.com`, 'wrong horse battery staple'],
  ] as const) {
    await logIn(page, identifier, password);
    await expect(page.getByRole('alert')).toHaveText(unknown ?? '');
  }
});

// 015 US1-1〜US1-3、SC-001、SC-004
test('(f) logs in with the registered email and a password, and asks a new device for a one-time password', async ({ page, browser }) => {
  const handle = uniqueHandle('mail');
  const email = `${handle}@example.com`;
  await signUp(page, handle, email);
  await logOut(page);
  await logIn(page, ` ${email.toUpperCase()} `);
  await expect(page.getByRole('navigation', { name: 'メイン' })).toBeVisible();

  const other = await newDevice(browser);
  const sentAt = new Date();
  await logIn(other.page, email);
  await expect(other.page.getByText(/初めて使う端末です/)).toBeVisible();
  await other.page.getByLabel('ワンタイムパスワード').fill(await fetchOtp(email, sentAt));
  await other.page.getByRole('button', { name: '確認する' }).click();
  await expect(other.page.getByRole('navigation', { name: 'メイン' })).toBeVisible();
  await other.context.close();
});

// US2: パスワードで本人確認をしてパスキーを追加し、パスキーでログインする。仮想認証器は Chromium のみ
test('(d) adds a passkey after a password check and logs in with it', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium の仮想認証器が必要');
  await addVirtualAuthenticator(context, page);
  const handle = uniqueHandle('pk');
  await signUp(page, handle, `${handle}@example.com`);
  await addPasskey(page, 'このパソコン');
  await expect(page.getByText('このパソコン')).toBeVisible();

  await logOut(page);
  await page.getByLabel('ID').fill(handle);
  await page.getByRole('button', { name: 'パスキーでログイン' }).click();
  await expect(page.getByRole('navigation', { name: 'メイン' })).toBeVisible();
});

// 019 US1-1、US1-2、US3-1、SC-001: メールアドレスでもパスキーでログインできる。仮想認証器は Chromium のみ
test('(i) logs in with the email address and a passkey, and asks for the identifier when empty', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium の仮想認証器が必要');
  await addVirtualAuthenticator(context, page);
  const handle = uniqueHandle('pkm');
  await signUp(page, handle, `${handle}@example.com`);
  await addPasskey(page, 'このパソコン');
  await logOut(page);

  await page.getByRole('button', { name: 'パスキーでログイン' }).click();
  await expect(page.getByRole('alert')).toHaveText('ID またはメールアドレスを入力してください');

  await page.getByLabel('ID またはメールアドレス').fill(` ${handle.toUpperCase()}@Example.COM `);
  await page.getByRole('button', { name: 'パスキーでログイン' }).click();
  await expect(page.getByRole('navigation', { name: 'メイン' })).toBeVisible();
});

// US3: 別の端末で OTP によって復旧し、新しいパスワードを設定する。元の端末はログアウトされる(全ブラウザ)
test('(e) recovers on another device with a new password and signs the old device out', async ({ page, browser }) => {
  const handle = uniqueHandle('rec');
  const email = `${handle}@example.com`;
  await signUp(page, handle, email);

  const other = await newDevice(browser);
  await other.page.goto('/recover');
  await other.page.getByLabel('ID').fill(handle);
  const sentAt = new Date();
  await other.page.getByRole('button', { name: '復旧用のメールを送る' }).click();
  await other.page.getByLabel('ワンタイムパスワード').fill(await fetchOtp(email, sentAt));
  await other.page.getByRole('button', { name: '確認する' }).click();
  const newPassword = 'a brand new passphrase 2026';
  await other.page.getByLabel('新しいパスワード', { exact: true }).fill(newPassword);
  await other.page.getByLabel('新しいパスワード(確認)').fill(newPassword);
  await other.page.getByRole('button', { name: '新しいパスワードを設定' }).click();
  await expect(other.page.getByRole('navigation', { name: 'メイン' })).toBeVisible();

  // 復旧すると、元の端末のセッションは失効する
  await page.goto('/calendar');
  await expect(page).toHaveURL(/\/login$/);
  // 復旧した端末は確認済みのため、新しいパスワードだけでログインできる
  await logOut(other.page);
  await logIn(other.page, handle, newPassword);
  await expect(other.page.getByRole('navigation', { name: 'メイン' })).toBeVisible();
  await other.context.close();
});

// 不具合の再現: 画面からのメールアドレスの変更が、本人確認の後に進まなかった(全ブラウザ)。
// 015: 変更した後は、新しいアドレスでログインできる(US1-6)
test('(g) changes the email address on the settings page after a password check, then logs in with it', async ({ page }) => {
  const handle = uniqueHandle('chg');
  const next = `${handle}.new@example.com`;
  await signUp(page, handle, `${handle}@example.com`);
  await page.goto('/settings/security');
  await page.getByLabel('新しいメールアドレス').fill(next);
  const sentAt = new Date();
  await page.getByRole('button', { name: '確認メールを送る' }).click();
  const dialog = page.getByRole('dialog', { name: '本人確認' });
  await dialog.getByLabel('パスワード', { exact: true }).fill(PASSWORD);
  await dialog.getByRole('button', { name: '確認する' }).click();
  await page.getByLabel('ワンタイムパスワード').fill(await fetchOtp(next, sentAt));
  await page.getByRole('button', { name: 'メールアドレスを変更' }).click();
  await expect(page.getByText('メールアドレスを変更しました')).toBeVisible();

  await logOut(page);
  await logIn(page, next);
  await expect(page.getByRole('navigation', { name: 'メイン' })).toBeVisible();
});

// 016(PALH-10): 本人確認の誤入力で /login に移されず、同じ画面でやり直せる(SC-001、SC-002、全ブラウザ)。
// 文言の一致は画面のテストに任せ、ここでは URL、alert、完了を確かめる
test('(h) stays on the settings page after wrong credentials and lets the user try again', async ({ page }) => {
  const handle = uniqueHandle('typo');
  const next = `${handle}.new@example.com`;
  const wrongPassword = 'wrong horse battery staple';
  const newPassword = 'a brand new passphrase 2026';
  await signUp(page, handle, `${handle}@example.com`);
  await page.goto('/settings/security');
  const stays = () => expect(page).toHaveURL(/\/settings\/security$/);

  // 本人確認のパスワード
  await page.getByLabel('新しいメールアドレス').fill(next);
  await page.getByRole('button', { name: '確認メールを送る' }).click();
  const dialog = page.getByRole('dialog', { name: '本人確認' });
  await dialog.getByLabel('パスワード', { exact: true }).fill(wrongPassword);
  await dialog.getByRole('button', { name: '確認する' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await stays();
  await expect(dialog.getByLabel('パスワード', { exact: true })).toHaveValue(wrongPassword);
  const sentAt = new Date();
  await dialog.getByLabel('パスワード', { exact: true }).fill(PASSWORD);
  await dialog.getByRole('button', { name: '確認する' }).click();

  // ワンタイムパスワード
  const codeInput = page.getByLabel('ワンタイムパスワード');
  await expect(codeInput).toBeVisible();
  const code = await fetchOtp(next, sentAt);
  const wrongCode = code === '00000000' ? '11111111' : '00000000';
  await codeInput.fill(wrongCode);
  await page.getByRole('button', { name: 'メールアドレスを変更' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await stays();
  await expect(codeInput).toHaveValue(wrongCode);
  await codeInput.fill(code);
  await page.getByRole('button', { name: 'メールアドレスを変更' }).click();
  await expect(page.getByText('メールアドレスを変更しました')).toBeVisible();

  // 現在のパスワード
  await page.getByLabel('現在のパスワード').fill(wrongPassword);
  await page.getByLabel('新しいパスワード', { exact: true }).fill(newPassword);
  await page.getByLabel('新しいパスワード(確認)').fill(newPassword);
  await page.getByRole('button', { name: 'パスワードを変更' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await stays();
  await expect(page.getByLabel('現在のパスワード')).toHaveValue(wrongPassword);
  await page.getByLabel('現在のパスワード').fill(PASSWORD);
  await page.getByRole('button', { name: 'パスワードを変更' }).click();
  await expect(page.getByText('パスワードを変更しました。ほかの端末はログアウトされました')).toBeVisible();
  await stays();
});
