// 054 の診断用。main にマージしない。段階 2 の前に削除する。
import { expect, test } from './helpers/test.ts';
import { seedUser, signInAs } from './helpers/seed-session.ts';
import { uniqueHandle } from './helpers/auth.ts';
import { expectDraftSaved, hasDraft } from './helpers/draft.ts';

test.beforeEach(async ({ context }) => {
  await signInAs(context, await seedUser(uniqueHandle('dia')));
});

const openLater = async (context: import('@playwright/test').BrowserContext) => {
  const later = await context.newPage();
  await later.setViewportSize({ width: 360, height: 740 });
  await later.clock.setFixedTime(new Date(2026, 10, 22, 9, 0));
  await later.goto('/diaries/new');
  return later;
};

test('054 A: closing right after typing leaves no draft and no guide', async ({ page, context }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 8, 9, 0));
  await page.goto('/diaries/new');
  await page.getByLabel('文章').fill('8かのぶん');
  await page.close();

  const later = await openLater(context);
  await expect(later.getByRole('button', { name: '保存する' })).toBeEnabled();
  await expect(later.getByRole('navigation', { name: '書きかけの絵日記' })).toHaveCount(0);
  expect(await hasDraft(later, '8かのぶん')).toBe(false);
});

test('054 B: closing after the draft is saved shows the guide', async ({ page, context }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 8, 9, 0));
  await page.goto('/diaries/new');
  await page.getByLabel('文章').fill('8かのぶん');
  await expectDraftSaved(page, '8かのぶん');
  await page.close();

  const later = await openLater(context);
  await expect(later.getByRole('navigation', { name: '書きかけの絵日記' })).toContainText(
    '書きかけの絵日記があります',
  );
});

test('054 C: timing of the draft write', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date(2026, 10, 8, 9, 0));
  await page.goto('/diaries/new');
  const start = Date.now();
  await page.getByLabel('文章').fill('8かのぶん');
  const loadedAtFill = await page.getByRole('button', { name: '保存する' }).isEnabled();
  await page.waitForTimeout(800);
  const savedAt800 = await hasDraft(page, '8かのぶん');
  await expect.poll(() => hasDraft(page, '8かのぶん'), { intervals: [50] }).toBe(true);
  const savedMs = Date.now() - start;
  console.log(
    `[054-timing] project=${testInfo.project.name} loadedAtFill=${String(loadedAtFill)} savedAt800=${String(savedAt800)} savedMs=${String(savedMs)}`,
  );
});
