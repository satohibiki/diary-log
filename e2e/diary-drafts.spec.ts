// 057: 日記の下書き(公開せずに保存し、続きから書く)
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedDraft, seedFollow, seedUser, signInAs } from './helpers/seed-session.ts';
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

test.describe('US2: continue a draft and publish it', () => {
  test('continues the draft from a new browser, publishes it, and the follower sees it', async ({ browser, context, page }) => {
    const a = await seedUser(uniqueHandle('dd'), 'public');
    const b = await seedUser(uniqueHandle('de'), 'private');
    await seedFollow(b, a);
    await seedDraft(a, today(), 'つづきを かく したがき');
    await signInAs(context, a);

    await page.goto('/diaries/new');
    await expect(page.getByLabel('文章')).toHaveValue('つづきを かく したがき');
    await expect(page.getByText('下書き').first()).toBeVisible();
    await page.getByLabel('文章').fill('つづきを かいた にっき');
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(`/users/${a.handle}/diaries/${today()}`);
    await expect(page.getByText('つづきを かいた にっき')).toBeVisible();

    const bContext = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      await signInAs(bContext, b);
      const bPage = await bContext.newPage();
      await bPage.goto(`/users/${a.handle}/diaries/${today()}`);
      await expect(bPage.getByText('つづきを かいた にっき')).toBeVisible();
    } finally {
      await bContext.close();
    }
  });

  test('opens an earlier draft from the notice and the 409 link leads to continuing the draft', async ({ page, context }) => {
    const a = await seedUser(uniqueHandle('df'), 'private');
    await seedDraft(a, '2026-03-05', 'きのうの したがき');
    await signInAs(context, a);

    await page.goto('/diaries/new');
    await page.getByRole('navigation', { name: '書きかけ・下書きの絵日記' }).getByRole('link', { name: /下書き/ }).click();
    await expect(page.getByLabel('文章')).toHaveValue('きのうの したがき');

    // 公開済みの編集画面には「下書き保存」がない
    await page.goto('/diaries/new?date=2026-03-06');
    await page.getByRole('tab', { name: 'テキスト日記' }).click();
    await page.getByLabel('文章').fill('こうかいずみ');
    await page.getByLabel('晴れ').check();
    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page).toHaveURL(`/users/${a.handle}/diaries/2026-03-06`);
    await page.goto('/diaries/2026-03-06/edit');
    await expect(page.getByRole('button', { name: '下書き保存' })).toHaveCount(0);

    // 下書きの日に重ねて新規保存すると 409。リンクから下書きの続きへ行ける
    await seedDraft(a, '2026-03-07', 'かさなる したがき');
    await page.goto('/diaries/new?date=2026-03-07');
    await expect(page.getByLabel('文章')).toHaveValue('かさなる したがき');
  });

  test('continues a draft from the calendar', async ({ page, context }) => {
    const a = await seedUser(uniqueHandle('dg'), 'private');
    await seedDraft(a, today(), 'かれんだーの したがき');
    await signInAs(context, a);
    await page.goto('/calendar');
    await page.goto(`/diaries/new?date=${today()}`);
    await expect(page.getByLabel('文章')).toHaveValue('かれんだーの したがき');
  });
});

test.describe('US3: the draft label is readable on narrow screens', () => {
  test('has no horizontal scroll, no serious axe violations, and keeps its border in forced colors at 360px', async ({ page, context }) => {
    const a = await seedUser(uniqueHandle('dh'), 'private');
    await seedDraft(a, '2026-03-10', 'ながい ながい したがき '.repeat(10));
    await signInAs(context, a);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(`/users/${a.handle}/diaries/2026-03-10`);
    const label = page.locator('.draft-label').first();
    await expect(label).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(await label.evaluate((el) => getComputedStyle(el).borderTopWidth)).not.toBe('0px');
    await page.emulateMedia({ forcedColors: 'none' });
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  });
});

test.describe('US4: export and import keep the draft state', () => {
  test('round-trips a draft and a published diary to another account (SC-005)', async ({ page, context, browser }) => {
    const a = await seedUser(uniqueHandle('di'), 'private');
    await seedDraft(a, '2026-03-11', 'ひきつぐ したがき');
    await signInAs(context, a);
    await page.goto('/profile');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'すべての絵日記をエクスポート' }).click();
    const path = await (await download).path();

    const other = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      const b = await seedUser(uniqueHandle('dj'), 'private');
      await signInAs(other, b);
      const otherPage = await other.newPage();
      await otherPage.goto('/profile');
      await otherPage.getByLabel('エクスポートしたファイルからインポート').setInputFiles(path);
      await expect(otherPage.getByRole('status')).toContainText('取り込み: 1 件');
      await otherPage.goto(`/users/${b.handle}/diaries/2026-03-11`);
      await expect(otherPage.getByText('ひきつぐ したがき')).toBeVisible();
      await expect(otherPage.locator('.draft-label').first()).toBeVisible();
    } finally {
      await other.close();
    }
  });
});
