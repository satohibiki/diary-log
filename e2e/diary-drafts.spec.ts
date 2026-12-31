// 057: 日記の下書き(公開せずに保存し、続きから書く)
import { expect, test } from './helpers/test.ts';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedUser, signInAs } from './helpers/seed-session.ts';
import { expectDraftSaved } from './helpers/draft.ts';

test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

const today = () => {
  const d = new Date();
  return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test.describe('US1: save a draft that nobody else can see', () => {
  test('saves with the keyboard only and the approved follower cannot find it anywhere', async ({ browser, context, page }) => {
    const a = await seedUser(uniqueHandle('da'), 'public');
    const b = await seedUser(uniqueHandle('db'), 'private');
    await seedFollow(b, a);
    await signInAs(context, a);

    await page.goto('/diaries/new');
    await page.getByLabel('文章').fill('したがきの ひみつ');
    await tabTo(page, '下書き保存', 'button');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/users/${a.handle}/diaries/${today()}`);
    await expect(page.getByText('したがきの ひみつ')).toBeVisible();

    const bContext = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      await signInAs(bContext, b);
      const bPage = await bContext.newPage();
      await bPage.goto('/feed');
      await expect(bPage.getByText('したがきの ひみつ')).toHaveCount(0);
      await bPage.goto(`/users/${a.handle}/diaries/${today()}`);
      await expect(bPage.getByText('したがきの ひみつ')).toHaveCount(0);
      await bPage.goto('/search');
      await bPage.getByRole('searchbox').first().fill('ひみつ').catch(() => undefined);
      await expect(bPage.getByText('したがきの ひみつ')).toHaveCount(0);
    } finally {
      await bContext.close();
    }
  });

  test('shows an error offline and keeps the input after a reload', async ({ page, context }) => {
    const a = await seedUser(uniqueHandle('dc'), 'private');
    await signInAs(context, a);
    await page.goto('/diaries/new');
    await page.getByLabel('文章').fill('おふらいんの したがき');
    await expectDraftSaved(page, 'おふらいんの したがき');
    await context.setOffline(true);
    await page.getByRole('button', { name: '下書き保存' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await context.setOffline(false);
    await page.reload();
    await expect(page.getByLabel('文章')).toHaveValue('おふらいんの したがき');
  });
});
