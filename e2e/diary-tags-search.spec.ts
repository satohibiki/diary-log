// 022: 日記のタグ付けと、タグ・本文キーワードによる検索
import { expect, test } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

/** 今日から daysAgo 日前の日付(未来にならない) */
function pastDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let handle: string;
let owner: SeededUser;
test.beforeEach(async ({ context }) => {
  handle = uniqueHandle('tag');
  owner = await seedUser(handle, 'private');
  await signInAs(context, owner);
});

test.describe('US1: tags on a diary', () => {
  test('adds, shows and removes tags with the keyboard only (US1-1, US1-2, SC-001)', async ({ page }) => {
    const date = pastDate(1);
    await page.goto(`/diaries/new?date=${date}`);
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByLabel('文章').fill('タグを つける にっき');
    await tabTo(page, /タグ/, 'combobox');
    await page.keyboard.type('旅行 ');
    await page.keyboard.type('家族');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'タグ「旅行」を外す' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'タグ「家族」を外す' })).toBeVisible();
    await tabTo(page, '保存する', 'button');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/${date}$`));
    const tags = page.getByRole('list', { name: 'タグ' });
    await expect(tags.getByRole('listitem')).toHaveText(['#旅行', '#家族']);

    await page.goto(`/diaries/${date}/edit`);
    await tabTo(page, 'タグ「家族」を外す', 'button');
    await page.keyboard.press('Enter');
    await tabTo(page, '保存する', 'button');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/${date}$`));
    await expect(page.getByRole('list', { name: 'タグ' }).getByRole('listitem')).toHaveText(['#旅行']);
  });

  test('suggests my own tags and picks one with the keyboard (US1-8)', async ({ page }) => {
    await seedStyledDiary(owner, pastDate(3), { style: 'line', body: 'まえの にっき' }, ['旅行', '家族']);
    await page.goto(`/diaries/new?date=${pastDate(2)}`);
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByLabel('文章').fill('きょうの にっき');
    await tabTo(page, /タグ/, 'combobox');
    await page.keyboard.type('旅');
    await expect(page.getByRole('option', { name: '旅行' })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'タグ「旅行」を外す' })).toBeVisible();
    await tabTo(page, '保存する', 'button');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('list', { name: 'タグ' }).getByRole('listitem')).toHaveText(['#旅行']);
  });

  test('keeps the tags after a failed save and a reload (US1-9)', async ({ page, context }) => {
    const date = pastDate(1);
    await page.goto(`/diaries/new?date=${date}`);
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByLabel('文章').fill('おふらいんの にっき');
    await tabTo(page, /タグ/, 'combobox');
    await page.keyboard.type('旅行');
    await page.keyboard.press('Enter');
    // 書きかけが保持されるのを待つ
    await page.waitForTimeout(1200);
    await context.setOffline(true);
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page.getByRole('alert').first()).toBeVisible();
    await context.setOffline(false);
    await page.reload();
    await expect(page.getByRole('button', { name: 'タグ「旅行」を外す' })).toBeVisible();
  });

  test('shows the tags to an approved follower and hides them when the diary becomes private (US1-13, US1-14)', async ({ page, browser }) => {
    const author = await seedUser(uniqueHandle('tagw'), 'public');
    const date = pastDate(1);
    await seedStyledDiary(author, date, { style: 'line', body: 'こうかいの にっき' }, ['旅行']);
    await seedFollow(owner, author);
    await page.goto(`/users/${author.handle}/diaries/${date}`);
    await expect(page.getByRole('list', { name: 'タグ' }).getByRole('listitem')).toHaveText(['#旅行']);
    await page.goto('/feed');
    await expect(page.getByRole('list', { name: 'タグ' }).getByRole('listitem')).toHaveText(['#旅行']);

    const authorContext = await browser.newContext({ ignoreHTTPSErrors: true });
    await signInAs(authorContext, author);
    const a = await authorContext.newPage();
    await a.goto('/profile');
    a.once('dialog', (d) => void d.accept());
    await a.getByRole('radio', { name: /公開しない/ }).click();
    await expect(a.getByRole('radio', { name: /公開しない/ })).toBeChecked();
    await authorContext.close();

    await page.goto(`/users/${author.handle}/diaries/${date}`);
    await expect(page.getByRole('alert')).toContainText('見つかりません');
    await expect(page.getByRole('list', { name: 'タグ' })).toHaveCount(0);
    await expect(page.getByText('こうかいの にっき')).toHaveCount(0);
  });
});

test.describe('US2: search by tag', () => {
  test('opens the search from the menu with the keyboard, searches by tag and opens a diary (US2-1, US2-6)', async ({ page }) => {
    await seedStyledDiary(owner, pastDate(5), { style: 'line', body: 'うみへ いった' }, ['旅行']);
    await seedStyledDiary(owner, pastDate(2), { style: 'line', body: 'やまへ いった' }, ['旅行', '家族']);
    await seedStyledDiary(owner, pastDate(3), { style: 'line', body: 'いえに いた' }, ['日常']);
    await page.goto('/calendar');
    await tabTo(page, '検索', 'link');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/search$/);
    await tabTo(page, /タグ/, 'combobox');
    await page.keyboard.type('旅行');
    await page.keyboard.press('Enter');
    await tabTo(page, '検索', 'button');
    await page.keyboard.press('Enter');

    const cards = page.getByRole('article');
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toContainText('やまへ いった');
    await expect(cards.nth(1)).toContainText('うみへ いった');
    await expect(page.getByRole('status')).toContainText('2 件見つかりました');
    // 検索語は URL に載らない(FR-019)
    await expect(page).toHaveURL(/\/search$/);

    await page.getByRole('link', { name: 'この日記を開く' }).first().click();
    await expect(page).toHaveURL(new RegExp(`/users/${handle}/diaries/${pastDate(2)}$`));
    await expect(page.getByText('やまへ いった')).toBeVisible();
  });

  test('searches again from a tag on a diary, without the tag in the address bar (US2-5, FR-019)', async ({ page }) => {
    await seedStyledDiary(owner, pastDate(2), { style: 'line', body: 'かぞくで おでかけ' }, ['家族']);
    await seedStyledDiary(owner, pastDate(4), { style: 'line', body: 'かぞくと ごはん' }, ['家族']);
    await seedStyledDiary(owner, pastDate(6), { style: 'line', body: 'ひとりで さんぽ' }, ['旅行']);
    await page.goto(`/users/${handle}/diaries/${pastDate(2)}`);
    await page.getByRole('button', { name: '家族 のタグで検索' }).click();
    await expect(page).toHaveURL(/\/search$/);
    await expect(page.getByRole('article')).toHaveCount(2);
    await expect(page.getByText('ひとりで さんぽ')).toHaveCount(0);
    // 再読み込みでは再検索しない
    await page.reload();
    await expect(page.getByRole('article')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /を外す/ })).toHaveCount(0);
  });

  test('requires a sign-in', async ({ browser }) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const anonymous = await context.newPage();
    await anonymous.goto('/search');
    await expect(anonymous).toHaveURL(/\/login/);
    await context.close();
  });
});

test.describe('US3: search by keyword', () => {
  test('finds diaries without tags by words in the body, with AND, with tags, and shows no results (US3-1, US3-2, US3-4, US3-6, US3-7)', async ({ page }) => {
    await seedStyledDiary(owner, pastDate(2), { style: 'line', body: '花火を みた' });
    await seedStyledDiary(owner, pastDate(3), { style: 'line', body: '花火と 浴衣' }, ['夏']);
    await seedStyledDiary(owner, pastDate(4), { style: 'line', body: '浴衣だけ' }, ['夏']);
    await page.goto('/search');

    // 条件なしでは検索できない
    await page.getByRole('button', { name: '検索', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('タグかキーワードを入力してください。');

    await page.getByRole('searchbox', { name: 'キーワード' }).fill('花火');
    await page.getByRole('button', { name: '検索', exact: true }).click();
    await expect(page.getByRole('article')).toHaveCount(2);

    await page.getByRole('searchbox', { name: 'キーワード' }).fill('花火 浴衣');
    await page.getByRole('button', { name: '検索', exact: true }).click();
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByRole('article')).toContainText('花火と 浴衣');

    await page.getByRole('searchbox', { name: 'キーワード' }).fill('浴衣');
    await page.getByRole('combobox', { name: 'タグ' }).fill('夏');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: '検索', exact: true }).click();
    await expect(page.getByRole('article')).toHaveCount(2);

    await page.getByRole('searchbox', { name: 'キーワード' }).fill('ぜんぜんない');
    await page.getByRole('button', { name: '検索', exact: true }).click();
    await expect(page.getByText('該当する日記はありません。')).toBeVisible();
    await expect(page).toHaveURL(/\/search$/);
  });
});
