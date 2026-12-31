// 054 の webkit の診断用。main にマージしない。段階 4 の前に削除する。
import type { Page } from '@playwright/test';
import { expect, test } from './helpers/diag-054.ts';
import { seedUser, signInAs } from './helpers/seed-session.ts';
import { uniqueHandle } from './helpers/auth.ts';
import { expectDraftSaved, hasDraft } from './helpers/draft.ts';

test.beforeEach(async ({ context }) => {
  await signInAs(context, await seedUser(uniqueHandle('dia')));
});

const state = async (page: Page, at: 'fill' | 'end', variant: string) => {
  const loaded = await page.getByRole('button', { name: '保存する' }).isEnabled();
  const alert = (await page.locator('form.diary-editor > p[role="alert"]').count()) > 0;
  const valueOk = (await page.getByLabel('文章').inputValue()) === '8かのぶん';
  const saved = at === 'fill' ? '-' : String(await hasDraft(page, '8かのぶん'));
  const idb =
    at === 'end'
      ? ` idb=${(await page.evaluate(() => (window as unknown as { __idb054: string[] }).__idb054)).join(',')}`
      : '';
  const dom =
    at === 'end'
      ? ` dom=${(await page.evaluate(() => (window as unknown as { __dom054: string[] }).__dom054)).join(',')}`
      : '';
  console.log(
    `[054-webkit] variant=${variant} at=${at} loaded=${String(loaded)} alert=${String(alert)} valueOk=${String(valueOk)} saved=${saved}${idb}${dom}`,
  );
};

const run = async (page: Page, variant: 'W1' | 'W2') => {
  await page.clock.setFixedTime(new Date(2026, 10, 8, 9, 0));
  await page.goto('/diaries/new');
  await page.getByLabel('文章').fill('8かのぶん');
  await state(page, 'fill', variant);
  try {
    if (variant === 'W2') await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
    await expectDraftSaved(page, '8かのぶん');
  } catch (error) {
    await state(page, 'end', variant);
    throw error;
  }
  await state(page, 'end', variant);
};

test('054 W1: fill right after goto, then wait for the draft', async ({ page }) => {
  await run(page, 'W1');
});

test('054 W2: wait for the form to be ready, fill, then wait for the draft', async ({ page }) => {
  await run(page, 'W2');
});
