// 032: 閲覧画面の「お気に入り」「編集」「削除」「共有」のアイコン化と横一列の配置
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-08';
let handle: string;
let owner: SeededUser;
test.beforeEach(async ({ context }) => {
  handle = uniqueHandle('act');
  owner = await seedUser(handle, 'private');
  await seedStyledDiary(owner, DATE, { style: 'text', body: 'あいこんの にっき', weather: 'sunny' });
  await signInAs(context, owner);
});

// 032 より前の振る舞いを固定する回帰テスト(変更前のコードで通る)
test.describe('US3: behavior stays the same (032)', () => {
  test('toggles the favorite with Enter and Space (US3-1、US3-2)', async ({ page }) => {
    await page.goto(`/users/${handle}/diaries/${DATE}`);
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    const toggle = page.getByRole('button', { name: 'お気に入り', exact: true });
    await tabTo(page, 'お気に入り', 'button');
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });

  test('opens the edit screen with Enter (US3-5)', async ({ page }) => {
    await page.goto(`/users/${handle}/diaries/${DATE}`);
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    await tabTo(page, '編集する', 'link');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/diaries/${DATE}/edit`);
  });

  test('asks before deleting, keeps the diary when refused and deletes when accepted (US3-6)', async ({ page }) => {
    await page.goto(`/users/${handle}/diaries/${DATE}`);
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    await tabTo(page, '削除する', 'button');
    page.once('dialog', (d) => void d.dismiss());
    await page.keyboard.press('Enter');
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    // 確認のあとのフォーカスの位置はブラウザで違うため、もう一度 Tab で届く
    await tabTo(page, '削除する', 'button');
    page.once('dialog', (d) => void d.accept());
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/calendar/);
    const res = await page.request.get(`/api/v1/users/${handle}/diaries/${DATE}`);
    expect(res.status()).toBe(404);
  });

  test('opens the share dialog and returns the focus when it is closed (US3-7)', async ({ page }) => {
    await page.goto(`/users/${handle}/diaries/${DATE}`);
    await expect(page.getByText('あいこんの にっき')).toBeVisible();
    await tabTo(page, '共有する', 'button');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: '絵日記を共有する' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /^(やめる|閉じる)$/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: '共有する', exact: true })).toBeFocused();
  });
});

const ROW = '.diary-actions__row';
const ACTIONS = [
  { name: 'お気に入り', role: 'button' },
  { name: '編集する', role: 'link' },
  { name: '削除する', role: 'button' },
  { name: '共有する', role: 'button' },
] as const;
const NOTE = '公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。';

const action = (page: Page, name: (typeof ACTIONS)[number]['name']) => {
  const found = ACTIONS.find((a) => a.name === name);
  return page.getByRole(found?.role ?? 'button', { name, exact: true });
};
async function box(locator: Locator) {
  const result = await locator.boundingBox();
  if (!result) throw new Error('要素が表示されていません');
  return result;
}
async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}
async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}
/** 公開中の利用者に切り替えてサインインし直す(公開中の注記の確認用) */
async function switchToPublic(context: BrowserContext): Promise<SeededUser> {
  const pub = await seedUser(uniqueHandle('pub'), 'public');
  await seedStyledDiary(pub, DATE, { style: 'text', body: 'あいこんの にっき', weather: 'sunny' });
  await context.clearCookies();
  await signInAs(context, pub);
  return pub;
}
async function openOwn(page: Page, who = handle) {
  await page.goto(`/users/${who}/diaries/${DATE}`);
  await expect(page.getByText('あいこんの にっき')).toBeVisible();
  await expect(page.locator(ROW)).toBeVisible();
}
/** 4つが1行に、指定の順で、重ならずに並ぶことを確かめる */
async function expectOneRow(page: Page, { min }: { min: number }) {
  const boxes = [];
  for (const { name } of ACTIONS) boxes.push(await box(action(page, name)));
  const centers = boxes.map((b) => b.y + b.height / 2);
  for (const c of centers) expect(Math.abs(c - (centers[0] ?? 0))).toBeLessThanOrEqual(2);
  for (let i = 1; i < boxes.length; i++) {
    const prev = boxes[i - 1];
    const cur = boxes[i];
    if (!prev || !cur) continue;
    expect(cur.x).toBeGreaterThanOrEqual(prev.x + prev.width - 0.5);
  }
  for (const b of boxes) {
    expect(b.width).toBeGreaterThanOrEqual(min);
    expect(b.height).toBeGreaterThanOrEqual(min);
  }
}

test.describe('US1: one row of icons (032)', () => {
  test('lines up the four icons in order on one row, left aligned with the page, names hidden (US1-1、FR-005、FR-007)', async ({ page }) => {
    await openOwn(page);
    await expectOneRow(page, { min: 24 });
    // 042 FR-001 による仕様変更: 列の先頭は「いいね」「コメント」「みんなの日記」の3つで、4つの操作はその後ろに並ぶ。列全体の左端が日記のページの左端にそろう
    const star = await box(action(page, 'お気に入り'));
    const first = await box(page.locator('.card-reactions .icon-link').first());
    const pageBox = await box(page.locator('.diary-page').first());
    expect(Math.abs(first.x - pageBox.x)).toBeLessThanOrEqual(2);
    // 狭い幅では7つが折り返すことがある(042 FR-006)。4つの操作は先頭のアイコンより後ろ(同じ行の右、または次の行)に並ぶ
    expect(star.x > first.x || star.y > first.y + 1).toBe(true);
    for (const { name } of ACTIONS) {
      expect((await box(action(page, name).locator('.icon-link__name'))).width).toBeLessThanOrEqual(1);
    }
  });

  for (const fontSize of ['100%', '200%']) {
    test(`keeps one row of 44px targets at 360px wide with the text at ${fontSize} (US1-2、US1-3、SC-001、SC-002)`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await openOwn(page);
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, fontSize);
      await expectOneRow(page, { min: 44 });
      expect((await box(page.locator(ROW))).height).toBeLessThanOrEqual(60);
      if (fontSize === '100%') {
        await expectNoHorizontalScroll(page);
      } else {
        // 200% では日記のページの天気欄(032 より前から)が 360px を超えるため、ページ全体ではなく、操作の列が画面に収まることを確かめる
        const row = await box(page.locator(ROW));
        expect(row.x).toBeGreaterThanOrEqual(0);
        expect(row.x + row.width).toBeLessThanOrEqual(360);
      }
    });
  }

  test('shows the follower note below the row only while public (US1-5、US1-6)', async ({ page, context }) => {
    await openOwn(page);
    await expect(page.getByText(NOTE)).toHaveCount(0);
    await openOwn(page, (await switchToPublic(context)).handle);
    const note = await box(page.getByText(NOTE));
    const row = await box(page.locator(ROW));
    expect(note.y).toBeGreaterThanOrEqual(row.y + row.height - 0.5);
  });

  test('shows the same four icons on a one line diary (US1-8)', async ({ page }) => {
    await seedStyledDiary(owner, '2026-11-09', { style: 'line', body: 'ひとこと' });
    await page.goto(`/users/${handle}/diaries/2026-11-09`);
    await expect(page.locator(ROW)).toBeVisible();
    await expectOneRow(page, { min: 24 });
  });

  test('shows none of the four to an approved follower (US1-7、SC-005)', async ({ browser, context }) => {
    // 公開中の利用者の日記を、承認済みのフォロワーが開く
    const pub = await switchToPublic(context);
    const follower = await seedUser(uniqueHandle('fol'), 'private');
    await seedFollow(follower, pub);
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      await signInAs(ctx, follower);
      const other = await ctx.newPage();
      await other.goto(`/users/${pub.handle}/diaries/${DATE}`);
      await expect(other.getByText('あいこんの にっき')).toBeVisible();
      for (const { name } of ACTIONS) {
        for (const role of ['button', 'link'] as const) {
          expect(await other.getByRole('main').getByRole(role, { name, exact: true }).evaluateAll((els) => els.map((e) => e.outerHTML)), `${role} ${name}`).toEqual([]);
        }
      }
      await expect(other.locator('.diary-actions')).toHaveCount(0);
    } finally {
      await ctx.close();
    }
  });

  test('changes the star from an outline to filled and back when pressed (US3-1、US3-2、FR-011)', async ({ page }) => {
    await openOwn(page);
    const fill = () => action(page, 'お気に入り').locator('svg').getAttribute('fill');
    expect(await fill()).toBe('none');
    await action(page, 'お気に入り').click();
    await expect(action(page, 'お気に入り')).toHaveAttribute('aria-pressed', 'true');
    expect(await fill()).toBe('currentColor');
    await action(page, 'お気に入り').click();
    await expect(action(page, 'お気に入り')).toHaveAttribute('aria-pressed', 'false');
    expect(await fill()).toBe('none');
  });

  test('has no serious accessibility violation while private and public (SC-003)', async ({ page, context }) => {
    await openOwn(page);
    await expectNoSeriousViolations(page);
    await openOwn(page, (await switchToPublic(context)).handle);
    await expectNoSeriousViolations(page);
  });
});

const nameOf = (page: Page, name: (typeof ACTIONS)[number]['name']) => action(page, name).locator('.icon-link__name');
const expectNameHidden = (page: Page, name: (typeof ACTIONS)[number]['name']) =>
  expect.poll(async () => (await box(nameOf(page, name))).width).toBeLessThanOrEqual(1);
const expectNameShown = (page: Page, name: (typeof ACTIONS)[number]['name']) =>
  expect.poll(async () => (await box(nameOf(page, name))).width).toBeGreaterThan(10);
/** 吹き出しの文字が切れていない: 内容の幅・高さが表示の幅・高さに収まっている(clip-path・overflow で欠けていない。032 M1) */
async function expectNameNotClipped(page: Page, name: (typeof ACTIONS)[number]['name']) {
  const clipped = await nameOf(page, name).evaluate((el) => {
    const style = getComputedStyle(el);
    return { clipPath: style.clipPath, overflowFits: el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight };
  });
  expect(clipped.clipPath).toBe('none');
  expect(clipped.overflowFits).toBe(true);
}

test.describe('US2: names of the icons (032)', () => {
  for (const { name } of ACTIONS) {
    test(`shows the name of ${name} on hover, keeps it over the bubble and hides it with Escape (US2-1、US2-3)`, async ({ page }) => {
      await openOwn(page);
      await expectNameHidden(page, name);
      await action(page, name).hover();
      await expectNameShown(page, name);
      await expectNameNotClipped(page, name);
      await expect(nameOf(page, name)).toHaveText(name);
      await nameOf(page, name).hover();
      await expectNameShown(page, name);
      await page.keyboard.press('Escape');
      await expectNameHidden(page, name);
    });
  }

  test('shows the name on keyboard focus in the order star, pen, trash, share and hides it with Escape (US2-2、US2-3)', async ({ page }) => {
    await openOwn(page);
    for (const { name, role } of ACTIONS) {
      await tabTo(page, name, role);
      await expectNameShown(page, name);
      await expectNameNotClipped(page, name);
      await page.keyboard.press('Escape');
      await expectNameHidden(page, name);
      expect(await action(page, name).evaluate((el) => el === document.activeElement)).toBe(true);
    }
  });

  for (const fontSize of ['100%', '200%']) {
    test(`keeps the bubbles of the first and last icons inside a 360px screen with the text at ${fontSize} (Edge Cases)`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await openOwn(page);
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, fontSize);
      for (const name of ['お気に入り', '共有する'] as const) {
        await action(page, name).hover();
        await expectNameShown(page, name);
        await expectNameNotClipped(page, name);
        const bubble = await box(nameOf(page, name));
        expect(bubble.x).toBeGreaterThanOrEqual(0);
        expect(bubble.x + bubble.width).toBeLessThanOrEqual(360);
        if (fontSize === '100%') await expectNoHorizontalScroll(page);
      }
    });
  }

  test('lets the neighbouring icon be clicked while a bubble is shown (Edge Cases)', async ({ page }) => {
    await openOwn(page);
    await action(page, 'お気に入り').hover();
    await expectNameShown(page, 'お気に入り');
    await action(page, '編集する').click();
    await expect(page).toHaveURL(`/diaries/${DATE}/edit`);
  });

  test('keeps the roles and the follower note tied to the star (US2-4、US2-5)', async ({ page, context }) => {
    await openOwn(page, (await switchToPublic(context)).handle);
    for (const { name, role } of ACTIONS) await expect(page.getByRole(role, { name, exact: true })).toHaveCount(1);
    const describedBy = await action(page, 'お気に入り').getAttribute('aria-describedby');
    expect(describedBy).not.toBeNull();
    await expect(page.locator(`[id="${describedBy ?? ''}"]`)).toHaveText(NOTE);
  });
});
