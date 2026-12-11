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
